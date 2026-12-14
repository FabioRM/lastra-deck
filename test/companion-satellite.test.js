'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const net=require('node:net');
const {once}=require('node:events');
const {setTimeout:wait}=require('node:timers/promises');
const {CompanionSatellite,endpoint,position}=require('../src/main/companion-satellite');
const request={action:'connect',host:'127.0.0.1',port:16622};
const camera='KEY-STATE DEVICEID=lastra01 KEY=0/0 COLOR=#FF0000 TEXTCOLOR=#ffffff TEXT=Q2FtZXJhIDE= PRESSED=0 LOCATION=1/0/0\n';

function fixture(t) {
  let allowed=true,now=0;
  const peers=[];
  const surface=new CompanionSatellite({allowed:()=>allowed,now:()=>now,connect:()=>{
    const socket=Object.assign(new EventEmitter(),{lines:[],write(line){this.lines.push(line);},setEncoding(){},setNoDelay(){},destroy(){this.destroyed=true;}});
    peers.push(socket);
    return socket;
  }});
  t.after(()=>surface.stop());
  return {surface,peers,lock:()=>{allowed=false;},advance:n=>{now+=n;surface.tick();}};
}

test('Satellite checks address, port and 4×2 positions, rejects older APIs and handles bad peers',t=>{
  for (const host of ['public.example','8.8.8.8','172.32.0.1','127.0.0.1\nQUIT','::1']) assert.ok(!endpoint(host,16622));
  assert.ok(endpoint('172.16.0.2',16622));
  assert.ok(!endpoint('127.0.0.1',80));
  assert.deepEqual(['0','1/3','8','2/1','0/4','-1'].map(position),[0,7,-1,-1,-1,-1]);
  const {surface,peers}=fixture(t);
  surface.change(request);
  peers[0].emit('data','BEGIN ApiVersion=1.5.0\n');
  assert.equal(surface.snapshot().status,'incompatible');
  surface.change(request);
  peers[1].emit('data','BEGIN ApiVersion=1.6.1\r\nADD-DEVICE ERROR\n');
  assert.equal(surface.snapshot().status,'rejected');
  surface.change(request);
  peers[2].emit('data','A'.repeat(8193));
  assert.equal(surface.snapshot().status,'invalid');
});

test('Satellite re-negotiates on reconnect, clears stale state, and never replays input after a lock or timeout',t=>{
  const {surface,peers,advance,lock}=fixture(t);
  surface.change(request);
  const old=peers[0];
  old.emit('data','BEGIN ApiVersion=1.14.0\n');
  assert.equal(old.lines.length,0);
  old.emit('data','CAPS ROTARY_AMOUNT=1 NONSQUARE=1\nADD-DEVICE OK DEVICEID=lastra01\n'+camera);
  const {session,keys}=surface.snapshot();
  const turn={action:'rotate',amount:3,key:0,revision:keys[0].revision,session};
  assert.ok(surface.change(turn).ok);
  old.emit('data',camera);
  assert.ok(!surface.change(turn).ok);
  advance(2000);
  assert.match(old.lines.at(-1),/^PING /);
  surface.snapshot();
  advance(3000);
  surface.snapshot();
  advance(1100);
  assert.equal(surface.snapshot().status,'retry');
  assert.deepEqual(surface.snapshot().keys,[]);
  advance(1000);
  const next=peers[1];
  old.emit('data',camera);
  next.emit('data','BEGIN ApiVersion=1.9.0\nADD-DEVICE OK\n'+camera);
  const restarted=surface.snapshot();
  assert.ok(!surface.change({...turn,revision:restarted.keys[0].revision}).ok);
  assert.ok(!surface.change({...turn,session:restarted.session,revision:restarted.keys[0].revision}).ok);
  assert.equal(next.lines.length,1);
  lock();
  advance(1);
  assert.equal(surface.snapshot().status,'off');
  assert.ok(next.destroyed);
});

test('an actual loopback Satellite connection drives a simulated ATEM preview key and receives independent program tally',async t=>{
  const server=net.createServer();
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const surface=new CompanionSatellite({allowed:()=>true});
  let peer;
  t.after(()=>{surface.stop();peer?.destroy();server.close();});
  const connected=once(server,'connection');
  surface.change({...request,port:server.address().port});
  [peer]=await connected;
  let input='';
  peer.on('data',chunk=>{input+=chunk;});
  const until=async predicate=>{
    for (let i=0;i<100;i++) {if (predicate()) return;await wait(15);}
    assert.fail('Timed out waiting for the local Satellite peer');
  };
  peer.write('BEGIN CompanionVersion=4.0 ApiVer');
  peer.write('sion=1.10.0\r\nCAPS SUBSCRIPTIONS=1\n');
  await until(()=>input.includes('ADD-DEVICE'));
  assert.match(input,/KEYS_TOTAL=8 KEYS_PER_ROW=4 BITMAPS=0/);
  peer.write('ADD-DEVICE OK\nPING beat\n'+camera.replace('#FF0000','#000000'));
  await until(()=>input.includes('PONG beat') && surface.snapshot().keys[0]);
  const current=surface.snapshot();
  assert.equal(current.keys[0].text,'Camera 1');
  const tap={action:'tap',session:current.session,key:0,revision:current.keys[0].revision};
  assert.ok(surface.change(tap).ok);
  await until(()=>input.includes('PRESSED=0'));
  assert.match(input,/KEY-PRESS DEVICEID=lastra01 KEY=0 PRESSED=1\nKEY-PRESS DEVICEID=lastra01 KEY=0 PRESSED=0\n/);
  assert.equal(surface.snapshot().keys[0].color,'#000000');
  peer.write(camera);
  await until(()=>surface.snapshot().keys[0].color==='#FF0000');
  assert.ok(!surface.change(tap).ok);
  surface.stop();
});
