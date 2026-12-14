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

// Builds one tank with the given stock and returns its animals in stock order.
async function tank(stock, options = {}) {
  const lib = await modules();
  const { THREE, makeInhabitants, createFoodSimulation, aquariumResources, seededRandom, floorAt } = lib;
  const scene = new THREE.Scene(), resources = aquariumResources();
  const food = createFoodSimulation({ random: seededRandom(5), floor: floorAt });
  const animate = makeInhabitants(scene, resources, {}, normalizeAquarium({ stock }), seededRandom(41), 10, [], food, options);
  const dispose = () => {
    scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); });
    resources.dispose();
  };
  return { ...lib, scene, animate, dispose, animals: scene.children.filter((node) => node.isGroup) };
}

// The extent of a shape, in its own frame, of the meshes under a node.
function extent(THREE, node) {
  node.updateMatrixWorld(true);
  const box = new THREE.Box3(), inverse = node.matrixWorld.clone().invert(), part = new THREE.Box3(), local = new THREE.Matrix4();
  node.traverse((mesh) => {
    if (!mesh.isMesh || mesh.isInstancedMesh) return;
    mesh.geometry.computeBoundingBox();
    box.union(part.copy(mesh.geometry.boundingBox).applyMatrix4(local.multiplyMatrices(inverse, mesh.matrixWorld)));
  });
  return box.getSize(new THREE.Vector3());
}

test('the giant clam stands on its hinge with deep folds; the flame scallop lies flat with a fringe of tentacles', async () => {
  const { THREE, animate, animals: [clam, scallop], dispose } = await tank({ clam: 1, scallop: 1 });
  try {
    animate(0, 0, 1);
    const clamSize = extent(THREE, clam), scallopSize = extent(THREE, scallop);
    // The clam's gape runs along its top, so it stands taller for its width than the flat scallop.
    assert.ok(clamSize.y / clamSize.z > scallopSize.y / scallopSize.z * 1.4, 'different silhouettes');
    const valves = (node) => { const found = []; node.traverse((mesh) => { if (mesh.isMesh && mesh.geometry.attributes.uv && !mesh.isInstancedMesh) found.push(mesh.geometry); }); return found; };
    // Deep interlocking folds on the clam's rim (across the plane where the valves meet).
    const rimRelief = (geometry) => {
      const { position, uv } = geometry.attributes;
      let most = 0;
      for (let i = 0; i < position.count; i++) if (uv.getY(i) > .999) most = Math.max(most, Math.abs(position.getZ(i)));
      return most;
    };
    assert.ok(rimRelief(valves(clam)[0]) > .06, 'the clam rim is folded');
    const tentacles = []; scallop.traverse((mesh) => { if (mesh.isInstancedMesh) tentacles.push(mesh.count); });
    assert.ok(tentacles.reduce((sum, count) => sum + count, 0) >= 50, 'the scallop has a fringe of tentacles');
    const clamInstances = []; clam.traverse((mesh) => { if (mesh.isInstancedMesh) clamInstances.push(mesh); });
    assert.equal(clamInstances.length, 0, 'the clam has no tentacles');
  } finally {
    dispose();
  }
});

test('a giant clam draws its mantle in when a fish passes over it and opens again after', async () => {
  const lib = await modules();
  const fish = new lib.THREE.Group();
  fish.position.set(40, 2, 0);
  const { animate, animals: [clam], dispose } = await tank({ clam: 1 }, { swimmers: [fish] });
  try {
    const mantle = clam.children.at(-1), hinge = clam.children[0];
    let time = 0;
    const run = (seconds) => { for (const end = time + seconds; time < end; time += 1 / 30) animate(time, 1 / 30, 1); };
    run(3);
    const open = mantle.scale.z, gape = Math.abs(hinge.rotation.x);
    assert.ok(open > .8 && gape > .07, 'open and spread out');
    fish.position.set(clam.position.x + .3, clam.position.y + .9, clam.position.z);
    let previous = mantle.scale.z, jump = 0;
    for (const end = time + 1.2; time < end; time += 1 / 30) {
      animate(time, 1 / 30, 1);
      jump = Math.max(jump, Math.abs(mantle.scale.z - previous));
      previous = mantle.scale.z;
    }
    assert.ok(mantle.scale.z < open * .5, 'the mantle draws in');
    assert.ok(Math.abs(hinge.rotation.x) < gape * .6, 'the valves half close');
    assert.ok(jump < .12, 'without a snap');
    fish.position.set(40, 2, 0);
    run(5);
    assert.ok(mantle.scale.z > open * .85, 'and spreads out again');
  } finally {
    dispose();
  }
});

