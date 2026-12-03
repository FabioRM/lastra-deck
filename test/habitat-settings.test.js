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
    const objects = Array(25).fill({ type, depth: -19, rotation: 225 });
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
