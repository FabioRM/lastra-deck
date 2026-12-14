'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { STOCK_LIMIT, SPECIES, habitatRenderSettings, habitatFrameRate } = require('../src/shared/aquarium');
const { loadCases } = require('../scripts/habitat-load.cjs');

test('CPU breakdown aggregates matching processes and rejects replacements and resets', () => {
  const { cpuUsage } = require('../scripts/habitat-load.cjs');
  const snapshot = (at,seconds,pid=2) => ({at,processes:new Map([
    [1,{type:'Tab',seconds:at/10000}], [pid,{type:'GPU',seconds}], [3,{type:'Tab',seconds:at/20000}],
  ])});
  const first = snapshot(2000,1);
  assert.deepEqual(cpuUsage(first,snapshot(4000,1.2)),{cpuMsPerSecond:250,cpuByType:{Tab:150,GPU:100}});
  for (const bad of [null, first, snapshot(4000,1.1,4),snapshot(4000,.95),snapshot(4000,undefined)]) {
    assert.deepEqual(cpuUsage(first,bad),{cpuMsPerSecond:null,cpuByType:null});
  }
});

test('panel load cases cover every species at the stock limit in both rendering modes', () => {
  const rows = loadCases();
  const groups = { ...require('../src/shared/habitat-fauna').SPECIES, aquarium:SPECIES };
  assert.equal(rows.length, Object.keys(groups).length*2);
  for (const [id, species] of Object.entries(groups)) {
    const pair = rows.filter(row => row.id === id);
    assert.deepEqual(pair.map(row => row.rate).sort(), [20,60]);
    assert.equal(pair[0].seed, pair[1].seed);
    assert.deepEqual(pair[0].stock, pair[1].stock);
    assert.equal(Object.values(pair[0].stock).reduce((a,b)=>a+b), STOCK_LIMIT);
    for (const [type, info] of Object.entries(species)) {
      assert.ok(pair[0].stock[type] >= 1 && pair[0].stock[type] <= info.max, id+' '+type);
    }
  }
});

test('saving reduces dynamic shadows and occlusion without changing saved options', () => {
  for (const shadows of ['off','static','dynamic']) {
    const settings = Object.freeze({ shadows, ambientOcclusion:true, quality:'high' });
    const saving = habitatRenderSettings(settings,true);
    assert.equal(saving.shadows, shadows === 'off' ? 'off' : 'static');
    assert.equal(saving.ambientOcclusion,false);
    assert.equal(saving.powerSaver,true);
    assert.equal(habitatRenderSettings(settings,false),settings);
  }
  for (const quality of ['eco','balanced','high']) {
    assert.equal(habitatFrameRate(quality,false),quality === 'eco' ? 30 : 60);
    assert.equal(habitatFrameRate(quality,true),20);
  }
});

test('a sulphur grazer searches slowly without compounding steering and search brakes', async () => {
  const { alienPace } = await import('../src/renderer/habitat-alien-motion.mjs');
  const actor = { info:require('../src/shared/habitat-fauna').SPECIES.alien.sulphurGrazer, intent:'graze' };
  for (const turn of [.2,.45,.7,1]) {
    assert.ok(Math.abs(turn*alienPace(actor,5,turn)-Math.min(turn,.62)) < 1e-6);
  }
  actor.intent = 'explore';
  assert.equal(alienPace(actor,5,1),1);
});

test('depth and distance shaders retain the same joint and pigment switches as the animal', async () => {
  const THREE = await import('three');
  const { habitatShadows } = await import('../src/renderer/habitat-shadows.mjs');
  const scene = new THREE.Scene(), sun = new THREE.DirectionalLight();
  const source = new THREE.MeshStandardMaterial();
  source.defines = { HABITAT_VARIANT:1, ALIEN_CARRIAGE:1, ALIEN_PIGMENT:1 };
  source.onBeforeCompile = shader => { shader.vertexShader += 'pose'; };
  const actor = new THREE.Mesh(new THREE.BufferGeometry(),source);
  scene.add(actor);
  const resources = [];
  const shadows = habitatShadows({ shadowMap:{} },scene,sun,{ keep:m=>resources.push(m) },'high',[actor]);
  shadows.configure('static');
  assert.equal(actor.castShadow,false);
  shadows.configure('dynamic');
  assert.equal(actor.castShadow,true);
  for(const material of [actor.customDepthMaterial,actor.customDistanceMaterial]) {
    for (const key of Object.keys(source.defines)) assert.equal(material.defines[key],1);
    const shader = { vertexShader:'', fragmentShader:'depth' };
    material.onBeforeCompile(shader);
    assert.deepEqual(shader,{vertexShader:'pose',fragmentShader:'depth'});
  }
  shadows.configure('static');
  assert.equal(actor.castShadow,false);
  for (const item of [...resources,source,actor.geometry]) item.dispose();
});
