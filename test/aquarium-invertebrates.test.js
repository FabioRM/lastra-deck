'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { normalizeAquarium } = require('../src/shared/aquarium');

async function modules() {
  const [THREE, { makeInhabitants }, { createFoodSimulation }, { aquariumResources, seededRandom }, { floorAt },
    { aquariumInvertebrateMotion }] = await Promise.all([
    import('../node_modules/three/build/three.module.js'),
    import('../src/renderer/aquarium-inhabitants.mjs'),
    import('../src/renderer/aquarium-feeding.mjs'),
    import('../src/renderer/aquarium-materials.mjs'),
    import('../src/renderer/aquarium-habitat.mjs'),
    import('../src/renderer/aquarium-invertebrate-motion.mjs'),
  ]);
  return { THREE, makeInhabitants, createFoodSimulation, aquariumResources, seededRandom, floorAt, aquariumInvertebrateMotion };
}

async function tank(stock, options = {}, seed = 41) {
  const lib = await modules();
  const { THREE, makeInhabitants, createFoodSimulation, aquariumResources, seededRandom, floorAt } = lib;
  const scene = new THREE.Scene(), resources = aquariumResources();
  const food = createFoodSimulation({ random: seededRandom(5), floor: floorAt });
  const animate = makeInhabitants(scene, resources, {}, normalizeAquarium({ stock }), seededRandom(seed), 10, [], food, options);
  const dispose = () => {
    scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); });
    resources.dispose();
  };
  return { ...lib, scene, animate, dispose, animals: scene.children.filter((node) => node.isGroup) };
}

test('each sea star has arms of its own lengths with tips curling up, and rows of pale tubercles', async () => {
  const { animals: stars, dispose } = await tank({ star: 2 });
  try {
    const arms = (star) => {
      const body = star.children.find((mesh) => mesh.isMesh && !mesh.isInstancedMesh);
      const position = body.geometry.attributes.position, tips = [0, 0, 0, 0, 0], lift = [0, 0, 0, 0, 0];
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i), z = position.getZ(i), r = Math.hypot(x, z);
        const arm = ((Math.round(Math.atan2(-z, x) / (Math.PI * 2 / 5)) % 5) + 5) % 5;
        tips[arm] = Math.max(tips[arm], r);
        if (r > .4) lift[arm] = Math.max(lift[arm], position.getY(i));
      }
      return { tips, lift };
    };
    const [first, second] = stars.map(arms);
    assert.ok(Math.max(...first.tips) - Math.min(...first.tips) > .03, 'arms of different lengths');
    assert.ok(first.tips.some((tip, i) => Math.abs(tip - second.tips[i]) > .02), 'and different from star to star');
    assert.ok(Math.min(...first.lift) > .1, 'tips curl up above the body');
    const tubercles = stars[0].children.find((mesh) => mesh.isInstancedMesh);
    assert.ok(tubercles.count >= 5 * 9 + 5 * 6 * 2, 'three rows of tubercles down each arm');
  } finally {
    dispose();
  }
});

test('a sea star crawls onto a mussel and humps over it while the shell stays shut, then moves on', async () => {
  const { THREE, aquariumInvertebrateMotion, createFoodSimulation, seededRandom, floorAt } = await modules();
  const food = createFoodSimulation({ random: seededRandom(3), floor: floorAt });
  const motion = aquariumInvertebrateMotion(seededRandom(17), 14, [], food, {});
  const shell = new THREE.Group();
  shell.position.set(1.8, floorAt(1.8, 1) + .034, 1);
  shell.scale.setScalar(.6);
  const mussel = { id: 'mussel', node: shell, shut: 0 };
  const star = new THREE.Group(), modes = [];
  assert.ok(motion.add('star', star, (_time, _day, _bite, mode) => modes.push(mode), null, -1.5, 1.6));
  let wrapped = 0, shut = 0, closest = Infinity, left = false;
  for (let frame = 0; frame < 30 * 90; frame++) {
    mussel.shut = Math.max(0, mussel.shut - 1 / 30);
    motion.animate(1 / 30, 1, [mussel]);
    const gap = Math.hypot(star.position.x - shell.position.x, star.position.z - shell.position.z);
    closest = Math.min(closest, gap);
    if (modes.at(-1) === 'wrap') {
      wrapped++;
      if (mussel.shut > 0) shut++;
    } else if (wrapped && gap > 1) left = true;
  }
  assert.ok(closest < .3, `it reaches the mussel (${closest.toFixed(2)})`);
  assert.ok(wrapped > 30 * 6, 'and stays humped over it a while');
  assert.equal(shut, wrapped, 'the mussel keeps shut under it');
  assert.ok(left, 'then it crawls off');
});

