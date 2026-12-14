'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { tempDir } = require('./helpers/temp-dir');
const { DeckPet } = require('../src/main/deck-pet');
const { DEFAULTS, normalizePetSettings } = require('../src/shared/deck-pet');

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

test('ambient occlusion, cast shadows and reflections are on by default, can be turned off and survive a restart', (t) => {
  assert.equal(DEFAULTS.occlusion, true);
  assert.equal(DEFAULTS.shadows, true);
  assert.equal(DEFAULTS.reflections, true);
  assert.deepEqual(normalizePetSettings({ occlusion: 'no', shadows: 0, reflections: null }),
    { ...DEFAULTS, occlusion: true, shadows: true, reflections: true });
  const file = path.join(tempDir(t), 'deck-pet.json');
  const pet = new DeckPet(file);
  const settings = pet.configure({ species: 'cat', habitat: 'tide', occlusion: false, shadows: false, reflections: false, textures: true }).settings;
  assert.deepEqual([settings.occlusion, settings.shadows, settings.reflections, settings.textures], [false, false, false, true]);
  assert.deepEqual(new DeckPet(file).current.settings, settings);
  // A file saved before these options existed opens with all three on.
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const key of ['occlusion', 'shadows', 'reflections']) delete saved.settings[key];
  fs.writeFileSync(file, JSON.stringify(saved));
  const reopened = new DeckPet(file).current.settings;
  assert.deepEqual([reopened.occlusion, reopened.shadows, reopened.reflections], [true, true, true]);
});

test('every new gesture is a finite clip that returns to rest and shows its own effect', async () => {
  const { CLIPS, clipEffect, clipLength, sampleClip, shuffleClips } = await import('../src/renderer/deck-pet-behavior.mjs');
  const effects = { scratch: 'fluff', roll: 'debris', chase: 'dizzy', sneeze: 'puff', lookout: 'none', sunbathe: 'none',
    shiver: 'breath', catch: 'catch', howl: 'howl', pant: 'none' };
  for (const [clip, effect] of Object.entries(effects)) {
    assert.ok(CLIPS[clip], clip);
    assert.equal(clipEffect(clip), effect, clip);
    const length = clipLength(clip);
    assert.ok(length > 1.5, `${clip} lasts long enough to read`);
    for (let index = 0; index <= 60; index++) {
      const pose = sampleClip(clip, length * index / 60);
      assert.ok(Object.values(pose).every(Number.isFinite), clip);
    }
    assert.deepEqual(sampleClip(clip, length), {});
  }
  // A roll and a tail chase end on whole turns, so the last pose matches the resting one.
  assert.ok(Math.abs(sampleClip('roll', 2.3).roll - Math.PI * 2) < 1e-9);
  assert.ok(Math.abs(sampleClip('chase', 2.8).turn - Math.PI * 4) < 1e-9);
  assert.ok(sampleClip('roll', .96).roll > 3);
  assert.ok(sampleClip('howl', 1.5).pitch < -.6 && sampleClip('howl', 1.5).open > .7);
  // Cuddles and play now include the new gestures.
  const choose = shuffleClips(() => .21);
  assert.ok(Array.from({ length: 6 }, () => choose('pet')).includes('roll'));
  const play = Array.from({ length: 10 }, () => choose('play'));
  assert.ok(play.includes('chase') && play.includes('catch'));
});

