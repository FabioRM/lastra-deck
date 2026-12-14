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
      // The height as shown: stepping up onto a rock or down from it, the body is above its walking base.
      const shown = a.base + (a.climbOffset ?? 0) + (a.climbLift ?? 0);
      if (!a.onSupport && a.intent !== 'den' && a.parts.some((p) => inside(a.x + c * p.x, shown + p.minY + (p.maxY - p.minY) * .45, a.z - s * p.x))) inRock++;
      const other = fauna.probe(a, -Math.min(a.halfZ, .3) * .7).animal;
      if (other && !other.flies) merged++;
    }
  }
  // Before rocks of every shape were solid and residents gave way early: 11 % and 10 %.
  assert.ok(inRock / samples < .015, `inside a rock ${(100 * inRock / samples).toFixed(2)} % of the time`);
  assert.ok(merged / samples < .07, `merged with another resident ${(100 * merged / samples).toFixed(2)} % of the time`);
});

// The ground bends up into the back wall: residents spread up the curve, never past the limit at their x
// (where the curve has steepened to about 40 degrees, or 53 for climbers and fliers).
test('residents walk up the curve of the back wall and stay in front of its steep part', async (t) => {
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
    let deep = 0, samples = 0;
    for (let i = 1; i <= 30 * 30; i++) {
      fauna.update(i / 30, 1 / 30, .68, .3);
      if (i % 10) continue;
      for (const a of fauna.actors) {
        if (!a.visible) continue;
        samples++;
        assert.ok(a.z >= habitatBack(habitat, a.x, true) - .05 && a.z <= 6.85, `${habitat} ${a.info.id} at z ${a.z.toFixed(2)}`);
        if (a.z < -11) deep++;
      }
    }
    // The terrarium and the alien planet start deep; in the vivarium they walk up to the curve.
    assert.ok(deep / samples > (habitat === 'vivarium' ? .005 : .07), `${habitat}: ${(100 * deep / samples).toFixed(1)} % behind z -11`);
  }
});

// Land animals stay out of the water: walkers keep to the dry bank of the paludarium, crabs to the wet
// margin and herons to the shallows. Bathing birds fly in and out above the dish's water surface.
test('land animals keep out of the water in the paludarium and out of water dishes', async (t) => {
  const THREE = await import('../node_modules/three/build/three.module.js');
  const { aquariumResources, seededRandom } = await import('../src/renderer/aquarium-materials.mjs');
  const { makeHabitatScenery, habitatChannelZ, HABITAT_WATER_LEVEL } = await import('../src/renderer/habitat-scenery.mjs');
  const { makeHabitatFauna } = await import('../src/renderer/habitat-fauna.mjs');
  const visibleWidth = (z) => (17.5 - z) * Math.tan(Math.PI / 10) * (2560 / 720);
  const cases = [
    ['paludarium', { vampireCrab: 3, redClawCrab: 2, fiddlerCrab: 2, greenHeron: 1, spottedSalamander: 2, crocSkink: 2, waterDragon: 1 }, []],
    ['terrarium', { ...STOCK.terrarium, leopardGecko: 6, starTortoise: 4 }, [{ type: 'clayBowl', x: 0, depth: 45, size: 160, rotation: 0 },
      { type: 'clayBowl', x: -40, depth: 20, size: 140, rotation: 0 }]],
  ];
  for (const [habitat, stock, decorations] of cases) {
    let value = normalizeAquarium({ environment: habitat });
    value = normalizeAquarium({ ...value, habitats: { ...value.habitats, [habitat]: { ...value.habitats[habitat], plantsOnly: false, stock, decorations } } });
    const settings = { ...value, ...activeHabitat(value) };
    const scene = new THREE.Scene(), resources = aquariumResources();
    t.after(() => { scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); }); resources.dispose(); });
    const scenery = makeHabitatScenery(scene, resources, { ...settings, plantDensity: settings.plants, rockDensity: settings.rocks }, visibleWidth);
    const fauna = makeHabitatFauna({ scene, resources, habitat, stock: settings.stock, species: SPECIES[habitat],
      width: visibleWidth(0), floorAt: scenery.floorAt, visibleWidth, decorations: scenery.nodes,
      staticObstacles: scenery.staticObstacles, smart: () => true, ecology: scenery.ecology, onContact: scenery.contact,
      random: seededRandom(settings.seed ^ 82717), quality: 'eco', channelZ: habitatChannelZ, waterLevel: HABITAT_WATER_LEVEL });
    const box = new THREE.Box3(), size = new THREE.Vector3(), centre = new THREE.Vector3();
    const dishes = scenery.nodes.filter((node) => node.name === 'clayBowl').map((node) => {
      box.setFromObject(node); box.getSize(size); box.getCenter(centre);
      return { x: centre.x, z: centre.z, r: Math.min(size.x, size.z) * .3,
        surface: node.localToWorld(new THREE.Vector3(0, .255, 0)).y };
    });
    assert.equal(dishes.length, decorations.length);
    let samples = 0, wet = 0, deep = 0, inDish = 0;
    for (let i = 1; i <= 30 * 40; i++) {
      fauna.update(i / 30, 1 / 30, .68, .3);
      if (i % 6) continue;
      for (const a of fauna.actors) {
        if (!a.visible || a.flies || a.swims) continue;
        samples++;
        // On a stone or a branch it is above the water whatever lies below.
        if (a.onSupport || a.bridge) continue;
        const depth = HABITAT_WATER_LEVEL - scenery.floorAt(a.x, a.z);
        // Frogs, water snakes and water lizards may swim, at the surface; everyone else stays dry.
        if (habitat === 'paludarium' && a.surfaceSwimmer && depth > .3) assert.ok(a.base + a.maxY > HABITAT_WATER_LEVEL, `${a.info.id} walks the bottom`);
        if (habitat === 'paludarium' && a.info.movement !== 'wade' && !a.amphibious && !a.surfaceSwimmer && !(a.hops && a.jumpPhase < 1) && depth > .02) wet++;
        if (habitat === 'paludarium' && a.wadeDepth !== undefined && depth > a.wadeDepth + .05) deep++;
        for (const dish of dishes) {
          if (Math.hypot(a.x - dish.x, a.z - dish.z) >= dish.r) continue;
          if (a.info.group === 'birds' && a.buzz) {
            assert.ok(a.base + a.sole >= dish.surface - .001, `${a.info.id} below the water during a bath`);
          } else inDish++;
        }
      }
    }
    assert.ok(samples > 0, habitat);
    assert.ok(wet / samples < .005, `${habitat}: walkers in the water ${(100 * wet / samples).toFixed(2)} % of the time`);
    assert.ok(deep / samples < .01, `${habitat}: waders out of their depth ${(100 * deep / samples).toFixed(2)} % of the time`);
    assert.equal(inDish, 0, `${habitat}: an animal walked into a water dish`);
  }
});

