'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const {FileSearch,query,canOpen} = require('../src/main/desktop-search');
const {DesktopTools,eligible} = require('../src/main/desktop-tools');

test('query binds name, size, extension and time as narrow predicates',() => {
  const sql = query({name:"O'Reilly_books",extension:'.PDF',size:'medium',date:'week'},Date.UTC(2026,1,1));
  assert.ok(sql.includes("O''Reilly_books"));
  assert.ok(sql.includes("'.pdf'"));
  assert.ok(sql.includes('2026-01-25'));
  assert.ok(sql.includes('104857600'));
  for (const bad of [{},{extension:"' OR 1=1"},{date:'now'},{name:'%foo'},{size:-1}]) {
    assert.throws(() => query(bad));
  }
});

test('file tokens expire on another query and scripts, shortcuts and executables cannot be opened',async () => {
  for (const name of ['run.ps1','run.bat','run.vbs','tool.exe','go.lnk','go.url','x.pdf.js','other.pdf:fork.txt','x.txt.']) {
    assert.equal(canOpen('C:\\data\\' + name),false);
  }
  assert.equal(canOpen('\\\\host\\share\\x.txt'),false);
  assert.equal(canOpen('C:\\data\\..\\x.txt'),false);
  const calls = [];
  let redirected = false;
  const search = new FileSearch({
    available:() => true,search:async () => [{file:'C:\\a.txt'},{file:'C:\\a.exe'},{file:'x'}],
    shell:{openPath:async file => {calls.push(file);},showItemInFolder:file => calls.push(file)},
    files:{realpath:async file => redirected ? 'C:\\other.exe' : file,
      lstat:async () => ({isFile:() => true,isSymbolicLink:() => false})},
  });
  const {results} = await search.find({name:'a'});
  assert.deepEqual(results.map(item => item.open),[true,false]);
  await search.use(results[0].id,true);
  await assert.rejects(search.use(results[1].id,true));
  await search.use(results[1].id,false);
  redirected = true;
  await assert.rejects(search.use(results[0].id,true));
  await search.find({date:'month'});
  await assert.rejects(search.use(results[0].id,true),/Search again/);
  assert.deepEqual(calls,['C:\\a.txt','C:\\a.exe']);
});

function fixture(t) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(),'lastra-desktop-'));
  t.after(() => fs.rmSync(temp,{recursive:true,force:true}));
  const row = {id:'123:456',path:'C:\\notes.exe',title:'Draft'};
  const state = {row,stamp:'one',focus:'focused',visible:true,confirmed:false,closes:0,opened:[]};
  const reader = {desktopWindows:() => [{...row}],focusApp:() => state.focus,
    requestClose:() => {state.closes++; return true;}};
  state.make = () => new DesktopTools(path.join(temp,'pins.json'),{
    windows:() => reader,available:() => state.visible,shell:{openPath:async file => {state.opened.push(file);}},
    confirm:async () => { state.review?.(); return state.confirmed; },identify:() => state.stamp,
  });
  state.view = state.make();
  state.view.snapshot();
  return state;
}

test('closing requires local approval and the very same window after review',async t => {
  const f = fixture(t);
  const close = () => f.view.change({action:'close',id:f.row.id});
  await close();
  assert.equal(f.closes,0);
  f.confirmed = true;
  f.review = () => { f.row.title = 'New work'; };
  await assert.rejects(close(),/changed/);
  assert.equal(f.closes,0);
  f.view.snapshot();
  await close();
  assert.equal(f.closes,1);
  f.row.path = 'C:\\Windows\\EXPLORER.exe';
  f.view.snapshot();
  await assert.rejects(close(),/Protected/);
  assert.equal(eligible('C:\\Windows\\System32\\csrss.exe'),false);
  assert.equal(f.closes,1);
});

test('dock reopens by saved ID, never launches a duplicate or an updated binary',async t => {
  const f = fixture(t);
  await f.view.change({action:'star',id:f.row.id});
  const view = f.make();
  const [pin] = view.snapshot().pins;
  assert.equal(pin.running,true);
  const activate = () => view.change({action:'activate',id:pin.id});
  await activate();
  f.focus = 'blocked';
  await assert.rejects(activate());
  assert.deepEqual(f.opened,[]);
  f.focus = 'missing';
  await activate();
  f.stamp = 'two';
  await assert.rejects(activate(),/changed/);
  await view.change({action:'unpin',id:pin.id});
  await assert.rejects(activate());
  assert.deepEqual(f.opened,[f.row.path]);
  assert.deepEqual(f.make().snapshot().pins,[]);
});
