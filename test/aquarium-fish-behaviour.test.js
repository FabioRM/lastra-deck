'use strict';

// What the aquarium fish do of their own (section 3.2 of docs/todo-abitanti-habitat.md): shoals that
// open and close, fish that graze together, shelter, rest, display and court. Each behaviour is a
// declared stay or a change of course, and none of them ever leaves a fish standing still.
const test = require('node:test');
const assert = require('node:assert/strict');

const BODY = { contact: { center: 0, half: [.45, .2, .12] }, radius: .5, height: .25, nose: .4 };

async function tank(stock, extra = {}) {
  const [THREE, { makeFishMotion }, { seededRandom }, { createFoodSimulation }] = await Promise.all([import('three'),
    import('../src/renderer/aquarium-fish-motion.mjs'), import('../src/renderer/aquarium-materials.mjs'),
    import('../src/renderer/aquarium-feeding.mjs')]);
  const swimmingContacts = new Map(), random = seededRandom(extra.seed ?? 4113);
  const food = createFoodSimulation({ random, floor: () => 0 });
  const motion = makeFishMotion(extra.width ?? 10, extra.landmarks ?? [], food, { waterline: 7.25, swimmingContacts, ...extra.options });
  for (const [id, count, body, prepare] of stock) {
    const meshes = Array.from({ length: count }, (_, index) => {
      const mesh = new THREE.Object3D();
      mesh.userData.swimStroke = new THREE.Vector4();
      prepare?.(mesh, index);
      return mesh;
    });
    motion.add(id, { speed: 1, pattern: 2 }, meshes, random, body ?? BODY);
  }
  return { THREE, motion, food, fish: [...swimmingContacts.values()] };
}

// Runs a tank at 30 frames a second and calls back after every frame with the time and each fish's speed.
function run(motion, fish, seconds, day, each) {
  const last = new Map(fish.map((f) => [f, f.mesh.position.clone()]));
  for (let tick = 1; tick <= seconds * 30; tick++) {
    motion.draw(1 / 30, day);
    const speeds = new Map();
    for (const f of fish) {
      speeds.set(f, last.get(f).distanceTo(f.mesh.position) * 30);
      last.get(f).copy(f.mesh.position);
    }
    each?.(tick / 30, speeds);
  }
}

test('a pass aimed into the front glass is abandoned without waiting for its timeout', async () => {
  const { motion, fish: [fish] } = await tank([['regal', 1]]);
  motion.draw(1 / 30, 1);
  fish.mesh.position.set(0, 3, 8);
  fish.heading.set(0, 0, 1);
  fish.mesh.rotation.set(0, -Math.PI / 2, 0, 'YXZ');
  fish.passCourse.set(.01, 0, 1).normalize();
  fish.passUntil = 5;
  motion.draw(1 / 30, 1);
  assert.ok(fish.mesh.position.z <= 8);
  assert.ok(fish.passUntil < 5, 'a movement clipped to the drift of the water needs a different route');
});

// The mean distance of a school's visible followers from their leader.
function spread(leader) {
  const members = leader.followers.filter((f) => f.mesh.visible);
  return members.reduce((sum, f) => sum + f.mesh.position.distanceTo(leader.mesh.position), 0) / Math.max(1, members.length);
}

// How loosely a school swims: the mean distance from each member to its nearest school-mate.
function looseness(leader) {
  const members = [leader, ...leader.followers].filter((f) => f.mesh.visible);
  let sum = 0;
  for (const f of members) {
    let nearest = Infinity;
    for (const other of members) if (other !== f) nearest = Math.min(nearest, f.mesh.position.distanceTo(other.mesh.position));
    sum += nearest;
  }
  return sum / members.length;
}

const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;

// The longest spell, in seconds, that a fish spends all but still (under 1 cm/s) while it is watched.
// One frame in which a hovering fish's own drift cancels its host's crawl is no stop; a spell is.
function stillness() {
  const spells = new Map();
  let longest = 0;
  return {
    check(fish, speed, watched = true) {
      const spell = watched && speed < .01 ? (spells.get(fish) ?? 0) + 1 / 30 : 0;
      spells.set(fish, spell);
      longest = Math.max(longest, spell);
    },
    get longest() { return longest; },
  };
}

