'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {execFileSync} = require('node:child_process');
const {read,inspect} = require('../src/shared/widget-packages');
const {packagePages,candidate} = require('../src/shared/page-builder');
const {validateProfile} = require('../src/main/profile');
const sample = require('../extensions/lastra-widgets/sample/manifest.json');

test('strict capabilities, feedback and all enum choices are verified before creating a draft',() => {
  for (const change of [
    p => p.schemaVersion++,
    p => p.actions[0].target = 'some.exe',
    p => p.actions[0].media = 'constructor',
    p => p.widgets[0].type = 'web-embed',
    p => p.widgets[0].feedback = 'telemetry',
    p => p.widgets[1].settings.sensorId = 'private',
    p => p.settings[1].choices.push('bad'),
    p => p.settings[1].default = 'other',
    p => p.settings[1].id = 'time',
    p => p.capabilities.pop(),
    p => p.capabilities.push('network'),
    p => p.html = '<script>',
  ]) {
    const input = structuredClone(sample);
    change(input);
    assert.throws(() => inspect(input));
  }
  assert.throws(() => read(' '.repeat(65537)));
  const doc = structuredClone(sample);
  doc.settings[1].default = 'ram';
  const review = inspect(doc);
  const original = validateProfile({name:'Test',keys:[]});
  const result = packagePages(original,'Widgets',review);
  const page = validateProfile(candidate(original,result)).pages.at(-1);
  assert.equal(page.widgets[1].settings.metric,'ram');
  assert.equal(page.widgets[1].settings.shape,'graph');
  assert.deepEqual(page.keys.find(Boolean).action,{type:'media',key:'playpause'});
  assert.equal(original.pages.length,1);
});

test('iCUE import is a closed map, strips all third-party fields and reports unsupported features',() => {
  const input = {id:'com.corsair.airquality',version:'1.0.0',supported_devices:[{type:'dashboard_lcd'}],
    interactive:true,modules:['untrusted.mjs'],permissions:{network:['external.invalid']}};
  const review = read(JSON.stringify(input));
  assert.equal(review.widgets[0].type,'air-quality');
  assert.ok(review.warnings.some(text => text.includes('modules')));
  assert.ok(review.warnings.some(text => text.includes('permissions')));
  assert.ok(!JSON.stringify(review).includes('external.invalid'));
  assert.ok(!JSON.stringify(review).includes('untrusted.mjs'));
  assert.deepEqual(review.manifest.capabilities,['weather-location']);
  input.id = 'com.custom.flapclockcalendar';
  assert.equal(read(JSON.stringify(input)).widgets[0].type,'world-clock');
  input.version = '2.0.0';
  assert.throws(() => read(JSON.stringify(input)),/Unsupported iCUE/);
  input.id = 'unknown';
  input.version = '1.0.0';
  assert.throws(() => read(JSON.stringify(input)),/Unsupported iCUE/);
});

test('widget SDK initializes, validates, previews and packages just the manifest without overwriting',t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(),'lastra-widget-'));
  t.after(() => fs.rmSync(directory,{recursive:true,force:true}));
  const cli = require.resolve('../extensions/lastra-widgets/cli');
  const run = (...args) => execFileSync(process.execPath,[cli,...args],{encoding:'utf8',stdio:'pipe'});
  const file = path.join(directory,'manifest.json');
  const output = path.join(directory,'demo.lastrawidget');
  run('init',directory);
  fs.writeFileSync(path.join(directory,'untrusted.js'),'throw Error()');
  assert.throws(() => run('init',directory));
  assert.match(run('validate',file),/telemetry/);
  assert.match(run('preview',file),/world-clock/);
  run('package',file,output);
  assert.deepEqual(read(fs.readFileSync(output,'utf8')).manifest,sample);
  assert.throws(() => run('package',file,output));
});
