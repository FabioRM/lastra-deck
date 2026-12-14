'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {setImmediate:settle}=require('node:timers/promises');
const {AgentAudioReader}=require('../src/main/mcp-audio');
const {ActionHistory}=require('../src/main/action-history');
const {AgentTalk,talkParams}=require('../src/main/mcp-talk');
const {AgentMeeting,AgentMixerPins,pin,meeting}=require('../src/main/mcp-audio-extras');
const {MeetingView}=require('../src/main/meeting-view');

const client={id:'fixture-client'};
const allow=()=>true;
const key='review_this_request';
const reader=new AgentAudioReader({});
const alias=(kind,id)=>reader.alias(client.id,kind,id);
function review() {
  let decision;
  const options={alias:reader.alias.bind(reader),approve:()=>new Promise(resolve=>{decision=resolve;}),
    canReview:allow,history:new ActionHistory(),confirmation:{timeoutMs:100,intervalMs:10}};
  return {options,decide:async result=>{decision(result);await settle();}};
}

test('mixer pin requests recheck the selected app, prior state and approval before persisting a change',async()=>{
  const {options,decide}=review();
  const app={id:'app-id',name:'Player',pinned:false,online:true,canPin:true};
  let writes=0;
  const pins=new AgentMixerPins({...options,read:()=>[app],write:(_,value)=>{writes++;app.pinned=value;}});
  const args=pin.params({command:'request',before:false,pinned:true,target:alias('app',app.id),idempotencyKey:key});
  assert.throws(()=>pin.params({...args,pinned:'yes'}));
  const pending=pins.change(client,args,allow);
  assert.equal(writes,0);
  app.online=false;
  await decide(true);
  assert.equal(pins.change(client,args,allow).status,'stale');
  assert.equal(pending.status,'awaiting_confirmation');
  assert.equal(writes,0);
  app.online=true;
  const retry={...args,idempotencyKey:key+'2'};
  pins.change(client,retry,allow);
  await decide(true);
  assert.equal(pins.change(client,retry,allow).status,'confirmed');
  assert.equal(writes,1);
});

test('call controls expose only the foreground meeting and verify the resulting meeting button',async()=>{
  const {options,decide}=review();
  let actions='leave,mute,camera-off';
  const window={id:'teams-window',windowId:123n,pid:91,executable:'ms-teams.exe'};
  const calls=[];
  const view=new MeetingView('teams',{platform:'win32',allowed:allow,foreground:()=>window,windowsMute:()=>true,
    agenda:{forMeeting:async()=>({join:'private-link',subject:'private-event'})},
    worker:{async run(_script,{env}) {
      const action=env.LASTRA_CALL_ACTION;
      if (action==='read') return actions;
      calls.push(action);
      actions='leave,unmute,camera-off';
      return 'sent';
    }}});
  const agent=new AgentMeeting({...options,active:()=>view});
  assert.equal(agent.context(client.id).status,'unavailable');
  await view.snapshot();
  const context=agent.context(client.id);
  assert.deepEqual(context.controls,['mute','camera-off']);
  assert.doesNotMatch(JSON.stringify(context),/private|teams-window|123n/);
  const args=meeting.params({command:'request',control:'mute',target:context.target,before:context.before,idempotencyKey:key});
  assert.throws(()=>meeting.params({...args,control:'unmute'}));
  assert.throws(()=>agent.change({id:'another'},args,allow));
  agent.change(client,args,allow);
  assert.deepEqual(calls,[]);
  await decide(true);
  assert.equal(agent.change(client,args,allow).status,'confirmed');
  assert.deepEqual(calls,['mute']);
  const muted=agent.context(client.id);
  assert.ok(muted.muted);
  const second={...args,control:'camera-off',before:muted.before,idempotencyKey:key+'2'};
  agent.change(client,second,allow);
  window.windowId=124n;
  await decide(true);
  assert.equal(agent.change(client,second,allow).status,'stale');
  assert.deepEqual(calls,['mute']);
});

function talkFixture() {
  const {options,decide}=review();
  let now=0,connected=true;
  const input={id:'mic-id',muted:true,name:'Fixture'};
  const talk={start(owner,token,id) {
    assert.equal(id,input.id);
    input.muted=false;
    this.lease={owner,token,phase:'talking'};
  },renew(owner) {assert.equal(this.lease.owner,owner);},async cancel(owner) {
    assert.equal(this.lease.owner,owner);
    this.lease=null;
    input.muted=true;
  }};
  const agent=new AgentTalk({...options,now:()=>now,talk,read:()=>({inputs:[input]})});
  const change=args=>agent.change(client,talkParams(args),()=>connected);
  const start=()=>change({command:'request',target:alias('input',input.id),idempotencyKey:key});
  const send=(command,request)=>change({command,request});
  return {agent,decide,input,start,send,advance:ms=>{now+=ms;agent.check();},disconnect:()=>{connected=false;agent.check();}};
}

test('agent push-to-talk waits for approval and a fresh renewal, cancels after disconnection and never replays input',async()=>{
  const f=talkFixture();
  const {request}=f.start();
  f.send('renew',request);
  assert.ok(f.input.muted);
  await f.decide(true);
  assert.equal(f.send('status',request).status,'approved');
  assert.ok(f.input.muted);
  assert.equal(f.send('renew',request).status,'talking');
  assert.ok(!f.input.muted);
  f.disconnect();
  await settle();
  assert.ok(f.input.muted);
  assert.equal(f.agent.records.get(request).status,'confirmed');
  assert.throws(()=>f.send('renew',request));
});

test('expired, declined and released microphone reviews cannot be renewed',async()=>{
  for (const reason of ['expired','declined','cancelled','confirmed']) {
    const f=talkFixture();
    const {request}=f.start();
    await f.decide(reason!=='declined');
    if (reason==='expired') f.advance(1001);
    if (reason==='cancelled') f.send('release',request);
    if (reason==='confirmed') {f.send('renew',request);f.advance(30000);await settle();}
    assert.equal(f.send('renew',request).status,reason);
    assert.ok(f.input.muted);
    assert.equal(f.start().request,request);
  }
});
