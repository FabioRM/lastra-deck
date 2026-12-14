import * as THREE from '../../node_modules/three/build/three.module.js';
import { easeInOut, pulse } from './deck-pet-animals.mjs';
import { stepsFor, limitedTurn, easedSpeed, declaredRest } from './motion-contract.mjs';
import { chooseActivity, clipLength, FEATURE_CLIPS, shuffleClips, SPECIES_CLIP_SWAPS, SPECIES_FEATURE_CLIPS } from './deck-pet-behavior.mjs';
import { buildCareStation, careStations } from './deck-pet-stations.mjs';

const wrap = (angle) => THREE.MathUtils.euclideanModulo(angle + Math.PI, Math.PI * 2) - Math.PI;
const HOME = { x: .25, z: .57 };
const PRIMARY = {
  grove: [-1.32, .66, .88, .33, 'light'],
  moon: [-1.75, .55, .82, .43, 'spark'],
  tide: [-1.18, .68, .22, .54, 'water'],
  aurora: [-1.71, .52, .79, .41, 'spark'],
  oasis: [-1.03, .72, .21, .57, 'water'],
  orbit: [1.76, -.76, .66, .38, 'scan'],
  neon: [1.49, .60, .72, .36, 'scan'],
  cyber: [-1.53, .67, .81, .40, 'light'],
  workshop: [-1.46, .22, 1.15, .42, 'scan'],
  canopy: [-1.64, .02, 1.28, .38, 'light'],
  archive: [1.42, .21, .88, .39, 'spark'],
};
const LANDMARKS = {
  grove: ['Glowcaps', 'flower', '#f3ad79'],
  moon: ['Night blossoms', 'flower', '#ed9cdb'],
  tide: ['Singing shell', 'shell', '#f4b6b9'],
  aurora: ['Snowdrift', 'snow', '#d0e9ff'],
  oasis: ['Desert bloom', 'flower', '#ffa974'],
  orbit: ['Meteor fragment', 'spark', '#ceb9ff'],
  neon: ['Hologram', 'scan', '#7bf4ff'],
  cyber: ['Luminous sprout', 'flower', '#9fffbc'],
  workshop: ['Copper crystal', 'spark', '#ffc482'],
  canopy: ['Cloud blossom', 'flower', '#f8c5be'],
  archive: ['Reading lamp', 'light', '#ffe19c'],
};
const STATION_CARE = { feed: 'forage', wash: 'groom', sleep: 'rest' };
const CLIP_CARE = {
  sip: 'drink', splash: 'splash', scrub: 'groom', shake: 'groom', rest: 'rest', yawn: 'rest',
  nibble: 'forage', pounce: 'frolic', dance: 'frolic', boing: 'frolic', glee: 'frolic', dig: 'frolic',
  inspect: 'observe', listen: 'observe', wonder: 'observe', startled: 'observe', sniff: 'observe',
  scratch: 'groom', roll: 'frolic', chase: 'frolic', catch: 'frolic', sunbathe: 'rest', lookout: 'observe', howl: 'observe',
  claw: 'frolic', climb: 'frolic', swim: 'splash', skyHop: 'frolic',
};
// What each pet does beside a tree, a post or a piece of furniture: the cat sharpens its claws on wood,
// the red panda climbs a tall trunk, the robots scan, the others sniff.
const SCENERY_CLIPS = { cat: ['claw', 'sniff'], panda: ['climb', 'sniff'], fox: ['sniff', 'sniff'], rabbit: ['sniff', 'sniff'],
  axolotl: ['sniff', 'sniff'], penguin: ['inspect', 'inspect'], robodog: ['inspect', 'inspect'], drone: ['inspect', 'inspect'],
  rover: ['inspect', 'inspect'] };
// After a dip, a furry pet or the penguin shakes itself dry.
const WET_CLIPS = new Set(['sip', 'splash', 'rinse', 'scrub', 'swim']);
const SHAKERS = new Set(['fox', 'rabbit', 'cat', 'panda', 'penguin', 'robodog']);

function featureLayout(habitat, layout, species) {
  const [px, z, height, width, form] = PRIMARY[habitat];
  const [label, kind, color] = LANDMARKS[habitat];
  const sign = Math.sign(px);
  const primary = { id: 'primary', x: px * layout.scenery, z, height, width: width * layout.scenery, form };
  const landmark = { id: 'landmark', x: -sign * layout.rx * .65, z: -.32, height: kind === 'scan' ? .79 : .48,
    width: .40, form: kind, color, label };
  return [primary, landmark, ...careStations(habitat, layout, sign, species)];
}

function ring(model, scene, color, opacity) {
  const material = model.track(new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false }));
  const object = model.mesh(scene, 'ring', material, [0, .057, 0], [1, 1, 1]);
  object.rotation.x = -Math.PI / 2;
  return object;
}

