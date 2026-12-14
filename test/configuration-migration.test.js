'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {tempDir}=require('./helpers/temp-dir');
const {exportSettings,readBundle,stageRestore,restoreWithProgress,migrationSummary}=require('../src/main/configuration-backup');

test('configuration migration includes each activity, service checks, favourites and mixer pins without client credentials',async t=>{
  const root=tempDir(t);
  const target=path.join(root,'target');
  const source=path.join(root,'source');
  fs.mkdirSync(source);
  fs.mkdirSync(target);
  const settings={
    'audio-pins.json':{version:1,pins:[{id:'a'.repeat(64),name:'Example'}]},
    'deck-page-lists.json':{version:1,activities:{work:{favorites:['home'],recent:['sensitive']}}},
    'service-checks.json':{version:1,checks:[{id:'host',name:'Gateway',kind:'ping',target:'127.0.0.1'}]},
    'monitoring.json':{version:1,intervals:{}},
    'activity-rules.json':{version:1,contexts:[{kind:'game',app:'sample.exe'}]},
    'hardware-thresholds.json':{version:1,rules:[]},
    'stats-selection.json':{version:1,selected:null},
    'agent-access.json':{secret:'account-secret'},
    'clipboard-pins.json':{secret:'account-secret'},
    'home-assistant.json':{secret:'account-secret'},
  };
  for (const suffix of ['','-work','-meeting','-gaming','-streaming']) {
    settings['profile'+suffix+'.json']={name:'Activity',keys:[]};
  }
  for(const [name,value] of Object.entries(settings)) fs.writeFileSync(path.join(source,name),JSON.stringify(value));
  const file=path.join(root,'copy.json');
  exportSettings(source,file);
  const bundle=readBundle(file);
  assert.doesNotMatch(JSON.stringify(bundle),/account-secret|sensitive/);
  assert.match(migrationSummary(bundle),/Agent clients/);
  assert.match(migrationSummary(bundle),/127\.0\.0\.1/);
  stageRestore(target,bundle);
  const events=[];
  await restoreWithProgress(target,step=>events.push(step));
  assert.equal(events.length,12);
  assert.equal(events.at(-1).index,events.length-1);
  assert.equal(fs.readdirSync(target).filter(file=>file.startsWith('profile')).length,5);
  assert.ok(fs.existsSync(path.join(target,'service-checks.json')));
  settings['service-checks.json'].checks=[{id:'web',kind:'http',name:'Web',target:'https://example.org/?token=sensitive'}];
  fs.writeFileSync(path.join(source,'service-checks.json'),JSON.stringify(settings['service-checks.json']));
  exportSettings(source,file);
  const redacted=readBundle(file);
  fs.writeFileSync(path.join(source,'profile.json'),JSON.stringify({
    keys:[{id:'secret',action:{type:'text',text:'password=account-secret'}}],
  }));
  assert.throws(()=>exportSettings(source,file));
  assert.doesNotMatch(fs.readFileSync(file,'utf8'),/account-secret/);
  assert.doesNotMatch(JSON.stringify(redacted),/sensitive/);
  assert.equal(redacted.files['service-checks.json'],undefined);
  assert.match(migrationSummary(redacted),/query strings/);
});

test('cancelling after a replacement and a creation restores original bytes and removes pending writes',async t=>{
  const root=tempDir(t),file=path.join(root,'profile.json');
  fs.writeFileSync(file,'{"keys":[] }\r\n');
  const files={'profile.json':{name:'Imported',keys:[]},'profile-work.json':{keys:[]},'profile-meeting.json':{keys:[]}};
  stageRestore(root,{version:2,files});
  await assert.rejects(restoreWithProgress(root,({index})=>index<2),{code:'RESTORE_CANCELLED'});
  assert.equal(fs.readFileSync(file,'utf8'),'{"keys":[] }\r\n');
  assert.deepEqual(fs.readdirSync(root),['profile.json']);
  for (const [name,data] of Object.entries({
    'service-checks.json':{checks:[{kind:'http',target:'https://x/'}]},
    'audio-pins.json':{pins:[{id:'bad'}]},
    'activity-rules.json':{contexts:[{kind:'invalid'}]},
    'deck-page-lists.json':{activities:{unknown:{favorites:[]}}},
  })) assert.throws(()=>stageRestore(root,{version:2,files:{[name]:{version:1,...data}}}));
  assert.deepEqual(fs.readdirSync(root),['profile.json']);
});
