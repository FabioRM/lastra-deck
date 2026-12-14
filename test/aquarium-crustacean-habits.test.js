'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

// A small tank with what the crustaceans use: a kelp stem and a low plant, an anemone, a clam, driftwood
// and a wreck, a rock, and one fish that comes to the cleaner's station.
async function tank(ids, { day = 1, seed = 11, burrows } = {}) {
  const [THREE, { aquariumInvertebrateMotion }, { crustaceanHabits, plantStems }, { crustaceanSpecimen },
    { aquariumResources, seededRandom, waterLit }, { createFoodSimulation }, { floorAt, makeAnemone }, { HABITAT_LIGHT }] = await Promise.all([
    import('three'), import('../src/renderer/aquarium-invertebrate-motion.mjs'), import('../src/renderer/aquarium-crustacean-habits.mjs'),
    import('../src/renderer/aquarium-crustaceans.mjs'), import('../src/renderer/aquarium-materials.mjs'),
    import('../src/renderer/aquarium-feeding.mjs'), import('../src/renderer/aquarium-habitat.mjs'), import('../src/renderer/aquarium-habitat-light.mjs')]);
  const scene = new THREE.Scene(), resources = aquariumResources();
  const uniforms = { tankTime: { value: 0 }, tankFlow: { value: .5 }, tankNight: { value: 0 } };
  const leaf = waterLit(resources, uniforms, { color: '#fff' }, { grain: 'organic', sway: .127, nightPattern: HABITAT_LIGHT.leaf });
  const plant = (x, z, height) => {
    const mesh = new THREE.Mesh(resources.keep(new THREE.BoxGeometry(.3, height, .3).translate(0, height / 2, 0)), leaf);
    mesh.position.set(x, floorAt(x, z), z);
    scene.add(mesh);
  };
  plant(-3, 1, 4);
  plant(2, 2, 1);
  const anemone = new THREE.Group();
  anemone.position.set(4, floorAt(4, -1), -1);
  scene.add(anemone);
  makeAnemone(anemone, resources, uniforms, seededRandom(3));
  const shelter = (kind, x, z) => {
    const node = new THREE.Group();
    node.userData.decoration = kind;
    node.position.set(x, floorAt(x, z), z);
    scene.add(node);
    return node;
  };
  const shelters = [shelter('driftwood', -5, -3), shelter('wreck', 6, -6)];
  const clam = new THREE.Group();
  clam.position.set(-1, floorAt(-1, -4), -4);
  scene.add(clam);
  const fish = new THREE.Object3D();
  fish.visible = false;
  scene.add(fish);
  const actor = { mesh: fish, heading: new THREE.Vector3(1, 0, 0), nose: .4, contact: { half: [.4, .2, .12] }, activity: null };
  const swimmingContacts = new Map([[fish, actor]]);
  const snaps = [], puffs = [];
  const rocks = [{ x: 1, z: -2, size: 1 }];
  const food = createFoodSimulation({ random: seededRandom(5), floor: floorAt });
  const parts = { random: seededRandom(4), hull: resources.keep(new THREE.SphereGeometry(1, 8, 6)),
    limb: resources.keep(new THREE.CylinderGeometry(.77, 1, 1, 6)), tip: resources.keep(new THREE.ConeGeometry(1, 1, 5)),
    eyes: resources.keep(new THREE.MeshBasicMaterial()), strand: () => resources.keep(new THREE.LineBasicMaterial()) };
  const habits = crustaceanHabits({ scene, resources, uniforms, parts, random: seededRandom(seed), plants: plantStems(scene, uniforms),
    anemones: [anemone], clams: [clam], shelters, landmarks: rocks, swimmingContacts, burrows,
    puff: (...args) => puffs.push(args), snap: (...args) => snaps.push(args) });
  const motion = aquariumInvertebrateMotion(seededRandom(seed), 9, rocks, food,
    { swimmers: [fish], swimmingContacts, shelters, habits, puff: (...args) => puffs.push(args) });
  const animals = ids.map((id, i) => {
    const { node, pose } = crustaceanSpecimen(resources, uniforms, id, seededRandom(i + 1));
    node.scale.setScalar(.9);
    scene.add(node);
    const modes = new Set(), frames = new Map();
    let gesture = null;
    motion.add(id, node, (...args) => {
      modes.add(args[3]);
      frames.set(args[3], (frames.get(args[3]) ?? 0) + 1);
      if (args[6]) gesture = args[6];
      pose(...args);
    }, null, -6 + i * 1.3, (i % 3) - 1);
    return { id, node, modes, frames, gestures: () => gesture, last: node.position.clone(), fastest: 0, highest: 0 };
  });
  let time = 0;
  function run(seconds, each) {
    for (const end = time + seconds; time < end; time += 1 / 40) {
      uniforms.tankTime.value = time;
      each?.(time);
      motion.animate(1 / 40, day, []);
      for (const animal of animals) {
        const step = animal.node.position.distanceTo(animal.last);
        assert.ok(Number.isFinite(step), `${animal.id} has a position`);
        animal.fastest = Math.max(animal.fastest, step * 40);
        animal.highest = Math.max(animal.highest, animal.node.position.y - floorAt(animal.node.position.x, animal.node.position.z));
        animal.last.copy(animal.node.position);
      }
    }
  }
  return { THREE, scene, animals, run, fish, actor, snaps, puffs, motion, dispose: () => resources.dispose() };
}