function sculptLandmark(model, scene, feature, theme) {
  const { mesh, group } = model;
  const { x, z, form, color } = feature;
  const base = group(scene, x, 0, z);
  if (form === 'light') {
    mesh(base, 'column', theme.rim, [0, .047, 0], [.18, .09, .18]);
    mesh(base, 'column', color, [0, .21, 0], [.029, .30, .029]);
    mesh(base, 'cone', color, [0, .36, 0], [.177, .205, .145]);
    mesh(base, 'ball', theme.light, [0, .28, .024], [.092, .046, .083], 'glow');
  } else if (form === 'snow' || form === 'shell') {
    for (const [offset, y, size] of [[-.16, .07, .26], [.03, .15, .30], [.21, .055, .22]]) {
      const piece = mesh(base, form === 'snow' ? 'foliage' : 'ball', color, [offset, y, 0], [size, size * .59, size * .74], 'facet',
        form === 'snow' ? 'snow' : undefined);
      piece.rotation.y = offset * 4;
    }
    if (form === 'shell') {
      for (const side of [-1, 1]) mesh(base, 'ball', theme.light, [side * .12, .19, .17], [.033, .09, .079]).rotation.z = side * -.36;
    }
  } else if (form === 'scan' || form === 'spark') {
    mesh(base, 'column', theme.rim, [0, .071, 0], [.27, .14, .27]);
    for (const [dx, height, size] of [[-.14, .23, .07], [0, form === 'scan' ? .57 : .29, .15], [.16, .20, .075]]) {
      mesh(base, 'facet', color, [dx, height, 0], [size, size * 1.30, size], 'glow').rotation.z = dx + .22;
    }
  } else {
    for (const [dx, dz, height, radius] of [[-.17, .03, .25, .14], [.035, -.078, .38, .16], [.17, .09, .20, .10]]) {
      mesh(base, 'column', theme.plants[1], [dx, height * .44, dz], [.031, height * .88, .031]);
      mesh(base, 'ball', color, [dx, height, dz], [radius, radius * .45, radius * .8]);
      mesh(base, 'ball', theme.light, [dx, height + radius * .40, dz], [radius * .33, .028, radius * .31], 'glow');
    }
  }
}

function makeFeatureEffects(model, scene, feature, theme) {
  const { mesh, radial } = model;
  const color = feature.color ?? theme.accent;
  const target = ring(model, scene, theme.light, .55);
  target.position.set(feature.x, .073, feature.z);
  const spot = mesh(scene, 'disc', radial('interaction ' + feature.id, color, .45, true),
    [feature.x, feature.height * .55 + .11, feature.z + .21], [.54, .54, 1]);
  const wave = ring(model, scene, color, .57);
  const drops = ['water', 'bath', 'shell'].includes(feature.form);
  const sparks = Array.from({ length: 12 }, (_, index) => mesh(scene, drops ? 'ball' : 'facet',
    index % 2 ? color : theme.light, [0, 0, 0], [1, 1, 1], 'glow'));

  return (time, age, camera, clip, visitor = false) => {
    const ping = .5 + Math.sin(time * 2.13 + feature.x) * .50;
    const burst = age >= 0 && age < 1.52;
    const intensity = burst ? pulse(age, 0, .31, 1.52) * (visitor ? .46 : 1) : 0;
    const radius = feature.width * (1.09 + ping * .10);
    target.scale.set(radius, radius * .87, 1.05);
    target.material.opacity = (feature.action ? .17 : .38) + .19 * ping + intensity * .31;
    spot.quaternion.copy(camera.quaternion);
    spot.material.opacity = .095 + intensity * .67;
    spot.scale.setScalar(.39 + intensity * .61);
    wave.visible = burst;
    if (burst) {
      const spread = feature.width + age * .59;
      wave.position.set(feature.x, feature.form === 'scan' ? .17 + age * .64 : .078, feature.z);
      wave.scale.set(spread, spread * .85, .75);
      wave.material.opacity = (1 - age / 1.52) * (visitor ? .36 : .71);
    }
    for (const [index, spark] of sparks.entries()) {
      const rise = age - (index % 4) * .073;
      spark.visible = burst && (!visitor || index % 2 === 0) && rise > 0 && rise < 1.10;
      if (!spark.visible) continue;
      const angle = index * 2.399 + rise * (clip === 'dance' ? 7.3 : 2.6);
      const width = feature.form === 'scan' ? .34 : .11 + rise * .49;
      const radius = width + (index % 3) * .055;
      const tall = drops || clip === 'dig' ? Math.sin(rise * Math.PI) * .54 : rise * .97 + .087;
      spark.position.set(feature.x + Math.cos(angle) * radius, .15 + tall + feature.height * .42, feature.z + Math.sin(angle) * radius);
      const size = (.045 + index % 3 * .014) * pulse(rise, 0, .23, 1.10);
      spark.scale.set(size, size * (feature.form === 'spark' ? 1.9 : 1), size);
      spark.rotation.set(rise, angle, index);
    }
  };
}