test('surgeonfish graze side by side along a rock, a school together and another species alongside', async () => {
  const { motion, fish } = await tank([['tang', 3], ['yellowTang', 2]], {
    landmarks: [{ x: -2, z: -2, size: 1.4 }, { x: 3, z: -3, size: 1.2 }],
  });
  const tangs = fish.filter((f) => f.id === 'tang'), leader = tangs.find((f) => !f.leader);
  let together = 0, mixed = 0, sideOn = 0, grazing = 0, slowest = Infinity;
  run(motion, fish, 300, 1, (time, speeds) => {
    const at = (f) => f.activity?.kind === 'graze' && f.activity.until > time;
    if (at(leader) && leader.followers.some(at)) together++;
    for (const tang of tangs) for (const other of fish) {
      if (other.id === 'yellowTang' && at(tang) && at(other) && tang.mesh.position.distanceTo(other.mesh.position) < 4) mixed++;
    }
    for (const f of fish) {
      if (!at(f)) continue;
      grazing++;
      // Side on to the rock and the view, so the grazing reads on the panel.
      if (Math.abs(f.heading.x) > .9) sideOn++;
      slowest = Math.min(slowest, speeds.get(f));
    }
  });
  assert.ok(together > 30, `the school's followers graze beside their leader (${together} frames)`);
  assert.ok(mixed > 30, `a yellow tang grazes alongside the blue tangs (${mixed} frames)`);
  assert.ok(sideOn / grazing > .7, `grazers face along the rock (${sideOn} of ${grazing} frames)`);
  assert.ok(slowest > .01, `a grazing fish never stands still (${slowest.toFixed(3)})`);
});

test('an anthias shoal spreads out over the coral to feed in the current and closes up to move on', async () => {
  const { motion, fish } = await tank([['anthias', 9]], {
    landmarks: [{ x: 0, z: -2, size: 1.5 }, { x: -4, z: -4, size: 1.2 }], options: { current: .74 },
  });
  const leader = fish.find((f) => !f.leader);
  const feeding = [], travelling = [];
  let bites = 0, upstream = 0, held = 0;
  run(motion, fish, 240, 1, (time) => {
    const stay = leader.activity;
    if (stay?.kind === 'plankton' && stay.until > time) {
      const settled = leader.followers.filter((f) => f.activity?.until > time);
      if (settled.length >= 6) feeding.push(looseness(leader));
      for (const f of settled) {
        held++;
        if (f.heading.x < -.7) upstream++;
        if (f.bite > .3) bites++;
      }
    } else if (!stay && leader.followers.every((f) => !f.activity) && time > 5) travelling.push(looseness(leader));
  });
  assert.ok(feeding.length > 60 && travelling.length > 60, `the shoal both feeds and travels (${feeding.length}, ${travelling.length})`);
  assert.ok(mean(feeding) > mean(travelling) * 1.25,
    `the shoal opens out to feed (${mean(feeding).toFixed(2)}) and closes up to travel (${mean(travelling).toFixed(2)})`);
  assert.ok(upstream / held > .7, `feeding anthias face into the current (${upstream} of ${held})`);
  assert.ok(bites > 0, 'and snap at the plankton');
});

test('a sardine shoal opens like a fountain round a turtle swimming through it and closes behind it', async () => {
  const [THREE, { fishContact, poseFishContact }] = await Promise.all([import('three'), import('../src/renderer/aquarium-fish-contact.mjs')]);
  const turtle = { node: new THREE.Object3D(), contact: fishContact({ center: .045, half: [1.43, .82, 1.76] }, .93),
    velocity: new THREE.Vector3(), heading: new THREE.Vector3(1, 0, 0) };
  turtle.node.visible = false;
  const { motion, fish } = await tank([['sardine', 12]], { width: 25, options: { visitors: [turtle] } });
  const leader = fish.find((f) => !f.leader);
  const extent = () => Math.max(...fish.map((f) => f.mesh.position.distanceTo(leader.mesh.position)));
  const before = [];
  run(motion, fish, 20, 1, (time) => { if (time > 14) before.push(extent()); });
  // The turtle comes head-on at the shoal from a few metres ahead of it and swims straight on through.
  const course = new THREE.Vector3(-leader.heading.x, 0, -leader.heading.z).normalize();
  turtle.node.position.copy(leader.mesh.position).addScaledVector(course, -7);
  turtle.node.rotation.set(0, -Math.atan2(course.z, course.x), 0);
  turtle.node.visible = true;
  turtle.heading.copy(course);
  turtle.velocity.copy(course).multiplyScalar(1.6);
  const offset = new THREE.Vector3();
  let left = 0, right = 0, inside = 0, near = 0, slowest = Infinity;
  run(motion, fish, 9, 1, (time, speeds) => {
    turtle.node.position.addScaledVector(turtle.velocity, 1 / 30);
    poseFishContact(turtle.contact, turtle.node.position, turtle.node.rotation);
    for (const f of fish) {
      offset.subVectors(f.mesh.position, turtle.contact.center);
      const along = offset.dot(course);
      if (Math.abs(along) > 1.6) continue;
      offset.addScaledVector(course, -along);
      const side = offset.x * course.z - offset.z * course.x;
      near++;
      if (Math.hypot(offset.x, offset.z) < 1.2 && Math.abs(offset.y) < .8) inside++;
      if (side > 0) left++; else right++;
      slowest = Math.min(slowest, speeds.get(f));
    }
  });
  assert.ok(near > 20, `the turtle passes through the shoal (${near})`);
  assert.ok(left > near * .15 && right > near * .15, `the shoal parts to both sides (${left} left, ${right} right)`);
  assert.ok(inside / near < .1, `and leaves the turtle's path open (${inside} of ${near})`);
  assert.ok(slowest > .2, `no sardine stops to let it by (${slowest.toFixed(2)})`);
  turtle.node.visible = false;
  const after = [];
  run(motion, fish, 10, 1, (time) => { if (time > 4) after.push(extent()); });
  assert.ok(mean(after) < mean(before) * 1.3 + .5,
    `the shoal closes again behind the turtle (${mean(after).toFixed(2)} from its head, ${mean(before).toFixed(2)} before)`);
});

