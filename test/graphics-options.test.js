'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeAquarium, habitatRenderSettings, captureHabitat, applySavedHabitat } = require('../src/shared/aquarium');
const { normalizePetSettings } = require('../src/shared/deck-pet');

test('existing graphics defaults and independent overrides survive a saved habitat and power saving', () => {
  const defaults = normalizeAquarium();
  assert.equal(defaults.antialias, false);
  assert.equal(defaults.anisotropicFiltering, true);
  assert.equal(normalizePetSettings().antialias, true);
  assert.equal(normalizePetSettings({ antialias: false }).antialias, false);
  for (const antialias of [true, false]) for (const anisotropicFiltering of [true, false]) {
    const settings = normalizeAquarium({ antialias, anisotropicFiltering });
    const saved = applySavedHabitat(settings, captureHabitat(defaults));
    const saving = habitatRenderSettings(saved, true);
    assert.equal(saving.antialias, false);
    assert.equal(saving.anisotropicFiltering, false);
    assert.equal(habitatRenderSettings(saved, false).antialias, antialias);
    assert.equal(saved.anisotropicFiltering, anisotropicFiltering);
  }
});

test('MSAA requires a common sample count for both attachments and respects the quality cap', async () => {
  const { habitatSamples } = await import('../src/renderer/aquarium-bloom.mjs');
  const gl = { DEPTH_COMPONENT24: 0, RGBA8: 1, RGBA16F: 2,
    getInternalformatParameter: (_, format) => new Int32Array([[8,4,2],[8,4,2],[8,2]][format]) };
  assert.equal(habitatSamples(gl, false, 'high'), 4);
  assert.equal(habitatSamples(gl, false, 'balanced'), 2);
  assert.equal(habitatSamples(gl, true, 'high'), 2);
  assert.equal(habitatSamples({}, true, 'high'), 0);
  assert.equal(habitatSamples({ ...gl, getInternalformatParameter: () => null }, false, 'high'), 0);
});

test('live filtering uses the device limit, follows pending loads and restores maps without reloading', async () => {
  const { habitatTextureSwitch } = await import('../src/renderer/habitat-texture-switch.mjs');
  let finish, uploads = 0, loads = 0;
  const rock = { isTexture:true, userData:{ habitatAnisotropy:8 }, anisotropy:1, set needsUpdate(value) { if (value) uploads++; } };
  const maps = { rock, missing:null };
  const control = habitatTextureSwitch(() => new Promise(resolve => { loads++; finish = resolve; }), value => assert.equal(value,maps));
  const caps = { getMaxAnisotropy: () => 4 };
  const pending = control.setEnabled(true);
  control.setFiltering(true,caps);
  finish(maps);
  await pending;
  assert.equal(rock.anisotropy,4);
  control.setFiltering(true,caps);
  assert.equal(uploads,1);
  control.setFiltering(false,caps);
  assert.equal(rock.anisotropy,1);
  control.setFiltering(true,{ getMaxAnisotropy: () => 0 });
  assert.equal(rock.anisotropy,1);
  control.setFiltering(true,{ getMaxAnisotropy: () => 16 });
  assert.equal(rock.anisotropy,8);
  assert.equal(loads,1);
  control.dispose();
});

test('power saver submits a 1280 by 360 frame on the panel and restores native high quality', async () => {
  const { habitatViewport } = await import('../src/renderer/habitat-viewport.mjs');
  const sizes = [];
  const canvas = { clientWidth:2560, clientHeight:720, getBoundingClientRect: () => ({width:2560}) };
  const resize = habitatViewport(canvas,{setSize(){}},{updateProjectionMatrix(){}},{resize:(...args)=>sizes.push(args)},'high');
  const previous = global.window;
  try {
    global.window = {devicePixelRatio:1};
    for (const saving of [false,true,true,false]) resize(saving);
    assert.deepEqual(sizes,[[2560,720,false],[1280,360,true],[2560,720,false]]);
  } finally {
    if (previous === undefined) delete global.window;
    else global.window = previous;
  }
});
