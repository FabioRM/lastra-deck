import * as THREE from '../../node_modules/three/build/three.module.js';
import { floorAt } from './aquarium-habitat.mjs';
import { placeMesh, waterLit } from './aquarium-materials.mjs';
import { looseShell } from './aquarium-crustaceans.mjs';

// What each crustacean does beyond walking about, plugged into the invertebrates' motion:
// shrimps graze (the cherry shrimp on plants, the blue velvet shrimp on wood and stone), the kelp crab
// climbs the kelp and tears bits off, the porcelain crab sits on an anemone or by a clam and filters,
// the lobster keeps to its den by day, the crayfish digs under the roots, the pistol shrimp keeps a
// burrow and snaps its claw, the hermit crab moves into a larger empty shell and the cleaner shrimp
// climbs onto a fish that stops at its station.
//
// Every stay is declared (a mode with a duration) and every move is continuous: a climb rises and comes
// down along the stem, a shell changes hands by easing from one place to the other, a burrow is entered
// by sinking into it.

const TAU = Math.PI * 2;
const GROUND = .034;
const DENS = ['wreck', 'ruins', 'driftwood', 'arch', 'boulders', 'jar'];
const ROOTS = ['driftwood', 'ruins', 'wreck'];
const WOOD = ['driftwood', 'wreck'];
const smooth = (t) => t * t * (3 - 2 * t);

// The tall leafy plants of the tank (kelp and other algae), read from the scenery: their foot, their
// height and how their blades sway, so a climber stays on a moving stem.
export function plantStems(scene, uniforms = {}) {
  const stems = [], matrix = new THREE.Matrix4(), position = new THREE.Vector3(), quaternion = new THREE.Quaternion(), scale = new THREE.Vector3();
  scene.traverse((mesh) => {
    if (!mesh.isMesh || mesh.material?.userData?.habitatFinish !== 'leaf' || !mesh.geometry) return;
    mesh.geometry.computeBoundingBox?.();
    const height = mesh.geometry.boundingBox ? mesh.geometry.boundingBox.max.y : 1;
    const sway = Number((mesh.material.customProgramCacheKey?.() ?? '').split('-')[3]) || .13;
    mesh.updateMatrixWorld(true);
    for (let i = 0; i < (mesh.isInstancedMesh ? mesh.count : 1); i++) {
      matrix.copy(mesh.matrixWorld);
      if (mesh.isInstancedMesh) {
        const instance = new THREE.Matrix4();
        mesh.getMatrixAt(i, instance);
        matrix.multiply(instance);
      }
      matrix.decompose(position, quaternion, scale);
      stems.push({ x: position.x, z: position.z, base: position.y, height: height * scale.y, scale: scale.y,
        frame: new THREE.Matrix3().setFromMatrix4(matrix), sway, anchor: new THREE.Vector2(position.x, position.z) });
    }
  });
  // The same sway the plant shader gives a blade at a height above its foot, in world units.
  const bent = new THREE.Vector3();
  for (const stem of stems) {
    stem.offset = (height, out) => {
      const time = uniforms.tankTime?.value ?? 0, flow = uniforms.tankFlow?.value ?? 0;
      const y = height / Math.max(.01, stem.scale), drift = time * (.42 + flow * .73);
      const bend = y * y / (1 + y * .38);
      bent.set(stem.sway * bend * Math.sin(drift * 1.1 + y * .69 + stem.anchor.x * .73) * flow, 0,
        stem.sway * y * Math.cos(drift * .85 + y * .93 + stem.anchor.y * .68) * flow).applyMatrix3(stem.frame);
      return out.set(bent.x, 0, bent.z);
    };
  }
  return stems;
}

