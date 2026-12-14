'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { tempDir } = require('./helpers/temp-dir');
const { DeckPet } = require('../src/main/deck-pet');
const { readSettings } = require('../src/main/configuration-backup');
const { DEFAULTS, NAP_MS, petEmotion, petIsSleeping, petNeeds } = require('../src/shared/deck-pet');

test('pet care retains elapsed time when interactions are close together', (t) => {
  const file = path.join(tempDir(t), 'deck-pet.json');
  let now = 10_000;
  const pet = new DeckPet(file, undefined, () => now);
  const full = { fullness: 100, joy: 100, play: 100, energy: 100, hygiene: 100, health: 100 };
  assert.deepEqual(petNeeds(pet.current.care, now), full);
  assert.equal(pet.care('sleep').care.sleepUntil, 0);
  for (let index = 0; index < 12; index++) {
    now += 300_000;
    pet.care('pet');
  }
  const needs = petNeeds(pet.current.care, now);
  assert.equal(needs.fullness, 97);
  assert.equal(needs.joy, 100);
  assert.ok(needs.play < 100 && needs.energy < 100 && needs.hygiene < 100);
  assert.deepEqual(petNeeds(pet.current.care, now + 100 * 3_600_000),
    { fullness: 15, joy: 15, play: 15, energy: 15, hygiene: 15, health: 15 });
  assert.throws(() => pet.care('invalid'), /Invalid pet action/);
  pet.care('feed');
  assert.equal(pet.current.care.fullness, 100);
});

test('pet preferences and progress persist together and are exported with settings', (t) => {
  const directory = tempDir(t);
  const file = path.join(directory, 'deck-pet.json');
  const pet = new DeckPet(file);
  const care = pet.care('play').care;
  const settings = pet.configure({ species: 'rabbit', habitat: 'moon', name: '  Luna  ', motion: false }).settings;
  assert.deepEqual(settings, { species: 'rabbit', habitat: 'moon', name: 'Luna', motion: false, textures: false, glow: true,
    antialias: true, occlusion: true, shadows: true, reflections: true });
  assert.deepEqual(new DeckPet(file).current, { settings, care });
  assert.deepEqual(readSettings(directory).files['deck-pet.json'], { version: 3, settings, care });
  for (const [species, habitat] of [['panda', 'oasis'], ['axolotl', 'orbit'], ['penguin', 'aurora'], ['robodog', 'neon'], ['drone', 'cyber']]) {
    pet.configure({ species, habitat, motion: false, textures: true });
    assert.deepEqual(new DeckPet(file).current, { settings: { species, habitat, name: '', motion: false, textures: true, glow: true,
      antialias: true, occlusion: true, shadows: true, reflections: true }, care });
  }
  assert.deepEqual(pet.configure({ species: ['rabbit'], habitat: ['moon'] }).settings, DEFAULTS);
  fs.writeFileSync(file, '{"version":1,"care":{"fullness":999}}');
  assert.deepEqual(new DeckPet(file).current.settings, DEFAULTS);
});

test('a legacy pet keeps its preferences and decayed progress while new needs start fresh', (t) => {
  const file = path.join(tempDir(t), 'deck-pet.json');
  const settings = { ...DEFAULTS, name: 'Nebbia', species: 'cat' };
  fs.writeFileSync(file, JSON.stringify({ version: 1, settings, care: { fullness: 71, joy: 67, at: 10 } }));
  const pet = new DeckPet(file, undefined, () => 3_600_010);
  assert.deepEqual(pet.current, { settings, care: {
    fullness: 68, joy: 65, play: 100, energy: 100, hygiene: 100, health: 100, at: 3_600_010, sleepUntil: 0,
  } });
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).version, 3);
});

