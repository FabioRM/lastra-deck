'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {createHash}=require('node:crypto');
const {once}=require('node:events');
const {setTimeout:sleep}=require('node:timers/promises');
const {WebSocketServer,WebSocket}=require('ws');
const {tempDir}=require('./helpers/temp-dir');
const {DiscordView}=require('../src/main/discord-view');
const {Voicemod}=require('../src/main/voicemod');

function fixture(t) {
  const file=path.join(tempDir(t,'discord-'),'discord.json');
  const app='C:\\Apps\\Discord.exe';
  const id=createHash('sha256').update('exe:'+app.toLowerCase()).digest('hex');
  const f={calls:[],file,allowed:true,reads:0,version:1,
    active:{executable:'discord.exe',id:'1:2',windowId:2,pid:1},
    apps:[{id,level:65,muted:false,binding:{revision:'original'}}]};
  f.view=new DiscordView(file,{available:()=>f.allowed,session:()=>f.version,foreground:()=>f.active,windowsMute:()=>true,
    windows:()=>({desktopWindows:()=>[{path:app}]}),list:()=>f.apps,
    set:(key,value,stamp,valid)=>{assert.equal(key,id);assert.ok(valid());f.calls.push({value,stamp});},
    open:url=>f.calls.push(url),edit:()=>({ok:true}),
    worker:{run:async ()=>{f.reads++;f.hook?.();return 'mic-on,deaf';},dispose(){}}});
  return f;
}

test('Discord reads only opted-in visible controls, verifies the foreground and keeps Windows states separate',async t=>{
  const f=fixture(t);
  assert.equal((await f.view.snapshot()).voice,undefined);
  assert.equal(f.reads,0);
  fs.writeFileSync(f.file,JSON.stringify({channels:[],voice:true}));
  const state=await f.view.snapshot();
  assert.equal(state.windowsMute,true);
  assert.deepEqual(state.voice,{mute:false,deaf:true});
  f.hook=()=>{f.active={...f.active,id:'new'};};
  assert.equal((await f.view.snapshot()).voice,undefined);
  f.active.executable='other.exe';
  await f.view.snapshot();
  assert.equal(f.reads,2);
});

test('Discord channel IDs bind only validated saved links and mixer writes fail after external edits',async t=>{
  const f=fixture(t);
  const channel={name:'One',url:'https://discord.com/channels/123/456'};
  fs.writeFileSync(f.file,JSON.stringify({channels:[channel]}));
  const {channels,mixer}=await f.view.snapshot();
  assert.equal(channels[0].url,undefined);
  await f.view.change({action:'open',id:channels[0].id,url:'https://invalid.example'});
  await f.view.change({action:'up',token:mixer.token});
  f.apps[0].binding.revision='other';
  await assert.rejects(f.view.change({action:'up',token:mixer.token}));
  fs.writeFileSync(f.file,JSON.stringify({channels:[{...channel,url:channel.url+'?redirect=x'}]}));
  assert.equal((await f.view.snapshot()).status,'invalid');
  await assert.rejects(f.view.change({action:'open',id:channels[0].id}));
  assert.deepEqual(f.calls,[channel.url,{value:70,stamp:'original'}]);
});

async function pair(t,code=200) {
  const server=new WebSocketServer({host:'127.0.0.1',port:0});
  await once(server,'listening');
  const f={calls:[],active:true};
  const provider=f.provider=new Voicemod({available:()=>f.active,clientKey:'test-secret',
    connect:()=>new WebSocket('ws://127.0.0.1:'+server.address().port+'/v1/')});
  t.after(()=>{provider.stop();for (const client of server.clients) client.terminate();server.close();});
  f.wait=async condition=>{
    for (let i=0;i<200 && !condition();i++) await sleep(10);
    assert.ok(condition());
  };
  server.on('connection',client=>{
    const report=(actionType,actionObject)=>client.send(JSON.stringify({actionType,actionObject,actionID:null}));
    f.voice=voiceID=>report('voiceChangedEvent',{voiceID});
    client.on('message',raw=>{
      const {action,payload}=JSON.parse(raw);
      f.calls.push({action,payload});
      if (action==='registerClient') client.send(JSON.stringify({action,payload:{status:{code}}}));
      if (action==='getVoices') report('getVoices',{currentVoice:'normal',voices:[
        {id:'normal',friendlyName:'Normal',enabled:true},{id:'low',friendlyName:'Bass',enabled:true},
        {id:'paid',friendlyName:'Unavailable',enabled:false}]});
      if (action==='getHearMyselfStatus') report('toggleHearMyVoice',{value:false});
      if (action==='getVoiceChangerStatus') report('toggleVoiceChanger',{value:true});
      if (action==='toggleHearMyVoice') report(action,{value:true});
      if (action==='toggleVoiceChanger') report('voiceChangerDisabledEvent',{});
    });
  });
  provider.change({action:'connect'});
  await f.wait(()=>provider.status!=='connecting');
  f.volumes=()=>f.calls.filter(x=>x.action==='loadVoice').map(x=>x.payload.voiceID);
  return f;
}

test('Voicemod requires authorization and keeps client keys and unavailable voices out of deck state',async t=>{
  const denied=await pair(t,403);
  assert.equal(denied.provider.snapshot().status,'denied');
  assert.equal(denied.calls.length,1);
  const {provider,wait}=await pair(t);
  const state=provider.snapshot();
  assert.doesNotMatch(JSON.stringify(state),/test-secret|paid/);
  assert.throws(()=>provider.change({action:'select',id:'paid',revision:state.revision}));
  provider.change({action:'hear',revision:state.revision});
  await wait(()=>provider.snapshot().hear);
  assert.throws(()=>provider.change({action:'changer',revision:state.revision}));
  provider.change({action:'changer',revision:provider.snapshot().revision});
  await wait(()=>provider.snapshot().changer===false);
});

test('momentary voices restore once even when the pointer is released before the provider confirms',async t=>{
  const {provider,wait,voice,volumes}=await pair(t);
  const {revision}=provider.snapshot();
  provider.change({action:'press',id:'low',revision});
  provider.change({action:'release',revision});
  await wait(()=>volumes().length===1);
  voice('low');
  await wait(()=>volumes().length===2);
  voice('normal');
  await wait(()=>!provider.snapshot().pending);
  assert.equal(provider.snapshot().voice,'normal');
  assert.deepEqual(volumes(),['low','normal']);
});

test('operator changes override held effects, and leaving the view closes the connection',async t=>{
  const f=await pair(t);
  const {revision}=f.provider.snapshot();
  f.provider.change({action:'press',id:'low',revision});
  await f.wait(()=>f.volumes().length===1);
  f.voice('low');
  await f.wait(()=>f.provider.snapshot().held==='low' && !f.provider.snapshot().pending);
  f.voice('normal');
  await f.wait(()=>!f.provider.snapshot().held);
  f.provider.change({action:'release',revision});
  f.active=false;
  assert.equal(f.provider.snapshot().status,'offline');
  assert.deepEqual(f.volumes(),['low']);
});
