'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const net=require('node:net');
const {once}=require('node:events');
const {tempDir}=require('./helpers/temp-dir');
const {DeskLighting,settings}=require('../src/main/desk-lighting');
const {controller,packet,word,solid,connect}=require('../src/main/openrgb');

function short(value) {const buf=Buffer.alloc(2);buf.writeUInt16LE(value);return buf;}
function str(text) {return Buffer.concat([short(text.length+1),Buffer.from(text+'\0')]);}
function sample(colors,flags=32) {
  const block=Buffer.concat([word(1),str('Board'),str('Vendor'),str(''),str(''),str('private'),str('usb:0'),
    short(1),word(0),str('Direct'),word(0),word(flags),Buffer.alloc(24),word(1),short(0),
    short(1),str('Board'),word(1),word(2),word(2),word(2),short(0),
    short(2),str('1'),word(0),str('2'),word(1),short(2),colors]);
  return Buffer.concat([word(block.length+4),block]);
}

test('OpenRGB controller parsing rejects malformed sizes, reads support and hides serial numbers',()=>{
  const raw=sample(Buffer.alloc(8));
  const result=controller(raw,0);
  assert.equal(result.direct,true);
  assert.doesNotMatch(JSON.stringify(result),/usb|private/);
  assert.equal(controller(sample(Buffer.alloc(8),0),0).direct,false);
  assert.throws(()=>controller(raw.subarray(0,-1),0));
  raw.writeUInt16LE(65535,8);
  assert.throws(()=>controller(raw,0));
});

