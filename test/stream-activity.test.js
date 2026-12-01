'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {setTimeout:wait} = require('node:timers/promises');
const {StreamActivity} = require('../src/main/stream-activity');

test('OBS activity follows confirmed live state once, respecting disconnects, manual activity and locks',async () => {
  let current='work', locked=false, enabled=false;
  const selections=[];
  const rule=new StreamActivity({current:()=>current,locked:()=>locked,enabled:()=>enabled,delay:5,
    select:id=>{current=id;selections.push(id);}});
  const update=active=>rule.observe({status:'connected',streaming:{active}});
  update(true); assert.equal(current,'work');
  enabled=true; update(true); update(true);
  rule.observe({status:'disconnected'}); update(true);
  update(false); rule.observe({status:'disconnected'}); await wait(15);
  assert.deepEqual(selections,['streaming']);
  update(false); await wait(15);
  assert.deepEqual(selections,['streaming','work']);
  update(true); rule.manual(); current='meeting'; update(false); await wait(15);
  assert.equal(current,'meeting');
  locked=true; update(true); update(false); await wait(15);
  assert.equal(current,'meeting');
});
