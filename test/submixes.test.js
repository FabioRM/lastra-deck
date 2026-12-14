'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {Submixes,readMix}=require('../src/main/submixes');

async function mixer(t,type=2) {
  const f={values:new Map(),writes:[],closed:0,active:true,allow:true};
  const driver={type:()=>type,get:key=>f.values.get(key)??0,
    set:(key,value)=>{f.writes.push({key,value});if (!f.ignore) f.values.set(key,value);},
    connect:()=>{},close:()=>f.closed++};
  f.view=new Submixes({available:()=>f.active,create:()=>driver,delay:async()=>{},
    confirm:async (...args)=>{f.prompt=args;f.review?.();return f.allow;}});
  t.after(()=>f.view.stop());
  await f.view.change({action:'connect'});
  f.read=()=>f.view.snapshot();
  f.run=(action,mix,index,revision=f.read().revision)=>f.view.change({action,mix,index,revision});
  return f;
}

test('standard, Banana and Potato address separate A1 and B1 masters, with per-strip gain layers only on Potato',async t=>{
  for (const [type,bus,strips] of [[1,1,3],[2,3,5],[3,5,8]]) {
    const f=await mixer(t,type);
    const [monitor,stream]=f.read().mixes;
    assert.equal(monitor.bus,0);
    assert.equal(stream.bus,bus);
    assert.equal(stream.strips.length,strips);
    await f.run('down','B1');
    assert.deepEqual(f.writes[0],{key:'Bus['+bus+'].Gain',value:-1});
    await f.run('mute','A1');
    assert.deepEqual(f.writes[1],{key:'Bus[0].Mute',value:1});
    assert.equal(f.read().mixes[1].mute,false);
    await f.run('route','B1',1);
    assert.deepEqual(f.prompt,['B1',1,'route',1]);
    assert.deepEqual(f.writes[2],{key:'Strip[1].B1',value:1});
    if (type===3) {
      await f.run('up','B1',2);
      assert.deepEqual(f.writes[3],{key:'Strip[2].GainLayer[5]',value:1});
    } else await assert.rejects(f.run('up','B1',2));
  }
});

test('operator edits change the snapshot revision and invalidate a pending approval',async t=>{
  const f=await mixer(t);
  const old=f.read();
  f.values.set('Bus[0].Gain',-9.25);
  assert.notEqual(f.read().revision,old.revision);
  assert.equal(f.read().mixes[0].gain,-9.25);
  await assert.rejects(f.run('up','B1',undefined,old.revision));
  f.review=()=>f.values.set('Strip[4].B1',1);
  await assert.rejects(f.run('mute','A1'),/changed/);
  f.allow=false;
  assert.equal((await f.run('route','A1',0)).cancelled,true);
  assert.equal(f.writes.length,0);
});

test('reject invalid routes, unsupported mixers and writes with no readback, disconnect when hidden',async t=>{
  assert.throws(()=>readMix({type:()=>4}));
  const f=await mixer(t);
  await assert.rejects(f.run('route','B1',99));
  await assert.rejects(f.run('up','B2'));
  await assert.rejects(f.run('route','A1','0'));
  assert.equal(f.writes.length,0);
  f.ignore=true;
  await assert.rejects(f.run('down','A1'),/confirm/);
  assert.equal(f.writes.length,1);
  f.active=false;
  assert.equal(f.read().status,'offline');
  assert.equal(f.closed,1);
});