test('a flame scallop claps away from a sea star in spurts and rests with its mantle moving', async () => {
  const { THREE, aquariumInvertebrateMotion, createFoodSimulation, seededRandom, floorAt } = await modules();
  const food = createFoodSimulation({ random: seededRandom(3), floor: floorAt });
  const motion = aquariumInvertebrateMotion(seededRandom(19), 14, [], food, {});
  const modes = [];
  const scallop = new THREE.Group(), star = new THREE.Group();
  assert.ok(motion.add('scallop', scallop, (_time, _day, _bite, mode) => modes.push(mode), null, 0, 0));
  assert.ok(motion.add('star', star, () => {}, null, 1.4, 0));
  const start = scallop.position.clone();
  const steps = [];
  let fled = false, previous = scallop.position.clone();
  for (let frame = 0; frame < 30 * 12; frame++) {
    motion.animate(1 / 30, 1, []);
    if (modes.at(-1) === 'retreat') {
      fled = true;
      steps.push(Math.hypot(scallop.position.x - previous.x, scallop.position.z - previous.z) * 30);
    }
    previous.copy(scallop.position);
  }
  assert.ok(fled, 'it notices the star and flees');
  assert.ok(Math.hypot(scallop.position.x - star.position.x, scallop.position.z - star.position.z) >
    Math.hypot(start.x - star.position.x, start.z - star.position.z) + .8, 'it ends up further from the star');
  const moving = steps.filter((speed) => speed > 0);
  const fast = Math.max(...moving), slow = Math.min(...moving.slice(3, -3));
  assert.ok(fast > slow * 1.8, 'swimming in spurts, one per clap');
  assert.ok(modes.includes('rest'), 'and rests after, with the mantle still moving');
});

test('the nerite has a low zebra shell over a wide aperture, with the operculum on its foot', async () => {
  const { THREE, animate, animals: [snail], dispose } = await tank({ nerite: 1 });
  try {
    animate(0, 0, 1);
    const shell = snail.children.find((mesh) => mesh.isMesh && mesh.geometry.type === 'BufferGeometry');
    shell.geometry.computeBoundingBox();
    const size = shell.geometry.boundingBox.getSize(new THREE.Vector3());
    // Not a ball: a low dome, wider than it is tall.
    assert.ok(size.y < size.x * .45 && size.y < size.z * .5, `a low dome (${size.toArray().map((v) => v.toFixed(2))})`);
    assert.ok(shell.geometry.boundingBox.min.y > -.01, 'its aperture sits flat on the foot');
    assert.ok(snail.children.some((mesh) => mesh.isMesh && mesh.position.x < -.25 && mesh.position.y > .05), 'operculum at the back');
  } finally {
    dispose();
  }
});

