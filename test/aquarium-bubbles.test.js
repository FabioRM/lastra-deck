'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

// The water shader parts each column of bubbles round the swimmers nearest it. Each body reaches it as its
// middle and radius plus its spine, so the bubbles slide round a long fish from snout to tail instead of
// only round a ball at its centre; a fish far from every column is left out.
test('bubbles part round the whole body of a fish crossing their column', async () => {
  const THREE = await import('three');
  const { makeWaterParticles } = await import('../src/renderer/aquarium-water.mjs');
  const { aquariumResources, seededRandom } = await import('../src/renderer/aquarium-materials.mjs');
  const resources = aquariumResources(), scene = new THREE.Scene();
  try {
    const settings = { quality: 'eco', bubbles: true, bubbleDensity: 100, bubblePattern: 'vents' };
    const particles = makeWaterParticles(scene, resources, { tankTime: { value: 0 } }, seededRandom(3), settings, 10, [{ x: 2, z: -1 }], () => 0);
    const { tankBodies, tankSpines } = scene.children.find((node) => node.isPoints).material.uniforms;
    // A fish swimming towards the viewer (its own x along +z) straight through the column, and one far away.
    const crossing = new THREE.Object3D(), far = new THREE.Object3D();
    crossing.position.set(2, 3, -1);
    crossing.rotation.y = -Math.PI / 2;
    crossing.updateMatrix();
    far.position.set(-8, 3, 4);
    const fish = (half, shift = 0) => ({ contact: { half, shift } });
    particles.bodies(new Map([[crossing, fish([.7, .22, .18], .1)], [far, fish([.5, .2, .15])]]));
    const [body, other] = tankBodies.value, spine = tankSpines.value[0];
    assert.ok(Math.abs(body.w - .22) < 1e-9, 'the radius is the body\'s depth');
    assert.ok(new THREE.Vector3(body.x, body.y, body.z).distanceTo(new THREE.Vector3(2, 3, -.9)) < 1e-9, 'centred on its contact box');
    assert.ok(new THREE.Vector3(spine.x, spine.y, spine.z).distanceTo(new THREE.Vector3(0, 0, .48)) < 1e-9, 'with its spine along its length');
    assert.equal(other.w, 0, 'a fish far from every column is left out');

    const source = scene.children.find((node) => node.isPoints).material.vertexShader;
    assert.match(source, /uniform vec4 tankSpines\[12\]/);
    assert.match(source, /away-=spine\*clamp\(dot\(away,spine\)\/max\(dot\(spine,spine\),1e-6\),-1\.,1\.\)/);
  } finally {
    resources.dispose();
  }
});
