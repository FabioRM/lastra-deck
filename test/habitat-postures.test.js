'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { SPECIES } = require('../src/shared/habitat-fauna');
const { normalizeAquarium, activeHabitat } = require('../src/shared/aquarium');

async function habitat(t, environment, stock, smart, layout = {}, quality, inspect) {
  const THREE = await import('../node_modules/three/build/three.module.js');
  const { aquariumResources, seededRandom } = await import('../src/renderer/aquarium-materials.mjs');
  const { makeHabitatScenery, habitatChannelZ, HABITAT_WATER_LEVEL } = await import('../src/renderer/habitat-scenery.mjs');
  const { makeHabitatFauna } = await import('../src/renderer/habitat-fauna.mjs');
  const visibleWidth = (z) => (17.5 - z) * Math.tan(Math.PI / 10) * (2560 / 720);
  let value = normalizeAquarium({ environment, quality });
  value = normalizeAquarium({ ...value, habitats: { ...value.habitats, [environment]: { ...value.habitats[environment], plantsOnly: false, stock, ...layout } } });
  const settings = { ...value, ...activeHabitat(value) };
  const scene = new THREE.Scene(), resources = aquariumResources();
  t.after(() => { scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); }); resources.dispose(); });
  const scenery = makeHabitatScenery(scene, resources, { ...settings, plantDensity: settings.plants, rockDensity: settings.rocks }, visibleWidth);
  inspect?.(scenery.nodes);
  return makeHabitatFauna({ scene, resources, habitat: environment, stock: settings.stock, species: SPECIES[environment],
    width: visibleWidth(0), floorAt: scenery.floorAt, visibleWidth, decorations: scenery.nodes,
    staticObstacles: scenery.staticObstacles, smart: () => smart, ecology: scenery.ecology, onContact: scenery.contact,
    foodRandom: environment === 'paludarium' ? seededRandom(settings.seed ^ 19187) : null,
    random: seededRandom(settings.seed ^ 82717), quality: 'eco', channelZ: habitatChannelZ, waterLevel: HABITAT_WATER_LEVEL });
}

test('alien residents use actual landing sites, heat, plants and both crystal orbits', async t => {
  for (const [id, plant, type, event] of [
    ['nebulaSail', 'mixed', 'basaltSpire', 'perch'], ['auroraPetal', 'mixed', 'relay', 'perch'],
    ['shieldGrazer', 'ribbons'], ['ribbonWorm', 'mixed', 'ventStack'],
    ['copperBloom', 'orb', 'ringWreck', 'perch'], ['copperBloom', 'orb', 'signalRelic', 'perch'],
    ['pearlOrb', 'orb', 'orb', 'perch'], ['amethystOrb', 'mixed', 'ionGeode', 'orbit'],
    ['amethystOrb', 'mixed', 'crystalField', 'orbit'], ['carbonOrb', 'mixed', 'ventStack', 'heat'],
    ['glacierBloom', 'mixed', 'ventStack', 'heat'], ['roseStalker', 'starfruit'], ['pollenHopper', 'orb'],
    ['iceStilt', 'mixed', 'basaltSpire'], ['amberStilt', 'mixed', 'lichenShelf'], ['mossHopper', 'mixed', 'lichenShelf', 'leap'],
    ['magmaTrilobe', 'mixed', 'ventStack'], ['shieldGrazer', 'antenna'], ['crystalStalker', 'mixed', 'crystalField'],
    ['shaleRibbon', 'mixed', 'fault', 'cross'], ['shaleRibbon', 'mixed', 'ringWreck', 'cross'],
  ]) {
    const decorations = type && type !== 'orb' ? [{ type, x: 0, depth: 55, size: 100 }] : [];
    const tank = await habitat(t, 'alien', { [id]: 5 }, false, { plant, plants: 65, rocks: 10, decorations }, 'eco');
    let found = false;
    for (let frame = 1; frame <= 2100 && !found; frame++) {
      const day = frame < 900 ? 1 : 0;
      tank.update(frame / 30, 1 / 30, day, 1 - day);
      found = tank.actors.some(a => a.visible && (event === 'perch' ? a.onSupport && a.support?.piece === type
        : event === 'leap' ? a.rockHop && a.rockHop.target !== a.support && a.rockHop.target.piece === type
        : event === 'heat' ? a.signal > .6 && a.base > a.floor + .8
          : event ? a.intent === event : a.restFor === 'habitat' && a.site?.name === (type || plant)));
    }
    assert.ok(found, id + ' at ' + (type || plant));
  }
});

test('alien residents react to touch and dusk and recover independently of plant contact', async t => {
  const tank = await habitat(t, 'alien', { needleWalker: 2, coralRibbon: 2, dawnSpire: 1, duskStrider: 1, crownback: 5 },
    false, { plant: 'fan', plants: 65, rocks: 10 }, 'eco');
  let frame = 0, flashed = false;
  function tick(n, day) {
    for (let i = 0; i < n; i++) {
      tank.update(++frame / 30, 1 / 30, day, 1 - day);
      flashed ||= tank.actors.some(a => a.info.id === 'crownback' && a.signal > .5);
    }
  }
  const actor = id => tank.actors.find(a => a.visible && a.info.id === id);
  tick(45, 1);
  assert.ok(actor('dawnSpire').signal > .95 && actor('duskStrider').signal < .05);
  for (const id of ['coralRibbon', 'needleWalker']) {
    const a = actor(id);
    tank.attract(a.x, a.z);
    tick(10, 1);
    assert.ok(a.signal > .75);
    tick(65, 1);
    assert.ok(a.signal < .05);
  }
  tick(6, 0);
  assert.ok(actor('duskStrider').signal > 0 && actor('duskStrider').signal < .5);
  tick(110, 0);
  assert.ok(actor('duskStrider').signal > .95 && actor('dawnSpire').signal < .05);
  tick(900, 1);
  assert.ok(flashed);
});

test('alien residents emit landing rings, dust and fading trails during motion', async t => {
  const tank = await habitat(t, 'alien', { pulseHopper: 3, plasmaHopper: 3, pollenHopper: 3, acidStalker: 2,
    saltSpire: 2, cinderRibbon: 2, auroraPetal: 3, sulphurGrazer: 2 }, false, { rocks: 5 }, 'eco');
  const effects = new Set();
  for (let i = 1; i <= 800; i++) {
    tank.update(i / 30, 1 / 30, 1, 0);
    for (const a of tank.actors) if (a.traceEffect) effects.add(a.traceEffect);
  }
  assert.deepEqual(effects, new Set(['ring', 'plasma', 'pollen', 'acid', 'salt', 'spark', 'aurora', 'steam']));
});

async function desertGroup(t, id, plant, type, extra = {}) {
  const decorations = type ? [{ type, x: 0, depth: 55, size: 145 }] : [];
  const scene = await habitat(t, 'terrarium', { [id]: 5, ...extra }, false, { plant, rocks: 18, plants: 65, decorations }, 'eco');
  const group = scene.actors.filter(a => a.info.id === id);
  let frame = 0;
  function tick(day) { scene.update(++frame / 30, 1 / 30, day, 1 - day); }
  return { scene, group, tick, until(predicate, seconds = 90) {
    const end = frame + seconds * 30;
    while (frame < end) {
      tick(frame < 649 ? 1 : frame < 899 ? .4 : frame < 1599 ? 0 : 1);
      const found = group.find(a => a.visible && predicate(a));
      if (found) return found;
    }
    assert.fail(id + ' did not reach ' + (type || plant));
  } };
}

test('terrarium residents visit the actual species selected in the editor', async t => {
  for (const [id, plant, action] of [
    ['jackrabbit', 'saguaro', 'shade'], ['starTortoise', 'grama', 'crop'], ['starTortoise', 'pricklyPear', 'crop'],
    ['desertLocust', 'grama', 'crop'], ['desertIguana', 'brittlebush', 'crop'],
  ]) {
    const { until } = await desertGroup(t, id, plant);
    until(a => a.lastDesert === plant && a.restFor === action);
  }
  for (const plant of ['yucca', 'aloe', 'brittlebush']) {
    const { until } = await desertGroup(t, 'sphinxMoth', plant);
    until(a => a.lastPlant?.species === plant && !a.onSupport && a.restFor === 'inspect foliage');
  }
});

test('alien hoppers land on solid elevated strips across the rotated meteor, fault and crystal field', async t => {
  for(const [id,type] of [['pulseHopper','meteor'],['pulseHopper','fault'],['plasmaHopper','crystalField']]) {
    const scene=await habitat(t,'alien',{[id]:3},false,
      {plants:0,rocks:0,decorations:[{type,x:0,depth:55,rotation:32,size:125}]},'eco');
    let landed=false;
    for(let i=1;i<=480 && !landed;i++) {
      scene.update(i/30,1/30,1,0);
      landed=scene.actors.some(a=>a.onSupport && a.support?.piece===type && a.rockHop && a.jumpPhase>0);
    }
    assert.ok(landed,type);
  }
});

test('one crownback guards a clutch at a time and releases the watch when it leaves', async t => {
  const scene=await habitat(t,'alien',{crownback:4,jadeTrilobe:4},false,
    {plant:'mixed',plants:15,rocks:0,decorations:[{type:'eggCluster',x:0,depth:55,size:110}]},'eco');
  let sentinel, flashed=false, released=false;
  for(let i=1;i<=3600 && !released;i++) {
    scene.update(i/30,1/30,1,0);
    const guards=scene.actors.filter(a=>a.site?.name==='eggCluster' && a.restFor==='habitat' && a.rest>0);
    assert.ok(guards.length<=1);
    if(guards.length) {
      sentinel ??= guards[0];
      flashed ||= sentinel.signal>.35;
    }
    if(sentinel && !guards.includes(sentinel)) released=!sentinel.guardTarget;
  }
  assert.ok(flashed && released);
});

test('daytime visitors settle by the entrance to a secondary refuge and leave it again', async t => {
  for(const [id,type] of [['sandBoa','sandArch'],['gerbil','cork'],['desertHairy','talus']]) {
    const {until}=await desertGroup(t,id,'mixed',type);
    const visitor=until(a=>a.restFor==='shelter' && a.lastDesert===type && a.rest>0);
    until(a=>a===visitor && !a.rest,15);
  }
});

test('desert birds share the actual water surface and take a sand bath back on the ground', async t => {
  const {scene,until}=await desertGroup(t,'wheatear','mixed','clayBowl',{finch:4});
  const swimmer=until(a=>a.buzz?.pad?.dish && a.buzz.u===1 && a.fold<.8);
  assert.equal(scene.actors.filter(a=>a.buzz?.pad?.dish).length,1);
  assert.ok(Math.abs(swimmer.base+swimmer.sole-swimmer.buzz.pad.center.y)<.001);
  assert.equal(swimmer.thirst,0);
  until(a=>a===swimmer && !a.buzz,20);
  const dry=await desertGroup(t,'wheatear','mixed','roadstone');
  dry.until(a=>a.restFor==='dust' && a.gesture?.name==='roll');
});

test('terrarium residents carry grass and seeds home, drop the load and share a single ant trail', async t => {
  for (const [id, type] of [['kangarooRat', 'burrow'], ['finch', 'sandNest']]) {
    const { until } = await desertGroup(t, id, 'grama', type);
    const carriers = new Set();
    until(a => {
      if (a.cargo === 'grama') carriers.add(a);
      return carriers.has(a) && !a.cargo && a.restFor === 'deliver' && a.lastDesert === type;
    });
  }
  const { group, until } = await desertGroup(t, 'harvesterAnt', 'grama', 'sandNest');
  until(a => a.antField?.species === 'grama' && a.antLoad);
  assert.equal(new Set(group.map(a => a.antField).filter(Boolean)).size, 1);
});

test('terrarium residents can use ceilings, shelters, high perches and real blooms', async t => {
  for (const [id, type] of [['jerboa', 'burrow'], ['leopardGecko', 'cork'], ['blondTarantula', 'burrow'],
    ['redKnee', 'burrow'], ['rockScorpion', 'mesa'], ['desertHairy', 'sunShelf']]) {
    const { until } = await desertGroup(t, id, 'mixed', type);
    const a = until(a => a.refuge?.name === type && a.restFor === 'den');
    if (id === 'blondTarantula') assert.equal(a.silkDen, a.refuge);
  }
  for (const type of ['cork', 'brushwood']) {
    const { until } = await desertGroup(t, 'barkScorpion', 'mixed', type);
    until(a => a.onSupport && a.support?.piece === type && (type !== 'cork' || a.roll > 3));
  }
  for (const [id, plant, type] of [['jewelBeetle', 'brittlebush', 'brushwood'], ['finch', 'ocotillo', 'brushwood'],
    ['wheatear', 'mixed', 'roadstone']]) {
    const { until } = await desertGroup(t, id, plant, type);
    until(a => a.buzz?.pad && a.buzz.u === 1 && a.lastFlight === (id === 'wheatear' ? type : plant));
  }
});

test('terrarium residents resume walking within two seconds of a blue beetle feint', async t => {
  const { scene, group, tick } = await desertGroup(t, 'blueBeetle', 'mixed');
  for (let i = 0; i < 60; i++) tick(1);
  const a = group.find(a => a.visible);
  scene.attract(a.x, a.z);
  let inverted = false, resumed = false;
  for (let i = 0; i < 60; i++) {
    tick(1);
    inverted ||= a.roll > 2.5;
    resumed ||= inverted && Math.abs(a.roll) < .25 && a.velocity > .02;
  }
  assert.ok(inverted && resumed);
});

for (const id of ['milkFrog', 'redEye']) {
  test(`canopy contacts — ${id} walks slowly along a pothos blade`, async t => {
    const { until } = await vivariumGroup(t, id, 'pothos');
    const frog = until(a => a.onSupport && a.support.host?.species === 'pothos' && !a.support.ceiling && a.velocity > .04, 0);
    const start = frog.supportT, blade = frog.support;
    until(a => a === frog && a.support === blade && Math.abs(a.supportT - start) > .12, 0, 6);
    assert.ok(frog.velocity < .15);
    const step = frog.supportT * 8, i = Math.floor(step);
    const sole = blade.points[i].clone().lerp(blade.points[i + 1], step - i);
    assert.ok(Math.hypot(frog.x - sole.x, frog.base + frog.sole - sole.y, frog.z - sole.z) < .001);
  });
}

test('canopy contacts — the milk frog releases the cork trunk onto the bough', async t => {
  const { until } = await forestResident(t, 'milkFrog', 'corkTower', 'mixed', 100);
  const frog = until(a => a.support?.only === 'milkFrog' && a.pitch > 1 && a.actions.getZ(a.index) < -.8, 0);
  const y = frog.y;
  until(a => a === frog && a.supportT > .8 && a.pitch < .3 && a.shownGrip < .1, 0);
  assert.ok(frog.y > y + .3);
});

test('canopy contacts — a marmoset grips vertically and releases on departure', async t => {
  const { until } = await forestResident(t, 'marmoset', 'buttress');
  const monkey = until(a => a.support?.only === 'marmoset' && a.actions.getZ(a.index) < -.5 && a.velocity > .02);
  until(a => a === monkey && (a.bridge || !a.onSupport || !a.support.steep) && a.shownGrip < .1);
});

test('canopy contacts — the tamarin crosses the hand and foot phases in order', async t => {
  const { until } = await forestResident(t, 'tamarin', 'liana');
  const monkey = until(a => a.bridge && a.actions.getX(a.index) === 49 && a.actions.getZ(a.index) > .1);
  const target = monkey.bridge.to.path;
  until(a => a === monkey && a.bridge && a.actions.getZ(a.index) > .72);
  until(a => a === monkey && !a.bridge && a.support === target && a.actions.getZ(a.index) === 0);
});

test('canopy contacts — the leaf frog spreads in the air then loads the banana blade', async t => {
  const { until } = await forestResident(t, 'splendidLeaf', 'liana', 'banana');
  const frog = until(a => a.stemClimb?.stage === 'over' && a.actions.getZ(a.index) > 1.8, 0, 130);
  const g = frog.stemClimb;
  until(a => a === frog && g.stage === 'leaf' && a.shownGrip < .01, 0, 2);
  const { x, y, z } = g.pad.mid;
  assert.ok(Math.hypot(frog.x - x, frog.base + frog.sole - y, frog.z - z) < .02);
  assert.ok(frog.actions.getZ(frog.index) < .01);
});

test('canopy contacts — the harlequin lands on a free kapok root and gives it up', async t => {
  const { until } = await forestResident(t, 'harlequinFrog', 'buttress', 'mixed', 150);
  const frog = until(a => a.buzz?.pad?.piece === 'buttress' && a.buzz.u === 1);
  const { path, center } = frog.buzz.pad;
  assert.ok(path.taken);
  assert.ok(Math.abs(frog.y + frog.sole - center.y) < .001);
  assert.ok(frog.actions.getZ(frog.index) < 0);
  until(a => a === frog && a.buzz && !a.buzz.pad);
  assert.equal(path.taken, false);
  until(a => a === frog && !a.buzz);
});

test('canopy contacts — the orb weaver takes steps while pivoting on a spoke', async t => {
  const { until } = await forestResident(t, 'goldenOrb', null);
  const spider = until(a => a.web?.stage === 'back' && a.velocity < .001 && Math.abs(a.roll - a.oldRoll) > .02);
  assert.ok(spider.beat > spider.oldBeat);
  assert.ok(spider.shownSteps[0] !== 0);
  assert.ok(Math.hypot(spider.x - spider.oldX, spider.y - spider.oldBase) < .001);
});

