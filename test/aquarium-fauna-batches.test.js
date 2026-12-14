'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { normalizeAquarium } = require('../src/shared/aquarium');

async function modules() {
  const [THREE, { makeInhabitants }, { makeTurtles }, { createFoodSimulation }, { aquariumResources, seededRandom }, { floorAt }, batches] =
    await Promise.all([import('three'), import('../src/renderer/aquarium-inhabitants.mjs'), import('../src/renderer/aquarium-turtles.mjs'),
      import('../src/renderer/aquarium-feeding.mjs'), import('../src/renderer/aquarium-materials.mjs'), import('../src/renderer/aquarium-habitat.mjs'),
      import('../src/renderer/aquarium-batches.mjs')]);
  return { THREE, makeInhabitants, makeTurtles, createFoodSimulation, aquariumResources, seededRandom, floorAt, ...batches };
}

async function tank(stock, quality = 'balanced') {
  const lib = await modules();
  const { THREE, makeInhabitants, makeTurtles, createFoodSimulation, aquariumResources, seededRandom, floorAt } = lib;
  const scene = new THREE.Scene(), resources = aquariumResources();
  const settings = normalizeAquarium({ quality, turtleVisits: 'resident', stock });
  const uniforms = { tankTime: { value: 0 }, tankFlow: { value: .74 } };
  const swim = makeTurtles(scene, resources, uniforms, settings, seededRandom(3), (z) => 9 * (1 - z / 17.5), { waterline: 7.25 });
  const food = createFoodSimulation({ random: seededRandom(5), floor: floorAt });
  const animate = makeInhabitants(scene, resources, uniforms, settings, seededRandom(41), 10, [], food, {});
  let time = 0;
  const frame = (delta = 1 / 30) => {
    time += delta;
    swim(time, 1);
    animate(time, delta, 1);
  };
  frame();
  return { ...lib, scene, swim, animate, frame,
    commit() { swim.commit?.(); animate.commit(); },
    dispose() { scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); }); resources.dispose(); } };
}

// The draw calls of the main view: every mesh and line the tank's camera sees, its own and its ancestors'
// visibility on, on the layers the tank's camera looks at.
function drawCalls(THREE, scene, layers) {
  const camera = new THREE.Camera();
  for (const layer of layers) camera.layers.enable(layer);
  let calls = 0;
  const seen = (object) => { for (let node = object; node; node = node.parent) if (!node.visible) return false; return true; };
  scene.traverse((object) => {
    if ((object.isMesh || object.isLine) && seen(object) && object.layers.test(camera.layers) && (!object.isInstancedMesh || object.count)) calls++;
  });
  return calls;
}

// At most this many draw calls for three of a species (two where two is the most the tank takes), drawn in
// shared batches. Parts whose shaders work in the animal's own frame (stars, urchin spines, soft bodies, the
// feather star's crown, scallop tentacles, cephalopod skins) keep a call per animal.
const BOUNDS = { cleaner: 9, cherry: 15, blueShrimp: 9, pistol: 15, lobster: 9, crayfish: 10, hermit: 11, kelpCrab: 7, porcelain: 9,
  emerald: 7, pomPom: 8, star: 6, urchin: 4, nerite: 5, turbo: 4, conch: 7, cowrie: 7, nudibranch: 6, clam: 3, scallop: 11, octopus: 7,
  cuttlefish: 15, cucumber: 8, featherStar: 4, mussel: 2, oyster: 6, jelly: 8, greenTurtle: 8, hawksbill: 9 };

test('the parts the animals of a species share are drawn in a few batched calls, whatever their number', async () => {
  for (const [id, bound] of Object.entries(BOUNDS)) {
    const world = await tank({ [id]: 3 });
    try {
      const { THREE, scene, FAUNA_BATCH_LAYER } = world;
      const before = drawCalls(THREE, scene, [0, FAUNA_BATCH_LAYER]);
      world.commit();
      const after = drawCalls(THREE, scene, [0, FAUNA_BATCH_LAYER]);
      assert.ok(after <= bound, `${id}: ${after} draw calls, at most ${bound}`);
      assert.ok(after < before || before <= bound, `${id}: batching saves calls (${before} → ${after})`);
    } finally {
      world.dispose();
    }
  }
});