// The nerite grazes on rocks and wood, never on the front glass: now and then it crawls up onto a low
// rock, rasps at the algae on its top a while and comes back down, and its foot stays on the bed or the
// stone, never turned to the pane.
test('a nerite crawls up onto a low rock to graze and comes back down, never onto the front glass', async () => {
  const [{ THREE, aquariumInvertebrateMotion, createFoodSimulation, seededRandom, floorAt },
    { aquariumObstacles }, { aquariumResources, placeInstances }] = await Promise.all([modules(),
    import('../src/renderer/aquarium-obstacles.mjs'), import('../src/renderer/aquarium-materials.mjs')]);
  const resources = aquariumResources(), obstacles = aquariumObstacles(), scene = new THREE.Scene();
  try {
    // Low flat rocks, 0.5 high and two wide, here and there on the bed, one close by the front glass.
    const box = resources.keep(new THREE.BoxGeometry(1, 1, 1)), stone = resources.keep(new THREE.MeshStandardMaterial());
    const rocks = [];
    for (const x of [-6, -1.5, 3]) for (const z of [-2, 3, 7.5]) rocks.push({ position: [x, floorAt(x, z) + .25, z], scale: [2, .5, 2] });
    obstacles.add(placeInstances(scene, box, stone, rocks));
    const onRock = (x, z) => rocks.some(({ position: [rx, , rz] }) => Math.abs(x - rx) < .9 && Math.abs(z - rz) < .9);
    const food = createFoodSimulation({ random: seededRandom(3), floor: floorAt });
    const motion = aquariumInvertebrateMotion(seededRandom(11), 14, [], food, { obstacles });
    const node = new THREE.Group();
    let grazing = 0;
    assert.ok(motion.add('nerite', node, (_time, _day, bite, mode) => {
      const { x, y, z } = node.position;
      if (bite && mode === 'rest' && y - floorAt(x, z) > .4 && onRock(x, z)) grazing++;
    }, null, 1, 6));
    const previous = node.position.clone(), turned = node.quaternion.clone(), up = new THREE.Vector3();
    let highest = 0, back = false, jump = 0, spin = 0, steepest = 1, front = -Infinity;
    for (let frame = 0; frame < 30 * 200; frame++) {
      motion.animate(1 / 30, 1, []);
      jump = Math.max(jump, previous.distanceTo(node.position) * 30);
      spin = Math.max(spin, turned.angleTo(node.quaternion) * 30);
      const lift = node.position.y - floorAt(node.position.x, node.position.z);
      highest = Math.max(highest, lift);
      if (highest > .4 && lift < .05) back = true;
      up.set(0, 1, 0).applyQuaternion(node.quaternion);
      steepest = Math.min(steepest, up.y);
      front = Math.max(front, node.position.z);
      previous.copy(node.position);
      turned.copy(node.quaternion);
    }
    assert.ok(highest > .4 && highest < .7, `it crawls up onto a rock (${highest.toFixed(2)} over the bed)`);
    assert.ok(grazing > 30 * 4, `and grazes on its top (${(grazing / 30).toFixed(1)} s)`);
    assert.ok(back, 'then comes back down to the sand');
    assert.ok(steepest > .3, `its foot never turns to the glass (${steepest.toFixed(2)} up)`);
    assert.ok(front < 9, `nor does it go to the pane (${front.toFixed(2)})`);
    assert.ok(jump < 1.2, `without a jump (${jump.toFixed(2)})`);
    assert.ok(spin < 4, `or a sudden turn (${spin.toFixed(2)})`);
  } finally {
    scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); });
    resources.dispose();
  }
});

test('a nerite grazes on the driftwood', async () => {
  const { THREE, aquariumInvertebrateMotion, createFoodSimulation, seededRandom, floorAt } = await modules();
  const food = createFoodSimulation({ random: seededRandom(3), floor: floorAt });
  const wood = new THREE.Group();
  wood.userData.decoration = 'driftwood';
  wood.position.set(-3, 0, 2);
  const motion = aquariumInvertebrateMotion(seededRandom(23), 14, [], food, { shelters: [wood] });
  const node = new THREE.Group();
  let grazing = 0;
  assert.ok(motion.add('nerite', node, (_time, _day, bite, mode) => {
    if (bite && mode !== 'feed' && Math.hypot(node.position.x - wood.position.x, node.position.z - wood.position.z) < 2.6) grazing++;
  }, null, -1, 2));
  for (let frame = 0; frame < 30 * 200; frame++) motion.animate(1 / 30, 1, []);
  assert.ok(grazing > 30 * 6, `it browses by the wood (${grazing})`);
});

