'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

async function stubModel() {
  const THREE = await import('../node_modules/three/build/three.module.js');
  const group = (parent, x = 0, y = 0, z = 0) => {
    const child = new THREE.Group();
    child.position.set(x, y, z);
    parent.add(child);
    return child;
  };
  const sphere = new THREE.SphereGeometry(1, 8, 6);
  const finishes = [];
  const model = {
    finishes,
    track: (resource) => resource,
    radial: () => new THREE.MeshBasicMaterial({ transparent: true }),
    custom: (_key, build) => build(),
    geometry: (_key, build) => (build ? build() : sphere),
    group,
    creature(finish, build) {
      finishes.push(finish);
      return build();
    },
    mesh(parent, shape, material, position, scale) {
      // Every part gets a colour or a material: a missing colour once broke a whole habitat.
      assert.ok(material !== undefined && material !== null, 'a critter part has no colour');
      const child = new THREE.Mesh(typeof shape === 'string' ? sphere : shape,
        typeof material === 'string' ? new THREE.MeshStandardMaterial({ color: material }) : material);
      child.position.set(...position);
      child.scale.set(...scale);
      parent.add(child);
      return child;
    },
    link(parent, _shape, color, from) {
      return model.mesh(parent, 'column', color, from, [.05, .05, .05]);
    },
  };
  return { THREE, model };
}

const HABITATS = ['grove', 'moon', 'tide', 'aurora', 'oasis', 'orbit', 'neon', 'cyber', 'workshop', 'canopy', 'archive'];