test('a neon shoal draws in close low by the roots, and a rummy-nose school swims in step in mid water', async () => {
  {
    const { motion, fish } = await tank([['tetra', 10]], { landmarks: [{ x: -2, z: -3, size: 1.4 }, { x: 3, z: -1, size: 1.1 }] });
    const leader = fish.find((f) => !f.leader);
    const shaded = [], open = [];
    let low = 0;
    run(motion, fish, 240, 1, (time) => {
      if (leader.activity?.kind === 'shade' && leader.activity.until > time) {
        if (leader.activity.until - time < 6) shaded.push(spread(leader));
        if (leader.mesh.position.y < 2.4) low++;
      } else if (!leader.activity && time > 5) open.push(spread(leader));
    });
    assert.ok(shaded.length > 60, `the neons gather in the shade (${shaded.length} frames)`);
    assert.ok(mean(shaded) < mean(open) * .85, `close together (${mean(shaded).toFixed(2)} against ${mean(open).toFixed(2)} in open water)`);
    assert.ok(low > shaded.length * .8, `and low down (${low} of ${shaded.length})`);
  }
  {
    // A tank wide enough that the school is not forever turning back at the glass.
    const { motion, fish } = await tank([['rummy', 10]], { width: 25 });
    const leader = fish.find((f) => !f.leader);
    let aligned = 0, samples = 0, midWater = 0, frames = 0;
    run(motion, fish, 120, 1, (time) => {
      if (time < 5) return;
      frames++;
      // Neither down by the bed nor up at the surface.
      if (leader.mesh.position.y > 7.25 * .22 && leader.mesh.position.y < 7.25 * .78) midWater++;
      for (const f of leader.followers) {
        samples++;
        aligned += f.heading.dot(leader.heading);
      }
    });
    assert.ok(aligned / samples > .9, `the school turns as one (${(aligned / samples).toFixed(3)})`);
    assert.ok(midWater / frames > .8, `in mid water (${midWater} of ${frames} frames)`);
  }
});

test('moorish idols keep in pairs along the wreck', async () => {
  const [THREE, { makeDecorations }, { aquariumObstacles }, { aquariumResources, seededRandom }, { floorAt }] = await Promise.all([
    import('three'), import('../src/renderer/aquarium-decorations.mjs'), import('../src/renderer/aquarium-obstacles.mjs'),
    import('../src/renderer/aquarium-materials.mjs'), import('../src/renderer/aquarium-habitat.mjs')]);
  const scene = new THREE.Scene(), resources = aquariumResources(), obstacles = aquariumObstacles();
  try {
    const { nodes } = makeDecorations(scene, resources, {}, floorAt, 18, [{ type: 'wreck', x: -12, depth: 63, size: 155, rotation: 16 }],
      seededRandom(3), 'eco', obstacles);
    const [wreck] = nodes;
    wreck.updateMatrixWorld();
    const { motion, fish } = await tank([['moorish', 4]], { options: { obstacles, shelters: nodes } });
    const leaders = fish.filter((f) => !f.leader);
    assert.equal(leaders.length, 2, 'four idols swim as two pairs');
    for (const leader of leaders) assert.equal(leader.followers.length, 1);
    const local = new THREE.Vector3();
    let alongside = 0, frames = 0;
    run(motion, fish, 180, 1, () => {
      for (const leader of leaders) {
        frames++;
        wreck.worldToLocal(local.copy(leader.mesh.position));
        if (Math.abs(local.x) < 4.6 && Math.abs(local.z) < 4) alongside++;
      }
    });
    assert.ok(alongside / frames > .4, `the pairs swim along the wreck (${alongside} of ${frames} frames)`);
  } finally {
    scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); });
    resources.dispose();
  }
});

