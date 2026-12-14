// Headless audit of planted feet for the land habitats.
//
//   node scripts/foot-contact-audit.mjs [--habitat=all|terrarium|...] [--seconds=60] [--seed=32356] [--rate=30|60|irregular] [--dense] [--smart] [--json]
//
// Each walker is followed with the same foot formula as the animal shader: a foot is planted for the
// first 62 % of its cycle, and while planted its offset along the body cancels the body's travel. For
// every stance the audit records how far the planted foot moves in the world between touchdown and lift
// off, and reports, per species, the median and the 95th percentile of that drift as a share of the
// stride. Straight walking should give almost nothing; turns on the spot and braking show up here.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { normalizeAquarium, activeHabitat } = require('../src/shared/aquarium.js');
const { SPECIES } = require('../src/shared/habitat-fauna.js');
const THREE = await import('../node_modules/three/build/three.module.js');
const { aquariumResources, seededRandom } = await import('../src/renderer/aquarium-materials.mjs');
const { makeHabitatScenery, habitatChannelZ, HABITAT_WATER_LEVEL } = await import('../src/renderer/habitat-scenery.mjs');
const { makeHabitatFauna } = await import('../src/renderer/habitat-fauna.mjs');

const options = Object.fromEntries(process.argv.slice(2).map((arg) => {
  const [key, ...value] = arg.replace(/^--/, '').split('=');
  return [key, value.length ? value.join('=') : 'true'];
}));
const { framePeriods } = require('./habitat-review-clock.cjs');
const STANCE = .62, TAU = Math.PI * 2;

// The foot's offset along the body in model units at a point of its cycle (as in the shader).
function footOffset(cycle, reach) {
  if (cycle < STANCE) return reach * (STANCE * .5 - cycle);
  const swing = (cycle - STANCE) / (1 - STANCE), eased = swing * swing * (3 - 2 * swing);
  return reach * STANCE * (eased - .5);
}

// A fast gait can complete its entire airborne phase between two samples.
// Consecutive planted samples may therefore belong to different strides.
export function sampleStance(foot, phase, grounded, world, stride, readings) {
  const step = Math.floor(phase);
  if (foot.planted && (!grounded || step !== foot.step)) {
    if (foot.samples > 1) readings.drifts.push(foot.worst / Math.max(.01, stride));
    else readings.singleFrames++;
    foot.planted = null;
  }
  if (!grounded) return;
  if (!foot.planted) {
    foot.planted = world.clone();
    foot.step = step;
    foot.worst = 0;
    foot.samples = 1;
  } else {
    foot.worst = Math.max(foot.worst, foot.planted.distanceTo(world));
    foot.samples++;
  }
}

