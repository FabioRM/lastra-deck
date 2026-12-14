'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {exchangeProfile} = require('../src/main/mcp-exchange');
const {decodeExchange} = require('../src/main/profile-exchange');
const {createSession} = require('../extensions/lastra-mcp/stdio');

test('offline exchange loads every eligible starter pack and template without removing foreground constraints',async()=>{
  const {report} = await exchangeProfile({source:'catalog'});
  assert.ok(report.packs.length>100 && report.templates.length>=6);
  for (const source of ['pack','template']) for (const {id} of report[source+'s']) {
    const {bundle,summary,manifest} = await exchangeProfile({source,id,export:true});
    assert.ok(decodeExchange(JSON.stringify(bundle)).summary.keys>0,id);
    assert.deepEqual(manifest.dependencies,summary.dependencies);
    if (source==='pack') for (const key of bundle.item.pages.flatMap(p=>p.keys).filter(Boolean)) {
      assert.ok(key.action.targetApps.length,id);
      if (id==='photoshop') assert.ok(key.action.requiresPhotoshopWorkspace);
    }
  }
});

test('PowerToys preview leaves ambiguous rows out and binds ordered steps to the exact reviewed manifest',async()=>{
  const yaml = fs.readFileSync(path.join(__dirname,'fixtures/powertoys/Example.Classic.en-US.yml'),'utf8');
  const args = {source:'powertoys',yaml,export:true};
  const preview = await exchangeProfile(args);
  assert.equal(preview.status,'review-required');
  assert.equal(preview.report.unsupported.length,2);
  const review = {manifestSha256:preview.report.sha256,rows:[
    {section:1,entry:1,semantics:'alternatives'},{section:1,entry:2,semantics:'ordered'},
  ]};
  const result = await exchangeProfile({...args,review,grid:{cols:1,rows:1}});
  assert.equal(result.manifest.grids.length,2);
  assert.equal(result.report.unsupported.length,1);
  const sequence = result.bundle.item.pages[1].keys[0].action;
  assert.deepEqual(sequence.steps.map(step=>step.keys),['Ctrl+K','Ctrl+S']);
  assert.deepEqual(sequence.steps[0].targetApps,['classic.exe']);
  await assert.rejects(exchangeProfile({...args,review,yaml:yaml+'\n'}),/SHA/);
});

test('reviewing supplied profile contents exposes dependencies, never opens a path and withholds exports by default',async()=>{
  const data = {keys:[{id:'one',action:{type:'sound',id:'intro',command:'play',file:'C:\\Audio\\intro.wav'}}]};
  const result = await exchangeProfile({source:'lastra',data});
  assert.equal(result.bundle,undefined);
  assert.deepEqual(result.manifest.clips,[data.keys[0].action.file]);
  await assert.rejects(exchangeProfile({source:'lastra',path:'any.json'}));
  await assert.rejects(exchangeProfile({source:'lastra',data:{...data,password:'private'}}));
  await assert.rejects(exchangeProfile({source:'pack',id:'chrome',grid:{cols:13,rows:2}}));
  await assert.rejects(exchangeProfile({source:'streamDeck',base64:'bad data'}));
});

test('the offline stdio tool materializes an exchange page without touching the live deck',async()=>{
  const results = [];
  const session = createSession({send:response=>results.push(response),connect:()=>assert.fail('live connection')});
  const receive = (method,params)=>session.receive({jsonrpc:'2.0',id:results.length,method,params});
  await receive('initialize',{protocolVersion:'2025-06-18'});
  await receive('tools/call',{name:'profile_exchange',arguments:{source:'lastra',page:'home',data:{keys:[]},export:true}});
  const output = JSON.parse(results.at(-1).result.content[0].text);
  assert.equal(output.bundle.kind,'page');
  assert.equal(output.manifest.grids[0].id,'home');
});