// A ledge of rock standing clear of the bed, as an overhang for the tests of shelters.
async function ledge(THREE, at = [0, 2.7, -3], size = [6, .5, 2.4]) {
  const [{ aquariumObstacles }, { aquariumResources, placeInstances }] = await Promise.all([
    import('../src/renderer/aquarium-obstacles.mjs'), import('../src/renderer/aquarium-materials.mjs')]);
  const resources = aquariumResources(), obstacles = aquariumObstacles(), scene = new THREE.Scene();
  const box = resources.keep(new THREE.BoxGeometry(1, 1, 1)), stone = resources.keep(new THREE.MeshStandardMaterial());
  obstacles.add(placeInstances(scene, box, stone, [{ position: at, scale: size }]));
  return { obstacles, dispose() { scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); }); resources.dispose(); } };
}

test('Banggai cardinals hover among the spines of an urchin and follow it as it crawls', async () => {
  const [THREE, { fishContact, poseFishContact }] = await Promise.all([import('three'), import('../src/renderer/aquarium-fish-contact.mjs')]);
  const urchin = { id: 'urchin', profile: {}, node: new THREE.Object3D(), height: .2, contact: fishContact({ center: 0, half: [.35, .2, .35] }, 1) };
  urchin.node.position.set(1, 0, -2);
  const { motion, fish } = await tank([['cardinal', 2]], { options: { visitors: [urchin] } });
  let sheltering = 0, close = 0;
  const still = stillness();
  for (const [day, seconds] of [[1, 240], [.05, 120]]) {
    run(motion, fish, seconds, day, (time, speeds) => {
      // The urchin creeps along the bed.
      urchin.node.position.x = 1 + Math.sin(time * .02) * 2;
      poseFishContact(urchin.contact, urchin.node.position, urchin.node.rotation);
      for (const f of fish) {
        if (f.activity?.kind !== 'urchin' || !(f.activity.until > time)) continue;
        sheltering++;
        if (Math.hypot(f.mesh.position.x - urchin.node.position.x, f.mesh.position.z - urchin.node.position.z) < 1) close++;
        still.check(f, speeds.get(f));
      }
    });
  }
  assert.ok(sheltering > 300, `the cardinals shelter by the urchin (${sheltering} frames)`);
  assert.ok(close / sheltering > .8, `among its spines, wherever it crawls (${close} of ${sheltering})`);
  assert.ok(still.longest < .3, `never still for long (${still.longest.toFixed(2)} s)`);
});

test('a scorpionfish lies propped on its fins on the bed among the kelp, then sets off with a push', async () => {
  const { floorAt } = await import('../src/renderer/aquarium-habitat.mjs');
  const { motion, fish } = await tank([['rockfish', 1, { contact: { center: 0, half: [.9, .35, .25] }, radius: 1, height: .4, nose: .8 }]], {
    landmarks: [{ x: -2, z: -2, size: 1.2 }, { x: 3, z: -4, size: 1 }],
  });
  const [rockfish] = fish;
  let lying = 0, low = 0, noseUp = 0, slowest = Infinity, settingOff = 0, ended = -1;
  run(motion, fish, 300, 1, (time, speeds) => {
    const stay = rockfish.activity, { x, y, z } = rockfish.mesh.position;
    if (stay?.kind === 'perch' && stay.until > time && time - stay.start > 2) {
      lying++;
      if (y - floorAt(x, z) < rockfish.height * .9) low++;
      if (rockfish.mesh.rotation.z > .04) noseUp++;
      slowest = Math.min(slowest, speeds.get(rockfish));
      ended = stay.until;
    }
    // Within a second of getting up it swims off faster than it cruises.
    if (ended > 0 && time > ended && time < ended + 1) settingOff = Math.max(settingOff, speeds.get(rockfish) / rockfish.cruise);
  });
  assert.ok(lying > 150, `the scorpionfish lies on the bed (${lying} frames)`);
  assert.ok(low / lying > .8, `down on its fins, lower than it swims (${low} of ${lying})`);
  assert.ok(noseUp / lying > .8, `propped with its head up (${noseUp} of ${lying})`);
  assert.ok(slowest > .003, `breathing, never quite still (${slowest.toFixed(4)})`);
  assert.ok(settingOff > .9, `and sets off with a push (${settingOff.toFixed(2)} of its cruising speed)`);
});