test('play, cleaning and naps update separate needs and a nap keeps progressing across restart', (t) => {
  const file = path.join(tempDir(t), 'deck-pet.json');
  let now = 50_000;
  let pet = new DeckPet(file, undefined, () => now);
  const active = pet.care('play').care;
  assert.deepEqual(active, { fullness: 95, joy: 100, play: 100, energy: 92, hygiene: 95, health: 100, at: now, sleepUntil: 0 });
  assert.equal(pet.care('wash').care.hygiene, 100);
  assert.equal(pet.care('sleep').care.sleepUntil, now + NAP_MS * .08);
  now += NAP_MS / 16;
  pet = new DeckPet(file, undefined, () => now);
  assert.equal(petIsSleeping(pet.current.care, now), true);
  assert.throws(() => pet.care('feed'), /sleeping/);
  assert.equal(petNeeds(pet.current.care, now).energy, 98.25);
  assert.equal(pet.care('pet').care.sleepUntil, 0);
  assert.equal(pet.current.care.energy, 98.25);
  const charging = pet.care('sleep').care;
  assert.equal(petIsSleeping(charging, charging.sleepUntil - 1), true);
  now = charging.sleepUntil;
  assert.equal(petIsSleeping(pet.current.care, now), false);
  assert.equal(petNeeds(pet.current.care, now).energy, 100);
  const legacyNap = { ...charging, sleepUntil: charging.at + NAP_MS };
  assert.equal(petIsSleeping(legacyNap, now), false);
  assert.equal(petNeeds(legacyNap, now).energy, 100);
  assert.ok(petNeeds(legacyNap, now + 60_000).energy < 100);
});

test('touch and care actions cycle through distinct clips without repetition at shuffle boundaries', async () => {
  const { clipLength, shuffleClips, sampleClip } = await import('../src/renderer/deck-pet-behavior.mjs');
  const choose = shuffleClips(() => .34);
  for (const [action, alternatives] of [['pet', 6], ['play', 10], ['feed', 3], ['wash', 4], ['medicine', 3], ['sky', 4]]) {
    const first = Array.from({ length: alternatives }, () => choose(action));
    assert.equal(new Set(first).size, alternatives);
    assert.notEqual(first.at(-1), choose(action));
    assert.ok(first.every((clip) => clipLength(clip) > 1));
  }
  assert.ok(sampleClip('twirl', .74).turn > Math.PI / 2);
  assert.ok(sampleClip('flop', .95).lean > .75);
  assert.ok(sampleClip('gaze', .43).pitch < 0);
  assert.deepEqual(sampleClip('gaze', clipLength('gaze')), {});
});

test('each ball trick has a separate continuous path and singing follows a distinct clip', async () => {
  const { clipEffect, clipLength, sampleClip } = await import('../src/renderer/deck-pet-behavior.mjs');
  const { playBallPosition } = await import('../src/renderer/deck-pet-reactions.mjs');
  const traces = [];
  for (const clip of ['fetch', 'dribble', 'volley', 'leapfrog']) {
    const duration = clipLength(clip);
    assert.equal(clipEffect(clip), 'ball');
    assert.equal(playBallPosition(clip, -.01), undefined);
    assert.equal(playBallPosition(clip, duration + .01), undefined);
    const positions = Array.from({ length: 151 }, (_, index) => playBallPosition(clip, duration * (index / 150)));
    assert.ok(positions.every(([x, y, z]) => [x, y, z].every(Number.isFinite) && y >= .18));
    assert.ok(positions.slice(1).every((point, index) => Math.hypot(...point.map((value, axis) => value - positions[index][axis])) < .15));
    traces.push(JSON.stringify(positions));
  }
  assert.equal(new Set(traces).size, 4);
  assert.ok(playBallPosition('volley', .98)[1] > 1.7);
  assert.ok(sampleClip('leapfrog', .60).lift > .6);
  assert.equal(clipEffect('sing'), 'music');
  assert.ok(sampleClip('sing', 1.3).open > .7);
});

test('the most urgent need guides idle activity and consecutive choices vary', async () => {
  const { chooseActivity } = await import('../src/renderer/deck-pet-behavior.mjs');
  for (const [need, pair] of [['fullness', ['sniff', 'sip']], ['joy', ['wave', 'nuzzle']], ['play', ['pounce', 'dance']],
    ['energy', ['yawn', 'rest']], ['hygiene', ['scrub', 'shake']]]) {
    const needs = { fullness: 80, joy: 80, play: 80, energy: 80, hygiene: 80, [need]: 28 };
    const first = chooseActivity(needs, null, () => 0);
    assert.equal(first, pair[0]);
    assert.equal(chooseActivity(needs, first, () => 0), pair[1]);
  }
});

