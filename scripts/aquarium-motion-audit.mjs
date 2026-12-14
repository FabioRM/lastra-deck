// Headless motion audit for the aquarium.
//
//   node scripts/aquarium-motion-audit.mjs [--preset=all|reef,forest,...] [--settings=<saved file>] [--seconds=60]
//                                          [--rate=30|60|irregular] [--json]
//
// The tank is built as createAquarium builds it (scenery, decorations, fish, turtles and the other
// residents, with the same options), simulated without a window in the panel's own frame steps, and
// every animal is projected through the panel camera (2560 × 720, with the same slow sway). Food is
// dropped and the glass touched now and then, so bites, retreats, shut shells and scattering shoals
// are part of every run. For every species it reports, judged by what the panel shows:
//   stall   the longest time an animal stood still outside a declared rest (the stays of
//           invertebrates: rest, inspect, display, clean); fish and turtles have no declared rest;
//   hang    the longest time a swimmer stood still in mid water, rest or not;
//   step    the largest jump between two frames, in the world and in pixels;
//   turn    the largest turn of the body between two frames;
//   pose    the fastest turn of a part (claw, antenna, arm, fin, flipper), in radians a second;
//   limb    the fastest move of a segment of the instanced legs, in body units a second;
//   pinned  the longest time spent still against a side of the view;
//   reach   how far towards each side of the view the crawlers got, in screen coordinates.
// --settings reads a saved Lastra aquarium file ({ settings: … } or the settings alone), such as a copy
// of the user's own, so the audit can be run on the tank the panel actually shows.
import * as THREE from '../node_modules/three/build/three.module.js';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { normalizeAquarium, applyAquariumPreset } = require('../src/shared/aquarium.js');
const { aquariumResources, seededRandom } = await import('../src/renderer/aquarium-materials.mjs');
const { floorAt, makeHabitat } = await import('../src/renderer/aquarium-habitat.mjs');
const { makeDecorations } = await import('../src/renderer/aquarium-decorations.mjs');
const { makeFish } = await import('../src/renderer/aquarium-fish.mjs');
const { makeInhabitants } = await import('../src/renderer/aquarium-inhabitants.mjs');
const { makeTurtles } = await import('../src/renderer/aquarium-turtles.mjs');
const { createFoodSimulation } = await import('../src/renderer/aquarium-feeding.mjs');
const { aquariumObstacles } = await import('../src/renderer/aquarium-obstacles.mjs');
const { loadBoulderGeometry } = await import('../src/renderer/aquarium-textures.mjs');
const { viewMiddle, DEPTHS, CURRENTS, EYE_Z } = await import('../src/renderer/aquarium-scene.mjs');
const { biteUniform, makeGrazingBites } = await import('../src/renderer/aquarium-grazing.mjs');

export const PRESETS = ['reef', 'forest', 'river', 'atoll', 'wreck', 'riverbank', 'pond'];
export const WIDTH = 2560, HEIGHT = 720;
// The invertebrates' declared stays; everything else is meant to be on the move.
const MOVING = new Set(['feed', 'roam', 'hop', 'retreat', 'approach']);
const SHELTERS = ['arch', 'wreck', 'ruins', 'boulders', 'driftwood', 'jar', 'sponge'];

export function presetSettings(preset, extra = {}) {
  return applyAquariumPreset(normalizeAquarium({ quality: 'balanced', ...extra }), preset);
}

// The settings of a saved aquarium file, or of the settings object alone.
export function savedSettings(file) {
  const saved = JSON.parse(readFileSync(file, 'utf8'));
  return normalizeAquarium({ ...(saved.settings ?? saved), environment: 'aquarium' });
}

