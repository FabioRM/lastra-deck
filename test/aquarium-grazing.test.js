'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

// A grazing fish's bite and a browsing urchin's nibbles reach the plants' `tankBites` uniform; bites at
// food, a resting crab that is no grazer and an urchin on the move do not.
test('grazers\' bites are passed to the plants, food and other stays are not', async () => {
  const THREE = await import('three');
  const { biteUniform, makeGrazingBites, BITE_SLOTS } = await import('../src/renderer/aquarium-grazing.mjs');
  const uniform = biteUniform();
  const mesh = new THREE.Object3D();
  mesh.position.set(2, 1.5, -3);
  const fish = { behaviour: {}, heading: new THREE.Vector3(1, 0, 0), nose: .5, bite: 0, activity: { kind: 'graze', until: 9 } };
  const eater = { behaviour: {}, heading: new THREE.Vector3(0, 0, 1), nose: .5, bite: 0, activity: null };
  const eaterMesh = new THREE.Object3D();
  const node = (x) => { const object = new THREE.Object3D(); object.position.set(x, 0, 0); return object; };
  const urchin = { id: 'urchin', profile: {}, node: node(-4), bite: 3, piece: null, mode: 'rest', radius: .4, height: .2, bearing: 0, phase: 0 };
  const walker = { id: 'urchin', profile: {}, node: node(4), bite: 3, piece: null, mode: 'roam', radius: .4, height: .2, bearing: 0, phase: 0 };
  const crab = { id: 'hermit', profile: {}, node: node(6), bite: 3, piece: null, mode: 'rest', radius: .5, height: .3, bearing: 0, phase: 0 };
  const grazing = makeGrazingBites(uniform, new Map([[mesh, fish], [eaterMesh, eater]]), [urchin, walker, crab]);
  for (let frame = 0; frame <= 90; frame++) {
    const time = frame / 30;
    // The fish takes one bite at 0.5 s; the other fish bites at food at the same moment.
    if (frame === 15) fish.bite = eater.bite = .36;
    else { fish.bite = Math.max(0, fish.bite - 1 / 30); eater.bite = Math.max(0, eater.bite - 1 / 30); }
    grazing.update(time);
  }
  const fromFish = grazing.bites.filter(([x]) => x > 0);
  assert.equal(fromFish.length, 1, 'one bite from the grazing fish');
  assert.deepEqual(fromFish[0].slice(0, 3), [2.5, 1.5, -3], 'at its mouth');
  const fromUrchin = grazing.bites.filter(([x]) => x < 0);
  assert.ok(fromUrchin.length >= 2 && fromUrchin.length <= 4, `the urchin nibbles about once a second (${fromUrchin.length} in 3 s)`);
  assert.ok(fromUrchin.every(([x, y]) => Math.abs(x + 4 - .4 * .63) < 1e-9 && Math.abs(y - .2 * .58) < 1e-9), 'in front of it');
  assert.equal(grazing.total, fromFish.length + fromUrchin.length, 'nothing from food, a walking urchin or a crab');
  assert.equal(uniform.value.length, BITE_SLOTS);
  const latest = Math.max(...uniform.value.map((slot) => slot.w));
  assert.ok(latest > 2 && latest <= 3, 'the uniform holds the latest bites with their time');
});

// The swaying plants (algae, seagrass, kelp, anemone tentacles) bend at a bite, the corals and sponges
// withdraw their polyps; scenery without a bite uniform, such as the editor's portraits, is unchanged.
test('swaying plants, corals and sponges read the bites; the rest of the scenery does not', async () => {
  const THREE = await import('three');
  const { waterLit, aquariumResources } = await import('../src/renderer/aquarium-materials.mjs');
  const { biteUniform } = await import('../src/renderer/aquarium-grazing.mjs');
  const resources = aquariumResources();
  const compile = (uniforms, options) => {
    const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    waterLit(resources, uniforms, { color: '#fff' }, options).onBeforeCompile(shader);
    return shader;
  };
  try {
    const tank = { tankTime: { value: 0 }, tankContacts: { value: [] }, tankBites: biteUniform() };
    const leaf = compile(tank, { grain: 'organic', sway: .2 });
    assert.match(leaf.vertexShader, /uniform vec4 tankBites\[4\]/);
    assert.match(leaf.vertexShader, /vec3 nibble=vec3\(0\.\)/);
    assert.equal(leaf.uniforms.tankBites, tank.tankBites);
    for (const grain of ['coral', 'sponge']) {
      const colony = compile(tank, { grain });
      assert.match(colony.vertexShader, /varying float tankFlinch;/);
      assert.match(colony.fragmentShader, /varying float tankFlinch;/);
      assert.match(colony.fragmentShader, /tankFlinch\*\.6/);
    }
    for (const options of [{ grain: 'rock' }, { grain: 'organic' }, { grain: 'sand' }]) {
      assert.ok(!compile(tank, options).vertexShader.includes('tankBites'), `${options.grain} scenery ignores the bites`);
    }
    const portrait = { tankTime: { value: 0 }, tankContacts: { value: [] } };
    assert.ok(!compile(portrait, { grain: 'organic', sway: .2 }).vertexShader.includes('tankBites'));
    assert.ok(!compile(portrait, { grain: 'coral' }).vertexShader.includes('tankFlinch'));
  } finally {
    resources.dispose();
  }
});

// In a user's own tank the tangs, angelfish, idols, koi and urchins graze, and their bites go to the plants.
test('the grazers of a saved tank bite as they browse', async () => {
  const { buildAquarium, savedSettings, residents } = await import('../scripts/aquarium-motion-audit.mjs');
  const tank = await buildAquarium(savedSettings(path.join(__dirname, 'fixtures', 'user-aquarium.json')));
  try {
    const grazers = residents(tank).filter(({ id }) => ['tang', 'yellowTang', 'moorish', 'angel', 'koi', 'urchin'].includes(id));
    let near = 0, seen = 0;
    for (let frame = 0; frame < 30 * 30; frame++) {
      tank.frame(1 / 30);
      for (; seen < tank.grazing.total; seen++) {
        const [x, y, z] = tank.grazing.bites[tank.grazing.bites.length - (tank.grazing.total - seen)];
        if (grazers.some(({ node }) => Math.hypot(node.position.x - x, node.position.y - y, node.position.z - z) < 1.2)) near++;
      }
    }
    assert.ok(tank.grazing.total >= 3, `bites are taken (${tank.grazing.total} in 30 s)`);
    assert.equal(near, tank.grazing.total, 'each at the mouth of a grazer');
  } finally {
    tank.dispose();
  }
});