test('shrimps graze, the kelp crab climbs and tears, the porcelain crab sits filtering, the lobster keeps its den by day', async () => {
  const world = await tank(['cherry', 'blueShrimp', 'kelpCrab', 'porcelain', 'lobster', 'crayfish']);
  try {
    world.run(240);
    const by = Object.fromEntries(world.animals.map((animal) => [animal.id, animal]));
    assert.ok(by.cherry.modes.has('graze') && by.blueShrimp.modes.has('graze'), 'the shrimps graze');
    assert.ok(by.kelpCrab.modes.has('climb') && by.kelpCrab.modes.has('tear'), 'the kelp crab climbs and tears at the kelp');
    assert.ok(by.kelpCrab.highest > .6, `the kelp crab gets up the stem (${by.kelpCrab.highest.toFixed(2)})`);
    assert.ok(by.porcelain.modes.has('filter'), 'the porcelain crab filters');
    assert.ok(by.porcelain.modes.has('perch') && by.porcelain.highest > .3, 'up in the crown of the anemone');
    assert.ok(by.lobster.modes.has('den'), 'the lobster goes to its den by day');
    assert.ok(by.crayfish.modes.has('dig'), 'the crayfish digs under the roots');
    assert.ok(world.puffs.length > 5, 'digging and tearing stir the water');
    // Nothing jumps: every habit moves an animal at a walking or swimming pace.
    for (const animal of world.animals) assert.ok(animal.fastest < 2.4, `${animal.id} jumped (${animal.fastest.toFixed(2)} a second)`);
  } finally {
    world.dispose();
  }
});

test('the lobster spends the day in its den and forages by night', async () => {
  const day = await tank(['lobster'], { day: 1 }), night = await tank(['lobster'], { day: .1 });
  try {
    day.run(180);
    night.run(180);
    const share = (world) => (world.animals[0].frames.get('den') ?? 0) / (180 * 40);
    assert.ok(share(day) > .4, `by day the lobster keeps to its den (${share(day).toFixed(2)})`);
    assert.ok(share(night) < .05, `by night it is out (${share(night).toFixed(2)})`);
  } finally {
    day.dispose();
    night.dispose();
  }
});

test('the pistol shrimp keeps a burrow, goes in and out of it, and snaps its claw with a bubble and a flash', async () => {
  const world = await tank(['pistol']);
  try {
    world.run(200);
    const [pistol] = world.animals;
    assert.ok(pistol.modes.has('burrow') && pistol.modes.has('dig'), 'it uses and clears its burrow');
    assert.equal(world.scene.children.filter((node) => node.userData.burrow).length, 1, 'one burrow on the sand');
    assert.ok(world.snaps.length >= 4, `it snaps now and then (${world.snaps.length})`);
    assert.ok(pistol.gestures()?.kind === 'snap' || world.snaps.length > 0);
    assert.ok(pistol.fastest < 2, `the shrimp never jumps (${pistol.fastest.toFixed(2)} a second)`);
  } finally {
    world.dispose();
  }
});

