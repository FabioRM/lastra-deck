'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const {ProfileStore} = require('../src/main/profile');
const {tempDir} = require('./helpers/temp-dir');

test('queued profile updates check the revision after previous writes and can restore the backup',async t=>{
  const dir=tempDir(t),file=path.join(dir,'profile.json');
  fs.writeFileSync(file,JSON.stringify({name:'Original',pages:[{id:'home',name:'Home',keys:[]}]}));
  const store=new ProfileStore({file,defaultFile:path.join(dir,'stock.json')});
  store.load();
  const {profile,token}=store.editorSnapshot();
  const first=store.writeInBackground('save',{...profile,name:'First'},token);
  const stale=store.writeInBackground('save',{...profile,name:'Second'},token);
  const updated=await first;
  await assert.rejects(stale,/changed on disk/);
  assert.equal(store.current.name,'First');
  await store.writeInBackground('restore',token,updated.token);
  assert.equal(store.current.name,'Original');
});
