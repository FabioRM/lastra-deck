'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const {tempDir} = require('./helpers/temp-dir');
const {readSettings,exportSettings,readBundle,stageRestore,applyStagedRestore} = require('../src/main/configuration-backup');
const {writeAtomic} = require('../src/main/write-atomic');

test('configuration backup transfers portable settings, strips legacy credentials and protects managed files', t => {
  const root=tempDir(t), source=path.join(root,'source'), target=path.join(root,'target');
  fs.mkdirSync(source); fs.mkdirSync(target);
  const settings = {version:1,weatherApiKey:'plain-key',quotesApiKeyProtected:'sealed-key',
    weather:{place:'Milano',latitude:45,longitude:9,apiKey:'nested-key'}, quotes:{symbols:['AAPL']}};
  const files={'feeds.json':settings,'workspaces.json':{version:1,workspaces:[]},'watchlist.json':{version:1,pins:[]},
    'streaming-watchlist.json':{version:1,titles:[]},
    'snippets.json':{version:1,snippets:[]},'audio-presets.json':{version:1,presets:{}}};
  for (const [name,value] of Object.entries(files)) fs.writeFileSync(path.join(source,name),JSON.stringify(value));
  const file=path.join(root,'bundle.json'), explicit=path.join(root,'custom.json');
  assert.throws(()=>exportSettings(source,path.join(source,'profile-gaming.json')));
  assert.throws(()=>exportSettings(source,path.join(source,'feeds.json')));
  assert.throws(()=>exportSettings(source,explicit,[explicit]));
  exportSettings(source,file);
  const text=fs.readFileSync(file,'utf8');
  assert.doesNotMatch(text,/plain-key|sealed-key|nested-key|ApiKey/);
  for (const bundle of [readBundle(file), {version:1,files}]) {
    fs.writeFileSync(path.join(target,'feeds.json'),JSON.stringify({version:1,quotesApiKeyProtected:'local-only'}));
    stageRestore(target,bundle);
    applyStagedRestore(target);
    assert.deepEqual(readSettings(target),readSettings(source));
    const restored=fs.readFileSync(path.join(target,'feeds.json'),'utf8');
    assert.match(restored,/local-only/);
    assert.doesNotMatch(restored,/plain-key|sealed-key|nested-key/);
  }
});

test('failed restores put back original bytes and remove only newly created settings', t => {
  const dir=tempDir(t), old='{"version":1,"pins":[]}\n';
  fs.writeFileSync(path.join(dir,'watchlist.json'),old);
  const files={'watchlist.json':{version:1,pins:['hardware:cpu']},'audio-presets.json':{version:1,presets:{}},
    'snippets.json':{version:1,snippets:[]}};
  stageRestore(dir,{version:2,files});
  assert.throws(()=>applyStagedRestore(dir,(file,value)=>{
    if (path.basename(file)==='snippets.json') throw Error('simulated lock');
    writeAtomic(file,value);
  }),/simulated lock/);
  assert.deepEqual(fs.readdirSync(dir),['watchlist.json']);
  assert.equal(fs.readFileSync(path.join(dir,'watchlist.json'),'utf8'),old);
  assert.throws(()=>stageRestore(dir,{version:1,files:{'../profile.json':{version:1}}}));
});
