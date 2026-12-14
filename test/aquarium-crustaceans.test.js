'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

async function modules() {
  const [THREE, crustaceans, { aquariumResources }] = await Promise.all([import('three'),
    import('../src/renderer/aquarium-crustaceans.mjs'), import('../src/renderer/aquarium-materials.mjs')]);
  return { THREE, ...crustaceans, aquariumResources };
}

// Every vertex of every mesh of a posed animal, in the animal's own frame.
function points(THREE, node) {
  node.updateMatrixWorld(true);
  const out = [], matrix = new THREE.Matrix4(), instance = new THREE.Matrix4(), point = new THREE.Vector3();
  node.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const position = mesh.geometry.attributes.position;
    for (let k = 0; k < (mesh.isInstancedMesh ? mesh.count : 1); k++) {
      matrix.copy(mesh.matrixWorld);
      if (mesh.isInstancedMesh) matrix.multiply(mesh.getMatrixAt(k, instance) ?? instance);
      for (let i = 0; i < position.count; i++) out.push(point.fromBufferAttribute(position, i).applyMatrix4(matrix).clone());
    }
  });
  return out;
}

// The size of the animal and its outline seen from the side and from above, in twelve slices nose to tail.
function signature(THREE, node) {
  const all = points(THREE, node), box = new THREE.Box3().setFromPoints(all), size = box.getSize(new THREE.Vector3());
  const side = new Array(12).fill(0), top = new Array(12).fill(0);
  for (const p of all) {
    assert.ok(Number.isFinite(p.x + p.y + p.z));
    const slice = Math.min(11, Math.floor((p.x - box.min.x) / size.x * 12));
    side[slice] = Math.max(side[slice], p.y / size.x);
    top[slice] = Math.max(top[slice], Math.abs(p.z) / size.x);
  }
  return { size: size.toArray(), outline: [...side, ...top], floor: box.min.y };
}

test('no two crustaceans share a shape, and the four look-alike pairs differ clearly in size and outline', async () => {
  const { THREE, CRUSTACEANS, crustaceanSpecimen, aquariumResources } = await modules();
  const resources = aquariumResources();
  try {
    const shapes = Object.fromEntries(Object.keys(CRUSTACEANS).map((id) => [id, signature(THREE, crustaceanSpecimen(resources, {}, id).node)]));
    const compare = (a, b) => ({
      size: Math.max(...a.size.map((value, i) => Math.abs(value - b.size[i]) / Math.max(value, b.size[i]))),
      outline: a.outline.reduce((sum, value, i) => sum + Math.abs(value - b.outline[i]), 0) / a.outline.length,
    });
    const ids = Object.keys(shapes);
    for (const [i, a] of ids.entries()) {
      assert.ok(shapes[a].floor > -.05, `${a} stands on the sand`);
      for (const b of ids.slice(i + 1)) {
        const { size, outline } = compare(shapes[a], shapes[b]);
        assert.ok(size > .15 || outline > .05, `${a} and ${b} share a shape (size ${size.toFixed(3)}, outline ${outline.toFixed(3)})`);
      }
    }
    for (const [a, b] of [['cherry', 'blueShrimp'], ['lobster', 'crayfish'], ['kelpCrab', 'emerald'], ['porcelain', 'pomPom']]) {
      const { size, outline } = compare(shapes[a], shapes[b]);
      assert.ok(size > .2 && outline > .05, `${a} and ${b} still look alike (size ${size.toFixed(3)}, outline ${outline.toFixed(3)})`);
    }
    // The cherry shrimp is the smaller and arched one, the blue velvet shrimp the longer with a long rostrum.
    assert.ok(shapes.cherry.size[0] < shapes.blueShrimp.size[0] * .8);
    assert.ok(Math.max(...shapes.cherry.outline.slice(0, 12)) > Math.max(...shapes.blueShrimp.outline.slice(0, 12)) * 1.2);
  } finally {
    resources.dispose();
  }
});

