'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { normalizeAquarium } = require('../src/shared/aquarium');

// A copy of a user's own saved aquarium, kept with the tests so they never read the user's settings.
const SAVED = path.join(__dirname, 'fixtures', 'user-aquarium.json');
const audit = () => import('../scripts/aquarium-motion-audit.mjs');

// One 30 fps run per tank, shared by the tests that read it.
const runs = new Map();
function run(name, seconds = 30) {
  if (!runs.has(name)) runs.set(name, audit().then(({ auditAquarium, presetSettings, savedSettings }) =>
    auditAquarium(name === 'saved' ? savedSettings(SAVED) : presetSettings(name), { seconds })));
  return runs.get(name);
}
const TANKS = ['reef', 'forest', 'river', 'atoll', 'wreck', 'riverbank', 'pond', 'saved'];

// The headless audit projects every resident through the panel camera while food falls and the glass is
// touched. Outside the declared stays of the invertebrates nobody stands still, and on the panel nobody
// jumps, spins or stays pressed against a side of the view, in any preset or in a saved tank.
test('aquarium residents keep moving on the panel in every preset and in a saved tank', async () => {
  for (const tank of TANKS) {
    for (const entry of await run(tank)) {
      const who = `${tank} ${entry.id}`;
      assert.ok(entry.stall < 1.5, `${who} stood still for ${entry.stall.toFixed(2)} s`);
      assert.ok(entry.pinned < 1.5, `${who} stayed against a side of the view for ${entry.pinned.toFixed(2)} s`);
      assert.ok(entry.step < .3, `${who} jumped ${entry.step.toFixed(3)} between two frames`);
      assert.ok(entry.pixels < 40, `${who} jumped ${entry.pixels.toFixed(1)} px between two frames`);
      // Never a flip from one frame to the next; an invertebrate or a turtle blends even a half turn over
      // about 0.2 s. Fish still whip into a sharp turn: see the skipped test below.
      const turn = entry.kind === 'fish' ? 1.2 : .6;
      assert.ok(entry.turn < turn, `${who} turned ${entry.turn.toFixed(3)} rad between two frames`);
    }
  }
});

// The body's rate of turn is capped per species, so a course that flips behind a fish starts a turn
// instead of whipping the body round in one frame.
test('a fish eases into a sharp turn instead of whipping round', async () => {
  for (const tank of TANKS) {
    for (const entry of (await run(tank)).filter((row) => row.kind === 'fish')) {
      assert.ok(entry.turn < .5, `${tank} ${entry.id} turned ${entry.turn.toFixed(3)} rad between two frames`);
    }
  }
});

// Shrimps, cuttlefish and jellies at rest tread water, bob and drift; fish and turtles always swim.
test('aquarium swimmers never hang still in mid water', async () => {
  for (const tank of TANKS.filter((name) => name !== 'saved')) {
    for (const entry of await run(tank)) {
      assert.ok(entry.hang < 1, `${tank} ${entry.id} hung still in mid water for ${entry.hang.toFixed(2)} s`);
    }
  }
});

test('a swimmer wedged in the scenery of a saved tank does not hang still in mid water', async () => {
  const { auditAquarium, savedSettings } = await audit();
  for (const entry of await auditAquarium(savedSettings(SAVED), { seconds: 60 })) {
    assert.ok(entry.hang < 1, `${entry.id} hung still in mid water for ${entry.hang.toFixed(2)} s`);
  }
});

