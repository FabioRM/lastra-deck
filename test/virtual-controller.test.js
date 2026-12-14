'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const { EventEmitter }=require('node:events');
const { setTimeout:wait }=require('node:timers/promises');
const {settings,calibrate,connect}=require('../src/main/vjoy');
const {VirtualController}=require('../src/main/virtual-controller');

const env={LASTRA_VJOY_GAME:'Flight.EXE',LASTRA_VJOY_MAPPING:'1,5,X,10',LASTRA_VJOY_DLL:'D:\\sdk\\vJoyInterface.dll'};
const config=settings(env);
test('virtual controller requires an explicit matching simulator and bounded device controls',()=>{
  assert.equal(config.game,'flight.exe');
  for(const value of ['0,1,X,1','1,0,Y,2','1,129,Z,9','1,1,B,7','1,2,X,40','1,2,X,-1','1,2,X,2,3']) {
    assert.equal(settings({...env,LASTRA_VJOY_MAPPING:value}),null);
  }
  assert.equal(settings({...env,LASTRA_VJOY_DLL:'\\\\remote\\files\\vJoyInterface.dll'}),null);
  assert.equal(settings({...env,LASTRA_VJOY_GAME:'*'}),null);
  assert.deepEqual([-1,-.1,0,.1,.55,1].map(x=>calibrate(x,1,32769,10)),[1,16385,16385,16385,24577,32769]);
  assert.throws(()=>calibrate(Infinity,0,9,0));
});

function setup(){
  let visible=true;
  const messages=[];
  const child=Object.assign(new EventEmitter(),{postMessage(data){
    messages.push(data);
    if(data.config) this.emit('message',{ready:true,range:[1,32769]});
    else if(data.stop) setImmediate(()=>this.emit('exit'));
    else this.emit('message',{ack:true});
  },kill(){}});
  return {panel:new VirtualController({config,active:game=>game==='flight.exe' && visible,fork:()=>child}),messages,hide:()=>{visible=false;}};
}
test('only the current session drives vJoy and focus loss releases it without renderer input',async()=>{
  const {panel,messages,hide}=setup();
  const {token}=await panel.change({action:'connect'});
  assert.ok(token);
  const input={action:'input',token,axis:.7,pressed:true};
  assert.equal((await panel.change({...input,token:'stale'})).ok,false);
  assert.equal((await panel.change({...input,axis:2})).ok,false);
  assert.equal((await panel.change(input)).ok,true);
  assert.equal(messages.length,2);
  hide();
  await wait(180);
  assert.equal(messages.at(-1).stop,true);
  assert.equal((await panel.change(input)).ok,false);
});
test('a missing heartbeat expires a live session and stale releases cannot stop the next connection',async()=>{
  const {panel,messages}=setup();
  const old=await panel.change({action:'connect'});
  await wait(530);
  assert.equal(messages.at(-1).stop,true);
  const next=await panel.change({action:'connect'});
  panel.change({action:'stop',token:old.token});
  assert.equal(panel.session.token,next.token);
  panel.stop();
});

if(process.env.LASTRA_TEST_VJOY_DLL) test('x64 driver fixture returns to neutral on release and failed writes',()=>{
  const file=process.env.LASTRA_TEST_VJOY_DLL;
  const current=require('koffi').load(file).func('int current(void)');
  for (const bad of [{device:3},{axis:'Y'},{button:10}]) assert.throws(()=>connect({...config,file,...bad}));
  const client=connect({...config,file});
  assert.equal(current(),1016385);
  client.update(1,true);
  assert.equal(current(),1132769);
  client.update(-1,false);
  assert.equal(current(),1000001);
  client.close();
  assert.equal(current(),16385);
  const broken=connect({...config,file,device:2});
  assert.throws(()=>broken.update(.8,true));
  assert.equal(current(),16385);
});
