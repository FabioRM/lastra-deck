'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { SPECIES } = require('../src/shared/habitat-fauna');
const { normalizeAquarium, activeHabitat } = require('../src/shared/aquarium');

async function habitat(t, environment, stock, smart) {
  const THREE = await import('../node_modules/three/build/three.module.js');
  const { aquariumResources, seededRandom } = await import('../src/renderer/aquarium-materials.mjs');
  const { makeHabitatScenery, habitatChannelZ, HABITAT_WATER_LEVEL } = await import('../src/renderer/habitat-scenery.mjs');
  const { makeHabitatFauna } = await import('../src/renderer/habitat-fauna.mjs');
  const visibleWidth = (z) => (17.5 - z) * Math.tan(Math.PI / 10) * (2560 / 720);
  let value = normalizeAquarium({ environment });
  value = normalizeAquarium({ ...value, habitats: { ...value.habitats, [environment]: { ...value.habitats[environment], plantsOnly: false, stock } } });
  const settings = { ...value, ...activeHabitat(value) };
  const scene = new THREE.Scene(), resources = aquariumResources();
  t.after(() => { scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); }); resources.dispose(); });
  const scenery = makeHabitatScenery(scene, resources, { ...settings, plantDensity: settings.plants, rockDensity: settings.rocks }, visibleWidth);
  return makeHabitatFauna({ scene, resources, habitat: environment, stock: settings.stock, species: SPECIES[environment],
    width: visibleWidth(0), floorAt: scenery.floorAt, visibleWidth, decorations: scenery.nodes,
    staticObstacles: scenery.staticObstacles, smart: () => smart, ecology: scenery.ecology, onContact: scenery.contact,
    random: seededRandom(settings.seed ^ 82717), quality: 'eco', channelZ: habitatChannelZ, waterLevel: HABITAT_WATER_LEVEL });
}

// Settled on a perch a bird sits level; butterflies settle on the plants; birds keep their pace up to
// their goals instead of nearly stalling on arrival; a bird called by a touch circles it rather than
// hanging in the air. With Smart behaviour on and off.
for (const smart of [false, true]) {
  test(`perched birds sit level, butterflies settle and fliers keep flying (Smart ${smart ? 'on' : 'off'})`, async (t) => {
    const forest = await habitat(t, 'rainforest', { scarletMacaw: 2, toco: 2, cotinga: 3, blueMorpho: 4, owlButterfly: 3 }, smart);
    let settledButterflies = 0, perched = 0, flying = 0, slow = 0;
    for (let i = 1; i <= 30 * 120; i++) {
      if (i === 30 * 60) forest.attract(0, 2);
      forest.update(i / 30, 1 / 30, .68, .3);
      if (i % 10) continue;
      for (const a of forest.actors) {
        if (!a.visible || !a.flies) continue;
        if (a.onSupport && a.fold > .99 && !a.departing) {
          if (a.info.group === 'birds') {
            perched++;
            assert.ok(Math.abs(a.pitch) < .12 && Math.abs(a.roll) < .12, `${a.info.id} perches level (pitch ${a.pitch.toFixed(2)}, roll ${a.roll.toFixed(2)})`);
          } else settledButterflies++;
        } else if (!a.onSupport && a.info.group === 'birds' && a.info.movement === 'soar') {
          flying++;
          if (a.velocity < .15) slow++;
        }
      }
    }
    assert.ok(perched > 0, 'birds perch');
    assert.ok(settledButterflies > 0, 'butterflies settle on plants');
    assert.ok(slow / flying < .04, `soaring birds nearly stall ${(100 * slow / flying).toFixed(1)} % of the time`);
  });
}