// At 60 fps a snap shows as a speed twice as high as at 30 fps; continuous motion keeps its speed.
// Legs, claws, antennae, arms and flippers stay under 16 rad/s and leg segments under 3 body units/s.
test('at 60 fps no resident jumps and no part of a body snaps', async () => {
  const { auditAquarium, presetSettings } = await audit();
  for (const preset of ['reef', 'wreck', 'atoll', 'riverbank']) {
    for (const entry of await auditAquarium(presetSettings(preset), { seconds: 20, rate: 60 })) {
      const who = `${preset} ${entry.id}`;
      if (entry.id !== 'scallop') assert.ok(entry.step < .15, `${who} jumped ${entry.step.toFixed(3)} between two frames`);
      if (entry.id !== 'cuttlefish') assert.ok(entry.pose < 16, `a part of ${who} turned at ${entry.pose.toFixed(1)} rad/s`);
      assert.ok(entry.limb < 3, `a leg of ${who} moved at ${entry.limb.toFixed(2)} units/s`);
      if (entry.kind !== 'fish') assert.ok(entry.turn < .4, `${who} turned ${entry.turn.toFixed(3)} rad between two frames`);
    }
  }
});

// A scallop that starts a new leg in mid-hop (a retreat after a touch, an opening) carries on from where it
// is in the water: it never drops to the bed for a frame, at 30 fps or at 60, whatever the fish around it do.
test('a retreating scallop hops without jittering at 30 and 60 fps', async () => {
  const { auditAquarium, presetSettings } = await audit();
  for (const rate of [30, 60]) for (const seed of [undefined, 1]) {
    const [scallop] = (await auditAquarium(presetSettings('wreck', { seed }), { seconds: 45, rate })).filter((entry) => entry.id === 'scallop');
    assert.ok(scallop.step < .15, `at ${rate} fps (seed ${seed}) the scallop jumped ${scallop.step.toFixed(3)} between two frames`);
  }
});

test('the cuttlefish fins flutter without flicking', async () => {
  const { auditAquarium, presetSettings } = await audit();
  const [cuttlefish] = (await auditAquarium(presetSettings('wreck'), { seconds: 20, rate: 60 })).filter((entry) => entry.id === 'cuttlefish');
  assert.ok(cuttlefish.pose < 16, `a fin turned at ${cuttlefish.pose.toFixed(1)} rad/s`);
});

// Every invertebrate, every shell and both turtles together on a bare bed, with frames of 1/30 and 1/60 s
// in turn: food falls and the glass is touched every eight seconds, so bites, displays, retreats, shut
// shells and raised heads come and go. Each attitude blends in, so no part moves faster than it can swim.
async function poseRun({ seconds = 40, clock = 0, dusk = false } = {}) {
  const { buildAquarium, residents } = await audit();
  const ids = Object.keys(normalizeAquarium({}).stock);
  const fish = new Set(['clown', 'tang', 'anthias', 'cardinal', 'sardine', 'rockfish', 'ray', 'tetra', 'discus', 'cory', 'blackClown',
    'yellowTang', 'regal', 'mandarin', 'goby', 'gramma', 'flame', 'butterfly', 'moorish', 'guppy', 'betta', 'rummy', 'goldfish', 'angel', 'koi']);
  const stock = Object.fromEntries(ids.map((id) => [id, fish.has(id) ? 0 : 1]));
  const tank = await buildAquarium(normalizeAquarium({ quality: 'eco', rocks: 0, plants: 0, coralDensity: 0, spongeDensity: 0,
    algaeDensity: 0, decorations: [], seed: 5, turtleVisits: 'resident', stock }));
  const animals = [...residents(tank).filter((animal) => animal.kind !== 'fish'),
    ...tank.anchored.map((node) => ({ id: 'shell', node }))];
  // A tank that has run for a while: each animal's own pose clock is far from zero.
  for (const { actor } of animals) if (actor && 'time' in actor) actor.time += clock;
  const worst = new Map(), last = new Map();
  let time = 0, day = 1;
  try {
    for (let frame = 0; time < seconds; frame++) {
      const delta = frame % 2 ? 1 / 60 : 1 / 30;
      time += delta;
      if (frame % 360 === 120) tank.touch(tank.middle.at(0) + (frame % 3 - 1) * 4, frame % 5 - 2);
      // The panel takes a new light every 30 s; at dusk each one is a little darker.
      if (dusk && frame % 30 === 0) day = Math.max(0, day - .01);
      tank.frame(delta, day);
      for (const { id, node } of animals) node.traverse((part) => {
        if (part === node) return;
        const entry = worst.get(id) ?? { spin: 0, limb: 0 };
        const previous = last.get(part);
        if (part.isInstancedMesh) {
          const array = part.instanceMatrix.array;
          if (previous && time > 1) for (let i = 0; i < part.count * 16; i += 16) {
            const move = Math.hypot(array[i + 12] - previous[i + 12], array[i + 13] - previous[i + 13], array[i + 14] - previous[i + 14]);
            entry.limb = Math.max(entry.limb, move / delta);
          }
          if (previous) previous.set(array);
          else last.set(part, Float32Array.from(array));
        } else {
          if (previous && time > 1) entry.spin = Math.max(entry.spin, previous.angleTo(part.quaternion) / delta);
          if (previous) previous.copy(part.quaternion);
          else last.set(part, part.quaternion.clone());
        }
        worst.set(id, entry);
      });
    }
  } finally {
    tank.dispose();
  }
  return worst;
}