// The burrow is shared with a shrimp goby (aquarium-fish-motion.mjs): the shrimp lists it for the fish,
// and when the goby darts in, raising the burrow's alarm, the shrimp nearby backs in after it.
test('the pistol shrimp shares its burrow with a goby and backs into it at the goby\'s alarm', async () => {
  const { floorAt } = await import('../src/renderer/aquarium-habitat.mjs');
  const burrows = [];
  const world = await tank(['pistol'], { burrows });
  try {
    world.run(1);
    assert.equal(burrows.length, 1, 'the burrow is listed for the goby');
    const [pistol] = world.animals, [burrow] = burrows;
    let alarms = 0, answered = 0, raised = -1, lastAlarm = -10;
    world.run(180, (time) => {
      const { x, y, z } = pistol.node.position;
      const inside = y < floorAt(x, z) - .1;
      if (raised >= 0 && inside) { answered++; raised = -1; }
      if (raised >= 0 && time - raised > 3) raised = -1;
      // Now and then, with the shrimp out on the sand close by its burrow, the goby darts in.
      if (raised < 0 && !inside && time - lastAlarm > 8 && Math.hypot(x - burrow.x, z - burrow.z) < 1.2) {
        burrow.alarm = (burrow.alarm ?? 0) + 1;
        alarms++;
        raised = lastAlarm = time;
      }
    });
    assert.ok(alarms >= 3 && answered >= alarms * .6, `it backs in at the goby's alarm (${answered} of ${alarms})`);
    assert.ok(pistol.fastest < 2, `never shooting across to the mouth (${pistol.fastest.toFixed(2)} a second)`);
  } finally {
    world.dispose();
  }
});

test('a hermit crab moves into a larger empty shell, and both shells change hands without a jump', async () => {
  const world = await tank(['hermit'], { seed: 7 });
  try {
    const [hermit] = world.animals;
    const first = hermit.node.userData.shell;
    const loose = world.scene.children.find((node) => node.userData.form && !node.userData.torso);
    assert.ok(loose, 'an empty shell lies on the sand');
    assert.ok(loose.userData.size > first.userData.size, 'and it is the larger');
    const { THREE } = world;
    const where = (group) => group.getWorldPosition(new THREE.Vector3());
    let previous = [where(first), where(loose)], fastest = 0;
    let transferStart, transferDistance = 0, transferTicks = 0;
    world.run(240, () => {
      const now = [where(first), where(loose)];
      if ((hermit.frames.get('shell-change') ?? 0) > transferTicks) {
        transferStart ??= hermit.node.position.clone();
        transferDistance = Math.max(transferDistance, transferStart.distanceTo(hermit.node.position));
        transferTicks++;
      }
      fastest = Math.max(fastest, ...now.map((point, i) => point.distanceTo(previous[i]) * 40));
      previous = now;
    });
    assert.equal(hermit.node.userData.shell, loose, 'the crab carries the larger shell');
    assert.equal(first.parent, world.scene, 'and its old shell lies on the sand');
    assert.ok(hermit.modes.has('inspect'), 'it looks the shell over first');
    assert.ok(transferTicks >= 54 && transferTicks <= 57, 'the transfer is a distinct 1.4 second gesture');
    assert.ok(transferDistance > .03 && transferDistance < .4, 'the crab steps toward the new shell');
    assert.ok(fastest < 2.5, `the shells moved smoothly (${fastest.toFixed(2)} a second)`);
  } finally {
    world.dispose();
  }
});

test('the cleaner shrimp climbs onto a fish at its station, which holds still while it is cleaned', async () => {
  const world = await tank(['cleaner']);
  try {
    const [cleaner] = world.animals;
    const { THREE, fish, actor } = world;
    let held = 0, cleaned = 0, rode = 0;
    world.run(120, (time) => {
      // A fish comes to the station every half minute for a short declared stay.
      if (!actor.activity && Math.floor(time) % 30 === 5) {
        fish.visible = true;
        fish.position.copy(cleaner.node.position).add(new THREE.Vector3(.1, .9, .45));
        actor.activity = { kind: 'clean', until: time + 2.6, since: time };
      }
      if (actor.activity && time > actor.activity.until) {
        actor.activity = null;
        fish.visible = false;
      }
      if (actor.activity && time > actor.activity.since + 2.7) held++;
      if (fish.userData.cleaning > .9) cleaned++;
      if (cleaner.node.position.distanceTo(fish.position) < .5 && fish.visible) rode++;
    });
    assert.ok(cleaner.modes.has('ride'), 'the shrimp rides on the fish');
    assert.ok(rode > 40 && cleaned > 20, `it stays on the fish and works on it (${rode}, ${cleaned})`);
    assert.ok(held > 20, 'the fish stays longer than its own stay while it is cleaned');
    assert.equal(actor.groomer ?? null, null, 'and is let go of');
    assert.ok(cleaner.fastest < 2.4, `the shrimp never jumps (${cleaner.fastest.toFixed(2)} a second)`);
  } finally {
    world.dispose();
  }
});