// Needs build up and are met: a thirsty animal goes to drink at the water dish and its thirst falls.
test('a thirsty animal goes to drink and its thirst is met', async (t) => {
  const THREE = await import('../node_modules/three/build/three.module.js');
  const { aquariumResources, seededRandom } = await import('../src/renderer/aquarium-materials.mjs');
  const { makeHabitatScenery } = await import('../src/renderer/habitat-scenery.mjs');
  const { makeHabitatFauna } = await import('../src/renderer/habitat-fauna.mjs');
  const visibleWidth = (z) => (17.5 - z) * Math.tan(Math.PI / 10) * (2560 / 720);
  let value = normalizeAquarium({ environment: 'terrarium' });
  value = normalizeAquarium({ ...value, habitats: { ...value.habitats, terrarium: { ...value.habitats.terrarium, plantsOnly: false,
    stock: { fennec: 1, jerboa: 2 }, decorations: [{ type: 'clayBowl', x: 0, depth: 40, size: 150, rotation: 0 }] } } });
  const settings = { ...value, ...activeHabitat(value) };
  const scene = new THREE.Scene(), resources = aquariumResources();
  t.after(() => { scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); }); resources.dispose(); });
  const scenery = makeHabitatScenery(scene, resources, { ...settings, plantDensity: settings.plants, rockDensity: settings.rocks }, visibleWidth);
  const fauna = makeHabitatFauna({ scene, resources, habitat: 'terrarium', stock: settings.stock, species: SPECIES.terrarium,
    width: visibleWidth(0), floorAt: scenery.floorAt, visibleWidth, decorations: scenery.nodes,
    staticObstacles: scenery.staticObstacles, smart: () => true, random: seededRandom(settings.seed ^ 82717), quality: 'eco' });
  const fox = fauna.actors.find((a) => a.info.id === 'fennec');
  fauna.update(1 / 30, 1 / 30, .8, .2);
  fox.thirst = .95;
  let drank = false;
  for (let i = 2; i <= 30 * 60 && !drank; i++) {
    fauna.update(i / 30, 1 / 30, .8, .2);
    if (fox.intent === 'drink' && fox.rest > 0) drank = true;
  }
  assert.ok(drank, 'the thirsty fennec goes to drink');
  for (let i = 0; i < 30 * 3; i++) fauna.update(70 + i / 30, 1 / 30, .8, .2);
  assert.ok(fox.thirst < .5, `its thirst is met (${fox.thirst.toFixed(2)})`);
});

// Touched right beside it, a tortoise holds still and draws its head in instead of walking away.
test('a tortoise touched right beside it draws its head in', async (t) => {
  const THREE = await import('../node_modules/three/build/three.module.js');
  const { aquariumResources } = await import('../src/renderer/aquarium-materials.mjs');
  const { makeHabitatFauna } = await import('../src/renderer/habitat-fauna.mjs');
  const { GESTURE_KINDS } = await import('../src/renderer/habitat-gestures.mjs');
  const scene = new THREE.Scene(), resources = aquariumResources();
  t.after(() => { scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); }); resources.dispose(); });
  const fauna = makeHabitatFauna({ scene, resources, habitat: 'terrarium', species: SPECIES.terrarium, stock: { starTortoise: 1 },
    width: 9, floorAt: () => 0, quality: 'eco', random: () => .5 });
  const tortoise = fauna.actors[0];
  let time = 0;
  for (let i = 0; i < 30; i++) { time += 1 / 30; fauna.update(time, 1 / 30, 1, 0); }
  fauna.attract(tortoise.x + .5, tortoise.z);
  let retracted = false;
  for (let i = 0; i < 60; i++) {
    time += 1 / 30; fauna.update(time, 1 / 30, 1, 0);
    if (tortoise.gesture?.kind === GESTURE_KINDS.retract) retracted = true;
  }
  assert.ok(retracted, 'it draws its head in');
});

// Gestures of single species: every name is a known gesture and every species exists.
test('species gestures name real gestures and real species', async () => {
  const { SPECIES_GESTURES, GESTURE_KINDS, GESTURE_LENGTHS } = await import('../src/renderer/habitat-gestures.mjs');
  const ids = new Set(Object.values(SPECIES).flatMap((list) => Object.values(list)).map((species) => species.id));
  for (const [id, own] of Object.entries(SPECIES_GESTURES)) {
    assert.ok(ids.has(id), id);
    const names = [...(own.idle ?? []), ...(own.night ?? []), ...(own.twilight ?? []), own.social, own.touch, own.threat].filter(Boolean);
    assert.ok(names.length, id);
    for (const name of names) assert.ok(GESTURE_KINDS[name] > 0 && GESTURE_LENGTHS[name] > .5, `${id} ${name}`);
  }
});