async function vivariumGroup(t, id, plant, type = null, extra = {}, size = 150) {
  const decorations = type ? [{ type, x: id === 'pinkToe' ? 20 : 0, depth: 55, size }] : [];
  const scene = await habitat(t, 'vivarium', { [id]: 6, ...extra }, false, { plant, plants: 65, rocks: 10, decorations }, 'eco');
  const group = scene.actors.filter(a => a.info.id === id);
  let frame = 0;
  function tick(day) { scene.update(++frame / 30, 1 / 30, day, 1 - day); }
  return { scene, group, advance(seconds, day = 1) {
    for (let i = 0; i < seconds * 30; i++) tick(day);
  }, until(predicate, day = 1, seconds = 70) {
    const end = frame + seconds * 30;
    while (frame < end) {
      tick(day);
      const found = group.find(a => a.visible && predicate(a));
      if (found) return found;
    }
    assert.fail(`${id} on ${type || plant} did not complete its behaviour by frame ${end}`);
  } };
}

test('vivarium herps — blue darts defend a bromeliad and return to the spring', async t => {
  const { until } = await vivariumGroup(t, 'blueDart', 'bromeliad', 'springBowl', {}, 100);
  const dart = until(a => a.restFor === 'nursery');
  assert.equal(dart.territory.species, 'bromeliad');
  until(a => a.restFor === 'drink', 1, 100);
});

for (const [id, plant, extra, prey] of [
  ['goldDart', 'pothos', { weaverAnt: 10 }, 'weaverAnt'],
  ['pantherChameleon', 'birdsNest', { greenKatydid: 7, glasswing: 4 }, 'greenKatydid'],
]) {
  test(`vivarium herps — ${id} targets ${prey} with the tongue`, async t => {
    const { until, scene } = await vivariumGroup(t, id, plant, null, extra);
    const count = scene.actors.length;
    until(a => a.lastCatch === prey && a.gesture?.name === 'strike' && a.actions.getZ(a.index) > .3, 1, 100);
    assert.equal(scene.actors.length, count);
  });
}

test('vivarium herps — a bumblebee dart moves along a bird’s nest fern during misting', async t => {
  const { until, scene } = await vivariumGroup(t, 'bumblebeeDart', 'birdsNest');
  scene.setWeather(1);
  until(a => a.support?.host?.species === 'birdsNest' && a.onSupport && a.velocity > .02);
});

test('vivarium herps — a single strawberry dart carries a tadpole to a bromeliad', async t => {
  const { group, until } = await vivariumGroup(t, 'strawberryDart', 'bromeliad');
  const parent = until(a => a.rider > .9);
  assert.equal(group.filter(a => a.rider > 0).length, 1);
  assert.equal(parent.visit.host.species, 'bromeliad');
  until(a => a === parent && a.restFor === 'nursery' && !a.rider && a.gesture?.name === 'call', 1, 100);
});

for (const plant of ['pothos', 'begonia']) {
  test(`vivarium herps — red eyes sleep under ${plant}, unfold when touched and leave at dusk`, async t => {
    const { until, scene, advance } = await vivariumGroup(t, 'redEye', plant);
    const frog = until(a => a.tuck > .9 && a.support?.host?.species === plant);
    // The local sole lies slightly above the origin. After a half roll the
    // feet touch the underside at base - sole, with the belly hanging below.
    assert.ok(frog.roll > 3 && Math.abs(frog.base - frog.sole - frog.support.center.y) < .01);
    assert.ok(frog.base - frog.maxY < frog.support.center.y);
    scene.attract(frog.x, frog.z);
    until(a => a === frog && a.tuck < .1 && a.gesture?.name === 'flash', 1, 2);
    advance(5);
    until(a => a === frog && !a.onSupport, 0, 8);
  });
}

test('vivarium herps — tomato frog digs into litter and puffs up on touch', async t => {
  const { until, scene } = await vivariumGroup(t, 'tomatoFrog', 'mixed', 'leafLitter', {}, 100);
  const actor = until(a => a.refuge && a.buried > .5);
  scene.attract(actor.x, actor.z);
  until(a => a === actor && a.gesture?.name === 'puff', 1, 4);
  until(a => a === actor && a.gesture?.name !== 'puff', 1, 6);
});

test('vivarium herps — horned frog waits in cover and springs at passing prey', async t => {
  const { until } = await vivariumGroup(t, 'hornedFrog', 'mixed', 'leafLitter',
    { weaverAnt: 10, greenKatydid: 4, sunBeetle: 5 }, 100);
  until(a => a.rest > 0 && a.buried > .45);
  until(a => a.buzz && a.gesture?.name === 'strike', 1, 100);
});

test('vivarium herps — fire salamander leaves a moss log in a shower', async t => {
  const { until, scene } = await vivariumGroup(t, 'fireSalamander', 'mixed', 'mossLog', {}, 100);
  const actor = until(a => a.refuge?.name === 'mossLog');
  scene.setWeather(1);
  until(a => a === actor && a.intent === 'emerge' && !a.refuge, 1, .6);
});

test('vivarium herps — tiger salamander digs down into the leaf bed', async t => {
  const { until } = await vivariumGroup(t, 'tigerSalamander', 'mixed', 'leafLitter', {}, 100);
  until(a => a.refuge && a.gesture?.name === 'dig' && a.buried > .4);
});

for (const type of ['corkTower', 'bamboo']) {
  test(`vivarium herps — day geckos descend ${type} headfirst and lick wet leaves`, async t => {
    const { until, advance, scene } = await vivariumGroup(t, 'dayGecko', 'pothos', type, {}, 100);
    scene.setWeather(1);
    until(a => a.support?.piece === type && a.pitch < -1.2 && a.velocity > .02);
    advance(3);
    scene.setWeather(0);
    until(a => a.support?.host && a.lickAt > 0 && a.actions.getZ(a.index) > .35, 1, 1);
  });
}

test('vivarium herps — electric geckos on bamboo shake their heads', async t => {
  const { until } = await vivariumGroup(t, 'electricGecko', 'mixed', 'bamboo', {}, 100);
  until(a => a.support?.piece === 'bamboo' && Math.abs(a.pitch) > 1.1 && a.gesture?.name === 'shake', 1, 100);
});

test('vivarium herps — crested gecko cleans its eye before jumping between vine branches', async t => {
  const { until } = await vivariumGroup(t, 'crestedGecko', 'mixed', 'twistRoot', {}, 100);
  until(a => a.support?.piece === 'twistRoot' && a.lickAt && a.actions.getZ(a.index) > .3);
  const jumper = until(a => a.support?.piece === 'twistRoot' && a.bridge?.done > 0);
  assert.equal(jumper.bridge.to.path.piece, 'twistRoot');
  assert.notEqual(jumper.support, jumper.bridge.to.path);
});

test('vivarium herps — leaf gecko hangs down on cork, gapes and resumes moving at night', async t => {
  const { until, scene } = await vivariumGroup(t, 'leafGecko', 'mixed', 'corkTower', {}, 100);
  const actor = until(a => a.support?.only === 'geckos' && a.pitch < -1.2 && a.velocity < .01);
  scene.attract(actor.x, actor.z);
  until(a => a === actor && a.gesture?.name === 'gape');
  until(a => a === actor && a.velocity > .02, 0, 12);
});

test('vivarium herps — anoles bob and display the dewlap in a group', async t => {
  const { until } = await vivariumGroup(t, 'greenAnole', 'pothos');
  until(a => a.gesture?.name === 'bob');
  until(a => a.gesture?.name === 'dewlap');
});

for (const [id, type] of [['fireSkink', 'seedCapsules'], ['fireSkink', 'leafLitter'], ['cornSnake', 'cocoHide'], ['cornSnake', 'limestoneCave']]) {
  test(`vivarium herps — ${id} explores ${type} and emerges`, async t => {
    const { until } = await vivariumGroup(t, id, 'mixed', type, {}, 100);
    const actor = until(a => a.refuge?.name === type && a.restFor === 'den', 0);
    if (id === 'fireSkink') {
      // The diurnal skink now sleeps here until dawn. Corn snakes still
      // emerge in the dark.
      until(a => a === actor && a.restFor === 'den' && a.rest <= 1.6, 0, 16);
      until(a => a === actor && !a.refuge && a.intent === 'emerge', 1, 3);
    } else until(a => a === actor && !a.refuge && a.intent === 'emerge', 0, 16);
  });
}

test('vivarium herps — emerald swift basks on the vine bridge then takes off smoothly', async t => {
  const { until } = await vivariumGroup(t, 'emeraldSwift', 'mixed', 'lianaBridge', {}, 100);
  const swift = until(a => a.support?.piece === 'lianaBridge' && a.restFor === 'bask');
  until(a => a === swift && a.velocity > .02, 1, 15);
  assert.ok(swift.velocity < .2);
});

for (const plant of ['fittonia', 'begonia']) {
  test(`vivarium herps — carpet chameleon sways among low ${plant} leaves`, async t => {
    const { until } = await vivariumGroup(t, 'carpetChameleon', plant);
    until(a => a.lastPlant?.species === plant && a.restFor === 'low foliage' && a.gesture?.name === 'sway');
  });
}

for (const type of ['twistRoot', 'lianaBridge']) {
  test(`vivarium herps — python coils on ${type} and begins moving at night`, async t => {
    const { until, advance } = await vivariumGroup(t, 'greenPython', 'mixed', type, {}, 100);
    const actor = until(a => a.support?.piece === type && a.gesture?.name === 'coil');
    advance(8);
    until(a => a === actor && a.velocity > .02, 0, 14);
  });
}

test('vivarium herps — red-footed tortoises drink at the bowl and graze by fallen fruit', async t => {
  const { until } = await vivariumGroup(t, 'redFoot', 'bromeliad', 'springBowl', {}, 100);
  until(a => a.drinking?.started && a.gesture?.name === 'drink');
  until(a => a.restFor === 'fallen fruit' && a.bite === a.lastPlant?.fallenFlower && a.gesture?.name === 'tap');
});

test('vivarium herps — red-footed tortoises forage for berries among the bromeliads', async t => {
  const { until } = await vivariumGroup(t, 'redFoot', 'bromeliad', 'springBowl', { glasswing: 3, lanternFirefly: 3 }, 100);
  until(a => a.restFor === 'fallen fruit' && a.bite === a.lastPlant?.fruit && a.gesture?.name === 'tap', 1, 100);
});

for (const plant of ['jewel', 'bromeliad']) {
  test(`vivarium insects — mantis sways on the ${plant} bloom and strikes at a passing insect`, async t => {
    const { until } = await vivariumGroup(t, 'orchidMantis', plant, null, { paperKite: 6, lanternFirefly: 6 });
    const waiting = until(a => a.onSupport && a.support.host?.species === plant && a.gesture?.name === 'sway');
    assert.equal(waiting.support.center.y, waiting.support.host.bloom.top);
    until(a => a.onSupport && a.support.host?.species === plant && a.gesture?.name === 'strike');
  });
}

for (const id of ['leafInsect', 'cubanSnail']) {
  test(`vivarium insects — ${id} rests on the sampled pothos blade`, async t => {
    const { until } = await vivariumGroup(t, id, 'pothos');
    const actor = until(a => a.onSupport && a.support.host?.species === 'pothos' &&
      (id !== 'leafInsect' || a.gesture?.name === 'sway'));
    const path = actor.support;
    assert.ok(path.length > 0 && path.points[0].distanceTo(path.points[8]) > 0);
    assert.ok(Math.abs(actor.base + actor.sole - path.center.y) < .02);
  });
}

test('vivarium insects — the jungle nymph raises the abdomen and rear legs when touched', async t => {
  const { group, scene, advance, until } = await vivariumGroup(t, 'jungleNymph', 'mixed');
  advance(3);
  const a = group[0];
  scene.attract(a.x, a.z);
  until(b => b === a && b.gesture?.name === 'tail', 1, 2);
});

for (const [id, plant] of [['sunBeetle', 'pitcher'], ['sunBeetle', 'bromeliad'], ['flowerChafer', 'jewel'], ['flowerChafer', 'begonia']]) {
  test(`vivarium insects — ${id} lands on ${plant}, feeds and departs`, async t => {
    const { until } = await vivariumGroup(t, id, plant);
    const actor = until(a => a.buzz?.pad?.host?.species === plant && a.buzz.u < .7);
    if (id === 'sunBeetle') assert.notEqual(actor.gesture?.name, 'elytra');
    const pad = actor.buzz.pad;
    if (plant === 'bromeliad') assert.ok(pad.center.equals(pad.host.fruit));
    until(a => a === actor && a.buzz?.u === 1 && a.rest > 0);
    assert.ok(Math.abs(actor.base + actor.sole - pad.center.y) < .01);
    until(a => a === actor && !a.buzz, 1, 14);
  });
}

test('vivarium insects — rainbow stags push in opposite directions and part on a moss log', async t => {
  const { group, until, advance } = await vivariumGroup(t, 'rainbowStag', 'mixed', 'mossLog', {}, 100);
  const pair = group.filter(a => a.duel);
  assert.equal(pair.length, 2);
  assert.equal(pair[0].support.piece, 'mossLog');
  assert.equal(pair[0].support, pair[1].support);
  const gap = () => Math.abs(pair[0].supportT - pair[1].supportT);
  const start = gap();
  advance(3);
  assert.ok(gap() < start && pair.every(a => a.velocity > 0));
  until(() => pair.every(a => !a.duel), 1, 8);
});

test('vivarium insects — glasswings find a wet blade after misting', async t => {
  const { scene, advance, until } = await vivariumGroup(t, 'glasswing', 'pothos');
  advance(3);
  scene.setWeather(1);
  advance(3);
  scene.setWeather(0);
  until(a => a.onSupport && a.support.host?.species === 'pothos' && a.wetUntil, 1, 42);
});

test('vivarium insects — a paper kite perches on a begonia bloom', async t => {
  const { until } = await vivariumGroup(t, 'paperKite', 'begonia');
  until(a => a.onSupport && a.support.host?.species === 'begonia' && a.support.center.y === a.support.host.bloom.top);
});

test('vivarium insects — an atlas moth rests by day and seeks a lantern after dusk', async t => {
  const { advance, until } = await vivariumGroup(t, 'atlasMoth', 'pothos', null, { lanternFirefly: 6 });
  advance(6);
  until(a => a.onSupport && a.support.host?.species === 'pothos');
  until(a => !a.onSupport && a.velocity > .05, .6, 12);
  until(a => !a.onSupport && a.intent === 'light', 0);
});

test('vivarium insects — a katydid calls at night and leaps to another frond', async t => {
  const { until } = await vivariumGroup(t, 'greenKatydid', 'birdsNest');
  until(a => a.onSupport && a.gesture?.name === 'chirp', 0);
  const actor = until(a => a.bridge?.done > 0, 0);
  const target = actor.bridge.to.path;
  assert.notEqual(actor.support.host, target.host);
  until(a => a === actor && !a.bridge && a.support === target, 0);
});

test('vivarium insects — the jumping spider tracks motion and aims before leaping', async t => {
  const { until } = await vivariumGroup(t, 'regalJumping', 'mixed', null, { weaverAnt: 9, flowerChafer: 5, greenKatydid: 4 });
  until(a => Math.abs(a.gaze) > .1);
  const hunter = until(a => a.buzz?.aim > 0);
  until(a => a === hunter && a.buzz?.u > .2 && Math.abs(a.gaze) < .01);
});

test('vivarium insects — silk spans actual bark and foliage and detaches when the tower moves', async t => {
  const { advance, until } = await vivariumGroup(t, 'pinkToe', 'pothos', 'corkTower', {}, 100);
  const actor = until(a => a.silk && a.onSupport && a.support.piece === 'corkTower');
  const { node, from, to } = actor.silk;
  assert.ok(from.distanceTo(to) > .4 && from.distanceTo(to) < 3.4);
  node.position.x += 3;
  node.updateMatrixWorld(true);
  advance(1);
  assert.ok(!actor.silk);
});

for (const type of ['mossLog', 'limestoneCave']) {
  test(`vivarium insects — emperor scorpion emerges from ${type}`, async t => {
    const { until } = await vivariumGroup(t, 'emperor', 'mixed', type, {}, 100);
    const actor = until(a => a.refuge?.name === type && a.restFor === 'den');
    until(a => a === actor && !a.refuge && a.intent === 'emerge');
  });
}

test('vivarium insects — giant millipede digs, emerges during mist and curls on touch', async t => {
  const { advance, scene, until } = await vivariumGroup(t, 'giantMillipede', 'mixed', 'leafLitter');
  const actor = until(a => a.refuge?.name === 'leafLitter' && a.gesture?.name === 'dig');
  advance(2);
  scene.setWeather(1);
  until(a => a === actor && !a.refuge && a.intent === 'emerge', 1, .5);
  scene.attract(actor.x, actor.z);
  until(a => a === actor && a.gesture?.name === 'curl', 1, 3);
});

for (const [id, type] of [['bumbleMillipede', 'twistRoot'], ['forestSnail', 'limestoneCave']]) {
  test(`vivarium insects — ${id} crawls on ${type}`, async t => {
    const { until } = await vivariumGroup(t, id, 'mixed', type);
    const actor = until(a => a.onSupport && a.support.piece === type && a.velocity > .02);
    if (id === 'forestSnail') {
      const { traceStyle } = await import('../src/renderer/habitat-traces.mjs');
      assert.equal(traceStyle({ ...actor, onSupport: false }), 'slime');
    }
  });
}

