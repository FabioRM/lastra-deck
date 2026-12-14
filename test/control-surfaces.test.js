'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const dgram=require('node:dgram');
const {once}=require('node:events');
const {setTimeout:wait}=require('node:timers/promises');
const {tempDir}=require('./helpers/temp-dir');
const {ControlSurfaces,normalizeSurfaces}=require('../src/main/control-surfaces');
const {oscPort,oscFloat}=require('../src/main/control-ports');

const midi={name:'Deck',kind:'midi',input:'USB',output:'USB',channel:2,fader:5,bindings:[
  {type:'note',number:1,mode:'tap',key:'mute',shift:'marker',led:'speaker-muted'},
  {type:'note',number:2,mode:'modifier'},
  {type:'cc',number:64,mode:'talk',microphone:'mic'},
  {type:'cc',number:9,mode:'turn',up:'more',down:'less',fineUp:'fine-more',fineDown:'fine-less'},
]};
const osc={name:'Mixer',kind:'osc',port:9000,listen:9001,address:'/track/1',feedback:'/return/1'};
const config=(...devices)=>({version:1,devices});
function setup(t,ports) {
  const events=[],sent=[],commands=[],opened=new Map();
  const context={allowed:true,scope:{}};
  const port=(_cache,item,handlers)=>{
    opened.set(item.name,handlers);
    handlers.pulse();
    return {send:(...args)=>sent.push(args),close:()=>events.push('closed '+item.name)};
  };
  const host=new ControlSurfaces(tempDir(t,'lastra-surfaces-'),{
    context:()=>context,state:()=>true,run:async id=>{commands.push(id);return {ok:true};},
    ports:ports??{midi:port,osc:port},talk:{
      start:(_owner,_token,id)=>events.push('talk '+id),renew:()=>events.push('renew'),stop:()=>events.push('mute'),
    },
  });
  fs.writeFileSync(host.file,JSON.stringify(config(midi,osc)));
  t.after(()=>host.stopAll());
  async function enable(name) {
    const {revision}=await host.edit({action:'list'});
    return host.edit({action:'enable',name,revision});
  }
  return {host,events,commands,sent,opened,context,enable};
}

test('device review binds exact configuration, off by default, individual release and reacquisition',async t=>{
  const {host,enable,events}=setup(t);
  assert.deepEqual(host.snapshot().items,[]);
  await assert.rejects(host.edit({action:'enable',name:'Deck',revision:'stale'}));
  await enable('Deck');
  await enable('Mixer');
  assert.equal(host.snapshot().items.length,2);
  await host.edit({action:'disable',name:'Deck'});
  assert.deepEqual(host.snapshot().items.map(row=>row.name),['Mixer']);
  assert.deepEqual(events,['closed Deck']);
  await enable('Deck');
  assert.equal(host.snapshot().items.length,2);
  fs.writeFileSync(host.file,'{');
  assert.equal((await host.edit({action:'list'})).ok,false);
  assert.deepEqual(host.snapshot().items,[]);
});

test('one tap per edge, channel filtering, modifier, coarse and fine turns and bounded repeat',async t=>{
  const {enable,commands,opened}=setup(t);
  await enable('Deck');
  const {midi:send}=opened.get('Deck');
  send(144,1,127);
  send(145,1,127);
  send(145,1,127);
  await wait(45);
  send(145,1,0);
  send(145,2,127);
  send(145,1,127);
  await wait(45);
  send(177,9,127);
  send(177,9,127);
  await wait(45);
  send(129,2,0);
  send(177,9,1);
  await wait(5);
  assert.deepEqual(commands,['mute','marker','fine-less','more']);
});

test('pedal uses guarded microphone leases and releases on pedal up, disconnect and scope loss',async t=>{
  const {enable,host,events,opened,context}=setup(t);
  await enable('Deck');
  const device=opened.get('Deck');
  device.midi(177,64,127);
  device.pulse();
  device.midi(177,64,0);
  device.midi(177,64,127);
  device.lost();
  assert.deepEqual(events,['talk mic','renew','mute','talk mic','mute','closed Deck']);
  assert.equal(host.snapshot().items.length,0);
  await enable('Deck');
  opened.get('Deck').midi(177,64,127);
  context.scope={};
  opened.get('Deck').pulse();
  assert.deepEqual(events.slice(-3),['talk mic','mute','closed Deck']);
  context.allowed=false;
  await assert.rejects(enable('Deck'));
});

test('LED updates are deduplicated and received MIDI feedback cannot trigger command echoes',async t=>{
  const {enable,host,sent,opened,commands}=setup(t);
  await enable('Deck');
  const device=opened.get('Deck');
  device.pulse();
  device.pulse();
  assert.deepEqual(sent,[[145,1,127]]);
  device.midi(177,5,90);
  assert.equal(host.snapshot().items[0].value,90);
  assert.deepEqual(commands,[]);
  assert.equal(host.change({name:'Deck',value:133}).ok,false);
  assert.equal(host.change({name:'Deck',value:32}).ok,true);
  assert.deepEqual(sent,[[145,1,127],[177,5,32]]);
  assert.equal(host.snapshot().items[0].value,90);
});

test('OSC uses a loopback float in both directions and ignores wrong addresses and out-of-range values',async t=>{
  const peer=dgram.createSocket('udp4');
  peer.bind(0,'127.0.0.1');
  await once(peer,'listening');
  t.after(()=>peer.close());
  const probe=dgram.createSocket('udp4');
  probe.bind(0,'127.0.0.1');
  await once(probe,'listening');
  const listen=probe.address().port;
  probe.close();
  await once(probe,'close');
  const {host,enable}=setup(t,{osc:oscPort});
  fs.writeFileSync(host.file,JSON.stringify(config({...osc,port:peer.address().port,listen})));
  await enable('Mixer');
  for (let i=0;i<100 && host.snapshot().items[0]?.status!=='ready';i++) await wait(10);
  let count=0;
  peer.on('message',()=>count++);
  const message=once(peer,'message',{signal:AbortSignal.timeout(2000)});
  assert.equal(host.change({name:'Mixer',value:127}).ok,true);
  const [packet]=await message;
  assert.ok(packet.equals(oscFloat('/track/1',1)));
  for (const [address,value] of [['/other',1],['/return/1',2],['/return/1',NaN]]) peer.send(oscFloat(address,value),listen,'127.0.0.1');
  await wait(25);
  assert.equal(host.snapshot().items[0].value,undefined);
  peer.send(oscFloat('/return/1',0.5),listen,'127.0.0.1');
  for (let i=0;i<100 && host.snapshot().items[0].value===undefined;i++) await wait(10);
  assert.equal(host.snapshot().items[0].value,64);
  await wait(30);
  assert.equal(count,1);
});

test('rejects duplicate endpoints, ambiguous buttons, direct actions, invalid routes and invalid channels',()=>{
  for (const devices of [[midi,midi],[midi,{...midi,name:'Other'}],[{...midi,channel:0}],[{...midi,fader:64}],
    [{...midi,bindings:[{type:'note',mode:'tap',number:1,action:{type:'launch'}}]}],
    [{...osc,port:osc.listen}],[{...osc,feedback:'*'}]]) assert.throws(()=>normalizeSurfaces(config(...devices)));
});
