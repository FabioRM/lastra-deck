'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {setImmediate:next}=require('node:timers/promises');
const {tempDir}=require('./helpers/temp-dir');
const {CreativeWorkspace,normalize}=require('../src/main/creative-workspace');

function setup(t) {
  const folder=tempDir(t,'lastra-creative-');
  const current={exe:'adobe premiere pro.exe',revision:4,window:'window',keys:[
    {id:'previous-frame',label:'Previous'},{id:'next-frame',label:'Next'},{id:'play-pause',label:'Play'},
  ]};
  const calls=[];
  const provider=new CreativeWorkspace(folder,{context:()=>current,now:()=>6000,openConfig:()=>({ok:true}),
    run:async id=>{calls.push(id);return {ok:true};}});
  const {token}=provider.snapshot();
  return {current,provider,calls,token};
}

test('creative controls only send mapped, available keys for the reviewed foreground page',async t=>{
  const {current,provider,calls,token}=setup(t);
  const step={token,action:'step',index:0,delta:-3};
  assert.deepEqual(await provider.change(step),{ok:true,sent:3});
  assert.deepEqual(calls,Array(3).fill('previous-frame'));
  for (const patch of [{index:1},{index:2},{delta:11},{delta:0},{delta:1.5},{token:'wrong'},{action:'tap',id:'previous-frame'}])
    assert.equal((await provider.change({...step,...patch})).ok,false);
  assert.ok((await provider.change({action:'tap',token,id:'play-pause'})).ok);
  current.window='other';
  assert.equal((await provider.change(step)).ok,false);
  current.exe='notepad.exe';
  assert.equal(provider.snapshot().status,'inactive');
  assert.equal(calls.length,4);
});

test('release, foreground changes and cancellation stop remaining turns',async t=>{
  const {current,provider,token}=setup(t);
  const command={action:'step',index:0,delta:8,token};
  provider.run=async()=>{current.revision++;return {ok:true};};
  assert.deepEqual(await provider.change(command),{ok:false,sent:1});
  provider.run=async()=>{provider.stop();return {ok:true};};
  assert.deepEqual(await provider.change({...command,token:provider.snapshot().token}),{ok:false,sent:1});
});

test('Premiere context expires, stays local and is unavailable to other applications',async t=>{
  const {current,provider}=setup(t);
  const now={version:1,project:'Edit',sequence:'Main',at:5000,seconds:12.75,path:'private'};
  fs.writeFileSync(provider.sequence,JSON.stringify(now));
  assert.deepEqual(provider.snapshot().context,{project:'Edit',sequence:'Main',seconds:12.75});
  fs.writeFileSync(provider.sequence,JSON.stringify({...now,at:0}));
  assert.equal(provider.snapshot().context,null);
  current.exe='photoshop.exe';
  current.keys=[{id:'brush',label:'Brush'}];
  assert.equal(provider.snapshot().context,null);
  assert.ok(provider.snapshot().groups[0].keys[0].enabled);
  await provider.change({action:'configure'});
  assert.ok(normalize(JSON.parse(fs.readFileSync(provider.file,'utf8')))['photoshop.exe']);
  fs.writeFileSync(provider.file,'{}');
  assert.equal(provider.snapshot().status,'invalid');
});

test('UXP adapter writes only selected metadata, waits for opt-in and clears the file on stop',async()=>{
  const base=path.join(__dirname,'..','extensions','lastra-premiere');
  const manifest=JSON.parse(fs.readFileSync(path.join(base,'manifest.json'),'utf8'));
  assert.deepEqual(manifest.requiredPermissions,{localFileSystem:'request'});
  const writes=[],nodes={start:{},stop:{},status:{}};
  const file={name:'lastra-premiere.json',write:async data=>writes.push(JSON.parse(data))};
  const mock={uxp:{storage:{localFileSystem:{getFileForSaving:async()=>file}}},
    premierepro:{Project:{getActiveProject:async()=>({name:'Title',path:'private',getActiveSequence:async()=>({
      name:'One',getPlayerPosition:async()=>({seconds:13}),
    })})}}};
  vm.runInNewContext(fs.readFileSync(path.join(base,'panel.js'),'utf8'),{
    document:{getElementById:key=>nodes[key]},window:{addEventListener(){}},require:key=>mock[key],
    clearTimeout,setTimeout,
  });
  assert.equal(writes.length,0);
  await nodes.start.onclick();
  await next();
  await nodes.stop.onclick();
  assert.equal(writes.length,2);
  assert.deepEqual(writes[0],{version:1,at:writes[0].at,project:'Title',sequence:'One',seconds:13});
  assert.deepEqual(writes[1],{});
});