// The tank as createAquarium wires it, without a renderer. `settings` are normalized aquarium settings.
export async function buildAquarium(settings, { boulders = true } = {}) {
  const scene = new THREE.Scene(), resources = aquariumResources();
  const flow = CURRENTS[settings.current];
  const depth = DEPTHS[settings.depth];
  const uniforms = { tankTime: { value: 0 }, tankLight: { value: .76 }, tankNight: { value: 0 }, tankFlow: { value: flow },
    tankNeon: { value: 1 }, tankDisturbance: { value: new THREE.Vector4(0, 0, 0, -10) },
    tankContacts: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, -100, 0, 0)) }, tankBites: biteUniform(),
    tankRockMap: { value: null }, tankSandMap: { value: null }, surfaceHeight: { value: depth.waterline } };
  const ratio = WIDTH / HEIGHT;
  const camera = new THREE.PerspectiveCamera(depth.lens, ratio, .12, 110);
  camera.position.set(.22, depth.eye, EYE_Z);
  const target = new THREE.Vector3(.50, depth.aim, -5.2);
  camera.lookAt(target);
  const slope = Math.tan(THREE.MathUtils.degToRad(depth.lens / 2)) * ratio;
  const visibleWidth = (z) => Math.max(.7, (EYE_Z - z) * slope);
  const middle = viewMiddle(camera, depth.waterline * .5);
  const width = visibleWidth(0);
  const parallax = Math.min(.74, width * .052);
  const textures = { boulderGeometry: boulders ? await loadBoulderGeometry(resources) : null };
  const obstacles = aquariumObstacles();
  const { banks: habitat } = makeHabitat(scene, resources, uniforms, settings, seededRandom(settings.seed), visibleWidth, textures, obstacles);
  const { nodes: decorations } = makeDecorations(scene, resources, uniforms, floorAt, width, settings.decorations,
    seededRandom(settings.seed ^ 72289), settings.quality, obstacles, settings.plantsOnly);
  const food = createFoodSimulation({ random: seededRandom(settings.seed ^ 31071), floor: floorAt, flow, obstacles });
  const visitors = [], swimmingContacts = new Map(), emitters = [], anemones = [], cleaners = [], burrows = [];
  scene.traverse((node) => { if (node.name === 'anemone') anemones.push(node.position); });
  const shelters = decorations.filter((node) => SHELTERS.includes(node.userData.decoration));
  const seenPoint = new THREE.Vector3();
  const seen = (position, margin) => {
    seenPoint.copy(position).project(camera);
    return Math.abs(seenPoint.x) - margin / visibleWidth(position.z) <= 1;
  };
  const puff = () => {}, touchSurface = () => {};
  const firstSwimmer = scene.children.length;
  const animateFish = makeFish(scene, resources, uniforms, settings, seededRandom(settings.seed ^ 82717), width, habitat, food,
    { visibleWidth, viewCentre: middle.at, waterline: depth.waterline, obstacles, smart: () => settings.smartAnimals, visitors,
      swimmingContacts, emitters, edgeExits: true, anemones, shelters, cleaners, burrows, puff, surface: touchSurface, current: flow, seen });
  const animateTurtles = makeTurtles(scene, resources, uniforms, settings, seededRandom(settings.seed ^ 8139), visibleWidth,
    { visitors, swimmingContacts, obstacles, smart: () => settings.smartAnimals, waterline: depth.waterline, current: flow,
      scare: (x, y, z, radius) => animateFish.startle?.(x, y, z, radius, .5), surface: touchSurface });
  animateTurtles(0, 1);
  const swimmers = scene.children.slice(firstSwimmer).filter((node) => node !== animateFish.school);
  const beforeInhabitants = scene.children.length;
  const animateInhabitants = makeInhabitants(scene, resources, uniforms, settings, seededRandom(settings.seed ^ 52773), width, habitat, food,
    { smart: () => settings.smartAnimals, obstacles, visibleWidth, viewCentre: middle.at, waterline: depth.waterline, swimmers,
      current: flow, visitors, swimmingContacts, emitters, cleaners, burrows, puff, mark: () => {}, shelters,
      scare: (x, y, z, radius) => animateFish.startle?.(x, y, z, radius, .7) });
  const grazing = makeGrazingBites(uniforms.tankBites, swimmingContacts, visitors);
  const visitorNodes = new Set(visitors.map((visitor) => visitor.node));
  // Shells fixed to the bed: what makeInhabitants added that does not move about.
  const anchored = scene.children.slice(beforeInhabitants).filter((node) => node.isGroup && !visitorNodes.has(node));
  let elapsed = 0;
  return {
    scene, camera, settings, uniforms, obstacles, food, visitors, swimmingContacts, anchored, visibleWidth, middle, waterline: depth.waterline,
    grazing,
    get elapsed() { return elapsed; },
    // One panel frame, as the scene's draw runs it: the simulation in steps of at most 1/40 s, then the camera sway.
    frame(delta, light = 1) {
      const steps = Math.max(1, Math.ceil(delta / (1 / 40))), step = delta / steps;
      middle.update();
      for (let i = 0; i < steps; i++) {
        elapsed += step;
        uniforms.tankTime.value = elapsed;
        if (food.active()) food.step(step);
        animateTurtles(elapsed, light);
        animateFish(step, light);
        animateInhabitants(elapsed, step, light);
      }
      grazing.update(elapsed);
      const sway = Math.sin(elapsed * .102);
      camera.position.x = .22 + sway * parallax;
      camera.position.y = depth.eye + Math.sin(elapsed * .16) * .10;
      target.x = .50 + sway * parallax * .32;
      camera.lookAt(target);
      camera.updateMatrixWorld();
    },
    // A tap on the glass at a point of the bed, as feed() does it: food falls and the animals near it react.
    touch(x, z) {
      if (!food.drop(x, z, depth.waterline, settings.feedType, settings.portion)) return false;
      animateFish.startle?.(x, depth.waterline - .55, z);
      animateInhabitants.startle?.(x, z);
      animateTurtles.startle?.(x, z);
      return true;
    },
    dispose() {
      scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); });
      resources.dispose();
    },
  };
}

