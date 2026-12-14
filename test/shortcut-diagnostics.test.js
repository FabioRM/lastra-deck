'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { diagnoseShortcut, parseGlobalShortcuts } = require('../src/main/shortcut-diagnostics');

const key = (id, context = 'editor', keys = 'ctrl+alt+e') =>
  ({id,label:id,action:{type:'hotkey',keys},binding:{context}});
const defaults = {
  context:{executable:'code.exe',keyboardLayout:0x4100410,keyboardHandle:1n},
  page:{keys:[key('same'),key('ignored','terminal'),key('other','editor','ctrl+e')],
    searchKeys:[key('search:same'),key('search:alias','editor','alt+control+e'),{...key('disabled'),unavailable:'blocked'}]},
  key:{...key('same'),shortcutOverride:true,reviewedNotation:'Alt+F2'},
  language:'it-IT', globals:['Alt+Ctrl+E'],blocked:()=>undefined,
  mapCharacter:char=>char === '€' ? 0x645 : -1,
};

test('global CSV supports headers, duplicates, quoted fields and headerless rows without retaining owners', () => {
  const snapshot = parseGlobalShortcuts('\uFEFFOwner,Hot Key\r\n"Example, test","Ctrl + Alt + E"\r\nUnknown,Hyper+L\nApp,Alt+Ctrl+E');
  assert.equal(snapshot.chords.size,1);
  assert.equal(snapshot.skipped,1);
  assert.deepEqual(snapshot.chords,parseGlobalShortcuts('Ctrl+Alt+E,test').chords);
  assert.equal(JSON.stringify(snapshot).includes('Example'),false);
  for (const invalid of ['','L'.repeat(262145),'""broken','hotkey\nbad+key','F1\n'.repeat(4100),{},null])
    assert.throws(()=>parseGlobalShortcuts(invalid));
});

test('diagnostics only compare overlapping scopes and retain defaults alongside the local binding', () => {
  const report = diagnoseShortcut({...defaults,snapshot:parseGlobalShortcuts('ctrl+alt+e')});
  assert.equal(report.altGr,true);
  assert.equal(report.layout,'0x04100410');
  assert.equal(report.catalog,'Alt+F2');
  assert.equal(report.keys,'ctrl+alt+e');
  assert.equal(report.observed,true);
  assert.equal(report.global,true);
  assert.deepEqual(report.conflicts,['search:alias']);
  assert.doesNotThrow(()=>JSON.stringify(report));
  assert.equal(diagnoseShortcut({...defaults,mapCharacter:()=>-1}).altGr,false);
  assert.equal(diagnoseShortcut({...defaults,mapCharacter:()=>0x745}).altGr,false);
});

test('blocked shortcuts and multistep actions never claim an app collision with a single enabled key', () => {
  const report = diagnoseShortcut({...defaults,blocked:()=> 'Requires the US keyboard layout.'});
  assert.equal(report.reason,'Requires the US keyboard layout.');
  assert.deepEqual(report.conflicts,[]);
  assert.equal(report.global,false);
  const action = {type:'sequence',steps:[key('part').action,key('end','editor','ctrl+k').action]};
  const multi = diagnoseShortcut({...defaults,key:{...key('multi'),action}});
  assert.deepEqual(multi.conflicts,[]);
  assert.equal(multi.global,true);
  assert.match(multi.keys,/ctrl\+k$/);
});