export function auditFeet(habitat, seed, seconds = 60, run = {}) {
  const periods = framePeriods(run.rate);
  if (!Number.isFinite(seconds) || seconds <= 0) throw new RangeError('Expected positive seconds');
  const value = normalizeAquarium({ environment: habitat });
  const stock = run.dense && require('./habitat-load.cjs').populations().find(row => row.id === habitat)?.stock;
  const settings = { ...value, ...activeHabitat(value), ...(stock ? { stock } : {}), seed };
  const scene = new THREE.Scene(), resources = aquariumResources();
  const visibleWidth = (z) => Math.max(.7, (17.5 - z) * Math.tan(Math.PI / 10) * (2560 / 720));
  const scenery = makeHabitatScenery(scene, resources, { ...settings, plantDensity: settings.plants, rockDensity: settings.rocks }, visibleWidth);
  const fauna = makeHabitatFauna({ scene, resources, habitat, stock: settings.stock, species: SPECIES[habitat], width: visibleWidth(0),
    floorAt: scenery.floorAt, visibleWidth, decorations: scenery.nodes, staticObstacles: scenery.staticObstacles, smart: () => Boolean(run.smart),
    ecology: scenery.ecology, onContact: scenery.contact,
    foodRandom: habitat === 'paludarium' && run.smart ? seededRandom(seed ^ 19187) : null, random: seededRandom(seed ^ 82717), quality: 'eco',
    channelZ: habitatChannelZ, waterLevel: HABITAT_WATER_LEVEL });
  // The paludarium's turtles and newts swim, but walk wherever their feet reach the bottom or the bank: they
  // are followed too, and their stances count only while the legs bear the body instead of paddling, as do a
  // lizard's that swims afloat.
  const walkers = fauna.actors.filter((a) => !a.flies && (!a.swims || a.amphibious) && !a.hops && a.info.movement !== 'slither' && a.info.movement !== 'creep');
  const records = new Map(walkers.map(a => [a.info.id, { drifts: [], singleFrames: 0 }]));
  const feet = new Map(walkers.map((a) => [a, [0, Math.PI].map((phase) => ({ phase, planted: null, worst: 0 }))]));
  const world = new THREE.Vector3();
  let elapsed = 0;
  for (let frame = 0; elapsed < seconds - 1e-9; frame++) {
    const delta = Math.min(periods[frame % periods.length], seconds - elapsed);
    elapsed += delta;
    fauna.update(elapsed, delta, 1, 0);
    run.observe?.(fauna,elapsed,delta);
    for (const a of walkers) {
      // Feet on a branch, up a stem, on a web or in a short flight follow other rules.
      const free = a.visible && !a.onSupport && !a.stemClimb && !a.web && !a.buzz && a.velocity > .02 && !((a.amphibious || a.surfaceSwimmer) && (a.paddle ?? 1) > .05);
      for (const foot of feet.get(a)) {
        // What is drawn: the blended step phase, heading and place of the frame.
        const beat = a.shownBeat ?? a.beat, heading = a.shownYaw ?? a.heading, place = a.renderPosition;
        const phase = (beat + foot.phase) / TAU;
        const cycle = phase - Math.floor(phase);
        // The fauna hands the shader the turn per step cycle and the share of the steps that carries the
        // body forward; only that share moves the foot back along the body.
        const [turnStep, share] = a.shownSteps ?? [0, 1];
        let along = footOffset(cycle, a.stride) * a.scale * share, side = (foot.phase ? -1 : 1) * a.halfZ * .6;
        // The body's turn since touchdown is undone at the planted foot, round the body's centre for the
        // foot's resting place; the offset along the body is added back afterwards.
        const swing = Math.max(0, (cycle - STANCE) / (1 - STANCE));
        const k=6*a.footIndex+(foot.phase ? 3 : 0);
        const undo = turnStep * (cycle < STANCE ? cycle : STANCE * (1 - swing * swing * (3 - 2 * swing))) + a.footOffsets[k+2];
        [along, side] = [along - Math.sin(undo) * side, Math.cos(undo) * side];
        // Read back the same residual applied to the sole by the vertex shader.
        along+=a.footOffsets[k]*a.scale;
        side+=a.footOffsets[k+1]*a.scale;
        // Body frame: heading measured as in the locomotion, x forward, z to the side.
        world.set(place.x + Math.cos(heading) * along + Math.sin(heading) * side, 0, place.z - Math.sin(heading) * along + Math.cos(heading) * side);
        sampleStance(foot, phase, free && cycle < STANCE, world, a.stride * a.scale, records.get(a.info.id));
      }
    }
  }
  scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); });
  resources.dispose();
  return [...records].filter(([, row]) => row.drifts.length).map(([id, {drifts: list, singleFrames}]) => {
    list.sort((p, q) => p - q);
    return { id, stances: list.length, singleFrames, median: list[Math.floor(list.length / 2)], p95: list[Math.floor(list.length * .95)] };
  }).sort((p, q) => q.p95 - p.p95);
}

// Run as a script, not when a test imports auditFeet.
if (process.argv[1]?.endsWith('foot-contact-audit.mjs')) {
  const habitats = !options.habitat || options.habitat === 'all' ? ['terrarium', 'vivarium', 'paludarium', 'alien', 'rainforest'] : [options.habitat];
  const report = {};
  const run = { rate: options.rate ?? '30', smart: options.smart === 'true', dense: options.dense === 'true' };
  for (const habitat of habitats) report[habitat] = auditFeet(habitat, Number(options.seed ?? 24437 + 7919), Number(options.seconds ?? 60), run);
  if (options.json) console.log(JSON.stringify(report, null, 2));
  else {
    for (const [habitat, rows] of Object.entries(report)) {
      console.log(`\n${habitat} (${run.rate}, ${run.dense ? 'dense' : 'default'}, Smart ${run.smart}): drift of a planted foot as a share of the stride`);
      console.log('species'.padEnd(20), 'stances'.padStart(8), 'single'.padStart(8), 'median'.padStart(8), 'p95'.padStart(8));
      for (const row of rows) console.log(row.id.padEnd(20), String(row.stances).padStart(8), String(row.singleFrames).padStart(8), row.median.toFixed(3).padStart(8), row.p95.toFixed(3).padStart(8));
    }
  }
}