// Everything that moves, with a name and the object that carries its place and attitude.
export function residents(tank) {
  const list = [];
  let turtle = 0;
  const turtleIds = [...Array(tank.settings.stock.greenTurtle).fill('greenTurtle'), ...Array(tank.settings.stock.hawksbill).fill('hawksbill')];
  for (const [mesh, actor] of tank.swimmingContacts) {
    if (actor.behaviour) list.push({ id: actor.id, kind: 'fish', node: mesh, actor, swims: true });
    else if (actor.fins) list.push({ id: turtleIds[turtle++] ?? 'turtle', kind: 'turtle', node: actor.node, actor, swims: true });
  }
  for (const actor of tank.visitors) {
    if (actor.profile) list.push({ id: actor.id, kind: 'invertebrate', node: actor.node, actor, swims: Boolean(actor.profile.swim) });
  }
  return list;
}

function frameDelta(rate, index) {
  if (rate === 'irregular') return [1 / 30, 1 / 60, 1 / 24, 1 / 45, 1 / 30, .05][index % 6];
  return 1 / Number(rate);
}

const ndc = new THREE.Vector3(), partTurn = new THREE.Quaternion();

// Runs a built tank for `seconds` and measures every resident on the panel. `touches` are [time, x, z]
// taps on the glass; by default one at a third and one at two thirds of the run, at the middle of the view.
export function auditTank(tank, { seconds = 60, rate = 30, light = 1, touches, trace } = {}) {
  const animals = residents(tank);
  const plan = (touches ?? [[seconds / 3, 0, -1], [seconds * 2 / 3, 3, 1.5]]).map(([at, x, z]) => ({ at, x, z, done: false }));
  const tracks = new Map(animals.map((animal) => [animal, {
    stall: 0, longestStall: 0, hang: 0, longestHang: 0, window: [], step: 0, pixels: 0, turn: 0, pose: 0, limb: 0, pinned: 0, longestPinned: 0,
    left: 0, right: 0, visible: 0, parts: new Map(),
  }]));
  let time = 0;
  for (let index = 0; time < seconds; index++) {
    const delta = frameDelta(rate, index);
    time += delta;
    for (const touch of plan) if (!touch.done && time >= touch.at) touch.done = tank.touch(tank.middle.at(touch.z) + touch.x, touch.z) || true;
    tank.frame(delta, light);
    for (const animal of animals) {
      const track = tracks.get(animal), { node, actor } = animal;
      if (!node.visible) { track.position = null; track.hang = track.stall = track.pinned = 0; track.window.length = 0; continue; }
      track.visible += delta;
      const position = node.position;
      ndc.copy(position).project(tank.camera);
      const screen = { x: (ndc.x + 1) * WIDTH / 2, y: (1 - ndc.y) * HEIGHT / 2 };
      if (animal.kind === 'invertebrate' && !animal.swims) {
        track.left = Math.min(track.left, ndc.x);
        track.right = Math.max(track.right, ndc.x);
      }
      // Seen on the panel: what happens out of view (a fish turning round or coming back from the other
      // side) is allowed to be abrupt.
      const inView = Math.abs(ndc.x) <= 1.02 && Math.abs(ndc.y) <= 1.05 && ndc.z < 1;
      // Parts of the body (claws, antennae, arms, fins, flippers, and the instanced legs) are compared with
      // the last frame, as speeds: a part that snaps shows the same jump at any frame rate.
      if (animal.kind !== 'fish') {
        const measure = track.position && inView && track.inView;
        node.traverse((part) => {
          if (part === node) return;
          const last = track.parts.get(part);
          if (part.isInstancedMesh) {
            const array = part.instanceMatrix.array;
            if (last && measure) {
              let move = 0;
              for (let i = 0; i < part.count * 16; i += 16) {
                move = Math.max(move, Math.hypot(array[i + 12] - last[i + 12], array[i + 13] - last[i + 13], array[i + 14] - last[i + 14]));
              }
              track.limb = Math.max(track.limb, move / delta);
            }
            if (last) last.set(array);
            else track.parts.set(part, Float32Array.from(array));
            return;
          }
          if (last && measure) {
            const spin = last.angleTo(part.quaternion) / delta;
            track.pose = Math.max(track.pose, spin);
            if (trace === animal.id && spin > 12) console.log(`${animal.id} t=${time.toFixed(2)} part #${node.children.indexOf(part)}`
              + ` at ${part.position.toArray().map((v) => v.toFixed(2))} of ${part.parent === node ? 'body' : part.parent.type}`
              + ` turned at ${spin.toFixed(1)} rad/s mode=${actor.mode ?? '-'} ndc=${ndc.x.toFixed(2)}`);
          }
          if (last) last.copy(part.quaternion);
          else track.parts.set(part, part.quaternion.clone());
        });
      }
      if (track.position) {
        const step = position.distanceTo(track.position);
        const pixels = Math.hypot(screen.x - track.screen.x, screen.y - track.screen.y);
        const turn = partTurn.copy(node.quaternion).angleTo(track.attitude);
        if (inView && track.inView) {
          track.step = Math.max(track.step, step);
          track.pixels = Math.max(track.pixels, pixels);
          track.turn = Math.max(track.turn, turn);
          if (trace === animal.id && (step > .2 || turn > .25)) {
            console.log(`${animal.id} t=${time.toFixed(2)} step=${step.toFixed(3)} px=${pixels.toFixed(1)} turn=${turn.toFixed(3)}`
              + ` at=${position.toArray().map((v) => v.toFixed(2))} ndc=${ndc.x.toFixed(2)},${ndc.y.toFixed(2)}`
              + ` rot=${track.rotation.map((v) => v.toFixed(2))}>${node.rotation.toArray().slice(0, 3).map((v) => v.toFixed(2))}`
              + ` mode=${actor.mode ?? actor.activity?.kind ?? '-'}`);
          }
        }
        const declared = animal.kind === 'invertebrate' && !MOVING.has(actor.mode);
        // Still: under 3 cm/s in the water and under 4 px/s on the panel.
        const still = step / delta < .03 && pixels / delta < 4;
        track.stall = still && !declared ? track.stall + delta : 0;
        track.longestStall = Math.max(track.longestStall, track.stall);
        // Hanging in mid water: a swimmer clear of the bed that has covered under 8 mm in the last second.
        track.window.push(step);
        let travelled = 0, span = 0;
        for (let i = track.window.length - 1; i >= 0 && span < 1; i--, span += delta) travelled += track.window[i];
        if (track.window.length > 90) track.window.shift();
        const afloat = animal.swims && position.y - floorAt(position.x, position.z) > .25;
        track.hang = afloat && span >= 1 - 1e-6 && travelled < .008 ? track.hang + delta : 0;
        track.longestHang = Math.max(track.longestHang, track.hang);
        const atSide = Math.abs(ndc.x) > .92;
        track.pinned = atSide && still && !declared ? track.pinned + delta : 0;
        track.longestPinned = Math.max(track.longestPinned, track.pinned);
      }
      track.position = (track.position ?? new THREE.Vector3()).copy(position);
      track.inView = inView;
      track.screen = screen;
      track.attitude = (track.attitude ?? new THREE.Quaternion()).copy(node.quaternion);
      track.rotation = node.rotation.toArray().slice(0, 3);
    }
  }
  const bySpecies = new Map();
  for (const animal of animals) {
    const track = tracks.get(animal);
    const entry = bySpecies.get(animal.id) ?? { id: animal.id, kind: animal.kind, stall: 0, hang: 0, step: 0, pixels: 0, turn: 0, pose: 0,
      limb: 0, pinned: 0, left: 0, right: 0, visible: 0 };
    entry.stall = Math.max(entry.stall, track.longestStall);
    entry.hang = Math.max(entry.hang, track.longestHang);
    for (const key of ['step', 'pixels', 'turn', 'pose', 'limb']) entry[key] = Math.max(entry[key], track[key]);
    entry.pinned = Math.max(entry.pinned, track.longestPinned);
    entry.left = Math.min(entry.left, track.left);
    entry.right = Math.max(entry.right, track.right);
    entry.visible = Math.max(entry.visible, track.visible / seconds);
    bySpecies.set(animal.id, entry);
  }
  return [...bySpecies.values()];
}

