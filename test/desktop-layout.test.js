'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {DesktopTools} = require('../src/main/desktop-tools');
const {zoneRect} = require('../src/main/desktop-layout');

function fixture() {
  const row = {path:'C:\\apps\\notes.exe',title:'Draft',id:'987:1234'};
  const state = {session:1,visible:true,hash:'abc',ok:true,calls:[],picks:0,
    screens:[{id:2,name:'Projector',area:{x:-1921,y:0,width:1921,height:1001}}],
    bounds:{x:4,y:3,width:800,height:640},file:'C:\\tools\\VirtualDesktop11.exe'};
  const reader = {desktopWindows:() => [{...row}],bounds:() => ({...state.bounds}),
    place:(id,file,rect) => {state.calls.push({id,file,rect});state.bounds = rect;return true;}};
  const tools = new DesktopTools('missing-fixture.json',{windows:() => reader,available:() => state.visible,
    identify:() => 'stamp',layout:{
      session:() => state.session,displays:() => structuredClone(state.screens),
      pick:async () => {state.picks++;return state.file;},
      digest:async () => state.hash,approve:async () => {state.review?.();return state.ok;},
      run:async (file,args) => state.calls.push({file,args}),
    }});
  tools.snapshot();
  return Object.assign(state,{row,prepare:async () => (await tools.change({id:row.id,action:'arrange'})).token,
    move:(token,options) => tools.change({id:row.id,action:'move',token,...options})});
}

test('zone edges tile odd-sized displays in physical pixels and plans cannot be replayed',async () => {
  const f = fixture();
  const area = f.screens[0].area;
  assert.deepEqual(zoneRect(area,'nw'),{x:-1921,y:0,width:961,height:501});
  const token = await f.prepare();
  await f.move(token,{display:0,zone:'se',x:9999});
  assert.deepEqual(f.calls,[{id:f.row.id,file:f.row.path,rect:{x:-960,y:501,width:960,height:500}}]);
  await assert.rejects(f.move(token,{display:0,zone:'left'}),/Refresh/);
  for (const zone of ['__proto__','bad',null]) assert.throws(() => zoneRect(area,zone));
});

test('moving windows fails closed after changes to session, title, screen, bounds or eligibility',async () => {
  for (const change of [f => f.screens[0].area.x++,f => f.session++,f => f.bounds.x++,f => f.row.title = 'New',
    f => f.visible = false,f => f.row.path = 'C:\\Windows\\explorer.exe']) {
    const f = fixture(), token = await f.prepare();
    change(f);
    await assert.rejects(f.move(token,{display:0,zone:'nw'}));
    assert.deepEqual(f.calls,[]);
  }
});

test('virtual moves use only the picked session helper with a checked handle and verified destination',async () => {
  const f = fixture();
  await f.move(await f.prepare(),{desktop:3,file:'bad.exe',handle:'99'});
  assert.deepEqual(f.calls,[{file:f.file,args:['/GetDesktop:2','/MoveWindowHandle:1234','/GetDesktop:2','/IsWindowHandleOnDesktop:1234']}]);
  await f.move(await f.prepare(),{desktop:1});
  assert.equal(f.picks,1);
  f.hash = 'changed';
  await assert.rejects(f.move(await f.prepare(),{desktop:1}),/Refresh/);
  assert.equal(f.calls.length,2);
  f.session++;
  f.ok = false;
  assert.equal((await f.move(await f.prepare(),{desktop:1})).cancelled,true);
  assert.equal(f.picks,2);
});

test('reject invalid desktops, helper substitution and stale approvals before starting the process',async () => {
  for (const desktop of [0,13,'1',1.5,null]) {
    const f = fixture();
    await assert.rejects(f.move(await f.prepare(),{desktop}));
    assert.equal(f.picks,0);
  }
  const f = fixture();
  f.review = () => {f.session++;};
  await assert.rejects(f.move(await f.prepare(),{desktop:12}));
  f.file = 'C:\\other.exe';
  await assert.rejects(f.move(await f.prepare(),{desktop:12}));
  assert.deepEqual(f.calls,[]);
});
