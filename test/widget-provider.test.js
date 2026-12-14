'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const {createHash} = require('node:crypto');
const {EventEmitter} = require('node:events');
const {checkRequest, WidgetProvider} = require('../src/main/widget-provider');
const {packagePages,candidate} = require('../src/shared/page-builder');
const {validateProfile} = require('../src/main/profile');
const sample = require('../extensions/lastra-widgets/sample/manifest.json');
const text = JSON.stringify(sample);

test('the package provider enforces the bridge, settings and exact grants at review time',()=>{
  const request = {version:1,text,grants:sample.capabilities};
  for (const grants of [[],['clock','media','media'],[...sample.capabilities,'network'],null]) {
    assert.throws(()=>checkRequest({...request,grants}),/permissions/);
  }
  assert.throws(()=>checkRequest({...request,version:2}),/Incompatible/);
  assert.throws(()=>checkRequest({...request,text:text.replace('graph','javascript')}),/setting/);
  const review = checkRequest(request);
  const profile = validateProfile({name:'Test',keys:[]});
  const result = packagePages(profile,'Widgets',review);
  assert.ok(result.requirements.some(label=>label.includes('sensor server')));
  const saved = validateProfile(candidate(profile,result));
  const widgets = saved.pages.at(-1).widgets;
  assert.deepEqual(widgets.map(w=>w.isolation.scope),sample.capabilities);
  widgets[0].isolation.scope = 'media';
  assert.throws(()=>validateProfile(saved),/permission/);
  const weather = checkRequest({version:1,text:JSON.stringify({...sample,settings:[],actions:[],capabilities:['weather-location'],
    widgets:[{id:'air',type:'air-quality',settings:{},feedback:'weather-location'}]})});
  assert.ok(packagePages(profile,'Weather',weather).requirements.some(label=>label.includes('Open-Meteo')));
});

test('a provider crash, timeout or wrong reply cannot strand a review or poison the next fork',async()=>{
  let crashes = 0, kills = 0;
  const provider = new WidgetProvider(file=>{
    assert.equal(file,path.resolve(__dirname,'../src/main/widget-provider-worker.js'));
    const worker = new EventEmitter();
    worker.kill = ()=>{ kills++; worker.emit('exit',1); };
    worker.postMessage = request=>{
      crashes++;
      if (crashes === 1) worker.emit('exit',1);
      if (crashes === 2) worker.emit('message',{version:9});
      if (crashes === 4) worker.emit('message',{version:1,review:checkRequest(request)});
    };
    return worker;
  },20);
  assert.match((await provider.inspect(text)).error,/stopped/);
  assert.match((await provider.inspect(text)).error,/Incompatible/);
  assert.match((await provider.inspect(text)).error,/stopped/);
  assert.deepEqual((await provider.inspect(text)).review.manifest,sample);
  assert.match((await provider.inspect('x'.repeat(65537))).error,/Invalid/);
  const active = [provider.inspect(text),provider.inspect(text)];
  assert.match((await provider.inspect(text)).error,/busy/);
  provider.close();
  assert.ok((await Promise.all(active)).every(result=>result.error));
  assert.equal(kills,6);
});

test('the opaque widget document runs only the pinned local UI with no network or dynamic markup',()=>{
  const html = fs.readFileSync(path.resolve(__dirname,'../src/renderer/package-frame.html'),'utf8').replaceAll('\r\n','\n');
  for (const tag of ['script','style']) {
    const source = html.split('<'+tag+'>')[1].split('</'+tag+'>')[0];
    const hash = createHash('sha256').update(source).digest('base64');
    assert.ok(html.includes(tag+"-src 'sha256-"+hash+"'"));
  }
  assert.match(html,/default-src 'none'/);
  assert.doesNotMatch(html,/unsafe-|innerHTML|connect-src|\ssrc=|\shref=/);
});