test('habitat actions apply the corresponding benefits and costs, with smaller gains from self-care', (t) => {
  const file = path.join(tempDir(t), 'deck-pet.json');
  const pet = new DeckPet(file, undefined, () => 100);
  const settings = pet.current.settings;
  pet.save({ settings, care: { fullness: 84, joy: 88, play: 75, energy: 80, hygiene: 90, health: 100, at: 100, sleepUntil: 0 } });
  const pond = pet.care('splash').care;
  assert.deepEqual(pond, { fullness: 84, joy: 93, play: 83, energy: 77, hygiene: 100, health: 100, at: 100, sleepUntil: 0 });
  assert.equal(pet.care('drink').care.fullness, 94);
  assert.equal(pet.care('rest').care.energy, 95);
  assert.equal(pet.care('observe').care.play, 88);
  assert.throws(() => pet.care('feed', true), /Invalid pet action/);

  pet.save({ settings, care: { fullness: 31, joy: 55, play: 75, energy: 60, hygiene: 70, health: 100, at: 100, sleepUntil: 0 } });
  assert.ok(pet.care('forage', true).care.fullness > 31);
  for (let count = 0; count < 10; count++) pet.care('groom', true);
  assert.equal(pet.current.care.hygiene, 72);
  assert.equal(pet.care('groom').care.hygiene, 92);
  const asleep = pet.care('sleep');
  assert.equal(pet.care('observe', true), asleep);
  assert.deepEqual(new DeckPet(file, undefined, () => 100).current, asleep);
});

test('care stations are selectable in every habitat and apply their action once on arrival', async () => {
  const { HABITATS, SPECIES } = require('../src/shared/deck-pet');
  assert.equal(SPECIES.rover.name, 'Rivet');
  const THREE = await import('../node_modules/three/build/three.module.js');
  const { makeWorldInteraction } = await import('../src/renderer/deck-pet-interaction.mjs');
  const { WORLDS } = await import('../src/renderer/deck-pet-worlds.mjs');
  function group(parent, x = 0, y = 0, z = 0) {
    const child = new THREE.Object3D();
    child.position.set(x, y, z);
    parent.add(child);
    return child;
  }
  const model = {
    track: (material) => material,
    radial: () => ({ opacity: 0 }),
    group,
    mesh(parent, shape, material, position, scale) {
      const child = group(parent, ...position);
      child.material = material;
      child.scale.set(...scale);
      return child;
    },
  };
  const camera = new THREE.OrthographicCamera(-5, 5, 3, -3, .1, 40);
  camera.position.set(0, 9, 0);
  camera.up.set(0, 0, -1);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const sky = { bounds: new THREE.Sphere(new THREE.Vector3(0, 12, 0), .25) };
  const wildlife = { pick: () => null, contact: () => -1 };
  const companion = { root: new THREE.Object3D() };
  const needs = { energy: 71 };
  for (const habitat of Object.keys(HABITATS)) {
    for (const layout of [{ rx: 4.22, rz: 2.05, scenery: 1.30 }, { rx: 2.81, rz: 1.98, scenery: 1.03 }]) {
      for (const [id, action, motion] of [['bed', 'sleep', true], ['food', 'feed', true], ['bath', 'wash', false]]) {
        const world = makeWorldInteraction(model, new THREE.Scene(), habitat, WORLDS[habitat], layout, () => .33);
        const feature = world.features.find((entry) => entry.id === id);
        const point = new THREE.Vector3(feature.x, .15, feature.z).project(camera);
        const hit = world.pick((point.x + 1) * .5, (1 - point.y) * .5, camera, companion, sky, wildlife);
        assert.equal(hit?.action, action, `${habitat} ${id}`);
        const draw = (time, sleeping = false) => world.update(time, motion, sleeping, needs, camera, sky, wildlife);
        world.react(hit, 0, motion, needs);
        let movement = draw(.06);
        assert.equal(movement.activeStation, id);
        if (motion) {
          assert.equal(movement.effect, undefined);
          // The walk is simulated in small steps, so a long gap can already include the arrival and its effect.
          movement = draw(4);
          const later = draw(4.9);
          if (!movement.effect) movement = later;
          else assert.equal(later.effect, undefined, 'the effect fires once');
        }
        assert.deepEqual(movement.effect, { action, automatic: false });
        assert.equal(draw(5.1).effect, undefined);
        if (action === 'sleep') {
          // Falling asleep away from the bed, the pet walks there first and then settles exactly on it.
          draw(5.2, true);
          const asleep = draw(12, true);
          assert.deepEqual([asleep.x, asleep.z, asleep.elevation], [feature.x, feature.z, feature.elevation]);
        }
      }
    }
  }
});

