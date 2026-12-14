'use strict';

// Stays of the aquarium fish that need the tank around them (section 3 of docs/todo-abitanti-habitat.md):
// clownfish at home in their anemone, a regal angelfish under the arch, a fish being cleaned at the
// cleaner shrimp's station.
const test = require('node:test');
const assert = require('node:assert/strict');

const audit = () => import('../scripts/aquarium-motion-audit.mjs');

// Each pair of clownfish lives in an anemone of the preset. By day a clownfish comes back to it again and
// again and spends long spells nestled among its tentacles, which part round it; between them it keeps
// close round it. Measured in the real presets, with all the rocks and coral that stand round an anemone.
test('clownfish spend a good share of their time nestled in their anemone, in the reef and the atoll', async () => {
  const { buildAquarium, presetSettings, residents } = await audit();
  for (const preset of ['reef', 'atoll']) {
    const tank = await buildAquarium(presetSettings(preset));
    try {
      const clowns = residents(tank).filter((animal) => animal.id === 'clown' || animal.id === 'blackClown');
      assert.equal(clowns.length, 4, `${preset}: two pairs of clownfish`);
      const watch = new Map(clowns.map((clown) => [clown, { seen: 0, near: 0, nestled: 0 }]));
      for (let frame = 0; frame < 90 * 30; frame++) {
        tank.frame(1 / 30, 1);
        for (const [{ node, actor }, entry] of watch) {
          if (!node.visible) continue;
          entry.seen++;
          const home = actor.anemone, { x, y, z } = node.position;
          const across = Math.hypot(x - home.x, z - home.z), above = y - home.y;
          // Within reach: over the crown, not more than a body length above it.
          if (across < 1.2 && above < 1.6) entry.near++;
          // Among the tentacles: the body's middle under a unit over the anemone's base, the belly in the crown.
          if (across < 1 && above < 1.1) entry.nestled++;
        }
      }
      const pairs = new Map();
      for (const [{ actor }, entry] of watch) {
        const who = `${preset} ${actor.id} #${actor.index}`;
        assert.ok(entry.nestled > 30, `${who} nestles among the tentacles of its anemone (${entry.nestled} frames)`);
        assert.ok(entry.near / entry.seen > .12, `${who} keeps coming back to its anemone (${(entry.near / entry.seen * 100).toFixed(0)} %)`);
        const pair = pairs.get(actor.anemone) ?? [];
        pairs.set(actor.anemone, [...pair, entry.near / entry.seen]);
      }
      assert.equal(pairs.size, 2, `${preset}: each pair has an anemone of its own`);
      for (const [home, shares] of pairs) {
        const share = shares.reduce((a, b) => a + b, 0) / shares.length;
        assert.ok(share > .25, `${preset}: the pair at ${home.x.toFixed(1)}, ${home.z.toFixed(1)} spends ${(share * 100).toFixed(0)} % of its time there`);
      }
    } finally {
      tank.dispose();
    }
  }
});

// By night the pair sleeps in the anemone.
test('by night a pair of clownfish sleeps nestled in its anemone', async () => {
  const { buildAquarium, presetSettings, residents } = await audit();
  const tank = await buildAquarium(presetSettings('reef'));
  try {
    const clowns = residents(tank).filter((animal) => animal.id === 'clown');
    const asleep = new Map(clowns.map((clown) => [clown, 0]));
    for (let frame = 0; frame < 60 * 30; frame++) {
      tank.frame(1 / 30, .05);
      for (const clown of clowns) {
        const { node, actor } = clown, home = actor.anemone;
        if (actor.activity?.kind === 'sleep' && Math.hypot(node.position.x - home.x, node.position.z - home.z) < 1
          && node.position.y - home.y < 1.1) asleep.set(clown, asleep.get(clown) + 1);
      }
    }
    for (const [{ actor }, frames] of asleep) assert.ok(frames > 150, `clownfish #${actor.index} sleeps in its anemone (${frames} frames)`);
  } finally {
    tank.dispose();
  }
});