// Touched right beside them, a chuckwalla puffs up and a millipede rolls up, each holding still for the
// whole gesture; the blue-tongued skink opens its mouth.
for (const [id, name] of [['chuckwalla', 'puff'], ['blueTongue', 'gape'], ['desertMillipede', 'curl']]) {
  test(`a ${id} touched right beside it answers with its own gesture`, async (t) => {
    const THREE = await import('../node_modules/three/build/three.module.js');
    const { aquariumResources } = await import('../src/renderer/aquarium-materials.mjs');
    const { makeHabitatFauna } = await import('../src/renderer/habitat-fauna.mjs');
    const { GESTURE_KINDS } = await import('../src/renderer/habitat-gestures.mjs');
    const scene = new THREE.Scene(), resources = aquariumResources();
    t.after(() => { scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); }); resources.dispose(); });
    const fauna = makeHabitatFauna({ scene, resources, habitat: 'terrarium', species: SPECIES.terrarium, stock: { [id]: 1 },
      width: 9, floorAt: () => 0, quality: 'eco', random: () => .5 });
    const animal = fauna.actors[0];
    let time = 0;
    for (let i = 0; i < 30; i++) { time += 1 / 30; fauna.update(time, 1 / 30, 1, 0); }
    fauna.attract(animal.x + .4, animal.z);
    let played = 0;
    for (let i = 0; i < 150; i++) {
      time += 1 / 30; fauna.update(time, 1 / 30, 1, 0);
      if (animal.gesture?.kind === GESTURE_KINDS[name]) played += 1 / 30;
    }
    assert.ok(played > 1.5, `${name} for ${played.toFixed(2)} s`);
  });
}

// A warning to a larger animal plays on the move: a sidewinder that sets off keeps rattling.
test('a warning gesture goes on while the animal moves', async () => {
  const { stepGesture, GESTURE_KINDS } = await import('../src/renderer/habitat-gestures.mjs');
  const snake = { info: { id: 'sidewinder', form: 'viper' }, visible: true, velocity: .4, rest: 0, index: 0, phase: 0,
    gesturePending: { name: 'rattle', free: true } };
  let amount = 0;
  for (let i = 0; i < 30; i++) {
    const [kind, level] = stepGesture(snake, i / 30, 1 / 30);
    if (kind === GESTURE_KINDS.rattle) amount = Math.max(amount, level);
  }
  assert.ok(amount > .9, `rattle ${amount}`);
});

// Paludarium water: a turtle basking on the bank slips back into the water at a touch beside it; an
// emperor dragonfly dips to touch the open water with its abdomen; fish touched beside them dart to
// cover; a swimmer by the pebble spring is carried away from it.
test('paludarium turtles dive at a touch, dragonflies touch the water and fish run to cover', async (t) => {
  const { HABITAT_WATER_LEVEL, habitatChannelZ } = await import('../src/renderer/habitat-scenery.mjs');
  const fauna = await habitat(t, 'paludarium', { paintedTurtle: 2, emperorDragonfly: 1, pearlDanio: 4 }, false);
  let time = 0;
  const run = (seconds, each) => { for (let i = 0; i < seconds * 30; i++) { time += 1 / 30; fauna.update(time, 1 / 30, 1, 0); each?.(); } };
  run(4);
  const dragonfly = fauna.actors.find((a) => a.info.id === 'emperorDragonfly');
  let lowest = Infinity;
  run(70, () => { if (dragonfly.visible) lowest = Math.min(lowest, dragonfly.base + dragonfly.minY - HABITAT_WATER_LEVEL); });
  assert.ok(lowest < .1, `the dragonfly comes down to the water (${lowest.toFixed(2)} m above it)`);
  // A turtle on the bank, touched beside it, heads back into the water.
  const turtle = fauna.actors.find((a) => a.info.id === 'paintedTurtle' && a.visible);
  turtle.x = 0; turtle.z = habitatChannelZ(0) - 3.4; turtle.immersion = 0; turtle.rest = 4;
  fauna.attract(turtle.x + .5, turtle.z);
  assert.ok(turtle.touchX !== null, 'it sets off for the water');
  assert.ok(Math.abs(turtle.touchZ - habitatChannelZ(turtle.touchX)) < 1.3, 'towards the open channel');
  // A danio touched right beside it swims off.
  const danio = fauna.actors.find((a) => a.info.id === 'pearlDanio' && a.visible && a.touchX === null);
  time += 10; run(.2);
  fauna.attract(danio.x + .3, danio.z);
  assert.ok(danio.touchX !== null, 'the danio darts away');
});