test('a fighting conch goes in vaults, kicking up sand with each, and sifts the sand at rest', async () => {
  const { THREE, aquariumInvertebrateMotion, createFoodSimulation, seededRandom, floorAt } = await modules();
  const food = createFoodSimulation({ random: seededRandom(3), floor: floorAt });
  const puffs = [];
  const motion = aquariumInvertebrateMotion(seededRandom(5), 14, [], food, { puff: (x, z, size) => puffs.push({ x, z, size, at: clock }) });
  let clock = 0;
  const node = new THREE.Group(), modes = [];
  assert.ok(motion.add('conch', node, (_time, _day, _bite, mode) => modes.push(mode), null, 0, 2));
  const speeds = [], previous = node.position.clone();
  for (let frame = 0; frame < 30 * 60; frame++) {
    clock += 1 / 30;
    motion.animate(1 / 30, 1, []);
    if (['roam', 'feed', 'retreat'].includes(modes.at(-1)) && frame > 30) speeds.push(previous.distanceTo(node.position) * 30);
    previous.copy(node.position);
  }
  speeds.sort((a, b) => a - b);
  const slow = speeds[Math.floor(speeds.length * .1)], fast = speeds[Math.floor(speeds.length * .9)];
  assert.ok(fast > slow * 4, `in vaults (${slow.toFixed(2)} to ${fast.toFixed(2)})`);
  assert.ok(slow > .02, 'never quite halting between them');
  assert.ok(puffs.length > 20, `sand kicked up and sifted (${puffs.length})`);
});

test('a tiger cowrie draws its mantle over its shell at night and pulls it in when touched', async () => {
  const { animate, animals: [snail], dispose } = await tank({ cowrie: 1 });
  try {
    const cover = snail.children.find((mesh) => mesh.userData.cover).userData.cover;
    let time = 0;
    const run = (seconds, day) => { for (const end = time + seconds; time < end; time += 1 / 30) animate(time, 1 / 30, day); };
    run(20, 1);
    assert.ok(cover.value < .45, `by day the mantle covers little of the shell (${cover.value.toFixed(2)})`);
    run(30, 0);
    assert.ok(cover.value > .85, `by night it covers it all (${cover.value.toFixed(2)})`);
    animate.startle(snail.position.x + .4, snail.position.z);
    run(1, 0);
    assert.ok(cover.value < .6, `a touch pulls it in (${cover.value.toFixed(2)})`);
  } finally {
    dispose();
  }
});

test('the octopus keeps to its den by day and roams at night, taking on the colour of the ground when it settles', async () => {
  const { THREE, aquariumInvertebrateMotion, createFoodSimulation, seededRandom, floorAt } = await modules();
  const near = [];
  for (const day of [1, 0]) {
    let home = 0, frames = 0;
    for (const seed of [3, 7, 19]) {
      const jar = new THREE.Group();
      jar.userData.decoration = 'jar';
      jar.position.set(-2, 0, 1);
      const food = createFoodSimulation({ random: seededRandom(3), floor: floorAt });
      const motion = aquariumInvertebrateMotion(seededRandom(seed), 14, [], food, { shelters: [jar] });
      const node = new THREE.Group();
      motion.add('octopus', node, () => {}, null, 2, 1);
      for (let frame = 0; frame < 30 * 120; frame++) {
        motion.animate(1 / 30, day, []);
        if (frame < 30 * 20) continue;
        frames++;
        if (Math.hypot(node.position.x - jar.position.x, node.position.z - jar.position.z) < 2.6) home++;
      }
    }
    near.push(home / frames);
  }
  assert.ok(near[0] > near[1] + .1, `by its den more by day than at night (${near.map((n) => n.toFixed(2))})`);

  const { animate, animals: [octopus], dispose } = await tank({ octopus: 1 });
  try {
    const eye = octopus.children.filter((mesh) => mesh.isMesh && mesh.scale.y < .02);
    assert.ok(eye.length === 2 && eye.every((pupil) => pupil.scale.x > pupil.scale.y * 3), 'horizontal pupils');
    let time = 0, settled = 0, moving = 1;
    for (; time < 90; time += 1 / 30) {
      animate(time, 1 / 30, 1);
      settled = Math.max(settled, octopus.userData.skin.camo.value);
      moving = Math.min(moving, octopus.userData.skin.camo.value);
    }
    assert.ok(settled > .7 && moving < .3, `colour of the ground at rest, its own on the move (${moving.toFixed(2)} to ${settled.toFixed(2)})`);
  } finally {
    dispose();
  }
});