test('a royal gramma swims upside down along the roof of an overhang, a regal angelfish browses under it', async () => {
  const THREE = await import('three');
  const roof = await ledge(THREE);
  try {
    const { motion, fish } = await tank([['gramma', 1], ['regal', 1, { contact: { center: 0, half: [.6, .35, .15] }, radius: .7, height: .4, nose: .5 }]], {
      landmarks: [{ x: 0, z: -3, size: 1.2 }], options: { obstacles: roof.obstacles },
    });
    const gramma = fish.find((f) => f.id === 'gramma'), regal = fish.find((f) => f.id === 'regal');
    const seen = { vault: 0, upsideDown: 0, under: 0, browsing: 0, lookingUp: 0 };
    const still = stillness();
    run(motion, fish, 300, 1, (time, speeds) => {
      const vaulting = gramma.activity?.kind === 'vault' && gramma.activity.until > time && time - gramma.activity.start > 1.5;
      if (vaulting) {
        seen.vault++;
        if (Math.cos(gramma.mesh.rotation.x) < -.9) seen.upsideDown++;
        if (gramma.mesh.position.y < 2.45 && Math.abs(gramma.mesh.position.x) < 3.6 && Math.abs(gramma.mesh.position.z + 3) < 1.6) seen.under++;
      }
      still.check(gramma, speeds.get(gramma), vaulting);
      const browsing = regal.activity?.kind === 'overhang' && regal.activity.until > time && time - regal.activity.start > 1.5;
      if (browsing) {
        seen.browsing++;
        if (regal.mesh.rotation.z > .15) seen.lookingUp++;
      }
      still.check(regal, speeds.get(regal), browsing);
    });
    assert.ok(seen.vault > 60, `the gramma swims along the roof (${seen.vault} frames)`);
    assert.ok(seen.upsideDown / seen.vault > .7, `upside down (${seen.upsideDown} of ${seen.vault})`);
    assert.ok(seen.under / seen.vault > .8, `under the ledge (${seen.under} of ${seen.vault})`);
    assert.ok(seen.browsing > 60 && seen.lookingUp / seen.browsing > .7,
      `the regal browses under the ledge looking up (${seen.lookingUp} of ${seen.browsing})`);
    assert.ok(still.longest < .3, `neither is ever still for long (${still.longest.toFixed(2)} s)`);
  } finally {
    roof.dispose();
  }
});

test('a flame angelfish goes in through the open top of the wreck, along its hull and out again', async () => {
  const [THREE, { makeDecorations }, { aquariumObstacles }, { aquariumResources, seededRandom }, { floorAt }] = await Promise.all([
    import('three'), import('../src/renderer/aquarium-decorations.mjs'), import('../src/renderer/aquarium-obstacles.mjs'),
    import('../src/renderer/aquarium-materials.mjs'), import('../src/renderer/aquarium-habitat.mjs')]);
  const scene = new THREE.Scene(), resources = aquariumResources(), obstacles = aquariumObstacles();
  try {
    const { nodes } = makeDecorations(scene, resources, {}, floorAt, 18, [{ type: 'wreck', x: -12, depth: 63, size: 155, rotation: 16 }],
      seededRandom(3), 'eco', obstacles);
    const [wreck] = nodes;
    wreck.updateMatrixWorld();
    const { motion, fish } = await tank([['flame', 2]], { width: 18, options: { obstacles, shelters: nodes } });
    const local = new THREE.Vector3();
    const inside = (f) => {
      wreck.worldToLocal(local.copy(f.mesh.position));
      // Within the hull: above its keel, below its sides and between them.
      return Math.abs(local.x) < 2.8 && local.y > .45 && local.y < 1.8 && Math.abs(local.z) < 1;
    };
    let trips = 0, within = 0, strayed = 0;
    const was = new Map(), still = stillness();
    run(motion, fish, 240, 1, (time, speeds) => {
      for (const f of fish) {
        const going = Boolean(f.activity?.kind === 'crevice' && f.activity.until > time && f.activity.route);
        if (going && inside(f)) within++;
        still.check(f, speeds.get(f), going);
        if (was.get(f) && !going) trips++;
        // Out of a trip into the wreck, no fish is left inside its hull.
        if (!going && inside(f)) strayed++;
        was.set(f, going);
      }
    });
    assert.ok(trips >= 2, `the flame angelfish go in and out of the wreck (${trips} trips)`);
    assert.ok(within > 30, `inside its hull for a while (${within} frames)`);
    assert.equal(strayed, 0, 'and come out again');
    assert.ok(still.longest < .3, `never still for long (${still.longest.toFixed(2)} s)`);
  } finally {
    scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); });
    resources.dispose();
  }
});