test('weather, daylight and nearby animals shape what a contented pet chooses to do', async () => {
  const { chooseActivity } = await import('../src/renderer/deck-pet-behavior.mjs');
  const content = { fullness: 90, joy: 90, play: 90, energy: 90, hygiene: 90, health: 100 };
  const outcomes = (context, needs = content) => new Set(Array.from({ length: 200 }, (_, index) =>
    chooseActivity(needs, null, () => index / 200, context)));
  const wet = outcomes({ wet: true });
  assert.ok(wet.has('shelter') && !wet.has('sunbathe') && !wet.has('zoomies'));
  assert.ok(outcomes({ sunny: true }).has('sunbathe'));
  assert.ok(!outcomes({}).has('sunbathe'));
  const night = outcomes({ night: true });
  assert.ok(night.has('howl') && night.has('stargaze'));
  assert.ok(outcomes({ cold: true }).has('shiver'));
  assert.ok(outcomes({ air: true }).has('catch'));
  assert.ok(outcomes({ critter: true }).has('stalk'));
  assert.ok(outcomes({}).has('zoomies'));
  assert.ok(!outcomes({}, { ...content, energy: 50 }).has('zoomies'), 'a tired pet does not run laps');
  for (const gesture of ['scratch', 'lookout', 'roll', 'chase']) assert.ok(outcomes({}).has(gesture), gesture);
  // Urgent needs still come first, whatever the weather.
  assert.equal(chooseActivity({ ...content, fullness: 20 }, null, () => 0, { wet: true, sunny: true }), 'sniff');
});

test('paws leave alternating prints with the distance walked, and hoppers land with both feet', async () => {
  const { footfalls, GROUND_TRACES } = await import('../src/renderer/deck-pet-traces.mjs');
  assert.deepEqual(footfalls(undefined, 1, .36), []);
  assert.deepEqual(footfalls(1, .9, .36), [], 'walking never runs backwards');
  assert.deepEqual(footfalls(0, .19, .36), [-1]);
  assert.deepEqual(footfalls(.19, .37, .36), [1]);
  assert.deepEqual(footfalls(0, .73, .36), [-1, 1, -1, 1]);
  assert.deepEqual(footfalls(0, .62, .62, true), [-1, 1]);
  assert.deepEqual(footfalls(0, .32, .62, true), []);
  assert.equal(footfalls(0, 100, .36).length, 4, 'a long gap never floods the ground with prints');
  for (const habitat of ['tide', 'oasis', 'aurora']) assert.ok(GROUND_TRACES[habitat].fade > 6, `${habitat} keeps its prints`);
  for (const habitat of ['orbit', 'workshop', 'archive']) assert.equal(GROUND_TRACES[habitat].print, null, `${habitat} has a hard floor`);
});

test('the scenery darkens the ground around it and leaves open ground in full sky light', async () => {
  const { occlusionField, OCCLUSION_BOUNDS } = await import('../src/renderer/deck-pet-lighting.mjs');
  const field = occlusionField([{ minX: -.2, maxX: .2, minZ: -.2, maxZ: .2, maxY: 1.2 }, { minX: 3, maxX: 3.1, minZ: 1, maxZ: 1.1, maxY: .1 },
    { minX: -3, maxX: -1.6, minZ: .6, maxZ: 1.8, maxY: 1.5 }]);
  const { width, height, data } = field;
  const sample = (x, z) => {
    const column = Math.floor((x - OCCLUSION_BOUNDS.minX) / (OCCLUSION_BOUNDS.maxX - OCCLUSION_BOUNDS.minX) * width);
    const row = Math.floor((z - OCCLUSION_BOUNDS.minZ) / (OCCLUSION_BOUNDS.maxZ - OCCLUSION_BOUNDS.minZ) * height);
    return data[row * width + column];
  };
  assert.ok(sample(0, 0) > 60, 'under a slender trunk');
  assert.ok(sample(-2.3, 1.2) > 240, 'under a wide shelf');
  assert.ok(sample(.35, 0) > 20 && sample(.35, 0) < sample(0, 0), 'beside it, fading with distance');
  assert.equal(sample(-3, -1.5), 0, 'open ground');
  assert.ok(sample(3.05, 1.05) < sample(0, 0), 'a low pebble shades less than a trunk');
  assert.ok(data.every((value) => value >= 0 && value <= 255));
  assert.equal(occlusionField([{ minX: NaN, maxX: 1, minZ: 0, maxZ: 1 }]).data.every((value) => value === 0), true);
});