export function makeWorldInteraction(model, scene, habitat, theme, layout, random = Math.random, start, { species = 'fox' } = {}) {
  const features = featureLayout(habitat, layout, species).map((feature) => {
    if (feature.action) buildCareStation(model, scene, feature, theme);
    else if (feature.id !== 'primary') sculptLandmark(model, scene, feature, theme);
    const { x, z, width, height } = feature;
    const depth = feature.action === 'sleep' ? .44 : width;
    const box = new THREE.Box3(new THREE.Vector3(x - width, -.035, z - depth),
      new THREE.Vector3(x + width, height + .085, z + depth));
    return { ...feature, box, paint: makeFeatureEffects(model, scene, feature, theme) };
  });
  const [primary, landmark, bed, food, bath] = features;
  // Where the axolotl can swim: the pool or spring of the habitat, otherwise a spring or shell bath.
  const pool = primary.form === 'water' ? primary : bath.style === 'rinse' ? undefined : bath;
  const flying = species === 'drone';
  // Where the pet rests: on its bed, or for the drone at a charger, hovering over the lit crystal of the
  // charger's lantern, which it charges from instead of the pad.
  const lantern = flying && bed.style === 'charger';
  const rest = lantern ? { x: bed.x - .52, z: bed.z - .26 } : { x: bed.x, z: bed.z };
  const stations = new Map([[bed.action, bed], [food.action, food], [bath.action, bath]]);
  const stationPoint = new THREE.Vector3();
  const chooseClip = shuffleClips(random);
  const terrainPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const intersection = new THREE.Vector3();
  const petHits = [];
  const marker = ring(model, scene, theme.light, .55);
  let x = HOME.x;
  let z = HOME.z;
  let trip;
  let activity;
  let signal;
  let nextAutonomous = 3.7;
  let lastChoice;
  let lastFeature;
  let wasSleeping = false;
  // Body heading in world yaw (0 faces the camera), its rate, and the distance walked for the gait.
  const REST_FACING = .33;
  let facing = REST_FACING;
  let yawRate = 0;
  let lastUpdate;
  let stride = 0;
  // Walking speed along the route. It changes gradually, so the pet sets off, slows down and stops
  // without a jolt, keeps its pace when given a new destination mid-walk, and coasts to a stop
  // instead of halting when a walk is cut short.
  let speed = 0;
  let coast;
  let attention;
  let noticeAt = 0;
  let lastVisitor;
  let slide = 0;
  // How high the drone hovers over the lantern it charges from.
  let perch = 0;

  function pick(relativeX, relativeY, camera, pet, celestial, wildlife) {
    pointer.set(relativeX * 2 - 1, 1 - relativeY * 2);
    raycaster.setFromCamera(pointer, camera);
    const { ray } = raycaster;
    petHits.length = 0;
    raycaster.intersectObject(pet.root, true, petHits);
    let closest = petHits[0]?.distance ?? Infinity;
    let hit = petHits.length ? { action: 'pet', part: touchedPart(petHits[0].object, pet),
      touch: { x: petHits[0].point.x, y: petHits[0].point.y, z: petHits[0].point.z } } : null;
    for (const feature of features) {
      const object = ray.intersectBox(feature.box, intersection);
      const distance = object ? ray.origin.distanceTo(object) : Infinity;
      if (distance >= closest) continue;
      closest = distance;
      hit = { action: feature.action ?? 'explore', target: feature.id, label: feature.label };
    }
    const sky = ray.intersectSphere(celestial.bounds, intersection);
    if (sky && ray.origin.distanceTo(sky) < closest) {
      closest = ray.origin.distanceTo(sky);
      hit = { action: 'sky', label: celestial.label };
    }
    const critter = wildlife.pick(ray, closest);
    if (critter) return { action: 'wildlife', target: critter, label: critter.label };
    if (hit) return hit;
    const ground = ray.intersectPlane(terrainPlane, intersection);
    return ground && Math.hypot(ground.x / layout.rx, ground.z / layout.rz) < 1 ? { point: { x: ground.x, z: ground.z } } : null;
  }

  function touchedPart(object, pet) {
    for (let node = object; node && node !== pet.root; node = node.parent) {
      if (node === pet.head) return 'head';
      if (node === pet.tail) return 'tail';
    }
    return 'body';
  }

  // Collision-free routes. Scenery footprints (rectangles on the ground) and stations (circles)
  // are inflated by the pet's radius; routes are planned on a grid with A*, pulled taut and
  // rounded, so the pet walks around trees, rocks, lamps and furniture instead of through them.
  const PET_RADIUS = .42;
  const CELL = .11;
  let obstacles = [];

  // `list` holds the scenery's bounding boxes, used to pick spots beside it; `shape` its real outline,
  // used to plan routes.
  let outlineBoxes = [];
  function setObstacles(list = [], shape = list) {
    const finite = (box) => [box.minX, box.maxX, box.minZ, box.maxZ].every(Number.isFinite);
    obstacles = list.filter(finite);
    outlineBoxes = shape.filter(finite);
    occupancy.clear();
  }
  // Where the scenery stands, inflated by the pet's clearance, on the planning grid: computed once per
  // clearance, size and flight, so that the real outlines of arches, bridges and buildings (many small
  // pieces) cost no more to plan around than a few boxes.
  const occupancy = new Map();
  function occupied(room) {
    const key = `${room}/${flying ? 1 : 0}/${layout.rx}/${layout.rz}`;
    let grid = occupancy.get(key);
    if (grid) return grid;
    const minX = -layout.rx - CELL, minZ = -layout.rz - CELL;
    const columns = Math.ceil((layout.rx * 2 + CELL * 2) / CELL) + 1, rows = Math.ceil((layout.rz * 2 + CELL * 2) / CELL) + 1;
    const cells = new Uint8Array(columns * rows), clearance = PET_RADIUS * room;
    for (const box of outlineBoxes) {
      if (flying && box.maxY < .55) continue;
      const fromX = Math.max(0, Math.floor((box.minX - clearance - minX) / CELL)), toX = Math.min(columns - 1, Math.ceil((box.maxX + clearance - minX) / CELL));
      const fromZ = Math.max(0, Math.floor((box.minZ - clearance - minZ) / CELL)), toZ = Math.min(rows - 1, Math.ceil((box.maxZ + clearance - minZ) / CELL));
      for (let row = fromZ; row <= toZ; row++) {
        for (let column = fromX; column <= toX; column++) {
          const px = minX + column * CELL, pz = minZ + row * CELL;
          const dx = Math.max(box.minX - px, 0, px - box.maxX), dz = Math.max(box.minZ - pz, 0, pz - box.maxZ);
          if (dx * dx + dz * dz < clearance * clearance) cells[row * columns + column] = 1;
        }
      }
    }
    grid = { minX, minZ, columns, rows, cells };
    occupancy.set(key, grid);
    return grid;
  }
  // The pet may walk over its bed only when it is getting on or off it.
  const onBed = () => bed && Number.isFinite(bed.x) && Math.min(Math.hypot(x - bed.x, z - bed.z), Math.hypot(x - rest.x, z - rest.z))
    < Math.max(.5, (bed.width ?? .3) * .7);

  // `room` scales the clearance; a tight spot is retried with less room before giving up.
  function blocked(px, pz, target, room = 1) {
    const safe = safePoint({ x: px, z: pz });
    if (Math.abs(safe.x - px) > 1e-6 || Math.abs(safe.z - pz) > 1e-6) return true;
    const clearance = PET_RADIUS * room;
    const grid = occupied(room);
    const column = Math.round((px - grid.minX) / CELL), row = Math.round((pz - grid.minZ) / CELL);
    if (column >= 0 && row >= 0 && column < grid.columns && row < grid.rows && grid.cells[row * grid.columns + column]) return true;
    for (const feature of features) {
      if (feature === target || (feature === bed && onBed()) || !Number.isFinite(feature.x) || !Number.isFinite(feature.z)) continue;
      if (flying && feature.height < .55) continue;
      const radius = Math.max(.2, (feature.width ?? .3) * .55) + clearance * .8;
      if (Math.hypot(px - feature.x, pz - feature.z) < radius) return true;
    }
    return false;
  }

  function clearLine(a, b, target, room = 1) {
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / (CELL * .45));
    for (let step = 1; step < steps; step++) {
      const t = step / steps;
      if (blocked(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, target, room)) return false;
    }
    return true;
  }

  function plan(from, goal, target) {
    for (const room of [1, .72, .5]) {
      const route = routeWith(from, goal, target, room);
      if (route) return route;
    }
    // No way all the way there: walk as close as the scenery allows instead of straight through it.
    return routeWith(from, goal, target, .5, true) ?? [from, goal];
  }

  function routeWith(from, goal, target, room, nearest = false) {
    if (clearLine(from, goal, target, room)) return [from, goal];
    const minX = -layout.rx, minZ = BACK();
    const columns = Math.ceil(layout.rx * 2 / CELL) + 1, rows = Math.ceil((layout.rz * .8 - minZ) / CELL) + 1;
    const cellOf = ({ x: px, z: pz }) => [THREE.MathUtils.clamp(Math.round((px - minX) / CELL), 0, columns - 1),
      THREE.MathUtils.clamp(Math.round((pz - minZ) / CELL), 0, rows - 1)];
    const centre = (index) => ({ x: minX + (index % columns) * CELL, z: minZ + Math.floor(index / columns) * CELL });
    const free = new Uint8Array(columns * rows);
    for (let index = 0; index < free.length; index++) {
      const { x: px, z: pz } = centre(index);
      free[index] = blocked(px, pz, target, room) ? 0 : 1;
    }
    const [sx, sz] = cellOf(from), [gx, gz] = cellOf(goal);
    const startIndex = sz * columns + sx, goalIndex = gz * columns + gx;
    free[startIndex] = 1;
    free[goalIndex] = 1;
    const cost = new Float32Array(free.length).fill(Infinity);
    const previous = new Int32Array(free.length).fill(-1);
    const open = [startIndex];
    cost[startIndex] = 0;
    const estimate = (index) => Math.hypot(index % columns - gx, Math.floor(index / columns) - gz);
    let closest = startIndex, closestLeft = estimate(startIndex);
    while (open.length) {
      let best = 0;
      for (let i = 1; i < open.length; i++) {
        if (cost[open[i]] + estimate(open[i]) < cost[open[best]] + estimate(open[best])) best = i;
      }
      const current = open[best];
      open[best] = open[open.length - 1];
      open.pop();
      if (current === goalIndex) break;
      const left = estimate(current);
      if (left < closestLeft) { closestLeft = left; closest = current; }
      const cx = current % columns, cz = Math.floor(current / columns);
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dz) continue;
          const nx = cx + dx, nz = cz + dz;
          if (nx < 0 || nz < 0 || nx >= columns || nz >= rows) continue;
          const next = nz * columns + nx;
          if (!free[next] || (dx && dz && (!free[cz * columns + nx] || !free[nz * columns + cx]))) continue;
          const through = cost[current] + (dx && dz ? Math.SQRT2 : 1);
          if (through >= cost[next]) continue;
          if (cost[next] === Infinity) open.push(next);
          cost[next] = through;
          previous[next] = current;
        }
      }
    }
    let end = goalIndex, last = goal;
    if (previous[goalIndex] === -1) {
      if (!nearest || closest === startIndex) return undefined;
      end = closest; last = centre(closest);
    }
    const cells = [];
    for (let index = end; index !== -1 && index !== startIndex; index = previous[index]) cells.push(centre(index));
    cells.reverse();
    const raw = [from, ...cells.slice(0, -1), last];
    // Pull the route taut, keeping only the corners it really needs.
    const taut = [raw[0]];
    let anchor = 0;
    while (anchor < raw.length - 1) {
      let reach = raw.length - 1;
      while (reach > anchor + 1 && !clearLine(raw[anchor], raw[reach], target, room)) reach--;
      taut.push(raw[reach]);
      anchor = reach;
    }
    // Round the corners while keeping both ends in place.
    let route = taut;
    for (let pass = 0; pass < 2 && route.length > 2; pass++) {
      const rounded = [route[0]];
      for (let i = 0; i < route.length - 1; i++) {
        const a = route[i], b = route[i + 1];
        if (i > 0) rounded.push({ x: a.x * .75 + b.x * .25, z: a.z * .75 + b.z * .25 });
        if (i < route.length - 2) rounded.push({ x: a.x * .25 + b.x * .75, z: a.z * .25 + b.z * .75 });
      }
      rounded.push(route[route.length - 1]);
      route = rounded;
    }
    return route;
  }

  // The closest free spot to a requested destination.
  function reachable(point, target) {
    if (!blocked(point.x, point.z, target)) return point;
    for (let ring = 1; ring < 24; ring++) {
      const radius = ring * CELL * .8;
      let best;
      for (let step = 0; step < 16; step++) {
        const angle = step * Math.PI / 8;
        const candidate = safePoint({ x: point.x + Math.cos(angle) * radius, z: point.z + Math.sin(angle) * radius });
        if (blocked(candidate.x, candidate.z, target)) continue;
        const distance = Math.hypot(candidate.x - x, candidate.z - z);
        if (!best || distance < best.distance) best = { ...candidate, distance };
      }
      if (best) return { x: best.x, z: best.z };
    }
    return point;
  }

  function along(route, lengths, distance) {
    let index = 1;
    while (index < route.length - 1 && lengths[index] < distance) index++;
    const a = route[index - 1], b = route[index];
    const span = lengths[index] - lengths[index - 1] || 1;
    const t = THREE.MathUtils.clamp((distance - lengths[index - 1]) / span, 0, 1);
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, dx: b.x - a.x, dz: b.z - a.z };
  }

  // The pet may go to the back of the island too, not only the front half.
  function BACK() { return -layout.rz * .55; }
  function safePoint(point) {
    const safeZ = THREE.MathUtils.clamp(point.z, BACK() + .02, layout.rz * .80);
    const edge = layout.rx * Math.sqrt(1 - (safeZ / layout.rz) ** 2) - .49;
    return { x: THREE.MathUtils.clamp(point.x, -edge, edge), z: safeZ };
  }

  // `via` lists waypoints to pass on the way, joined into one continuous route; `fast` makes it a run.
  function walk(point, time, motion, { marker: mark = false, needs, fast = false, via = [], ...arrival } = {}) {
    const target = arrival.feature;
    let to = arrival.feature === bed ? safePoint(point) : reachable(safePoint(point), target);
    const from = { x, z };
    const route = [from];
    let leg = from;
    for (const stop of [...via.map((waypoint) => reachable(safePoint(waypoint))), to]) {
      route.push(...plan(leg, stop, target).slice(1));
      leg = route[route.length - 1];
    }
    // When the scenery leaves no way all the way there, it stops where the route ends instead of
    // being set down at the destination.
    to = route[route.length - 1];
    const lengths = [0];
    for (let i = 1; i < route.length; i++) lengths.push(lengths[i - 1] + Math.hypot(route[i].x - route[i - 1].x, route[i].z - route[i - 1].z));
    const distance = lengths[lengths.length - 1];
    const tired = (needs?.energy ?? 80) < 38 || (needs?.health ?? 100) < 42;
    // A steady cruising pace for the pet rather than a fixed duration, so long walks are not rushed.
    const cruise = fast ? 3.3 : tired ? 1.25 : 1.75;
    trip = { from, to, route, lengths, at: time, travelled: 0, cruise: arrival.slide ? 2.5 : cruise, arrival, mark, fast,
      toBed: arrival.toBed, slide: arrival.slide };
    coast = undefined;
    activity = undefined;
    if (!motion || distance < 1e-3) finishTrip(time);
  }

  function finishTrip(time) {
    const { to, arrival } = trip;
    ({ x, z } = to);
    if (arrival.clip || arrival.care) arrive(time, arrival);
    trip = undefined;
    nextAutonomous = Math.max(nextAutonomous, time + 2.2);
  }

  function visit(feature, time, motion, needs, { automatic = true, clip } = {}) {
    const direction = Math.sign(feature.x) || 1;
    const point = { x: feature.x - direction * Math.max(.57, feature.width + .25), z: Math.max(.06, feature.z + .31) };
    if (feature === bed) {
      point.x = rest.x;
      point.z = rest.z;
    } else if (feature === food || feature === bath) {
      point.x = feature === food ? food.x + direction * .45 : bath.x;
      point.z = feature.z - (feature === food ? .35 : .53);
    }
    lastFeature = feature.id;
    const action = feature.action;
    const stationAction = !automatic ? action : undefined;
    const pose = clip ?? (stationAction ? chooseClip(stationAction)
      : chooseClip(`${species}:${feature.id}`, SPECIES_FEATURE_CLIPS[species]?.[feature.form] ?? FEATURE_CLIPS[feature.form]));
    const care = stationAction ?? STATION_CARE[action] ?? CLIP_CARE[pose] ?? 'explore';
    walk(point, time, motion, { feature, clip: pose, care, needs, automatic, action: stationAction });
  }

  function arrive(time, { clip, feature, care, automatic = true, action, critter, face, look }) {
    activity = { clip, at: time, feature, care, automatic, action, critter, face, look };
    if (feature) signal = { feature, at: time + .24, clip };
  }

  // A walk cut short ends in a few quick steps rather than a dead stop.
  function interrupt() {
    if (trip && speed > .05) coast = { dx: Math.sin(facing), dz: Math.cos(facing), cruise: trip.cruise };
    trip = undefined;
  }

  function react(reaction, time, motion, needs) {
    const { action, target, part, touch } = reaction;
    attention = touch ? { ...touch, from: time, until: time + 2.6 } : undefined;
    interrupt();
    activity = undefined;
    signal = undefined;
    nextAutonomous = Math.max(nextAutonomous, time + 4.8);
    if (stations.has(action)) {
      visit(stations.get(action), time, motion, needs, { automatic: false });
    } else if (action === 'explore') {
      visit(target === landmark.id ? landmark : primary, time, motion, needs, { automatic: false });
    } else {
      const care = action === 'sky' || action === 'wildlife' ? 'observe' : undefined;
      // A stroke on the head is met with a nuzzle; a touch on the tail sets the pet chasing it round.
      const clip = action === 'pet' && part === 'head' ? 'nuzzle' : action === 'pet' && part === 'tail' ? 'chase' : chooseClip(action);
      arrive(time, { action, clip, care, automatic: false,
        critter: action === 'wildlife' ? target : undefined });
    }
  }

  function act(time, needs, wildlife, context = {}, forced) {
    const earlyVisit = lastChoice === undefined && (!needs || Object.values(needs).every((value) => value >= 49));
    const critter = !earlyVisit && lastChoice !== 'wildlife' && random() < .34 ? wildlife.nearby(x, z) : undefined;
    // A small animal on the ground nearby can be stalked and pounced on; it scurries off as the pet comes close.
    const prey = wildlife.critters?.find((entry) => !entry.airborne && entry.retreat < .05
      && Math.hypot(entry.root.position.x - x, entry.root.position.z - z) < 2.6);
    const flier = wildlife.critters?.find((entry) => entry.airborne && entry !== wildlife.perched?.() && entry.retreat < .05
      && Math.hypot(entry.root.position.x - x, entry.root.position.z - z) < 2.8);
    const spot = scenerySpot();
    const choice = forced ?? (earlyVisit ? 'visit' : critter ? 'wildlife'
      : chooseActivity(needs, lastChoice, random, { ...context, critter: Boolean(prey), flier: Boolean(flier) && species !== 'rover',
        scenery: Boolean(spot), slide: species === 'penguin' && habitat === 'aurora', swim: species === 'axolotl' && Boolean(pool) }));
    lastChoice = choice;
    nextAutonomous = time + declaredRest(4.65 + random() * 3.20, 4.65, 7.85);
    if (critter) {
      arrive(time, { clip: chooseClip('wildlife'), action: 'wildlife', critter, care: 'observe' });
    } else if (choice === 'visit') {
      const available = features.filter(({ id }) => id !== lastFeature);
      visit(available[Math.floor(random() * available.length)], time, true, needs);
    } else if (choice === 'wander' || choice === 'pace') {
      const direction = x > 0 ? -1 : 1;
      walk({ x: direction * layout.rx * (.37 + random() * .23), z: .47 + random() * .68 }, time, true,
        { clip: choice === 'pace' ? 'listen' : 'stretch', care: 'explore', needs });
    } else if (choice === 'rest' || choice === 'yawn') {
      visit(bed, time, true, needs, { clip: choice });
    } else if (choice === 'sniff' || choice === 'sip') {
      const sip = choice === 'sip' && primary.form === 'water';
      visit(sip ? primary : food, time, true, needs, { clip: sip ? 'sip' : 'nibble' });
    } else if (choice === 'scrub' || choice === 'shake') {
      visit(bath, time, true, needs, { clip: choice });
    } else if (choice === 'pounce' || choice === 'dance') {
      const direction = x > 0 ? -1 : 1;
      walk({ x: direction * layout.rx * .32, z: .94 }, time, true, { clip: choice, care: 'frolic', needs });
    } else if (choice === 'zoomies') {
      // A burst of energy: a fast lap of the island ending out of breath.
      const side = x > 0 ? -1 : 1;
      const via = [{ x: side * layout.rx * .48, z: layout.rz * .62 }, { x: side * layout.rx * .56, z: 0 },
        { x: -side * layout.rx * .30, z: .10 }];
      walk({ x: -side * layout.rx * .42, z: layout.rz * .58 }, time, true, { via, fast: true, clip: 'pant', care: 'frolic', needs });
    } else if (choice === 'stalk' && prey) {
      const { x: px, z: pz } = prey.root.position;
      const distance = Math.hypot(px - x, pz - z) || 1;
      walk({ x: px - (px - x) / distance * .55, z: pz - (pz - z) / distance * .55 }, time, true,
        { clip: 'pounce', care: 'frolic', critter: prey, needs });
    } else if (choice === 'scenery' && spot) {
      walk(spot.point, time, true, { clip: spot.clip, care: CLIP_CARE[spot.clip] ?? 'explore', needs, face: spot.face, look: spot.look });
    } else if (choice === 'chaseFlier' && flier) {
      // A short dash after a butterfly or a bird, which always stays out of reach, and a hop at the end.
      const { x: fx, z: fz } = flier.root.position;
      const distance = Math.hypot(fx - x, fz - z) || 1;
      const reach = Math.min(distance, 1.7);
      walk({ x: x + (fx - x) / distance * reach, z: z + (fz - z) / distance * reach }, time, true,
        { fast: true, clip: 'skyHop', care: 'frolic', critter: flier, needs, chase: flier });
    } else if (choice === 'slide') {
      // The penguin flops on its belly and slides across the snow.
      const side = x > 0 ? -1 : 1;
      walk({ x: side * layout.rx * (.30 + random() * .12), z: .85 + random() * .35 }, time, true,
        { slide: true, clip: 'shake', care: 'frolic', needs });
    } else if (choice === 'swim' && pool) {
      walk({ x: pool.x, z: pool.z + .04 }, time, true, { feature: pool, clip: 'swim', care: 'splash', needs });
    } else if (choice === 'shelter') {
      visit(bed, time, true, needs, { clip: 'shake' });
    } else if (choice === 'sunbathe') {
      const direction = x > 0 ? -1 : 1;
      walk({ x: direction * layout.rx * .12, z: 1.05 }, time, true, { clip: 'sunbathe', care: 'rest', needs });
    } else if (choice === 'howl' || choice === 'stargaze') {
      arrive(time, { clip: choice === 'howl' ? 'howl' : 'gaze', action: 'sky', care: 'observe' });
    } else {
      const clip = choice === 'stalk' ? 'lookout' : choice;
      arrive(time, { clip: SPECIES_CLIP_SWAPS[species]?.[clip] ?? clip, care: CLIP_CARE[choice] });
    }
  }

  // Beside a tree, a post, a shelf or a lamp, on the side facing the pet, turned towards it.
  function scenerySpot() {
    const choices = [];
    for (const box of obstacles) {
      const width = box.maxX - box.minX, depth = box.maxZ - box.minZ;
      if (box.maxY < .3 || width > 1.3 || depth > 1.3) continue;
      const cx = (box.minX + box.maxX) / 2, cz = (box.minZ + box.maxZ) / 2;
      if (Math.hypot(cx - x, cz - z) > 3) continue;
      const side = cx > x ? -1 : 1;
      const wanted = { x: (side < 0 ? box.minX : box.maxX) + side * (PET_RADIUS + .06), z: THREE.MathUtils.clamp(z, box.minZ, box.maxZ) };
      const point = reachable(safePoint(wanted));
      const gap = Math.hypot(Math.max(box.minX - point.x, 0, point.x - box.maxX), Math.max(box.minZ - point.z, 0, point.z - box.maxZ));
      if (gap > PET_RADIUS + .3 || Math.hypot(point.x - x, point.z - z) < .3) continue;
      const [habit, plain] = SCENERY_CLIPS[species] ?? SCENERY_CLIPS.fox;
      const clip = box.wood && (habit !== 'climb' || box.maxY > .7) ? habit : plain;
      choices.push({ point, clip, face: Math.atan2(cx - point.x, cz - point.z), look: { x: cx, y: Math.min(box.maxY, 1.1) * .7, z: cz } });
    }
    return choices.length ? choices[Math.floor(random() * choices.length)] : undefined;
  }

  // A clap of thunder makes an idle pet jump; the rabbit drums its hind feet.
  function startle(time) {
    if (trip || wasSleeping || activity?.action) return;
    arrive(time, { clip: species === 'rabbit' ? 'thump' : 'startled' });
    nextAutonomous = Math.max(nextAutonomous, time + 3);
  }

  function update(time, motion, sleeping, needs, camera, celestial, wildlife, context = {}) {
    if (sleeping && !wasSleeping) {
      if (activity?.action !== 'sleep') activity = undefined;
      // Off to bed on foot; a pet already there settles straight in.
      if (Math.hypot(x - rest.x, z - rest.z) > .02 && motion) walk({ x: rest.x, z: rest.z }, time, motion, { feature: bed, toBed: true });
      else {
        trip = undefined;
        ({ x, z } = rest);
      }
    }
    wasSleeping = sleeping;
    // A butterfly, moth, bird or drone resting on the pet's head holds its attention; when it flies off,
    // the tickle sometimes ends in a sneeze.
    const visitor = motion && !sleeping ? wildlife.perched?.() : undefined;
    if (visitor) nextAutonomous = Math.max(nextAutonomous, time + 1.2);
    else if (lastVisitor && motion && !sleeping && !trip && !activity && random() < .45) arrive(time, { clip: 'sneeze' });
    lastVisitor = visitor;

    let walking = 0;
    const elapsed = THREE.MathUtils.clamp(time - (lastUpdate ?? time), 0, 10);
    lastUpdate = time;
    marker.visible = false;
    // Small fixed steps of a sixtieth of a second, so a long gap between frames still carries the pet the
    // right distance and the motion is the same at 30 and at 60 frames a second.
    const steps = stepsFor(elapsed, 1 / 60);
    const step = elapsed / steps;
    for (let index = 0; index < steps; index++) {
      const now = time - elapsed + step * (index + 1);
      // A clip ends, and an idea of its own comes, at its own moment within the frame, on the state of
      // that moment, so the pet does the same at 30 and at 60 frames a second.
      // A moment that falls exactly on a step counts as reached, whatever the rounding of the frame times.
      if (activity && motion && !activity.care && now - activity.at >= clipLength(activity.clip) - 1e-6) {
        const ended = activity;
        activity = undefined;
        if (WET_CLIPS.has(ended.clip) && SHAKERS.has(species) && !sleeping && random() < .75) arrive(now, { clip: 'shake' });
      }
      if (!sleeping && motion && !trip && !activity && now >= nextAutonomous - 1e-6) act(now, needs, wildlife, context);
      let heading = activity?.face ?? REST_FACING;
      // A walk decided a moment into this frame starts from that moment.
      const waiting = trip && now < trip.at - 1e-6;
      if (waiting) heading = facing;
      else if (trip && motion && (!sleeping || trip.toBed)) {
        const age = now - trip.at;
        const { route, lengths } = trip;
        const total = lengths[lengths.length - 1];
        const accel = trip.fast ? 6.5 : 4.2, decel = trip.fast ? 5.5 : 3.6;
        // Look slightly ahead along the route so corners are anticipated, and slow down while turning.
        const lookAhead = along(route, lengths, Math.min(total, trip.travelled + .18));
        const tx = lookAhead.x - x || lookAhead.dx, tz = lookAhead.z - z || lookAhead.dz;
        const bearing = Math.hypot(tx, tz) > .02 ? Math.atan2(tx, tz) : facing;
        const misaligned = Math.abs(wrap(bearing - facing));
        const remaining = total - trip.travelled;
        const target = Math.min(trip.cruise * THREE.MathUtils.clamp(.25 + .75 * Math.cos(misaligned), .22, 1),
          Math.sqrt(2 * decel * Math.max(0, remaining)) + .05);
        speed = easedSpeed(speed, target, { accel, brake: decel * 1.6 }, step);
        const before = { x, z };
        trip.travelled = Math.min(total, trip.travelled + Math.max(0, speed) * step);
        const place = along(route, lengths, trip.travelled);
        x = place.x;
        z = place.z;
        stride += Math.hypot(x - before.x, z - before.z);
        heading = total - trip.travelled > .06 ? bearing : facing;
        if (trip.mark && age < .62) {
          marker.visible = true;
          marker.position.set(trip.to.x, .067, trip.to.z);
          const size = .085 + age * .50;
          marker.scale.set(size, size, .65);
          marker.material.opacity = .61 * (1 - age / .62);
        }
        if (trip.travelled >= total - 1e-4) {
          speed = Math.min(speed, .3);
          finishTrip(now);
        }
      } else if (trip && (!sleeping || trip.toBed)) finishTrip(now);
      else if (coast && motion && !sleeping) {
        speed = easedSpeed(speed, 0, { accel: 0, brake: 7.5 }, step);
        const nx = x + coast.dx * speed * step, nz = z + coast.dz * speed * step;
        if (speed > 0 && !blocked(nx, nz, undefined, .5)) {
          stride += Math.hypot(nx - x, nz - z);
          x = nx;
          z = nz;
        } else speed = 0;
        heading = facing;
        if (speed === 0) coast = undefined;
      }
      if (!trip && !coast) speed = easedSpeed(speed, 0, { accel: 0, brake: 9 }, step);
      // The body turns with a limited rate and settles back to its resting angle without snapping.
      if (!motion) {
        facing = REST_FACING;
        yawRate = 0;
      } else {
        let error = wrap(heading - facing);
        // Right behind: keep turning the way it already turns instead of hesitating between the two.
        if (Math.abs(error) > 2.7 && Math.abs(yawRate) > .2 && Math.sign(error) !== Math.sign(yawRate)) error += Math.sign(yawRate) * Math.PI * 2;
        const response = sleeping && !trip ? .4 : 1;
        yawRate = limitedTurn(yawRate, error, { response: 7.5 * response, maxRate: 5.4 * response, maxAccel: 30 }, step);
        facing = wrap(facing + yawRate * step);
      }
    }
    const pace = trip?.cruise ?? coast?.cruise ?? 1.75;
    walking = motion ? THREE.MathUtils.clamp(speed / (pace * .55), 0, 1) : 0;
    const turn = wrap(facing - REST_FACING);
    for (const feature of features) {
      const fired = motion && signal?.feature === feature && time >= signal.at && time - signal.at < 1.52;
      feature.paint(time, fired ? time - signal.at : wildlife.contact(feature), camera, signal?.clip, !fired);
    }
    const age = activity ? motion ? time - activity.at : .65 : 0;
    const length = clipLength(activity?.clip);
    const weight = length ? motion ? pulse(age, 0, .42, length) : 1 : 0;
    let effect;
    if (activity?.care && (!motion || age >= Math.min(.82, length * .45))) {
      effect = { action: activity.care, automatic: activity.automatic };
      activity.care = undefined;
    }
    if (motion && !sleeping && !activity && !trip && time >= noticeAt) {
      // An idle pet glances at a critter that wanders close.
      noticeAt = time + 2.4;
      const critter = wildlife.nearby?.(x, z);
      if (critter && (!attention || time > attention.until)) {
        const { x: cx, y: cy, z: cz } = critter.root.position;
        attention = { x: cx, y: cy, z: cz, from: time, until: time + 1.9 };
      }
    }
    let gaze;
    if (attention && (!motion || time > attention.until)) attention = undefined;
    if (activity?.action === 'sky') {
      const { x, y, z } = celestial.bounds.center;
      gaze = { x, y, z, weight, sky: true };
    } else if (activity?.critter) {
      const { x, y, z } = activity.critter.root.position;
      gaze = { x, y, z, weight };
    } else if (activity?.look) {
      gaze = { ...activity.look, weight };
    } else if (activity?.feature && activity.feature !== bed) {
      const { x, height, z } = activity.feature;
      gaze = { x, y: height * .83, z, weight: weight * (activity.action === 'feed' ? .63 : 1) };
    } else if (visitor && !trip) {
      const { x: vx, y: vy, z: vz } = visitor.root.position;
      gaze = { x: vx + Math.sin(facing) * .35, y: vy + .3, z: vz + Math.cos(facing) * .35, weight: activity ? .5 : 1 };
    } else if (attention) {
      gaze = { x: attention.x, y: attention.y, z: attention.z, weight: pulse(time, attention.from, attention.from + .3, attention.until) };
    }
    const bedDistance = Math.hypot((x - bed.x) / .69, (z - bed.z) / .39);
    const elevation = bed.elevation * (1 - easeInOut(bedDistance, .35, 1.06));
    // The drone rises over the lantern as it comes in to charge, and sinks back as it flies off.
    const charging = lantern && (sleeping || trip?.toBed) && Math.hypot(x - rest.x, z - rest.z) < .7 ? .48 : 0;
    perch += (charging - perch) * (motion ? 1 - Math.exp(-elapsed * 2.5) : 1);
    const activeStation = sleeping ? bed.id : (trip?.arrival.feature ?? activity?.feature)?.id;
    const landmarkPulse = motion && signal?.feature === primary ? pulse(time - signal.at, 0, .32, 1.52) : 0;
    const running = trip?.fast || coast?.cruise > 2 && !trip ? walking : 0;
    // The belly slide eases in once under way and out just before the end.
    const sliding = trip?.slide && motion ? (trip.lengths.at(-1) - trip.travelled > .6 ? 1 : 0) : 0;
    slide += (sliding - slide) * (motion ? 1 - Math.exp(-elapsed * 5) : 1);
    // On its way to bed the pet is not lying down yet.
    const lying = sleeping && !trip?.toBed;
    return { x, z, elevation, perch, walking, running, turn, yawRate, stride, gaze, sleeping: lying, clip: activity?.clip, action: activity?.action, age, activeStation,
      slide, chase: trip?.arrival.chase, swimming: activity?.clip === 'swim',
      landmarkPulse, foodBowl: activity?.feature === food ? food : undefined, skyPulse: gaze?.sky ? weight : 0, effect };
  }

  function projectStations(camera, show, activeStation) {
    for (const feature of stations.values()) {
      stationPoint.set(feature.x, .035, feature.z + (feature === food ? .32 : .43)).project(camera);
      show(feature.id, (stationPoint.x + 1) * .5, (1 - stationPoint.y) * .5, feature.id === activeStation);
    }
  }

  // Where the pet stands, so a rebuilt scene (a resize, say) can put it back in the same place.
  function state() {
    return { x, z, facing, rx: layout.rx };
  }
  if (start && [start.x, start.z].every(Number.isFinite)) {
    const scale = start.rx ? layout.rx / start.rx : 1;
    ({ x, z } = safePoint({ x: start.x * scale, z: start.z }));
    if (Number.isFinite(start.facing)) facing = start.facing;
  }

  // For previews and diagnostics: start a given activity now, as if the pet had chosen it.
  function perform(choice, time, needs, wildlife, context) {
    interrupt();
    act(time, needs, wildlife, context, choice);
  }

  return { features, pick, walk, react, startle, update, projectStations, setObstacles, blocked, state, perform };
}