test('a scalare hangs upright among the plant stems and glides on from one to the next', async () => {
  const { motion, fish } = await tank([['angel', 2]], { landmarks: [{ x: -2, z: -2, size: 1.2 }, { x: 3, z: -3, size: 1 }] });
  let hanging = 0, upright = 0, headDown = 0, glides = 0;
  const legs = new Map(), still = stillness();
  run(motion, fish, 240, 1, (time, speeds) => {
    for (const f of fish) {
      const stay = f.activity;
      if (stay?.kind !== 'stems' || !(stay.until > time) || !stay.route) continue;
      if (time < stay.restUntil && time - stay.start > 1) {
        hanging++;
        if (Math.abs(Math.sin(f.mesh.rotation.x)) < .12) upright++;
        if (f.mesh.rotation.z < -.04) headDown++;
      }
      still.check(f, speeds.get(f));
      if (legs.get(f) !== undefined && stay.leg > legs.get(f)) glides++;
      legs.set(f, stay.leg);
    }
  });
  assert.ok(hanging > 60, `the scalare hang among the stems (${hanging} frames)`);
  assert.ok(upright / hanging > .9 && headDown / hanging > .7, `upright, head a little down (${upright}, ${headDown} of ${hanging})`);
  assert.ok(glides >= 2, `and glide on between them (${glides})`);
  assert.ok(still.longest < .3, `never still for long (${still.longest.toFixed(2)} s)`);
});

// A shrimp goby keeps watch at the mouth of the pistol shrimp's burrow, lying on the sand beside it; at a
// scare over it, it darts into the burrow head first, stays out of sight a few seconds and comes out again,
// and the alarm it raises is the shrimp's warning. By night it stays in. It never jumps.
test('a shrimp goby keeps watch at its burrow and darts into it at a scare', async () => {
  const burrows = [{ x: -1, z: -2 }];
  const { motion, fish } = await tank([['goby', 1]], { options: { burrows } });
  const [goby] = fish, mouth = (f) => Math.hypot(f.mesh.position.x - burrows[0].x, f.mesh.position.z - burrows[0].z);
  let watching = 0, low = 0, seen = 0, jump = 0, hidden = 0, back = false, scared = 0;
  const last = goby.mesh.position.clone(), still = stillness();
  for (let tick = 1; tick <= 90 * 30; tick++) {
    if (tick === 40 * 30) {
      scared = tick;
      motion.startle(burrows[0].x + .6, 6.7, burrows[0].z);
    }
    motion.draw(1 / 30, 1);
    const visible = goby.mesh.visible, speed = last.distanceTo(goby.mesh.position) * 30;
    if (visible && seen) jump = Math.max(jump, speed / 30);
    last.copy(goby.mesh.position);
    if (!visible) { hidden++; continue; }
    seen++;
    if (goby.activity?.kind === 'burrow' && goby.activity.until > tick / 30 && mouth(goby) < 1) {
      watching++;
      if (goby.mesh.position.y < goby.height + .1) low++;
      still.check(goby, speed);
    }
    if (scared && hidden && tick > scared && mouth(goby) < .8) back = true;
  }
  assert.ok(watching > 30 * 30, `it keeps watch at the mouth (${(watching / 30).toFixed(1)} s)`);
  assert.ok(low / watching > .8, `lying on the sand (${(low / watching * 100).toFixed(0)} %)`);
  assert.ok(still.longest < .5, `and never still for long (${still.longest.toFixed(2)} s)`);
  assert.ok(hidden > 30 * 3 && burrows[0].alarm >= 1, `at the scare it goes into the burrow (${(hidden / 30).toFixed(1)} s out of sight, ${burrows[0].alarm} alarms)`);
  assert.ok(back, 'and comes out again to its watch');
  assert.ok(jump < .2, `without a jump (${jump.toFixed(3)} in a frame)`);
  // By night it stays in its burrow.
  let inside = 0;
  for (let tick = 0; tick < 60 * 30; tick++) {
    motion.draw(1 / 30, .05);
    if (!goby.mesh.visible) inside++;
  }
  assert.ok(inside > 40 * 30, `by night it stays in (${(inside / 30).toFixed(1)} s of 60)`);
});