test('zoomies run a fast continuous lap, stalking heads for a critter and thunder startles an idle pet', async () => {
  const { THREE, model } = await stubModel();
  const { makeWorldInteraction } = await import('../src/renderer/deck-pet-interaction.mjs');
  const { WORLDS } = await import('../src/renderer/deck-pet-worlds.mjs');
  const camera = new THREE.OrthographicCamera(-5, 5, 3, -3, .1, 40);
  const sky = { bounds: new THREE.Sphere(new THREE.Vector3(0, 12, 0), .25) };
  const needs = { fullness: 92, joy: 92, play: 95, energy: 95, hygiene: 92, health: 100 };
  const layout = { rx: 4.22, rz: 2.05, scenery: 1.30 };
  // A pseudo-random sequence that leads the pet to pick a lap of zoomies on its first free choice.
  const { chooseActivity } = await import('../src/renderer/deck-pet-behavior.mjs');
  let pick = 0;
  while (chooseActivity(needs, 'visit', () => pick, {}) !== 'zoomies') pick += .005;
  const values = [.9, .9, pick];
  let draw = 0;
  const random = () => values[Math.min(draw++, values.length - 1)];
  const mouse = { airborne: false, retreat: 0, root: new THREE.Object3D() };
  mouse.root.position.set(2.2, .035, .9);
  const quiet = { pick: () => null, contact: () => -1, nearby: () => undefined, critters: [] };
  const world = makeWorldInteraction(model, new THREE.Scene(), 'grove', WORLDS.grove, layout, random);
  // Spend the first idea on a visit, then the next on zoomies.
  let time = 0;
  let running = 0;
  let previous;
  let largestStep = 0;
  let lastClip;
  for (; time < 30; time += 1 / 30) {
    const movement = world.update(time, true, false, needs, camera, sky, quiet, {});
    if (previous && movement.running > 0) largestStep = Math.max(largestStep, Math.hypot(movement.x - previous.x, movement.z - previous.z));
    running = Math.max(running, movement.running);
    previous = movement;
    lastClip = movement.clip ?? lastClip;
    if (lastClip === 'pant') break;
  }
  assert.ok(running > .9, 'the lap is run at full speed');
  assert.ok(largestStep < .3, `the run never jumps (largest step ${largestStep.toFixed(2)})`);
  assert.equal(lastClip, 'pant', 'and ends out of breath');

  // Thunder makes an idle pet jump, but never interrupts a walk.
  const calm = makeWorldInteraction(model, new THREE.Scene(), 'tide', WORLDS.tide, layout, () => .5);
  calm.update(0, true, false, needs, camera, sky, quiet, {});
  calm.startle(.1);
  assert.equal(calm.update(.2, true, false, needs, camera, sky, quiet, {}).clip, 'startled');
  calm.walk({ x: -1.5, z: 1 }, 5, true, { needs });
  calm.startle(5.1);
  assert.notEqual(calm.update(5.2, true, false, needs, camera, sky, quiet, {}).clip, 'startled');

  // Stalking: with a mouse close by and the dice on 'stalk', the pet walks towards it and pounces.
  let stalkPick = 0;
  while (chooseActivity(needs, 'visit', () => stalkPick, { critter: true }) !== 'stalk') stalkPick += .005;
  const hunt = [.9, .9, stalkPick];
  let rolls = 0;
  const hunter = makeWorldInteraction(model, new THREE.Scene(), 'grove', WORLDS.grove, layout, () => hunt[Math.min(rolls++, hunt.length - 1)]);
  const field = { ...quiet, critters: [] };
  let closest = Infinity;
  let pounced = false;
  for (time = 0; time < 30 && !pounced; time += 1 / 30) {
    const movement = hunter.update(time, true, false, needs, camera, sky, field, {});
    // Once the first visit is over, a mouse comes out a little way off.
    if (time > 9 && !field.critters.length) {
      mouse.root.position.set(movement.x + (movement.x > 0 ? -1.6 : 1.6), .035, Math.min(1.3, movement.z + .3));
      field.critters.push(mouse);
    }
    if (!field.critters.length) continue;
    closest = Math.min(closest, Math.hypot(movement.x - mouse.root.position.x, movement.z - mouse.root.position.z));
    pounced = movement.clip === 'pounce';
  }
  assert.ok(pounced, 'the pet pounces');
  assert.ok(closest < 1, `after creeping up on the mouse (closest ${closest.toFixed(2)})`);
});