for (const id of ['forestSnail', 'cubanSnail']) {
  test(`vivarium insects — ${id} withdraws on touch and comes out on the same spot`, async t => {
    const { scene, until, advance } = await vivariumGroup(t, id, 'pothos');
    const actor = until(a => a.visible);
    const { x, z } = actor;
    scene.attract(x, z);
    advance(.5);
    assert.equal(actor.withdrawal, 1);
    assert.equal(actor.actions.getZ(actor.index), 1);
    assert.equal(actor.x, x);
    assert.equal(actor.z, z);
    advance(2);
    assert.equal(actor.withdrawal, 0);
    assert.equal(actor.actions.getZ(actor.index), 0);
  });
}

test('vivarium insects — a forest snail reaches and grazes a shelf fungus', async t => {
  const { until } = await vivariumGroup(t, 'forestSnail', 'mixed', 'shelfFungi');
  until(a => a.visit?.piece?.name === 'shelfFungi' && a.intent === 'fungus');
  until(a => a.restFor === 'fungus' && a.rest > 0 && !a.hungry, 1, 150);
});

for (const [plant, type] of [['jewel', null], ['pothos', 'springBowl']]) {
  test(`vivarium insects — paper kite lands on ${type || plant}`, async t => {
    const { until } = await vivariumGroup(t, 'paperKite', plant, type);
    until(a => a.onSupport && (type ? a.support.piece === type : a.support.host?.species === plant));
  });
}

test('vivarium insects — a column of weaver ants crosses between leaf margins', async t => {
  const { group, until } = await vivariumGroup(t, 'weaverAnt', 'pothos');
  const lead = until(a => a.colony?.crossing);
  const follower = until(a => a !== lead && a.colony?.crossing);
  assert.equal(lead.colony.trail, follower.colony.trail);
  assert.ok(group.filter(a => a.colony).length > 2);
  until(a => a === lead && !a.colony.crossing, 1, 8);
});

test('vivarium insects — lantern fireflies settle on ferns and synchronize over time', async t => {
  const { group, until, advance } = await vivariumGroup(t, 'lanternFirefly', 'birdsNest');
  until(a => a.onSupport && a.support.host?.species === 'birdsNest', 0);
  advance(42, 0);
  const pulses = group.map(a => a.lightSource.pulse);
  assert.ok(Math.max(...pulses) - Math.min(...pulses) < .04);
  until(a => a.lightSource.pulse > .9, 0, 3);
});

async function forestResident(t, id, type, plant = 'mixed', size = 130) {
  const decorations = type ? [{ type, x: 0, depth: 55, size }] : [];
  if (id === 'greenIguana') decorations.push({ type: 'liana', x: -12, depth: 51, size: 170 });
  const scene = await habitat(t, id === 'milkFrog' ? 'vivarium' : 'rainforest', { [id]: 5 }, false,
    { plant, plants: 60, rocks: 10, decorations }, 'eco');
  const group = scene.actors.filter(a => a.info.id === id);
  let frame = 0;
  return { group, until(predicate, day = 1, seconds = 90) {
    const end = frame + seconds * 30;
    while (frame < end) {
      scene.update(++frame / 30, 1 / 30, day, 1 - day);
      const actor = group.find(a => a.visible && predicate(a));
      if (actor) return actor;
    }
    assert.fail(`${id} did not complete its behaviour by frame ${end}`);
  } };
}

for (const [id, mode] of [['lowlandTapir', 'bathe'], ['greenIguana', 'dive'], ['basilisk', 'sprint'], ['harlequinFrog', 'wave']]) {
  test(`rainforest residents — ${id} can ${mode} at the pool and return to land`, async t => {
    const { group, until } = await forestResident(t, id, 'tapirPool', 'mixed', 200);
    const visitor = group.find(a => a.bath);
    assert.equal(visitor?.bath.mode, mode);
    assert.equal(group.filter(a => a.bath).length, 1);
    const path = visitor.bath;
    if (mode === 'dive') assert.ok(visitor.onSupport && visitor.base > path.centre.y);
    if (mode === 'wave') {
      until(a => a === visitor && a.gesture?.name === 'wave');
      assert.ok(Math.hypot(visitor.x - path.centre.x, visitor.z - path.centre.z) > path.radius);
    } else {
      until(a => a === visitor && path.rippleAt > 0);
      assert.ok(!visitor.onSupport);
      if (mode === 'sprint') assert.ok(visitor.velocity > 3 && visitor.pitch > .3);
      if (mode === 'bathe') {
        until(a => a === visitor && a.velocity < .01 && path.called);
        assert.ok(visitor.base < path.centre.y);
      }
    }
    until(a => a === visitor && !a.bath, 1, 25);
    const bank = mode === 'wave' ? path.start : path.end;
    assert.ok(Math.hypot(visitor.x - bank.x, visitor.z - bank.z) < .15);
    assert.ok(Math.abs(visitor.base + visitor.sole - visitor.floor) < .1);
  });
}

test('rainforest residents — a small pool cannot swallow a tapir', async t => {
  const { group } = await forestResident(t, 'lowlandTapir', 'tapirPool', 'mixed', 50);
  assert.ok(group.length && group.every(a => !a.bath));
});

test('rainforest residents — a marmoset gnaws the vertical buttress', async t => {
  const { until } = await forestResident(t, 'marmoset', 'buttress');
  until(a => a.onSupport && a.support.only === 'marmoset' && a.pitch > 1.3 && a.gesture?.name === 'tap');
});

for (const [id, gesture] of [['tamarin', 'dig'], ['amazonDart', 'call']]) {
  test(`rainforest residents — ${id} visits a real bromeliad`, async t => {
    const { until } = await forestResident(t, id, 'liana', 'vriesea');
    const visitor = until(a => a.visit?.host?.species === 'vriesea');
    const host = visitor.visit.host;
    until(a => a === visitor && a.restFor === 'bromeliad' && a.gesture?.name === gesture);
    assert.ok(Math.hypot(visitor.x - host.x, visitor.z - host.z) < 1.6);
  });
}

test('rainforest residents — a squirrel monkey follows the leader to its vacated branch', async t => {
  const { group, until } = await forestResident(t, 'squirrelMonkey', 'liana');
  const follower = until(a => a.followBranch);
  const target = follower.followBranch;
  assert.ok(group.some(a => a !== follower && a.support === target && a.bridge));
  until(a => a === follower && a.bridge?.following);
  assert.equal(follower.bridge.to.path, target);
  until(a => a === follower && a.onSupport && a.support === target && !a.bridge);
});

test('rainforest residents — the agouti digs by the cocoa pods', async t => {
  const { until } = await forestResident(t, 'agouti', 'cocoaPods');
  until(a => a.restFor === 'fruit' && a.gesture?.name === 'dig' && a.coverAt > 0);
});

test('rainforest residents — pool spray reuses a single buffer and disappears after the last contact', async t => {
  const THREE = await import('../node_modules/three/build/three.module.js');
  const { aquariumResources } = await import('../src/renderer/aquarium-materials.mjs');
  const { makeHabitatTraces, traceStyle } = await import('../src/renderer/habitat-traces.mjs');
  const resources = aquariumResources(), scene = new THREE.Scene();
  t.after(() => resources.dispose());
  const traces = makeHabitatTraces(scene, resources, { habitat: 'rainforest', floorAt: () => 0 });
  traces.setScale(720);
  const actor = { info: SPECIES.rainforest.basilisk, visible: true, heading: 0, renderPosition: new THREE.Vector3() };
  traces.update([actor], 0);
  assert.ok(!scene.children.some(o => o.isPoints));
  actor.bath = { mode: 'sprint', offGround: true, rippleAt: 1, centre: { y: .5 } };
  assert.equal(traceStyle(actor), null);
  traces.update([actor], 1);
  const spray = scene.children.find(o => o.isPoints);
  assert.ok(spray.visible);
  assert.equal(spray.geometry.getAttribute('position').getY(0), .5);
  assert.equal(spray.material.uniforms.dustScale.value, 720);
  actor.bath.rippleAt = 1.15;
  traces.update([actor], 1.15);
  traces.update([actor], 2);
  assert.equal(spray.visible, false);
  assert.equal(scene.children.filter(o => o.isPoints).length, 1);
});

test('rainforest residents — tokay calls upside down under the granite', async t => {
  const { until } = await forestResident(t, 'tokay', 'overhang');
  until(a => a.onSupport && a.support.ceiling && a.roll > 3 && a.gesture?.name === 'call', 0);
});

test('rainforest residents — emerald boa rests on the liana until dusk', async t => {
  const { until } = await forestResident(t, 'treeBoa', 'liana');
  const boa = until(a => a.onSupport && a.support.piece === 'liana');
  until(a => a === boa && a.supportWait <= .4 && a.velocity < .01);
  until(a => a === boa && a.onSupport && a.velocity > .05, 0);
});

test('rainforest residents — rainbow boa shelters among roots at ground level', async t => {
  const { until } = await forestResident(t, 'rainbowBoa', 'buttress');
  until(a => a.restFor === 'roots' && !a.onSupport);
});

test('rainforest residents — eyelash viper coils on wood in heliconias', async t => {
  const { until } = await forestResident(t, 'eyelashViper', 'forestLog', 'heliconia');
  until(a => a.onSupport && a.support.kind === 'wood' && a.gesture?.name === 'coil');
});

test('rainforest residents — splendid leaf frog glides between branches at night', async t => {
  const { until } = await forestResident(t, 'splendidLeaf', 'liana', 'banana');
  const frog = until(a => a.bridge && a.bridge.done > .3 * a.bridge.distance, 0);
  const landing = frog.bridge.to.path;
  until(a => a === frog && !a.bridge && a.support === landing, 0);
});

for (const type of ['mossLog', 'corkTower']) {
  test(`rainforest residents — vivarium milk frog calls on ${type} at night`, async t => {
    const { until } = await forestResident(t, 'milkFrog', type, 'mixed', 100);
    until(a => a.onSupport && a.support.piece === type && a.gesture?.name === 'call', 0);
  });
}

async function understory(t, id, type, plant = 'mixed', extra = {}, day = 1) {
  const scene = await habitat(t, 'rainforest', { [id]: 5, ...extra }, false, {
    plant, plants: 60, rocks: 10, decorations: type ? [{ type, x: 0, depth: 55, size: 100 }] : [],
  }, 'eco');
  const group = scene.actors.filter(a => a.info.id === id);
  let frame = 0;
  return { scene, group, until(predicate, seconds = 80) {
    const end = frame + seconds * 30;
    while (++frame <= end) {
      scene.update(frame / 30, 1 / 30, day, 1 - day);
      if (group.some(a => a.visible && predicate(a))) return;
    }
    assert.fail(`${id} did not complete its behaviour in ${seconds}s`);
  } };
}

for (const [id, type] of [['blueMorpho', 'cocoaPods'], ['birdwing', 'tapirPool'], ['birdwing', 'clayLick'], ['owlButterfly', 'forestLog']]) {
  test(`forest invertebrates — ${id} rests on the surface of ${type} before leaving`, async t => {
    const owl = id === 'owlButterfly';
    const { until } = await understory(t, id, type, 'mixed', {}, owl ? .36 : 1);
    const settled = new Set();
    until(a => {
      if (a.onSupport && a.support.piece === type && a.fold > .98 && !a.departing && (owl || a.gesture?.name === 'drink')) {
        assert.ok(Math.abs(a.y + a.sole - a.support.center.y) < .02);
        settled.add(a);
      }
      return settled.has(a) && !a.onSupport && !a.plantPerch;
    });
  });
}

test('forest invertebrates — postmen fold their wings at separate positions on a shared twig', async t => {
  const { group, until } = await understory(t, 'postman', 'liana', 'mixed', {}, .36);
  until(a => a.onSupport && a.fold > .98 && a.support.parent && group.some(b =>
    b !== a && b.onSupport && b.fold > .98 && b.support.parent === a.support.parent &&
    a.support.center.distanceTo(b.support.center) > .65), 15);
});

for (const id of ['scarab', 'cometMoth']) {
  test(`forest invertebrates — ${id} aims for a luminous resident at night`, async t => {
    const { scene, until } = await understory(t, id, null, 'mixed', { canopyFirefly: 7 }, 0);
    until(a => {
      if (id === 'scarab') {
        if (!a.buzz?.spark || a.buzz.u < .25) return false;
        assert.equal(a.buzz.spark.info.id, 'canopyFirefly');
        return a.base > a.buzz.b0 + .5;
      }
      return a.intent === 'light' && scene.actors.some(b => b.info.id === 'canopyFirefly'
        && Math.hypot(a.goalX - b.x, a.goalZ - b.z) < 1 && a.goalLevel > 3);
    });
  });
}

test('forest invertebrates — canopy fireflies flash in phase above the understory', async t => {
  const { group, until } = await understory(t, 'canopyFirefly', null, 'mixed', {}, 0);
  let dark = false;
  until(() => {
    const lights = group.filter(a => a.visible);
    if (lights.length < 3) return false;
    if (lights.every(a => a.lightSource.pulse < .06)) dark = true;
    return dark && lights.every(a => a.lightSource.pulse > .75 && a.base > 3);
  }, 12);
});

for (const [id, plant, pose] of [['jungleMantis', 'ginger', 'look'], ['treeSnail', 'banana', 'leaf']]) {
  test(`forest invertebrates — ${id} climbs and pauses on ${plant}`, async t => {
    const { until } = await understory(t, id, null, plant);
    const climbed = new Set();
    until(a => {
      if (a.stemClimb?.stage === 'climb') climbed.add(a);
      if (!climbed.has(a) || a.stemClimb?.stage !== pose) return false;
      assert.equal(a.stemClimb.host, plant);
      return a.base > a.floor + .4;
    });
  });
}

test('forest invertebrates — Hercules beetles move together while their horns meet on the log', async t => {
  const { group, until } = await understory(t, 'hercules', 'forestLog');
  const pair = group.filter(a => a.duel);
  assert.equal(pair.length, 2);
  const [a, b] = pair;
  assert.equal(a.support, b.support);
  assert.equal(a.support.piece, 'forestLog');
  let low = Infinity, high = -Infinity;
  until(() => {
    if (!a.duel || !b.duel) return true;
    const distance = Math.hypot(a.x - b.x, a.z - b.z);
    if (distance < a.halfX + b.halfX) {
      assert.ok(Math.cos(a.heading - b.heading) < -.95);
      low = Math.min(low, a.x + b.x);
      high = Math.max(high, a.x + b.x);
    }
    return false;
  }, 12);
  assert.ok(high - low > .1);
});

test('forest invertebrates — Goliath beetle feeds beside fallen cacao', async t => {
  const { until } = await understory(t, 'goliath', 'cocoaPods');
  until(a => a.restFor === 'fruit' && a.gesture?.name === 'tap' && Math.abs(a.x) < 2 && a.rest > .5);
});

test('forest invertebrates — a leafcutter takes its leaf back and leaves empty', async t => {
  const { until } = await understory(t, 'leafcutter', 'termite');
  const loaded = new Set();
  until(a => {
    if (!a.antField?.species || a.intent !== 'trail') return false;
    if (a.antLoad && Math.hypot(a.x - a.antField.x, a.z - a.antField.z) < .7) loaded.add(a);
    return loaded.has(a) && a.antOut && !a.antLoad && Math.hypot(a.x - a.goalX, a.z - a.goalZ) > 1;
  }, 120);
});

test('forest invertebrates — walking stick sways on the epiphyte stump', async t => {
  const { until } = await understory(t, 'twigInsect', 'epiphyte');
  until(a => a.onSupport && a.support.piece === 'epiphyte' && a.gesture?.name === 'sway');
});

test('forest invertebrates — the golden orb follows a rendered spoke in both directions', async t => {
  const { webThreads, WEB_RADIALS } = await import('../src/renderer/habitat-webs.mjs');
  const { until } = await understory(t, 'goldenOrb');
  const outbound = new Set();
  until(a => {
    const w = a.web;
    if (!w?.out || !['out', 'back'].includes(w.stage)) return false;
    const dx = a.x - w.site.x, dy = a.base - w.site.y;
    if (Math.hypot(dx, dy) < .15) return false;
    const points = webThreads(w.site);
    let error = Infinity;
    for (let k = 0; k < WEB_RADIALS * 6; k += 6) {
      const x = points[k + 3] - w.site.x, y = points[k + 4] - w.site.y;
      if (dx * x + dy * y > 0) error = Math.min(error, Math.abs(x * dy - y * dx) / Math.hypot(x, y));
    }
    assert.ok(error < .005);
    if (w.stage === 'out') outbound.add(a);
    return w.stage === 'back' && outbound.has(a) && a.velocity > .02;
  });
});

test('forest invertebrates — olive millipede digs in the leaf bed and curls on touch', async t => {
  const { scene, until } = await understory(t, 'oliveMillipede', 'riverCache');
  let found;
  until(a => {
    if (a.restFor !== 'litter' || a.gesture?.name !== 'dig') return false;
    found = a;
    return true;
  });
  scene.attract(found.x, found.z);
  until(a => a === found && a.gesture?.name === 'curl', 4);
});