// The fins and mouth a display or a gulp moves, as the fish module gives every fish.
const withDisplay = (THREE) => (mesh) => { mesh.userData.display = new THREE.Vector2(); };

test('a mandarin goes along the bed in small darts and glides, never stopping', async () => {
  const { motion, fish } = await tank([['mandarin', 2]], { landmarks: [{ x: -2, z: -2, size: 1.2 }] });
  const traces = new Map(fish.map((f) => [f, []]));
  run(motion, fish, 60, 1, (time, speeds) => { if (time > 5) for (const f of fish) traces.get(f).push(speeds.get(f)); });
  for (const [f, speeds] of traces) {
    // Within each dart (about 0.87 s) the fastest moment is well over twice the slowest.
    const window = Math.round(30 / 1.15), ratios = [];
    for (let i = 0; i + window <= speeds.length; i += window) {
      const part = speeds.slice(i, i + window);
      ratios.push(Math.max(...part) / Math.max(1e-3, Math.min(...part)));
    }
    const typical = ratios.sort((a, b) => a - b)[ratios.length >> 1];
    assert.ok(typical > 2.2, `a mandarin darts and glides (fastest to slowest ${typical.toFixed(2)} in a typical dart)`);
    assert.ok(Math.min(...speeds) > f.cruise * .08, `but never stops (${Math.min(...speeds).toFixed(3)})`);
  }
});

test('a discus leans into its turns, more than other fish', async () => {
  const lean = async (id) => {
    const { motion, fish } = await tank([[id, 1]], { width: 18 });
    const [f] = fish;
    let into = 0, turning = 0, sum = 0, last = f.mesh.rotation.y;
    run(motion, fish, 120, 1, () => {
      const rate = Math.atan2(Math.sin(f.mesh.rotation.y - last), Math.cos(f.mesh.rotation.y - last)) * 30;
      last = f.mesh.rotation.y;
      if (Math.abs(rate) < .5) return;
      turning++;
      // Turning left (the yaw growing) a fish leaning in tips its back to its left, a negative roll.
      if (Math.sign(f.mesh.rotation.x) === -Math.sign(rate)) into++;
      sum += Math.abs(f.mesh.rotation.x);
    });
    return { into: into / turning, roll: sum / turning, turning };
  };
  const discus = await lean('discus'), tetra = await lean('tetra');
  assert.ok(discus.turning > 60 && discus.into > .8, `the discus leans into its turns (${(discus.into * 100).toFixed(0)} % of ${discus.turning} frames)`);
  assert.ok(tetra.into > .7, `as every fish does (${(tetra.into * 100).toFixed(0)} %)`);
  assert.ok(discus.roll > tetra.roll * 1.2, `the discus further (${discus.roll.toFixed(3)} against ${tetra.roll.toFixed(3)} rad)`);
});

test('a butterflyfish pokes its beak into a crevice in the side of a rock', async () => {
  const THREE = await import('three');
  const rock = await ledge(THREE, [0, .9, -3], [2.4, 2.6, 2.4]);
  try {
    const { motion, fish } = await tank([['butterfly', 1, { contact: { center: 0, half: [.55, .3, .1] }, radius: .65, height: .35, nose: .55 }]], {
      landmarks: [{ x: 0, z: -3, size: 1.2 }], options: { obstacles: rock.obstacles },
    });
    const [butterfly] = fish;
    let probing = 0, close = 0, facing = 0, pecks = 0;
    const still = stillness();
    run(motion, fish, 300, 1, (time, speeds) => {
      const stay = butterfly.activity, at = stay?.kind === 'probe' && stay.until > time && time - stay.start > 1.2;
      still.check(butterfly, speeds.get(butterfly), at);
      if (!at) return;
      probing++;
      // The beak tip against the rock's side, which stands at x = ±1.2.
      const nose = butterfly.mesh.position.x + butterfly.heading.x * butterfly.contact.half[0];
      if (Math.abs(Math.abs(nose) - 1.2) < .45) close++;
      if (butterfly.heading.dot(stay.face) > .9) facing++;
      if (butterfly.bite > .3) pecks++;
    });
    assert.ok(probing > 60, `the butterflyfish probes the rock (${probing} frames)`);
    assert.ok(close / probing > .8 && facing / probing > .8, `beak to the rock, facing it (${close}, ${facing} of ${probing})`);
    assert.ok(pecks > 0, 'pecking');
    assert.ok(still.longest < .3, `never still for long (${still.longest.toFixed(2)} s)`);
  } finally {
    rock.dispose();
  }
});

