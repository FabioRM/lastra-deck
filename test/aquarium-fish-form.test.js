'use strict';

// How the aquarium fish are built and drawn (section 3.1 of docs/todo-abitanti-habitat.md): the form and
// finish each species declares, the anatomical coordinates its markings follow, what the textures switch
// takes away, and how many draw calls a tank of fish costs.
const test = require('node:test');
const assert = require('node:assert/strict');

const modules = () => Promise.all([import('three'), import('../src/renderer/aquarium-fish.mjs'),
  import('../src/renderer/aquarium-materials.mjs')]);

// The body's ring vertices (part 0) of a specimen, as [x, y, z].
function bodyPoints(mesh) {
  const position = mesh.geometry.attributes.position, part = mesh.geometry.attributes.fishPart, points = [];
  for (let i = 0; i < position.count; i++) if (part.getX(i) === 0) points.push([position.getX(i), position.getY(i), position.getZ(i)]);
  return points;
}

test('every fish declares the same form and finish parameters, with valid values', async () => {
  const [, { fishForm, FISH_IDS, MOUTHS, SPINES }] = await modules();
  const keys = Object.keys(fishForm('clown')).sort();
  for (const id of FISH_IDS) {
    const form = fishForm(id);
    assert.deepEqual(Object.keys(form).sort(), keys, id);
    assert.ok(MOUTHS.includes(form.mouth), `${id} mouth ${form.mouth}`);
    assert.ok(form.spines.every((spine) => SPINES.includes(spine)), `${id} spines`);
    const [amplitude, wave] = form.swim;
    // The body wave never swings wider than the room every fish keeps for it.
    assert.ok(amplitude > 0 && amplitude <= 1 && wave > 3 && wave < 8, `${id} swim ${form.swim}`);
    assert.ok(form.scales >= 0 && form.scales <= 2 && form.gloss >= 0 && form.gloss <= 1 && form.silver >= 0 && form.silver <= 1, id);
    assert.ok(form.pelvic >= 0 && Number.isInteger(form.barbels), id);
  }
  // No two species share a whole descriptor.
  const signatures = new Set(FISH_IDS.map((id) => JSON.stringify(fishForm(id))));
  assert.equal(signatures.size, FISH_IDS.length);
});