async function birdScene(t, id, { plant = 'mixed', type, extra = {}, smart = false } = {}) {
  const scene = await habitat(t, 'rainforest', { [id]: 5, ...extra }, smart, {
    plant, plants: 60, rocks: 45, decorations: type ? [{ type, x: 0, depth: 45, size: 100 }] : [],
  }, 'eco');
  const birds = scene.actors.filter(a => a.info.id === id);
  assert.equal(birds.length, 5);
  return { birds, until(predicate, seconds = 60) {
    for (let frame = 1; frame <= seconds * 30; frame++) {
      scene.update(frame / 30, 1 / 30, 1, 0);
      if (birds.some(a => a.visible && predicate(a))) return;
    }
    assert.fail(`${id} did not complete its behaviour in ${seconds}s`);
  } };
}

for (const id of ['scarletMacaw', 'blueMacaw']) {
  test(`canopy birds — ${id} lands on clay and flies with its mate`, async t => {
    const { birds, until } = await birdScene(t, id, { type: 'clayLick' });
    let clay = false, paired = false, grip = id !== 'scarletMacaw';
    until(a => {
      if (a.onSupport && a.support.piece === 'clayLick' && a.gesture?.name === 'tap' && a.perchLean > .3) clay = true;
      if (a.onSupport && a.support.kind === 'wood' && a.perchLean > .4 && a.fold > .98) {
        assert.ok(Math.cos(a.gripYaw - a.heading) > .99);
        // The hooked tip reaches the branch without passing through it.
        assert.ok(Math.abs(.255 * Math.cos(a.perchLean) - .645 * Math.sin(a.perchLean)) < .05);
        grip = true;
      }
      if (a.intent === 'flock' && a.index % 2 && !a.onSupport && !birds[a.index - 1].onSupport) paired = true;
      return clay && paired && grip;
    });
  });
}

for (const plant of ['banana', 'heliconia']) {
  test(`canopy birds — eclectus feeds on a real ${plant} crown`, async t => {
    const { until } = await birdScene(t, 'eclectus', { plant });
    until(a => {
      if (!a.onSupport || !a.support.fruit || a.gesture?.name !== 'tap') return false;
      assert.equal(a.support.fruit.species, plant);
      assert.ok(Math.abs(a.base + a.sole - a.support.fruit.top) < .03);
      return a.perchLean > .3;
    });
  });
}

test('canopy birds — a conure banks to a different branch and brakes onto it', async t => {
  const { until } = await birdScene(t, 'sunConure');
  const flights = new Map();
  until(a => {
    if (a.glide?.bend) {
      const flight = flights.get(a) || { path: a.support, roll: 0, flare: 0 };
      assert.notEqual(a.support, a.lastPerch);
      assert.ok(a.support.center.distanceTo(a.lastPerch.center) <= 6.5);
      assert.ok(Math.hypot(a.x - a.oldX, a.y - a.oldY, a.z - a.oldZ) < .2);
      flight.roll = Math.max(flight.roll, Math.abs(a.roll));
      flight.flare = Math.max(flight.flare, a.flare);
      flights.set(a, flight);
    }
    const f = flights.get(a);
    return f && a.onSupport && a.support === f.path && f.roll > .08 && f.flare > .8;
  });
});

test('canopy birds — a toco tosses its berry while perched', async t => {
  const { until } = await birdScene(t, 'toco');
  until(a => a.onSupport && a.served && a.gesture?.name === 'toss' && a.fold > .95);
  const THREE = await import('../node_modules/three/build/three.module.js');
  const { aquariumResources } = await import('../src/renderer/aquarium-materials.mjs');
  const { makeHabitatAnimalGeometry, JOINT } = await import('../src/renderer/habitat-animal-geometry.mjs');
  const resources = aquariumResources();
  t.after(() => resources.dispose());
  const info = SPECIES.rainforest.toco;
  const joint = makeHabitatAnimalGeometry(resources, info, 'eco').attributes.habitatJoint;
  assert.ok(joint instanceof THREE.BufferAttribute);
  assert.ok(Array.from({ length: joint.count }, (_, i) => joint.getX(i)).includes(JOINT.fruit));
});

test('canopy birds — the keel-billed toucan hops along its perch before taking off', async t => {
  const { until } = await birdScene(t, 'keelToucan');
  const hopped = new Set();
  until(a => {
    if (a.onSupport && a.perchMove?.u > .3) hopped.add(a);
    return hopped.has(a) && a.glide?.leaving;
  });
});

test('canopy birds — aracaris share a bough using separate landing places', async t => {
  const { birds, until } = await birdScene(t, 'aracari');
  until(a => a.onSupport && birds.some(b => b !== a && b.onSupport && b.support !== a.support
    && b.support.center.distanceTo(a.support.center) < 5.2 && Math.abs(a.z - b.z) < 1));
});

test('canopy birds — woodnymph returns to its flowers after chasing another hummingbird', async t => {
  const { until } = await birdScene(t, 'woodnymph', { plant: 'heliconia', extra: { hermitHummer: 4 } });
  const chasing = new Map();
  until(a => {
    if (a.intent === 'chase') chasing.set(a, a.territory);
    return a.intent === 'patrol' && chasing.has(a) && chasing.get(a).species === 'heliconia'
      && a.goalX === a.territory.x && a.goalZ === a.territory.z;
  });
});

test('canopy birds — the hermit returns to the same ginger flowers in order', async t => {
  const { until } = await birdScene(t, 'hermitHummer', { plant: 'ginger' });
  const visits = new Map();
  until(a => {
    if (a.restFor !== 'inspect foliage' || !a.backOff || a.circuit?.length < 2) return false;
    const history = visits.get(a) || [];
    if (history.at(-1) !== a.lastSip) history.push(a.lastSip);
    visits.set(a, history);
    const n = a.circuit.length;
    return history.length >= n * 2 && new Set(history.slice(-n)).size === n &&
      history.slice(-n).every((p, i) => p.species === 'ginger' && p === history.at(i - 2 * n));
  }, 100);
});

test('canopy birds — thorntails cruise above the flowering understory', async t => {
  const { until } = await birdScene(t, 'thorntail', { plant: 'ginger', smart: true });
  let samples = 0, high = 0;
  until(a => {
    assert.ok(a.homeLevel >= 4.8);
    if (a.base > 4) high++;
    return ++samples >= 3000;
  });
  assert.ok(high > samples * .8);
});

test('canopy birds — cotinga leaves an exposed high perch in a glide', async t => {
  const { until } = await birdScene(t, 'cotinga');
  const high = new Set();
  until(a => {
    if (a.onSupport && a.support.center.y > 4.5 && a.fold > .98 && a.supportWait > 4) high.add(a);
    return high.has(a) && a.glide?.leaving && a.wingPower > .6;
  });
});

test('canopy birds — the pitta reaches the leaf bed on foot and stirs the litter', async t => {
  const { until } = await birdScene(t, 'pitta', { type: 'riverCache' });
  until(a => !a.flies && a.hops && a.restFor === 'litter' && a.gesture?.name === 'dig' && Math.abs(a.x) < .5);
});

for (const [environment,id] of [['paludarium','fiddlerCrab'],['vivarium','fireSkink'],['terrarium','beardedDragon']]) {
  test('dry night shelter without furniture and dawn wakeup for '+id, async t => {
    const fauna = await habitat(t, environment, { [id]: 4 }, false, {plants:0,rocks:0,decorations:[]}, 'eco');
    let sleeper, frame = 0;
    for (; frame < 3600 && !sleeper; frame++) {
      fauna.update(frame/30,1/30,0,0);
      sleeper=fauna.actors.find(a=>a.asleepInCover);
    }
    assert.ok(sleeper, id+' never reached cover');
    const {x,z}=sleeper;
    if (environment==='paludarium') {
      const { HABITAT_WATER_LEVEL } = await import('../src/renderer/habitat-scenery.mjs');
      assert.ok(sleeper.floor>HABITAT_WATER_LEVEL);
    }
    for (let i=0;i<600;i++,frame++) fauna.update(frame/30,1/30,0,0);
    assert.ok(sleeper.asleepInCover);
    assert.ok(Math.hypot(sleeper.x-x,sleeper.z-z)<.1);
    for (let i=0;i<180;i++,frame++) fauna.update(frame/30,1/30,1,0);
    assert.ok(!sleeper.asleepInCover);
    assert.ok(Math.hypot(sleeper.x-x,sleeper.z-z)>.1);
  });
}

async function bankScene(t, id, type, depth, extra = {}, plant = 'mixed') {
  return habitat(t, 'paludarium', { [id]: 5, ...extra }, false, {
    plant, plants: 60, rocks: id === 'ribbedNewt' ? 45 : 0,
    decorations: type ? [{ type, x: 0, depth, size: 100 }] : [],
  }, 'eco');
}

for (const plant of ['cattail', 'papyrus', 'arrowhead', 'pickerel']) {
  test(`bank life on ${plant} has an anchored call or an inverted leaf hold`, async t => {
    const reed = plant === 'cattail' || plant === 'papyrus';
    const scene = await bankScene(t, reed ? 'reedFrog' : 'glassFrog', null, 0, {}, plant);
    const held = new Set();
    for (let frame = 1; frame < 2100; frame++) {
      scene.update(frame / 30, 1 / 30, 1, 0);
      for (const a of scene.actors) {
        const g = a.stemClimb;
        if (!g) continue;
        if (reed && g.stage === 'look' && a.gesture?.name === 'call' && a.pitch > 1.4) return;
        if (g.stage === 'hang') {
          assert.ok(Math.abs(a.roll + Math.PI) < .02 && a.y < g.pad.y && a.y > .38);
          assert.ok(Math.hypot(a.x - a.oldX, a.y - a.oldY, a.z - a.oldZ) < .012);
          held.add(a);
        }
        if (held.has(a) && g.stage === 'down') return;
      }
    }
    assert.fail('missing call or return to stem');
  });
}

for (const [id, type, depth] of [['waterSkink', 'stepping', 56], ['waterDragon', 'wetShelf', 55], ['waterDragon', 'rootBridge', 53]]) {
  test(`bank life on ${type} ends with a continuous dive by ${id}`, async t => {
    const scene = await bankScene(t, id, type, depth);
    const perched = scene.actors.find(a => a.onSupport && a.support.piece === type);
    assert.ok(perched);
    let warm = false, airborne = false;
    for (let frame = 1; frame <= 600; frame++) {
      scene.update(frame / 30, 1 / 30, 1, 0);
      const a = perched;
      assert.ok(Math.hypot(a.x - a.oldX, a.y - a.oldY, a.z - a.oldZ) < .2);
      if (a.onSupport && a.restFor === 'bask') warm = true;
      if (warm && a.drop && a.pitch < -.25) airborne = true;
      if (airborne && a.splashAt && !a.onSupport && a.immersion > .8 && a.velocity > .08) return;
    }
    assert.fail('missing bask, dive or swim');
  });
}

for (const [id, type, depth] of [['spottedSalamander', 'wetLog', 57], ['crocSkink', 'mudHollow', 56], ['crocSkink', 'mangrove', 60]]) {
  test(`bank life under ${type} starts in shelter and resumes outside`, async t => {
    const scene = await bankScene(t, id, type, depth);
    const a = scene.actors.find(b => b.refuge?.name === type);
    assert.ok(a);
    const { x, z } = a;
    for (let frame = 1; frame <= 580; frame++) {
      if (frame === 90) scene.setWeather(1);
      scene.update(frame / 30, 1 / 30, 1, 0);
      if (frame === 80) assert.equal(a.restFor, 'den');
      if (frame === 100) assert.equal(a.intent === 'emerge', id === 'spottedSalamander');
      if (frame > 100 && !a.refuge && Math.hypot(a.x - x, a.z - z) > .6) return;
    }
    assert.fail('no exit from shelter');
  });
}

for (const [id, prey] of [['leopardFrog', { scarletDarter: 4, demoiselle: 3 }], ['marshFrog', {}], ['ribbonSnake', { marshFrog: 4, ricefish: 6 }]]) {
  test(`bank life for ${id} includes shore hunting or a full leap into the water`, async t => {
    const scene = await bankScene(t, id, null, 0, prey);
    const count = scene.actors.length, leaping = new Map();
    let splash = false, hunt = false;
    for (let frame = 1; frame < 1600; frame++) {
      scene.update(frame / 30, 1 / 30, 1, 0);
      for (const a of scene.actors) {
        if (a.info.id !== id) continue;
        if (a.leapArc?.bank && !leaping.has(a)) leaping.set(a, { x: a.x, z: a.z });
        if (a.splashAt && leaping.has(a) && a.floor < .33) {
          const start = leaping.get(a);
          if (Math.hypot(a.x - start.x, a.z - start.z) > (id === 'leopardFrog' ? 3 : 2)) splash = true;
        }
        if (a.huntTarget) {
          if (id === 'leopardFrog') assert.ok(a.huntTarget.onSupport && a.huntTarget.info.form === 'dragonfly');
          else assert.ok(a.huntTarget.info.group === 'fish' || a.huntTarget.info.form === 'frog');
          hunt = true;
        }
      }
      if ((hunt || id === 'marshFrog') && (splash || id === 'ribbonSnake')) break;
    }
    assert.equal(scene.actors.length, count);
    if (id !== 'marshFrog') assert.ok(hunt);
    if (id !== 'ribbonSnake') assert.ok(splash);
  });
}

for (const id of ['alpineNewt', 'paddletail', 'ribbedNewt']) {
  test(`bank life for ${id} follows the column, current or stones`, async t => {
    const scene = await bankScene(t, id, id === 'alpineNewt' ? null : id === 'paddletail' ? 'spring' : 'riverStones', 31);
    const gulped = new Set(), holding = new Map();
    for (let frame = 1; frame <= 2400; frame++) {
      scene.update(frame / 30, 1 / 30, 1, 0);
      for (const a of scene.actors) {
        if (id === 'alpineNewt') {
          if (a.breathing === 'gulp' && a.level >= .98 && a.pitch > .15) gulped.add(a);
          if (gulped.has(a) && a.breathing === 'down' && a.level < .85) return;
        }
        if (id === 'ribbedNewt' && a.settled > .9 && a.restFor === 'stone' && a.level < .05) return;
        if (a.station && a.rest > .4 && a.pickYaw !== undefined && Math.cos(a.pickYaw - a.heading) > .8) {
          const point = holding.get(a) ?? { frame, x: a.x, z: a.z, beat: a.beat };
          holding.set(a, point);
          if (frame - point.frame >= 25 && a.beat > point.beat && Math.hypot(a.x - point.x, a.z - point.z) < .15) return;
        } else holding.delete(a);
      }
    }
    assert.fail('no complete newt behaviour');
  });
}

for (const id of ['grassSnake', 'belliedToad']) {
  test(`bank life for ${id} includes a reversible touch response`, async t => {
    const scene = await bankScene(t, id);
    for (let i = 1; i < 100; i++) scene.update(i / 30, 1 / 30, 1, 0);
    const a = scene.actors.find(b => b.visible && !b.onSupport && b.immersion > .6);
    assert.ok(a);
    scene.attract(a.x, a.z);
    let peak = 0;
    for (let i = 100; i < 320; i++) {
      scene.update(i / 30, 1 / 30, 1, 0);
      peak = Math.max(peak, Math.abs(a.roll));
    }
    assert.ok(peak > (id === 'grassSnake' ? 2.8 : 1.45));
    assert.ok(Math.abs(a.roll) < .5);
  });
}

test('frogs land on lily and lotus pads, share them with beetles and return to water', async t => {
  for (const plant of ['waterlily','lotus']) {
    const fauna=await habitat(t,'paludarium',{marshFrog:5,leopardFrog:4,reedBeetle:4},false,
      {plant,plants:85,rocks:0,decorations:[]},'eco');
    let frog;
    for(let i=1;i<=2400;i++) {
      fauna.update(i/30,1/30,1,0);
      const pads=fauna.actors.map(a=>a.buzz?.pad).filter(Boolean);
      assert.equal(new Set(pads).size,pads.length);
      if(!frog) {
        frog=fauna.actors.find(a=>a.buzz?.frog && a.buzz.u===1 && a.buzz.pad);
        if(!frog) continue;
        assert.ok(Math.abs(frog.base+frog.sole-frog.buzz.pad.top)<.001);
        fauna.attract(frog.x,frog.z);
      } else if(!frog.buzz) break;
    }
    assert.ok(frog && !frog.buzz && frog.floor<.38,plant);
  }
});

test('kingfishers choose exposed furniture and leave submerged perches to swimmers', async t => {
  const arch=await habitat(t,'paludarium',{riverKingfisher:6},false,{plants:20,rocks:45,decorations:[]},'eco');
  const visitor=arch.actors.find(a=>a.onSupport && a.support?.piece==='rootArch');
  assert.ok(visitor && visitor.support.points.every(p=>p.y>.38));
  for (const type of ['stumpIsland','riverStones','mangrove','rootBridge','wetLog']) {
    for (const depth of [31,57]) {
      const fauna=await habitat(t,'paludarium',{riverKingfisher:4},false,
        {plants:40,rocks:0,decorations:[{type,x:0,depth,size:125,rotation:16}]},'eco');
      const perched=fauna.actors.filter(a=>a.visible && a.onSupport && a.support?.piece===type);
      assert.equal(perched.length>0,depth===57,type+' at '+depth);
      for(const a of perched) assert.ok(a.base+a.sole>=.38);
    }
  }
});

