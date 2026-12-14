'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {registration,linkArgument,parseLink,DeckLinks} = require('../src/main/deck-links');

const base = 'lastra-deck://v1/';
test('links accept only the versioned operations with exact parameters', () => {
  assert.equal(linkArgument(['app','lastra://v1/profile']),undefined);
  assert.throws(()=>parseLink(linkArgument([base+'page?id=x',base+'page?id=y']),0));
  for (const suffix of ['view?id=stats','page?id=music','banner?id=focus','activity?id=meeting','widget?id=cpu']) {
    assert.equal(parseLink(base+suffix,1).kind,suffix.split('?')[0]);
  }
  const action=parseLink(base+'action?id=bar:music&page=home&gesture=confirm',123);
  assert.equal(action.params.revision,123);
  assert.equal(action.params.id,'bar:music');
  assert.equal(action.params.gesture,'confirm');
  for (const bad of ['page?id=a&id=b','page?id=a%2fb','page?id=..','widget?id=bar:foo','view?id=other',
    'banner?id=other','activity?id=secret','view?id=keys#foo','action?id=run&page=home&gesture=release',
    'action?id=run&page=home&gesture=tap&keys=tab','action?id=run','open?id=cmd','__proto__?id=x']) {
    assert.throws(()=>parseLink(base+bad,1),bad);
  }
  assert.throws(()=>parseLink('lastra://v1/page?id=home',1));
});

test('URL registration only changes on explicit request and points back to the same checkout',()=>{
  let enabled=false;
  const calls=[];
  const settings=registration({
    isDefaultProtocolClient:()=>enabled,
    setAsDefaultProtocolClient(...args){calls.push(args);enabled=true;return true;},
    removeAsDefaultProtocolClient(...args){calls.push(args);enabled=false;return true;},
  },'electron.exe','project path');
  assert.deepEqual(calls,[]);
  settings.set(true);
  settings.set(true);
  settings.set(false);
  assert.deepEqual(calls,[['lastra-deck','electron.exe',['project path']],['lastra-deck','electron.exe',['project path']]]);
});

test('link reviews recheck the owner, page and permission, share registered actions and record rejections without raw URLs',async()=>{
  let allow=true,ready=false,revision=1;
  const history=[],actions=[],navigation=[],shown=[];
  const links=new DeckLinks({
    history:{run:async (meta,run)=>{const result=await run();history.push({meta,result});return result;}},
    current:()=>({owner:1,profile:2,revision}),ready:()=>ready,approve:async()=>allow,
    navigate:params=>navigation.push(params),surface:(kind,id)=>shown.push([kind,id]),
    actions:{change:(client,params,authorized)=>actions.push({client,params,authorized})},
    activity:{change:(_client,params)=>params.command==='inspect'?{choices:[{id:'work',revision:'a'.repeat(64)}]}:actions.push(params)},
  });
  const open=suffix=>links.handle(base+suffix);
  assert.equal((await open('page?id=one')).ok,false);
  ready=true;
  assert.equal((await open('page?id=one')).ok,true);
  allow=false;
  assert.equal((await open('page?id=two')).ok,false);
  allow=true;
  assert.equal((await open('banner?id=focus')).ok,true);
  assert.deepEqual(shown,[['banner','focus']]);
  assert.equal((await open('activity?id=work')).ok,true);
  assert.equal(actions[0].command,'switch');
  assert.equal((await open('action?page=one&id=test&gesture=tap')).ok,true);
  assert.equal(actions[1].authorized(),true);
  revision++;
  assert.equal(actions[1].authorized(),false);
  assert.equal((await open('page?secret=private')).ok,false);
  assert.equal(history.length,7);
  assert.equal(navigation.length,1);
  assert.doesNotMatch(JSON.stringify(history),/private/);
});
