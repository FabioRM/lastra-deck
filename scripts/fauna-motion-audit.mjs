// Headless motion audit for the five land habitats.
//
//   node scripts/fauna-motion-audit.mjs [--habitat=all|terrarium|...] [--seconds=120] [--rate=30|60|irregular]
//                                       [--seeds=3] [--smart=off|on|both] [--json]
//
// Each habitat is built with its default stock and generated scenery, simulated without a window and
// projected through the panel camera (2560 × 720, with the same slow sway). For every species it
// reports the longest stop outside a declared rest (rest, perch, branch, grazing, between hops), the
// largest step and turn between frames, and the time spent pinned at the sides of the view. Judge
// "stuck" by what the panel shows: an animal crossing the view towards the back barely moves in pixels.
import * as THREE from '../node_modules/three/build/three.module.js';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { normalizeAquarium, activeHabitat } = require('../src/shared/aquarium.js');
const { SPECIES } = require('../src/shared/habitat-fauna.js');
const { aquariumResources, seededRandom } = await import('../src/renderer/aquarium-materials.mjs');
const { makeHabitatScenery, habitatChannelZ, HABITAT_WATER_LEVEL } = await import('../src/renderer/habitat-scenery.mjs');
const { makeHabitatFauna } = await import('../src/renderer/habitat-fauna.mjs');

const options = Object.fromEntries(process.argv.slice(2).map((arg) => {
  const [key, value = 'true'] = arg.replace(/^--/, '').split('=');
  return [key, value];
}));
const HABITATS = ['terrarium', 'vivarium', 'paludarium', 'alien', 'rainforest'];
const habitats = !options.habitat || options.habitat === 'all' ? HABITATS : options.habitat.split(',');
const seconds = Number(options.seconds ?? 120);
const seeds = Number(options.seeds ?? 3);
const rate = options.rate ?? '30';
const smartModes = options.smart === 'on' ? [true] : options.smart === 'off' ? [false] : [false, true];
const WIDTH = 2560, HEIGHT = 720;

function frameDelta(index, rate) {
  if (rate === 'irregular') return [1 / 30, 1 / 60, 1 / 24, 1 / 45, 1 / 30, .05][index % 6];
  return 1 / Number(rate);
}

