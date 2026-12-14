'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { normalizeAquarium } = require('../src/shared/aquarium');

const SPECIES = ['cleaner', 'cherry', 'blueShrimp', 'pistol', 'lobster', 'crayfish', 'hermit', 'kelpCrab', 'porcelain', 'emerald', 'pomPom',
  'star', 'urchin', 'nerite', 'turbo', 'conch', 'cowrie', 'nudibranch', 'clam', 'scallop', 'octopus', 'cuttlefish', 'cucumber', 'featherStar',
  'mussel', 'oyster', 'jelly'];

// The GLSL a material compiles to, from the standard shaders, as the renderer would see it.
function compile(THREE, material) {
  const source = THREE.ShaderLib[material.isMeshPhysicalMaterial ? 'physical' : 'standard'];
  const shader = { uniforms: {}, vertexShader: source.vertexShader, fragmentShader: source.fragmentShader };
  material.onBeforeCompile(shader);
  return shader;
}

test('the textures switch turns off the organic grain of the animals and leaves the scenery\'s alone', async () => {
  const THREE = await import('three');
  const { waterLit, aquariumResources } = await import('../src/renderer/aquarium-materials.mjs');
  const resources = aquariumResources();
  try {
    const tankTextured = { value: 0 };
    const animal = compile(THREE, waterLit(resources, { tankTime: { value: 0 }, tankTextured }, { color: '#fff' }, { grain: 'organic', fauna: true }));
    assert.match(animal.fragmentShader, /uniform float tankTextured;/);
    assert.match(animal.fragmentShader, /diffuseColor\.rgb \*= \.93 \+ detail\*\.15\*tankTextured;/, 'the grain fades to the base colour');
    assert.equal(animal.uniforms.tankTextured, tankTextured, 'the tank\'s switch reaches the shader');
    const alone = compile(THREE, waterLit(resources, { tankTime: { value: 0 } }, { color: '#fff' }, { grain: 'organic', fauna: true }));
    assert.equal(alone.uniforms.tankTextured.value, 1, 'an animal drawn outside a tank keeps its detail');
    const kelp = compile(THREE, waterLit(resources, { tankTime: { value: 0 }, tankTextured }, { color: '#fff' }, { grain: 'organic' }));
    assert.doesNotMatch(kelp.fragmentShader, /tankTextured/, 'plants and decorations keep their grain');
  } finally {
    resources.dispose();
  }
});

test('every invertebrate and turtle surface follows the switch, and only its finest marks fade', async () => {
  const [THREE, { makeInhabitants }, { makeTurtles }, { createFoodSimulation }, { aquariumResources, seededRandom }, { floorAt }] = await Promise.all([
    import('three'), import('../src/renderer/aquarium-inhabitants.mjs'), import('../src/renderer/aquarium-turtles.mjs'),
    import('../src/renderer/aquarium-feeding.mjs'), import('../src/renderer/aquarium-materials.mjs'), import('../src/renderer/aquarium-habitat.mjs')]);
  const scene = new THREE.Scene(), resources = aquariumResources();
  const tankTextured = { value: 0 }, uniforms = { tankTime: { value: 0 }, tankNight: { value: 0 }, tankFlow: { value: .74 }, tankTextured };
  try {
    const stock = Object.fromEntries([...SPECIES, 'greenTurtle', 'hawksbill'].map((id) => [id, 1]));
    const settings = normalizeAquarium({ turtleVisits: 'resident', stock });
    makeTurtles(scene, resources, uniforms, settings, seededRandom(3), (z) => 9 * (1 - z / 17.5), { waterline: 7.25 })(0, 1);
    makeInhabitants(scene, resources, uniforms, settings, seededRandom(41), 10, [], createFoodSimulation({ random: seededRandom(5), floor: floorAt }), {});
    const fragments = new Map();
    scene.traverse((part) => {
      const material = part.material;
      if (!part.isMesh || !material?.isMeshStandardMaterial || fragments.has(material)) return;
      // Plain materials (eyes, the scallop's lip, the jelly's bell) have no grain to switch off.
      if (material.onBeforeCompile === THREE.Material.prototype.onBeforeCompile) return;
      const shader = compile(THREE, material);
      fragments.set(material, shader.fragmentShader);
      if (/vec3 organic/.test(shader.fragmentShader)) {
        assert.match(shader.fragmentShader, /detail\*\.15\*tankTextured/, `an animal's grain follows the switch (${material.customProgramCacheKey()})`);
        assert.equal(shader.uniforms.tankTextured, tankTextured);
      }
    });
    const all = [...fragments.values()];
    assert.ok(all.filter((fragment) => /detail\*\.15\*tankTextured/.test(fragment)).length > 40, 'the animals\' surfaces carry the switch');
    const find = (pattern) => all.find((fragment) => pattern.test(fragment));
    // The finest marks fade to their mean with the textures off...
    for (const [what, pattern] of [
      ['the cherry shrimp\'s speckle', /mix\(\.5, crustNoise\(crustLocal\.xy \* 67\.\), tankTextured\)/],
      ['the blue velvet shrimp\'s flecks', /mix\(\.1, step\(\.8, crustNoise/],
      ['the emerald crab\'s grain', /float grain = mix\(\.6, crustNoise/],
      ['a hermit shell\'s growth lines', /float lines = \.5 \+ \.5 \* tankTextured \* sin\(crust\.x \* 420\.\)/],
      ['the turbo\'s growth lines', /\.1\*tankTextured\*sin\(shellLocal\.y\*90\./],
      ['the giant clam\'s growth lines', /growth=\.5\+\.5\*tankTextured\*sin\(v\*96\./],
      ['the octopus\'s papillae', /float papilla=mix\(\.2,/],
    ]) assert.ok(find(pattern), `${what} follow the switch`);
    // ...while the marks that tell the species apart do not depend on it.
    for (const [what, pattern] of [
      ['the cleaner shrimp\'s white dorsal stripe', /float dorsal = 1\. - smoothstep\(\.04, \.07, crust\.y\);/],
      ['the porcelain crab\'s spots', /vec2 dots = crustCells\(crustLocal\.xz \* 17\.\);/],
      ['the nerite\'s zigzag stripes', /float stripe=smoothstep\(-\.3,\.3,wave\);/],
      ['the scutes of a turtle', /float seam=1\.-smoothstep\(\.006,\.022,scute\.z\);/],
      // Pale scales edged in dark on the green turtle, dark ones edged in cream on the hawksbill.
      ['the scales of a turtle\'s skin', /float outline=1\.-smoothstep\(\.05,\.16,second-nearest\);/],
    ]) {
      const fragment = find(pattern);
      assert.ok(fragment, `${what} are drawn`);
      const line = fragment.split('\n').find((text) => pattern.test(text));
      assert.doesNotMatch(line, /tankTextured/, `${what} stay with the textures off`);
    }
  } finally {
    scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); });
    resources.dispose();
  }
});

test('the tank hands its textures switch to the animals', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/renderer/aquarium-scene.mjs'), 'utf8');
  assert.match(source, /tankTextured: \{ value: settings\.texturesEnabled === false \? 0 : 1 \}/, 'from the saved setting at start');
  assert.match(source, /setTextures\(enabled\) \{\s*uniforms\.tankTextured\.value = enabled \? 1 : 0;\s*return texturesControl\.setEnabled\(enabled\);/,
    'and from each change of the switch');
});
