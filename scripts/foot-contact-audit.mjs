// Headless audit of planted feet for the land habitats.
//
//   node scripts/foot-contact-audit.mjs [--habitat=all|terrarium|...] [--seconds=60] [--seed=32356] [--json]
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
const STANCE = .62, TAU = Math.PI * 2;

// The foot's offset along the body in model units at a point of its cycle (as in the shader).
function footOffset(cycle, reach) {
  if (cycle < STANCE) return reach * (STANCE * .5 - cycle);
  const swing = (cycle - STANCE) / (1 - STANCE), eased = swing * swing * (3 - 2 * swing);
  return reach * STANCE * (eased - .5);
}

export function auditFeet(habitat, seed, seconds = 60) {
  const value = normalizeAquarium({ environment: habitat });
  const settings = { ...value, ...activeHabitat(value), seed };
  const scene = new THREE.Scene(), resources = aquariumResources();
  const visibleWidth = (z) => Math.max(.7, (17.5 - z) * Math.tan(Math.PI / 10) * (2560 / 720));
  const scenery = makeHabitatScenery(scene, resources, { ...settings, plantDensity: settings.plants, rockDensity: settings.rocks }, visibleWidth);
  const fauna = makeHabitatFauna({ scene, resources, habitat, stock: settings.stock, species: SPECIES[habitat], width: visibleWidth(0),
    floorAt: scenery.floorAt, visibleWidth, decorations: scenery.nodes, staticObstacles: scenery.staticObstacles, smart: () => false,
    ecology: scenery.ecology, onContact: scenery.contact, random: seededRandom(seed ^ 82717), quality: 'eco',
    channelZ: habitatChannelZ, waterLevel: HABITAT_WATER_LEVEL });
  // The paludarium's turtles and newts swim, but walk wherever their feet reach the bottom or the bank: they
  // are followed too, and their stances count only while the legs bear the body instead of paddling, as do a
  // lizard's that swims afloat.
  const walkers = fauna.actors.filter((a) => !a.flies && (!a.swims || a.amphibious) && !a.hops && a.info.movement !== 'slither' && a.info.movement !== 'creep');
  const drifts = new Map();
  const feet = new Map(walkers.map((a) => [a, [0, Math.PI].map((phase) => ({ phase, planted: null, worst: 0 }))]));
  const world = new THREE.Vector3();
  for (let frame = 0; frame < seconds * 30; frame++) {
    fauna.update((frame + 1) / 30, 1 / 30, 1, 0);
    for (const a of walkers) {
      // Feet on a branch, up a stem, on a web or in a short flight follow other rules.
      const free = a.visible && !a.onSupport && !a.stemClimb && !a.web && !a.buzz && a.velocity > .02 && !((a.amphibious || a.surfaceSwimmer) && (a.paddle ?? 1) > .05);
      for (const foot of feet.get(a)) {
        // What is drawn: the blended step phase, heading and place of the frame.
        const beat = a.shownBeat ?? a.beat, heading = a.shownYaw ?? a.heading, place = a.renderPosition;
        const cycle = ((beat + foot.phase) / TAU % 1 + 1) % 1;
        // The fauna hands the shader the turn per step cycle and the share of the steps that carries the
        // body forward; only that share moves the foot back along the body.
        const [turnStep, share] = a.shownSteps ?? [0, 1];
        let along = footOffset(cycle, a.stride) * a.scale * share, side = (foot.phase ? -1 : 1) * a.halfZ * .6;
        // The body's turn since touchdown is undone at the planted foot, round the body's centre for the
        // foot's resting place; the offset along the body is added back afterwards.
        const swing = Math.max(0, (cycle - STANCE) / (1 - STANCE));
        const undo = turnStep * (cycle < STANCE ? cycle : STANCE * (1 - swing * swing * (3 - 2 * swing)));
        [along, side] = [along - Math.sin(undo) * side, Math.cos(undo) * side];
        // Body frame: heading measured as in the locomotion, x forward, z to the side.
        world.set(place.x + Math.cos(heading) * along + Math.sin(heading) * side, 0, place.z - Math.sin(heading) * along + Math.cos(heading) * side);
        if (free && cycle < STANCE) {
          if (!foot.planted) { foot.planted = world.clone(); foot.worst = 0; }
          else foot.worst = Math.max(foot.worst, foot.planted.distanceTo(world));
        } else if (foot.planted) {
          const list = drifts.get(a.info.id) ?? [];
          list.push(foot.worst / Math.max(.01, a.stride * a.scale));
          drifts.set(a.info.id, list);
          foot.planted = null;
        }
      }
    }
  }
  scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); });
  resources.dispose();
  return [...drifts].map(([id, list]) => {
    list.sort((p, q) => p - q);
    return { id, stances: list.length, median: list[Math.floor(list.length / 2)], p95: list[Math.floor(list.length * .95)] };
  }).sort((p, q) => q.p95 - p.p95);
}

// Run as a script, not when a test imports auditFeet.
if (process.argv[1]?.endsWith('foot-contact-audit.mjs')) {
  const habitats = !options.habitat || options.habitat === 'all' ? ['terrarium', 'vivarium', 'paludarium', 'alien', 'rainforest'] : [options.habitat];
  const report = {};
  for (const habitat of habitats) report[habitat] = auditFeet(habitat, Number(options.seed ?? 24437 + 7919), Number(options.seconds ?? 60));
  if (options.json) console.log(JSON.stringify(report, null, 2));
  else {
    for (const [habitat, rows] of Object.entries(report)) {
      console.log(`\n${habitat}: drift of a planted foot as a share of the stride`);
      console.log('species'.padEnd(20), 'stances'.padStart(8), 'median'.padStart(8), 'p95'.padStart(8));
      for (const row of rows) console.log(row.id.padEnd(20), String(row.stances).padStart(8), row.median.toFixed(3).padStart(8), row.p95.toFixed(3).padStart(8));
    }
  }
}