export function auditHabitat(habitat, seed, smart, run = {}) {
  const value = normalizeAquarium({ environment: habitat });
  const settings = { ...value, ...activeHabitat(value), seed };
  if (run.stock) settings.stock = run.stock;
  const scene = new THREE.Scene(), resources = aquariumResources();
  const section = habitat === 'paludarium';
  const camera = new THREE.PerspectiveCamera(36, WIDTH / HEIGHT, .12, 150);
  const eyeZ = 17.5, eyeY = section ? .91 : 4.8;
  const target = new THREE.Vector3(0, section ? .44 : 2.65, -5.2);
  camera.position.set(0, eyeY, eyeZ);
  camera.lookAt(target);
  const slope = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect;
  const visibleWidth = (z) => Math.max(.7, (eyeZ - z) * slope);
  const width = visibleWidth(0);
  const scenery = makeHabitatScenery(scene, resources, { ...settings, plantDensity: settings.plants,
    rockDensity: settings.rocks }, visibleWidth);
  const fauna = makeHabitatFauna({ scene, resources, habitat, stock: settings.stock, species: SPECIES[habitat], width,
    floorAt: scenery.floorAt, visibleWidth, decorations: scenery.nodes, staticObstacles: scenery.staticObstacles,
    smart: () => smart, ecology: scenery.ecology, onContact: scenery.contact,
    foodRandom: section ? seededRandom(seed ^ 19187) : null, random: seededRandom(seed ^ 82717), quality: 'eco',
    channelZ: habitatChannelZ, waterLevel: HABITAT_WATER_LEVEL });
  const tracks = new Map();
  const ndc = new THREE.Vector3(), attitude = new THREE.Quaternion(), euler = new THREE.Euler();
  let time = 0;
  for (let index = 0; time < (run.seconds ?? seconds); index++) {
    const delta = frameDelta(index, run.rate ?? rate);
    time += delta;
    camera.position.x = Math.sin(time * .085) * Math.min(.60, width * .045);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    fauna.update(time, delta, .68, .3);
    for (const actor of fauna.actors) {
      if (!actor.visible) continue;
      const position = actor.renderPosition;
      ndc.copy(position).project(camera);
      const screen = { x: (ndc.x + 1) * WIDTH / 2, y: (1 - ndc.y) * HEIGHT / 2 };
      const track = tracks.get(actor) ?? { id: actor.info.id, stall: 0, longestStall: 0, step: 0, turn: 0, pinned: 0, longestPinned: 0 };
      if (track.position) {
        const step = position.distanceTo(track.position);
        const pixels = Math.hypot(screen.x - track.screen.x, screen.y - track.screen.y);
        const loading = actor.hops && fauna.stateOf(actor) === 'crouch';
        const declared = actor.rest > 0 || actor.onSupport || (actor.hops && (actor.jumpWait > 0 || actor.rockHop))
          || actor.grazingUntil > time - 1;
        // Still: slower than a third of the animal's own walking pace, and never more than 3 cm/s.
        const still = step / delta < Math.min(.03, actor.gait[0] * actor.pace * .3);
        // Preserve the original reading alongside the bounded, animated pre-jump gesture.
        track.raw = still && !declared ? (track.raw ?? 0) + delta : 0;
        track.longestRaw = Math.max(track.longestRaw ?? 0, track.raw);
        track.stall = still && !declared && !loading ? track.stall + delta : 0;
        if (options.trace === actor.info.id && track.stall > .3 && Math.abs(track.stall % .5) < delta) {
          console.log(`${actor.info.id} t=${time.toFixed(2)} stall=${track.stall.toFixed(2)} v=${actor.velocity.toFixed(3)} rest=${actor.rest.toFixed(2)}`
            + ` goal=${Math.hypot(actor.goalX - actor.x, actor.goalZ - actor.z).toFixed(2)} man=${actor.maneuver} jump=${actor.jumpPhase?.toFixed?.(2)}`
            + ` wait=${actor.jumpWait?.toFixed?.(2)} turn=${actor.turnRate.toFixed(2)} stuck=${actor.stuck?.toFixed?.(2)} touch=${actor.touchX}`
            + ` climb=${actor.climbTarget ? actor.climbTarget.stage : '-'} stem=${actor.stemClimb?.stage ?? '-'} allowed=${actor.lastAllowed}`
            + ` edge=${(Math.abs(actor.x)/visibleWidth(actor.z)).toFixed(4)} x=${actor.x.toFixed(2)} z=${actor.z.toFixed(2)} ndc=${ndc.x.toFixed(2)} sup=${actor.onSupport} intent=${actor.intent} graze=${actor.grazingUntil} plan=${actor.planIn?.toFixed?.(2)} course=${actor.hasCourse}`);
        }
        track.longestStall = Math.max(track.longestStall, track.stall);
        if (options.trace === actor.info.id && (step > .2 || options.from && time > Number(options.from) && time < Number(options.from) + .5)) {
          console.log(`${actor.info.id} t=${time.toFixed(2)} JUMP=${step.toFixed(3)} from=${track.position.toArray().map((v) => v.toFixed(2))} to=${position.toArray().map((v) => v.toFixed(2))}`
            + ` state=${fauna.stateOf?.(actor)} intent=${actor.intent} sup=${actor.onSupport} stem=${actor.stemClimb?.stage} climb=${actor.climbTarget?.stage} offset=${actor.climbOffset?.toFixed?.(2)} base=${actor.base.toFixed(2)} y=${actor.y.toFixed(2)} bridge=${actor.bridge ? JSON.stringify({u:actor.bridge.u, t:actor.bridge.time ?? actor.bridge.duration}) : "-"} supLen=${actor.support?.length?.toFixed?.(2)} supT=${actor.supportT?.toFixed?.(3)} v=${actor.velocity.toFixed(3)}`);
        }
        track.step = Math.max(track.step, step);
        // The turn of the whole attitude, so the same attitude written another way (a frog stepping off
        // a stem) is no turn at all.
        attitude.setFromEuler(euler.set(actor.roll, actor.heading, actor.pitch, 'YXZ'));
        const turn = attitude.angleTo(track.attitude);
        if (options.trace === actor.info.id && turn > .2) {
          console.log(`${actor.info.id} t=${time.toFixed(2)} turn=${turn.toFixed(3)} heading=${actor.oldYaw.toFixed(2)}>${actor.heading.toFixed(2)}`
            + ` pitch=${actor.oldPitch.toFixed(2)}>${actor.pitch.toFixed(2)} roll=${actor.oldRoll.toFixed(2)}>${actor.roll.toFixed(2)}`
            + ` state=${fauna.stateOf?.(actor)} intent=${actor.intent} hop=${actor.rockHop ? 'rock' : ''} jump=${actor.jumpPhase?.toFixed?.(2)} sup=${actor.onSupport}`);
        }
        track.turn = Math.max(track.turn, turn);
        const atSide = Math.abs(ndc.x) > .92;
        track.pinned = atSide && (pixels / delta < 8 || step / delta < .08) && !declared ? track.pinned + delta : 0;
        track.longestPinned = Math.max(track.longestPinned, track.pinned);
      }
      track.position = position.clone();
      track.screen = screen;
      track.attitude = (track.attitude ?? new THREE.Quaternion()).setFromEuler(euler.set(actor.roll, actor.heading, actor.pitch, 'YXZ'));
      tracks.set(actor, track);
    }
  }
  scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); });
  resources.dispose();
  const bySpecies = new Map();
  for (const track of tracks.values()) {
    const entry = bySpecies.get(track.id) ?? { id: track.id, stall: 0, step: 0, turn: 0, pinned: 0 };
    entry.rawStall = Math.max(entry.rawStall ?? 0, track.longestRaw ?? 0);
    entry.stall = Math.max(entry.stall, track.longestStall);
    entry.step = Math.max(entry.step, track.step);
    entry.turn = Math.max(entry.turn, track.turn);
    entry.pinned = Math.max(entry.pinned, track.longestPinned);
    bySpecies.set(track.id, entry);
  }
  return [...bySpecies.values()];
}

