'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { LocalAIView, normalizeRuntimes } = require('../src/main/app-view-local-ai');
const { tempDir } = require('./helpers/temp-dir');

const config = (...runtimes) => ({version:1,runtimes});
const runtime = {provider:'ollama',port:11434};
function fixture(t, runtimes, fetcher) {
  const file = path.join(tempDir(t,'lastra-ai-'),'local-ai.json');
  const opened = [];
  const save = data => fs.writeFileSync(file,JSON.stringify(data));
  if (runtimes) save(runtimes);
  const view = new LocalAIView(file,{fetcher,canRead:()=>true,openConfig:()=>({ok:true}),openExternal:url=>opened.push(url)});
  t.after(()=>view.stop());
  return {view,save,opened};
}

test('local models require opt-in and endpoints are built only from numeric loopback ports',async t=>{
  const {view} = fixture(t,null,()=>assert.fail('unexpected request'));
  assert.equal((await view.snapshot()).status,'setup');
  for (const extra of [{url:'http://example.org'},{port:'11434'},{port:0},{port:65536},{provider:'unknown'},{token:'secret'}]) {
    assert.throws(()=>normalizeRuntimes(config({...runtime,...extra})));
  }
  assert.throws(()=>normalizeRuntimes(config(runtime,runtime)));
});

test('Ollama confirms unload against a fresh identity, requests no generation and verifies the result',async t=>{
  let loaded = true;
  const posts = [];
  const {view,opened} = fixture(t,config(runtime),async(url,options)=>{
    assert.equal(options.redirect,'error');
    assert.equal(options.credentials,'omit');
    assert.equal(new URL(url).origin,'http://127.0.0.1:11434');
    if (url.endsWith('/tags')) return Response.json({models:[{name:'mini',size:100}]});
    if (url.endsWith('/ps')) return Response.json({models:loaded?[{name:'mini',size:200,size_vram:150,digest:'abc'}]:[]});
    assert.ok(url.endsWith('/generate'));
    posts.push(JSON.parse(options.body));
    loaded=false;
    return Response.json({done:true});
  });
  const row = (await view.snapshot()).runtimes[0].rows[0];
  assert.deepEqual([row.memory,row.vram,row.disk,row.loaded],[200,150,100,true]);
  const command = {action:'unload',port:11434,token:row.token};
  await assert.rejects(view.change(command),/Confirm/);
  await view.change({...command,confirm:true});
  await assert.rejects(view.change({...command,confirm:true}),/Confirm/);
  assert.deepEqual(posts,[{model:'mini',stream:false,keep_alive:0}]);
  await view.change({action:'open',port:11434});
  assert.deepEqual(opened,['http://127.0.0.1:11434']);
});

test('OpenAI inventory leaves memory unknown, LM Studio unload targets an instance, failed runtimes stay separate',async t=>{
  let instance = 'live';
  const posts = [];
  const {view} = fixture(t,config(runtime,{provider:'openai',port:8000},{provider:'lmstudio',port:1234}),async(url,options)=>{
    if (url.includes(':11434')) return new Response('unavailable',{status:503});
    if (url.includes(':8000')) return Response.json({data:[{id:'foo',owned_by:'ignore'}]});
    if (options.method === 'POST') {
      posts.push(JSON.parse(options.body));
      instance=null;
      return Response.json({instance_id:'live'});
    }
    return Response.json({models:[{key:'local',loaded_instances:instance?[{id:instance}]:[]}]});
  });
  const [unavailable,generic,studio] = (await view.snapshot()).runtimes;
  assert.equal(unavailable.rows,null);
  assert.equal(generic.rows[0].loaded,null);
  assert.equal(generic.rows[0].token,undefined);
  const command = {action:'unload',port:1234,confirm:true,token:studio.rows[0].token};
  instance='replacement';
  await assert.rejects(view.change(command),/changed/);
  instance='live';
  command.token=(await view.snapshot()).runtimes[2].rows[0].token;
  await view.change(command);
  assert.deepEqual(posts,[{instance_id:'live'}]);
});

test('a late response after leaving the view cannot start an unload',async t=>{
  let stop = false;
  const {view} = fixture(t,config({provider:'lmstudio',port:1234}),async(_url,options)=>{
    assert.equal(options.method,'GET');
    if (stop) view.stop();
    return Response.json({models:[{key:'model',loaded_instances:[{id:'1'}]}]});
  });
  const {token}=(await view.snapshot()).runtimes[0].rows[0];
  stop=true;
  await assert.rejects(view.change({action:'unload',port:1234,confirm:true,token}),/Open Local/);
});
