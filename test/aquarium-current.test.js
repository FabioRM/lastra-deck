'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeAquarium } = require('../src/shared/aquarium');

// The strong current of the tank (CURRENTS.strong in the scene) flows towards +x.
const STRONG = 1.48;

// Two tanks alike in everything but the current, run side by side for a moment: the same dice make the
// same choices, so what the current adds shows as a shift downstream between the two.
async function fishShift(current) {
  const [THREE, { makeFishMotion }, { seededRandom }, { createFoodSimulation }] = await Promise.all([import('three'),
    import('../src/renderer/aquarium-fish-motion.mjs'), import('../src/renderer/aquarium-materials.mjs'),
    import('../src/renderer/aquarium-feeding.mjs')]);
  const swimmingContacts = new Map(), random = seededRandom(2207);
  const motion = makeFishMotion(10, [], createFoodSimulation({ random, floor: () => 0 }), { waterline: 7.25, swimmingContacts, current });
  for (const [pattern, id] of ['tetra', 'tang', 'koi', 'angel', 'discus', 'guppy'].entries()) {
    const meshes = Array.from({ length: 1 }, () => {
      const mesh = new THREE.Object3D();
      mesh.userData.swimStroke = new THREE.Vector4();
      return mesh;
    });
    motion.add(id, { speed: 1, pattern: pattern * 3 }, meshes, random, { contact: { center: 0, half: [.45, .2, .12] }, radius: .5, height: .25, nose: .4 });
  }
  const fish = [...swimmingContacts.values()];
  for (let frame = 0; frame < 15; frame++) motion.draw(1 / 30, 1);
  // Whether another fish was close enough for this one to hold its place against the current.
  const crowded = fish.map((f) => fish.some((other) => other !== f && f.mesh.position.distanceTo(other.mesh.position) < f.radius + other.radius + .6));
  return fish.map((f, i) => ({ x: f.mesh.position.x, crowded: crowded[i] }));
}

test('the current carries every fish a little downstream', async () => {
  const [still, carried] = [await fishShift(0), await fishShift(STRONG)];
  const shifts = carried.map(({ x }, i) => x - still[i].x);
  const alone = shifts.filter((_, i) => !carried[i].crowded);
  // Half a second of a strong current moves a fish on its own by about 0.01 (small fish more than large
  // ones); a fish close to another holds its place instead of being pushed into it.
  assert.ok(shifts.every((shift) => shift > -1e-6), `no fish is carried upstream (${shifts.map((s) => s.toFixed(4))})`);
  assert.ok(alone.length >= 3, `most fish swim on their own (${alone.length})`);
  for (const shift of alone) assert.ok(shift > .005 && shift < .02, `a fish on its own drifted ${shift.toFixed(4)}`);
});

async function restingShrimps(current) {
  const [THREE, { makeInhabitants }, { aquariumResources, seededRandom }, { createFoodSimulation }] = await Promise.all([import('three'),
    import('../src/renderer/aquarium-inhabitants.mjs'), import('../src/renderer/aquarium-materials.mjs'),
    import('../src/renderer/aquarium-feeding.mjs')]);
  const scene = new THREE.Scene(), resources = aquariumResources(), random = seededRandom(61), visitors = [];
  try {
    const animate = makeInhabitants(scene, resources, { tankTime: { value: 0 } }, normalizeAquarium({ quality: 'eco',
      stock: { cherry: 3, blueShrimp: 3, hermit: 2 } }), random, 9, [], createFoodSimulation({ random, floor: () => 0 }),
    { visibleWidth: (z) => 9 * (1 - z / 17.5), current, visitors });
    const shrimps = visitors.filter((animal) => animal.profile.swim);
    const start = shrimps.map((animal) => ({ x: animal.node.position.x, resting: animal.mode === 'rest' && animal.rest > .4 }));
    for (let frame = 1; frame <= 9; frame++) animate(frame / 30, 1 / 30, 1);
    return shrimps.map((animal, i) => ({ ...start[i], moved: animal.node.position.x - start[i].x }));
  } finally {
    resources.dispose();
  }
}

test('swimming shrimps treading water drift with the current', async () => {
  const [still, carried] = [await restingShrimps(0), await restingShrimps(STRONG)];
  const resting = carried.map((shrimp, i) => shrimp.resting && still[i].resting ? shrimp.moved - still[i].moved : null)
    .filter((shift) => shift !== null);
  assert.ok(resting.length >= 2, 'some shrimps are resting at the start');
  // 0.03 of the current a second: 0.013 in the 0.3 s measured.
  for (const shift of resting) assert.ok(shift > .008 && shift < .02, `a resting shrimp drifted ${shift.toFixed(4)}`);
});

test('the current carries a resident turtle a little downstream too', async () => {
  const [THREE, { makeTurtles }, { aquariumResources, seededRandom }] = await Promise.all([
    import('three'), import('../src/renderer/aquarium-turtles.mjs'), import('../src/renderer/aquarium-materials.mjs')]);
  const shift = async (current) => {
    const scene = new THREE.Scene(), resources = aquariumResources();
    try {
      const swim = makeTurtles(scene, resources, { tankTime: { value: 0 } }, normalizeAquarium({ quality: 'eco', turtleVisits: 'resident',
        stock: { greenTurtle: 1 } }), seededRandom(5), (z) => 9 * (1 - z / 17.5), { waterline: 7.25, current });
      const node = scene.children.find((child) => child.isGroup);
      for (let time = 0; time < 2; time += 1 / 30) swim(time, 1);
      return node.position.x;
    } finally {
      resources.dispose();
    }
  };
  assert.ok(await shift(STRONG) - await shift(0) > .01, 'the turtle drifts downstream');
});