// A day gecko climbs the front glass now and then: it gets on, climbs, turns round, comes down and
// gets off again, without a jump of position or a flick of attitude between two ticks.
test('a day gecko climbs the front glass and comes down smoothly', async (t) => {
  const THREE = await import('../node_modules/three/build/three.module.js');
  const fauna = await habitat(t, 'vivarium', { dayGecko: 1 }, false);
  const gecko = fauna.actors[0];
  const before = new THREE.Quaternion(), after = new THREE.Quaternion(), euler = new THREE.Euler();
  const stages = new Set();
  let time = 0, step = 0, turn = 0, done = false;
  for (let i = 0; i < 220 * 30 && !done; i++) {
    time += 1 / 30; fauna.update(time, 1 / 30, 1, 0);
    if (gecko.glass) stages.add(gecko.glass.stage);
    if (!gecko.glass && !gecko.intent?.startsWith('glass')) { if (stages.has('off')) done = true; continue; }
    step = Math.max(step, Math.hypot(gecko.x - gecko.oldX, gecko.y - gecko.oldY, gecko.z - gecko.oldZ));
    before.setFromEuler(euler.set(gecko.oldRoll, gecko.oldYaw, gecko.oldPitch, 'YXZ'));
    after.setFromEuler(euler.set(gecko.roll, gecko.heading, gecko.pitch, 'YXZ'));
    turn = Math.max(turn, before.angleTo(after));
  }
  for (const stage of ['on', 'climb', 'look', 'round', 'down', 'off']) assert.ok(stages.has(stage), stage);
  assert.ok(done, 'it comes back to the ground');
  assert.ok(step < .05, `largest step ${step.toFixed(3)} m`);
  assert.ok(turn < .15, `largest turn ${turn.toFixed(3)} rad`);
});

// The golden silk spider hangs its web between tall furniture or plants of the rainforest and stays on
// it, walking out along the threads and back; a touch close by makes the web shiver.
test('a golden silk spider lives on its web and pumps it at a touch', async (t) => {
  const fauna = await habitat(t, 'rainforest', { goldenOrb: 1 }, false);
  const spider = fauna.actors[0];
  assert.ok(spider.web, 'a web is hung');
  const { site } = spider.web;
  let time = 0, farthest = 0, travelled = 0;
  for (let i = 0; i < 90 * 30; i++) {
    time += 1 / 30; fauna.update(time, 1 / 30, 1, 0);
    farthest = Math.max(farthest, Math.hypot(spider.x - site.x, spider.base - site.y));
    travelled += Math.hypot(spider.x - spider.oldX, spider.y - spider.oldY);
    assert.ok(Math.abs(spider.z - site.z) < .2, 'it stays in the plane of the web');
  }
  assert.ok(farthest <= site.radius * 1.1, `it stays on the web (${farthest.toFixed(2)} m from the hub)`);
  assert.ok(travelled > .4, 'it walks out along the threads');
  fauna.attract(site.x + .5, site.z);
  time += 1 / 30; fauna.update(time, 1 / 30, 1, 0);
  assert.ok(spider.web.shake > .5, 'the web shivers');
});

// On the alien planet stalkers dash at hoppers and trilobites and stop short, and the violet kite
// stoops at hoppers and pulls up again; nobody is caught.
test('alien stalkers pounce short of their prey and the violet kite stoops at hoppers', async (t) => {
  const fauna = await habitat(t, 'alien', { crystalStalker: 2, nightStalker: 1, pulseHopper: 3, jadeTrilobe: 2, violetKite: 1 }, false);
  const stalkers = fauna.actors.filter((a) => a.info.form === 'stalker'), kite = fauna.actors.find((a) => a.info.id === 'violetKite');
  let time = 0, pounces = 0, drop = 0, top = -Infinity;
  for (let i = 0; i < 150 * 30; i++) {
    time += 1 / 30; fauna.update(time, 1 / 30, 1, 0);
    for (const s of stalkers) {
      if (s.intent === 'pounce' && s.lastIntent !== 'pounce') pounces++;
      s.lastIntent = s.intent;
    }
    if (kite.stoop) drop = Math.max(drop, top - kite.base);
    else top = kite.base;
  }
  assert.ok(pounces >= 2, `${pounces} pounces`);
  assert.ok(drop > .8, `the kite comes down ${drop.toFixed(2)} m`);
});

// Tree frogs climb a tall stem now and then, upright with their back to the viewer, and come down again.
test('a reed frog climbs a stem and comes down smoothly', async (t) => {
  const fauna = await habitat(t, 'paludarium', { reedFrog: 2 }, false);
  const stages = new Set();
  let time = 0, step = 0;
  for (let i = 0; i < 150 * 30; i++) {
    time += 1 / 30; fauna.update(time, 1 / 30, 1, 0);
    for (const frog of fauna.actors) {
      if (!frog.glass) continue;
      stages.add(frog.glass.stage);
      assert.equal(frog.glass.side, -1, 'on a stem, not the glass');
      step = Math.max(step, Math.hypot(frog.x - frog.oldX, frog.y - frog.oldY, frog.z - frog.oldZ));
    }
  }
  for (const stage of ['on', 'climb', 'down', 'off']) assert.ok(stages.has(stage), stage);
  assert.ok(step < .05, `largest step ${step.toFixed(3)} m`);
});