// A sea star now and then crawls up onto a low rock close by: it leans up against the side with its front
// arms on the top, draws itself over the edge, lies a while flat on the top and comes down again, slowly,
// its body tipped to the stone all the way, never jumping and never stopping on the way.
test('a sea star climbs onto a low rock, stays on its top a while and comes down again', async () => {
  const [{ THREE, aquariumInvertebrateMotion, createFoodSimulation, seededRandom, floorAt },
    { aquariumObstacles }, { aquariumResources, placeInstances }] = await Promise.all([modules(),
    import('../src/renderer/aquarium-obstacles.mjs'), import('../src/renderer/aquarium-materials.mjs')]);
  const resources = aquariumResources(), obstacles = aquariumObstacles(), scene = new THREE.Scene();
  try {
    // Low flat rocks, 0.6 high and two wide, here and there on the bed.
    const box = resources.keep(new THREE.BoxGeometry(1, 1, 1)), stone = resources.keep(new THREE.MeshStandardMaterial());
    const rocks = [];
    for (const x of [-6, -1.5, 3]) for (const z of [-2, 3, 8]) rocks.push({ position: [x, floorAt(x, z) + .3, z], scale: [2, .6, 2] });
    obstacles.add(placeInstances(scene, box, stone, rocks));
    const onRock = (x, z) => rocks.some(({ position: [rx, , rz] }) => Math.abs(x - rx) < .9 && Math.abs(z - rz) < .9);
    const food = createFoodSimulation({ random: seededRandom(3), floor: floorAt });
    const motion = aquariumInvertebrateMotion(seededRandom(17), 14, [], food, { obstacles });
    const star = new THREE.Group(), modes = [];
    assert.ok(motion.add('star', star, (_time, _day, _bite, mode) => modes.push(mode), null, .7, .5));
    const last = star.position.clone(), turned = star.quaternion.clone();
    let high = 0, onTop = 0, leaning = 0, down = false, jump = 0, spin = 0, still = 0, longestStill = 0;
    for (let frame = 0; frame < 30 * 150; frame++) {
      motion.animate(1 / 30, 1, []);
      const { x, y, z } = star.position, lift = y - floorAt(x, z);
      high = Math.max(high, lift);
      if (lift > .5 && onRock(x, z)) onTop++;
      if (star.rotation.z > .3) leaning++;
      if (high > .5 && lift < .05) down = true;
      const step = last.distanceTo(star.position);
      jump = Math.max(jump, step);
      // Up on the rock or on its way there, it tips and turns smoothly.
      if (lift > .05) spin = Math.max(spin, turned.angleTo(star.quaternion));
      // On the way (not in a declared rest), the star always moves.
      still = modes.at(-1) === 'roam' && step * 30 < .02 ? still + 1 / 30 : 0;
      longestStill = Math.max(longestStill, still);
      last.copy(star.position);
      turned.copy(star.quaternion);
    }
    assert.ok(high > .55, `the star climbs onto the rock (${high.toFixed(2)} over the bed)`);
    assert.ok(onTop > 30 * 4, `and stays a while on its top (${(onTop / 30).toFixed(1)} s)`);
    assert.ok(leaning > 20, `leaning up against its side, arms to the stone (${leaning} frames)`);
    assert.ok(down, 'then comes down to the bed again');
    assert.ok(jump < .03, `never jumping (${jump.toFixed(3)} in a frame)`);
    assert.ok(spin < .1, `nor tipping or turning abruptly on the stone (${spin.toFixed(3)} rad in a frame)`);
    assert.ok(longestStill < .5, `nor stopping on the way (${longestStill.toFixed(2)} s)`);
  } finally {
    scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); });
    resources.dispose();
  }
});