test('needs and sleep determine the resting expression, and startled and affectionate poses differ', async () => {
  const { emotionPose, clipLength } = await import('../src/renderer/deck-pet-behavior.mjs');
  const needs = { fullness: 84, joy: 88, play: 75, energy: 80, hygiene: 90 };
  assert.equal(petEmotion(needs, false), 'joyful');
  assert.equal(petEmotion({ ...needs, energy: 32 }, false), 'sleepy');
  assert.equal(petEmotion({ ...needs, joy: 29, fullness: 30 }, false), 'lonely');
  assert.equal(petEmotion({ ...needs, joy: 29 }, true), 'sleeping');
  const startled = emotionPose('calm', 'startled', clipLength('startled') / 2, 0);
  const affectionate = emotionPose('calm', 'nuzzle', clipLength('nuzzle') / 2, 0);
  assert.ok(startled.lid < 0 && startled.open > .3);
  assert.ok(affectionate.lid > 0 && affectionate.cheeks > .6);
});

test('older pets keep their needs and active naps, and prolonged neglect can be treated with medicine', (t) => {
  const file = path.join(tempDir(t), 'deck-pet.json');
  let now = 12_000;
  const napEnd = now + NAP_MS * .5;
  const care = { fullness: 28, joy: 64, play: 58, energy: 50, hygiene: 29, at: now, sleepUntil: napEnd };
  fs.writeFileSync(file, JSON.stringify({ version: 2, settings: DEFAULTS, care }));
  now += NAP_MS * .25;
  let pet = new DeckPet(file, undefined, () => now);
  assert.equal(pet.current.care.health, 100);
  assert.equal(pet.current.care.energy, 75);
  assert.equal(pet.current.care.sleepUntil, napEnd);
  now = napEnd + 17 * 3_600_000;
  assert.ok(petNeeds(pet.current.care, now).health < 40);
  assert.equal(petEmotion(petNeeds(pet.current.care, now), false), 'unwell');
  const before = petNeeds(pet.current.care, now).health;
  assert.equal(pet.care('medicine').care.health, before + 36);
  assert.equal(pet.care('medicine').care.health, 100);
  assert.throws(() => pet.care('medicine', true), /Invalid pet action/);
  pet = new DeckPet(file, undefined, () => now);
  assert.equal(pet.current.care.health, 100);
});

test('the pet turns at a limited rate, walks around stations on its way and steps with the distance covered', async () => {
  const THREE = await import('../node_modules/three/build/three.module.js');
  const { makeWorldInteraction } = await import('../src/renderer/deck-pet-interaction.mjs');
  const { WORLDS } = await import('../src/renderer/deck-pet-worlds.mjs');
  const group = (parent, x = 0, y = 0, z = 0) => { const child = new THREE.Object3D(); child.position.set(x, y, z); parent.add(child); return child; };
  const model = { track: (m) => m, radial: () => ({ opacity: 0 }), group,
    mesh(parent, shape, material, position, scale) { const child = group(parent, ...position); child.material = material; child.scale.set(...scale); return child; } };
  const camera = new THREE.OrthographicCamera(-5, 5, 3, -3, .1, 40);
  const sky = { bounds: new THREE.Sphere(new THREE.Vector3(0, 12, 0), .25) };
  const wildlife = { pick: () => null, contact: () => -1 };
  const needs = { energy: 90 };
  const layout = { rx: 4.22, rz: 2.05, scenery: 1.30 };
  const world = makeWorldInteraction(model, new THREE.Scene(), 'grove', WORLDS.grove, layout, () => .5);
  const bowl = world.features.find((entry) => entry.id === 'food');
  // Start on one side of the bowl and walk straight across it.
  const start = { x: bowl.x - 1.3, z: bowl.z }, goal = { x: bowl.x + 1.3, z: bowl.z };
  world.walk(start, 0, false, { needs });
  let time = 1;
  world.update(time, true, false, needs, camera, sky, wildlife);
  world.walk(goal, time, true, { needs });
  let previous = world.update(time, true, false, needs, camera, sky, wildlife);
  let closest = Infinity, largestTurnStep = 0, last = previous;
  // Stop before the pet's next idea of its own (at least 2.2 s after arriving).
  while (time < 4.4) {
    time += 1 / 30;
    const movement = world.update(time, true, false, needs, camera, sky, wildlife);
    closest = Math.min(closest, Math.hypot(movement.x - bowl.x, movement.z - bowl.z));
    const delta = Math.abs(Math.atan2(Math.sin(movement.turn - previous.turn), Math.cos(movement.turn - previous.turn)));
    largestTurnStep = Math.max(largestTurnStep, delta);
    assert.ok(movement.stride >= previous.stride, 'the stride never runs backwards');
    previous = last = movement;
  }
  assert.ok(Math.hypot(last.x - goal.x, last.z - goal.z) < .02, 'the pet reaches its destination');
  assert.ok(closest > .3, `the path bends around the bowl (closest ${closest.toFixed(2)})`);
  assert.ok(largestTurnStep < .2, 'the body never snaps to a new heading');
  assert.ok(last.stride > 2.6, 'the gait advances with the distance walked');
  assert.ok(Math.abs(last.turn) < .05, 'the pet settles back to its resting angle');
});