test('fish differ where their species do: mouths, barbels, spines, eyes, scales and swimming', async () => {
  const [, { fishForm }] = await modules();
  const form = fishForm;
  // Mouths: the betta's and the guppy's turn up, the corydoras's and the koi's are underslung for the
  // bed, the butterflyfish and the tangs have beaks, the moorish idol a tube.
  assert.equal(form('betta').mouth, 'superior');
  assert.equal(form('guppy').mouth, 'superior');
  assert.equal(form('cory').mouth, 'inferior');
  assert.equal(form('koi').mouth, 'inferior');
  for (const id of ['butterfly', 'tang', 'yellowTang']) assert.equal(form(id).mouth, 'beak');
  assert.equal(form('moorish').mouth, 'tube');
  assert.ok(form('rockfish').gape > 1.4 && form('discus').gape < .7, 'a wide mouth on the rockfish, a small one on the discus');
  // Two pairs of barbels on the corydoras and the koi, none elsewhere.
  for (const id of ['cory', 'koi']) assert.equal(form(id).barbels, 2);
  assert.equal(form('clown').barbels, 0);
  // Spines and the adipose fin.
  assert.ok(form('tang').spines.includes('caudal') && form('yellowTang').spines.includes('caudal'));
  for (const id of ['regal', 'flame', 'rockfish']) assert.ok(form(id).spines.includes('opercle'), id);
  assert.ok(form('rockfish').spines.includes('head') && form('rockfish').spines.includes('dorsal'));
  assert.ok(form('cory').spines.includes('adipose'));
  for (const id of ['tetra', 'rummy', 'cory']) assert.equal(form(id).adipose, true, id);
  // Long pelvic fins on the gramma and the angelfish; extended rays on the anthias and the cardinal.
  assert.ok(form('gramma').pelvic > .6 && form('angel').pelvic >= 1 && form('clown').pelvic < .3);
  assert.ok(form('anthias').lyre > 0 && form('anthias').dorsalRay > 0);
  assert.ok(form('cardinal').trailing > 0 && form('cardinal').fork > 0);
  // Eyes: red on the discus, the mandarin and the angelfish, orange on the clownfish; set high on the
  // tang and the corydoras.
  const red = (id) => { const [r, g, b] = form(id).iris.match(/\w\w/g).map((hex) => parseInt(hex, 16)); return r > 150 && g < 80 && b < 80; };
  for (const id of ['discus', 'mandarin', 'angel']) assert.ok(red(id), id);
  assert.equal(form('clown').iris.slice(0, 3), '#e8');
  assert.ok(form('tang').eyeHeight > form('clown').eyeHeight && form('cory').eyeHeight > form('clown').eyeHeight);
  // Scales: none on the mandarin's bare skin or the corydoras's plates, large on the goldfish and the koi.
  assert.equal(form('mandarin').scales, 0);
  assert.equal(form('cory').scales, 0);
  assert.ok(form('goldfish').scales > 1.5 && form('koi').scales > 1.5);
  // Silvery sardines and neons; a wet, glossy mandarin.
  assert.ok(form('sardine').silver > .6 && form('tetra').silver > 0 && form('mandarin').gloss > .8);
  // A discus barely bends its disc; a koi sweeps its long body.
  assert.ok(form('discus').swim[0] < .5 && form('koi').swim[0] === 1);
  // Head profiles: a broad flat head on the mandarin, a steep forehead on the discus.
  assert.ok(form('mandarin').forehead < 0 && form('mandarin').headWidth > 1.2 && form('discus').forehead > 0);
});

test('the declared mouth, barbels and pelvic fins shape the geometry', async () => {
  const [, { fishSpecimen }, { aquariumResources }] = await modules();
  const resources = aquariumResources();
  try {
    const specimen = (id) => fishSpecimen(resources, { tankTime: { value: 0 } }, id);
    const tip = (id) => specimen(id).geometry.userData.snoutTip;
    // An upturned mouth's tip stands above the usual line of the snout, an underslung one below it.
    assert.ok(tip('betta')[1] > .1, `betta's tip ${tip('betta')[1]}`);
    assert.ok(tip('cory')[1] < 0, `corydoras's tip ${tip('cory')[1]}`);
    assert.ok(Math.abs(tip('clown')[1] - .045) < 1e-6);
    // A moorish idol's snout runs on as a tube of even width.
    const idol = bodyPoints(specimen('moorish')).filter(([x]) => x > .95 && x < 1.07);
    const reach = Math.max(...idol.map(([, y]) => Math.abs(y - .045)));
    assert.ok(reach < .06, `the tube stays narrow (${reach.toFixed(3)})`);
    // Barbels reach in front of and below the corydoras's mouth.
    const cory = specimen('cory');
    const [tipX, tipY] = cory.geometry.userData.snoutTip;
    assert.ok(bodyPoints(cory).some(([x, y]) => x > tipX && y < tipY - .03), 'barbels hang below the snout');
    // Every fish has pelvic fins under its belly; the gramma's trail far below.
    const lowest = (id) => specimen(id).geometry.boundingBox.min.y;
    assert.ok(lowest('gramma') < -.7, `gramma ${lowest('gramma')}`);
  } finally {
    resources.dispose();
  }
});