// The atoll's arch is the overhang a regal angelfish browses under: too low for the room a swimming body
// keeps, but its real outline fits under the vault. It glides in from the water in front, browses there
// with stone over its back, and glides out again, never stopping.
test('a regal angelfish browses under the vault of the arch in the atoll', async () => {
  const [THREE, { buildAquarium, presetSettings, residents }] = await Promise.all([import('three'), audit()]);
  const tank = await buildAquarium(presetSettings('atoll'));
  try {
    const regals = residents(tank).filter((animal) => animal.id === 'regal');
    let arch;
    tank.scene.traverse((node) => { if (node.userData?.decoration === 'arch') arch = node; });
    const local = new THREE.Vector3(), up = new THREE.Vector3(), top = new THREE.Vector3();
    const last = new Map(regals.map(({ node }) => [node, node.position.clone()]));
    let under = 0, slowest = Infinity;
    for (let frame = 0; frame < 120 * 30; frame++) {
      tank.frame(1 / 30, 1);
      for (const { node, actor } of regals) {
        const speed = last.get(node).distanceTo(node.position) * 30;
        last.get(node).copy(node.position);
        if (actor.activity?.kind !== 'overhang' || !actor.activity.through || !(actor.activity.until > tank.elapsed)) continue;
        arch.worldToLocal(local.copy(node.position));
        up.copy(node.position).setY(node.position.y + actor.contact.half[1] + .1);
        top.copy(up).setY(up.y + 1.6);
        // Within the arch, between its feet, with stone over its back.
        if (Math.abs(local.x) < 1.5 && Math.abs(local.z + .18) < .7 && !tank.obstacles.clear(up, top, .06, .06)) {
          under++;
          slowest = Math.min(slowest, speed);
        }
      }
    }
    assert.ok(under > 90, `a regal browses under the vault (${under} frames)`);
    assert.ok(slowest > .03, `drifting there, never quite still (${slowest.toFixed(3)} units/s)`);
  } finally {
    tank.dispose();
  }
});

// While the cleaner shrimp works on a fish at its station (`cleaning` on the fish rises to 1), the fish holds
// its mouth open, its gill covers and fins spread; when the shrimp has done it closes them again.
test('a fish being cleaned opens its mouth and spreads its gill covers, and closes them after', async () => {
  const [THREE, { makeFishMotion }, { seededRandom }, { createFoodSimulation }] = await Promise.all([import('three'),
    import('../src/renderer/aquarium-fish-motion.mjs'), import('../src/renderer/aquarium-materials.mjs'),
    import('../src/renderer/aquarium-feeding.mjs')]);
  const random = seededRandom(17), swimmingContacts = new Map();
  const motion = makeFishMotion(10, [], createFoodSimulation({ random, floor: () => 0 }), { waterline: 7.25, swimmingContacts });
  const mesh = new THREE.Object3D();
  mesh.userData.swimStroke = new THREE.Vector4();
  mesh.userData.display = new THREE.Vector2();
  motion.add('tang', { speed: 1, pattern: 2 }, [mesh], random, { contact: { center: 0, half: [.45, .2, .12] }, radius: .5, height: .25, nose: .4 });
  const display = mesh.userData.display;
  const run = (seconds, cleaning) => {
    let low = Infinity;
    for (let tick = 0; tick < seconds * 30; tick++) {
      mesh.userData.cleaning = cleaning(tick / 30);
      motion.draw(1 / 30, 1);
      if (tick > 30) low = Math.min(low, display.y);
    }
    return low;
  };
  run(3, () => 0);
  assert.ok(display.x < .01 && display.y < .01, 'a fish swimming about keeps its mouth and gills closed');
  // The shrimp's own weight rises over a second or so; the fish follows it without a jump.
  let last = display.clone(), jump = 0;
  for (let tick = 0; tick < 6 * 30; tick++) {
    mesh.userData.cleaning = Math.min(1, tick / 30);
    motion.draw(1 / 30, 1);
    jump = Math.max(jump, display.distanceTo(last));
    last.copy(display);
  }
  assert.ok(display.y > .6, `while it is cleaned its mouth stands open (${display.y.toFixed(2)})`);
  assert.ok(display.x > .45 && display.x < .8, `its gill covers and fins spread, less than a displaying betta (${display.x.toFixed(2)})`);
  assert.ok(run(4, () => 1) > .55, 'and stays open, breathing, while the shrimp works');
  assert.ok(jump < .2, `opening without a snap (${jump.toFixed(3)} in a frame)`);
  run(3, () => 0);
  assert.ok(display.x < .05 && display.y < .05, 'once the shrimp has done, the fish closes them again');
});