test('the pet walks around solid scenery and stops beside an object it is sent into', async () => {
  const THREE = await import('../node_modules/three/build/three.module.js');
  const { makeWorldInteraction } = await import('../src/renderer/deck-pet-interaction.mjs');
  const { WORLDS } = await import('../src/renderer/deck-pet-worlds.mjs');
  const group = (parent, x = 0, y = 0, z = 0) => { const child = new THREE.Object3D(); child.position.set(x, y, z); parent.add(child); return child; };
  const model = { track: (m) => m, radial: () => ({ opacity: 0 }), group,
    mesh(parent, shape, material, position, scale) { const child = group(parent, ...position); child.material = material; child.scale.set(...scale); return child; } };
  const camera = new THREE.OrthographicCamera(-5, 5, 3, -3, .1, 40);
  const sky = { bounds: new THREE.Sphere(new THREE.Vector3(0, 12, 0), .25) };
  const wildlife = { pick: () => null, contact: () => -1 };
  const needs = { energy: 90 };
  const world = makeWorldInteraction(model, new THREE.Scene(), 'grove', WORLDS.grove, { rx: 4.22, rz: 2.05, scenery: 1.30 }, () => .5);
  // A tree trunk and a rock right across the pet's way.
  const tree = { minX: -1.05, maxX: -.55, minZ: .1, maxZ: .7 };
  const rock = { minX: 1.4, maxX: 1.9, minZ: .3, maxZ: .8 };
  world.setObstacles([tree, rock]);
  const clearance = ({ x, z }, box) => Math.hypot(Math.max(box.minX - x, 0, x - box.maxX), Math.max(box.minZ - z, 0, z - box.maxZ));
  world.walk({ x: -2.3, z: .4 }, 0, false, { needs });
  let time = 1;
  world.update(time, true, false, needs, camera, sky, wildlife);
  world.walk({ x: .9, z: .4 }, time, true, { needs });
  let closest = Infinity, last;
  while (time < 4.4) {
    time += 1 / 30;
    last = world.update(time, true, false, needs, camera, sky, wildlife);
    closest = Math.min(closest, clearance(last, tree));
  }
  assert.ok(closest > .25, `the pet keeps clear of the trunk (closest ${closest.toFixed(2)})`);
  assert.ok(Math.hypot(last.x - .9, last.z - .4) < .05, 'the pet arrives where it was sent');
  // Sent into the middle of the rock, it stops at the nearest free spot instead.
  world.walk({ x: 1.65, z: .55 }, time, false, { needs });
  const stopped = world.update(time + .05, true, false, needs, camera, sky, wildlife);
  assert.ok(clearance(stopped, rock) > .36, 'the destination moves out of the rock');
  assert.ok(Math.hypot(stopped.x - 1.65, stopped.z - .55) < 1.1, 'and stays close to where it was sent');
});

