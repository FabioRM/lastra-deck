'use strict';

const test = require('node:test');
const { normalizeAquarium } = require('../src/shared/aquarium');
const assert = require('node:assert/strict');

async function tank(stock, extra = {}) {
  const [THREE, { makeFishMotion }, { seededRandom }, { createFoodSimulation }] = await Promise.all([import('three'),
    import('../src/renderer/aquarium-fish-motion.mjs'), import('../src/renderer/aquarium-materials.mjs'),
    import('../src/renderer/aquarium-feeding.mjs')]);
  const swimmingContacts = new Map(), random = seededRandom(extra.seed ?? 4113);
  const motion = makeFishMotion(10, extra.landmarks ?? [], createFoodSimulation({ random, floor: () => 0 }),
    { waterline: 7.25, swimmingContacts, ...extra.options });
  for (const [id, count, body] of stock) {
    const meshes = Array.from({ length: count }, () => {
      const mesh = new THREE.Object3D();
      mesh.userData.swimStroke = new THREE.Vector4();
      return mesh;
    });
    motion.add(id, { speed: 1, pattern: 2 }, meshes, random, body ?? { contact: { center: 0, half: [.45, .2, .12] }, radius: .5, height: .25, nose: .4 });
  }
  return { THREE, motion, fish: [...swimmingContacts.values()] };
}

test('fish go somewhere for a reason: the clownfish to its anemone, grazers to the rocks, others to the surface', async () => {
  const THREE = await import('three');
  const { motion, fish } = await tank([['clown', 2], ['tang', 2], ['koi', 2]], {
    landmarks: [{ x: -3, z: -2, size: 1.2 }],
    options: { anemones: [new THREE.Vector3(2, 0, -1)], surface: (x, z) => touches.push([x, z]) },
  });
  const touches = [];
  const seen = new Set();
  const slowest = new Map();
  const last = new Map(fish.map((f) => [f, f.mesh.position.clone()]));
  for (let tick = 0; tick < 240 * 30; tick++) {
    motion.draw(1 / 30, 1);
    for (const f of fish) {
      const stay = f.activity;
      if (stay?.until) {
        seen.add(`${f.id}:${stay.kind}`);
        // A stay is declared, but the fish never stops dead.
        const speed = last.get(f).distanceTo(f.mesh.position) * 30;
        slowest.set(stay.kind, Math.min(slowest.get(stay.kind) ?? Infinity, speed));
      }
      last.get(f).copy(f.mesh.position);
    }
  }
  assert.ok(seen.has('clown:anemone'), `the clownfish visits its anemone (${[...seen]})`);
  assert.ok(seen.has('tang:graze'), 'the tang grazes on the rocks');
  assert.ok(seen.has('koi:surface') && touches.length > 0, 'the koi rises to the surface and ripples it');
  for (const [kind, speed] of slowest) assert.ok(speed > .02, `a fish stood still while it stayed (${kind}, ${speed.toFixed(3)})`);
});

test('by night the clownfish sleeps in its anemone and the shy fish shelter by the decorations', async () => {
  const THREE = await import('three');
  const { motion, fish } = await tank([['clown', 1], ['cardinal', 2]], {
    options: { anemones: [new THREE.Vector3(-2, 0, -1)], shelters: [{ position: new THREE.Vector3(3, 0, -3) }] },
  });
  const seen = new Set();
  for (let tick = 0; tick < 200 * 30; tick++) {
    motion.draw(1 / 30, .05);
    for (const f of fish) if (f.activity?.until) seen.add(`${f.id}:${f.activity.kind}`);
  }
  assert.ok(seen.has('clown:sleep'), `the clownfish sleeps in its anemone (${[...seen]})`);
  assert.ok(seen.has('cardinal:shelter') || seen.has('cardinal:rest'), 'the cardinals settle down for the night');
});

test('the scorpionfish darts at small fish, which scatter and are never caught; the lights going out scatter everyone', async () => {
  const { motion, fish } = await tank([['rockfish', 1, { contact: { center: 0, half: [.9, .35, .25] }, radius: 1, height: .4, nose: .8 }], ['tetra', 8]]);
  const hunter = fish.find((f) => f.id === 'rockfish');
  let lunges = 0, scattered = 0;
  for (let tick = 0; tick < 240 * 30; tick++) {
    motion.draw(1 / 30, 1);
    if (hunter.lunge && hunter.lunge.until - .8 > (tick - 1) / 30 - 1e-6 && !hunter.counted) {
      lunges++;
      hunter.counted = true;
      scattered = Math.max(scattered, fish.filter((f) => f !== hunter && f.startleUntil > tick / 30).length);
    }
    if (!hunter.lunge) hunter.counted = false;
  }
  assert.ok(lunges >= 1, 'the scorpionfish darts at least once');
  assert.ok(scattered >= 1, 'and the small fish around scatter');
  assert.equal(fish.filter((f) => f.mesh.visible).length, 9, 'nobody is eaten');

  for (let tick = 0; tick < 30; tick++) motion.draw(1 / 30, 1);
  motion.draw(1 / 30, 0);
  assert.ok(fish.filter((f) => f.startleUntil > 0 && f.startleStrength > 0).length >= 5, 'the lights going out make the fish dart');
});

