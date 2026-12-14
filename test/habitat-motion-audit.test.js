'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

// The headless audit projects every resident through the panel camera. Outside a declared rest
// (resting, perched, on a branch, grazing, between hops) no animal may stand still for long, jump
// or spin, in any of the five land habitats, with Smart behaviour on or off.
test('residents of every land habitat keep moving outside their declared rests, without jumps or spins', async () => {
  const { auditHabitat } = await import('../scripts/fauna-motion-audit.mjs');
  for (const habitat of ['terrarium', 'vivarium', 'paludarium', 'alien', 'rainforest']) {
    for (const smart of [false, true]) {
      for (const entry of auditHabitat(habitat, 24437 + 7919, smart)) {
        assert.ok(entry.stall < 2.2, `${habitat} ${entry.id} stood still for ${entry.stall.toFixed(2)} s (Smart ${smart})`);
        assert.ok(entry.step < .2, `${habitat} ${entry.id} jumped ${entry.step.toFixed(3)} between frames`);
        assert.ok(entry.turn < .25, `${habitat} ${entry.id} turned ${entry.turn.toFixed(3)} rad in one frame`);
      }
    }
  }
});

test('a fiddler crab completes its bank turn instead of pushing into the lane boundary', async () => {
  const { auditHabitat } = await import('../scripts/fauna-motion-audit.mjs');
  const { stock } = require('../scripts/habitat-load.cjs').populations().find(row => row.id === 'paludarium');
  const rows = auditHabitat('paludarium', 48194, true, { stock, seconds: 30, rate: '30' });
  const crab = rows.find(row => row.id === 'fiddlerCrab');
  assert.ok(crab.stall < .4, 'bank turn stalled for ' + crab.stall + 's');
  assert.ok(crab.turn < .25 && crab.step < .2);
});

// The foot audit follows each walker's planted feet in the world with the shader's own formula. Through
// turns, and when the steps only carry the animal round a pivot, a planted foot stays near where it was
// put down: before the turn was undone at the feet, the worst walkers slid 0.6–0.8 of a stride.
test('planted feet stay put through turns and steps round a pivot', async () => {
  const { auditFeet } = await import('../scripts/foot-contact-audit.mjs');
  for (const habitat of ['terrarium', 'vivarium', 'alien', 'rainforest']) {
    for (const entry of auditFeet(habitat, 32356, 30).filter((row) => row.stances >= 30)) {
      assert.ok(entry.p95 < .4, `${habitat} ${entry.id}: 95th percentile slide ${entry.p95.toFixed(3)} of a stride`);
      assert.ok(entry.median < .15, `${habitat} ${entry.id}: median slide ${entry.median.toFixed(3)} of a stride`);
    }
  }
});

test('two residents resting against each other walk apart instead of freezing together', async () => {
  const { habitatLocomotion } = await import('../src/renderer/habitat-locomotion.mjs');
  const { seededRandom } = await import('../src/renderer/aquarium-materials.mjs');
  const { SPECIES } = require('../src/shared/habitat-fauna.js');
  const actors = [];
  const sim = habitatLocomotion({ actors, random: seededRandom(5), width: 12, visibleWidth: () => 12,
    habitat: 'terrarium', floorAt: () => 0, decorations: [], staticObstacles: [] });
  const shape = { x: .45, z: .2, minY: 0, maxY: .3, reach: .5, parts: [] };
  // Two geckos of the same size placed almost on top of each other, both at rest.
  sim.start({ info: SPECIES.terrarium.leopardGecko, index: 0, x: 0, z: 0, scale: 1, heading: 0 }, shape);
  sim.start({ info: SPECIES.terrarium.leopardGecko, index: 1, x: .25, z: .05, scale: 1, heading: 1 }, shape);
  // Spawning spreads them apart; put the second one back against the first.
  Object.assign(actors[1], { x: .25, z: .05, oldX: .25, oldZ: .05, olderX: .25, olderZ: .05 });
  for (const actor of actors) actor.rest = 2;
  assert.ok(Math.hypot(actors[0].x - actors[1].x, actors[0].z - actors[1].z) < (actors[0].radius + actors[1].radius) * .55);
  let separated = false;
  for (let frame = 0; frame < 300 && !separated; frame++) {
    sim.update(1 / 30, 1);
    const [a, b] = actors;
    separated = Math.hypot(a.x - b.x, a.z - b.z) > (a.radius + b.radius) * .6;
  }
  assert.ok(separated, 'they move apart within ten seconds');
});

test('a resting frog strikes at an insect in front of it, which always gets away; snails leave slime, not prints', async () => {
  const { habitatLocomotion } = await import('../src/renderer/habitat-locomotion.mjs');
  const { seededRandom } = await import('../src/renderer/aquarium-materials.mjs');
  const { traceStyle } = await import('../src/renderer/habitat-traces.mjs');
  const { SPECIES } = require('../src/shared/habitat-fauna.js');
  const actors = [];
  const sim = habitatLocomotion({ actors, random: seededRandom(11), width: 12, visibleWidth: () => 12,
    habitat: 'vivarium', floorAt: () => 0, decorations: [], staticObstacles: [] });
  const shape = { x: .3, z: .15, minY: 0, maxY: .25, reach: .4, parts: [] };
  sim.start({ info: SPECIES.vivarium.milkFrog, index: 0, x: 0, z: 0, scale: 1, heading: 0 }, shape);
  sim.start({ info: SPECIES.vivarium.paperKite, index: 1, x: .9, z: 0, scale: .8, heading: Math.PI }, shape);
  const [frog, butterfly] = actors;
  let struck = false;
  for (let frame = 0; frame < 240 && !struck; frame++) {
    Object.assign(frog, { x: 0, z: 0, heading: 0, cos: 1, sin: 0, rest: 2, velocity: 0, visible: true, onSupport: false });
    Object.assign(butterfly, { x: .9, z: 0, base: frog.base + .3, onSupport: false, visible: true });
    sim.update(1 / 30, 1);
    struck = frog.strikePending === true;
  }
  assert.ok(struck, 'the frog strikes');
  assert.equal(butterfly.intent, 'escape');
  assert.ok(butterfly.goalX > 1.5, 'and the butterfly flies off away from it');
  assert.equal(traceStyle({ visible: true, info: SPECIES.vivarium.forestSnail }), 'slime');
});

