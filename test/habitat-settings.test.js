'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { tempDir } = require('./helpers/temp-dir');
const { AquariumSettings } = require('../src/main/aquarium-settings');
const { readSettings } = require('../src/main/configuration-backup');
const { normalizeAquarium, activeHabitat, ENVIRONMENTS, STOCK_LIMIT, DECORATION_LIMIT } = require('../src/shared/aquarium');
const { SPECIES } = require('../src/shared/habitat-fauna');
const scenery = require('../src/shared/habitat-scenery');

test('turning off textures or leaving an environment disposes late arrivals', async () => {
  const { habitatTextureSwitch } = await import('../src/renderer/habitat-texture-switch.mjs');
  const loads = [], applied = [], released = [];
  const control = habitatTextureSwitch(pool => new Promise(resolve => {
    const id = loads.length;
    pool.keep({ dispose() { released.push(id); } });
    loads.push(() => resolve({ id }));
  }), maps => applied.push(maps.id));
  const first = control.setEnabled(true);
  await control.setEnabled(false);
  const second = control.setEnabled(true);
  loads[1]();
  await second;
  loads[0]();
  await first;
  assert.deepEqual(applied,[undefined,1]);
  assert.deepEqual(released,[0]);
  await control.setEnabled(false);
  const last = control.setEnabled(true);
  control.dispose();
  loads[2]();
  await last;
  assert.deepEqual(released,[0,1,2]);
  assert.deepEqual(applied,[undefined,1,undefined]);
});

test('texture choices survive switching, reopening and backing up each environment', (t) => {
  const directory = tempDir(t, 'lastra-texture-settings-');
  const file = path.join(directory, 'aquarium.json');
  const store = new AquariumSettings(file);
  const ids = Object.keys(ENVIRONMENTS);
  const expected = new Map(ids.map(id => [id, true]));
  const read = settings => ids.map(environment => activeHabitat({ ...settings, environment }).texturesEnabled);
  assert.deepEqual(read(store.current), [...expected.values()]);
  for (const id of [...ids, ...ids].reverse()) {
    const settings = store.current;
    const texturesEnabled = !expected.get(id);
    expected.set(id, texturesEnabled);
    const change = id === 'aquarium' ? { texturesEnabled } : {
      habitats: { ...settings.habitats, [id]: { ...settings.habitats[id], texturesEnabled } },
    };
    store.configure({ ...settings, ...change, environment: id });
    assert.deepEqual(read(new AquariumSettings(file).current), [...expected.values()]);
    assert.deepEqual(read(readSettings(directory).files['aquarium.json'].settings), [...expected.values()]);
  }
});

test('a legacy tank stays selectable alongside five independently editable environments', (t) => {
  const directory = tempDir(t, 'lastra-habitats-');
  const file = path.join(directory, 'aquarium.json');
  const store = new AquariumSettings(file);
  const tank = normalizeAquarium({ preset: 'forest', stock: { sardine: 3 }, seed: 997,
    decorations: [{type: 'jar', x: 25}], dawn: '08:00', glowIntensity: 49 });
  assert.equal(tank.environment, 'aquarium');
  assert.equal(normalizeAquarium({ environment: 'invalid' }).environment, 'aquarium');
  let settings = tank;
  for (const id of Object.keys(ENVIRONMENTS).filter((id) => id !== 'aquarium')) {
    const profile = settings.habitats[id];
    const animal = Object.keys(SPECIES[id])[1];
    const plant = Object.keys(scenery[id].plants)[2];
    const object = Object.keys(scenery[id].decorations)[3];
    settings = store.configure({ ...settings, environment: id, habitats: { ...settings.habitats, [id]: {
      ...profile, seed: 12, stock: { [animal]: 2 }, plant, plants: 29, decorations: [{ type: object, x: -40 }],
    } } });
    const restored = new AquariumSettings(file).current;
    assert.deepEqual(restored, settings);
    assert.deepEqual([restored.environment, activeHabitat(restored).plant, activeHabitat(restored).stock[animal]], [id, plant, 2]);
    assert.equal(activeHabitat(restored).decorations[0].x, -40);
    assert.deepEqual([restored.dawn, restored.glowIntensity], ['08:00', 49]);
  }
  assert.deepEqual(readSettings(directory).files['aquarium.json'].settings, settings);
  for (const habitat of Object.values(settings.habitats)) assert.equal(habitat.plants, 29);
  const aquarium = activeHabitat(store.configure({ ...settings, environment: 'aquarium' }));
  assert.deepEqual(aquarium.stock, tank.stock);
  assert.deepEqual(aquarium.decorations, tank.decorations);
  assert.equal(aquarium.seed, 997);
});