test('each batch draws its parts where the poses put them, and leaves out hidden animals', async () => {
  const world = await tank({ kelpCrab: 3, mussel: 3, jelly: 2 });
  try {
    const { THREE, scene, animate, frame } = world;
    world.commit();
    const batches = animate.batches.batches;
    assert.ok(batches.length > 5, `the crabs, mussels and jellies share batches (${batches.length})`);
    const instance = new THREE.Matrix4(), drawn = new THREE.Matrix4(), part = new THREE.Matrix4();
    const check = () => {
      for (let step = 0; step < 20; step++) frame();
      world.commit();
      scene.updateMatrixWorld(true);
      let compared = 0;
      for (const mesh of batches.filter((batch) => batch.isInstancedMesh)) {
        // The instances in order are the shown parts, and the instances of instanced parts, in order.
        const parts = [];
        scene.traverse((object) => {
          if (object.geometry === mesh.geometry && object.material === mesh.material && object !== mesh && object.layers.mask === 2) {
            let shown = true;
            for (let node = object; node; node = node.parent) if (!node.visible) shown = false;
            if (shown && (object.matrixWorld.determinant() < 0) === (mesh.scale.z < 0)) parts.push(object);
          }
        });
        let n = 0;
        for (const object of parts) {
          for (let k = 0; k < (object.isInstancedMesh ? object.count : 1); k++, n++) {
            part.copy(object.matrixWorld);
            if (object.isInstancedMesh) part.multiply(object.getMatrixAt(k, instance));
            drawn.multiplyMatrices(mesh.matrixWorld, mesh.getMatrixAt(n, instance));
            assert.ok(drawn.elements.every((value, i) => Math.abs(value - part.elements[i]) < 1e-5), `a ${mesh.name || 'part'} is drawn where it is posed`);
            compared++;
          }
        }
        assert.equal(mesh.count, n, 'as many instances as shown parts');
      }
      return compared;
    };
    assert.ok(check() > 50, 'the batched parts are compared');
    // A crab that walks out of sight leaves its batches.
    const crab = scene.children.find((node) => node.userData.species === 'kelpCrab');
    const legs = batches.find((batch) => batch.isInstancedMesh && batch.instanceMatrix.usage === THREE.DynamicDrawUsage && batch.count === 3 * 4 * 2 * 3);
    assert.ok(legs, 'the three crabs\' legs are one batch');
    crab.visible = false;
    world.commit();
    assert.equal(legs.count, 2 * 4 * 2 * 3, 'a hidden crab\'s legs are not drawn');
    crab.visible = true;
    world.commit();
    assert.equal(legs.count, 3 * 4 * 2 * 3, 'and are drawn again when it comes back');
  } finally {
    world.dispose();
  }
});

test('mirrored valves are drawn mirrored, and lines of a material are drawn as one set of segments', async () => {
  const world = await tank({ mussel: 3, cleaner: 2 });
  try {
    const { THREE, scene, animate } = world;
    world.commit();
    scene.updateMatrixWorld(true);
    const batches = animate.batches.batches;
    const mirrored = batches.filter((batch) => batch.isInstancedMesh && batch.matrixWorld.determinant() < 0);
    assert.ok(mirrored.length >= 1, 'the lower valves of the mussels are one mirrored batch');
    const instance = new THREE.Matrix4();
    for (const batch of mirrored) for (let i = 0; i < batch.count; i++) assert.ok(batch.getMatrixAt(i, instance).determinant() > 0);
    const lines = batches.filter((batch) => batch.isLineSegments);
    assert.equal(lines.length, 2, 'the two kinds of antennae of the cleaner shrimps');
    for (const line of lines) {
      assert.equal(line.geometry.drawRange.count, 2 * 2 * 16 * 2, 'two antennae a side on two shrimps, sixteen segments each');
      assert.ok(line.geometry.boundingSphere.radius > .3, 'its bounds follow the antennae');
    }
  } finally {
    world.dispose();
  }
});

test('the camera and the sun see the batches, the point lights\' shadows the parts they replace', async () => {
  const world = await tank({ octopus: 2, greenTurtle: 2 });
  try {
    const { THREE, scene, swim, animate, faunaBatchLayers, FAUNA_BATCH_LAYER, FAUNA_PART_LAYER } = world;
    const camera = new THREE.PerspectiveCamera(), glow = new THREE.PointLight();
    scene.add(glow);
    faunaBatchLayers(scene, camera);
    assert.ok(camera.layers.isEnabled(0) && camera.layers.isEnabled(FAUNA_BATCH_LAYER) && !camera.layers.isEnabled(FAUNA_PART_LAYER));
    assert.ok(glow.shadow.camera.layers.isEnabled(0) && glow.shadow.camera.layers.isEnabled(FAUNA_PART_LAYER)
      && !glow.shadow.camera.layers.isEnabled(FAUNA_BATCH_LAYER));
    world.commit();
    const batched = [...animate.batches.batches, ...swim.batches.batches];
    assert.ok(batched.length > 4);
    for (const batch of batched) assert.equal(batch.layers.mask, 1 << FAUNA_BATCH_LAYER);
    let parts = 0;
    scene.traverse((object) => { if (object.layers.mask === 1 << FAUNA_PART_LAYER) { parts++; assert.ok(object.visible, 'a replaced part stays visible to the point lights'); } });
    assert.ok(parts > 20, `the replaced parts move to their own layer (${parts})`);
  } finally {
    world.dispose();
  }
});