// A fiddler crab resting on the emerged bank leaves balls of sifted mud round itself; under water, or
// walking, it leaves none.
test('a fiddler crab feeding on the bank leaves little balls of mud', async () => {
  const THREE = await import('../node_modules/three/build/three.module.js');
  const { aquariumResources } = await import('../src/renderer/aquarium-materials.mjs');
  const { makeHabitatTraces, TRACE_KINDS } = await import('../src/renderer/habitat-traces.mjs');
  const { SPECIES } = require('../src/shared/habitat-fauna.js');
  const resources = aquariumResources();
  try {
    const balls = (floor, velocity) => {
      const scene = new THREE.Scene();
      const traces = makeHabitatTraces(scene, resources, { habitat: 'paludarium', floorAt: () => floor, waterLevel: .38 });
      const crab = { info: SPECIES.paludarium.fiddlerCrab, visible: true, velocity, beat: 0, heading: 0, scale: 1, halfX: .3, halfZ: .2,
        renderPosition: new THREE.Vector3(0, floor, 0) };
      for (let time = 0; time < 3; time += 1 / 30) traces.update([crab], time);
      const prints = scene.children.find((node) => node.isInstancedMesh);
      let count = 0;
      for (let index = 0; index < prints.count; index++) {
        if (prints.instanceColor.getY(index) === TRACE_KINDS.pellet && prints.instanceColor.getX(index) > 0) count++;
      }
      return count;
    };
    assert.ok(balls(.5, 0) >= 4, 'resting on the bank');
    assert.equal(balls(.2, 0), 0, 'nothing under water');
    assert.equal(balls(.5, .4), 0, 'nothing while it walks');
  } finally { resources.dispose(); }
});

// Startled, a jackrabbit runs off weaving from side to side in soft curves, never turning sharply.
test('a startled jackrabbit zig-zags away in soft curves', async () => {
  const THREE = await import('../node_modules/three/build/three.module.js');
  const { normalizeAquarium, activeHabitat } = require('../src/shared/aquarium.js');
  const { SPECIES } = require('../src/shared/habitat-fauna.js');
  const { aquariumResources, seededRandom } = await import('../src/renderer/aquarium-materials.mjs');
  const { makeHabitatScenery, habitatChannelZ, HABITAT_WATER_LEVEL } = await import('../src/renderer/habitat-scenery.mjs');
  const { makeHabitatFauna } = await import('../src/renderer/habitat-fauna.mjs');
  const value = normalizeAquarium({ environment: 'terrarium' });
  const settings = { ...value, ...activeHabitat(value), seed: 3, stock: { jackrabbit: 1 } };
  const resources = aquariumResources();
  try {
    const visibleWidth = (z) => Math.max(.7, (17.5 - z) * Math.tan(Math.PI / 10) * (2560 / 720));
    const scene = new THREE.Scene();
    const scenery = makeHabitatScenery(scene, resources, { ...settings, plantDensity: settings.plants, rockDensity: settings.rocks }, visibleWidth);
    const fauna = makeHabitatFauna({ scene, resources, habitat: 'terrarium', stock: settings.stock, species: SPECIES.terrarium,
      width: visibleWidth(0), floorAt: scenery.floorAt, visibleWidth, decorations: scenery.nodes, staticObstacles: scenery.staticObstacles,
      smart: () => false, ecology: scenery.ecology, onContact: scenery.contact, random: seededRandom(3), quality: 'eco',
      channelZ: habitatChannelZ, waterLevel: HABITAT_WATER_LEVEL });
    const hare = fauna.actors.find((a) => a.info.id === 'jackrabbit');
    let time = 0, reversals = 0, sharpest = 0;
    const step = () => { time += 1 / 30; fauna.update(time, 1 / 30, 1, 0); };
    for (let round = 0; round < 6; round++) {
      for (let frame = 0; frame < 150; frame++) step();
      fauna.attract(hare.x + .5, hare.z + .2);
      let sign = 0;
      for (let frame = 0; frame < 60; frame++) {
        step();
        const turn = Math.atan2(Math.sin(hare.heading - hare.oldYaw), Math.cos(hare.heading - hare.oldYaw));
        sharpest = Math.max(sharpest, Math.abs(turn));
        if (Math.abs(turn) > .004) { if (sign && Math.sign(turn) !== sign) reversals++; sign = Math.sign(turn); }
      }
    }
    assert.ok(reversals >= 12, `it weaves (${reversals} changes of direction in six escapes)`);
    assert.ok(sharpest < .25, `in soft curves (${sharpest.toFixed(3)} rad in one frame at most)`);
  } finally { resources.dispose(); }
});