test('a flier settles on the head of a still pet, holds its gaze and leaves smoothly when the pet moves', async () => {
  const { THREE, model } = await stubModel();
  const { makeWildlife } = await import('../src/renderer/deck-pet-wildlife.mjs');
  const { makeWorldInteraction } = await import('../src/renderer/deck-pet-interaction.mjs');
  const { WORLDS } = await import('../src/renderer/deck-pet-worlds.mjs');
  const layout = { rx: 4.22, rz: 2.05, scenery: 1.30 };
  const scene = new THREE.Scene();
  const world = makeWorldInteraction(model, scene, 'grove', WORLDS.grove, layout, () => .5);
  const wildlife = makeWildlife(model, scene, 'grove', WORLDS.grove, layout, world.features, () => .5);
  const landing = { x: .25, y: 1.85, z: .57, facing: .33 };
  const pet = { x: .25, z: .57, walking: 0, turn: 0, sleeping: false };
  wildlife.paint(0, true, pet, landing);
  const positions = new Map(wildlife.critters.map((critter) => [critter, critter.root.position.clone()]));
  let perched;
  let largestJump = 0;
  let time = 1 / 30;
  for (; time < 30 && !perched; time += 1 / 30) {
    wildlife.paint(time, true, pet, landing);
    for (const critter of wildlife.critters) {
      largestJump = Math.max(largestJump, critter.root.position.distanceTo(positions.get(critter)));
      positions.get(critter).copy(critter.root.position);
    }
    perched = wildlife.perched();
  }
  assert.ok(perched, 'a flier lands on the pet');
  assert.ok(perched.airborne);
  assert.ok(perched.root.position.distanceTo(new THREE.Vector3(landing.x, landing.y, landing.z)) < .12, 'right on top of its head');
  // The pet looks up at its visitor.
  const camera = new THREE.OrthographicCamera(-5, 5, 3, -3, .1, 40);
  const sky = { bounds: new THREE.Sphere(new THREE.Vector3(0, 12, 0), .25) };
  const needs = { fullness: 90, joy: 90, play: 90, energy: 90, hygiene: 90, health: 100 };
  world.update(time, true, false, needs, camera, sky, wildlife, {});
  const gaze = world.update(time + .03, true, false, needs, camera, sky, wildlife, {}).gaze;
  assert.ok(gaze && gaze.y > landing.y, 'the pet looks up at it');
  // As soon as the pet sets off, the visitor takes wing and returns to its rounds without a jump.
  pet.walking = .5;
  const leaving = time;
  for (; time < leaving + 2; time += 1 / 30) {
    wildlife.paint(time, true, pet, landing);
    largestJump = Math.max(largestJump, perched.root.position.distanceTo(positions.get(perched)));
    positions.get(perched).copy(perched.root.position);
  }
  assert.equal(wildlife.perched(), undefined);
  assert.equal(perched.perch, 0);
  assert.ok(largestJump < .25, `critters never jump (largest step ${largestJump.toFixed(2)})`);
});

