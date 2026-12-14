'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {manifest,SteamLibrary} = require('../src/main/steam-library');
const {steamPages,candidate} = require('../src/shared/page-builder');
const {GameCaptures} = require('../src/main/game-captures');
const {validateProfile} = require('../src/main/profile');
const {parseCombo} = require('../src/main/actions/keys');

function directory(t) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(),'lastra-games-'));
  t.after(() => fs.rmSync(temp,{recursive:true,force:true}));
  return temp;
}
const sample = '"AppState"\n{\n\t"appid"\t"123"\n"name" "Demo"\n"StateFlags" "4"\n"installdir" "Demo"\n}\n';

test('Steam imports installed local manifests only, embeds cached art on selection and rechecks on press',async t => {
  const root = directory(t);
  const apps = path.join(root,'steamapps');
  const folder = path.join(apps,'common','Demo');
  fs.mkdirSync(folder,{recursive:true});
  fs.writeFileSync(path.join(apps,'appmanifest_123.acf'),sample);
  fs.writeFileSync(path.join(apps,'appmanifest_321.acf'),sample);
  const cache = path.join(root,'appcache','librarycache');
  fs.mkdirSync(cache,{recursive:true});
  fs.writeFileSync(path.join(cache,'123_library_600x900.jpg'),'sample');
  const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
  const actions = [];
  let active = [];
  const library = new SteamLibrary({root:async () => root,thumbnail:() => image,
    windows:() => ({desktopWindows:() => active,focusWindow:id => actions.push(id)}),
    openExternal:url => actions.push(url)});
  assert.equal(manifest(sample.replace('"4"','"0"'),'123'),undefined);
  assert.equal(manifest(sample.replace('"installdir" "Demo"','"installdir" ".."'),'123'),undefined);
  assert.deepEqual(await library.list(),[{name:'Demo',id:'123'}]);
  const selected = await library.list(['123']);
  assert.equal(selected[0].image,image);
  const profile = validateProfile({name:'Game',keys:[]});
  const result = steamPages(profile,'Games',selected,['123']);
  const built = validateProfile(candidate(profile,result));
  const key = built.pages.at(-1).keys[0];
  assert.equal(key.id,'steam-123');
  assert.equal(key.image,image);
  assert.equal(key.action.target,'steam://run/123');
  assert.equal(steamPages(profile,'Games',[{id:'333',name:'Other'},...selected],['333','123']).pages[0].keys[1].id,key.id);
  await library.open('123');
  active = [{id:'wrong',path:folder+' Extra'+path.sep+'other.exe'},{id:'correct',path:path.join(folder,'bin','demo.exe')}];
  await library.open('123');
  assert.deepEqual(actions,['steam://run/123','correct']);
  fs.unlinkSync(path.join(apps,'appmanifest_123.acf'));
  await assert.rejects(library.open('123'),/no longer/);
  await assert.rejects(library.list(['../123']));
  assert.throws(() => steamPages(profile,'Games',[],['123']));
});

test('capture waits for an unambiguous stable new file and exposes only recent opaque IDs',async t => {
  const folder = directory(t);
  const calls = [];
  const create = (file,text) => fs.writeFileSync(path.join(folder,file),text);
  create('old.mp4','old');
  create('not-a-capture.exe','other');
  let ticks = 0;
  const provider = new GameCaptures({folder,available:() => true,foreground:() => ({id:'app',executable:'demo.exe'}),
    send:keys => calls.push(parseCombo(keys).map(item => item.vk)),show:file => calls.push(file),
    sleep:async () => { if (++ticks === 1) create('new.mp4','a'); if (ticks === 2) create('new.mp4','abc'); }});
  await assert.rejects(provider.change({action:'clip',target:'other'}),/changed/);
  const result = await provider.change({action:'clip',target:'app'});
  assert.equal(result.saved,'new.mp4');
  assert.equal(ticks,3);
  assert.deepEqual(calls,[[91,18,71]]);
  const {recent} = await provider.snapshot();
  assert.equal(recent.length,2);
  assert.equal(recent[0].file,undefined);
  await assert.rejects(provider.change({action:'show',id:'new.mp4'}));
  await provider.change({action:'show',id:recent.find(row => row.name === 'new.mp4').id});
  assert.equal(calls.at(-1),path.join(folder,'new.mp4'));
  const missed = await provider.change({action:'screenshot',target:'app'});
  assert.equal(missed.saved,null);
  assert.deepEqual(calls.at(-1),[91,18,44]);
  provider.sleep = async () => {create('a.png','one');create('b.png','two');};
  assert.equal((await provider.change({action:'screenshot',target:'app'})).saved,null);
});
