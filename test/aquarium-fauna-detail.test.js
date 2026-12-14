'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { normalizeAquarium } = require('../src/shared/aquarium');

const INVERTEBRATES = ['cleaner', 'cherry', 'blueShrimp', 'pistol', 'lobster', 'crayfish', 'hermit', 'kelpCrab', 'porcelain', 'emerald',
  'pomPom', 'star', 'urchin', 'nerite', 'turbo', 'conch', 'cowrie', 'nudibranch', 'clam', 'scallop', 'octopus', 'cuttlefish', 'cucumber',
  'featherStar', 'mussel', 'oyster', 'jelly'];
const TURTLES = ['greenTurtle', 'hawksbill'];
const QUALITIES = ['eco', 'balanced', 'high'];

async function modules() {
  const [THREE, { makeInhabitants }, { makeTurtles }, { createFoodSimulation }, { aquariumResources, seededRandom }, { floorAt },
    crustaceans] = await Promise.all([
    import('three'), import('../src/renderer/aquarium-inhabitants.mjs'), import('../src/renderer/aquarium-turtles.mjs'),
    import('../src/renderer/aquarium-feeding.mjs'), import('../src/renderer/aquarium-materials.mjs'), import('../src/renderer/aquarium-habitat.mjs'),
    import('../src/renderer/aquarium-crustaceans.mjs')]);
  return { THREE, makeInhabitants, makeTurtles, createFoodSimulation, aquariumResources, seededRandom, floorAt, ...crustaceans };
}

// One tank of the given stock at a quality: its scene, its animal nodes and a way to free it.
async function tank(stock, quality, seed = 41) {
  const lib = await modules();
  const { THREE, makeInhabitants, makeTurtles, createFoodSimulation, aquariumResources, seededRandom, floorAt } = lib;
  const scene = new THREE.Scene(), resources = aquariumResources();
  const settings = normalizeAquarium({ quality, turtleVisits: 'resident', stock });
  const food = createFoodSimulation({ random: seededRandom(5), floor: floorAt });
  const swim = makeTurtles(scene, resources, { tankTime: { value: 0 } }, settings, seededRandom(3), (z) => 9 * (1 - z / 17.5), { waterline: 7.25 });
  swim(0, 1);
  const animate = makeInhabitants(scene, resources, { tankFlow: { value: .74 } }, settings, seededRandom(seed), 10, [], food, {});
  animate(1, 1 / 30, 1);
  return { ...lib, scene, animate, nodes: scene.children.filter((node) => node.isGroup),
    dispose() { scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); }); resources.dispose(); } };
}


// Compare model-space surfaces. Ignore colours, labels, world placement and the swimming pose.
test('each aquarium resident has distinct geometry at every quality', async () => {
  const { createHash } = require('node:crypto');
  const { fishSpecimen, FISH_IDS } = await import('../src/renderer/aquarium-fish.mjs');
  const { makeRays } = await import('../src/renderer/aquarium-ray.mjs');
  const { THREE, aquariumResources, seededRandom } = await modules();
  for (const quality of QUALITIES) {
    const seen = new Map(), checked = [];
    function record(id, node) {
      const meshes = [];
      node.traverse(part => {
        if (!part.isMesh) return;
        const hash = createHash('sha256');
        hash.update(part.geometry.attributes.position.array);
        if (part.geometry.index) hash.update(part.geometry.index.array);
        if (part !== node) hash.update(JSON.stringify([part.position, part.scale]));
        if (part.isInstancedMesh) hash.update(part.instanceMatrix.array.subarray(0, part.count * 16));
        meshes.push(hash.digest('hex'));
      });
      assert.ok(meshes.length, id);
      const signature = meshes.sort().join(',');
      assert.ok(!seen.has(signature), `${quality}: ${id} shares geometry with ${seen.get(signature)}`);
      seen.set(signature, id);
      checked.push(id);
    }
    const resources = aquariumResources(), uniforms = { tankTime: { value: 0 } };
    try {
      for (const id of FISH_IDS) record(id, fishSpecimen(resources, uniforms, id, quality));
      const [ray] = makeRays(new THREE.Scene(), resources, uniforms, seededRandom(3), 1, quality);
      record('ray', ray.node);
    } finally {
      resources.dispose();
    }
    for (const id of [...INVERTEBRATES, ...TURTLES]) {
      const world = await tank({ [id]: 1 }, quality);
      try {
        record(id, world.nodes[0]);
      } finally {
        world.dispose();
      }
    }
    assert.deepEqual(checked.sort(), Object.keys(normalizeAquarium({}).stock).sort());
  }
});

// The triangles an animal draws (each instance counted) and the instances of its repeated small parts.
function measure(node) {
  let triangles = 0, instances = 0;
  node.traverse((part) => {
    if (!part.isMesh) return;
    const corners = part.geometry.index ? part.geometry.index.count : part.geometry.attributes.position.count;
    triangles += corners / 3 * (part.isInstancedMesh ? part.count : 1);
    if (part.isInstancedMesh) instances += part.count;
  });
  return { triangles, instances };
}

test('every invertebrate and turtle is built with fewer triangles at Eco and more at High than at Balanced', async () => {
  const sizes = {};
  for (const quality of QUALITIES) {
    for (const id of [...INVERTEBRATES, ...TURTLES]) {
      const world = await tank({ [id]: 1 }, quality);
      try {
        assert.ok(world.nodes.length >= 1, `a ${id} at ${quality}`);
        (sizes[id] ??= {})[quality] = measure(world.nodes[0]);
      } finally {
        world.dispose();
      }
    }
  }
  for (const [id, { eco, balanced, high }] of Object.entries(sizes)) {
    assert.ok(eco.triangles < balanced.triangles * .8, `${id} is lighter at Eco (${eco.triangles} of ${balanced.triangles})`);
    assert.ok(high.triangles > balanced.triangles, `${id} is finer at High (${high.triangles} of ${balanced.triangles})`);
    assert.ok(eco.instances <= balanced.instances && high.instances >= balanced.instances, `${id} repeats its small parts by quality`);
  }
});