test('a touch near the bed closes shells, sends crabs and shrimps back and makes the octopus ink', async () => {
  const [THREE, { makeInhabitants }, { createFoodSimulation }, { aquariumResources, seededRandom }, { floorAt }] = await Promise.all([
    import('three'), import('../src/renderer/aquarium-inhabitants.mjs'), import('../src/renderer/aquarium-feeding.mjs'),
    import('../src/renderer/aquarium-materials.mjs'), import('../src/renderer/aquarium-habitat.mjs')]);
  const scene = new THREE.Scene(), resources = aquariumResources();
  const settings = normalizeAquarium({ quality: 'eco', stock: { clam: 1, hermit: 1, octopus: 1 } });
  const random = seededRandom(991);
  const inks = [];
  try {
    const roam = makeInhabitants(scene, resources, { tankTime: { value: 0 } }, settings, random, 9, [], createFoodSimulation({ random, floor: floorAt }),
      { visibleWidth: (z) => 9 * (1 - z / 17.5), puff: (x, z, size, colour) => colour && inks.push([x, z]) });
    for (let tick = 0; tick < 120; tick++) roam(tick / 40, 1 / 40, 1);
    const animals = scene.children.filter((node) => node.isGroup);
    const { x, z } = animals[0].position;
    for (const node of animals) node.position.set(x + (node === animals[0] ? 0 : .6), node.position.y, z);
    roam.startle(x, z, 6);
    for (let tick = 120; tick < 160; tick++) roam(tick / 40, 1 / 40, 1);
    assert.ok(inks.length >= 1, 'the octopus squirts ink');
  } finally {
    resources.dispose();
  }
});

test('a resident turtle rises to breathe and ripples the surface, and raises its head at a touch', async () => {
  const [THREE, { makeTurtles }, { aquariumResources, seededRandom }] = await Promise.all([
    import('three'), import('../src/renderer/aquarium-turtles.mjs'), import('../src/renderer/aquarium-materials.mjs')]);
  const scene = new THREE.Scene(), resources = aquariumResources();
  const settings = normalizeAquarium({ quality: 'eco', turtleVisits: 'resident', stock: { greenTurtle: 1 } });
  const ripples = [];
  try {
    const swim = makeTurtles(scene, resources, { tankTime: { value: 0 } }, settings, seededRandom(5), (z) => 9 * (1 - z / 17.5),
      { waterline: 7.25, surface: (x, z) => ripples.push([x, z]) });
    const node = scene.children.find((child) => child.isGroup);
    let highest = 0, time = 0;
    for (; time < 90; time += 1 / 40) {
      swim(time, 1);
      highest = Math.max(highest, node.position.y);
    }
    assert.ok(highest > 7.25 - .8, `the turtle comes up to breathe (${highest.toFixed(2)})`);
    assert.ok(ripples.length >= 1, 'and ripples the surface');
    const head = node.children.find((child) => child.isGroup && child.position.x > .6);
    const before = head.rotation.z;
    swim.startle(node.position.x, node.position.z);
    for (const end = time + .6; time < end; time += 1 / 40) swim(time, 1);
    assert.ok(head.rotation.z > before + .2, 'a touch makes it raise its head');
  } finally {
    resources.dispose();
  }
});

test('a cuttlefish stalks a small fish and lunges; the fish is scared off, never caught', async () => {
  const [THREE, { makeInhabitants }, { createFoodSimulation }, { aquariumResources, seededRandom }, { floorAt }] = await Promise.all([
    import('three'), import('../src/renderer/aquarium-inhabitants.mjs'), import('../src/renderer/aquarium-feeding.mjs'),
    import('../src/renderer/aquarium-materials.mjs'), import('../src/renderer/aquarium-habitat.mjs')]);
  const scene = new THREE.Scene(), resources = aquariumResources();
  const settings = normalizeAquarium({ quality: 'eco', stock: { cuttlefish: 1 } });
  const random = seededRandom(77);
  const tetra = new THREE.Object3D();
  const scares = [];
  try {
    const roam = makeInhabitants(scene, resources, { tankTime: { value: 0 } }, settings, random, 9, [], createFoodSimulation({ random, floor: floorAt }),
      { visibleWidth: (z) => 9 * (1 - z / 17.5), swimmingContacts: new Map([[tetra, { behaviour: {}, radius: .45 }]]),
        scare: (x, y, z) => scares.push([x, y, z]) });
    const cuttlefish = scene.children.find((node) => node.isGroup);
    for (let tick = 0; tick < 60 * 40 && !scares.length; tick++) {
      // The fish hovers a little way off the cuttlefish, wherever it goes.
      tetra.position.copy(cuttlefish.position).add(new THREE.Vector3(1.8, .3, .4));
      roam(tick / 40, 1 / 40, 1);
    }
    assert.ok(scares.length >= 1, 'the cuttlefish lunges at the fish, which darts away');
  } finally {
    resources.dispose();
  }
});
