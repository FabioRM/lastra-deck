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
  const model = {
    track: (resource) => resource,
    radial: () => new THREE.MeshBasicMaterial({ transparent: true }),
    custom: (_key, build) => build(),
    geometry: (_key, build) => (build ? build() : sphere),
    group,
    mesh(parent, shape, material, position, scale) {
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

const still = { x: 0, z: 0, walking: 0, turn: 0, sleeping: false, stride: 0 };

// The pose of the main joints (body, head, tail, limbs, feet). Blinks and ear flicks are meant to be quick.
function snapshot(pet, { place = true } = {}) {
  const values = [];
  const joints = [pet.root, pet.body, pet.head, pet.tail, ...(pet.limbs ?? []).map(({ rig }) => rig),
    ...(pet.feet ?? []).map(({ rig }) => rig)];
  for (const node of joints) {
    if (!node) continue;
    if (node !== pet.root || place) values.push(node.position.x, node.position.z);
    values.push(node.position.y, node.rotation.x, node.rotation.y, node.rotation.z, node.scale.x, node.scale.y, node.scale.z);
  }
  return values;
}
const largestChange = (a, b) => a.reduce((largest, value, index) => Math.max(largest, Math.abs(value - b[index])), 0);

test('an interrupted roll, a new clip and the end of a clip all blend instead of snapping', async () => {
  const { THREE, model } = await stubModel();
  const { makeCompanion, poseCompanion } = await import('../src/renderer/deck-pet-animals.mjs');
  const fox = makeCompanion(model, new THREE.Scene(), 'fox');
  let time = 0, before, largest = 0;
  const frame = (clip, age) => {
    poseCompanion(fox, time, true, clip, age, still, undefined, 'calm');
    const now = snapshot(fox);
    if (before) largest = Math.max(largest, largestChange(before, now));
    before = now;
    time += 1 / 30;
  };
  for (let age = 0; age < .5; age += 1 / 30) frame('roll', age);
  // Cut off mid-roll by a stroke on the head.
  for (let age = 0; age < .6; age += 1 / 30) frame('nuzzle', age);
  // The nuzzle stops early; nothing follows.
  for (let index = 0; index < 20; index++) frame(undefined, 0);
  assert.ok(largest < .42, `no joint jumps between frames (largest ${largest.toFixed(3)})`);
  assert.ok(Math.abs(fox.body.rotation.z) < .02, 'and it ends upright');
});

test('a mood change, a nap and waking up ease the face and body instead of switching', async () => {
  const { THREE, model } = await stubModel();
  const { makeCompanion, poseCompanion } = await import('../src/renderer/deck-pet-animals.mjs');
  const cat = makeCompanion(model, new THREE.Scene(), 'cat');
  let time = 0, before, largest = 0;
  const frame = (emotion, sleeping, needs) => {
    poseCompanion(cat, time, true, undefined, 0, { ...still, sleeping }, needs, emotion);
    const now = snapshot(cat);
    if (before) largest = Math.max(largest, largestChange(before, now));
    before = now;
    time += 1 / 30;
  };
  for (let index = 0; index < 30; index++) frame('joyful', false, { energy: 90 });
  for (let index = 0; index < 30; index++) frame('lonely', false, { energy: 90, joy: 10 });
  for (let index = 0; index < 60; index++) frame('sleeping', true, { energy: 20 });
  for (let index = 0; index < 60; index++) frame('joyful', false, { energy: 80 });
  assert.ok(largest < .12, `largest change between frames ${largest.toFixed(3)}`);
});

test('the tail wag and breathing never jump, however long the scene has been running', async () => {
  const { THREE, model } = await stubModel();
  const { makeCompanion, poseCompanion } = await import('../src/renderer/deck-pet-animals.mjs');
  const dog = makeCompanion(model, new THREE.Scene(), 'fox');
  let before, largest = 0;
  for (let time = 600; time < 604; time += 1 / 30) {
    // Joy switches on and off: the wag speeds up and slows down.
    const emotion = Math.floor(time) % 2 ? 'joyful' : 'calm';
    poseCompanion(dog, time, true, undefined, 0, still, undefined, emotion);
    const tail = dog.tail.rotation.y;
    if (before !== undefined) largest = Math.max(largest, Math.abs(tail - before));
    before = tail;
  }
  assert.ok(largest < .2, `tail swing per frame ${largest.toFixed(3)}`);
});

test('with motion off the pet holds its pose', async () => {
  const { THREE, model } = await stubModel();
  const { makeCompanion, poseCompanion } = await import('../src/renderer/deck-pet-animals.mjs');
  const panda = makeCompanion(model, new THREE.Scene(), 'panda');
  for (let time = 0; time < 1; time += 1 / 30) poseCompanion(panda, time, true, 'dance', time, still, undefined, 'joyful');
  const held = snapshot(panda, { place: false });
  poseCompanion(panda, 1, false, undefined, 0, still, undefined, 'sleepy');
  assert.equal(largestChange(held, snapshot(panda, { place: false })), 0);
});

test('a new destination mid-walk keeps the pace, and an interrupted walk coasts to a stop', async () => {
  const { THREE, model } = await stubModel();
  const { makeWorldInteraction } = await import('../src/renderer/deck-pet-interaction.mjs');
  const { WORLDS } = await import('../src/renderer/deck-pet-worlds.mjs');
  const layout = { rx: 4.22, rz: 2.05, scenery: 1.30 };
  const world = makeWorldInteraction(model, new THREE.Scene(), 'grove', WORLDS.grove, layout, () => .5);
  const camera = new THREE.OrthographicCamera(-5, 5, 3, -3, .1, 40);
  const sky = { bounds: new THREE.Sphere(new THREE.Vector3(0, 12, 0), .25) };
  const wildlife = { pick: () => null, contact: () => -1, nearby: () => undefined, critters: [] };
  const needs = { fullness: 90, joy: 90, play: 90, energy: 90, hygiene: 90, health: 100 };
  let time = 0;
  const draw = () => world.update(time, true, false, needs, camera, sky, wildlife);
  world.walk({ x: -3, z: .9 }, time, true);
  let previous = draw();
  let slowest = Infinity, fastestStep = 0;
  for (; time < 1.2; time += 1 / 30) {
    const movement = draw();
    const moved = Math.hypot(movement.x - previous.x, movement.z - previous.z);
    fastestStep = Math.max(fastestStep, moved);
    if (time > .5) slowest = Math.min(slowest, movement.walking);
    if (Math.abs(time - .7) < 1 / 60) world.walk({ x: 2.6, z: 1.2 }, time, true);
    previous = movement;
  }
  assert.ok(slowest > .2, `the pet keeps walking when its destination changes (lowest ${slowest.toFixed(2)})`);
  assert.ok(fastestStep < .15, 'without jumping');
  // A tap on the pet stops the walk: a few short steps, not a dead stop.
  world.react({ action: 'pet', part: 'body' }, time, true, needs);
  const start = draw();
  time += 1 / 30;
  const next = draw();
  assert.ok(Math.hypot(next.x - start.x, next.z - start.z) > .005, 'it coasts');
  for (let index = 0; index < 30; index++) {
    time += 1 / 30;
    previous = draw();
  }
  assert.ok(previous.walking < .01, 'and comes to rest');
});