test('the small repeated parts are counted out for each quality', async () => {
  const count = async (id, quality, pick) => {
    const world = await tank({ [id]: 1 }, quality);
    try {
      const found = [];
      world.nodes[0].traverse((part) => { if (pick(part)) found.push(part); });
      return found;
    } finally {
      world.dispose();
    }
  };
  const instances = (list) => list.reduce((sum, part) => sum + part.count, 0);
  const expected = {
    urchin: [[70, 117, 158], (part) => part.isInstancedMesh],
    featherStar: [[264, 396, 528], (part) => part.isInstancedMesh],
    cucumber: [[38, 64, 86], (part) => part.isInstancedMesh],
    // The suckers: two rows down eight arms.
    octopus: [[80, 144, 192], (part) => part.isInstancedMesh],
    scallop: [[36, 56, 76], (part) => part.isInstancedMesh],
  };
  for (const [id, [counts, pick]] of Object.entries(expected)) {
    for (const [index, quality] of QUALITIES.entries()) {
      assert.equal(instances(await count(id, quality, pick)), counts[index], `${id} at ${quality}`);
    }
  }
  for (const [index, quality] of QUALITIES.entries()) {
    const fringe = await count('jelly', quality, (part) => part.isLineSegments);
    assert.equal(fringe[0].geometry.attributes.position.count / 2, [72, 120, 162][index], `the jelly's fringe at ${quality}`);
    const legs = await count('kelpCrab', quality, (part) => part.isInstancedMesh);
    assert.equal(legs[0].count, 4 * 2 * [2, 3, 3][index], `the kelp crab's leg segments at ${quality}`);
    const pompom = await count('pomPom', quality, (part) => part.isInstancedMesh && part.geometry.type === 'ConeGeometry');
    const tentacles = [16, 26, 35][index];
    assert.deepEqual(pompom.map((part) => part.count), [tentacles, tentacles], `the pom-pom crab's anemones at ${quality}`);
  }
});

test('the quality never moves an animal: the shared dice are thrown alike at every level', async () => {
  const stock = { star: 2, urchin: 2, pomPom: 1, hermit: 2, scallop: 1, cucumber: 1, octopus: 1, mussel: 2, jelly: 2, nerite: 2, clam: 1 };
  const places = {};
  for (const quality of QUALITIES) {
    const world = await tank(stock, quality, 7);
    try {
      places[quality] = world.nodes.map((node) => node.position.clone());
    } finally {
      world.dispose();
    }
  }
  for (const quality of ['eco', 'high']) {
    assert.equal(places[quality].length, places.balanced.length, `as many animals and shells at ${quality}`);
    for (const [i, place] of places[quality].entries()) {
      const balanced = places.balanced[i];
      assert.ok(place.x === balanced.x && place.z === balanced.z, `the same place across the bed at ${quality}`);
      // A loose shell rests its lowest point on the sand, which a coarser or finer shell finds a hair higher or lower.
      assert.ok(Math.abs(place.y - balanced.y) < .01, `and nearly the same height at ${quality}`);
    }
  }
});

test('at Eco the crustaceans keep the shapes that tell the look-alike pairs apart', async () => {
  const { THREE, crustaceanSpecimen, aquariumResources } = await modules();
  const resources = aquariumResources();
  try {
    const outline = (id) => {
      const { node } = crustaceanSpecimen(resources, {}, id, () => .5, 'eco');
      node.updateMatrixWorld(true);
      const all = [], matrix = new THREE.Matrix4(), instance = new THREE.Matrix4(), point = new THREE.Vector3();
      node.traverse((mesh) => {
        if (!mesh.isMesh) return;
        const position = mesh.geometry.attributes.position;
        for (let k = 0; k < (mesh.isInstancedMesh ? mesh.count : 1); k++) {
          matrix.copy(mesh.matrixWorld);
          if (mesh.isInstancedMesh) matrix.multiply(mesh.getMatrixAt(k, instance) ?? instance);
          for (let i = 0; i < position.count; i++) all.push(point.fromBufferAttribute(position, i).applyMatrix4(matrix).clone());
        }
      });
      const box = new THREE.Box3().setFromPoints(all), size = box.getSize(new THREE.Vector3());
      const side = new Array(12).fill(0), top = new Array(12).fill(0);
      for (const p of all) {
        const slice = Math.min(11, Math.floor((p.x - box.min.x) / size.x * 12));
        side[slice] = Math.max(side[slice], p.y / size.x);
        top[slice] = Math.max(top[slice], Math.abs(p.z) / size.x);
      }
      return { size: size.toArray(), outline: [...side, ...top] };
    };
    for (const [a, b] of [['cherry', 'blueShrimp'], ['lobster', 'crayfish'], ['kelpCrab', 'emerald'], ['porcelain', 'pomPom']]) {
      const first = outline(a), second = outline(b);
      const size = Math.max(...first.size.map((value, i) => Math.abs(value - second.size[i]) / Math.max(value, second.size[i])));
      const shape = first.outline.reduce((sum, value, i) => sum + Math.abs(value - second.outline[i]), 0) / first.outline.length;
      assert.ok(size > .2 && shape > .05, `${a} and ${b} look alike at Eco (size ${size.toFixed(3)}, outline ${shape.toFixed(3)})`);
    }
  } finally {
    resources.dispose();
  }
});