test('painted turtles bask on cypress roots and river stones and slip off when touched', async t => {
  for(const type of ['stumpIsland','riverStones']) {
    const fauna=await habitat(t,'paludarium',{paintedTurtle:5},false,
      {plants:45,rocks:0,decorations:[{type,x:0,depth:53,size:125,rotation:16}]},'eco');
    let turt,frame=0;
    const tick=()=>fauna.update(++frame/30,1/30,1,0);
    while(frame<2550 && !turt) {
      tick();
      turt=fauna.actors.find(a=>a.shelf?.path.piece===type && a.shelf.stage==='hold');
    }
    assert.ok(turt,type);
    assert.ok(turt.base+turt.sole>=.38);
    const path=turt.shelf.path;
    fauna.attract(turt.x,turt.z);
    const end=frame+330;
    while(frame<end && turt.shelf) tick();
    assert.ok(!turt.shelf && turt.base<.38);
    assert.equal(path.basking||0,fauna.actors.filter(a=>a.shelf?.path===path).length);
  }
});

test('wagtails fly from the bank to exposed wood and give the branch up on return', async t => {
  const fauna=await habitat(t,'paludarium',{yellowWagtail:6},false,
    {plants:45,rocks:0,decorations:[{type:'rootBridge',x:0,depth:60,size:120,rotation:16}]},'eco');
  let perch, bird;
  for(let i=1;i<=1800;i++) {
    fauna.update(i/30,1/30,1,0);
    if(!bird) {
      bird=fauna.actors.find(a=>a.buzz?.pad?.piece==='rootBridge' && a.buzz.u===1);
      if(!bird) continue;
      perch=bird.buzz.pad.path;
      assert.ok(perch.taken && Math.abs(bird.base+bird.sole-perch.center.y)<.001);
    } else if(!bird.buzz) {
      assert.ok(!perch.taken || fauna.actors.some(a=>a!==bird && a.buzz?.pad?.path===perch));
      return;
    }
  }
  assert.fail('no complete flight');
});

for (const [id, type] of [['amano', 'wetLog'], ['amano', 'riverStones'], ['muskTurtle', 'wetLog'], ['paintedTurtle', 'wetLog']]) {
  test(`${id} makes contact with ${type} and returns to open water`, async (t) => {
    const painted = id === 'paintedTurtle', shrimp = id === 'amano';
    const scene = await habitat(t, 'paludarium', { [id]: 5 }, false, {
      plants: 60, rocks: 0, decorations: [{ type, x: 0, depth: painted ? 52 : 31, size: 100 }],
    });
    const { sampleHabitatSupport } = await import('../src/renderer/habitat-supports.mjs');
    let held = 0, touched, onLog, walked = 0;
    for (let frame = 1; frame < 3000; frame++) {
      scene.update(frame / 30, 1 / 30, 1, 0);
      if (touched && !touched.shelf) {
        assert.ok(!onLog.basking || scene.actors.some(b => b.shelf?.path === onLog));
        if (id === 'muskTurtle') assert.ok(walked > .65, 'walks along the submerged log');
        if (shrimp) assert.equal(onLog.taken, false);
        return;
      }
      const basking = [];
      for (const a of scene.actors) {
        const g = a.shelf;
        if (!g) continue;
        assert.ok(Number.isFinite(a.beat));
        assert.ok(Math.hypot(a.x - a.oldX, a.y - a.oldY, a.z - a.oldZ) < .24, 'smooth approach and exit');
        if (!['walk', 'hold'].includes(g.stage)) continue;
        const p = sampleHabitatSupport(g.path, g.t, g.path.center.clone());
        assert.equal(g.path.piece, type);
        assert.ok(Math.hypot(a.x - p.x, a.z - p.z, a.base + a.sole - p.y) < .01, 'feet on the sampled surface');
        if (g.stage === 'walk') walked += Math.hypot(a.x - a.oldX, a.z - a.oldZ);
        if (g.stage === 'hold' && (!shrimp || a.fold < -.9)) basking.push(a);
      }
      if (touched || basking.length < (painted ? 2 : 1)) continue;
      if (painted) {
        const [a, b] = basking;
        assert.equal(a.shelf.path, b.shelf.path);
        assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > .95 * (a.halfX + b.halfX));
      }
      if (++held === 12) {
        touched = basking[0];
        onLog = touched.shelf.path;
        scene.attract(touched.x, touched.z);
        assert.equal(touched.shelf.quick, true);
      }
    }
    assert.fail('no complete boarding and exit sequence');
  });
}

test('spotted turtles visit the planted margin without Smart behaviour', async (t) => {
  const scene = await habitat(t, 'paludarium', { spottedTurtle: 5 }, false, { plants: 60, rocks: 0 });
  for (let frame = 1; frame <= 1200; frame++) {
    scene.update(frame / 30, 1 / 30, 1, 0);
    if (scene.actors.some(a => a.intent === 'margin' && Math.hypot(a.goalX - a.x, a.goalZ - a.z) < .9)) return;
  }
  assert.fail('no turtle reached the reed margin');
});

for (const rocks of [0, 45]) {
  test(`bank birds hunt from the air, shore and wood (rocks ${rocks})`, async (t) => {
    const { HABITAT_WATER_LEVEL: water } = await import('../src/renderer/habitat-scenery.mjs');
    const scene = await habitat(t, 'paludarium', {
      yellowWagtail: 3, riverKingfisher: 2, greenHeron: 4, egret: 3, ricefish: 9, wetlandFirefly: 4, peacock: 3,
    }, true, { plants: 20, rocks, decorations: [
      { type: 'rootBridge', x: 0, depth: 54, size: 100 }, { type: 'wetLog', x: -47, depth: 57, size: 100 },
    ] });
    const dives = new Map(), waiting = new Map(), probing = new Set(), observed = new Set();
    for (let frame = 1; frame <= 1050; frame++) {
      scene.update(frame / 30, 1 / 30, 1, 0);
      for (const a of scene.actors) {
        if (!a.visible || a.info.group !== 'birds') continue;
        if (a.info.id === 'riverKingfisher') {
          if (a.plunge) {
            assert.ok(Math.hypot(a.x - a.oldX, a.y - a.oldY, a.z - a.oldZ) < .20);
            if (!a.plunge.back) dives.set(a, a.support);
            if (a.plunge.back && a.y < water + .3 && a.carryFish) observed.add('catch');
          }
          if (a.carryFish) {
            assert.equal(a.actions.getX(a.index), 37);
            assert.notEqual(a.gesture?.name, 'preen');
          }
          if (a.onSupport && a.carryFish && a.pitch < -.4 && a.fold > .9) {
            assert.equal(a.support, dives.get(a));
            observed.add('tap');
          }
          if (a.onSupport && !a.carryFish && dives.has(a)) {
            assert.equal(a.actions.getX(a.index), 36);
            observed.add('release');
          }
        }
        if (a.info.id === 'greenHeron' && a.onSupport && a.support.kind === 'wood') {
          if (a.strikeAt && !waiting.has(a)) waiting.set(a, frame);
          if (a.gesture?.name === 'strike' && frame - waiting.get(a) > 45) observed.add('heron');
        }
        if (a.info.id === 'egret') {
          if (a.gesture?.name === 'probe' && a.floor < water) probing.add(a);
          if (probing.has(a) && a.gesture?.name === 'strike') observed.add('egret');
          if (a.gesture?.name === 'tuck') observed.add('tuck');
        }
        if (a.info.id === 'yellowWagtail' && a.intent === 'chase' && a.velocity > .25) observed.add('chase');
      }
    }
    const expected = rocks ? ['heron'] : ['catch', 'tap', 'release', 'egret', 'tuck', 'chase'];
    for (const event of expected) assert.ok(observed.has(event), event + ' missing from ' + [...observed].join(', '));
    assert.equal(scene.actors.filter(a => a.info.id === 'ricefish').length, 9);
  });
}

test('marsh climbers keep their feet on inclined stems and beetles return from lily pads', async (t) => {
  const scene = await habitat(t, 'paludarium', { reedBeetle: 5, amberSnail: 5, bandedSnail: 5 },
    true, { plant: 'waterlily', plants: 85, rocks: 0, decorations: [] });
  const travel = new Map(), pads = new Map(), returned = new Set();
  for (let frame = 1; frame <= 3600; frame++) {
    scene.setWeather(frame < 450 ? 1 : 0);
    scene.update(frame / 30, 1 / 30, 1, 0);
    const occupied = new Set();
    for (const a of scene.actors) {
      if (!a.visible) continue;
      const g = a.stemClimb;
      if (g && (g.stage === 'climb' || g.stage === 'down')) {
        assert.ok(g.slope > .1);
        assert.ok(Math.abs(a.z + a.sole - g.plane - g.slope * (a.base - g.ground)) < .01);
        assert.ok(Math.abs(a.pitch - Math.PI / 2 - Math.atan(g.slope)) < .01);
        const key = a.info.id + g.stage;
        travel.set(key, (travel.get(key) ?? 0) + Math.abs(a.base - a.oldBase));
      }
      const flight = a.buzz;
      if (flight?.pad) {
        assert.ok(!occupied.has(flight.pad));
        occupied.add(flight.pad);
        if (flight.u === 1) {
          assert.ok(Math.abs(a.y + a.sole - flight.pad.top) < .001);
          assert.equal(a.velocity, 0);
          pads.set(a, flight);
        }
      } else if (!flight && pads.has(a)) {
        const { x0, z0 } = pads.get(a);
        assert.ok(Math.hypot(a.x - x0, a.z - z0) < .05);
        returned.add(a);
        pads.delete(a);
      }
    }
  }
  assert.ok(returned.size);
  for (const id of ['amberSnail', 'reedBeetle']) {
    assert.ok(travel.get(id + 'climb') > .2 && travel.get(id + 'down') > .2, id);
  }
});

test('white-lipped snails emerge after rain and creep along exposed river stones', async (t) => {
  const { HABITAT_WATER_LEVEL: water } = await import('../src/renderer/habitat-scenery.mjs');
  const scene = await habitat(t, 'paludarium', { bandedSnail: 8 }, true, {
    plant: 'waterlily', plants: 85, rocks: 0, decorations: [
      { type: 'riverStones', x: 0, depth: 61, size: 100 }, { type: 'riverStones', x: -40, depth: 63, size: 100 },
    ],
  });
  const paths = new Map();
  for (let frame = 1; frame <= 1500; frame++) {
    scene.setWeather(frame < 450 ? 1 : 0);
    scene.update(frame / 30, 1 / 30, 1, 0);
    for (const a of scene.actors) {
      if (frame < 450) assert.equal(a.wetUntil, undefined);
      if (frame === 450) assert.ok(a.wetUntil > frame / 30);
      if (!(a.wetUntil > frame / 30) || !a.onSupport || a.support?.piece !== 'riverStones') continue;
      assert.ok(a.base + a.sole >= water);
      const distance = (paths.get(a) ?? 0) + Math.hypot(a.x - a.oldX, a.z - a.oldZ);
      if (distance > .25) return;
      paths.set(a, distance);
    }
  }
  assert.fail('no snail crossed the exposed stones');
});

for (const smart of [true, false]) {
  test(`bank crabs retreat, climb mangrove roots and return to land (Smart ${smart})`, async (t) => {
    const { HABITAT_WATER_LEVEL: water } = await import('../src/renderer/habitat-scenery.mjs');
    const scene = await habitat(t, 'paludarium', {
      redClawCrab: 5, vampireCrab: 5, fiddlerCrab: 3, egret: 3, greenHeron: 2,
    }, smart, { plants: 10, rocks: 0, decorations: [
      { type: 'mangrove', x: 0, depth: 60, size: 100 },
      { type: 'mudHollow', x: 49, depth: 65 },
    ] });
    const steps = new Set(), roots = new Set(), reached = new Set();
    // Let the crabs retry after dawn if a wading bird occupied the approach at dusk.
    for (let frame = 1; frame <= 3900; frame++) {
      scene.update(frame / 30, 1 / 30, frame < 1300 || frame >= 2600 ? 1 : 0, 0);
      for (const a of scene.actors) {
        if (!a.visible || a.info.form !== 'crab') continue;
        assert.equal(a.facingOffset, Math.PI / 2);
        if (a.velocity > .1) steps.add(a.info.id);
        if (a.info.id === 'redClawCrab') {
          if (a.onSupport && a.support?.piece === 'mangrove') {
            assert.equal(a.support.kind, 'wood');
            assert.ok(a.base + a.sole >= water - a.wadeDepth);
            if (a.velocity > .04) {
              roots.add(a);
              if (a.mountedAt > 0) reached.add('ascent');
            }
          } else if (roots.has(a) && !a.onSupport && a.climbOffset <= .05) reached.add('descent');
        }
        if (a.info.id === 'vampireCrab' && a.rest > 0) {
          if (a.restFor === 'shallows' && a.floor < water && a.floor >= water - a.wadeDepth) reached.add('shallows');
          // Only count a return, never the resident's initial stay in the hollow.
          if (a.restFor === 'den' && !a.refuge) reached.add('den');
        }
        if (a.info.id === 'fiddlerCrab' && a.gesture?.name === 'wave') reached.add('wave');
      }
      if (frame >= 2600 && reached.has('ascent') && reached.has('descent') && (smart || reached.has('den'))) break;
    }
    assert.equal(steps.size, 3);
    for (const event of ['ascent', 'descent', 'shallows', 'wave']) assert.ok(reached.has(event), event);
    if (!smart) assert.ok(reached.has('den'));
  });
}

test('vampire crabs do not flee from other crabs of the same size', async (t) => {
  const scene = await habitat(t, 'paludarium', { vampireCrab: 4 }, true, { plants: 0, rocks: 0, decorations: [] });
  for (let frame = 1; frame <= 360; frame++) {
    scene.update(frame / 30, 1 / 30, 1, 0);
    for (const a of scene.actors) assert.notEqual(a.intent, 'shallows');
  }
});

for (const smart of [true, false]) {
  test(`danios circle, forktails face off and rasboras turn through horsetail (Smart ${smart})`, async (t) => {
    const scene = await habitat(t, 'paludarium', { pearlDanio: 8, rainbowfish: 8, mosquitoRasbora: 10 },
      smart, { plant: 'horsetail', plants: 85, rocks: 10, decorations: [] });
    const tracks = new Map(), complete = new Set();
    for (let frame = 1; frame <= 30 * 90; frame++) {
      scene.update(frame / 30, 1 / 30, 1, 0);
      for (const a of scene.actors) {
        if (a.lastGap && Math.hypot(a.x - a.lastGap.x, a.z - a.lastGap.z) < .78) {
          const close = scene.actors.filter(b => b.schoolLead === a && Math.hypot(a.x - b.x, a.z - b.z) < 3);
          if (close.length >= 3) complete.add('school');
        }
        const b = a.rival;
        if (!b || a.displaySide < 0) continue;
        assert.equal(b.rival, a);
        assert.equal(a.info.id, b.info.id);
        const angle = Math.atan2(a.z - b.z, a.x - b.x);
        const track = tracks.get(a.display) ?? { a, b, angle, turn: 0, facing: 0 };
        const delta = angle - track.angle;
        track.turn += Math.atan2(Math.sin(delta), Math.cos(delta));
        track.angle = angle;
        if (a.info.id === 'rainbowfish' && Math.cos(a.heading + angle) < -.85 && Math.cos(b.heading + angle) > .85
          && a.actions.getZ(a.index) > .76 && b.actions.getZ(b.index) > .76) {
          if (++track.facing >= 15) complete.add('fins');
        } else track.facing = 0;
        tracks.set(a.display, track);
      }
      for (const [pair, track] of tracks) {
        if (track.a.display === pair) continue;
        if (track.a.info.id === 'pearlDanio' && track.turn >= 2 * Math.PI && !track.b.rival) complete.add('circle');
        tracks.delete(pair);
      }
      if (complete.size === 3) return;
    }
    assert.deepEqual(complete, new Set(['school', 'fins', 'circle']));
  });
}

test('a meal interrupts the display for both participants', async (t) => {
  const { HABITAT_WATER_LEVEL: water } = await import('../src/renderer/habitat-scenery.mjs');
  const scene = await habitat(t, 'paludarium', { rainbowfish: 8 }, true, { plants: 0, rocks: 0, decorations: [] });
  for (let frame = 1; frame <= 1800; frame++) {
    scene.update(frame / 30, 1 / 30, 1, 0);
    const a = scene.actors.find(fish => fish.rival);
    if (!a) continue;
    const b = a.rival;
    assert.ok(scene.food.drop(a.x, a.z, water, 'flakes', 2));
    for (let i = 1; i <= 20; i++) scene.update((frame + i) / 30, 1 / 30, 1, 0);
    assert.ok(!a.rival && !b.rival);
    assert.ok(a.meal || b.meal);
    return;
  }
  assert.fail('no pair formed');
});

test('medaka take flakes at the surface and leave sinking wafers alone', async (t) => {
  const { HABITAT_WATER_LEVEL: water } = await import('../src/renderer/habitat-scenery.mjs');
  const scene = await habitat(t, 'paludarium', { ricefish: 5 }, true, { plants: 0, rocks: 0, decorations: [] });
  const a = scene.actors.find(fish => fish.visible);
  const drop = type => scene.food.drop(a.x + .6 * a.cos, a.z - .6 * a.sin, water, type, 1);
  assert.ok(drop('wafers'));
  const wafers = [...scene.food.particles];
  let flakes;
  for (let frame = 1; frame <= 240; frame++) {
    if (frame === 30) {
      assert.ok(drop('flakes'));
      flakes = scene.food.particles.filter(p => p.type === 'flakes');
    }
    scene.update(frame / 30, 1 / 30, 1, 0);
    for (const fish of scene.actors) {
      if (fish.meal) assert.equal(fish.meal.type, 'flakes');
    }
  }
  assert.ok(wafers.every(p => !p.eaten));
  assert.ok(flakes.some(p => p.eaten && p.y === water));
  assert.ok(flakes.some(p => !p.eaten && p.y < water - .5));
});

