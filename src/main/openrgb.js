'use strict';

const net=require('node:net');
const {once}=require('node:events');
const {createHash}=require('node:crypto');

function check(ok) { if (!ok) throw Error('OpenRGB controller unavailable.'); }
function word(value) {const result=Buffer.alloc(4);result.writeUInt32LE(value);return result;}
function packet(id,type,payload=Buffer.alloc(0)) {
  return Buffer.concat([Buffer.from('ORGB'),word(id),word(type),word(payload.length),payload]);
}

// Negotiate protocol 1 explicitly. Do not select a hardware mode or change the LED count.
function controller(buffer,index) {
  let offset=0;
  function bytes(size) {
    check(offset+size<=buffer.length);
    offset+=size;
    return buffer.subarray(offset-size,offset);
  }
  const int=()=>bytes(4).readUInt32LE();
  const short=()=>bytes(2).readUInt16LE();
  function text() {
    const data=bytes(short());
    return data.toString('utf8').replace(/\0$/,'').replace(/[\p{Cc}\p{Cf}]/gu,' ').trim();
  }
  check(int()===buffer.length);
  const type=int(),name=text(),vendor=text();
  text();text();
  const serial=text(),location=text();
  const count=short(),active=int();
  let direct=false;
  check(count<=512);
  for (let i=0;i<count;i++) {
    text();
    int();
    const flags=int();
    bytes(24);
    const colorMode=int();
    bytes(short()*4);
    if (i===active) direct=Boolean(flags&32) && colorMode===1;
  }
  const zones=short();
  check(zones<=512);
  for (let i=0;i<zones;i++) {
    text();
    bytes(16);
    bytes(short());
  }
  const leds=short();
  check(leds<=8192);
  for (let i=0;i<leds;i++) {text();int();}
  const length=short();
  const colors=Buffer.from(bytes(length*4));
  check(offset===buffer.length);
  const id=createHash('sha256').update(JSON.stringify([type,name,vendor,serial,location,leds])).digest('hex').slice(0,20);
  return {index,id,mode:active,name:(name||vendor).slice(0,96),direct:direct && length===leds && leds>0,colors};
}

function solid(size,hex) {
  check(/^#[a-fA-F0-9]{6}$/.test(hex));
  return Buffer.alloc(size,Buffer.from(hex.slice(1)+'00','hex'));
}

async function connect(port,work) {
  check(Number.isInteger(port) && port>=1024 && port<=65535);
  const socket=net.connect({host:'127.0.0.1',port});
  const timer=setTimeout(()=>socket.destroy(Error('OpenRGB timed out.')),8000);
  let pending=Buffer.alloc(0);
  socket.on('error',()=>{}); // once() and the async iterator propagate the failure.
  const stream=socket[Symbol.asyncIterator]();
  async function take(size) {
    while (pending.length<size) {
      const chunk=await stream.next();
      check(!chunk.done);
      pending=Buffer.concat([pending,chunk.value]);
    }
    const data=pending.subarray(0,size);
    pending=pending.subarray(size);
    return data;
  }
  async function read(id,type,payload=undefined) {
    socket.write(packet(id,type,payload));
    const header=await take(16);
    const size=header.readUInt32LE(12);
    check(header.toString('ascii',0,4)==='ORGB' && header.readUInt32LE(4)===id &&
      header.readUInt32LE(8)===type && size<=1048576);
    return take(size);
  }
  async function inspect(index) {return controller(await read(index,1,word(1)),index);}
  async function list() {
    const count=(await read(0,0)).readUInt32LE();
    check(count<=64);
    const devices=[];
    for (let index=0;index<count;index++) devices.push(await inspect(index));
    return devices;
  }
  async function write(before,colors,allowed) {
    const current=await inspect(before.index);
    check(current.id===before.id && current.mode===before.mode && current.direct && current.colors.equals(before.colors) &&
      colors.length===current.colors.length && allowed());
    const payload=Buffer.alloc(6);
    payload.writeUInt32LE(6+colors.length);
    payload.writeUInt16LE(colors.length/4,4);
    socket.write(packet(current.index,1050,Buffer.concat([payload,colors])));
    const after=await inspect(current.index);
    check(after.id===before.id && after.mode===before.mode && after.colors.equals(colors));
    return after;
  }
  try {
    await once(socket,'connect');
    check((await read(0,40,word(1))).readUInt32LE()>=1);
    socket.write(packet(0,50,Buffer.from('Lastra\0')));
    return await work({list,write});
  } finally {clearTimeout(timer);socket.destroy();}
}

module.exports={connect,solid,controller,packet,word};
