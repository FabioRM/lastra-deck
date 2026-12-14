'use strict';

const {spawn,execFile}=require('node:child_process');
const {promisify}=require('node:util');
const path=require('node:path');
const dgram=require('node:dgram');
const {createInterface}=require('node:readline');
const {compileDotNetHelper}=require('./dotnet-helper');
const {oscPacket}=require('./connector-commands');

function midiHelper(cache) {
  return compileDotNetHelper({cache,source:path.join(__dirname,'midi-surface.cs'),exeName:'LastraMidi.exe',
    args:['/target:exe','/optimize+','/r:System.Web.Extensions.dll']});
}

async function midiDevices(cache) {
  if (process.platform!=='win32') return {inputs:[],outputs:[]};
  const {stdout}=await promisify(execFile)(await midiHelper(cache),[],{windowsHide:true,timeout:5000,maxBuffer:65536});
  return JSON.parse(stdout);
}

async function midiPort(cache,config,handlers) {
  if (process.platform!=='win32') throw Error('Windows MIDI required');
  const exe=await midiHelper(cache);
  if (!handlers.active()) throw Error();
  const child=spawn(exe,[config.input,...(config.output?[config.output]:[])],{windowsHide:true,stdio:['pipe','pipe','ignore']});
  let alive=Date.now(),closed=false;
  const check=setInterval(()=>{if (Date.now()-alive>1800) handlers.lost();},500);
  check.unref();
  const reader=createInterface({input:child.stdout});
  function close() {
    if (closed) return;
    closed=true;
    clearInterval(check);
    reader.close();
    child.stdin.end();
    if (child.exitCode===null) setTimeout(()=>{if (child.exitCode===null) child.kill();},800).unref();
  }
  function lost() { if (!closed) handlers.lost(); }
  child.on('error',lost);
  child.once('exit',lost);
  child.stdin.on('error',lost);
  child.stdout.on('error',lost);
  reader.on('line',line=>{
    if (closed || !handlers.active()) return;
    if (line==='ready' || line==='alive') {
      alive=Date.now();
      handlers.pulse();
    } else if (/^\d{1,8}$/.test(line)) {
      const value=Number(line);
      handlers.midi(value&255,(value>>8)&127,(value>>16)&127);
    }
  });
  return {close,send(status,number,value) {
    if (!closed && config.output && !child.stdin.write(String(status|(number<<8)|(value<<16))+'\n')) lost();
  }};
}

// One float argument. Verify the whole padded address and type tag before accepting feedback.
function oscFloat(address,value) {
  const packet=oscPacket({address,args:[0.5]});
  packet.writeFloatBE(value,packet.length-4);
  return packet;
}

function oscPort(_cache,config,handlers) {
  const socket=dgram.createSocket('udp4');
  const prefix=oscFloat(config.feedback,0).subarray(0,-4);
  let closed=false;
  socket.on('error',()=>handlers.lost());
  socket.on('message',(packet,remote)=>{
    if (closed || remote.address!=='127.0.0.1' || packet.length!==prefix.length+4 ||
        !prefix.equals(packet.subarray(0,-4))) return;
    const value=packet.readFloatBE(prefix.length);
    if (value>=0 && value<=1 && handlers.active()) handlers.value(Math.round(value*127));
  });
  socket.bind(config.listen,'127.0.0.1',()=>{if (!closed) handlers.pulse();});
  return {close(){closed=true;socket.close();},send(_status,_number,value){
    if (!closed) socket.send(oscFloat(config.address,value/127),config.port,'127.0.0.1');
  }};
}

module.exports={midiDevices,midiPort,oscPort,oscFloat};