test('lyretails break the surface, clear the water and land smoothly between long pauses', async (t) => {
  const { HABITAT_WATER_LEVEL: water } = await import('../src/renderer/habitat-scenery.mjs');
  const scene = await habitat(t, 'paludarium', { killifish: 5 }, true, { plants: 0, rocks: 0, decorations: [] });
  const jumps = new Map(), cleared = new Set(), landed = new Set();
  for (let frame = 1; frame <= 30 * 120; frame++) {
    scene.update(frame / 30, 1 / 30, 1, 0);
    for (const a of scene.actors) {
      if (!a.visible) continue;
      assert.ok(Math.abs(a.y - a.oldY) < .2);
      if (a.breach) {
        const previous = jumps.get(a);
        if (previous !== undefined && previous !== a.breach.start) assert.ok(a.breach.start - previous >= 55);
        jumps.set(a, a.breach.start);
        if (a.y + a.minY > water) cleared.add(a);
      } else if (cleared.has(a) && a.y + a.maxY < water) landed.add(a);
    }
  }
  assert.ok(landed.size >= 2);
});

test('a loach comes to rest at the submerged edge it chose on the placed stones', async (t) => {
  const scene = await habitat(t, 'paludarium', { stoneLoach: 5 }, true, {
    plants: 0, rocks: 0, decorations: [{ type: 'riverStones', x: 0, depth: 31 }],
  });
  const visits = new Map();
  for (let frame = 1; frame <= 30 * 120; frame++) {
    scene.update(frame / 30, 1 / 30, 1, 0);
    for (const a of scene.actors) {
      if (a.visit?.piece?.name === 'riverStones') visits.set(a, a.visit);
      const site = visits.get(a);
      if (!site || a.restFor !== 'stone' || a.settled < .99 || Math.hypot(a.x - site.x, a.z - site.z) > .3) continue;
      assert.ok(a.level < .05 && a.velocity < .12);
      assert.ok(a.shownSpread > .85);
      return;
    }
  }
  assert.fail('no loach settled on its pectorals beside the placed stones');
});

test('a panda cory pauses nose up for air before diving and rooting again', async (t) => {
  const { HABITAT_WATER_LEVEL: water } = await import('../src/renderer/habitat-scenery.mjs');
  const scene = await habitat(t, 'paludarium', { pandaCory: 5 }, true);
  const rooted = new Set(), gulp = new Map(), dived = new Set();
  for (let frame = 1; frame <= 30 * 90; frame++) {
    scene.update(frame / 30, 1 / 30, 1, 0);
    for (const a of scene.actors) {
      if (a.rooting > .95) {
        if (dived.has(a)) return;
        rooted.add(a);
      }
      if (!rooted.has(a)) continue;
      if (a.breathing === 'gulp') {
        assert.ok(a.level >= .97 && a.rooting === 0);
        const snout = a.y + a.scale * (.491 * Math.sin(a.pitch) + .176 * Math.cos(a.pitch));
        if (a.pitch > .2 && snout >= water) gulp.set(a, (gulp.get(a) ?? 0) + 1);
      }
      if (a.breathing === 'down' && a.level < .5 && gulp.get(a) >= 4) dived.add(a);
    }
  }
  assert.fail('no complete bottom-to-surface round trip');
});

for (const smart of [true, false]) {
  test(`paludarium insects land on separate reed tips, hunt and open their wings (Smart ${smart})`, async (t) => {
    const scene = await habitat(t, 'paludarium', {
      emperorDragonfly: 3, demoiselle: 3, scarletDarter: 3, peacock: 3, wetlandFirefly: 4,
    }, smart);
    const lastTip = new Map(), landed = new Set(), observed = new Set();
    let patrol = 0, perched = 0;
    for (let frame = 1; frame <= 3600; frame++) {
      scene.update(frame / 30, 1 / 30, 1, 0);
      const tips = new Set();
      for (const a of scene.actors) {
        if (!a.visible) continue;
        const { id } = a.info;
        if (a.support?.reed) {
          assert.ok(!tips.has(a.support.reed), 'two insects claimed the same tip');
          tips.add(a.support.reed);
        }
        if (id === 'emperorDragonfly') {
          if (a.onSupport) perched++;
          else patrol++;
        }
        if (!a.onSupport) {
          landed.delete(a);
          if (a.intent === 'intercept') observed.add(id + ':hunt');
          if (a.wingPower < .35) observed.add(id + ':glide');
          continue;
        }
        if (a.fold < .99 || a.departing) continue;
        if (a.info.form === 'dragonfly') {
          const reed = a.support.reed;
          assert.ok(reed);
          if (Math.hypot(a.x - reed.x, a.z - reed.z, a.base + a.sole - reed.top) < .02) observed.add(id + ':contact');
          if (!landed.has(a) && lastTip.get(a) === reed) observed.add(id + ':return');
          lastTip.set(a, reed);
          landed.add(a);
        }
        const fold = a.actions.getZ(a.index);
        if (fold < .3) observed.add(id + ':spread');
        if (fold > .95) observed.add(id + ':fold');
      }
    }
    assert.ok(patrol > 6 * perched);
    for (const event of ['emperorDragonfly:hunt', 'emperorDragonfly:contact', 'demoiselle:contact',
      'demoiselle:spread', 'demoiselle:fold', 'scarletDarter:hunt', 'scarletDarter:return',
      'scarletDarter:contact', 'peacock:spread', 'peacock:fold', 'peacock:glide', 'wetlandFirefly:fold']) {
      assert.ok(observed.has(event), event);
    }
  });
}

test('a settled peacock butterfly flashes its eyespots at a touch without lifting its feet', async (t) => {
  const scene = await habitat(t, 'paludarium', { peacock: 5 }, true);
  let time = 0;
  const step = () => scene.update(time += 1 / 30, 1 / 30, 1, 0);
  for (let frame = 0; frame < 3600; frame++) {
    step();
    const a = scene.actors.find(a => a.onSupport && !a.departing && a.fold > .99
      && a.supportWait > .6 && a.actions.getZ(a.index) > .95 && time - a.landedAt > 2.6);
    if (!a) continue;
    const {x, z} = a;
    scene.attract(x, z);
    for (let n = 0; n < 6; n++) step();
    assert.ok(a.actions.getZ(a.index) < .15);
    assert.ok(a.onSupport && Math.hypot(x - a.x, z - a.z) < .03);
    return;
  }
  assert.fail('no butterfly folded its wings on a leaf');
});

test('a wetland firefly dips then climbs through a flash above the open channel', async (t) => {
  const scene = await habitat(t, 'paludarium', { wetlandFirefly: 5 }, true, { plants: 0, rocks: 0, decorations: [] });
  const { HABITAT_WATER_LEVEL: water } = await import('../src/renderer/habitat-scenery.mjs');
  const positions = new Map();
  for (let frame = 1; frame <= 1500; frame++) {
    scene.update(frame / 30, 1 / 30, 0, 1);
    for (const a of scene.actors) {
      if (!a.visible || Math.abs(a.z) > 2 || a.base > water + 1.4) { positions.delete(a); continue; }
      const path = positions.get(a) ?? [];
      positions.set(a, path);
      path.push({ y: a.base, pulse: a.lightSource.pulse });
      if (path.length > 36) path.shift();
      if (path.length === 36 && path[0].y > path[15].y + .1 && a.base > path[15].y + .15
        && path[15].pulse > .8 && path[27].pulse > .8 && path[0].pulse < .4) return;
    }
  }
  assert.fail('no low illuminated hook over the water');
});

for (const [type, id] of [['shellBank', 'beeShrimp'], ['riverStones', 'amano'], ['wetLog', 'amano']]) {
  test(`${id} settles facing the underwater edge of ${type} before picking`, async (t) => {
    const scene = await habitat(t, 'paludarium', { [id]: 5 }, true, {
      plants: 0, rocks: 0, decorations: [{ type, x: 0, depth: 31 }],
    });
    const z = 5.5 - 31 * .174;
    const picking = new Map();
    for (let frame = 1; frame <= 30 * 90; frame++) {
      scene.update(frame / 30, 1 / 30, 1, 0);
      for (const a of scene.actors) {
        if (a.pickYaw === undefined || a.fold > -.9 || a.restFor !== 'haunt') {
          picking.delete(a);
          continue;
        }
        assert.ok(a.level < .025);
        assert.ok(Math.cos(a.heading - Math.atan2(a.z - z, -a.x)) > .85);
        const start = picking.get(a) ?? { x: a.x, z: a.z, frame };
        picking.set(a, start);
        assert.ok(Math.hypot(a.x - start.x, a.z - start.z) < .06, 'planted while feeding');
        if (frame - start.frame >= 24) return;
      }
    }
    assert.fail('no sustained feeding stop at ' + type);
  });
}

test('both shrimp pick on the bed and a startled Amano kicks backwards before turning', async (t) => {
  const habitatScene = await habitat(t, 'paludarium', { amano: 3, beeShrimp: 3 }, true);
  const picking = new Set();
  let time = 0;
  const tick = () => habitatScene.update(time += 1 / 30, 1 / 30, .8, .2);
  // At 12 s the first Amano has a clear path behind it in the seeded channel.
  for (let frame = 0; frame < 360; frame++) {
    tick();
    for (const shrimp of habitatScene.actors) {
      if (shrimp.fold < -.95 && shrimp.visible && shrimp.rest > 0) {
        assert.ok(shrimp.level < .03);
        assert.ok(shrimp.velocity < .15);
        picking.add(shrimp.info.id);
      }
    }
  }
  assert.deepEqual(picking, new Set(['amano', 'beeShrimp']));
  const shrimp = habitatScene.actors.find(a => a.info.id === 'amano' && a.visible);
  const { x, z, cos, sin } = shrimp;
  habitatScene.attract(x + .15 * cos, z - .15 * sin);
  let flex = 0;
  for (let frame = 0; frame < 12; frame++) {
    tick();
    flex = Math.max(flex, shrimp.fold);
  }
  assert.ok(flex > .85, 'the tail fan folds under the abdomen');
  assert.ok((shrimp.x - x) * cos - (shrimp.z - z) * sin < -.35, 'the first stroke carries it backwards');
  for (let frame = 0; frame < 20; frame++) tick();
  assert.equal(shrimp.reversing, false);
  assert.equal(shrimp.fold, 0);
});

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

// In the default rainforest every perching bird comes in to a branch it can reach, gliding onto it with
// its wings and tail spread to brake, and sits where the panel sees it.
test('rainforest perching birds glide in to branches they can reach and sit in view', async (t) => {
  const forest = await habitat(t, 'rainforest', undefined, false);
  const perchers = new Set(['scarletMacaw', 'blueMacaw', 'eclectus', 'sunConure', 'toco', 'keelToucan', 'aracari', 'cotinga']);
  const birds = forest.actors.filter((a) => perchers.has(a.info.id));
  const landings = new Map(birds.map((a) => [a, 0])), was = new Map();
  let braking = 0;
  for (let i = 1; i <= 30 * 120; i++) {
    forest.update(i / 30, 1 / 30, .68, .3);
    for (const a of birds) {
      if (a.onSupport && !was.get(a)) landings.set(a, landings.get(a) + 1);
      was.set(a, a.onSupport);
      if (a.glide && !a.glide.leaving && a.flare > .5) braking++;
      if (a.onSupport && a.approach) assert.ok(Math.abs(a.x) < 17.5 && a.z > -16, `${a.info.id} sits in view`);
    }
  }
  assert.ok(birds.length >= 4);
  for (const [a, count] of landings) assert.ok(count >= 1, `${a.info.id} ${a.index} perched ${count} times in two minutes`);
  assert.ok(braking > 0, 'birds brake onto the branch with wings and tail spread');
});

// Needs build up and are met: a thirsty animal goes to drink at the water dish and its thirst falls. It is
// met by the rest at the dish itself, not by a pause on its way there; the dish stands against a stone, and
// the fennec goes round to its open side.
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
  const dish = scenery.nodes.find((node) => node.name === 'clayBowl');
  const size = new THREE.Box3().setFromObject(dish).getSize(new THREE.Vector3());
  fauna.update(1 / 30, 1 / 30, .8, .2);
  fox.thirst = .95;
  let time = 1 / 30, drank = false, where = Infinity, thirst = 0;
  for (let i = 2; i <= 30 * 120 && !drank; i++) {
    time = i / 30;
    fauna.update(time, 1 / 30, .8, .2);
    if (fox.restFor === 'drink' && fox.rest > 0) {
      drank = true; thirst = fox.thirst; where = Math.hypot(fox.x - dish.position.x, fox.z - dish.position.z);
    }
  }
  assert.ok(drank, 'the thirsty fennec goes to drink');
  assert.ok(where < Math.max(size.x, size.z) / 2 + fox.radius + .8, `it drinks at the dish (${where.toFixed(2)} m from its middle)`);
  assert.ok(thirst > .9, `its thirst was not met on the way (${thirst.toFixed(2)})`);
  for (let i = 1; i <= 30 * 4; i++) fauna.update(time + i / 30, 1 / 30, .8, .2);
  assert.ok(fox.thirst < .5, `its thirst is met (${fox.thirst.toFixed(2)})`);
});

// A millipede lies along the way it came: through a turn its tail channel carries the curvature of its path
// at its middle towards the inside of the turn, and the bend reaches its rear only as it walks on.
test('a millipede bends along its path through a turn', async (t) => {
  const fauna = await habitat(t, 'vivarium', { giantMillipede: 1, bumbleMillipede: 1 }, true);
  let turning = 0, inside = 0;
  for (let i = 1; i <= 30 * 90; i++) {
    fauna.update(i / 30, 1 / 30, 1, 0);
    for (const a of fauna.actors) {
      if (!a.visible) continue;
      const code = a.beats.getW(a.index) - 1000, lead = Math.floor((code + .5) / 32761), middle = Math.floor((code - lead * 32761 + .5) / 181);
      assert.ok(code >= 0 && lead <= 180 && middle <= 180, `${a.info.id} carries its trail (${code})`);
      if (Math.abs(a.trailBend) < 1 || a.gesture?.name === 'curl') continue;
      turning++;
      if ((lead - 90) * a.trailBend < 0) inside++;
    }
  }
  assert.ok(turning > 30, `the millipedes turn (${turning} frames)`);
  assert.ok(inside > turning * .9, `they bend towards the inside of the turn (${inside} of ${turning} frames)`);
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
  // A danio that is not answering a touch yet, chosen before the turtle is touched: that touch draws every
  // danio within 12 m to come and look, and whether one is left further off was chance.
  const danio = fauna.actors.find((a) => a.info.id === 'pearlDanio' && a.visible && a.touchX === null);
  // A turtle on the bank, touched beside it, heads back into the water.
  // One not hauling out onto its basking log, which it would go on doing wherever it was put.
  const turtle = fauna.actors.find((a) => a.info.id === 'paintedTurtle' && a.visible && !a.logClimb);
  turtle.x = 0; turtle.z = habitatChannelZ(0) - 3.4; turtle.immersion = 0; turtle.rest = 4;
  fauna.attract(turtle.x + .5, turtle.z);
  assert.ok(turtle.touchX !== null, 'it sets off for the water');
  assert.ok(Math.abs(turtle.touchZ - habitatChannelZ(turtle.touchX)) < 1.3, 'towards the open channel');
  // A danio touched right beside it swims off.
  time += 10; run(.2);
  fauna.attract(danio.x + .3, danio.z);
  assert.ok(danio.touchX !== null, 'the danio darts away');
});

// No animal climbs the front glass. The geckos and snails that once went up it climb tall stems instead,
// upright with their back to the viewer: a tokay gets on, climbs, looks about, turns round, comes down
// and gets off again, without a jump of position or a flick of attitude between two ticks. In the
// vivarium the geckos and snails keep off the glass too: nobody stands upright against it.
test('geckos and snails climb stems, never the front glass, and come down smoothly', async (t) => {
  const THREE = await import('../node_modules/three/build/three.module.js');
  const before = new THREE.Quaternion(), after = new THREE.Quaternion(), euler = new THREE.Euler();
  const forest = await habitat(t, 'rainforest', { tokay: 1 }, false);
  const gecko = forest.actors[0];
  const stages = new Set();
  let time = 0, step = 0, turn = 0, done = false;
  for (let i = 0; i < 160 * 30 && !done; i++) {
    time += 1 / 30; forest.update(time, 1 / 30, 1, 0);
    if (gecko.stemClimb) stages.add(gecko.stemClimb.stage);
    else { if (stages.has('off')) done = true; continue; }
    step = Math.max(step, Math.hypot(gecko.x - gecko.oldX, gecko.y - gecko.oldY, gecko.z - gecko.oldZ));
    before.setFromEuler(euler.set(gecko.oldRoll, gecko.oldYaw, gecko.oldPitch, 'YXZ'));
    after.setFromEuler(euler.set(gecko.roll, gecko.heading, gecko.pitch, 'YXZ'));
    turn = Math.max(turn, before.angleTo(after));
  }
  for (const stage of ['on', 'climb', 'look', 'round', 'down', 'off']) assert.ok(stages.has(stage), stage);
  assert.ok(done, 'it comes back to the ground');
  assert.ok(step < .05, `largest step ${step.toFixed(3)} m`);
  assert.ok(turn < .15, `largest turn ${turn.toFixed(3)} rad`);
  const vivarium = await habitat(t, 'vivarium', { dayGecko: 2, electricGecko: 1, crestedGecko: 1, leafGecko: 1, forestSnail: 1, cubanSnail: 2 }, false);
  let front = -Infinity;
  for (let i = 1; i <= 120 * 30; i++) {
    vivarium.update(i / 30, 1 / 30, 1, 0);
    for (const a of vivarium.actors) {
      if (!a.visible) continue;
      front = Math.max(front, a.z);
      if (!a.stemClimb && !a.onSupport && !a.bridge) assert.ok(Math.abs(a.pitch) < 1.2, `${a.info.id} stands upright off any stem (pitch ${a.pitch.toFixed(2)})`);
    }
  }
  assert.ok(front < 6.85, `nobody reaches the glass (front-most ${front.toFixed(2)} m)`);
});

