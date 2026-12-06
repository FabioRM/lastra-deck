'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { SPECIES, STOCK } = require('../src/shared/habitat-fauna');
const { normalizeAquarium, activeHabitat } = require('../src/shared/aquarium');

// A crowded, rocky terrarium: every rock an animal could be seen walking through is solid, animals go
// round rocks instead of through them, and residents step out of each other's way instead of merging.
test('terrarium residents keep out of the rocks and out of one another', async (t) => {
  const THREE = await import('../node_modules/three/build/three.module.js');
  const { aquariumResources, seededRandom } = await import('../src/renderer/aquarium-materials.mjs');
  const { makeHabitatScenery, habitatChannelZ, HABITAT_WATER_LEVEL } = await import('../src/renderer/habitat-scenery.mjs');
  const { makeHabitatFauna } = await import('../src/renderer/habitat-fauna.mjs');
  const visibleWidth = (z) => (17.5 - z) * Math.tan(Math.PI / 10) * (2560 / 720);
  let value = normalizeAquarium({ environment: 'terrarium' });
  const stock = Object.fromEntries(Object.entries(STOCK.terrarium).map(([id, n]) => [id, n * 2]));
  value = normalizeAquarium({ ...value, habitats: { ...value.habitats,
    terrarium: { ...value.habitats.terrarium, plantsOnly: false, rocks: 100, plants: 100, stock } } });
  const settings = { ...value, ...activeHabitat(value) };
  const scene = new THREE.Scene(), resources = aquariumResources();
  t.after(() => { scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); }); resources.dispose(); });
  const scenery = makeHabitatScenery(scene, resources, { ...settings, plantDensity: settings.plants, rockDensity: settings.rocks }, visibleWidth);
  const fauna = makeHabitatFauna({ scene, resources, habitat: 'terrarium', stock: settings.stock, species: SPECIES.terrarium,
    width: visibleWidth(0), floorAt: scenery.floorAt, visibleWidth, decorations: scenery.nodes,
    staticObstacles: scenery.staticObstacles, smart: () => true, ecology: scenery.ecology, onContact: scenery.contact,
    random: seededRandom(settings.seed ^ 82717), quality: 'eco', channelZ: habitatChannelZ, waterLevel: HABITAT_WATER_LEVEL });

  // The rocks as drawn: a body part is inside one when a vertical ray crosses its surface an odd number of times.
  const rocks = [];
  scene.updateMatrixWorld(true);
  scene.traverse((node) => { if (node.isInstancedMesh && /^(chip|stone|slate|mesa|scan|crystal)\/(stone|scanned|gem|cactus)$/.test(node.name)) rocks.push(node); });
  assert.ok(rocks.length > 0);
  const ray = new THREE.Raycaster(), hits = [];
  ray.ray.direction.set(0, -1, 0);
  const inside = (x, y, z) => {
    ray.ray.origin.set(x, y + 8, z); ray.far = 8; hits.length = 0;
    for (const mesh of rocks) {
      const side = mesh.material.side;
      mesh.material.side = THREE.DoubleSide; mesh.raycast(ray, hits); mesh.material.side = side;
    }
    const crossings = new Map();
    for (const hit of hits) crossings.set(hit.object.id * 65536 + hit.instanceId, (crossings.get(hit.object.id * 65536 + hit.instanceId) ?? 0) + 1);
    return [...crossings.values()].some((n) => n % 2);
  };

  let samples = 0, inRock = 0, merged = 0;
  for (let i = 1; i <= 30 * 40; i++) {
    fauna.update(i / 30, 1 / 30, .68, .3);
    if (i % 6) continue;
    for (const a of fauna.actors) {
      if (!a.visible || a.flies) continue;
      samples++;
      const c = Math.cos(a.heading + a.facingOffset), s = Math.sin(a.heading + a.facingOffset);
      if (!a.onSupport && a.intent !== 'den' && a.parts.some((p) => inside(a.x + c * p.x, a.base + p.minY + (p.maxY - p.minY) * .45, a.z - s * p.x))) inRock++;
      const other = fauna.probe(a, -Math.min(a.halfZ, .3) * .7).animal;
      if (other && !other.flies) merged++;
    }
  }
  // Before rocks of every shape were solid and residents gave way early: 11 % and 10 %.
  assert.ok(inRock / samples < .015, `inside a rock ${(100 * inRock / samples).toFixed(2)} % of the time`);
  assert.ok(merged / samples < .07, `merged with another resident ${(100 * merged / samples).toFixed(2)} % of the time`);
});

// The terrarium and the alien planet have a deep floor: residents spread over it and never leave it.
test('terrarium and alien residents use their deeper floor and stay on it', async (t) => {
  const THREE = await import('../node_modules/three/build/three.module.js');
  const { aquariumResources, seededRandom } = await import('../src/renderer/aquarium-materials.mjs');
  const { makeHabitatScenery } = await import('../src/renderer/habitat-scenery.mjs');
  const { makeHabitatFauna } = await import('../src/renderer/habitat-fauna.mjs');
  const { habitatBack } = await import('../src/renderer/habitat-locomotion.mjs');
  const visibleWidth = (z) => (17.5 - z) * Math.tan(Math.PI / 10) * (2560 / 720);
  for (const habitat of ['terrarium', 'alien', 'vivarium']) {
    let value = normalizeAquarium({ environment: habitat });
    value = normalizeAquarium({ ...value, habitats: { ...value.habitats, [habitat]: { ...value.habitats[habitat], plantsOnly: false } } });
    const settings = { ...value, ...activeHabitat(value) };
    const scene = new THREE.Scene(), resources = aquariumResources();
    t.after(() => { scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); }); resources.dispose(); });
    const scenery = makeHabitatScenery(scene, resources, { ...settings, plantDensity: settings.plants, rockDensity: settings.rocks }, visibleWidth);
    const fauna = makeHabitatFauna({ scene, resources, habitat, stock: settings.stock, species: SPECIES[habitat],
      width: visibleWidth(0), floorAt: scenery.floorAt, visibleWidth, decorations: scenery.nodes,
      staticObstacles: scenery.staticObstacles, smart: () => true, random: seededRandom(settings.seed ^ 82717), quality: 'eco' });
    const back = habitatBack(habitat);
    let deep = 0, samples = 0;
    for (let i = 1; i <= 30 * 30; i++) {
      fauna.update(i / 30, 1 / 30, .68, .3);
      if (i % 10) continue;
      for (const a of fauna.actors) {
        if (!a.visible) continue;
        samples++;
        assert.ok(a.z >= back - .05 && a.z <= 6.85, `${habitat} ${a.info.id} at z ${a.z.toFixed(2)}`);
        if (a.z < -11) deep++;
      }
    }
    if (back < -10) assert.ok(deep / samples > .07, `${habitat}: ${(100 * deep / samples).toFixed(1)} % behind z -11`);
    else assert.equal(back, -10);
  }
});