if (process.argv[1] && import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/').replace(/^\//, '')}`) {
  const report = {};
  for (const habitat of habitats) {
    const merged = new Map();
    for (let seed = 1; seed <= seeds; seed++) {
      for (const smart of smartModes) {
        for (const entry of auditHabitat(habitat, 24437 + seed * 7919, smart)) {
          const previous = merged.get(entry.id) ?? { id: entry.id, stall: 0, step: 0, turn: 0, pinned: 0 };
          for (const key of ['stall', 'step', 'turn', 'pinned']) previous[key] = Math.max(previous[key], entry[key]);
          merged.set(entry.id, previous);
        }
      }
    }
    report[habitat] = [...merged.values()].sort((a, b) => b.stall - a.stall);
  }
  if (options.json) console.log(JSON.stringify(report, null, 2));
  else {
    for (const [habitat, entries] of Object.entries(report)) {
      console.log(`\n${habitat} (${rate} Hz, ${seconds} s × ${seeds} seeds, smart ${smartModes.join('/')})`);
      console.log('species'.padEnd(20), 'stall s'.padStart(8), 'step'.padStart(7), 'turn'.padStart(7), 'pinned s'.padStart(9));
      for (const entry of entries.slice(0, 12)) {
        console.log(entry.id.padEnd(20), entry.stall.toFixed(2).padStart(8), entry.step.toFixed(3).padStart(7),
          entry.turn.toFixed(3).padStart(7), entry.pinned.toFixed(2).padStart(9));
      }
    }
  }
}