// Climbers and rock-sitters do not pace one support for ever: they come down at its edge, wander and
// climb a free one again, stepping up and down at the edge rather than walking through the rock.
test('rock-sitters come down from their rocks and climb back up', async (t) => {
  const THREE = await import('../node_modules/three/build/three.module.js');
  const { aquariumResources, seededRandom } = await import('../src/renderer/aquarium-materials.mjs');
  const { makeHabitatScenery } = await import('../src/renderer/habitat-scenery.mjs');
  const { makeHabitatFauna } = await import('../src/renderer/habitat-fauna.mjs');
  const visibleWidth = (z) => (17.5 - z) * Math.tan(Math.PI / 10) * (2560 / 720);
  let value = normalizeAquarium({ environment: 'terrarium' });
  const stock = { leopardGecko: 3, knobtail: 2, beardedDragon: 2, spinyAgama: 3, starTortoise: 2, pancakeTortoise: 1 };
  value = normalizeAquarium({ ...value, habitats: { ...value.habitats,
    terrarium: { ...value.habitats.terrarium, plantsOnly: false, rocks: 100, plants: 60, stock } } });
  const settings = { ...value, ...activeHabitat(value) };
  const scene = new THREE.Scene(), resources = aquariumResources();
  t.after(() => { scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); }); resources.dispose(); });
  const scenery = makeHabitatScenery(scene, resources, { ...settings, plantDensity: settings.plants, rockDensity: settings.rocks }, visibleWidth);
  const fauna = makeHabitatFauna({ scene, resources, habitat: 'terrarium', stock: settings.stock, species: SPECIES.terrarium,
    width: visibleWidth(0), floorAt: scenery.floorAt, visibleWidth, decorations: scenery.nodes,
    staticObstacles: scenery.staticObstacles, smart: () => true, random: seededRandom(settings.seed ^ 82717), quality: 'eco' });
  const was = new Map(fauna.actors.map((a) => [a, a.onSupport]));
  let leaves = 0, mounts = 0, onSupport = 0, samples = 0;
  for (let i = 1; i <= 30 * 150; i++) {
    fauna.update(i / 30, 1 / 30, .68, .3);
    if (i % 15) continue;
    for (const a of fauna.actors) {
      if (!a.climber) continue;
      samples++;
      if (a.onSupport) onSupport++;
      if (was.get(a) && !a.onSupport) leaves++;
      if (!was.get(a) && a.onSupport) mounts++;
      was.set(a, a.onSupport);
    }
  }
  assert.ok(leaves >= 2, `${leaves} came down`);
  assert.ok(mounts >= 1, `${mounts} climbed up`);
  assert.ok(onSupport / samples < .85, `on a support ${(100 * onSupport / samples).toFixed(0)} % of the time`);
});