// The golden silk spider hangs its web between tall furniture or plants of the rainforest and stays on
// it, walking out along the threads and back; a touch close by makes the web shiver.
test('a golden silk spider lives on its web and pumps it at a touch', async (t) => {
  const fauna = await habitat(t, 'rainforest', { goldenOrb: 1 }, false);
  const spider = fauna.actors[0];
  assert.ok(spider.web, 'a web is hung');
  const { site } = spider.web;
  let time = 0, farthest = 0, travelled = 0, stalled = 0;
  for (let i = 0; i < 90 * 30; i++) {
    time += 1 / 30; fauna.update(time, 1 / 30, 1, 0);
    farthest = Math.max(farthest, Math.hypot(spider.x - site.x, spider.base - site.y));
    travelled += Math.hypot(spider.x - spider.oldX, spider.y - spider.oldY);
    const end = spider.web.stage === 'out' ? spider.web.out : spider.web.stage === 'back' ? site : null;
    const arriving = end && Math.hypot(spider.x - end.x, spider.base - end.y) < .02;
    stalled = arriving && spider.velocity < .03 ? stalled + 1 : 0;
    assert.ok(stalled <= 3, 'it reaches the spoke end without stalling before the wrap or hub');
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
    time += 1 / 30;
    for (const s of stalkers) { s.lastX = s.x; s.lastZ = s.z; }
    fauna.update(time, 1 / 30, 1, 0);
    for (const s of stalkers) {
      if (s.intent === 'pounce' && s.lastIntent !== 'pounce') {
        pounces++;
        // The spot it dashes at lies short of the prey, within its three metres' reach, not past the prey
        // where the prey runs to.
        s.dash = { span: Math.hypot(s.goalX - s.x, s.goalZ - s.z), run: 0 };
        assert.ok(s.dash.span < 2.4, `${s.info.id} dashes ${s.dash.span.toFixed(2)} m`);
      }
      if (s.dash && s.intent === 'pounce') s.dash.run += Math.hypot(s.x - s.lastX, s.z - s.lastZ);
      // It runs there straight and pulls up, rather than coming round to it.
      else if (s.dash) { assert.ok(s.dash.run < s.dash.span * 1.3 + .2, `${s.info.id} runs ${s.dash.run.toFixed(2)} m to a spot ${s.dash.span.toFixed(2)} m off`); s.dash = null; }
      s.lastIntent = s.intent;
    }
    if (kite.stoop) drop = Math.max(drop, top - kite.base);
    else top = kite.base;
  }
  assert.ok(pounces >= 2, `${pounces} pounces`);
  assert.ok(drop > .8, `the kite comes down ${drop.toFixed(2)} m`);
});

// The acid stalker's hopper jinks aside as it springs; pulled up, it turns after it and rushes again, off
// the way of its first dash.
test('the acid stalker turns and rushes again after a hopper that jinks aside', async (t) => {
  const fauna = await habitat(t, 'alien', { acidStalker: 1, pulseHopper: 3, mossHopper: 2 }, false);
  const stalker = fauna.actors.find((a) => a.info.id === 'acidStalker');
  let time = 0, ended = -Infinity, way = 0, turned = 0, rushes = 0, intent = '';
  for (let i = 0; i < 400 * 30 && rushes < 2; i++) {
    time += 1 / 30; fauna.update(time, 1 / 30, 1, 0);
    if (intent === 'pounce' && stalker.intent !== 'pounce') { ended = time; way = stalker.heading; }
    if (stalker.intent === 'pounce' && intent !== 'pounce' && time - ended < 1.7) {
      rushes++;
      turned = Math.max(turned, Math.abs(Math.atan2(Math.sin(Math.atan2(stalker.z - stalker.goalZ, stalker.goalX - stalker.x) - way),
        Math.cos(Math.atan2(stalker.z - stalker.goalZ, stalker.goalX - stalker.x) - way))));
    }
    intent = stalker.intent;
  }
  assert.ok(rushes > 0, 'it rushes again');
  assert.ok(turned > .35, `the second rush leaves the way of the first by ${turned.toFixed(2)} rad`);
});

// Tree frogs climb a tall stem now and then, upright with their back to the viewer, and come down again;
// in the paludarium only the reeds rooted in the bed are stems, and from the top of one the painted reed
// frog may grip it and leap off instead of climbing down.
test('a reed frog climbs a stem and comes down smoothly', async (t) => {
  const fauna = await habitat(t, 'paludarium', { reedFrog: 2 }, false);
  const stages = new Set();
  let time = 0, step = 0;
  for (let i = 0; i < 240 * 30; i++) {
    time += 1 / 30; fauna.update(time, 1 / 30, 1, 0);
    for (const frog of fauna.actors) {
      if (!frog.stemClimb) continue;
      stages.add(frog.stemClimb.stage);
      assert.ok(frog.z < 6.85, 'on a stem, not the glass');
      step = Math.max(step, Math.hypot(frog.x - frog.oldX, frog.y - frog.oldY, frog.z - frog.oldZ));
    }
  }
  for (const stage of ['on', 'climb', 'look']) assert.ok(stages.has(stage), stage);
  assert.ok(stages.has('grip') || (stages.has('down') && stages.has('off')), `down the stem or off it with a leap (${[...stages]})`);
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
test('hunger persists through a partial meal and falls only while eating, with Smart off and on', async t => {
  for (const smart of [false,true]) {
    const fauna=await habitat(t,'terrarium',{starTortoise:5},smart,{plant:'grama',plants:75,rocks:10,decorations:[]},'eco');
    let frame=0;
    const tick=()=>fauna.update(++frame/30,1/30,1,0);
    tick();
    const herd=fauna.actors.filter(a=>a.visible && a.info.id==='starTortoise');
    assert.ok(herd.length);
    for (const a of herd) a.hunger=.8;
    tick();
    assert.ok(herd.every(a=>a.hungry),JSON.stringify(herd.map(a=>[a.hunger,a.hungry,a.restFor,a.intent])));
    assert.ok(herd.some(a=>a.hunger>.8));
    let partial=false,full=false;
    while (frame<2100 && !full) {
      tick();
      for (const a of herd) {
        if (a.hunger>.22 && a.hunger<.7) {
          assert.ok(a.hungry);
          partial=true;
        }
        if (a.hunger<.18 && !a.hungry) full=true;
      }
    }
    assert.ok(partial && full, 'feeding on actual plants, Smart '+smart);
  }
});

test('resident reacts to a passing lamp and a switch without responding to its own light or changing destination', async t => {
  const THREE=await import('../node_modules/three/build/three.module.js');
  const {movingHabitatLights,habitatLightResponse}=await import('../src/renderer/habitat-local-light.mjs');
  const fauna=await habitat(t,'terrarium',{starTortoise:2},false);
  const animal=fauna.actors.find(a=>a.visible && a.info.id==='starTortoise');
  const p=animal.renderPosition.clone();
  const source={position:p,visible:()=>true,power:2,radius:3,color:new THREE.Color()};
  const emit=movingHabitatLights(new THREE.Scene(),[source],1);
  const sense=habitatLightResponse([animal]);
  const original=animal.lightSource;
  animal.lightSource=source;
  sense(0,.1,1,emit(0,1));
  assert.equal(animal.lightStart,undefined);
  animal.lightSource=original;
  p.x+=6;
  sense(.3,.1,1,emit(.3,1));
  assert.equal(animal.lightStart,undefined);
  p.x-=6;
  const goal=[animal.goalX,animal.goalZ];
  sense(.6,.1,1,emit(.3,1));
  assert.ok(animal.lightStart>=.6);
  assert.deepEqual([animal.goalX,animal.goalZ],goal);
  fauna.update(1,.03,1,0);
  assert.ok(animal.gesture);
  sense(15,.1,1,emit(.3,1));
  assert.equal(animal.lightStart,undefined,'no repeated response under constant light');
  sense(15.1,.9,0,emit(.1,0));
  assert.ok(animal.lightStart>=15.1);
});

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

test('water and shelter contacts use visible triangles and follow edits', async t => {
  const { furnitureContact, offersOf, aquariumHosts } = await import('../src/renderer/habitat-offers.mjs');
  const THREE = await import('../node_modules/three/build/three.module.js');
  const scene = new THREE.Scene(), host = new THREE.Group();
  host.name = 'anemone';
  scene.add(host);
  assert.deepEqual(aquariumHosts(scene), [host]);
  assert.ok(offersOf('cleaner').includes('cleaningStation'));
  assert.ok(offersOf('anemone').includes('host'));
  let nodes;
  await habitat(t, 'vivarium', { blueDart: 2 }, false, { decorations: [
    { type: 'springBowl', x: -30, depth: 55, size: 130 },
    { type: 'limestoneCave', x: 30, depth: 55, size: 120 },
  ] }, 'eco', values => { nodes = values; });
  const [bowl, den] = nodes;
  const left = furnitureContact(bowl, 'water', -30, bowl.position.z);
  const right = furnitureContact(bowl, 'water', 30, bowl.position.z);
  assert.ok(left.x < bowl.position.x && right.x > bowl.position.x && left.y > bowl.position.y);
  const front = furnitureContact(den, 'den', 0, 0);
  assert.ok(front.z > den.position.z);
  den.rotation.y = Math.PI / 2;
  den.position.x += 3;
  den.scale.multiplyScalar(1.5);
  const turned = furnitureContact(den, 'den', 0, 0);
  assert.ok(turned.x > den.position.x && Math.abs(turned.z - den.position.z) < .001);
  assert.ok(Math.abs((front.z - den.position.z) * 1.5 - (turned.x - den.position.x)) < .01);
});

for (const plant of ['fanPalm', 'elephantEar', 'banana']) {
  test(`rainforest residents — ${plant} offers a reachable visit to the tapir`, async t => {
    const scene = await habitat(t, 'rainforest', { lowlandTapir: 4 }, false,
      { plant, plants: 90, rocks: 0, decorations: [] }, 'eco');
    const shower = plant !== 'banana';
    scene.setWeather(shower ? 1 : 0);
    const intent = shower ? 'shelter' : 'fallen fruit';
    const visitors = new Set();
    for (let frame = 1; frame <= 1800; frame++) {
      scene.update(frame / 30, 1 / 30, 1, 0);
      for (const a of scene.actors) {
        if (a.visit?.host?.species === plant && a.intent === intent) visitors.add(a);
        if (visitors.has(a) && a.restFor === intent && a.rest > 0) return;
      }
    }
    assert.fail(`${visitors.size} visitors but no arrival at ${plant}`);
  });
}

test('a diurnal animal keeps its shelter past the initial rest and wakes at dawn', async t => {
  const scene = await habitat(t, 'terrarium', { beardedDragon: 3 }, false,
    { decorations: [{ type: 'burrow', x: 0, depth: 55, size: 165 }] }, 'eco');
  let frame = 0;
  const step = day => scene.update(++frame / 30, 1 / 30, day, 1 - day);
  while (frame < 45) step(1);
  let sleeper;
  while (!sleeper && frame < 3000) {
    step(.05);
    sleeper = scene.actors.find(a => a.visible && !a.nightActive && a.refuge?.name === 'burrow' && a.rest > 0);
  }
  assert.ok(sleeper, 'reached the den');
  for (let i = 0; i < 420; i++) step(.05);
  assert.ok(sleeper.rest > 0 && sleeper.restFor === 'den' && sleeper.refuge);
  for (let i = 0; i < 60; i++) step(1);
  assert.ok(!sleeper.refuge);
});

// At dawn the day animals come out of their dens at once and the night animals go to theirs, even when
// they were heading somewhere else.
test('dawn wakes the bearded dragon and sends the leopard gecko to cover', async (t) => {
  const fauna = await habitat(t, 'terrarium', { leopardGecko: 2, beardedDragon: 2 }, false);
  let time = 0;
  const run = (seconds, day) => { for (let i = 0; i < seconds * 30; i++) { time += 1 / 30; fauna.update(time, 1 / 30, day, 0); } };
  run(30, .05);
  const dragon = fauna.actors.find((a) => a.info.id === 'beardedDragon'), gecko = fauna.actors.find((a) => a.info.id === 'leopardGecko');
  // The dragon is asleep in its den: a rest whose reason is the den.
  dragon.restFor = 'den'; dragon.rest = 10; gecko.nextFurniture = time + 60;
  run(1, 1);
  assert.ok(dragon.rest < 2, `the dragon wakes (${dragon.rest.toFixed(2)} s of rest left)`);
  assert.ok(gecko.nextFurniture < time + 2, 'the gecko may go to cover at once');
});

// Furniture answers the animals on it or in it: a gecko or a snail on the liana arch makes it sag, an animal
// crossing the leaf litter lifts the leaves. Each such contact reaches the scene.
test('animals on lianas and crossing litter report their contacts to the scenery', async (t) => {
  const THREE = await import('../node_modules/three/build/three.module.js');
  const { aquariumResources, seededRandom } = await import('../src/renderer/aquarium-materials.mjs');
  const { makeHabitatScenery, habitatChannelZ, HABITAT_WATER_LEVEL } = await import('../src/renderer/habitat-scenery.mjs');
  const { makeHabitatFauna } = await import('../src/renderer/habitat-fauna.mjs');
  const visibleWidth = (z) => (17.5 - z) * Math.tan(Math.PI / 10) * (2560 / 720);
  const run = (environment, stock, decorations, seconds, check) => {
    let value = normalizeAquarium({ environment });
    value = normalizeAquarium({ ...value, habitats: { ...value.habitats, [environment]: { ...value.habitats[environment], plantsOnly: false, stock,
      ...(decorations ? { decorations } : {}) } } });
    const settings = { ...value, ...activeHabitat(value) };
    const scene = new THREE.Scene(), resources = aquariumResources();
    t.after(() => { scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); }); resources.dispose(); });
    const scenery = makeHabitatScenery(scene, resources, { ...settings, plantDensity: settings.plants, rockDensity: settings.rocks }, visibleWidth);
    let fauna;
    const contacts = [];
    const onContact = (x, y, z) => { contacts.push({ x, z, on: fauna?.actors.find((a) => a.onSupport && Math.hypot(a.x - x, a.z - z) < .01)?.support?.piece }); scenery.contact(x, y, z); };
    fauna = makeHabitatFauna({ scene, resources, habitat: environment, stock: settings.stock, species: SPECIES[environment],
      width: visibleWidth(0), floorAt: scenery.floorAt, visibleWidth, decorations: scenery.nodes, staticObstacles: scenery.staticObstacles,
      smart: () => false, ecology: scenery.ecology, onContact, random: seededRandom(settings.seed ^ 82717), quality: 'eco',
      channelZ: habitatChannelZ, waterLevel: HABITAT_WATER_LEVEL });
    for (let i = 0; i < seconds * 30; i++) fauna.update((i + 1) / 30, 1 / 30, 1, 0);
    return check(contacts, scenery.nodes);
  };
  run('rainforest', { tokay: 2, treeSnail: 2, eyelashViper: 1, twigInsect: 2 }, [{ type: 'liana', x: 0, depth: 50, size: 130, rotation: 0 }], 150, (contacts) => {
    assert.ok(contacts.some((c) => c.on === 'liana'), 'a climber on the liana arch makes it sag');
  });
  run('vivarium', { fireSkink: 4, tigerSalamander: 3, redFoot: 2 }, [{ type: 'leafLitter', x: 0, depth: 45, size: 150, rotation: 0 }], 120, (contacts, nodes) => {
    const litter = new THREE.Box3().setFromObject(nodes.find((node) => node.name === 'leafLitter'));
    assert.ok(contacts.some((c) => c.x >= litter.min.x && c.x <= litter.max.x && c.z >= litter.min.z && c.z <= litter.max.z), 'an animal crossing the litter stirs it');
  });
});

