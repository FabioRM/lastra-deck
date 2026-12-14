'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { compare } = require('../src/shared/keymap-review');
const { previewPacks } = require('../src/main/shortcut-packs');

const binding = (command, label, notation, context, extra) => ({label, notation,
  binding:{ command, context:'app:'+context, platform:'windows', ...extra }});
const pack = {keys:[
  binding('edit.copy','Copy','Ctrl+C','Edit'),
  binding('run.start','Start','F5','Debug'),
  binding('player.start','Start','Space','Transport'),
  binding('untitled','New, untitled','Shift+Ctrl+N','File'),
  binding('workspace.find','Find','Ctrl+K then Ctrl+F','Editor',{when:'editorFocus'}),
  binding('run.cmd','Command','Enter','Editor',{args:{ target:'local' }}),
  binding('file.empty','Empty','Unassigned','File',{kind:'unassigned'}),
  binding('mac.only','Mac','Cmd+C','Edit',{platform:'macos'}),
]};

test('match context and alternatives without assigning anything or confusing absent and unassigned commands', () => {
  const prior = JSON.stringify(pack);
  const { rows } = compare(pack, '\uFEFFCommand,Context,Shortcut\r\nCopy,Edit,control+c\r\nStart,,F5\r\nStart,Debug,\r\n' +
    '"New, untitled",File,Ctrl+Shift+N\r\nEmpty,File,Alt+K\r\nAbsent,Edit,J\r\nCommand,Editor,Enter');
  assert.deepEqual(rows.slice(0,7).map(row => row.status), ['same','ambiguous','unassigned','same','changed','unknown','ambiguous']);
  assert.ok(rows.some(row => row.status === 'absent' && row.label === 'Find'));
  assert.ok(rows.every(row => row.label !== 'Mac'));
  assert.equal(rows[1].position,undefined);
  assert.equal(JSON.stringify(pack),prior);
  const result = compare(pack,'Comando\tScorciatoia\tPannello\nStart\tSpace\tTransport\nEmpty\t\tFile');
  assert.deepEqual(result.rows.slice(0,2).map(row => row.status),['same','same']);
});

test('VS Code deltas preserve command IDs, key sequences, removal rules and when expressions', () => {
  const {rows,json} = compare(pack,'[ // example\n'+
    '{"command":"-edit.copy","key":"ctrl+c"}, /* rule */'+
    '{"command":"workspace.find","key":"ctrl+k ctrl+f","when":"editorFocus",},'+
    '{"command":"workspace.find","key":"ctrl+k ctrl+f"},'+
    '{"command":"edit.copy","key":"ctrl+c","args":{"secret":"ignored"}},'+
    '{"command":"edit.copy","key":"ctrl+c","when":"url == https://example"},'+
    '{"command":"edit.other","key":"alt+n"},]');
  assert.equal(json,true);
  assert.deepEqual(rows.map(row => row.status),['removed','same','ambiguous','ambiguous','ambiguous','unknown']);
  assert.doesNotMatch(JSON.stringify(rows),/secret|ignored/);
});

test('reject malformed or oversized input without executing expressions', () => {
  for (const text of ['','not supported','Action,Shortcut\n"unclosed,C','name,key,key\nRow,K,L',
    'name,key\nno-shortcut','[]','{}','[null]','[/* incomplete', '[{"command":"a","key":null}]',
    '[]\0','[process.exit()]','x'.repeat(4194305)]) assert.throws(() => compare(pack,text));
});

test('compare IntelliJ references as delivered to the editor', () => {
  const packs = previewPacks('en','win32');
  for (const id of ['intellij-windows-reference','intellij-emacs-reference','intellij-sublime-reference']) {
    const current = packs.find(item => item.id === id);
    const example = current.keys.find(key => key.notation && key.binding?.platform === 'windows' &&
      key.notation !== 'Unassigned' && !key.binding.args && ['shortcut','extension-command'].includes(key.binding.kind));
    assert.ok(example,id);
    const text = 'Command\tContext\tShortcut\tWhen\n' +
      [example.label,example.binding.context.split(':').at(-1),example.notation,example.binding.when].join('\t');
    const result = compare(current,text);
    assert.equal(result.rows[0].status,'same',id);
    assert.ok(result.rows.length > 10);
  }
});