test('the parts that are only drawn leave the room a fish keeps unchanged', async () => {
  const [THREE, { makeFish, FISH_IDS }, { aquariumResources, seededRandom }] = await modules();
  const { createFoodSimulation } = await import('../src/renderer/aquarium-feeding.mjs');
  const measure = (quality) => {
    const scene = new THREE.Scene(), resources = aquariumResources(), swimmingContacts = new Map();
    makeFish(scene, resources, {}, { stock: Object.fromEntries(FISH_IDS.map((id) => [id, 1])), quality, seed: 1 }, seededRandom(3), 12, [],
      createFoodSimulation({ random: seededRandom(2), floor: () => 0 }), { swimmingContacts });
    const rooms = new Map([...swimmingContacts.values()].map((fish) => [fish.id, [fish.radius, fish.height, ...fish.contact.half]]));
    resources.dispose();
    return rooms;
  };
  // The room is the same at every quality: it comes from the plain body and fins, not the drawn detail.
  const eco = measure('eco'), high = measure('high');
  for (const id of FISH_IDS) assert.deepEqual(eco.get(id), high.get(id), id);
});

test('every fish carries anatomical coordinates along and round its body and out along its fins', async () => {
  const [, { fishSpecimen, FISH_IDS }, { aquariumResources }] = await modules();
  const resources = aquariumResources();
  try {
    for (const id of FISH_IDS) {
      const { geometry } = fishSpecimen(resources, { tankTime: { value: 0 } }, id, false);
      const anatomy = geometry.attributes.fishAnatomy, position = geometry.attributes.position, part = geometry.attributes.fishPart;
      const fin = geometry.attributes.finUv;
      assert.equal(anatomy.count, position.count, id);
      let along = [Infinity, -Infinity], round = [Infinity, -Infinity], out = [Infinity, -Infinity];
      let tipAlong = Infinity, tailAlong = -Infinity, dorsal = 0, anal = 0;
      for (let i = 0; i < anatomy.count; i++) {
        const [a, r, f] = [anatomy.getX(i), anatomy.getY(i), anatomy.getZ(i)];
        for (const [range, value] of [[along, a], [round, r], [out, f]]) { range[0] = Math.min(range[0], value); range[1] = Math.max(range[1], value); }
        const x = position.getX(i), y = position.getY(i), kind = part.getX(i);
        if (kind === 0 && x >= geometry.userData.snoutTip[0] - 1e-6) tipAlong = Math.min(tipAlong, a);
        if (kind === 1) tailAlong = Math.max(tailAlong, a);
        // The dorsal fin's margin lies on the back's midline, the anal fin's on the belly's.
        if (kind === 2 && fin.getY(i) === 1) { if (y > 0) dorsal = Math.max(dorsal, 1 - r); else anal = Math.max(anal, r); }
        // On a fin's membrane the coordinate out from the root runs from 0 at the root to 1 at the margin
        // (spines and barbels run from their base to their tip).
        if (kind >= 1 && kind < 2.5 && fin.getY(i) > 0) assert.equal(f, fin.getY(i), `${id} fin coordinate`);
      }
      assert.ok(along[0] === 0 && along[1] <= 1 && tipAlong === 0, `${id}: 0 at the snout (${tipAlong})`);
      assert.ok(tailAlong > .95, `${id}: about 1 at the tail's tip (${tailAlong.toFixed(3)})`);
      assert.ok(round[0] === 0 && round[1] === 1, `${id}: round the body from back to belly`);
      assert.ok(out[0] === 0 && out[1] === 1, `${id}: fins from root to margin`);
      assert.ok(dorsal > .99 && anal > .99, `${id}: dorsal on the back, anal on the belly`);
    }
    // Along the body the coordinate follows the body from the snout back, whatever the snout's length.
    const { geometry } = fishSpecimen(resources, { tankTime: { value: 0 } }, 'moorish', false);
    const anatomy = geometry.attributes.fishAnatomy, position = geometry.attributes.position;
    const [tipX, span] = geometry.userData.span;
    for (let i = 0; i < anatomy.count; i += 7) {
      const expected = Math.min(1, Math.max(0, (tipX - position.getX(i)) / span));
      assert.ok(Math.abs(anatomy.getX(i) - expected) < 1e-5);
    }
  } finally {
    resources.dispose();
  }
});

