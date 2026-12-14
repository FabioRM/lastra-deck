'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { SPECIES } = require('../src/shared/habitat-fauna');

// One alien animal alone on flat ground, heading +x from the origin towards a goal, with every other
// errand put off so that only the way to the goal steers it.
async function alone(id, goal = [6, -8], options = {}) {
  const { habitatLocomotion } = await import('../src/renderer/habitat-locomotion.mjs');
  const { seededRandom } = await import('../src/renderer/aquarium-materials.mjs');
  const actors = [];
  const sim = habitatLocomotion({ actors, random: seededRandom(7), width: 30, visibleWidth: () => 30,
    habitat: 'alien', floorAt: options.floorAt ?? (() => 0), decorations: [], staticObstacles: [] });
  const info = SPECIES.alien[id];
  sim.start({ info, index: 0, x: 0, z: 0, scale: info.size, heading: 0 }, { x: .5, z: .45, minY: 0, maxY: 1.2, reach: .8, parts: [] });
  const a = actors[0];
  const never = 1e9;
  Object.assign(a, { x: 0, z: 0, heading: 0, oldYaw: 0, rest: 0, goalX: goal[0], goalZ: goal[1], thinkAt: never, noticeAt: never,
    nextVisit: never, nextFurniture: never, pounceAt: never, stoopAt: never, courtAt: never, bout: never, nextLight: never,
    velocity: a.gait[0] * a.pace });
  return { a, sim };
}

// The «Prima prova» of the alien planet: a strider, a sail and an orb face the same curve, and each takes
// it by its own mechanism. The strider slows and steps round, its trunk swinging over the planted
// tripod; the sail banks before its heading swings and keeps its airspeed; the orb's heading comes round
// ahead of its path, which skids outward, with the bell tilted into the turn.
test('a strider, a sail and an orb take the same curve each by its own mechanism', async () => {
  const strider = await alone('prismStrider');
  let swayLow = 0, swayHigh = 0, liftLow = 0, liftHigh = 0;
  for (let i = 0; i < 30 * 5; i++) {
    strider.sim.update(1 / 30, 1);
    const [sway, lift] = strider.a.carriage;
    swayLow = Math.min(swayLow, sway); swayHigh = Math.max(swayHigh, sway);
    liftLow = Math.min(liftLow, lift); liftHigh = Math.max(liftHigh, lift);
    assert.equal(strider.a.roll, 0, 'the strider\'s body stays level on its legs');
  }
  assert.ok(swayLow < -.04 && swayHigh > .04, `the trunk swings from one tripod to the other (${swayLow.toFixed(3)} to ${swayHigh.toFixed(3)})`);
  assert.ok(liftLow < -.02 && liftHigh > .02, `and vaults over each (${liftLow.toFixed(3)} to ${liftHigh.toFixed(3)})`);

  const sail = await alone('nebulaSail');
  const cruise = sail.a.velocity;
  let bankedAt = null, turnedAt = null, slowest = Infinity;
  for (let i = 0; i < 30 * 3; i++) {
    sail.sim.update(1 / 30, 1);
    if (bankedAt === null && sail.a.roll < -.1) bankedAt = i;
    if (turnedAt === null && sail.a.heading > .1) turnedAt = i;
    slowest = Math.min(slowest, sail.a.velocity);
  }
  assert.ok(bankedAt !== null && turnedAt !== null && bankedAt < turnedAt, `the sail banks (tick ${bankedAt}) before it turns (tick ${turnedAt})`);
  assert.ok(slowest > cruise * .8, `and keeps its airspeed (${slowest.toFixed(2)} of ${cruise.toFixed(2)})`);

  const orb = await alone('lanternOrb');
  let skid = 0, tilt = 0, lastX = 0, lastZ = 0;
  for (let i = 0; i < 30 * 2; i++) {
    orb.sim.update(1 / 30, 1);
    const path = Math.atan2(-(orb.a.z - lastZ), orb.a.x - lastX);
    lastX = orb.a.x; lastZ = orb.a.z;
    skid = Math.max(skid, orb.a.heading - path);
    tilt = Math.min(tilt, orb.a.roll);
  }
  assert.ok(skid > .2, `the orb's path lags its heading by ${skid.toFixed(2)} rad`);
  assert.ok(tilt < -.04, `and its bell tilts into the turn (${tilt.toFixed(3)})`);
});

// The shader reads the carriage back from four numbers; the last packs the trunk's pivot with the lean
// and the roll of the tall parts.
test('the carriage survives its packing for the shader', async () => {
  const { packCarriage } = await import('../src/renderer/habitat-alien-motion.mjs');
  const a = { carriage: [.05, -.03, .12, -.37, .21], oldCarriage: [.01, -.01, .02, -.1, .05], carriagePivot: .88 };
  const [x, y, z, w] = packCarriage(a, 1, [0, 0, 0, 0]);
  assert.deepEqual([x, y, z], [.05, -.03, .12]);
  // As in ALIEN_CARRIAGE_GLSL.
  const code = Math.floor(w + .5), above = Math.floor((code + .5) / 101), pivotLevel = Math.floor((above + .5) / 201);
  const roll = (code - above * 101 - 50) * .01, lean = (above - pivotLevel * 201 - 100) * .01, pivot = pivotLevel * .02;
  assert.ok(Math.abs(roll - .21) < .006 && Math.abs(lean + .37) < .006 && Math.abs(pivot - .88) < .011, `${roll} ${lean} ${pivot}`);
  const still = packCarriage({}, .5, [1, 1, 1, 1]);
  assert.deepEqual(still.slice(0, 3), [0, 0, 0]);
  assert.equal(still[3], 100 * 101 + 50, 'no carriage leaves every part as it is');
});
