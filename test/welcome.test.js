'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {Welcome,highlights} = require('../src/main/welcome');
const {integrationChecks} = require('../src/main/integration-checks');
const {ServiceHealth} = require('../src/main/service-health');

function temp(t) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(),'lastra-setup-'));
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
  return folder;
}

test('welcome distinguishes new installs, upgrades and explicit launches',t=>{
  const folder = temp(t);
  const loaded = (version,automatic=true)=>new Welcome(folder,folder,version,automatic);
  const log = '## Unreleased\n- Future\n## 3.0\n- **Notes** [guide](file.md)\n## 2.0\n- Older\n';
  fs.writeFileSync(path.join(folder,'CHANGELOG.md'),log);
  assert.deepEqual(highlights(log,'3'),[]);
  assert.equal(loaded('2.0',false).pending,undefined);
  assert.equal(loaded('2.0').pending,'setup');
  fs.writeFileSync(path.join(folder,'deck-navigation.json'),'{}');
  assert.equal(loaded('2.0').pending,'notes');
  loaded('2.0').seen();
  assert.ok(!loaded('2.0').pending);
  const upgrade = loaded('3.0');
  assert.deepEqual(upgrade.notes,['Notes guide']);
  assert.equal(upgrade.pending,'notes');
  upgrade.seen();
  assert.ok(!loaded('3.0').pending);
});

test('inline setup accepts only supported links, protects existing IDs and blocks other commands',async t=>{
  const folder = temp(t);
  let allowed = true,called = 0;
  const chatgpt = {file:path.join(folder,'chatgpt.json'),readLinks:()=>JSON.parse(fs.readFileSync(chatgpt.file,'utf8')).links};
  const spotify = {file:path.join(folder,'spotify-account.json'),readSettings:()=>({state:'ready'}),
    async change(command){called++;assert.deepEqual(command,{action:'account-connect'});return {ok:true};}};
  const run = integrationChecks({spotify,providers:{chatgpt},allowed:()=>allowed});
  const add = {provider:'chatgpt',action:'add',name:'Project',url:'https://chatgpt.com/g/g-p-'+'a'.repeat(32)+'/project?x=private'};
  assert.equal(await run({...add,url:'https://example.invalid'}),'invalid');
  assert.equal(await run(add),'saved');
  assert.equal(await run(add),'duplicate');
  assert.ok(!chatgpt.readLinks()[0].url.includes('private'));
  assert.equal(await run({provider:'chatgpt',action:'test'}),'passed');
  const configure = {provider:'spotify',action:'configure',clientId:'1'.repeat(32)};
  assert.equal(await run({...configure,clientId:'wrong'}),'invalid');
  assert.equal(await run(configure),'saved');
  assert.equal(await run({...configure,clientId:'2'.repeat(32)}),'existing');
  assert.equal(JSON.parse(fs.readFileSync(spotify.file)).clientId,configure.clientId);
  assert.equal(await run({provider:'spotify',action:'account-transfer'}),'invalid');
  assert.equal(await run({provider:'spotify',action:'connect'}),'authorizing');
  allowed = false;
  assert.equal(await run({provider:'spotify',action:'connect'}),'blocked');
  assert.equal(called,1);
});

test('provider checks suppress private errors, throttle refresh and use existing local sessions',async()=>{
  let now = 10000;
  const obs = {session:{},view:{status:'connected'},refresh:async()=>{}};
  const run = integrationChecks({obs,allowed:()=>true,now:()=>now,audio:{read(){throw Error('private device');}},
    providers:{vscode:{snapshot:()=>({status:'ready',sessions:[{}]})},claude:{sessions:()=>({status:'offline'})}},
    spotify:{snapshot:async()=>{},session:{state:'connected',sample:{devices:{state:'ready'},sampledAt:now}}}});
  const probe = provider=>run({provider,action:'test'});
  assert.equal(await probe('obs'),'passed');
  assert.equal(await probe('obs'),'busy');
  for (const [provider,result] of [['audio','failed'],['vscode','passed'],['claude','failed'],['spotify','passed']]) {
    now+=2001;
    assert.equal(await probe(provider),result);
  }
  assert.equal(await probe('__proto__'),'invalid');
});

test('manual service check uses an existing entry without appending observations or firing rules',async()=>{
  let alerts = 0;
  const services = new ServiceHealth('unused',{check:async config=>({ok:config.id==='known'}),onResult(){alerts++;}});
  const entry = {config:{id:'known'},history:[],due:Date.now()+60000};
  services.entries.set('known',entry);
  assert.equal(await services.testCurrent(),false);
  services.active = true;
  try {
    assert.equal(await services.testCurrent(),true);
    assert.deepEqual(entry.history,[]);
    assert.equal(services.running.size,0);
    assert.equal(alerts,0);
  } finally { clearTimeout(services.timer); }
});