test('gaits: the rover drives its treads, the robot dog steps, the penguin waddles and a roll turns about the middle', async () => {
  const { THREE, model } = await stubModel();
  const { makeCompanion, poseCompanion } = await import('../src/renderer/deck-pet-animals.mjs');
  const scene = new THREE.Scene();
  const still = { x: .25, z: .57, walking: 0, turn: 0, yawRate: 0, stride: 0, elevation: 0 };
  const rover = makeCompanion(model, scene, 'rover');
  assert.equal(rover.treads.length, 8);
  poseCompanion(rover, 0, true, undefined, 0, still);
  const before = rover.treads.map(({ mesh }) => mesh.position.z);
  poseCompanion(rover, .1, true, undefined, 0, { ...still, walking: 1, stride: .05 });
  const after = rover.treads.map(({ mesh }) => mesh.position.z);
  assert.ok(after.every((z, index) => z < before[index] || z > before[index] + .3), 'cleats move backwards along the top of the track');
  assert.ok(after.every((z) => z >= -.19 && z <= .4), 'and stay on the track');

  const robodog = makeCompanion(model, scene, 'robodog');
  assert.equal(robodog.feet.length, 2);
  let highest = 0;
  for (let step = 1; step <= 30; step++) {
    poseCompanion(robodog, step / 30, true, undefined, 0, { ...still, walking: 1, stride: step * .02 });
    highest = Math.max(highest, ...robodog.feet.map(({ rig, y }) => rig.position.y - y));
  }
  assert.ok(highest > .05, 'the robot dog lifts its paws');

  const penguin = makeCompanion(model, scene, 'penguin');
  let sway = 0;
  for (let step = 1; step <= 30; step++) {
    poseCompanion(penguin, step / 30, true, undefined, 0, { ...still, walking: 1, stride: step * .02 });
    sway = Math.max(sway, Math.abs(penguin.root.rotation.z));
  }
  assert.ok(sway > .12, 'the penguin waddles from side to side');

  const fox = makeCompanion(model, scene, 'fox');
  poseCompanion(fox, 1, true, 'roll', .96, still);
  const centre = new THREE.Vector3(0, fox.center, 0).applyEuler(fox.body.rotation).add(fox.body.position);
  assert.ok(Math.abs(fox.body.rotation.z) > 3, 'the fox is on its back');
  assert.ok(Math.abs(centre.y - fox.center) < 1e-6 && Math.abs(centre.x) < 1e-6, 'its middle stays in place');
  poseCompanion(fox, 4, true, undefined, 0, still);
  assert.deepEqual([fox.body.rotation.z, fox.body.position.y], [0, 0], 'and it is back on its feet afterwards');
});

test('each pet has features and markings of its own', async () => {
  const { THREE, model } = await stubModel();
  const { makeCompanion } = await import('../src/renderer/deck-pet-animals.mjs');
  const scene = new THREE.Scene();
  const parts = (pet) => { const list = []; pet.root.traverse((node) => node.isMesh && list.push(node)); return list; };
  const coloured = (pet, hex) => parts(pet).filter((mesh) => mesh.material.color?.getHexString() === hex);

  const penguin = makeCompanion(model, scene, 'penguin');
  assert.equal(coloured(penguin, 'ffb24a').length, 1, 'the penguin has a pointed beak');
  const cat = makeCompanion(model, scene, 'cat');
  assert.ok(cat.ears.every(({ rig }) => rig.children.length === 3), 'the cat has ear tufts as well as its ears');
  const rabbit = makeCompanion(model, scene, 'rabbit');
  assert.ok(rabbit.feet.every(({ rig }) => rig.scale.z > 1.2), 'the rabbit has long hind feet');
  const panda = makeCompanion(model, scene, 'panda');
  assert.equal(coloured(panda, '7a3a2e').length, 2, 'the red panda has tear marks');
  assert.equal(coloured(panda, '3a2428').length, 1, 'and a dark front');
  const fox = makeCompanion(model, scene, 'fox');
  assert.ok(coloured(fox, '6a4036').length >= 2, 'the fox has dark-backed ears');
  const axolotl = makeCompanion(model, scene, 'axolotl');
  assert.ok(parts(axolotl).length > parts(makeCompanion(model, scene, 'rabbit')).length, 'the axolotl carries its crest and gills');

  const scenery = fs.readFileSync(path.join(__dirname, '../src/renderer/deck-pet-scene.mjs'), 'utf8');
  const surfaces = fs.readFileSync(path.join(__dirname, '../src/renderer/deck-pet-surfaces.mjs'), 'utf8');
  assert.match(scenery, /PET_LIVERIES = \{ cat: 1, axolotl: 2, robodog: 3, drone: 3, rover: 3 \}/);
  assert.match(surfaces, /float tabby/);
  assert.match(surfaces, /float speck/);
  assert.match(surfaces, /float rivet/);
});