test('each habitat bounds its own stock and scenery and supports an intentionally empty scene', () => {
  for (const [id, catalog] of Object.entries(scenery)) {
    const species = SPECIES[id];
    assert.ok(Object.keys(species).length >= 40);
    assert.ok(Object.keys(catalog.plants).length >= 10);
    assert.ok(Object.keys(catalog.decorations).length >= 14);
    const stock = Object.fromEntries(Object.keys(species).map((key) => [key, 100]));
    const type = Object.keys(catalog.decorations)[0];
    const objects = Array(DECORATION_LIMIT+4).fill({ type, depth: -19, rotation: 225 });
    const normalize = (profile) => activeHabitat(normalizeAquarium({ environment: id, habitats: { [id]: profile } }));
    const full = normalize({ stock, plant: '__proto__', decorations: objects });
    assert.equal(full.plant, 'mixed');
    assert.equal(full.decorations.length, DECORATION_LIMIT);
    assert.deepEqual([full.decorations[0].depth, full.decorations[0].rotation], [0, 180]);
    assert.ok(Object.entries(full.stock).every(([speciesId,n]) => n <= species[speciesId].max));
    assert.equal(Object.values(full.stock).reduce((sum,n) => sum+n, 0), STOCK_LIMIT);
    const empty = normalize({ stock: {}, plants: 0, rocks: 0, decorations: [] });
    assert.equal(Object.values(empty.stock).some(Boolean), false);
    assert.deepEqual([empty.plants, empty.rocks, empty.decorations], [0, 0, []]);
  }
});

test('the botanical profile keeps stocking, manual placements and independent planting budgets in all six habitats', () => {
  const initial=normalizeAquarium({});
  for(const environment of Object.keys(ENVIRONMENTS)) {
    const habitat=activeHabitat({...initial,environment});
    assert.equal(habitat.plantsOnly,environment==='terrarium');
    const changed={...habitat,plantsOnly:true,botanicalPlants:493,botanicalRocks:312,botanicalObjects:70};
    const settings=environment==='aquarium'?{...initial,...changed}:
      {...initial,environment,habitats:{...initial.habitats,[environment]:changed}};
    const profile=activeHabitat(normalizeAquarium(JSON.parse(JSON.stringify(settings))));
    assert.deepEqual([profile.botanicalPlants,profile.botanicalRocks,profile.botanicalObjects],[400,312,64]);
    assert.deepEqual(profile.stock,habitat.stock);
    assert.deepEqual(profile.decorations,habitat.decorations);
  }
  assert.deepEqual(initial.habitats.terrarium.decorations,[]);
  assert.equal(initial.habitats.paludarium.stock.amano,4);
  const own=normalizeAquarium({habitats:{paludarium:{stock:{pearlDanio:2}}}});
  assert.equal(own.habitats.paludarium.stock.amano,0);
});

test('surface relief samples follow undeformed vertices and disappear from the untextured shader', async () => {
  const THREE=await import('../node_modules/three/build/three.module.js');
  const {sceneSurfaceTextures,makeSurfaceTiles}=await import('../src/renderer/habitat-surface-tiles.mjs');
  const {aquariumResources}=await import('../src/renderer/aquarium-materials.mjs');
  const material=new THREE.MeshStandardMaterial(), scene=new THREE.Scene(), pool=aquariumResources();
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(),material);
  scene.add(mesh);
  const texture=sceneSurfaceTextures(scene,{value:0});
  const shader=()=>({uniforms:{},vertexShader:'void main() { }',fragmentShader:'#include <color_fragment>'});
  const tiles=makeSurfaceTiles(pool);
  try {
    assert.equal(tiles.tissueTile.generateMipmaps,true);
    assert.notDeepEqual(tiles.tissueTile.image.data,tiles.surfaceTile.image.data);
    for(const enabled of [false,true,false,true]) {
      texture(enabled?tiles:{});
      const source=shader();
      material.onBeforeCompile(source);
      assert.equal(source.fragmentShader.includes('texture2D(habitatReliefTile'),enabled);
      if(enabled) assert.equal(source.uniforms.habitatReliefTile.value,tiles.surfaceTile);
    }
  } finally {pool.dispose();mesh.geometry.dispose();material.dispose();}
});