// Monkeys hang from the liana arch by hands and feet, although its stretches are shorter than their body,
// and climb the steep monkey ladder from its foot.
test('monkeys climb onto the liana arch and up the monkey ladder', async (t) => {
  const THREE = await import('../node_modules/three/build/three.module.js');
  const { aquariumResources, seededRandom } = await import('../src/renderer/aquarium-materials.mjs');
  const { makeHabitatScenery } = await import('../src/renderer/habitat-scenery.mjs');
  const { makeHabitatFauna } = await import('../src/renderer/habitat-fauna.mjs');
  const visibleWidth = (z) => (17.5 - z) * Math.tan(Math.PI / 10) * (2560 / 720);
  let value = normalizeAquarium({ environment: 'rainforest' });
  value = normalizeAquarium({ ...value, habitats: { ...value.habitats, rainforest: { ...value.habitats.rainforest, plantsOnly: false,
    stock: { tamarin: 3, marmoset: 3, squirrelMonkey: 3 }, decorations: [{ type: 'liana', x: 0, depth: 50, size: 130, rotation: 0 },
      { type: 'monkeyLadder', x: -40, depth: 45, size: 125, rotation: 30 }] } } });
  const settings = { ...value, ...activeHabitat(value) };
  const scene = new THREE.Scene(), resources = aquariumResources();
  t.after(() => { scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); }); resources.dispose(); });
  const scenery = makeHabitatScenery(scene, resources, { ...settings, plantDensity: settings.plants, rockDensity: settings.rocks }, visibleWidth);
  const fauna = makeHabitatFauna({ scene, resources, habitat: 'rainforest', stock: settings.stock, species: SPECIES.rainforest, width: visibleWidth(0),
    floorAt: scenery.floorAt, visibleWidth, decorations: scenery.nodes, staticObstacles: scenery.staticObstacles, smart: () => false,
    ecology: scenery.ecology, onContact: scenery.contact, random: seededRandom(settings.seed ^ 82717), quality: 'eco' });
  let onLiana = 0, onLadder = 0, steepest = 0;
  for (let i = 0; i < 200 * 30; i++) {
    fauna.update((i + 1) / 30, 1 / 30, 1, 0);
    if (fauna.actors.some((a) => a.info.form === 'monkey' && a.onSupport && a.support?.piece === 'liana')) onLiana += 1 / 30;
    for (const a of fauna.actors) {
      if (a.info.form !== 'monkey' || !a.onSupport || a.support?.piece !== 'monkeyLadder') continue;
      onLadder += 1 / 30; steepest = Math.max(steepest, Math.abs(a.pitch));
    }
  }
  assert.ok(onLiana > 5, `monkeys spend ${onLiana.toFixed(1)} s on the liana`);
  assert.ok(onLadder > 5, `and ${onLadder.toFixed(1)} s on the monkey ladder`);
  assert.ok(steepest > .85, `climbing it steeply (pitch ${steepest.toFixed(2)})`);
});

// Every haunt, den and warm spot a species is given exists among the furniture of its own habitat.
test('species haunts, dens and warm spots name furniture of their own habitat', async () => {
  const { HAUNTS, DEN_TYPES, BASK_TYPES } = await import('../src/renderer/habitat-locomotion.mjs');
  const scenery = require('../src/shared/habitat-scenery.js');
  const home = (id) => Object.keys(SPECIES).find((habitat) => Object.values(SPECIES[habitat]).some((species) => species.id === id));
  for (const table of [HAUNTS, DEN_TYPES, BASK_TYPES]) {
    for (const [id, pieces] of Object.entries(table)) {
      const habitat = home(id);
      assert.ok(habitat, id);
      for (const piece of pieces) assert.ok(scenery[habitat].decorations[piece], `${id} in the ${habitat}: ${piece}`);
    }
  }
});

// A meteor flash over the alien planet stops the ground animals a moment and draws their display; every
// contact an animal sends the scenery carries its size.
test('alien animals answer a meteor flash, and contacts carry the animal size', async (t) => {
  const fauna = await habitat(t, 'alien', { shieldGrazer: 2, prismStrider: 2, pulseHopper: 2, lanternOrb: 1 }, false);
  let time = 0;
  for (let i = 0; i < 90; i++) { time += 1 / 30; fauna.update(time, 1 / 30, .2, 1); }
  fauna.meteor(0);
  fauna.meteor(1);
  const walkers = fauna.actors.filter((a) => a.visible && !a.flies && !a.onSupport);
  assert.ok(walkers.length > 0);
  for (const a of walkers) assert.ok(a.rest > .7 && a.socialPending, `${a.info.id} stops and answers the flash`);
  // The orb in the air carries on.
  assert.ok(!fauna.actors.find((a) => a.flies)?.socialPending);
});

test('contacts sent to the scenery carry the size of the animal', async () => {
  const { habitatLocomotion } = await import('../src/renderer/habitat-locomotion.mjs');
  const { seededRandom } = await import('../src/renderer/aquarium-materials.mjs');
  const sizes = [];
  const actors = [];
  const sim = habitatLocomotion({ actors, random: seededRandom(3), width: 12, visibleWidth: () => 12, habitat: 'terrarium',
    floorAt: () => 0, decorations: [], staticObstacles: [], onContact: (_x, _y, _z, size) => sizes.push(size) });
  const shape = { x: .45, z: .2, minY: 0, maxY: .3, reach: .5, parts: [] };
  for (const [id, scale] of [['leopardGecko', .8], ['desertTortoise', 1.6]]) {
    sim.start({ info: SPECIES.terrarium[Object.keys(SPECIES.terrarium).find((key) => SPECIES.terrarium[key].id === id)], movement: 'walk', x: 0, z: 0, heading: 0, scale, index: 0 }, shape);
  }
  for (let i = 0; i < 30 * 60; i++) sim.update(1 / 30, 1);
  assert.ok(sizes.length > 0 && sizes.every((size) => size === .8 || size === 1.6), `sizes ${[...new Set(sizes)].join(', ')}`);
});

// Every species stays within the vertex budget of each quality, and the geometry is kept once per species
// and quality.
test('every land species stays within the vertex budget of each quality', async () => {
  const { aquariumResources } = await import('../src/renderer/aquarium-materials.mjs');
  const { makeHabitatAnimalGeometry, VERTEX_BUDGET } = await import('../src/renderer/habitat-animal-geometry.mjs');
  const resources = aquariumResources();
  try {
    for (const quality of ['eco', 'balanced', 'high']) {
      for (const list of Object.values(SPECIES)) {
        for (const info of Object.values(list)) {
          const count = makeHabitatAnimalGeometry(resources, info, quality).attributes.position.count;
          assert.ok(count <= VERTEX_BUDGET[quality], `${info.id} at ${quality}: ${count} vertices`);
        }
      }
    }
  } finally { resources.dispose(); }
});

// At Eco the animals draw only their first, identifying mark layer; Balanced and High draw both.
test('the number of mark layers follows the quality', async (t) => {
  const THREE = await import('../node_modules/three/build/three.module.js');
  const { aquariumResources } = await import('../src/renderer/aquarium-materials.mjs');
  const { makeHabitatFauna } = await import('../src/renderer/habitat-fauna.mjs');
  const { MARK_LAYERS } = await import('../src/renderer/habitat-animal-surface.mjs');
  assert.deepEqual({ ...MARK_LAYERS }, { eco: 1, balanced: 2, high: 2 });
  for (const quality of ['eco', 'balanced', 'high']) {
    const scene = new THREE.Scene(), resources = aquariumResources();
    t.after(() => { scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); }); resources.dispose(); });
    const fauna = makeHabitatFauna({ scene, resources, habitat: 'terrarium', species: SPECIES.terrarium, stock: { leopardGecko: 1 },
      width: 9, floorAt: () => 0, quality, random: () => .5 });
    assert.equal(Boolean(fauna.meshes[0].material.defines.HABITAT_SINGLE_MARK), quality === 'eco', quality);
  }
});

// The stride follows each species' own legs: the long-legged zebra-tailed lizard steps further and more
// slowly than the whiptail of the same form, and either foot stays planted as the shader and the step
// cycle share the stride.
test('the stride follows the length of each species legs', async (t) => {
  const THREE = await import('../node_modules/three/build/three.module.js');
  const { aquariumResources } = await import('../src/renderer/aquarium-materials.mjs');
  const { makeHabitatFauna } = await import('../src/renderer/habitat-fauna.mjs');
  const scene = new THREE.Scene(), resources = aquariumResources();
  t.after(() => { scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); }); resources.dispose(); });
  const fauna = makeHabitatFauna({ scene, resources, habitat: 'terrarium', species: SPECIES.terrarium, stock: { zebraTail: 1, whiptail: 1 },
    width: 9, floorAt: () => 0, quality: 'eco', random: () => .5 });
  const zebra = fauna.actors.find((a) => a.info.id === 'zebraTail'), whiptail = fauna.actors.find((a) => a.info.id === 'whiptail');
  assert.ok(Math.abs(zebra.stride / whiptail.stride - 1.45) < 1e-9, `strides ${zebra.stride.toFixed(3)} and ${whiptail.stride.toFixed(3)}`);
});

// Parts that a gesture moves without the gait keep joint kind 0 and carry their hinge: the fiddler crab's
// big claw (waved), the flower mantis's forewings (opened to show the eyespots) and mammal ears (turned
// one at a time while the jackrabbit and the fennec listen). The red-eyed tree frog's flanks are blue
// with pale bars.
test('the fiddler crab waves its big claw, the flower mantis opens its wings and hares turn their ears', async () => {
  const { aquariumResources } = await import('../src/renderer/aquarium-materials.mjs');
  const { makeHabitatAnimalGeometry } = await import('../src/renderer/habitat-animal-geometry.mjs');
  const { SPECIES_GESTURES, GESTURE_KINDS } = await import('../src/renderer/habitat-gestures.mjs');
  const { liveryFor } = await import('../src/renderer/habitat-liveries.mjs');
  const { skinPatterns } = await import('../src/renderer/habitat-animal-surface.mjs');
  const resources = aquariumResources();
  const hinges = (info) => {
    const joints = makeHabitatAnimalGeometry(resources, info, 'balanced').attributes.habitatJoint;
    const found = new Set();
    for (let index = 0; index < joints.count; index++) {
      if (joints.getX(index) !== 0) continue;
      const hinge = [joints.getY(index), joints.getZ(index), joints.getW(index)];
      if (hinge.some((value) => Math.abs(value) > 1e-3)) found.add(hinge.map((value) => value.toFixed(3)).join());
    }
    return [...found].map((key) => key.split(',').map(Number));
  };
  try {
    const claw = hinges(SPECIES.paludarium.fiddlerCrab);
    assert.equal(claw.length, 1, 'one claw is hinged');
    assert.ok(claw[0][2] > 0, 'on the side the wave lifts');
    assert.equal(hinges(SPECIES.paludarium.redClawCrab).length, 0, 'other crabs keep their claws fixed');
    const wings = hinges(SPECIES.vivarium.flowerMantis);
    assert.equal(wings.length, 2, 'two forewings');
    assert.ok(wings.every(([x]) => x > 0) && wings[0][2] * wings[1][2] < 0, 'hinged at the thorax, one each side');
    assert.equal(hinges(SPECIES.terrarium.fennec).length, 2, 'two ears');
  } finally { resources.dispose(); }
  assert.equal(GESTURE_KINDS.listen, 37);
  for (const id of ['jackrabbit', 'fennec']) assert.ok(SPECIES_GESTURES[id].idle.includes('listen'), id);
  assert.deepEqual(liveryFor(SPECIES.vivarium.redEye).marks.map(([name]) => name), ['flanks', 'flankBars']);
  assert.ok(skinPatterns.includes('flanks') && skinPatterns.includes('flankBars'));
});

// Every land flier banks into its turns, the inner wing low: turning left (the heading growing) its
// left side, the body's -z, goes down, a negative roll. Birds, hummingbirds, butterflies, moths and
// dragonflies, in each habitat that has them.
test('land fliers bank into their turns', async (t) => {
  const stocks = {
    rainforest: { scarletMacaw: 2, toco: 2, cotinga: 2, woodnymph: 2, blueMorpho: 3, cometMoth: 2 },
    vivarium: { glasswing: 3, paperKite: 3, atlasMoth: 2 },
    paludarium: { emperorDragonfly: 3, demoiselle: 3, peacock: 3, riverKingfisher: 2 },
    terrarium: { sphinxMoth: 4 },
  };
  for (const [environment, stock] of Object.entries(stocks)) {
    const fauna = await habitat(t, environment, stock, false);
    const into = {}, turning = {};
    for (let i = 1; i <= 30 * 60; i++) {
      fauna.update(i / 30, 1 / 30, .68, .3);
      for (const a of fauna.actors) {
        if (!a.visible || !a.flies || a.onSupport || Math.abs(a.turnRate) < .6 || Math.abs(a.roll) < .01) continue;
        const id = a.info.id;
        turning[id] = (turning[id] ?? 0) + 1;
        if (Math.sign(a.roll) === -Math.sign(a.turnRate)) into[id] = (into[id] ?? 0) + 1;
      }
    }
    for (const id of Object.keys(stock)) {
      if (!turning[id]) continue;
      const share = (into[id] ?? 0) / turning[id];
      assert.ok(share > .85, `${environment} ${id} banks into ${(share * 100).toFixed(0)} % of ${turning[id]} turning frames`);
    }
    assert.ok(Object.keys(turning).length >= Math.min(3, Object.keys(stock).length), `${environment}: fliers turn (${Object.keys(turning)})`);
  }
});

// A perching bird sits where the panel sees it: not inside a crown of leaves nor behind the broad leaves
// that frame the view, with the leafy sprays of the foliage maps as well as without them.
test('rainforest birds perch where leaves do not hide them from the panel', async (t) => {
  const THREE = await import('../node_modules/three/build/three.module.js');
  const { aquariumResources, seededRandom } = await import('../src/renderer/aquarium-materials.mjs');
  const { makeHabitatScenery, habitatChannelZ, HABITAT_WATER_LEVEL } = await import('../src/renderer/habitat-scenery.mjs');
  const { makeHabitatFauna } = await import('../src/renderer/habitat-fauna.mjs');
  const visibleWidth = (z) => (17.5 - z) * Math.tan(Math.PI / 10) * (2560 / 720);
  const eye = new THREE.Vector3(0, 4.8, 17.5), middle = new THREE.Vector3();
  const stock = { scarletMacaw: 1, blueMacaw: 1, eclectus: 1, sunConure: 1, toco: 1, keelToucan: 1, aracari: 1, cotinga: 1 };
  for (const useFoliage of [false, true]) {
    let value = normalizeAquarium({ environment: 'rainforest' });
    value = normalizeAquarium({ ...value, habitats: { ...value.habitats, rainforest: { ...value.habitats.rainforest, plantsOnly: false, stock } } });
    const settings = { ...value, ...activeHabitat(value) };
    const scene = new THREE.Scene(), resources = aquariumResources();
    t.after(() => { scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); }); resources.dispose(); });
    const scenery = makeHabitatScenery(scene, resources, { ...settings, plantDensity: settings.plants, rockDensity: settings.rocks,
      textures: { useFoliage } }, visibleWidth);
    const fauna = makeHabitatFauna({ scene, resources, habitat: 'rainforest', stock: settings.stock, species: SPECIES.rainforest,
      width: visibleWidth(0), floorAt: scenery.floorAt, visibleWidth, decorations: scenery.nodes, staticObstacles: scenery.staticObstacles,
      smart: () => false, ecology: scenery.ecology, onContact: scenery.contact, random: seededRandom(settings.seed ^ 82717), quality: 'eco',
      channelZ: habitatChannelZ, waterLevel: HABITAT_WATER_LEVEL });
    let perched = 0, hidden = 0;
    for (let i = 1; i <= 30 * 90; i++) {
      fauna.update(i / 30, 1 / 30, .68, .3);
      if (i % 15) continue;
      for (const a of fauna.actors) {
        if (!a.visible || !a.onSupport || !a.approach || a.departing) continue;
        perched++;
        middle.set(a.x, a.y + (a.minY + a.maxY) / 2, a.z);
        middle.lerp(eye, .06 * a.scale / middle.distanceTo(eye));
        if (scenery.ecology.screened(middle, eye)) hidden++;
      }
    }
    assert.ok(perched > 100, `birds perch (${perched} samples, foliage ${useFoliage})`);
    assert.ok(hidden / perched < .05, `perched birds hidden by leaves ${(100 * hidden / perched).toFixed(1)} % of the time (foliage ${useFoliage})`);
  }
});

// The paludarium's swimmers bank into their turns as the fliers do, their left side low in a left turn: the
// newts, the turtles, the swimming frogs and the fish of the channel.
test('paludarium swimmers bank into their turns', async (t) => {
  const stock = { alpineNewt: 3, paddletail: 2, paintedTurtle: 2, muskTurtle: 2, marshFrog: 2, pearlDanio: 4, rainbowfish: 3 };
  const fauna = await habitat(t, 'paludarium', stock, false);
  const into = {}, turning = {};
  for (let i = 1; i <= 30 * 90; i++) {
    fauna.update(i / 30, 1 / 30, .68, .3);
    for (const a of fauna.actors) {
      if (!a.visible || !a.swims || a.flies || a.onSupport || Math.abs(a.turnRate) < .6 || Math.abs(a.roll) < .005) continue;
      const id = a.info.id;
      turning[id] = (turning[id] ?? 0) + 1;
      if (Math.sign(a.roll) === -Math.sign(a.turnRate)) into[id] = (into[id] ?? 0) + 1;
    }
  }
  for (const id of Object.keys(turning)) {
    const share = (into[id] ?? 0) / turning[id];
    assert.ok(share > .85, `${id} banks into ${(share * 100).toFixed(0)} % of ${turning[id]} turning frames`);
  }
  assert.ok(Object.keys(turning).length >= 4, `swimmers turn (${Object.keys(turning)})`);
});