test('the pom-pom crab shakes its anemones and the crayfish raises its claws at a fish that comes close', async () => {
  const world = await tank(['pomPom', 'crayfish']);
  try {
    const { fish } = world;
    fish.visible = true;
    world.run(30, () => {
      // The fish hovers close over the pom-pom crab, wherever it goes, and passes the crayfish.
      const [pompom] = world.animals;
      fish.position.copy(pompom.node.position).add({ x: .6, y: .5, z: .4 });
    });
    for (const animal of world.animals) assert.ok(animal.modes.has('display'), `${animal.id} displays at the fish`);
  } finally {
    world.dispose();
  }
});

test('the snap of a pistol shrimp swells a bubble that bursts with a brief flash', async () => {
  const [THREE, { makeSandPuffs }, { aquariumResources }] = await Promise.all([import('three'),
    import('../src/renderer/aquarium-sand-puffs.mjs'), import('../src/renderer/aquarium-materials.mjs')]);
  const scene = new THREE.Scene(), resources = aquariumResources();
  try {
    const effects = makeSandPuffs(scene, resources, () => 0);
    effects.snap(1, .5, 2, 1);
    let flashed = 0, widest = 0, risen = 0;
    for (let frame = 0; frame < 80; frame++) {
      effects.update(1 / 60);
      const sprites = scene.children.filter((node) => node.isSprite && node.visible && node.renderOrder === 13);
      for (const sprite of sprites) {
        if (sprite.material.blending === THREE.AdditiveBlending) flashed++;
        else {
          widest = Math.max(widest, sprite.scale.x);
          risen = Math.max(risen, sprite.position.y - .5);
        }
      }
    }
    assert.ok(flashed > 0 && flashed < 12, `the flash lasts a few frames (${flashed})`);
    assert.ok(widest > .2, 'the bubble swells');
    assert.ok(risen > .2, 'and what is left rises');
    assert.equal(scene.children.filter((node) => node.isSprite && node.visible && node.renderOrder === 13).length, 0, 'then it is gone');
  } finally {
    resources.dispose();
  }
});

test('a shrimp left overlapping the scenery swims out of it instead of hanging there', async () => {
  const [THREE, { aquariumInvertebrateMotion }, { createFoodSimulation }, { floorAt }, { seededRandom }, { aquariumObstacles }] = await Promise.all([
    import('three'), import('../src/renderer/aquarium-invertebrate-motion.mjs'), import('../src/renderer/aquarium-feeding.mjs'),
    import('../src/renderer/aquarium-habitat.mjs'), import('../src/renderer/aquarium-materials.mjs'), import('../src/renderer/aquarium-obstacles.mjs')]);
  const obstacles = aquariumObstacles();
  const rock = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2, 2.4));
  rock.position.set(0, floorAt(0, 0) + 1, 0);
  rock.updateMatrixWorld(true);
  obstacles.add(rock);
  const motion = aquariumInvertebrateMotion(seededRandom(3), 9, [], createFoodSimulation({ random: seededRandom(1), floor: floorAt }), { obstacles });
  const node = new THREE.Group();
  const modes = new Set();
  assert.ok(motion.add('cherry', node, (...args) => modes.add(args[3]), null, 4, 3));
  // A retreat that ended inside the rock: the shrimp now overlaps it, resting.
  node.position.set(.3, floorAt(.3, .2) + .6, .2);
  const inside = () => !obstacles.clear(node.position, node.position, .1, .1);
  assert.ok(inside());
  let still = 0, longest = 0, out = -1;
  const last = node.position.clone();
  for (let tick = 0; tick < 40 * 20; tick++) {
    motion.animate(1 / 40, 1, []);
    const moved = node.position.distanceTo(last);
    last.copy(node.position);
    still = moved < .03 / 40 ? still + 1 / 40 : 0;
    longest = Math.max(longest, still);
    if (out < 0 && !inside()) out = tick / 40;
  }
  assert.ok(out >= 0 && out < 8, `it gets out of the rock (${out.toFixed(2)} s)`);
  assert.ok(longest < 1, `and never hangs still (${longest.toFixed(2)} s)`);
  rock.geometry.dispose();
});
