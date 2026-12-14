'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {windowsCommands}=require('../src/main/windows-commands');
const {parseCombo}=require('../src/main/actions/keys');
const {packFor,packKeys}=require('../src/main/shortcut-packs');
const {needsShortcutConfirmation}=require('../src/main/shortcut-guards');
const {createWindowShortcutMode}=require('../src/main/window-shortcut-mode');
const {chromiumWebAppId}=require('../src/main/shortcut-packs-web');

test('Windows shortcuts expose fixed launch IDs and limit layouts and captions to the supporting Windows builds',()=>{
  const keys=build=>windowsCommands(build).filter(x=>x.action.type==='hotkey').map(x=>x.action.keys);
  assert.deepEqual(keys(19045),['win+i','win+r','win+tab','win+left','win+right']);
  assert.ok(keys(22000).includes('win+z'));
  assert.ok(!keys(22000).includes('win+ctrl+l'));
  assert.ok(keys(22621).includes('win+ctrl+l'));
  for (const chord of keys(26100)) assert.ok(parseCombo(chord).length);
  const launches=windowsCommands(26100).filter(c=>c.action.type==='launch');
  assert.deepEqual(launches.map(c=>c.id),['word','excel','powerpoint','outlook','outlook-classic','teams','phone']);
  for (const {action} of launches) {
    assert.equal(action.target,'%WINDIR%\\explorer.exe');
    assert.equal(action.args.length,1);
    assert.match(action.args[0],/^shell:AppsFolder\\[A-Za-z0-9._!]+$/);
  }
});

test('Phone Link clear-all requires confirmation and only verified four-feature devices offer Android controls',()=>{
  const pack=packFor({executable:'phonelink.exe'});
  const basic=packKeys(pack,{});
  const clear=basic.find(k=>k.id==='clear-notifications');
  assert.equal(clear.action.keys,'Ctrl+Alt+K');
  assert.equal(clear.confirm,true);
  assert.equal(clear.action.shortcutGuard.confirm,true);
  assert.equal(needsShortcutConfirmation(clear.id,clear.action.keys),true);
  assert.equal(basic.find(k=>k.id==='feature-one').unavailable,undefined);
  assert.match(basic.find(k=>k.id==='phone-screen').unavailable,/Phone Link/);
  const four=packKeys(pack,{mode:'Phone Link with Apps and Photos'});
  assert.equal(four.find(k=>k.id==='photos').unavailable,undefined);
});

test('mode checks expire on a same-window context change and never arm player shortcuts on ordinary browser tabs',async t=>{
  let matches=true;
  const probes=[];
  const modes=createWindowShortcutMode({findPack:packFor,worker:{
    async run(_,options) {probes.push(options.env);return matches?'True':'False';},dispose(){},
  }});
  t.after(()=>modes.dispose());
  const browser={executable:'msedge.exe',id:'1:2',pid:1,windowId:2n};
  assert.equal(modes.read(browser),undefined);
  assert.equal(probes.length,0);
  for (const [executable,mode,appId] of [['ms-teams.exe','a Teams meeting'],['olk.exe','Mail'],
    ['phonelink.exe','Phone Link with Apps and Photos'],
    ['msedge.exe','the YouTube player','msedge._crx_'+chromiumWebAppId('https://www.youtube.com/')]]) {
    const target={...browser,appId,executable};
    matches=true;
    assert.equal(modes.read(target),undefined);
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(probes.at(-1).LASTRA_SURFACE_PID,'1');
    assert.equal(modes.read(target),mode);
    matches=false;
    assert.equal(await modes.refresh(target,mode),false);
    assert.equal(modes.read(target),undefined);
  }
});