test('the pet reaches the back of the island, passes under an arch and never walks through a closed ring', async () => {
  const THREE = await import('../node_modules/three/build/three.module.js');
  const { makeWorldInteraction } = await import('../src/renderer/deck-pet-interaction.mjs');
  const { WORLDS } = await import('../src/renderer/deck-pet-worlds.mjs');
  const group = (parent, x = 0, y = 0, z = 0) => { const child = new THREE.Object3D(); child.position.set(x, y, z); parent.add(child); return child; };
  const model = { track: (m) => m, radial: () => ({ opacity: 0 }), group,
    mesh(parent, shape, material, position, scale) { const child = group(parent, ...position); child.material = material; child.scale.set(...scale); return child; } };
  const camera = new THREE.OrthographicCamera(-5, 5, 3, -3, .1, 40);
  const sky = { bounds: new THREE.Sphere(new THREE.Vector3(0, 12, 0), .25) };
  const wildlife = { pick: () => null, contact: () => -1 };
  const needs = { energy: 90 };
  const run = (world, from, to, seconds = 9) => {
    world.walk(from, 0, false, { needs });
    let time = 1, last = world.update(time, true, false, needs, camera, sky, wildlife), path = [last];
    world.walk(to, time, true, { needs });
    // Until it gets there: afterwards it goes about its own business.
    while (time < 1 + seconds && Math.hypot(last.x - to.x, last.z - to.z) > .08) {
      time += 1 / 30; last = world.update(time, true, false, needs, camera, sky, wildlife); path.push(last);
    }
    return path;
  };
  // The back of the island is within reach.
  const open = makeWorldInteraction(model, new THREE.Scene(), 'grove', WORLDS.grove, { rx: 4.22, rz: 2.05, scenery: 1.30 }, () => .5);
  open.setObstacles([]);
  let path = run(open, { x: 2.6, z: .6 }, { x: 2.6, z: -.95 });
  assert.ok(path.some((p) => Math.hypot(p.x - 2.6, p.z + .95) < .1), 'the pet reaches the back');
  // An arch: its bounding box spans the passage, its outline is only the two legs.
  const arch = makeWorldInteraction(model, new THREE.Scene(), 'grove', WORLDS.grove, { rx: 4.22, rz: 2.05, scenery: 1.30 }, () => .5);
  const legs = [];
  for (let z = -1; z <= 1.2; z += .05) for (const x of [-1.25, 1.25]) legs.push({ minX: x, maxX: x, minZ: z, maxZ: z, maxY: 1.2 });
  arch.setObstacles([{ minX: -1.25, maxX: 1.25, minZ: -1, maxZ: 1.2, maxY: 1.6 }], legs);
  path = run(arch, { x: 0, z: 1.55 }, { x: 0, z: -.95 });
  assert.ok(path.every((p) => Math.abs(Math.abs(p.x) - 1.25) > .3), 'it keeps clear of the legs');
  assert.ok(path.some((p) => Math.hypot(p.x, p.z + .95) < .1), 'and walks under the arch to the back');
  // A ring of posts with no way in: it stops outside rather than passing between them.
  const ring = makeWorldInteraction(model, new THREE.Scene(), 'grove', WORLDS.grove, { rx: 4.22, rz: 2.05, scenery: 1.30 }, () => .5);
  const posts = [];
  for (let k = 0; k < 64; k++) { const a = k * Math.PI / 32; posts.push({ minX: -2 + Math.cos(a) * .9, maxX: -2 + Math.cos(a) * .9, minZ: .2 + Math.sin(a) * .9, maxZ: .2 + Math.sin(a) * .9, maxY: 1 }); }
  ring.setObstacles(posts, posts);
  path = run(ring, { x: 1.5, z: .4 }, { x: -2, z: .2 });
  assert.ok(path.every((p) => Math.hypot(p.x + 2, p.z - .2) > .9 + .15), 'it never crosses the ring');
  assert.ok(path.some((p) => Math.hypot(p.x + 2, p.z - .2) < 1.6), 'and stops close to it');
});