test('each crustacean wears its own livery and claws, legs and antennae of its species', async () => {
  const { THREE, CRUSTACEANS, crustaceanSpecimen, aquariumResources } = await modules();
  const resources = aquariumResources();
  try {
    const liveries = new Set();
    for (const [id, spec] of Object.entries(CRUSTACEANS)) {
      const key = `${spec.pattern}/${spec.colors.join()}`;
      assert.ok(!liveries.has(key), `${id} shares its livery`);
      liveries.add(key);
    }
    for (const [a, b] of [['cherry', 'blueShrimp'], ['lobster', 'crayfish'], ['kelpCrab', 'emerald'], ['porcelain', 'pomPom']]) {
      assert.notEqual(CRUSTACEANS[a].pattern, CRUSTACEANS[b].pattern, `${a} and ${b} are told apart by their markings too`);
    }
    // A lobster has no great claws but thick antennae; the crayfish broad claws; the pistol shrimp one huge snapper.
    assert.ok(!CRUSTACEANS.lobster.claws && CRUSTACEANS.lobster.whips.base > .03);
    assert.ok(CRUSTACEANS.crayfish.claws.broad);
    assert.ok(CRUSTACEANS.pistol.claws.big / CRUSTACEANS.pistol.claws.small > 1.5);
    assert.ok(CRUSTACEANS.hermit.claws.big > CRUSTACEANS.hermit.claws.small);
    assert.ok(CRUSTACEANS.kelpCrab.legs.reach > CRUSTACEANS.emerald.legs.reach * 1.6, 'the kelp crab walks on long spider legs');
    assert.ok(CRUSTACEANS.emerald.carapace.width > CRUSTACEANS.kelpCrab.carapace.width * 1.3, 'the emerald crab is broader');
    assert.ok(CRUSTACEANS.cleaner.antennae[0].length > 1.2, 'the cleaner shrimp waves very long white antennae');
    // The pom-pom crab holds an anemone in each claw; the porcelain crab has fans at its mouth.
    const pompom = crustaceanSpecimen(resources, {}, 'pomPom').node, porcelain = crustaceanSpecimen(resources, {}, 'porcelain').node;
    let tentacles = 0, fanRays = 0;
    pompom.traverse((node) => { if (node.isInstancedMesh && node.count === 26) tentacles++; });
    porcelain.traverse((node) => { if (node.isInstancedMesh && node.count === 9) fanRays++; });
    assert.equal(tentacles, 2);
    assert.equal(fanRays, 2);
    // Three shell forms for the hermit crab, each a closed spiral.
    const { shellGeometry, SHELL_FORMS } = await import('../src/renderer/aquarium-crustaceans.mjs');
    const heights = Object.keys(SHELL_FORMS).map((form) => {
      const geometry = shellGeometry(form);
      assert.ok([...geometry.attributes.position.array].every(Number.isFinite));
      const height = geometry.boundingBox.max.y - geometry.boundingBox.min.y;
      geometry.dispose();
      return height;
    });
    assert.equal(new Set(heights.map((h) => h.toFixed(2))).size, 3, 'three distinct shell forms');
    assert.ok(THREE);
  } finally {
    resources.dispose();
  }
});

test('legs, claws and antennae change pose smoothly when a crustacean changes what it is doing', async () => {
  const { THREE, CRUSTACEANS, crustaceanSpecimen, aquariumResources } = await modules();
  const resources = aquariumResources();
  try {
    const modes = ['roam', 'display', 'retreat', 'rest', 'filter', 'dig', 'den', 'clean', 'inspect'];
    for (const id of Object.keys(CRUSTACEANS)) {
      const { node, pose } = crustaceanSpecimen(resources, {}, id);
      const moving = [];
      node.traverse((child) => { if (child.isGroup && child !== node) moving.push({ child, last: null }); });
      let time = 0;
      for (let frame = 0; frame < 1800; frame++) {
        // Very short frames at the changes show a snap: an eased part moves in proportion to the time step.
        const delta = [1 / 30, 1 / 60, 1 / 240][frame % 3];
        time += delta;
        pose(time, 1, frame % 400 > 300, modes[Math.floor(frame / 200) % modes.length], (Math.sin(frame * .01) + 1) / 2);
        for (const entry of moving) {
          const { rotation, scale } = entry.child;
          const now = [rotation.x, rotation.y, rotation.z, scale.x];
          if (entry.last) {
            const jump = Math.max(...now.map((value, i) => Math.abs(value - entry.last[i])));
            assert.ok(jump < 12 * delta + .002, `${id} snapped a part by ${jump.toFixed(3)} in ${(delta * 1000).toFixed(1)} ms at ${time.toFixed(2)}s`);
          }
          entry.last = now;
        }
      }
    }
    assert.ok(THREE);
  } finally {
    resources.dispose();
  }
});
