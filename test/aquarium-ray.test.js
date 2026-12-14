'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeAquarium } = require('../src/shared/aquarium');

test('the ray has a thin-edged disc, raised eyes with spiracles behind, and a striped tail with a spine', async () => {
  const [THREE, { makeRays, rayDiscGeometry }, { aquariumResources, seededRandom }] = await Promise.all([import('three'),
    import('../src/renderer/aquarium-ray.mjs'), import('../src/renderer/aquarium-materials.mjs')]);
  const scene = new THREE.Scene(), resources = aquariumResources();
  try {
    const disc = rayDiscGeometry();
    const position = disc.attributes.position, side = disc.attributes.raySide;
    let thickest = 0, rim = Infinity;
    const half = position.count / 2;
    for (let i = 0; i < half; i++) {
      assert.ok(Number.isFinite(position.getY(i)) && Number.isFinite(position.getY(i + half)));
      assert.equal(side.getX(i), 0);
      assert.equal(side.getX(i + half), 1);
      const thickness = position.getY(i) - position.getY(i + half);
      assert.ok(thickness >= 0, 'the belly lies under the back');
      thickest = Math.max(thickest, thickness);
      if (side.getY(i) > .95) rim = Math.min(rim, thickness);
    }
    assert.ok(thickest > .1 && rim < .02, `thick over the body (${thickest.toFixed(3)}), paper thin at the margin (${rim.toFixed(3)})`);
    disc.dispose();
    const [ray] = makeRays(scene, resources, {}, seededRandom(3), 1);
    assert.ok(ray.node.userData.swimStroke.isVector3, 'the stroke carries the bend of a turn');
    // Eyes stand above the back on their turrets, the spiracles open just behind them.
    const meshes = [];
    ray.node.traverse((node) => { if (node.isMesh) meshes.push(node); });
    const eyes = meshes.filter((mesh) => mesh.material.color?.getHexString() === 'd7b25c');
    const spiracles = meshes.filter((mesh) => mesh.material.color?.getHexString() === '2a1d12');
    assert.equal(eyes.length, 2);
    assert.equal(spiracles.length, 2);
    for (const eye of eyes) assert.ok(eye.position.y > .2, 'the eyes are raised');
    for (const hole of spiracles) assert.ok(hole.position.x < eyes[0].position.x && hole.position.y > .1, 'the spiracles lie behind the eyes');
    assert.ok(meshes.some((mesh) => mesh.geometry.type === 'ConeGeometry' && mesh.parent === ray.whip), 'a spine on the tail');
  } finally {
    resources.dispose();
  }
});

test('the ray banks into its turns and bends its disc, and buries itself in the sand when it settles', async () => {
  const [THREE, { makeFish }, { createFoodSimulation }, { aquariumResources, seededRandom }, { floorAt }] = await Promise.all([
    import('three'), import('../src/renderer/aquarium-fish.mjs'), import('../src/renderer/aquarium-feeding.mjs'),
    import('../src/renderer/aquarium-materials.mjs'), import('../src/renderer/aquarium-habitat.mjs')]);
  const scene = new THREE.Scene(), resources = aquariumResources();
  try {
    const swimmingContacts = new Map(), puffs = [];
    const settings = normalizeAquarium({ quality: 'eco', stock: { ray: 1 } });
    const swim = makeFish(scene, resources, {}, settings, seededRandom(8), 9, [], createFoodSimulation({ random: seededRandom(2), floor: floorAt }),
      { visibleWidth: (z) => 9 * (1 - z / 17.5), swimmingContacts, puff: (x, z, size) => puffs.push(size) });
    const [[node, ray]] = [...swimmingContacts];
    const body = node.children[0];
    let bent = 0, banked = 0, settled = 0, lowest = Infinity, leaving = 0, wasResting = false, restingFor = 0, flattest = 1;
    for (let tick = 0; tick < 240 * 40; tick++) {
      const before = puffs.length;
      swim(1 / 40, 1);
      bent = Math.max(bent, Math.abs(node.userData.swimStroke.z));
      banked = Math.max(banked, Math.abs(body.rotation.x));
      const stay = ray.activity;
      const resting = Boolean(stay?.until && (stay.kind === 'bury' || stay.kind === 'rest'));
      restingFor = resting ? restingFor + 1 / 40 : 0;
      if (restingFor > 3) {
        settled++;
        // The plane a tenth above the middle of the disc lies at the sand: eyes and spiracles stay out.
        node.updateMatrixWorld(true);
        const plane = body.localToWorld(new THREE.Vector3(0, .1, 0)).y - floorAt(node.position.x, node.position.z);
        lowest = Math.min(lowest, Math.abs(plane));
        // And it lies level on the sand, whatever the pitch of its swimming body.
        flattest = Math.min(flattest, new THREE.Vector3(0, 1, 0).applyQuaternion(body.getWorldQuaternion(new THREE.Quaternion())).y);
      }
      if (wasResting && !resting && puffs.length - before >= 4) leaving++;
      wasResting = resting;
    }
    assert.ok(bent > .05, `the disc bends in a turn (${bent.toFixed(3)})`);
    assert.ok(banked > .03, `and the body banks (${banked.toFixed(3)})`);
    assert.ok(settled > 0, 'the ray settles on the sand');
    assert.ok(lowest < .08, `half buried, its eyes out (${lowest.toFixed(3)} from the sand)`);
    assert.ok(flattest > .97, `lying level on the sand (${flattest.toFixed(3)})`);
    assert.ok(leaving >= 1, 'and it throws up a cloud of sand as it leaves');
  } finally {
    resources.dispose();
  }
});
