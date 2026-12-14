'use strict';

const {test} = require('node:test');
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const {tempDir} = require('./helpers/temp-dir');
const {treemap} = require('../src/editor/storage');
const {scan,review,recycle,categories} = require('../src/main/storage-map');
const {dockerUsage,prune,disks} = require('../src/main/developer-storage');
const {storageTools} = require('../src/main/storage-tools');

test('folder scan is bounded, excludes link traversal and preserves treemap area',async t=>{
  const root=tempDir(t,'lastra-scan-');
  const folder=path.join(root,'nested');
  await fs.mkdir(folder);
  await fs.writeFile(path.join(root,'small'),'123');
  await fs.writeFile(path.join(folder,'large'),'1234567');
  await fs.symlink(root,path.join(folder,'cycle'),process.platform==='win32'?'junction':'dir');
  const report=await scan(root);
  assert.equal(report.bytes,10);
  assert.equal(report.files,2);
  assert.equal(report.skipped,1);
  assert.equal(report.largest[0].name,'large');
  assert.equal(report.folders[0].name,'nested');
  const tiles=treemap(report.children,0,0,100,100);
  assert.deepEqual(tiles.map(tile=>tile.width*tile.height),[7000,3000]);
  assert.equal((await scan(root,{limit:1})).partial,true);
  await assert.rejects(scan(root,{signal:AbortSignal.abort()}));
  await assert.rejects(scan(path.join(folder,'cycle')));
});

test('cleanup skips changed files, links, recent items, unrelated entries and failed trash operations',async t=>{
  const folder=tempDir(t,'lastra-trash-');
  const base={folder,older:14,match:/^[^\\/]+\.tmp$/};
  for (const name of ['keep.txt','one.tmp','two.tmp','three.tmp','four.tmp'])
    await fs.writeFile(path.join(folder,name),'123');
  await fs.link(path.join(folder,'four.tmp'),path.join(folder,'linked.tmp'));
  assert.equal((await review(base)).files.length,0);
  const now=Date.now()+16*86400000;
  const plan=await review(base,undefined,now);
  assert.equal(plan.files.length,3);
  assert.equal(plan.bytes,9);
  await fs.writeFile(path.join(folder,'two.tmp'),'changed');
  const moved=[];
  const options={allowed:()=>true,now:()=>now,free:async()=>50,
    trash:async file=>{
      if (path.basename(file)==='three.tmp') throw Error('Trash unavailable');
      moved.push(path.basename(file));
    }};
  const result=await recycle(plan,options);
  assert.deepEqual(result,{moved:1,bytes:3,skipped:2,freed:0});
  assert.deepEqual(moved,['one.tmp']);
  await assert.rejects(recycle(plan,{...options,now:()=>plan.expires}));
  await assert.rejects(recycle(plan,{...options,allowed:()=>false}));
  assert.equal(await fs.readFile(path.join(folder,'three.tmp'),'utf8'),'123');
  const pip=categories().find(item=>item.id==='pip');
  assert.ok(pip.match.test('a/b/c/d/e/'+'f'.repeat(56)+'.body'));
  assert.ok(!pip.match.test('../unrelated'));
});

function engine() {
  const calls=[];
  const context={status:'local',key:'test',name:'local'};
  const data={Images:[{ID:'image',Size:400,Containers:0}],LayersSize:300,BuildCache:[{ID:'layer',Size:40,InUse:false}]};
  const provider={enabledContext:'test',context:async()=>context,async json(_ctx,route,options) {
    if (route==='/info') return {ID:'engine'};
    if (route==='/system/df') return data;
    assert.equal(options.method,'POST');
    calls.push(route);
    return {SpaceReclaimed:20};
  }};
  return {provider,calls,data,context};
}

test('Docker cleanup only uses its two prune endpoints and rejects remote, disabled or changed inventories',async()=>{
  const {provider,calls,data,context}=engine();
  const plan=await dockerUsage(provider);
  assert.equal(plan.view.images.bytes,300);
  assert.equal(plan.view.cache.bytes,40);
  await assert.rejects(prune(provider,plan,'volumes',()=>true));
  await assert.rejects(prune(provider,plan,'cache',()=>false));
  data.Images[0].Containers=1;
  await assert.rejects(prune(provider,plan,'images',()=>true));
  provider.enabledContext=null;
  await assert.rejects(prune(provider,plan,'cache',()=>true));
  provider.enabledContext='test';
  assert.equal(calls.length,0);
  assert.equal((await prune(provider,plan,'cache',()=>true)).bytes,20);
  assert.equal((await prune(provider,await dockerUsage(provider),'images',()=>true)).bytes,20);
  assert.deepEqual(calls.map(route=>route.split('?')[0]),['/build/prune','/images/prune']);
  context.status='remote';
  assert.equal((await dockerUsage(provider)).view.status,'remote');
  await assert.rejects(prune(provider,plan,'cache',()=>true));
  context.status='local';
  provider.json=async()=>{throw Error('offline');};
  assert.equal((await dockerUsage(provider)).view.status,'offline');
});

test('only registered WSL names map to disk sizes, without starting a distribution',async t=>{
  const folder=tempDir(t,'lastra-vhd-');
  await fs.writeFile(path.join(folder,'ext4.vhdx'),'abcde');
  const wsl={snapshot:async()=>({status:'ready',distributions:[{name:'fixture',version:2,state:'stopped'}]})};
  const report=await disks(wsl,undefined,async()=>[{name:'fixture',folder}],'win32',null);
  assert.deepEqual(report.items.find(item=>item.name==='fixture'),{name:'fixture',bytes:5,state:'stopped'});
});

test('renderer requests cannot choose removal paths, fabricate a review or operate while locked',async()=>{
  let allowed=true;
  const tools=storageTools({allowed:()=>allowed,owner:()=>({}),dialog:{},trash:()=>assert.fail()});
  for (const command of [{action:'recycle',file:'example'},{action:'prune',token:'example'},{action:'review',category:'../'}])
    assert.equal((await tools.run(command)).ok,false);
  allowed=false;
  assert.equal((await tools.run({action:'developer'})).ok,false);
});