test('the coat has a common rest space across joints, even when the first rendered pose is moving', async () => {
  const THREE = await import('three');
  const { sculpt } = await import('../src/renderer/deck-pet-scene.mjs');
  const { petSurfaces } = await import('../src/renderer/deck-pet-surfaces.mjs');
  for (const species of ['cat', 'rabbit', 'panda', 'fox', 'axolotl', 'penguin', 'robodog', 'drone', 'rover']) {
    const scene = new THREE.Scene();
    const model = sculpt(scene);
    // The drone's glow is an unlit canvas sprite, outside the body material.
    model.radial = () => model.track(new THREE.MeshBasicMaterial());
    try {
      const pet = model.companion(species);
      const surfaces = petSurfaces(scene);
      const point = new THREE.Vector3(.13, .72, .11);
      const world = point.clone().applyMatrix4(pet.root.matrixWorld);
      const probes = [];
      for (const { material, frame } of model.petFrames) {
        if (material.userData.habitatFinish === 'eye') continue;
        const shader = { uniforms: {}, fragmentShader: '#include <common>', vertexShader: '#include <common>' };
        material.onBeforeCompile(shader, {});
        probes.push({ matrix: shader.uniforms.petFrame.value, frame, local: frame.worldToLocal(world.clone()) });
      }
      assert.ok(new Set(probes.map(p => p.frame)).size >= 2, species);
      for (const turn of [.6, -.2, 0]) {
        pet.root.position.x += .3;
        pet.root.rotation.y = turn;
        pet.head.rotation.z = turn * .5;
        if (pet.feet?.[0]?.rig) pet.feet[0].rig.rotation.x = -turn;
        pet.root.updateMatrixWorld(true);
        surfaces.setPet(model.petFrames, 1);
        for (const { frame, matrix, local } of probes) {
          const rest = local.clone().applyMatrix4(frame.matrixWorld).applyMatrix4(matrix);
          assert.ok(point.distanceTo(rest) < 1e-6, species + ' markings moved with respect to the joint');
        }
      }
    } finally { model.dispose(); }
  }
});