test('loopback OpenRGB v1 negotiates, reads fragmented frames and verifies a per-LED write',async t=>{
  const writes=[];
  let colors=Buffer.alloc(8);
  const server=net.createServer(socket=>{
    socket.on('error',()=>{});
    let data=Buffer.alloc(0);
    socket.on('data',chunk=>{
      data=Buffer.concat([data,chunk]);
      while (data.length>=16) {
        const size=data.readUInt32LE(12);
        if (data.length<size+16) return;
        const id=data.readUInt32LE(4),type=data.readUInt32LE(8),payload=data.subarray(16,16+size);
        data=data.subarray(16+size);
        if (type===50) continue;
        if (type===1050) {
          writes.push(payload);
          colors=payload.subarray(6);
          continue;
        }
        const reply=packet(id,type,type===1?sample(colors):word(type===40?4:1));
        socket.write(reply.subarray(0,7));
        socket.write(reply.subarray(7));
      }
    });
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  await connect(server.address().port,async client=>{
    const [item]=await client.list();
    const next=solid(8,'#33aaff');
    await assert.rejects(client.write({...item,mode:1},next,()=>true));
    await assert.rejects(client.write(item,next,()=>false));
    await client.write(item,next,()=>true);
    await assert.rejects(client.write(item,next,()=>true));
    assert.deepEqual(colors,next);
  });
  assert.equal(writes.length,1);
  assert.equal(writes[0].toString('hex'),'0e000000020033aaff0033aaff00');
});

const id='abcdef12345678901234';
const target={devices:[id],color:'#00ff00'};
const preset={...target,name:'Meeting',audio:'meeting',workspace:'desk'};
const rule={...target,seconds:5,enabled:true};
const config={version:1,presets:[preset],effects:{timer:rule,alert:rule,cpu:rule,album:rule}};
function setup(t) {
  const file=path.join(tempDir(t,'lastra-desk-'),'desk-lighting.json');
  fs.writeFileSync(file,JSON.stringify(config));
  const events=[];
  const data={colors:Buffer.alloc(4),gaming:false,now:100,token:'one',allowed:true};
  const item=()=>({id,index:0,name:'Device',colors:data.colors,direct:true});
  const transport=async(_port,job)=>job({
    list:async()=>[item()],
    write:async(before,colors,allowed)=>{
      if (!allowed() || !data.colors.equals(before.colors)) throw Error();
      events.push('lights');data.colors=colors;
      return item();
    },
  });
  const audio={snapshot:()=>({presets:[{id:'meeting',token:data.token,channels:[{name:'Audio',saved:42}]}]}),
    change:async()=>{events.push('audio');return {ok:true};}};
  const workspaces={entries:()=>[{id:'desk',name:'Workspace',apps:[{name:'Editor'}]}],
    apply:async()=>{events.push('apps');return {ok:true};}};
  const host=new DeskLighting(file,{allowed:()=>data.allowed,gaming:()=>data.gaming,now:()=>data.now,transport,audio,workspaces});
  t.after(()=>host.cancel());
  const revision=host.snapshot().revision;
  const act=(action,token)=>host.change({action,token,revision,name:'Meeting'});
  return {host,act,data,events};
}

test('scene confirmation shows devices, workspace, apps and audio and is single-use',async t=>{
  const {act,events,host}=setup(t);
  const review=await act('review');
  assert.deepEqual(review.apps,['Editor']);
  assert.deepEqual(review.devices,['Device']);
  assert.equal(review.channels[0].saved,42);
  assert.deepEqual(events,[]);
  assert.equal((await act('apply',review.token)).ok,true);
  assert.deepEqual(events,['lights','audio','apps']);
  assert.equal((await act('apply',review.token)).ok,false);
  assert.equal(host.snapshot().enabled,false);
});

test('changed light, changed endpoint, old consent or locked session stops before the first scene step',async t=>{
  const {act,data,events}=setup(t);
  for (const change of [()=>data.colors=Buffer.alloc(4,8),()=>data.token='two',()=>data.now+=16000,()=>data.allowed=false]) {
    const review=await act('review');
    change();
    assert.equal((await act('apply',review.token)).ok,false);
  }
  assert.deepEqual(events,[]);
});

test('timer, alert, CPU threshold and cover events restore only owned lighting and pause for games',async t=>{
  const {host,act,data,events}=setup(t);
  host.observe('timer');
  assert.deepEqual(events,[]);
  await act('enable');
  for (const key of ['timer','alert','cpu','album']) {
    if (key==='album') host.observeAlbum({artwork:'fixture',trackId:'abc'});
    else host.observe(key,90);
    await host.queue;
    assert.equal(host.snapshot().active,key);
    assert.deepEqual(data.colors,solid(4,target.color));
    data.gaming=true;host.gameChanged();
    await host.queue;
    assert.deepEqual(data.colors,Buffer.alloc(4));
    host.observe('timer');
    await host.queue;
    assert.deepEqual(data.colors,Buffer.alloc(4));
    data.gaming=false;
  }
  assert.equal(events.length,8);
  host.observe('timer');
  await host.queue;
  data.colors=Buffer.alloc(4,123);
  await act('disable');
  assert.deepEqual(data.colors,Buffer.alloc(4,123));
  assert.equal(host.snapshot().enabled,false);
});

test('scene colour override is reviewed and effect switches invalidate the session grant',async t=>{
  const {act,host,events}=setup(t);
  await act('enable');
  const revision=host.snapshot().revision;
  const command={name:'Meeting',revision,color:'#ff0000'};
  const review=await host.change({...command,action:'review'});
  assert.equal((await host.change({...command,action:'apply',color:'#ffffff',token:review.token})).ok,false);
  assert.deepEqual(events,[]);
  assert.equal((await host.change({action:'toggle',name:'alert',revision})).ok,true);
  assert.equal(host.snapshot().enabled,false);
  assert.equal(host.snapshot().effects.find(item=>item.id==='alert').enabled,false);
  assert.equal((await act('enable')).ok,false);
});

test('rejects invalid controller IDs, colours, ports, unknown triggers and durations',()=>{
  for (const patch of [{port:80},{presets:[{...preset,color:'green'}]},{presets:[{...preset,devices:['bad']}]},
    {effects:{unknown:rule}},{effects:{timer:{...rule,seconds:0}}}]) assert.throws(()=>settings({...config,...patch}));
});