// The pet does the same at 30 and at 60 frames a second: the same walks, ideas and clips at the same
// moments, along the same path.
test('the pet moves the same at 30 and at 60 frames a second', async () => {
  const THREE = await import('../node_modules/three/build/three.module.js');
  const { makeWorldInteraction } = await import('../src/renderer/deck-pet-interaction.mjs');
  const { WORLDS } = await import('../src/renderer/deck-pet-worlds.mjs');
  const run = (fps) => {
    const group = (parent, x = 0, y = 0, z = 0) => { const child = new THREE.Object3D(); child.position.set(x, y, z); parent.add(child); return child; };
    const model = { track: (m) => m, radial: () => ({ opacity: 0 }), group,
      mesh(parent, shape, material, position, scale) { const child = group(parent, ...position); child.material = material; child.scale.set(...scale); return child; } };
    const camera = new THREE.OrthographicCamera(-5, 5, 3, -3, .1, 40);
    const sky = { bounds: new THREE.Sphere(new THREE.Vector3(0, 12, 0), .25) };
    const wildlife = { pick: () => null, contact: () => -1, nearby: () => undefined, perched: () => undefined };
    const needs = { energy: 90 };
    let seed = 7;
    const random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    const world = makeWorldInteraction(model, new THREE.Scene(), 'grove', WORLDS.grove, { rx: 4.22, rz: 2.05, scenery: 1.30 }, random);
    world.update(1, true, false, needs, camera, sky, wildlife);
    world.walk({ x: 2.5, z: .6 }, 1, true, { needs });
    const path = [];
    for (let frame = 1; frame <= 40 * fps; frame++) {
      const movement = world.update(1 + frame / fps, true, false, needs, camera, sky, wildlife);
      if (frame % (fps / 30) === 0) path.push([movement.x, movement.z, movement.turn]);
    }
    return path;
  };
  const slow = run(30), fast = run(60);
  let worst = 0;
  slow.forEach((point, index) => { worst = Math.max(worst, Math.hypot(point[0] - fast[index][0], point[1] - fast[index][1]), Math.abs(point[2] - fast[index][2])); });
  assert.ok(worst < 1e-6, `the paths part by ${worst.toFixed(5)}`);
});

// Over a long run full of interruptions (new destinations mid-walk, startles, its own ideas) the pet's
// position and heading change by a bounded amount from one frame to the next, at 30 and at 60 fps.
test('the pet never jumps or snaps round between frames, whatever interrupts it', async () => {
  const THREE = await import('../node_modules/three/build/three.module.js');
  const { makeWorldInteraction } = await import('../src/renderer/deck-pet-interaction.mjs');
  const { WORLDS } = await import('../src/renderer/deck-pet-worlds.mjs');
  for (const fps of [30, 60]) {
    const group = (parent, x = 0, y = 0, z = 0) => { const child = new THREE.Object3D(); child.position.set(x, y, z); parent.add(child); return child; };
    const model = { track: (m) => m, radial: () => ({ opacity: 0 }), group,
      mesh(parent, shape, material, position, scale) { const child = group(parent, ...position); child.material = material; child.scale.set(...scale); return child; } };
    const camera = new THREE.OrthographicCamera(-5, 5, 3, -3, .1, 40);
    const sky = { bounds: new THREE.Sphere(new THREE.Vector3(0, 12, 0), .25) };
    const wildlife = { pick: () => null, contact: () => -1, nearby: () => undefined, perched: () => undefined };
    const needs = { energy: 90 };
    let seed = 3;
    const random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    const world = makeWorldInteraction(model, new THREE.Scene(), 'grove', WORLDS.grove, { rx: 4.22, rz: 2.05, scenery: 1.30 }, random);
    let previous = world.update(1, true, false, needs, camera, sky, wildlife), step = 0, turn = 0;
    for (let frame = 1; frame <= 90 * fps; frame++) {
      const time = 1 + frame / fps;
      // Every 1.3 s something new: a destination somewhere on the island, or a startle.
      if (frame % Math.round(1.3 * fps) === 0) {
        if (frame % (4 * Math.round(1.3 * fps)) === 0) world.startle(time);
        else world.walk({ x: (random() * 2 - 1) * 3.2, z: .2 + random() * 1.4 }, time, true, { needs });
      }
      const movement = world.update(time, true, false, needs, camera, sky, wildlife);
      step = Math.max(step, Math.hypot(movement.x - previous.x, movement.z - previous.z) * fps);
      turn = Math.max(turn, Math.abs(Math.atan2(Math.sin(movement.turn - previous.turn), Math.cos(movement.turn - previous.turn))) * fps);
      previous = movement;
    }
    assert.ok(step < 3.2, `at ${fps} fps the pet never moves faster than it runs (${step.toFixed(2)} m/s)`);
    assert.ok(turn < 6, `at ${fps} fps the pet never turns faster than its limit (${turn.toFixed(2)} rad/s)`);
  }
});

