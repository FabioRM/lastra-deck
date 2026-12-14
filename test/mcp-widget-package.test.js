'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {createSession} = require('../extensions/lastra-mcp/stdio');
const {author} = require('../src/main/mcp-widget-package');
const {read} = require('../src/shared/widget-packages');
const sample = require('../extensions/lastra-widgets/sample/manifest.json');

test('offline provider contracts produce valid samples and reviewable local packages for every supported type',()=>{
  const {providers} = author({operation:'providers'});
  assert.equal(providers.length,5);
  assert.equal(author({operation:'providers',query:'zone'}).providers[0].type,'world-clock');
  for (const {type,scope} of providers) {
    const {manifest} = author({operation:'scaffold',type});
    const {review} = author({operation:'validate',manifest});
    assert.deepEqual(review.permissions,[scope]);
    const {preview} = author({operation:'preview',manifest});
    assert.ok(preview[0].cards[0].text);
    const {artifact} = author({operation:'package',manifest});
    assert.equal(artifact.signed,false);
    assert.deepEqual(read(artifact.content).manifest,manifest);
    assert.equal(artifact.sha256,createHash('sha256').update(artifact.content).digest('hex'));
  }
  assert.throws(()=>author({operation:'scaffold',type:'constructor'}));
  assert.throws(()=>author({operation:'package',manifest:{...sample,capabilities:[]}}));
  assert.throws(()=>author({operation:'validate',manifest:{...sample,code:'untrusted'}}));
  assert.throws(()=>author({operation:'preview',manifest:sample,path:'filename'}));
});

test('stdio renders all sample cards and media keys without contacting the deck or writing to disk',async()=>{
  const responses = [];
  const session = createSession({send:response=>responses.push(response),connect:()=>assert.fail('unexpected live request')});
  const receive = (method,params)=>session.receive({jsonrpc:'2.0',id:responses.length,method,params});
  await receive('initialize',{protocolVersion:'2025-06-18'});
  await receive('tools/call',{name:'widget_package',arguments:{operation:'preview',manifest:sample}});
  const page = JSON.parse(responses.at(-1).result.content[0].text).preview[0];
  assert.equal(page.cards.length,3);
  assert.match(page.cards[1].text,/CPU load/);
  assert.equal(page.keys[0].command,'playpause');
  await receive('tools/call',{name:'widget_package',arguments:{operation:'package',manifest:{...sample,script:'unsafe'}}});
  assert.equal(responses.at(-1).result.isError,true);
});