async function habitatScene(habitat, seed = 7) {
  const { THREE, model } = await stubModel();
  const { makeWildlife } = await import('../src/renderer/deck-pet-wildlife.mjs');
  const { makeWorldInteraction } = await import('../src/renderer/deck-pet-interaction.mjs');
  const { WORLDS } = await import('../src/renderer/deck-pet-worlds.mjs');
  const layout = { rx: 4.22, rz: 2.05, scenery: 1.30 };
  const scene = new THREE.Scene();
  let state = seed;
  const random = () => ((state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 2 ** 32);
  const world = makeWorldInteraction(model, scene, habitat, WORLDS[habitat], layout, random);
  const obstacles = [{ minX: -2.2, maxX: -1.85, minZ: -.6, maxZ: -.2, maxY: .9 }, { minX: 1.3, maxX: 1.6, minZ: -1.1, maxZ: -.8, maxY: 1.1 }];
  const wildlife = makeWildlife(model, scene, habitat, WORLDS[habitat], layout, world.features, random, { obstacles });
  return { THREE, model, wildlife, layout, world };
}

test('every habitat has its own species, built with a creature surface and named in Italian', async () => {
  const { WILDLIFE_SPECIES, WILDLIFE_POPULATIONS } = await import('../src/renderer/deck-pet-wildlife.mjs');
  const italian = require('../src/shared/i18n-it.js');
  const dictionary = JSON.stringify(italian);
  const seen = new Set();
  for (const habitat of HABITATS) {
    const population = WILDLIFE_POPULATIONS[habitat];
    assert.ok(population.length >= 3 && population.length <= 4, `${habitat} has three or four critters`);
    assert.equal(new Set(population).size, population.length, `${habitat} has no duplicate species`);
    for (const id of population) {
      assert.ok(!seen.has(id), `${id} lives in one habitat only`);
      seen.add(id);
      assert.ok(dictionary.includes(JSON.stringify(WILDLIFE_SPECIES[id].label)), `${id} has an Italian name`);
    }
    const { wildlife, model } = await habitatScene(habitat);
    assert.equal(wildlife.critters.length, population.length);
    assert.ok(model.finishes.every((finish) => ['feather', 'coat', 'skin', 'brushed'].includes(finish)), 'creature finishes only');
  }
  // Canopy now has an animal on the ground the pet can stalk.
  assert.ok(WILDLIFE_POPULATIONS.canopy.some((id) => !['bird', 'butterfly', 'moth', 'drone'].includes(WILDLIFE_SPECIES[id].rig)));
});

for (const rate of [30, 60]) {
  test(`critters steer smoothly at ${rate} Hz: no stalls outside declared rests, no jumps, no spins, always on the island`, async () => {
    for (const habitat of HABITATS) {
      const { wildlife, layout } = await habitatScene(habitat, 11 + rate);
      const pet = { x: .25, z: .57, walking: 0, turn: 0, sleeping: false };
      const landing = { x: .25, y: 1.85, z: .57, facing: .33 };
      const dt = 1 / rate;
      const previous = new Map();
      const stalled = new Map();
      let longestStall = 0, largestStep = 0, largestTurn = 0;
      for (let time = 0; time < 90; time += dt) {
        // The pet wanders in a slow loop across the island.
        pet.x = Math.sin(time * .21) * layout.rx * .45;
        pet.z = .6 + Math.cos(time * .17) * .45;
        pet.walking = .5;
        wildlife.paint(time, true, pet, landing, { night: false, wet: false, wind: .3 });
        for (const critter of wildlife.critters) {
          const position = critter.root.position;
          assert.ok([position.x, position.y, position.z, critter.root.rotation.y].every(Number.isFinite), `${critter.id} finite`);
          const before = previous.get(critter);
          if (before) {
            largestStep = Math.max(largestStep, position.distanceTo(before.position));
            const turn = Math.abs(((critter.root.rotation.y - before.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
            largestTurn = Math.max(largestTurn, turn);
            const moved = position.distanceTo(before.position) / dt;
            const declared = critter.rest > 0 || critter.perch > 0;
            const stall = !declared && moved < .02 ? (stalled.get(critter) ?? 0) + dt : 0;
            stalled.set(critter, stall);
            longestStall = Math.max(longestStall, stall);
          }
          previous.set(critter, { position: position.clone(), yaw: critter.root.rotation.y });
          if (!critter.airborne) {
            const reach = Math.hypot(position.x / (layout.rx - .2), position.z / (layout.rz + .05));
            assert.ok(reach < 1.02 && position.z > -.75, `${habitat} ${critter.id} stays on the island (${position.x.toFixed(2)}, ${position.z.toFixed(2)})`);
          }
        }
      }
      assert.ok(longestStall < .25, `${habitat}: no critter stalls outside a rest (longest ${longestStall.toFixed(2)} s)`);
      assert.ok(largestStep < .1, `${habitat}: no jumps (largest step ${largestStep.toFixed(3)})`);
      assert.ok(largestTurn < .35, `${habitat}: no spins (largest turn ${largestTurn.toFixed(3)} rad per frame)`);
    }
  });
}

test('a ground animal flees the pet with hysteresis instead of dithering at the edge of its comfort zone', async () => {
  const { wildlife } = await habitatScene('grove', 3);
  const mouse = wildlife.critters.find((critter) => critter.kind === 'rodent');
  const landing = { x: 0, y: 1.85, z: 0, facing: 0 };
  wildlife.paint(0, true, { x: 9, z: 9, walking: 0 }, landing, {});
  let toggles = 0, wasFleeing = false, closest = Infinity;
  for (let time = 1 / 30; time < 25; time += 1 / 30) {
    // The pet creeps towards the mouse and then sits right next to where it was.
    const target = mouse.position;
    const pet = { x: target.x + .7, z: target.z + .2, walking: .3, turn: 0 };
    wildlife.paint(time, true, pet, landing, {});
    if (mouse.fleeing !== wasFleeing) toggles++;
    wasFleeing = mouse.fleeing;
    closest = Math.min(closest, Math.hypot(mouse.position.x - pet.x, mouse.position.z - pet.z));
  }
  assert.ok(toggles >= 1, 'the mouse runs off');
  assert.ok(toggles < 20, `but does not flicker between fleeing and calm (${toggles} changes)`);
  assert.ok(mouse.retreat >= 0 && mouse.retreat <= 1);
});

test('day animals roost at night, moths seek the light and robots keep working; rain sends animals to shelter', async () => {
  const pet = { x: 3.5, z: 1.4, walking: 0, turn: 0 };
  const landing = { x: 3.5, y: 1.85, z: 1.4, facing: 0 };
  const restShare = async (habitat, env, pick) => {
    const { wildlife } = await habitatScene(habitat, 5);
    const critter = wildlife.critters.find(pick);
    let resting = 0, frames = 0;
    for (let time = 0; time < 80; time += 1 / 30) {
      wildlife.paint(time, true, pet, landing, env);
      if (time > 10) {
        frames++;
        if (critter.rest > 0) resting++;
      }
    }
    return { share: resting / frames, critter };
  };
  const robinDay = await restShare('grove', { night: false }, (critter) => critter.id === 'robin');
  const robinNight = await restShare('grove', { night: true }, (critter) => critter.id === 'robin');
  assert.ok(robinNight.share > robinDay.share + .2, `the robin rests far more at night (${robinDay.share.toFixed(2)} → ${robinNight.share.toFixed(2)})`);
  const rover = await restShare('orbit', { night: true }, (critter) => critter.kind === 'rover');
  assert.ok(rover.share < .8, 'robots keep moving at night');
  const wet = await restShare('grove', { night: false, wet: true }, (critter) => critter.id === 'woodMouse');
  assert.ok(wet.share > .5, `the mouse shelters in the rain (${wet.share.toFixed(2)})`);
});

test('a visitor on the head takes off as soon as the pet does something lively', async () => {
  const { wildlife } = await habitatScene('grove', 9);
  const pet = { x: .25, z: .57, walking: 0, turn: 0, sleeping: false };
  const landing = { x: .25, y: 1.85, z: .57, facing: .33 };
  let time = 0;
  for (; time < 40 && !wildlife.perched(); time += 1 / 30) wildlife.paint(time, true, pet, landing, {});
  const visitor = wildlife.perched();
  assert.ok(visitor, 'a flier lands on the head');
  pet.clip = 'roll';
  const start = time;
  for (; time < start + 1.5; time += 1 / 30) wildlife.paint(time, true, pet, landing, {});
  assert.equal(wildlife.perched(), undefined, 'and leaves when the pet rolls');
  assert.ok(visitor.perch < 1);
});

test('with motion off the critters hold their pose exactly', async () => {
  const { wildlife } = await habitatScene('tide', 4);
  const pet = { x: .25, z: .57, walking: 0, turn: 0 };
  const landing = { x: .25, y: 1.85, z: .57, facing: .33 };
  for (let time = 0; time < 6; time += 1 / 30) wildlife.paint(time, true, pet, landing, {});
  const snapshot = wildlife.critters.map((critter) => critter.root.matrix.clone().compose(critter.root.position, critter.root.quaternion, critter.root.scale).elements.join());
  for (let time = 6; time < 9; time += 1 / 30) wildlife.paint(time, false, pet, landing, {});
  const after = wildlife.critters.map((critter) => critter.root.matrix.clone().compose(critter.root.position, critter.root.quaternion, critter.root.scale).elements.join());
  assert.deepEqual(after, snapshot);
});

// The fauna moves the same at 30 and at 60 frames a second, visits and company included.
test('the fauna moves the same at 30 and at 60 frames a second', async () => {
  const run = async (fps) => {
    const { wildlife } = await habitatScene('grove', 11);
    const pet = { x: 0, z: .6, walking: 0, turn: 0, clip: null, sleeping: false };
    const landing = { x: 0, y: 1.85, z: .6, facing: .33 };
    const tracks = [];
    let time = 0;
    wildlife.paint(0, true, pet, landing, { night: false, wet: false, wind: .3 });
    for (let frame = 0; frame < 60 * fps; frame++) {
      time = (frame + 1) / fps;
      wildlife.paint(time, true, pet, landing, { night: false, wet: false, wind: .3 });
      if ((frame + 1) % (fps / 30) === 0) tracks.push(wildlife.critters.map(({ root }) => [root.position.x, root.position.y, root.position.z]));
    }
    return tracks;
  };
  const slow = await run(30), fast = await run(60);
  let worst = 0;
  for (let i = 0; i < slow.length; i++) {
    for (let c = 0; c < slow[i].length; c++) worst = Math.max(worst, Math.hypot(...slow[i][c].map((v, k) => v - fast[i][c][k])));
  }
  assert.ok(worst < 1e-6, `the paths part by ${worst.toFixed(5)}`);
});

// A change of wind eases in instead of jumping, and with it the pace of clouds, mist and rain.
test('a sudden gale eases in over a few seconds instead of jumping', async () => {
  const { THREE, model } = await stubModel();
  const { makePetWeather } = await import('../src/renderer/deck-pet-weather.mjs');
  const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-5, 5, 3, -3, .1, 40);
  let state = 5;
  const random = () => ((state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 2 ** 32);
  const weather = makePetWeather(model, scene, random, { rx: 4.22, rz: 2.05, scenery: 1.3 });
  let previous = weather({ kind: 'rain', wind: 0 }, 0, true, camera, 1).wind, largest = 0, last = previous;
  for (let frame = 1; frame <= 300; frame++) {
    const { wind } = weather({ kind: 'rain', wind: frame < 30 ? 0 : 65 }, frame / 30, true, camera, 1);
    largest = Math.max(largest, Math.abs(wind - previous));
    previous = last = wind;
  }
  assert.ok(largest < .03, `the wind changes by at most ${largest.toFixed(3)} a frame`);
  assert.ok(last > .9, 'and reaches the gale');
});