export function crustaceanHabits(world = {}) {
  const { scene, resources, uniforms = {}, parts, random = Math.random, plants = [], anemones = [], clams = [],
    shelters = [], landmarks = [], swimmingContacts, puff, snap, burrows } = world;
  const shells = [];
  let burrowMaterials;

  return (api) => {
    const { fit, path, room, setCourse, restHere, release } = api;
    const candidate = new THREE.Vector3(), target = new THREE.Vector3(), sway = new THREE.Vector3();
    const heading = new THREE.Vector3(), lateral = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const box = new THREE.Box3(), tip = new THREE.Vector3();

    // A free spot beside something: tried around it at growing distances, reachable and not crowded.
    function spotNear(animal, x, z, reach, others, altitude = 0, tries = 10) {
      const position = animal.node.position;
      const start = Math.atan2(position.z - z, position.x - x);
      for (let i = 0; i < tries; i++) {
        const angle = start + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * .55 + (random() - .5) * .3;
        const distance = reach + Math.floor(i / 6) * .35;
        fit(candidate, animal, x + Math.cos(angle) * distance, z + Math.sin(angle) * distance, altitude);
        if (Math.hypot(candidate.x - x, candidate.z - z) < reach * .6) continue;
        if (path(animal, position, candidate) && room(animal, candidate, others)) return candidate;
      }
      return null;
    }

    function nearest(list, position, limit, kinds) {
      let best = null, closest = limit * limit;
      for (const item of list) {
        const node = item.position ? item : item.node ?? item;
        if (kinds && !kinds.includes(node.userData?.decoration)) continue;
        const distance = (node.position?.x ?? node.x) - position.x, depth = (node.position?.z ?? node.z) - position.z;
        const d = distance * distance + depth * depth;
        if (d < closest) { closest = d; best = item; }
      }
      return best;
    }

    function add(animal) {
      const habit = animal.habit = { gesture: null };
      animal.gesture = null;
      if (animal.id === 'pistol') habit.snapIn = 6 + random() * 10;
      if (animal.id === 'hermit' && scene && parts) {
        // An empty, larger shell of another form somewhere on the sand, for the hermit crab to find.
        const own = animal.node.userData.shell;
        const forms = ['turban', 'tower', 'moon'].filter((form) => form !== own?.userData.form);
        const shell = looseShell(parts, resources, uniforms, forms[Math.floor(random() * forms.length)], (own?.userData.size ?? 1) * (1.25 + random() * .12));
        shell.scale.multiplyScalar(animal.size);
        // It lies in view on free sand, where the crab itself could stand; with no such place it is left out.
        const position = animal.node.position;
        shell.rotation.y = random() * TAU;
        let placed = false;
        for (let i = 0; i < 24 && !placed; i++) {
          const angle = animal.phase + i * 2.39996, distance = 1.6 + i * .12;
          fit(candidate, animal, position.x + Math.cos(angle) * distance, position.z + Math.sin(angle) * distance);
          if (!path(animal, candidate, candidate) || !room(animal, candidate, [])) continue;
          shell.position.copy(candidate);
          settle(shell);
          placed = api.clear(animal, shell.position, shell.position);
        }
        if (placed) {
          scene.add(shell);
          shells.push({ group: shell, size: shell.userData.size, owner: null });
        }
      }
    }

    // A pistol shrimp's burrow: a low ring of sand thrown up around a dark mouth.
    function burrowAt({ x, z }, size) {
      if (!scene || !resources) return;
      burrowMaterials ??= {
        mound: waterLit(resources, uniforms, { color: '#c9b394', roughness: .95 }, { grain: 'organic' }),
        mouth: resources.keep(new THREE.MeshBasicMaterial({ color: '#16110c', transparent: true, opacity: .82, depthWrite: false,
          polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })),
        ring: resources.keep(new THREE.TorusGeometry(.2, .07, 6, 18).rotateX(Math.PI / 2)),
        disc: resources.keep(new THREE.CircleGeometry(.17, 18).rotateX(-Math.PI / 2)),
      };
      const group = new THREE.Group();
      group.position.set(x, floorAt(x, z), z);
      group.scale.setScalar(size);
      placeMesh(group, burrowMaterials.ring, burrowMaterials.mound, 0, .005, 0, 1, .55, 1);
      placeMesh(group, burrowMaterials.disc, burrowMaterials.mouth, 0, .018, 0).renderOrder = 3;
      group.userData.burrow = true;
      scene.add(group);
    }

    // Rest a loose shell on the sand, its lowest point touching it.
    function settle(group) {
      group.updateMatrixWorld(true);
      box.setFromObject(group);
      group.position.y += floorAt(group.position.x, group.position.z) - box.min.y - .01;
    }

    function choose(animal, day, others) {
      const { id, node, habit } = animal;
      const position = node.position;
      if (id === 'cherry' || id === 'blueShrimp') {
        if (random() > .5) return false;
        // Cherry shrimps graze the moss and leaves of the plants; blue velvet shrimps the wood and stones.
        const spots = id === 'cherry' ? plants.filter((stem) => stem.height < 4)
          : [...landmarks, ...shelters.filter((node) => WOOD.includes(node.userData?.decoration))];
        const spot = nearest(spots, position, 5.5);
        if (!spot) return false;
        const x = spot.position?.x ?? spot.x, z = spot.position?.z ?? spot.z;
        const reach = id === 'cherry' ? .32 + random() * .3 : (spot.size ?? .9) * 1.1 + .25;
        const found = spotNear(animal, x, z, reach, others, id === 'cherry' ? random() * .5 : random() * .25);
        if (!found) return false;
        setCourse(animal, found, 'roam', 'graze');
        return true;
      }
      if (id === 'kelpCrab' && random() < .45) {
        const stems = plants.filter((stem) => stem.height > 1.6 && Math.hypot(stem.x - position.x, stem.z - position.z) < 5);
        if (!stems.length) return false;
        const stem = stems[Math.floor(random() * Math.min(3, stems.length))];
        const found = spotNear(animal, stem.x, stem.z, .28 + animal.radius * .5, others);
        if (!found) return false;
        habit.stem = stem;
        setCourse(animal, found, 'roam', 'climb');
        return true;
      }
      if (id === 'porcelain' && random() < .6) {
        const anemone = nearest(anemones, position, 7);
        if (anemone && random() < .7) {
          const size = anemone.scale.x;
          const found = spotNear(animal, anemone.position.x, anemone.position.z, .62 * size + animal.radius * .55, others);
          if (found) {
            habit.host = anemone;
            setCourse(animal, found, 'roam', 'perch');
            return true;
          }
        }
        const clam = nearest(clams, position, 7);
        if (!clam) return false;
        const found = spotNear(animal, clam.position.x, clam.position.z, .42 * clam.scale.x + animal.radius * .5, others);
        if (!found) return false;
        setCourse(animal, found, 'roam', 'filter');
        return true;
      }
      if (id === 'lobster') {
        // A lobster spends the day in its den and comes out to forage by night.
        const den = nearest(shelters, position, 30, DENS);
        if (day > .45 && den && random() < .85) {
          const found = spotNear(animal, den.position.x, den.position.z, 1.4 * den.scale.x + animal.radius, others, 0, 16);
          if (found) {
            setCourse(animal, found, 'roam', 'den');
            return true;
          }
        }
        if (day <= .45) return roamAway(animal, den, others);
        return false;
      }
      if (id === 'crayfish' && random() < .35) {
        const roots = nearest(shelters, position, 14, ROOTS);
        if (!roots) return false;
        const found = spotNear(animal, roots.position.x, roots.position.z, 1.1 * roots.scale.x + animal.radius * .6, others, 0, 16);
        if (!found) return false;
        setCourse(animal, found, 'roam', 'dig');
        return true;
      }
      if (id === 'pistol') {
        // A pistol shrimp keeps to its burrow: it goes in, clears sand from the mouth, or potters close by.
        const { burrow } = habit;
        const roll = random();
        if (roll < .3) {
          fit(candidate, animal, burrow.x, burrow.z);
          if (path(animal, position, candidate)) {
            setCourse(animal, candidate, 'roam', 'burrow');
            return true;
          }
        }
        const found = spotNear(animal, burrow.x, burrow.z, roll < .55 ? .3 : .6 + random() * .8, others);
        if (!found) return false;
        setCourse(animal, found, 'roam', roll < .55 ? 'dig' : 'roam');
        return true;
      }
      if (id === 'hermit' && api.clock() > (habit.lookAfter ?? 4)) {
        habit.lookAfter = api.clock() + 25 + random() * 35;
        const own = node.userData.shell?.userData.size ?? 1;
        const shell = shells.filter((entry) => !entry.owner).sort((a, b) =>
          a.group.position.distanceToSquared(position) - b.group.position.distanceToSquared(position))[0];
        if (!shell || shell.group.position.distanceTo(position) > 8) return false;
        const found = spotNear(animal, shell.group.position.x, shell.group.position.z, .3 * shell.size * animal.size + animal.radius * .55, others);
        if (!found) return false;
        habit.shell = shell;
        habit.bigger = shell.size > own * 1.05;
        shell.owner = animal;
        setCourse(animal, found, 'roam', 'shell');
        return true;
      }
      return false;
    }

    // By night the lobster forages out in the open, away from its den.
    function roamAway(animal, den, others) {
      const position = animal.node.position;
      let best = null, score = -Infinity;
      for (let i = 0; i < 14; i++) {
        const angle = random() * TAU, distance = animal.profile.stride * (.5 + random() * .7);
        fit(candidate, animal, position.x + Math.cos(angle) * distance, position.z + Math.sin(angle) * distance);
        if (!path(animal, position, candidate) || !room(animal, candidate, others)) continue;
        const value = (den ? candidate.distanceTo(den.position) * .3 : 0) + random();
        if (value > score) { score = value; best = (best ?? new THREE.Vector3()).copy(candidate); }
      }
      if (!best) return false;
      setCourse(animal, best, 'roam', 'roam');
      return true;
    }

    function busy(animal) {
      const habit = animal.habit;
      return Boolean(habit && (habit.climb || habit.perch || habit.hole || habit.ride || habit.swap));
    }

    function face(node, angle, delta, rate = 4) {
      const facing = -angle;
      node.rotation.y += Math.atan2(Math.sin(facing - node.rotation.y), Math.cos(facing - node.rotation.y)) * Math.min(1, delta * rate);
    }

    function drive(animal, delta, day, others) {
      const { habit, mode, id } = animal;
      if (!habit) return false;
      // The pistol shrimp digs its burrow where it first comes out on the sand.
      if (id === 'pistol' && !habit.burrow) {
        habit.burrow = { x: animal.node.position.x, z: animal.node.position.z };
        burrowAt(habit.burrow, animal.size);
        // Shared with the fish: a shrimp goby keeps watch at its mouth (aquarium-fish-motion.mjs).
        burrows?.push(habit.burrow);
      }
      // The goby darting into the burrow is the shrimp's warning: close by, it backs in after it. How long
      // it stays in comes from its phase and the clock, leaving the habits' dice alone.
      if (id === 'pistol' && habit.burrow.alarm !== habit.alarmSeen) {
        habit.alarmSeen = habit.burrow.alarm;
        const { x, z } = animal.node.position;
        if (!habit.hole && !habit.gesture && Math.hypot(x - habit.burrow.x, z - habit.burrow.z) < 1.6) {
          habit.hole = { phase: 'in', depth: 0, hold: 3 + (animal.phase * 3.1 + api.clock() * .7) % 3, from: animal.node.position.clone(), speed: .9 };
          animal.alarm = 1.6;
        }
      }
      if (mode !== habit.stayMode) {
        habit.stayMode = mode;
        habit.stayed = false;
      }
      updateGesture(animal, delta);
      if (id === 'cleaner' && cleanerRide(animal, delta)) return true;
      if (habit.climb || mode === 'climb' || mode === 'tear') return climb(animal, delta);
      if (habit.perch || mode === 'perch') return perch(animal, delta);
      if (habit.hole || mode === 'burrow') return burrow(animal, delta);
      if (habit.swap || mode === 'shell') return changeShell(animal, delta, others);
      // Declared stays with their own length and gestures, still run by the ordinary rest.
      if (!habit.stayed && ['graze', 'den', 'dig', 'filter'].includes(mode)) {
        habit.stayed = true;
        animal.rest = mode === 'den' ? (day > .45 ? 10 : 4) + random() * 8 : mode === 'filter' ? 6 + random() * 6
          : mode === 'graze' ? 3.5 + random() * 4 : 2.5 + random() * 2.5;
        habit.puffIn = .2;
      }
      if (mode === 'graze' && animal.rest > 0) animal.bite = Math.max(animal.bite, .15);
      if (mode === 'dig' && animal.rest > 0) {
        habit.puffIn -= delta;
        if (habit.puffIn <= 0) {
          habit.puffIn = .35 + random() * .4;
          const { x, z } = animal.node.position, angle = -animal.node.rotation.y;
          puff?.(x + Math.cos(angle) * animal.radius * .8, z + Math.sin(angle) * animal.radius * .8, .45 * animal.size);
        }
      }
      if (id === 'pistol') pistolSnaps(animal, delta);
      return false;
    }

    // The kelp crab walks up a stem, tears at the blades for a while and climbs back down.
    function climb(animal, delta) {
      const { habit, node } = animal;
      const position = node.position;
      if (!habit.climb) {
        const stem = habit.stem;
        if (!stem) { restHere(animal, 'rest', .3); return false; }
        habit.climb = { phase: 'up', height: 0, top: Math.min(stem.height * .55, 1 + random() * .9), hold: 3 + random() * 4,
          angle: Math.atan2(position.z - stem.z, position.x - stem.x), off: Math.hypot(position.x - stem.x, position.z - stem.z),
          pitch: 0, speed: .3 };
      }
      const state = habit.climb, stem = habit.stem;
      if (state.phase === 'up') {
        state.height = Math.min(state.top, state.height + delta * state.speed * smooth(Math.min(1, .25 + state.height * 3)));
        if (state.height >= state.top) state.phase = 'tear';
      } else if (state.phase === 'tear') {
        state.hold -= delta;
        animal.bite = .2;
        // Bits of blade drift off where the crab tears at them.
        if (random() < delta * .9) puff?.(position.x, position.z, .3 * animal.size, '#5d6a32', position.y + .2 * animal.size);
        if (state.hold <= 0) state.phase = 'down';
      } else {
        state.height = Math.max(0, state.height - delta * state.speed * 1.15);
        // Back at the foot, the body levels out before the crab walks off.
        if (state.height <= 0 && state.pitch < .02) {
          habit.climb = null;
          habit.stem = null;
          node.rotation.z = 0;
          restHere(animal, 'rest', .25 + random() * .4);
          return false;
        }
      }
      animal.mode = state.phase === 'tear' ? 'tear' : 'climb';
      animal.pace = state.phase === 'tear' ? 0 : state.speed;
      stem.offset(state.height, sway);
      position.set(stem.x + Math.cos(state.angle) * state.off + sway.x, 0, stem.z + Math.sin(state.angle) * state.off + sway.z);
      position.y = floorAt(position.x, position.z) + GROUND + state.height;
      // Facing the stem, the body tips up the climb and levels out again at the foot.
      face(node, state.angle + Math.PI, delta);
      const level = 1.1 * smooth(Math.min(1, state.height / .3));
      state.pitch = state.height > 0 ? THREE.MathUtils.damp(state.pitch, level, 6, delta) : Math.max(0, state.pitch - delta * 2.5);
      node.rotation.z = state.pitch;
      return true;
    }

    // The porcelain crab climbs onto an anemone, sits in its crown filtering, and climbs down again.
    function perch(animal, delta) {
      const { habit, node } = animal;
      const position = node.position;
      if (!habit.perch) {
        const host = habit.host;
        if (!host) { restHere(animal, 'rest', .3); return false; }
        const size = host.scale.x, angle = Math.atan2(position.z - host.position.z, position.x - host.position.x);
        habit.perch = { phase: 'up', t: 0, from: position.clone(), hold: 7 + random() * 8,
          to: new THREE.Vector3(host.position.x + Math.cos(angle) * .14 * size, host.position.y + .4 * size, host.position.z + Math.sin(angle) * .14 * size) };
      }
      const state = habit.perch;
      if (state.phase === 'up' || state.phase === 'down') {
        state.t = Math.min(1, state.t + delta / 1.1);
        const k = smooth(state.phase === 'up' ? state.t : 1 - state.t);
        position.lerpVectors(state.from, state.to, k);
        position.y += Math.sin(Math.PI * k) * .08;
        animal.mode = 'perch';
        animal.pace = .4;
        if (state.t >= 1) {
          if (state.phase === 'down') {
            habit.perch = null;
            habit.host = null;
            restHere(animal, 'rest', .3);
            return false;
          }
          state.phase = 'sit';
          state.t = 0;
        }
      } else {
        state.hold -= delta;
        animal.mode = 'filter';
        animal.pace = 0;
        node.rotation.y += delta * .12 * Math.sin(api.clock() * .3 + animal.phase);
        if (state.hold <= 0) state.phase = 'down';
      }
      return true;
    }

    // The pistol shrimp backs into its burrow, waits out of sight and comes out again to clear the mouth.
    function burrow(animal, delta) {
      const { habit, node } = animal;
      const position = node.position;
      if (!habit.hole) habit.hole = { phase: 'in', depth: 0, hold: 3 + random() * 6, from: position.clone(), speed: .42 };
      const state = habit.hole, { x, z } = habit.burrow;
      if (state.phase === 'in') {
        // The first quarter of the way down is spent scurrying to the mouth: from a way off it goes no
        // faster than about a metre and a half a second, rather than shoot across to it.
        const away = Math.hypot(x - state.from.x, z - state.from.z);
        const rate = state.depth < .25 ? Math.min(state.speed, .25 / Math.max(.01, away)) : state.speed;
        state.depth = Math.min(.5, state.depth + delta * rate);
        if (state.depth >= .5) state.phase = 'hold';
      } else if (state.phase === 'hold') {
        state.hold -= delta;
        if (state.hold <= 0) state.phase = 'out';
      } else {
        state.depth = Math.max(0, state.depth - delta * .36);
        if (state.depth <= 0) {
          habit.hole = null;
          position.y = floorAt(position.x, position.z) + GROUND;
          restHere(animal, 'dig', 1.5 + random() * 1.5);
          return false;
        }
      }
      const k = smooth(Math.min(1, state.depth / .25));
      position.x = THREE.MathUtils.lerp(state.from.x, x, k);
      position.z = THREE.MathUtils.lerp(state.from.z, z, k);
      position.y = floorAt(position.x, position.z) + GROUND - state.depth * animal.size;
      animal.mode = 'burrow';
      animal.pace = state.phase === 'hold' ? 0 : .3;
      return true;
    }

    // Now and then, or at a fish that comes too close, the snapping claw cocks and shuts with a crack:
    // a bubble bursts from it with a flash of light.
    function pistolSnaps(animal, delta) {
      const { habit, node } = animal;
      if (habit.hole || habit.gesture) return;
      habit.snapIn -= delta;
      let visitor = false;
      if (swimmingContacts && habit.snapIn < 8) for (const [mesh] of swimmingContacts) {
        if (mesh.visible && mesh.position.distanceToSquared(node.position) < 1.7) { visitor = true; break; }
      }
      if (habit.snapIn > 0 && !visitor) return;
      habit.snapIn = 12 + random() * 16;
      habit.gesture = animal.gesture = { kind: 'snap', age: 0, fired: false };
    }

    function updateGesture(animal, delta) {
      const { habit, node } = animal;
      const gesture = habit.gesture;
      if (!gesture) return;
      gesture.age += delta;
      if (gesture.kind === 'snap' && !gesture.fired && gesture.age >= .52) {
        gesture.fired = true;
        // The tip of the snapping claw, in the tank.
        node.updateMatrixWorld(true);
        tip.set(.72, .18, .16).applyMatrix4(node.matrixWorld);
        snap?.(tip.x, tip.y, tip.z, animal.size);
      }
      if (gesture.age > .8) habit.gesture = animal.gesture = null;
    }

    // The hermit crab looks a shell over, probing it with its claws and antennae; if it is the larger, it
    // moves across, and its old shell is left lying on the sand.
    function changeShell(animal, delta, others) {
      const { habit, node } = animal;
      const entry = habit.shell;
      if (!entry) { restHere(animal, 'rest', .3); return false; }
      if (!habit.swap) habit.swap = { phase: 'inspect', t: 0, inspect: 1.8 + random() * 1.2 };
      const state = habit.swap, group = entry.group;
      const position = node.position;
      if (state.phase === 'inspect') {
        state.t += delta;
        animal.mode = 'inspect';
        animal.pace = 0;
        face(node, Math.atan2(group.position.z - position.z, group.position.x - position.x), delta);
        if (state.t < state.inspect) return true;
        if (!habit.bigger || !node.userData.shell || !node.userData.torso) {
          entry.owner = null;
          habit.swap = null;
          habit.shell = null;
          restHere(animal, 'rest', .4 + random() * .4);
          return false;
        }
        // Each shell keeps where it is in the tank as it changes hands, then eases to its new place.
        const old = node.userData.shell, torso = node.userData.torso;
        scene.attach(old);
        torso.attach(group);
        state.phase = 'move';
        state.t = 0;
        // Pull the body toward the larger shell while the old one rolls away.
        // Capture the route once, before the new shell follows the torso.
        state.start = position.clone();
        const step = Math.min(.16 * animal.size, .3 * entry.group.getWorldPosition(candidate).distanceTo(position));
        heading.subVectors(candidate, position).setY(0).normalize();
        fit(candidate, animal, position.x + heading.x * step, position.z + heading.z * step, 0);
        if (path(animal, position, candidate) && room(animal, candidate, others)) state.end = candidate.clone();
        state.old = old;
        state.fromNew = { position: group.position.clone(), quaternion: group.quaternion.clone(), scale: group.scale.clone() };
        state.toNew = { position: old.userData.carried.clone(), quaternion: new THREE.Quaternion(), scale: new THREE.Vector3().setScalar(entry.size) };
        state.fromOld = { position: old.position.clone(), quaternion: old.quaternion.clone() };
        // The old shell rolls off behind the crab onto its side.
        const back = node.localToWorld(new THREE.Vector3(-.45, 0, .1));
        const quaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(random() * .5, random() * TAU, 0));
        const saved = { position: old.position.clone(), quaternion: old.quaternion.clone() };
        old.position.set(back.x, back.y, back.z);
        old.quaternion.copy(quaternion);
        settle(old);
        state.toOld = { position: old.position.clone(), quaternion };
        old.position.copy(saved.position);
        old.quaternion.copy(saved.quaternion);
      }
      if (state.phase === 'move') {
        state.t = Math.min(1, state.t + delta / 1.4);
        const k = smooth(state.t);
        animal.mode = 'shell-change';
        animal.pace = 0;
        if (state.end) {
          candidate.lerpVectors(state.start, state.end, k);
          fit(candidate, animal, candidate.x, candidate.z, 0);
          if (api.clear(animal, position, candidate) && room(animal, candidate, others)) {
            animal.pace = delta > 0 ? position.distanceTo(candidate) / delta : 0;
            position.copy(candidate);
          } else state.end = null;
        }
        group.position.lerpVectors(state.fromNew.position, state.toNew.position, k);
        group.quaternion.slerpQuaternions(state.fromNew.quaternion, state.toNew.quaternion, k);
        group.scale.lerpVectors(state.fromNew.scale, state.toNew.scale, k);
        const old = state.old;
        old.position.lerpVectors(state.fromOld.position, state.toOld.position, k);
        old.position.y += Math.sin(Math.PI * k) * .12;
        old.quaternion.slerpQuaternions(state.fromOld.quaternion, state.toOld.quaternion, k);
        if (state.t < 1) return true;
        group.userData.carried = state.toNew.position.clone();
        node.userData.shell = group;
        entry.group = old;
        entry.size = old.userData.size;
        entry.owner = null;
        habit.swap = null;
        habit.shell = null;
        habit.lookAfter = api.clock() + 60 + random() * 60;
        restHere(animal, 'rest', .6 + random() * .5);
        return false;
      }
      return true;
    }

    // The cleaner shrimp climbs onto a fish that has stopped at its station and picks it over; the fish
    // holds still while it is being cleaned. Fish ignore the shrimp's body while it rides on them.
    // `cleaning` on the fish rises to 1 while the shrimp works on it and falls back after, for the fish
    // to open its mouth and gills.
    function cleanerRide(animal, delta) {
      const { habit, node } = animal;
      const position = node.position;
      const groomed = habit.groomed ??= new Map();
      for (const [mesh, weight] of groomed) {
        const working = habit.ride?.mesh === mesh && habit.ride.attached;
        const next = THREE.MathUtils.damp(weight, working ? 1 : 0, 4, delta);
        mesh.userData.cleaning = next;
        if (next < .01 && habit.ride?.mesh !== mesh) {
          groomed.delete(mesh);
          mesh.userData.cleaning = 0;
        } else groomed.set(mesh, next);
      }
      if (!habit.ride) {
        if (!swimmingContacts || habit.rideAfter > api.clock()) return false;
        let best = null, closest = 3.3 * 3.3;
        for (const [mesh, fish] of swimmingContacts) {
          const stay = fish.activity;
          if (!mesh.visible || stay?.kind !== 'clean' || !stay.until || fish.groomer) continue;
          const distance = mesh.position.distanceToSquared(position);
          if (distance < closest) { closest = distance; best = [mesh, fish]; }
        }
        if (!best) return false;
        release(animal);
        habit.ride = { mesh: best[0], fish: best[1], t: 0, attached: false, length: 3.5 + random() * 2.5, radius: animal.contact.radius };
        best[1].groomer = animal;
        animal.contact.radius = .02;
        groomed.set(best[0], groomed.get(best[0]) ?? 0);
      }
      const ride = habit.ride, { mesh, fish } = ride;
      ride.t += delta;
      const stay = fish.activity;
      // The flank behind the fish's head, on the side that faces the room.
      heading.copy(fish.heading ?? heading.set(1, 0, 0)).setY(0);
      if (heading.lengthSq() < 1e-6) heading.set(1, 0, 0);
      heading.normalize();
      lateral.crossVectors(heading, up);
      // The flank that faces the room when the shrimp comes to the fish; it keeps to that flank as the fish
      // turns, rather than hop across its back when the fish comes to face the view.
      ride.side ??= lateral.z < 0 ? -1 : 1;
      lateral.multiplyScalar(ride.side);
      const half = fish.contact?.half ?? [.4, .2, .12];
      target.copy(mesh.position).addScaledVector(heading, (fish.nose ?? .4) * .45).addScaledVector(up, half[1] * .55)
        .addScaledVector(lateral, half[2] * .85);
      // A fish drifting where the shrimp may not go (out of view, too high) is let go of.
      fit(candidate, animal, target.x, target.z, target.y - floorAt(target.x, target.z) - GROUND);
      const done = !mesh.visible || stay?.kind !== 'clean' || !stay.until || ride.t > ride.length
        || (!ride.attached && ride.t > 3) || candidate.distanceToSquared(target) > 4e-4;
      if (done) {
        fish.groomer = null;
        animal.contact.radius = ride.radius;
        habit.ride = null;
        habit.rideAfter = api.clock() + 4;
        // Back down to the bed in front of the station.
        fit(candidate, animal, position.x + (random() - .5) * .8, position.z + .3, .1);
        setCourse(animal, candidate, 'roam', 'roam');
        return false;
      }
      // While the shrimp works, the fish's stay at the station does not run out.
      if (ride.attached) stay.until += delta;
      const gap = position.distanceTo(target);
      if (!ride.attached) {
        position.lerp(target, Math.min(1, delta * 2.1 / Math.max(gap, .05)));
        if (gap < .06) ride.attached = true;
        animal.mode = 'approach';
        animal.pace = 1;
      } else {
        position.copy(target);
        animal.mode = 'ride';
        animal.pace = .15;
        animal.bite = .2;
      }
      face(node, Math.atan2(target.z - position.z + heading.z * .5, target.x - position.x + heading.x * .5), delta, 4);
      return true;
    }

    // A touch: the climbing crab hurries down, the pistol shrimp dives into its burrow, the cleaner lets go.
    function startle(animal) {
      const habit = animal.habit;
      if (!habit) return false;
      if (habit.climb) {
        habit.climb.phase = 'down';
        habit.climb.speed = .8;
        return true;
      }
      if (habit.perch) {
        if (habit.perch.phase === 'sit') { habit.perch.phase = 'down'; habit.perch.t = 0; }
        return true;
      }
      if (habit.hole) {
        habit.hole.hold = Math.max(habit.hole.hold, 3);
        if (habit.hole.phase === 'out') habit.hole.phase = 'in';
        return true;
      }
      if (habit.swap) return true;
      if (habit.ride) {
        habit.ride.length = 0;
        return false;
      }
      const { burrow } = habit;
      if (burrow && Math.hypot(animal.node.position.x - burrow.x, animal.node.position.z - burrow.z) < 1.6) {
        habit.hole = { phase: 'in', depth: 0, hold: 4 + random() * 4, from: animal.node.position.clone(), speed: .9 };
        animal.alarm = 1.6;
        return true;
      }
      return false;
    }

    return { add, choose, drive, busy, startle };
  };
}