// At a flower the rabbit nibbles; the fox does not.
test('a rabbit nibbles at the flowers where other pets only sniff', async () => {
  const THREE = await import('../node_modules/three/build/three.module.js');
  const { makeWorldInteraction } = await import('../src/renderer/deck-pet-interaction.mjs');
  const { WORLDS } = await import('../src/renderer/deck-pet-worlds.mjs');
  const clipsAt = (species) => {
    const group = (parent, x = 0, y = 0, z = 0) => { const child = new THREE.Object3D(); child.position.set(x, y, z); parent.add(child); return child; };
    const model = { track: (m) => m, radial: () => ({ opacity: 0 }), group,
      mesh(parent, shape, material, position, scale) { const child = group(parent, ...position); child.material = material; child.scale.set(...scale); return child; } };
    const camera = new THREE.OrthographicCamera(-5, 5, 3, -3, .1, 40);
    const sky = { bounds: new THREE.Sphere(new THREE.Vector3(0, 12, 0), .25) };
    const wildlife = { pick: () => null, contact: () => -1, nearby: () => undefined, perched: () => undefined };
    const world = makeWorldInteraction(model, new THREE.Scene(), 'grove', WORLDS.grove, { rx: 4.22, rz: 2.05, scenery: 1.30 }, () => .5, undefined, { species });
    const flower = world.features.find((feature) => feature.form === 'flower');
    const clips = new Set();
    let time = 1;
    world.update(time, true, false, { energy: 90 }, camera, sky, wildlife);
    for (let visit = 0; visit < 4; visit++) {
      // A tap on the habitat's flower sends the pet to it.
      world.react({ action: 'explore', target: flower.id }, time, true, { energy: 90 });
      for (let i = 0; i < 8 * 30; i++) { time += 1 / 30; const m = world.update(time, true, false, { energy: 90 }, camera, sky, wildlife); if (m.clip) clips.add(m.clip); }
    }
    return clips;
  };
  assert.ok(clipsAt('rabbit').has('nibble'), 'the rabbit nibbles');
  assert.ok(!clipsAt('fox').has('nibble'), 'the fox does not');
});

// In the cold the penguin curls up where other pets shiver.
test('the penguin curls up in the cold where the fox shivers', async () => {
  const THREE = await import('../node_modules/three/build/three.module.js');
  const { makeWorldInteraction } = await import('../src/renderer/deck-pet-interaction.mjs');
  const { WORLDS } = await import('../src/renderer/deck-pet-worlds.mjs');
  const clipFor = (species) => {
    const group = (parent, x = 0, y = 0, z = 0) => { const child = new THREE.Object3D(); child.position.set(x, y, z); parent.add(child); return child; };
    const model = { track: (m) => m, radial: () => ({ opacity: 0 }), group,
      mesh(parent, shape, material, position, scale) { const child = group(parent, ...position); child.material = material; child.scale.set(...scale); return child; } };
    const camera = new THREE.OrthographicCamera(-5, 5, 3, -3, .1, 40);
    const sky = { bounds: new THREE.Sphere(new THREE.Vector3(0, 12, 0), .25) };
    const wildlife = { pick: () => null, contact: () => -1, nearby: () => undefined, perched: () => undefined };
    const world = makeWorldInteraction(model, new THREE.Scene(), 'aurora', WORLDS.aurora, { rx: 4.22, rz: 2.05, scenery: 1.30 }, () => .5, undefined, { species });
    world.update(1, true, false, { energy: 90 }, camera, sky, wildlife);
    world.perform('shiver', 1, { energy: 90 }, wildlife, { cold: true });
    return world.update(1 + 1 / 30, true, false, { energy: 90 }, camera, sky, wildlife).clip;
  };
  assert.equal(clipFor('penguin'), 'curl');
  assert.equal(clipFor('fox'), 'shiver');
});
