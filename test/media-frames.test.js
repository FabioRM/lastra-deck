'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const { MediaFrames,frameSettings } = require('../src/main/media-frames');
const { normalizeWidgetInstances } = require('../src/main/widgets');
const { defaultSettings } = require('../src/shared/widget-layout');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'lastra-media-'));
  t.after(() => fs.rmSync(dir,{recursive:true,force:true}));
  const file = path.join(dir,'widget-sources.json');
  const write = data => fs.writeFileSync(file,JSON.stringify({version:1,sources:[],...data}));
  const png = fs.readFileSync(path.resolve(__dirname,'../assets/icon.png'));
  return {dir,file,write,png};
}

test('frames and snapshots are slot-bound and keep local paths out of shared profiles',() => {
  for (const type of ['media-frame','camera-snapshot']) {
    const widget = {type,id:'sample',settings:defaultSettings(type)};
    assert.deepEqual(normalizeWidgetInstances([widget])[0].settings,widget.settings);
    assert.throws(() => normalizeWidgetInstances([{...widget,settings:{...widget.settings,file:'other'}}]));
  }
  for (const file of ['../test.jpg','https://example.net/image.jpg','\\\\server\\folder\\image.png','file:///c:/image.png']) {
    assert.throws(() => frameSettings({version:1,frames:[{slot:1,file}]}));
  }
  for (const url of ['http://example.org','https://user@example.org/','https://example.org/?token=test']) {
    assert.throws(() => frameSettings({version:1,cameras:[{slot:1,url}]}));
  }
});

test('idle scenes and slides use sorted local pictures only and validate signatures, types and bounds',async t => {
  const {dir,file,write,png} = fixture(t);
  const pictures = path.join(dir,'pictures');
  fs.mkdirSync(pictures);
  fs.writeFileSync(path.join(pictures,'b.png'),png);
  fs.writeFileSync(path.join(pictures,'a.gif'),'GIF89a');
  fs.writeFileSync(path.join(pictures,'skip.svg'),'<svg/>');
  const clip = path.join(pictures,'clip.webm');
  fs.writeFileSync(clip,Buffer.from([26,69,223,163]));
  write({frames:[{slot:1,folder:pictures,fit:'fit',interval:8,idle:true},{slot:2,file:clip}]});
  const provider = new MediaFrames(file);
  const first = await provider.read('idle');
  assert.equal(first.total,2);
  assert.equal(first.mime,'image/gif');
  assert.equal(first.interval,8);
  assert.equal(first.fit,'fit');
  assert.deepEqual((await provider.read('frame',1,1)).bytes,png);
  assert.equal((await provider.read('frame',1,2)).mime,first.mime);
  assert.equal((await provider.read('frame',2)).mime,'video/webm');
  fs.writeFileSync(clip,'other');
  assert.equal((await provider.read('frame',2)).status,'unavailable');
  fs.truncateSync(clip,33*1024*1024);
  assert.equal((await provider.read('frame',2)).status,'unavailable');
  assert.equal((await provider.read('frame',1,-1)).status,'invalid');
  assert.equal((await provider.read('frame',3)).status,'setup');
  write({});
  assert.equal((await provider.read('idle')).status,'setup');
});

test('camera fetches are explicitly requested, coalesced, throttled and discarded on reconfiguration',async t => {
  const {file,write,png} = fixture(t);
  const url = 'https://camera.example.org/snapshot';
  write({cameras:[{slot:2,url}]});
  let now = 0, calls = 0, resolve;
  const provider = new MediaFrames(file,{now:() => now,fetcher:async (endpoint,options) => {
    calls++;
    assert.equal(endpoint,url);
    assert.equal(options.cache,'no-store');
    assert.equal(options.redirect,'error');
    return new Promise(done => {resolve = done;});
  }});
  await provider.read('idle');
  assert.equal(calls,0);
  const one = provider.read('camera',2), two = provider.read('camera',2);
  resolve(new Response(png));
  assert.deepEqual((await one).bytes,png);
  assert.equal((await two).status,'ready');
  assert.equal(calls,1);
  assert.equal((await provider.read('camera',2)).status,'busy');
  now += 2000;
  const failed = provider.read('camera',2);
  resolve(new Response('<html>login</html>'));
  assert.equal((await failed).status,'unavailable');
  now += 2000;
  const late = provider.read('camera',2);
  write({});
  resolve(new Response(png));
  assert.deepEqual(await late,{status:'unavailable'});
});