test('the pose of every invertebrate, shell and turtle blends through bites, touches and retreats at any frame rate', async () => {
  const worst = await poseRun();
  assert.ok(worst.size >= 27, `every kind of invertebrate, the shells and both turtles are measured (${worst.size})`);
  for (const [id, { spin, limb }] of worst) {
    if (id !== 'cuttlefish') assert.ok(spin < 16, `a part of the ${id} turned at ${spin.toFixed(1)} rad/s`);
    assert.ok(limb < 3, `a leg of the ${id} moved at ${limb.toFixed(2)} units/s`);
  }
});

test('in a tank that has run for hours, legs keep their stroke as the light changes at dusk', async () => {
  for (const [id, { limb }] of await poseRun({ seconds: 60, clock: 7200, dusk: true })) {
    assert.ok(limb < 3, `a leg of the ${id} moved at ${limb.toFixed(2)} units/s`);
  }
});

// The sides of the view are measured from its middle, which lies right of the tank's centre line: a crawler
// walks right up to either side of the panel, never beyond it, and never stops against an invisible wall.
test('crawlers reach both sides of the view: the right is no invisible wall', async () => {
  const { auditAquarium } = await audit();
  let left = 0, right = 0;
  for (const seed of [11, 13]) {
    const settings = normalizeAquarium({ quality: 'eco', rocks: 0, plants: 0, coralDensity: 0, spongeDensity: 0, algaeDensity: 0,
      decorations: [], seed, stock: { hermit: 3, kelpCrab: 3, emerald: 3, nerite: 3 } });
    for (const entry of await auditAquarium(settings, { seconds: 90 })) {
      left = Math.min(left, entry.left);
      right = Math.max(right, entry.right);
      assert.ok(entry.left >= -1 && entry.right <= 1, `${entry.id} walked out of view (${entry.left.toFixed(2)}, ${entry.right.toFixed(2)})`);
      assert.ok(entry.stall < 1.5 && entry.pinned < 1.5, `${entry.id} stopped (${entry.stall.toFixed(2)} s, at a side ${entry.pinned.toFixed(2)} s)`);
    }
  }
  assert.ok(right > .85, `crawlers get to the right side of the panel (${right.toFixed(2)})`);
  assert.ok(left < -.85, `and to the left side (${left.toFixed(2)})`);
  assert.ok(Math.abs(right + left) < .1, `as far on both sides (${left.toFixed(2)}, ${right.toFixed(2)})`);
});

