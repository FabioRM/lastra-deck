'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {compare}=require('../src/shared/keymap-review');
const {previewPacks}=require('../src/main/shortcut-packs');
const packs=previewPacks('en','win32');
// Minimal synthetic input for the override parser. No reference catalog required.
const claude={id:'claude-code-terminal',keys:[
  ['global','app:toggleTodos','Ctrl+T'],['composer','chat:submit','Enter'],
  ['composer','chat:newline','Ctrl+J'],['tasks','task:background','Ctrl+X then Ctrl+B'],
].map(([context,command,notation])=>({label:command,notation,binding:{platform:'windows',context,command}}))};
const codex=packs.find(item=>item.id==='codex-cli');

test('Claude compares bindings in the active context and resolves null by the removed key',()=>{
  const text=JSON.stringify({bindings:[
    {context:'Global',bindings:{'ctrl+t':null,'ctrl+u':'app:toggleTodos','ctrl+g':'local:only'}},
    {context:'Chat',bindings:{'enter':'chat:submit','ctrl+j':'chat:newline'}},
    {context:'Task',bindings:{'ctrl+x ctrl+b':'task:background'}},
    {context:'Help',bindings:{'enter':'chat:submit'}},
  ]});
  const result=compare(claude,text);
  assert.deepEqual(result.rows.map(row=>row.status),['removed','changed','unknown','same','same','same','ambiguous']);
  assert.equal(result.rows[0].label,'app:toggleTodos');
  assert.equal(result.rows[1].position,result.rows[0].position);
  assert.equal(result.rows[6].position,undefined);
  assert.throws(()=>compare(codex,text));
});

test('Codex keymap sections compare single keys, arrays, blank actions and context-qualified IDs',()=>{
  const text=`# only the shortcut tables
[tui.keymap.global]
open_agents = "alt-a" # unchanged
open_transcript = []
open_external_editor = 'ctrl-y'
[tui.keymap.pager]
page_down = ["page-down", "space", 'ctrl-f',]
local_only = "#"
[tui.keymap.editor]
delete_backward_word = "shift-ctrl-backspace"`;
  const result=compare(codex,text);
  assert.deepEqual(result.rows.map(row=>row.status),['same','unassigned','changed','same','same','same','unknown','same']);
  assert.equal(result.rows[1].defaults[0],'Ctrl+T');
  assert.ok(result.rows.slice(3,6).every(row=>row.context==='pager' && Number.isInteger(row.position)));
  assert.equal(compare(codex,'tui.keymap.global.open_agents = "alt-a"').rows[0].status,'same');
  assert.throws(()=>compare(claude,text));
});

test('reject mixed configuration, invalid bindings, ambiguous declarations and excessive deltas',()=>{
  for(const text of ['[tui.keymap.global]\nopen_agents = "alt-a"\n[other]\nkey = "hidden"',
    'tui.keymap.global.open_agents="alt-a"\ntui.keymap.global.open_agents=[]',
    '[tui.keymap.global]\nopen_agents="alt-a",', '[tui.keymap.global]\nopen_agents=[1]',
    '[tui.keymap.global]\nopen_agents=["ctrl-a" "ctrl-b"]', '[tui.keymap.global]\nopen_agents=""',
    'tui.keymap.global.open_agents="'+ 'a'.repeat(4096)+'"']) assert.throws(()=>compare(codex,text));
  for (const bindings of [[],[{context:'Chat',bindings:[]}],[{context:'Chat',bindings:{enter:{}}}],
    [{context:'',bindings:{tab:'chat:submit'}}]]) assert.throws(()=>compare(claude,JSON.stringify({bindings})));
});
