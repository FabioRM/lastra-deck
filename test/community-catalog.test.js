'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {communityCatalog,unpack,missingDependencies}=require('../src/main/community-catalog');
const {checkRequest}=require('../src/main/widget-provider');
const sample=require('../extensions/lastra-widgets/sample/manifest.json');
const studio=require('../profiles/rehearsal.json');

function signed(value) {
  const {privateKey,publicKey}=crypto.generateKeyPairSync('ed25519');
  const payload=JSON.stringify(value);
  return {format:'lastra-community-v1',payload,
    publicKey:publicKey.export({format:'der',type:'spki'}).subarray(-32).toString('hex'),
    signature:crypto.sign(null,Buffer.from('lastra-community-v1\n'+payload),privateKey).toString('hex')};
}

test('publisher fingerprints cover the exact payload and reject changed, incomplete and oversized envelopes',()=>{
  const data=signed(studio);
  const fingerprint=crypto.createHash('sha256').update(Buffer.from(data.publicKey,'hex')).digest('hex');
  assert.deepEqual(unpack(JSON.stringify(data)),{contents:data.payload,fingerprint});
  for (const change of [{payload:data.payload+' '},{format:'other'},{signature:''},{extra:1},{publicKey:signed(studio).publicKey}]) {
    assert.throws(()=>unpack(JSON.stringify({...data,...change})),/signature/);
  }
  assert.throws(()=>unpack(' '.repeat(1024*1024+1)),/MiB/);
});

test('studio profile becomes a standalone preview page without inheriting user controls or the persistent bar',async()=>{
  const profile=await communityCatalog({source:'file',text:JSON.stringify(signed(studio))},null,{});
  assert.equal(profile.pages.length,1);
  assert.match(profile.fingerprint,/^[a-f0-9]{64}$/);
  const key=profile.pages[0].keys.find(k=>k?.id==='preview');
  assert.equal(key.action.bus,'preview');
  assert.equal(key.controlId,undefined);
  assert.ok(profile.missing.includes('OBS WebSocket'));
  assert.ok(profile.summary.dependencies.obsScenes.includes('Wide shot'));
});

test('signed widgets go through isolated discovery and grant checks and tampering is rejected before inspection',async()=>{
  const data=signed(sample);
  let inspections=0;
  const provider={inspect(text,grants){ inspections++; return {review:checkRequest({version:1,text,grants})}; }};
  const request={source:'file',text:JSON.stringify(data)};
  const entry=await communityCatalog(request,provider,{});
  assert.equal(entry.name,sample.name);
  await assert.rejects(communityCatalog({...request,grants:[]},provider,{}),/permissions/);
  const approved=await communityCatalog({...request,grants:sample.capabilities},provider,{});
  assert.deepEqual(approved,entry);
  await assert.rejects(communityCatalog({...request,text:JSON.stringify({...data,payload:data.payload+' '})},provider,{}),/signature/);
  assert.equal(inspections,3);
});

test('catalog distinguishes missing configuration from running applications it cannot confirm',()=>{
  const deps={providers:['weather-location','OBS WebSocket'],applications:['code.exe','absent.exe'],
    workspaces:['one','missing'],obsScenes:['One','Two']};
  const context={obs:{enabled:true,view:{status:'connected',scenes:['One']}},
    feeds:{settings:()=>({enabled:true,weather:{latitude:null,longitude:null}})},
    windows:()=>({list:match=>[{path:'C:/apps/Code.exe'}].filter(match)}),workspaces:{entries:()=>[{id:'one'}]}};
  assert.deepEqual(missingDependencies(deps,context),{missing:['OBS · Two','Weather','missing'],unknown:['absent.exe']});
});

test('offline catalog supplies all built-in templates and exact-target Windows packs with usable pages',async()=>{
  const {packs,templates}=await communityCatalog({source:'catalog'});
  assert.ok(packs.length>300 && templates.length>=6);
  for (const {id} of templates) {
    const item=await communityCatalog({source:'template',id},null,{feeds:{settings:()=>({})}});
    assert.ok(item.pages.length);
  }
  for (const {id} of packs) {
    const item=await communityCatalog({source:'pack',id},null,{});
    assert.ok(item.pages.length,id);
    for (const page of item.pages) for (const key of page.keys.filter(Boolean)) assert.ok(key.action.targetApps.length,id);
  }
});