test('clams, mussels and oysters are posed on free ground, never inside rocks, coral or decorations', async () => {
  const { buildAquarium, presetSettings, savedSettings } = await audit();
  const tanks = [savedSettings(SAVED)];
  for (const preset of ['reef', 'forest', 'atoll', 'wreck']) for (const seed of [undefined, 1, 2, 3, 4]) tanks.push(presetSettings(preset, { seed }));
  for (const settings of tanks) {
    const tank = await buildAquarium(settings);
    try {
      for (const shell of tank.anchored) {
        const size = shell.scale.x, centre = shell.position.clone();
        centre.y += .2 * size;
        assert.ok(tank.obstacles.clear(centre, centre, .3 * size, .2 * size),
          `${settings.preset} seed ${settings.seed}: a shell at ${shell.position.toArray().map((v) => v.toFixed(2))} is inside the scenery`);
      }
    } finally {
      tank.dispose();
    }
  }
});

// The organic grain of crabs, snails, cuttlefish and turtles is computed from each part's own coordinates,
// scaled by the part's size, so it moves with the animal instead of sliding over it.
test('the organic grain of the animals stays on them as they move', async () => {
  const THREE = await import('three');
  const { waterLit, aquariumResources } = await import('../src/renderer/aquarium-materials.mjs');
  const { buildAquarium, residents } = await audit();
  const resources = aquariumResources();
  try {
    const material = waterLit(resources, { tankTime: { value: 0 } }, { color: '#fff' }, { grain: 'organic' });
    const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    material.onBeforeCompile(shader);
    assert.match(shader.vertexShader, /tankPart=position\*vec3\(length\(partFrame\[0\]\.xyz\),length\(partFrame\[1\]\.xyz\),length\(partFrame\[2\]\.xyz\)\)/);
    const grain = shader.fragmentShader.slice(shader.fragmentShader.indexOf('vec3 organic'), shader.fragmentShader.indexOf('diffuseColor.rgb *= .93'));
    assert.ok(grain.includes('tankPart') && !grain.includes('tankWorld'), 'the grain reads the part\'s own coordinates, not the world');
  } finally {
    resources.dispose();
  }

  // Every animal surface with a computed grain uses the organic one; the rest of the grains (rock, sand, sponge,
  // coral) are laid in the world, for the scenery that never moves.
  const stock = { hermit: 1, nerite: 1, cuttlefish: 1, octopus: 1, greenTurtle: 1, lobster: 1, star: 1, clam: 1 };
  const tank = await buildAquarium(normalizeAquarium({ quality: 'eco', rocks: 0, plants: 0, coralDensity: 0, spongeDensity: 0, algaeDensity: 0,
    decorations: [], turtleVisits: 'resident', stock }));
  try {
    const nodes = [...residents(tank).map(({ node }) => node), ...tank.anchored];
    let organic = 0;
    for (const node of nodes) node.traverse((part) => {
      const key = part.material?.customProgramCacheKey?.() ?? '';
      assert.ok(!/surface-(rock|sand|sponge|coral)/.test(key), `an animal part uses a world grain (${key})`);
      if (/surface-organic|aquarium-shell/.test(key)) organic++;
    });
    assert.ok(organic > 20, `the animals' surfaces carry the organic grain (${organic})`);
    // The grain coordinates of a vertex, as the shader computes them, before and after the animal moves.
    let root, part;
    for (const node of nodes) {
      node.traverse((p) => { if (!part && p.isMesh && !p.isInstancedMesh && /organic|shell/.test(p.material.customProgramCacheKey?.() ?? '')) part = p; });
      if (part) { root = node; break; }
    }
    const vertex = new THREE.Vector3().fromBufferAttribute(part.geometry.attributes.position, 0);
    const grainAt = () => {
      part.updateWorldMatrix(true, false);
      const e = part.matrixWorld.elements;
      return vertex.clone().multiply(new THREE.Vector3(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10])));
    };
    const worldAt = () => vertex.clone().applyMatrix4(part.matrixWorld);
    const [grain, world] = [grainAt(), worldAt()];
    root.position.x += 1.7;
    root.rotation.y += 1.1;
    assert.ok(grainAt().distanceTo(grain) < 1e-9, 'the grain is where it was on the animal');
    assert.ok(worldAt().distanceTo(world) > 1, 'while the animal has moved');
  } finally {
    tank.dispose();
  }
});