test('a cuttlefish settles on the sand to rest, with a W pupil and a frill all along its mantle', async () => {
  const { animate, animals: [cuttlefish], floorAt, dispose } = await tank({ cuttlefish: 1 });
  try {
    const frills = cuttlefish.children.filter((mesh) => mesh.isMesh && mesh.geometry.type === 'BufferGeometry' && mesh.geometry.attributes.uv);
    assert.equal(frills.length, 2, 'a fin frill down each side');
    for (const frill of frills) {
      frill.geometry.computeBoundingBox();
      assert.ok(frill.geometry.boundingBox.getSize(new (await import('three')).Vector3()).x > 1.2, 'the whole length of the mantle');
    }
    assert.equal(cuttlefish.children.filter((mesh) => mesh.geometry?.type === 'ExtrudeGeometry').length, 2, 'W-shaped pupils');
    let time = 0, lowest = Infinity, camo = 0;
    for (; time < 150; time += 1 / 30) {
      animate(time, 1 / 30, 1);
      lowest = Math.min(lowest, cuttlefish.position.y - floorAt(cuttlefish.position.x, cuttlefish.position.z));
      camo = Math.max(camo, cuttlefish.userData.skin.camo.value);
    }
    assert.ok(lowest < .12, `down on the sand (${lowest.toFixed(2)})`);
    assert.ok(camo > .6, 'taking on its colours');
  } finally {
    dispose();
  }
});

test('blue mussels grow in clumps of different sizes and gape wider in a stronger current', async () => {
  const { THREE, makeInhabitants, createFoodSimulation, aquariumResources, seededRandom, floorAt } = await modules();
  const gape = async (flow) => {
    const scene = new THREE.Scene(), resources = aquariumResources();
    try {
      const food = createFoodSimulation({ random: seededRandom(5), floor: floorAt });
      const animate = makeInhabitants(scene, resources, { tankFlow: { value: flow } }, normalizeAquarium({ stock: { mussel: 1 } }),
        seededRandom(41), 10, [], food, {});
      const clump = scene.children.find((node) => node.isGroup);
      const mussels = clump.children.filter((child) => child.isGroup);
      let open = 0, frames = 0;
      for (let time = 0; time < 20; time += 1 / 30, frames++) {
        animate(time, 1 / 30, 1);
        open += mussels.reduce((sum, mussel) => sum + mussel.children.find((part) => part.isGroup).rotation.z, 0) / mussels.length;
      }
      return { mussels, open: open / frames };
    } finally {
      scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); });
      resources.dispose();
    }
  };
  const calm = await gape(.21), strong = await gape(1.48);
  assert.ok(calm.mussels.length >= 3, 'a clump of mussels');
  const sizes = calm.mussels.map((mussel) => mussel.scale.x);
  assert.ok(Math.max(...sizes) - Math.min(...sizes) > .1, 'each a different size');
  assert.ok(strong.open > calm.open * 1.3, `wider in a stronger current (${calm.open.toFixed(3)}, ${strong.open.toFixed(3)})`);
});

