'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {validateProfile} = require('../src/main/profile');
const {describe,sceneNames,scenePages,capture,record,candidate} = require('../src/shared/page-builder');

function fixture() {
  return validateProfile({name:'Test',grid:{cols:6,rows:2},pages:[{id:'home',name:'Home',apps:['example.exe'],keys:[
    { id:'first',label:'Source',span:{cols:2},action:{type:'hotkey',keys:'ctrl+a',targetApps:['example.exe']} },
  ],widgets:[{id:'reading',type:'system-metric',layout:{column:2,row:0,cols:1,rows:1}}]}]});
}

test('Italian and English descriptions only use known catalog entries, with a collision-free preview', () => {
  const profile = fixture(), before = JSON.stringify(profile);
  const a = describe(profile,'Home','riunione, musica, meteo, CPU, GPU, RAM, calendario, microfono');
  const b = describe(profile,'Home','meeting music weather CPU GPU ram calendar microphone');
  assert.equal(JSON.stringify(profile),before);
  const kinds = plan => plan.pages.flatMap(page => page.widgets.map(w=>[w.type,w.settings]));
  assert.deepEqual(kinds(a),kinds(b));
  assert.equal(a.pages[0].name,'Home 2');
  assert.ok(a.requirements.some(text=>text.includes('Feeds')));
  const result = validateProfile(candidate(profile,a));
  assert.equal(result.pages.length,a.pages.length+1);
  assert.equal(kinds(a).filter(([key])=>key==='next-event').length,1);
  assert.throws(()=>describe(profile,'Invalid','https://example.org/run'));
  const all = describe(profile,'More','audio meeting meteo forecast aqi rss json clock spotify netflix telemetry');
  assert.ok(all.pages.length > 1);
  validateProfile(candidate(profile,all));
  assert.throws(()=>describe({...profile,pages:Array(16).fill(profile.pages[0])},'Limit','clock'));
});

test('OBS presets use exact names and stable IDs, including beyond a single page', () => {
  const profile = fixture();
  const scenes = Array.from({length:22},(_,i)=>'Camera ' + i);
  const state = {status:'connected',scenes};
  const pages = scenePages(profile,'Live',scenes,'program',state);
  const reordered = scenePages(profile,'Live',[...scenes].reverse(),'program',{...state,scenes:[...scenes].reverse()});
  const keys = plan => plan.pages.flatMap(page=>page.keys.filter(Boolean));
  assert.deepEqual(keys(pages),keys(reordered));
  assert.equal(keys(pages).length,22);
  assert.ok(keys(pages).every(key=>key.confirm.mode==='prompt' && key.action.bus==='program'));
  validateProfile(candidate(profile,pages));
  const preview = scenePages(profile,'Ready',['Camera 1'],'preview',state);
  assert.equal(keys(preview)[0].action.bus,'preview');
  assert.equal(keys(preview)[0].confirm,undefined);
  assert.throws(()=>scenePages(profile,'Live',['Missing'],'program',state));
  assert.throws(()=>sceneNames({status:'disconnected',scenes}));
  assert.deepEqual(sceneNames({status:'connected',scenes:['B','A','B','','\n',null]}),['A','B']);
});

test('recording preserves target restrictions and existing keys, skips occupied space and requires confirmation', () => {
  const profile = fixture();
  const page = profile.pages[0];
  const step = capture(profile,page,0);
  const plan = record(profile,page,'Run',[step,{action:{type:'delay',ms:250}},step]);
  assert.equal(plan.index,3);
  assert.equal(page.keys[3],undefined);
  step.action.keys='ctrl+x';
  const after = validateProfile(candidate(profile,plan));
  assert.deepEqual(after.pages[0].apps,page.apps);
  const added = after.pages[0].keys[3];
  assert.deepEqual(added.action.steps,[page.keys[0].action,{type:'delay',ms:250},page.keys[0].action]);
  assert.equal(added.confirm.mode,'prompt');
  assert.deepEqual(after.pages[0].widgets,page.widgets);
});

test('capture resolves linked controls as a snapshot and rejects unsuitable gestures or invalid recordings', () => {
  const profile = fixture(), page = profile.pages[0];
  profile.controlBindings = [{id:'shared',label:'Shared',action:{type:'media',key:'next'}}];
  page.keys.push(null,null,{id:'linked',label:'Linked',controlId:'shared'});
  const step = capture(profile,page,3);
  assert.deepEqual(step.action,profile.controlBindings[0].action);
  assert.notEqual(step.action,profile.controlBindings[0].action);
  assert.throws(()=>record(profile,page,'bad',Array(21).fill(step)));
  assert.throws(()=>record(profile,page,'bad',[step,{action:{type:'delay',ms:10001}}]));
  assert.throws(()=>record(profile,page,'bad',[{action:{type:'delay',ms:5}}]));
  page.keys[0].release = {type:'media',key:'next'};
  assert.throws(()=>capture(profile,page,0));
  assert.throws(()=>capture(profile,page,1));
  assert.throws(()=>record(profile,{},'bar',[step]));
  page.grid={cols:3,rows:1};
  assert.throws(()=>record(profile,page,'full',[step]));
});