test('an urchin turns its spines slowly towards a fish that comes close, and says where its spines reach', async () => {
  const lib = await modules();
  const fish = new lib.THREE.Group();
  fish.position.set(40, 1, 0);
  const visitors = [];
  const { THREE, animate, animals: [urchin], dispose } = await tank({ urchin: 1 }, { swimmers: [fish], visitors });
  try {
    const lean = urchin.children.find((mesh) => mesh.isInstancedMesh).userData.lean;
    let time = 0;
    const run = (seconds, each = () => {}) => { for (const end = time + seconds; time < end; time += 1 / 30) { animate(time, 1 / 30, 1); each(); } };
    run(2);
    assert.ok(lean.w < .05, 'spines at rest');
    const resident = visitors.find((visitor) => visitor.id === 'urchin');
    assert.ok(resident.spines.reach > .3 && resident.spines.height > .1, 'spine reach and height for the fish');
    let step = 0, last = lean.w, most = 0, aim = 0;
    fish.position.copy(urchin.position).add(new THREE.Vector3(1.6, .3, 0));
    run(4, () => {
      step = Math.max(step, Math.abs(lean.w - last));
      last = lean.w;
      if (lean.w <= most) return;
      most = lean.w;
      const toward = urchin.worldToLocal(fish.position.clone()).setY(0).normalize();
      aim = (lean.x * toward.x + lean.z * toward.z) / Math.max(1e-6, Math.hypot(lean.x, lean.y, lean.z));
    });
    assert.ok(most > .6, `the spines turn (${most.toFixed(2)})`);
    assert.ok(aim > .6, `towards the fish (${aim.toFixed(2)})`);
    assert.ok(step < .06, 'slowly');
    fish.position.set(40, 1, 0);
    run(6);
    assert.ok(lean.w < .2, 'and relax once it has gone');
  } finally {
    dispose();
  }
});

test('a moon jelly has a fine fringe at its rim, moves on as its bell contracts and goes with the current', async () => {
  const { animate, animals: [jelly], dispose } = await tank({ jelly: 1 });
  try {
    const fringe = [];
    jelly.traverse((node) => { if (node.isLineSegments) fringe.push(node.geometry.attributes.position.count / 2); });
    assert.ok(fringe[0] >= 100, 'a fringe of short tentacles round the rim');
    let time = 0;
    const previous = jelly.position.clone(), strokes = [], glides = [];
    animate(time, 0, 1);
    for (; time < 90; time += 1 / 30) {
      animate(time, 1 / 30, 1);
      const step = Math.hypot(jelly.position.x - previous.x, jelly.position.z - previous.z) * 30;
      const thrust = jelly.userData.thrust;
      if (step > .02) (thrust > 1.1 ? strokes : thrust < .45 ? glides : []).push(step);
      previous.copy(jelly.position);
    }
    const mean = (list) => list.reduce((sum, value) => sum + value, 0) / Math.max(1, list.length);
    assert.ok(strokes.length > 50 && glides.length > 50);
    assert.ok(mean(strokes) > mean(glides) * 1.6, `faster on the stroke (${mean(strokes).toFixed(2)} / ${mean(glides).toFixed(2)})`);
  } finally {
    dispose();
  }
  // Resting, it is carried downstream; the stronger the current, the further.
  const { THREE, aquariumInvertebrateMotion, createFoodSimulation, seededRandom, floorAt } = await modules();
  for (const current of [.74, 1.48]) {
    const food = createFoodSimulation({ random: seededRandom(3), floor: floorAt });
    const motion = aquariumInvertebrateMotion(seededRandom(8), 14, [], food, { current });
    const node = new THREE.Group(), modes = [];
    motion.add('jelly', node, (_time, _day, _bite, mode) => modes.push(mode), null, 0, -4);
    let rest = 0, carried = 0;
    const previous = node.position.clone();
    for (let frame = 0; frame < 30 * 120; frame++) {
      motion.animate(1 / 30, 1, []);
      if (modes.at(-1) === 'rest' && frame) { rest += 1 / 30; carried += node.position.x - previous.x; }
      previous.copy(node.position);
    }
    assert.ok(rest > 2 && carried / rest > current * .15, `carried along at rest (${(carried / rest).toFixed(2)} at ${current})`);
  }
});