test('pets use the scenery and their own habits: claws on wood, a belly slide, a swim, a charger, a shake and a thump', async () => {
  const { THREE, model } = await stubModel();
  const { makeWorldInteraction } = await import('../src/renderer/deck-pet-interaction.mjs');
  const { chooseActivity, clipLength } = await import('../src/renderer/deck-pet-behavior.mjs');
  const { WORLDS } = await import('../src/renderer/deck-pet-worlds.mjs');
  const camera = new THREE.OrthographicCamera(-5, 5, 3, -3, .1, 40);
  const sky = { bounds: new THREE.Sphere(new THREE.Vector3(0, 12, 0), .25) };
  const needs = { fullness: 92, joy: 92, play: 60, energy: 60, hygiene: 92, health: 100 };
  const layout = { rx: 4.22, rz: 2.05, scenery: 1.30 };
  const quiet = { pick: () => null, contact: () => -1, nearby: () => undefined, critters: [] };
  const base = { critter: false, flier: false, scenery: false, slide: false, swim: false };
  // A constant dice roll that makes the given choice the pet's second idea.
  const steady = (context) => {
    let pick = 0;
    while (chooseActivity(needs, 'visit', () => pick, { ...base, ...context }) !== Object.keys(context)[0]) pick += .002;
    return () => pick;
  };
  const run = (world, until, check) => {
    for (let time = 0; time < until; time += 1 / 30) {
      const movement = world.update(time, true, false, needs, camera, sky, quiet, {});
      if (check(movement, time)) return movement;
    }
    return undefined;
  };

  // The cat sharpens its claws beside a wooden post, turned towards it.
  const cat = makeWorldInteraction(model, new THREE.Scene(), 'grove', WORLDS.grove, layout, steady({ scenery: true }), undefined, { species: 'cat' });
  const post = { minX: -.6, maxX: -.4, minZ: .3, maxZ: .5, maxY: 1.2, wood: true };
  cat.setObstacles([post]);
  const clawing = run(cat, 40, (movement) => movement.clip === 'claw' && movement.age > .5);
  assert.ok(clawing, 'the cat goes to claw the post');
  const gap = Math.hypot(Math.max(post.minX - clawing.x, 0, clawing.x - post.maxX), Math.max(post.minZ - clawing.z, 0, clawing.z - post.maxZ));
  assert.ok(gap < .8, `right beside it (${gap.toFixed(2)})`);
  const facing = clawing.turn + .33;
  const towards = Math.atan2(-.5 - clawing.x, .4 - clawing.z);
  assert.ok(Math.abs(Math.atan2(Math.sin(facing - towards), Math.cos(facing - towards))) < .5, 'and turned towards it');

  // The penguin flops on its belly and slides across the snow of Aurora Peak, then gets up.
  const penguin = makeWorldInteraction(model, new THREE.Scene(), 'aurora', WORLDS.aurora, layout, steady({ slide: true }), undefined, { species: 'penguin' });
  let slid = 0;
  const after = run(penguin, 40, (movement) => {
    slid = Math.max(slid, movement.slide);
    return slid > .9 && movement.clip === 'shake' && movement.age > .3;
  });
  assert.ok(slid > .9, 'the penguin slides on its belly');
  assert.ok(after && after.slide < .2, 'and is back on its feet at the end');

  // The axolotl swims in the tide pool.
  const axolotl = makeWorldInteraction(model, new THREE.Scene(), 'tide', WORLDS.tide, layout, steady({ swim: true }), undefined, { species: 'axolotl' });
  const pool = axolotl.features[0];
  const swimming = run(axolotl, 40, (movement) => movement.swimming);
  assert.ok(swimming, 'the axolotl goes for a swim');
  assert.ok(Math.hypot(swimming.x - pool.x, swimming.z - pool.z) < .3, 'in the pool itself');

  // Robots charge: a charging pad in the natural habitats, the pod elsewhere, and energy cells to eat.
  const robot = makeWorldInteraction(model, new THREE.Scene(), 'grove', WORLDS.grove, layout, () => .5, undefined, { species: 'robodog' });
  const [, , bed, food] = robot.features;
  assert.deepEqual([bed.style, bed.label, food.style], ['charger', 'Charger', 'cubes']);
  const city = makeWorldInteraction(model, new THREE.Scene(), 'neon', WORLDS.neon, layout, () => .5, undefined, { species: 'drone' });
  assert.equal(city.features[2].style, 'pod');
  assert.equal(makeWorldInteraction(model, new THREE.Scene(), 'grove', WORLDS.grove, layout, () => .5).features[2].style, 'nest');

  // After a splash a furry pet shakes itself dry; the rabbit drums its feet when startled.
  const fox = makeWorldInteraction(model, new THREE.Scene(), 'grove', WORLDS.grove, layout, () => .5, undefined, { species: 'fox' });
  fox.update(0, true, false, needs, camera, sky, quiet, {});
  fox.walk({ x: .25, z: .57 }, .05, true, { clip: 'splash' });
  fox.update(.1, true, false, needs, camera, sky, quiet, {});
  assert.equal(fox.update(clipLength('splash') + .3, true, false, needs, camera, sky, quiet, {}).clip, 'shake');
  const rabbit = makeWorldInteraction(model, new THREE.Scene(), 'tide', WORLDS.tide, layout, () => .5, undefined, { species: 'rabbit' });
  rabbit.update(0, true, false, needs, camera, sky, quiet, {});
  rabbit.startle(.1);
  assert.equal(rabbit.update(.2, true, false, needs, camera, sky, quiet, {}).clip, 'thump');
});

