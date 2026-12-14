'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const path = require('node:path');
const fs = require('node:fs');
const { NotesView, normalizeNotes } = require('../src/main/app-view-notes');
const { tempDir } = require('./helpers/temp-dir');

test('recurring tasks reopen on the local calendar without disk writes or resurrecting stale completions', t => {
  const file = path.join(tempDir(t,'lastra-recurring-'),'notes.json');
  let now = new Date(2026, 2, 28, 23, 55).getTime();
  const view = new NotesView(file, () => now);
  const items = [1, 7, 3].map(days => ({ id:String(days), label:'Repeat', priority:'high', repeatDays:days, done:true }));
  const document = { version:1, notes:[], lists:[{id:'one',title:'Desk',items}] };
  const saved = view.change({action:'save',revision:'new',document}).snapshot;
  const raw = fs.readFileSync(file,'utf8');
  function on(day) {
    now = new Date(2026, 2, day, 0, 0).getTime();
    return view.snapshot().document.lists[0].items.map(t => t.done);
  }
  assert.deepEqual(on(29),[false,true,true]);
  assert.deepEqual(on(30),[false,true,true]);
  assert.deepEqual(on(31),[false,true,false]);
  assert.deepEqual(on(35),[false,false,false]);
  assert.equal(fs.readFileSync(file,'utf8'),raw);
  const after = view.change({action:'save', revision:saved.revision,document:saved.document}).snapshot;
  assert.equal(after.document.lists[0].items[0].done,false);
  const task = after.document.lists[0].items[0];
  assert.equal(task.priority,'high');
  task.done = true;
  view.change({action:'save',revision:after.revision,document:after.document});
  assert.deepEqual(on(35),[true,false,false]);
  assert.deepEqual(on(36),[false,false,false]);
});

test('named game counters preserve independent timer starts, paused durations and values', () => {
  const counters = [{id:'stint',title:'Stint',elapsed:5000,started:1234,value:7},
    {id:'attempts',title:'Attempts',elapsed:900,started:null,value:-12}];
  const data = {version:1,lists:[],notes:[],counters};
  assert.deepEqual(normalizeNotes(data),data);
  for (const change of [{value:1.2},{started:-1},{elapsed:NaN},{value:1000000}]) {
    assert.throws(() => normalizeNotes({...data,counters:[{...counters[0],...change}]}),/Invalid/);
  }
  for (const change of [{priority:'other'},{repeatDays:-1},{repeatDays:366},{repeatDays:1.5}]) {
    const task = {id:'task',label:'Today',done:false,...change};
    assert.throws(() => normalizeNotes({...data,lists:[{id:'a',title:'A',items:[task]}]}),/Invalid/);
  }
});