test('the blue nudibranch is flat with a mantle edge that ripples as it glides, and browses the sponges', async () => {
  const { THREE, animate, animals: [slug], dispose } = await tank({ nudibranch: 1 });
  try {
    const body = slug.children.find((mesh) => mesh.isMesh && mesh.geometry.type === 'BufferGeometry');
    body.geometry.computeBoundingBox();
    const size = body.geometry.boundingBox.getSize(new THREE.Vector3());
    assert.ok(size.y < size.z * .5 && size.x > size.z * 2, `flat and long (${size.toArray().map((v) => v.toFixed(2))})`);
    assert.ok(slug.children.find((mesh) => mesh.isInstancedMesh).count >= 13, 'rhinophores and a gill plume');
    let time = 0, still = Infinity, gliding = 0;
    const previous = slug.position.clone();
    let lastPhase = slug.userData.soft.phase.value, jump = 0;
    for (; time < 60; time += 1 / 30) {
      animate(time, 1 / 30, 1);
      const moving = previous.distanceTo(slug.position) > .004;
      previous.copy(slug.position);
      if (moving) gliding = Math.max(gliding, slug.userData.soft.wave.value);
      else still = Math.min(still, slug.userData.soft.wave.value);
      if (time > 0) jump = Math.max(jump, Math.abs(slug.userData.soft.phase.value - lastPhase));
      lastPhase = slug.userData.soft.phase.value;
    }
    assert.ok(gliding > still * 1.4, `the edge ripples more as it glides (${still.toFixed(3)} to ${gliding.toFixed(3)})`);
    assert.ok(jump < .6, `and the ripple never jumps (${jump.toFixed(2)} at most in a frame)`);
  } finally {
    dispose();
  }
  const { aquariumInvertebrateMotion, createFoodSimulation, seededRandom, floorAt } = await modules();
  const sponge = new THREE.Group();
  sponge.userData.decoration = 'sponge';
  sponge.position.set(-3, 0, 2);
  const motion = aquariumInvertebrateMotion(seededRandom(23), 14, [], createFoodSimulation({ random: seededRandom(3), floor: floorAt }),
    { shelters: [sponge] });
  const node = new THREE.Group();
  let browsing = 0;
  motion.add('nudibranch', node, (_time, _day, bite, mode) => {
    if (bite && mode !== 'feed' && Math.hypot(node.position.x - sponge.position.x, node.position.z - sponge.position.z) < 2.6) browsing++;
  }, null, -1, 2);
  for (let frame = 0; frame < 30 * 150; frame++) motion.animate(1 / 30, 1, []);
  assert.ok(browsing > 30 * 4, `it browses by the sponge (${browsing})`);
});

test('a sea cucumber is long and supple, works the sand with its tentacles and leaves sifted casts behind', async () => {
  const marks = [], puffs = [];
  const { THREE, animate, animals: [cucumber], dispose } = await tank({ cucumber: 1 },
    { puff: (x, z) => puffs.push([x, z]), mark: (x, z, _yaw, kind) => marks.push(kind) });
  try {
    const body = cucumber.children.find((mesh) => mesh.isMesh && mesh.geometry.type === 'BufferGeometry');
    body.geometry.computeBoundingBox();
    const size = body.geometry.boundingBox.getSize(new THREE.Vector3());
    assert.ok(size.x > size.z * 3, `long (${size.toArray().map((v) => v.toFixed(2))})`);
    let time = 0, bend = 0, step = 0;
    let last = cucumber.userData.soft.bend.value;
    for (; time < 90; time += 1 / 30) {
      animate(time, 1 / 30, 1);
      bend = Math.max(bend, Math.abs(cucumber.userData.soft.bend.value));
      step = Math.max(step, Math.abs(cucumber.userData.soft.bend.value - last));
      last = cucumber.userData.soft.bend.value;
    }
    assert.ok(bend > .05, `it bends into its turns (${bend.toFixed(2)})`);
    assert.ok(step < .05, 'smoothly');
    assert.ok(puffs.length > 10, `sand let out behind (${puffs.length})`);
    assert.ok(marks.filter((kind) => kind === 'cast').length > 10, 'little casts of sifted sand along its trail');
    assert.ok(marks.includes('furrow'), 'as well as its furrow');
  } finally {
    dispose();
  }
});