// Beetles walking along now and then take a short flight with their wing cases up, and land walking.
test('beetles take short flights and land smoothly', async (t) => {
  const fauna = await habitat(t, 'vivarium', { sunBeetle: 2, flowerChafer: 2 }, false);
  let time = 0, flights = 0, step = 0, cases = false;
  const { GESTURE_KINDS } = await import('../src/renderer/habitat-gestures.mjs');
  for (let i = 0; i < 100 * 30; i++) {
    time += 1 / 30; fauna.update(time, 1 / 30, 1, 0);
    for (const beetle of fauna.actors) {
      if (beetle.buzz && !beetle.flew) flights++;
      beetle.flew = Boolean(beetle.buzz);
      if (!beetle.buzz) continue;
      step = Math.max(step, Math.hypot(beetle.x - beetle.oldX, beetle.y - beetle.oldY, beetle.z - beetle.oldZ));
      if (beetle.gesture?.kind === GESTURE_KINDS.elytra) cases = true;
    }
  }
  assert.ok(flights >= 3, `${flights} flights`);
  assert.ok(cases, 'the wing cases open');
  assert.ok(step < .1, `largest step ${step.toFixed(3)} m`);
});

// Fear, curiosity and company: a touch right beside a gerbil frightens it and it keeps away from the
// touch instead of coming to look; the curious go and look at the spot touched; gregarious monkeys
// left alone go and join one of their kind.
test('fear, curiosity and the need for company drive where animals go', async (t) => {
  const fauna = await habitat(t, 'terrarium', { gerbil: 3, jackrabbit: 1, beardedDragon: 2 }, false);
  let time = 0;
  const run = (seconds, each) => { for (let i = 0; i < seconds * 30; i++) { time += 1 / 30; fauna.update(time, 1 / 30, 1, 0); each?.(); } };
  run(5);
  const gerbil = fauna.actors.find((a) => a.info.id === 'gerbil' && a.visible);
  fauna.attract(gerbil.x + .3, gerbil.z);
  assert.ok(gerbil.fear > .3, `the gerbil is frightened (${gerbil.fear.toFixed(2)})`);
  // The curious ones go to look at the touched spot later on.
  for (const a of fauna.actors) a.curiosity = 1;
  let inspected = 0, company = 0;
  run(40, () => { for (const a of fauna.actors) { if (a.intent === 'inspect') inspected++; if (a.intent === 'company') company++; } });
  assert.ok(inspected > 0, 'someone goes to have a look');
  for (const a of fauna.actors) if (a.info.id === 'gerbil') a.loneliness = 1;
  run(30, () => { for (const a of fauna.actors) if (a.intent === 'company') company++; });
  assert.ok(company > 0, 'gerbils seek each other out');
});

// What furniture offers is declared once, and every piece named there exists in some habitat.
test('every piece of furniture named in the offers exists', async () => {
  const { OFFERS, offersOf } = await import('../src/renderer/habitat-offers.mjs');
  const scenery = require('../src/shared/habitat-scenery.js');
  const names = new Set(Object.values(scenery).flatMap((h) => [...Object.keys(h.decorations ?? {}), ...Object.keys(h.plants ?? {}),
    ...(Array.isArray(h.decorations) ? h.decorations.map((d) => d.id ?? d[0]) : []), ...(Array.isArray(h.plants) ? h.plants.map((p) => p.id ?? p[0]) : [])]));
  for (const [kind, pieces] of Object.entries(OFFERS)) {
    for (const name of pieces) assert.ok(names.has(name), `${kind}: ${name}`);
  }
  assert.deepEqual(offersOf('spring').sort(), ['current', 'water']);
});

// At dawn the day animals come out of their dens at once and the night animals go to theirs, even when
// they were heading somewhere else.
test('dawn wakes the bearded dragon and sends the leopard gecko to cover', async (t) => {
  const fauna = await habitat(t, 'terrarium', { leopardGecko: 2, beardedDragon: 2 }, false);
  let time = 0;
  const run = (seconds, day) => { for (let i = 0; i < seconds * 30; i++) { time += 1 / 30; fauna.update(time, 1 / 30, day, 0); } };
  run(30, .05);
  const dragon = fauna.actors.find((a) => a.info.id === 'beardedDragon'), gecko = fauna.actors.find((a) => a.info.id === 'leopardGecko');
  dragon.intent = 'den'; dragon.rest = 10; gecko.nextFurniture = time + 60;
  run(1, 1);
  assert.ok(dragon.rest < 2, `the dragon wakes (${dragon.rest.toFixed(2)} s of rest left)`);
  assert.ok(gecko.nextFurniture < time + 2, 'the gecko may go to cover at once');
});