test('the painted markings read the anatomical coordinates, not the position of the vertex', async () => {
  const [THREE, { fishSpecimen }, { aquariumResources }] = await modules();
  const resources = aquariumResources();
  try {
    const mesh = fishSpecimen(resources, { tankTime: { value: 0 } }, 'tetra');
    const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    mesh.material.onBeforeCompile(shader);
    assert.match(shader.vertexShader, /anatomy = fishAnatomy;/);
    assert.match(shader.fragmentShader, /paintFish\(fishBody,anatomy,fishRegion\)/);
    assert.match(shader.fragmentShader, /float x=fishSpan\.x-anatomy\.x\*fishSpan\.y;/);
    assert.deepEqual(shader.uniforms.fishSpan.value.toArray(), mesh.geometry.userData.span);
  } finally {
    resources.dispose();
  }
});

test('the textures switch takes a fish\'s fine detail away and leaves its colours and marks', async () => {
  const [THREE, { fishSpecimen, FISH_IDS }, { aquariumResources }] = await modules();
  const resources = aquariumResources();
  try {
    const textured = { value: 1 };
    const compiled = (id) => {
      const mesh = fishSpecimen(resources, { tankTime: { value: 0 }, tankTextured: textured }, id);
      const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
      mesh.material.onBeforeCompile(shader);
      return shader;
    };
    // The switch reaches every fish through the tank's shared uniform, so turning it off needs no rebuild.
    for (const id of FISH_IDS) assert.equal(compiled(id).uniforms.tankTextured, textured, id);
    const { fragmentShader } = compiled('cardinal');
    const gated = (pattern) => {
      const line = fragmentShader.split('\n').find((text) => pattern.test(text));
      assert.ok(line, `no line for ${pattern}`);
      return /tankTextured/.test(line);
    };
    // Fine detail goes with the switch: the scales, the fine ripple of the skin, the fin rays, the glint
    // of single scales and secondary marks such as the cardinal's white dots and the corydoras's plates.
    assert.ok(gated(/float pattern=pow\(max\(0\.,sin\(scaleX/), 'scales');
    assert.ok(gated(/float skin=1\./), 'skin ripple');
    assert.ok(gated(/float rays=/), 'fin rays');
    assert.ok(gated(/float scaleFlash=/), 'scale glint');
    assert.ok(gated(/pigment=mix\(pigment,paleColor,dots\*\.90/), 'cardinal dots');
    assert.ok(gated(/pigment\*=1\.-\.18\*/), 'corydoras plates');
    // The identifying marks stay: the clownfish's bands, the cardinal's bars, the neon's stripe, the
    // lips and the eye.
    assert.ok(!gated(/float bar=max\(stripe\(marks/), 'clownfish bands');
    assert.ok(!gated(/float bars=max\(stripe\(a,/), 'cardinal bars');
    assert.ok(!gated(/float neon=stripe\(/), 'neon stripe');
    assert.ok(!gated(/float lip=1\./), 'lips');
    assert.ok(!gated(/return irisColor;/), 'iris');
  } finally {
    resources.dispose();
  }
});

test('the fish of a species are drawn in one call, each instance with its own fish\'s place, stroke and pose', async () => {
  const [THREE, { makeFish }, { aquariumResources, seededRandom }] = await modules();
  const { createFoodSimulation } = await import('../src/renderer/aquarium-feeding.mjs');
  const { FAUNA_BATCH_LAYER, FAUNA_PART_LAYER } = await import('../src/renderer/aquarium-batches.mjs');
  const scene = new THREE.Scene(), resources = aquariumResources(), swimmingContacts = new Map();
  const stock = { anthias: 9, clown: 4, tang: 3, guppy: 5, sardine: 9, betta: 2 };
  try {
    const swim = makeFish(scene, resources, {}, { stock, quality: 'balanced', seed: 7 }, seededRandom(5), 12, [],
      createFoodSimulation({ random: seededRandom(2), floor: () => 0 }), { swimmingContacts, waterline: 7 });
    for (let i = 0; i < 40; i++) swim(1 / 30, 1);
    // What the tank's camera (and the sun's shadow, which sees what it sees) would draw: meshes on its
    // layers, the batches' among them.
    const drawn = [];
    const camera = new THREE.Camera();
    camera.layers.enable(FAUNA_BATCH_LAYER);
    scene.traverse((node) => { if (node.isMesh && node.material.visible && node.layers.test(camera.layers)) drawn.push(node); });
    const species = Object.keys(stock);
    assert.equal(drawn.length, species.length, 'one draw call per species');
    assert.ok(drawn.every((mesh) => mesh.isInstancedMesh && mesh.parent === swim.school));
    // The fish the motion moves are drawn one by one only in the point lights' shadows, as the
    // invertebrates' parts are.
    const stand = [...swimmingContacts.keys()];
    assert.equal(stand.length, species.reduce((sum, id) => sum + stock[id], 0));
    assert.ok(stand.every((mesh) => mesh.layers.mask === 1 << FAUNA_PART_LAYER && !mesh.layers.test(camera.layers)));
    const matrix = new THREE.Matrix4(), seen = new Set();
    for (const mesh of drawn) {
      const fish = stand.filter((one) => one.name === mesh.name && one.visible);
      assert.equal(mesh.count, fish.length, `${mesh.name}: an instance for each fish in view`);
      const { fishStroke, fishPose, fishIndividual } = mesh.geometry.attributes;
      fish.forEach((one, i) => {
        mesh.getMatrixAt(i, matrix);
        assert.ok(matrix.elements.every((value, k) => value === Math.fround(one.matrix.elements[k])),
          `${mesh.name} ${i}: the instance stands where its fish is`);
        const { swimStroke, display, female, seed, pose } = one.userData;
        assert.deepEqual(pose.toArray(), [display.x, display.y, female ? 1 : 0, 0], 'its own pose for its lone shadow');
        assert.deepEqual([fishStroke.getX(i), fishStroke.getY(i), fishStroke.getZ(i), fishStroke.getW(i)].map(Math.fround),
          swimStroke.toArray().map(Math.fround));
        assert.deepEqual([fishPose.getX(i), fishPose.getY(i), fishPose.getZ(i)].map(Math.fround),
          [display.x, display.y, female ? 1 : 0].map(Math.fround));
        assert.equal(fishIndividual.getX(i), Math.fround(seed[0]));
        seen.add(one);
      });
    }
    assert.ok([...seen].some((one) => one.userData.female), 'a female guppy among them');
    // A fish out of view is left out of its species' instances.
    const [hidden] = stand.filter((one) => one.name === 'sardine');
    hidden.visible = false;
    swim(0, 1);
    const sardines = drawn.find((mesh) => mesh.name === 'sardine');
    assert.equal(sardines.count, stand.filter((one) => one.name === 'sardine' && one.visible).length);
  } finally {
    scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); });
    resources.dispose();
  }
});

// Triangles in a geometry.
const triangles = (geometry) => (geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3;

test('fish and the ray are built at Eco, Balanced and High detail, and the quality never moves them', async () => {
  const [THREE, { fishSpecimen, FISH_IDS, makeFish }, { aquariumResources, seededRandom }] = await modules();
  const { makeRays } = await import('../src/renderer/aquarium-ray.mjs');
  const { createFoodSimulation } = await import('../src/renderer/aquarium-feeding.mjs');
  const resources = aquariumResources();
  try {
    const qualities = ['eco', 'balanced', 'high'];
    for (const id of FISH_IDS) {
      const [eco, balanced, high] = qualities.map((quality) => triangles(fishSpecimen(resources, {}, id, quality).geometry));
      assert.ok(eco < balanced && balanced < high, `${id}: ${eco} < ${balanced} < ${high}`);
    }
    // Balanced is the look the fish were drawn at.
    assert.equal(triangles(fishSpecimen(resources, {}, 'clown', true).geometry), triangles(fishSpecimen(resources, {}, 'clown', 'balanced').geometry));
    const ray = (quality) => {
      const scene = new THREE.Scene();
      makeRays(scene, resources, {}, seededRandom(3), 1, quality);
      let count = 0;
      scene.traverse((node) => { if (node.isMesh) count += triangles(node.geometry); });
      return count;
    };
    const [eco, balanced, high] = qualities.map(ray);
    assert.ok(eco < balanced * .6 && high > balanced * 1.4, `ray: ${eco} < ${balanced} < ${high}`);
    // The quality draws no dice of its own: the fish and the ray swim the same paths at every quality.
    const paths = qualities.map((quality) => {
      const scene = new THREE.Scene(), swimmingContacts = new Map();
      const swim = makeFish(scene, resources, {}, { stock: { clown: 2, anthias: 5, ray: 1 }, quality, seed: 3 }, seededRandom(9), 12, [],
        createFoodSimulation({ random: seededRandom(2), floor: () => 0 }), { swimmingContacts, waterline: 7 });
      for (let i = 0; i < 90; i++) swim(1 / 30, 1);
      return [...swimmingContacts.keys()].map((mesh) => mesh.position.toArray().map((v) => v.toFixed(4)).join(','));
    });
    assert.deepEqual(paths[0], paths[1]);
    assert.deepEqual(paths[2], paths[1]);
  } finally {
    resources.dispose();
  }
});

test('the textures switch reaches the ray, and its parts are batched like the invertebrates\'', async () => {
  const [THREE, { makeFish }, { aquariumResources, seededRandom }] = await modules();
  const { createFoodSimulation } = await import('../src/renderer/aquarium-feeding.mjs');
  const scene = new THREE.Scene(), resources = aquariumResources(), swimmingContacts = new Map();
  try {
    const textured = { value: 1 };
    const swim = makeFish(scene, resources, { tankTextured: textured }, { stock: { ray: 2 }, quality: 'balanced', seed: 3 }, seededRandom(9), 12, [],
      createFoodSimulation({ random: seededRandom(2), floor: () => 0 }), { swimmingContacts, waterline: 7 });
    swim(1 / 30, 1);
    // Its skin's organic grain is the animals' micro-detail; the disc fades its mottling and settled sand.
    const materials = new Set();
    for (const node of swimmingContacts.keys()) node.traverse((part) => { if (part.isMesh) materials.add(part.material); });
    const grained = [...materials].filter((material) => /^aquarium-(surface-organic|ray-tail)/.test(material.customProgramCacheKey()));
    assert.ok(grained.length >= 4, `${grained.length} grained materials`);
    const fauna = grained.filter((material) => material.customProgramCacheKey().endsWith('-fauna'));
    assert.equal(fauna.length, grained.length - 1, 'every organic grain but the tail, whose key is its own, is fauna');
    const shaderOf = (material) => {
      const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
      material.onBeforeCompile(shader);
      return shader;
    };
    const tail = grained.find((material) => material.customProgramCacheKey() === 'aquarium-ray-tail');
    assert.match(shaderOf(tail).fragmentShader, /detail\*\.15\*tankTextured/);
    const disc = [...materials].find((material) => material.onBeforeCompile.toString().includes('rayBuried'));
    const shader = shaderOf(disc);
    assert.equal(shader.uniforms.tankTextured, textured);
    const line = (pattern) => shader.fragmentShader.split('\n').find((text) => pattern.test(text));
    assert.match(line(/vec3 back = vec3\(\.5, \.33, \.15\)/), /tankTextured/);
    assert.match(line(/float dust = /), /tankTextured/);
    assert.doesNotMatch(line(/float spot = /), /tankTextured/);
    // The rays' shared parts (eyes, turrets, spiracles, tails) are drawn in batches once the tank commits.
    let parts = 0;
    for (const node of swimmingContacts.keys()) node.traverse((part) => { if (part.isMesh) parts++; });
    swim.commit();
    const batched = swim.batches.batches.reduce((sum, batch) => sum + batch.count, 0);
    assert.ok(swim.batches.batches.length > 0 && batched >= parts / 2, `${swim.batches.batches.length} batches for ${batched} of ${parts} parts`);
  } finally {
    scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); });
    resources.dispose();
  }
});
