'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {discover,accept}=require('../scripts/openaction-pilot');

test('only the bundled two-state OpenAction example is discovered',()=>{
  const {action,files}=discover();
  assert.equal(action,'org.lastra.break.card');
  assert.equal(files.length,5);
});

test('the OpenAction pilot enforces context, separates inspector settings from state and denies other SDK operations',()=>{
  const state={event:'setState',context:'a',payload:{state:1}};
  const settings={event:'setSettings',context:'b',payload:{label:'Lunch'}};
  assert.deepEqual(accept('plugin','a',state),state.payload);
  assert.deepEqual(accept('inspector','b',settings),settings.payload);
  assert.throws(()=>accept('plugin','a',{...state,context:'b'}));
  assert.throws(()=>accept('inspector','a',state));
  assert.throws(()=>accept('plugin','b',settings));
  assert.throws(()=>accept('plugin','a',{...state,payload:{state:2}}));
  assert.throws(()=>accept('inspector','b',{...settings,payload:{label:'A',path:'any'}}));
  for (const event of ['openUrl','setGlobalSettings','setImage','switchToProfile','sendToPlugin']) {
    assert.throws(()=>accept('plugin','a',{...state,event}));
  }
});