test('a koi rises to a floating flake with its mouth open and its head up', async () => {
  const THREE = await import('three');
  const { motion, fish, food } = await tank([['koi', 2, undefined, withDisplay(THREE)]]);
  run(motion, fish, 10, 1);
  let gaping = 0, headUp = 0;
  for (let drop = 0; drop < 4; drop++) {
    const [koi] = fish;
    food.drop(koi.mesh.position.x + koi.heading.x * 1.5, koi.mesh.position.z, 7.25, 'flakes', 2);
    run(motion, fish, 6, 1, () => {
      food.step(1 / 30);
      for (const f of fish) {
        if (f.mesh.userData.display.y > .5) {
          gaping++;
          if (f.mesh.rotation.z > .15) headUp++;
        }
      }
    });
    run(motion, fish, 8, 1, () => food.step(1 / 30));
  }
  assert.ok(gaping > 10, `a koi opens its mouth to the floating flakes (${gaping} frames)`);
  assert.ok(headUp / gaping > .6, `with its head tipped up (${headUp} of ${gaping})`);
});

test('two male bettas flare at each other, and a male guppy dances in front of a female', async () => {
  const THREE = await import('three');
  {
    const { motion, fish } = await tank([['betta', 2, undefined, withDisplay(THREE)]]);
    let displays = 0, flared = 0, facing = 0;
    const still = stillness();
    run(motion, fish, 120, 1, (time, speeds) => {
      for (const f of fish) {
        const on = f.activity?.kind === 'display' && f.activity.until > time;
        still.check(f, speeds.get(f), on);
        if (!on) continue;
        displays++;
        if (f.mesh.userData.display.x > .8) flared++;
        const toward = f.activity.host.mesh.position.clone().sub(f.mesh.position).setY(0).normalize();
        if (f.heading.dot(toward) > .7) facing++;
      }
    });
    assert.ok(displays > 60, `the bettas display (${displays} frames)`);
    assert.ok(flared / displays > .5 && facing / displays > .6, `fins spread, facing each other (${flared}, ${facing} of ${displays})`);
    assert.ok(still.longest < .3, `never still for long (${still.longest.toFixed(2)} s)`);
  }
  {
    const { motion, fish } = await tank([['guppy', 6, undefined, (mesh, index) => { mesh.userData.female = index % 3 === 2; }]]);
    let dancing = 0, close = 0, femaleCourting = 0, swings = 0;
    const lastSide = new Map(), still = stillness();
    run(motion, fish, 180, 1, (time, speeds) => {
      for (const f of fish) {
        const on = f.activity?.kind === 'court' && f.activity.until > time;
        still.check(f, speeds.get(f), on);
        if (!on) continue;
        if (f.mesh.userData.female) femaleCourting++;
        dancing++;
        const her = f.activity.host.mesh.position;
        if (f.mesh.position.distanceTo(her) < 2) close++;
        // Which side of the line from her he is on, across his own facing: it swings back and forth.
        const side = Math.sign((f.mesh.position.x - her.x) * f.heading.z - (f.mesh.position.z - her.z) * f.heading.x
          + Math.sin(time * 6.5 + f.phase) * 1e-3);
        if (lastSide.has(f) && side !== lastSide.get(f)) swings++;
        lastSide.set(f, side);
      }
    });
    assert.equal(femaleCourting, 0, 'only males court');
    assert.ok(dancing > 60 && close / dancing > .8, `a male dances close in front of a female (${close} of ${dancing})`);
    assert.ok(swings > 6, `shimmying from side to side (${swings})`);
    assert.ok(still.longest < .3, `never still for long (${still.longest.toFixed(2)} s)`);
  }
});

test('a corydoras carries a spine at the front of its adipose fin', async () => {
  const [THREE, { fishSpecimen }, { aquariumResources }] = await Promise.all([import('three'),
    import('../src/renderer/aquarium-fish.mjs'), import('../src/renderer/aquarium-materials.mjs')]);
  const resources = aquariumResources();
  try {
    const cory = fishSpecimen(resources, { tankTime: { value: 0 } }, 'cory');
    const position = cory.geometry.attributes.position, point = new THREE.Vector3();
    // The spine's tip stands above the rounded adipose fin, raked back.
    let tip = -Infinity;
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i);
      if (point.x < -.35 && point.x > -.5 && Math.abs(point.z) < .02) tip = Math.max(tip, point.y);
    }
    assert.ok(tip > .3 * .66 + .06, `the spine rises above the adipose fin (${tip.toFixed(3)})`);
  } finally {
    resources.dispose();
  }
});