test('fauna answers the pet: a chased flier keeps out of reach, a howl clears the ground and crumbs draw a bird', async () => {
  const { THREE, model } = await stubModel();
  const { makeWildlife } = await import('../src/renderer/deck-pet-wildlife.mjs');
  const { makeWorldInteraction } = await import('../src/renderer/deck-pet-interaction.mjs');
  const { WORLDS } = await import('../src/renderer/deck-pet-worlds.mjs');
  const layout = { rx: 4.22, rz: 2.05, scenery: 1.30 };
  let seed = 7;
  const random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32);
  const scene = new THREE.Scene();
  const world = makeWorldInteraction(model, scene, 'grove', WORLDS.grove, layout, () => .5);
  const wildlife = makeWildlife(model, scene, 'grove', WORLDS.grove, layout, world.features, random);
  const landing = { x: 0, y: 1.85, z: 0, facing: 0 };
  let time = 0;
  const pet = { x: 3.5, z: 1.4, walking: 0, turn: 0, sleeping: false };
  for (; time < 4; time += 1 / 30) wildlife.paint(time, true, pet, landing);
  const flier = wildlife.critters.find((critter) => critter.airborne && !critter.spec.walker);
  // The pet dashes straight at it.
  let highest = 0;
  for (const end = time + 4; time < end; time += 1 / 30) {
    const { x, z } = flier.root.position;
    const distance = Math.hypot(x - pet.x, z - pet.z) || 1;
    const stride = Math.min(distance, 3.3 / 30);
    Object.assign(pet, { x: pet.x + (x - pet.x) / distance * stride, z: pet.z + (z - pet.z) / distance * stride, running: 1, walking: 1, chase: flier });
    wildlife.paint(time, true, pet, landing);
    highest = Math.max(highest, flier.root.position.y);
  }
  assert.ok(highest > 1.2, `the flier rises out of reach (${highest.toFixed(2)})`);
  Object.assign(pet, { running: 0, walking: 0, chase: undefined, x: 3.6, z: 1.4 });
  for (const end = time + 3; time < end; time += 1 / 30) wildlife.paint(time, true, pet, landing);

  // A howl sends ground critters off from further away than the usual few steps.
  const walker = wildlife.critters.find((critter) => !critter.airborne);
  pet.x = walker.root.position.x + 1.6;
  pet.z = walker.root.position.z;
  pet.clip = 'howl';
  for (const end = time + .3; time < end; time += 1 / 30) wildlife.paint(time, true, pet, landing);
  assert.ok(walker.fleeing, 'the howl scares a critter almost two steps away');
  pet.clip = undefined;
  for (const end = time + 6; time < end; time += 1 / 30) {
    pet.x = 3.6;
    pet.z = 1.4;
    wildlife.paint(time, true, pet, landing);
  }

  // While the pet eats at the bowl, a bird or a walker comes for the crumbs.
  const food = world.features[3];
  Object.assign(pet, { x: food.x + .45, z: food.z - .35, clip: 'nibble', foodBowl: food });
  let visited = false;
  for (const end = time + 20; time < end && !visited; time += 1 / 30) {
    wildlife.paint(time, true, pet, landing);
    visited = wildlife.critters.some((critter) => critter.goal?.crumbs
      && Math.hypot(critter.root.position.x - food.x, critter.root.position.z - food.z) < .9);
  }
  assert.ok(visited, 'something comes to peck at the crumbs');
});