test('rock oysters are cemented on top of the rocks, each with its own irregular valves', async () => {
  const [THREE, { makeInhabitants }, { createFoodSimulation }, { aquariumResources, seededRandom, placeMesh }, { floorAt },
    { aquariumObstacles }] = await Promise.all([
    import('../node_modules/three/build/three.module.js'),
    import('../src/renderer/aquarium-inhabitants.mjs'),
    import('../src/renderer/aquarium-feeding.mjs'),
    import('../src/renderer/aquarium-materials.mjs'),
    import('../src/renderer/aquarium-habitat.mjs'),
    import('../src/renderer/aquarium-obstacles.mjs'),
  ]);
  const scene = new THREE.Scene(), resources = aquariumResources(), obstacles = aquariumObstacles();
  try {
    const rock = placeMesh(scene, resources.keep(new THREE.BoxGeometry(2.4, 1.2, 2)), resources.keep(new THREE.MeshStandardMaterial()), 0, .4, 1);
    obstacles.add(rock);
    const food = createFoodSimulation({ random: seededRandom(5), floor: floorAt });
    makeInhabitants(scene, resources, {}, normalizeAquarium({ stock: { oyster: 2 } }), seededRandom(41), 10,
      [{ x: 0, z: 1, size: 1.2 }], food, { obstacles });
    const oysters = scene.children.filter((node) => node.isGroup);
    assert.equal(oysters.length, 2);
    for (const oyster of oysters) {
      assert.ok(oyster.position.y > .95 && oyster.position.y < 1.2, `on top of the rock (${oyster.position.y.toFixed(2)})`);
      const centre = oyster.position.clone();
      centre.y += .2 * oyster.scale.x;
      assert.ok(obstacles.clear(centre, centre, .3 * oyster.scale.x, .2 * oyster.scale.x), 'and not inside it');
    }
    const outline = (oyster) => {
      let valve;
      oyster.traverse((mesh) => { if (!valve && mesh.isMesh) valve = mesh; });
      return valve.geometry.attributes.position.array.slice(-120).join();
    };
    assert.notEqual(outline(oysters[0]), outline(oysters[1]), 'each oyster is its own shape');
  } finally {
    scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); });
    resources.dispose();
  }
});

test('a feather star spreads its arms wider in a stronger current and now and then swims off, beating them', async () => {
  const { THREE, makeInhabitants, createFoodSimulation, aquariumResources, seededRandom, floorAt, aquariumInvertebrateMotion } = await modules();
  const spread = async (flow) => {
    const scene = new THREE.Scene(), resources = aquariumResources();
    try {
      const animate = makeInhabitants(scene, resources, { tankFlow: { value: flow } }, normalizeAquarium({ stock: { featherStar: 1 } }),
        seededRandom(41), 10, [], createFoodSimulation({ random: seededRandom(5), floor: floorAt }), {});
      const star = scene.children.find((node) => node.isGroup);
      let most = 0;
      for (let time = 0; time < 20; time += 1 / 30) {
        animate(time, 1 / 30, 1);
        most = Math.max(most, star.userData.crown.spread.value);
      }
      const colours = new Set();
      star.traverse((mesh) => {
        if (!mesh.isInstancedMesh) return;
        const colour = new THREE.Color();
        for (let i = 0; i < mesh.count; i++) colours.add(mesh.getColorAt(i, colour).getHexString());
      });
      return { most, colours };
    } finally {
      scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); });
      resources.dispose();
    }
  };
  const calm = await spread(.21), strong = await spread(1.48);
  assert.ok(strong.most > calm.most + .2, `the arms open wider in a strong current (${calm.most.toFixed(2)}, ${strong.most.toFixed(2)})`);
  assert.ok(calm.colours.size >= 4, 'red-brown arms with orange and yellow pinnules');

  const food = createFoodSimulation({ random: seededRandom(3), floor: floorAt });
  const motion = aquariumInvertebrateMotion(seededRandom(9), 14, [], food, {});
  const node = new THREE.Group(), modes = [];
  motion.add('featherStar', node, (_time, _day, _bite, mode) => modes.push(mode), null, 0, 2);
  let highest = 0, swum = 0, jump = 0;
  const previous = node.position.clone();
  for (let frame = 0; frame < 30 * 120; frame++) {
    motion.animate(1 / 30, 1, []);
    if (modes.at(-1) === 'swim') {
      swum += previous.distanceTo(node.position);
      highest = Math.max(highest, node.position.y - floorAt(node.position.x, node.position.z));
    }
    jump = Math.max(jump, previous.distanceTo(node.position) * 30);
    previous.copy(node.position);
  }
  assert.ok(swum > 2, `it swims a few metres (${swum.toFixed(2)})`);
  assert.ok(highest > .6, `up off the bed (${highest.toFixed(2)})`);
  assert.ok(jump < 1.5, `without a jump (${jump.toFixed(2)})`);
});
