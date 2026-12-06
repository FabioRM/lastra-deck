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