export async function auditAquarium(settings, options = {}) {
  const tank = await buildAquarium(settings, options);
  try {
    return auditTank(tank, options);
  } finally {
    tank.dispose();
  }
}

if (process.argv[1] && import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/').replace(/^\//, '')}`) {
  const options = Object.fromEntries(process.argv.slice(2).map((arg) => {
    const [key, value = 'true'] = arg.replace(/^--/, '').split('=');
    return [key, value];
  }));
  const seconds = Number(options.seconds ?? 60), rate = options.rate ?? '30';
  const runs = options.settings ? [['saved file', savedSettings(options.settings)]]
    : (!options.preset || options.preset === 'all' ? PRESETS : options.preset.split(',')).map((preset) => [preset, presetSettings(preset)]);
  const report = {};
  for (const [name, settings] of runs) {
    const started = performance.now();
    report[name] = (await auditAquarium(settings, { seconds, rate, trace: options.trace })).sort((a, b) => b.stall - a.stall);
    if (!options.json) {
      console.log(`\n${name} (${rate} Hz, ${seconds} s, ${((performance.now() - started) / 1000).toFixed(1)} s to run)`);
      console.log('species'.padEnd(13), 'kind'.padEnd(12), ...['stall s', 'hang s', 'step', 'px', 'turn', 'pose/s', 'limb/s', 'pinned s',
        'left', 'right', 'seen'].map((label) => label.padStart(8)));
      for (const e of report[name]) {
        console.log(e.id.padEnd(13), e.kind.padEnd(12), ...[e.stall, e.hang, e.step, e.pixels, e.turn, e.pose, e.limb, e.pinned, e.left, e.right,
          e.visible].map((value, i) => value.toFixed(i === 3 || i === 5 ? 1 : 2).padStart(8)));
      }
    }
  }
  if (options.json) console.log(JSON.stringify(report, null, 2));
}
