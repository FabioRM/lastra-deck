import * as THREE from '../../node_modules/three/build/three.module.js';

// Small animals that share the pet's island. Each habitat has its own species, each with its own
// colours and proportions. They steer continuously between places they like (the habitat's main
// feature, its landmark, the pet's bed, perches on the scenery, open ground) instead of shuttling
// along a fixed line: speed and heading change gradually, the next destination is already known
// when they arrive, and the only pauses are declared rests with a gesture of their own (pecking,
// sniffing, drinking, basking, charging, sleeping). Ground animals flee the pet with hysteresis and
// stay on the island; fliers rise when the pet bounds about; night, rain, cold and wind change where
// they go; birds, moths and robots of the same kind now and then follow each other.

const DAY = 'day', NIGHT = 'night', ROBOT = 'robot';

// Each species: rig, label, activity, colours and proportions. Colours are flat; texture detail comes
// from the creature's finish (feathers, fur, skin, brushed metal) when surface textures are on.
const SPECIES = {
  robin: { rig: 'bird', label: 'Robin', activity: DAY, finish: 'feather',
    colors: { back: '#8a6d50', belly: '#f1e4d0', breast: '#e66f32', head: '#8a6d50', face: '#e66f32', wing: '#7a5e43',
      tip: '#4f3f2f', tail: '#6f5640', beak: '#2e2620', legs: '#a8806a' } },
  redAdmiral: { rig: 'butterfly', label: 'Red admiral', activity: DAY, finish: 'feather',
    colors: { body: '#2a2523', fore: '#272221', band: '#df452a', hind: '#2a2422', edge: '#df452a', dots: '#fbf1e1' } },
  woodMouse: { rig: 'rodent', label: 'Wood mouse', activity: NIGHT, finish: 'coat',
    colors: { coat: '#9b6f4c', belly: '#efe1cc', ear: '#f0b9ad', nose: '#5e3b33', tail: '#c99a86' }, ears: 1.3, tail: 1.25 },
  lunaMoth: { rig: 'moth', label: 'Luna moth', activity: NIGHT, finish: 'coat', lightLover: true,
    colors: { body: '#f3efdc', fore: '#bfe8b5', hind: '#b3e0aa', edge: '#8d5a7d', spot: '#d79c45', antenna: '#c6a46a' },
    tails: .16, size: 1.12 },
  harvestMouse: { rig: 'rodent', label: 'Harvest mouse', activity: DAY, finish: 'coat',
    colors: { coat: '#d39c52', belly: '#fbeedb', ear: '#f2c0a8', nose: '#6a4330', tail: '#c98c4c' }, ears: .8, tail: 1.45, size: .86 },
  tigerMoth: { rig: 'moth', label: 'Garden tiger moth', activity: NIGHT, finish: 'coat', lightLover: true,
    colors: { body: '#ee7a2e', fore: '#efe5cd', hind: '#ef7a2c', edge: '#2b2420', spot: '#2b2420', antenna: '#3a2d26' } },
  sandpiper: { rig: 'bird', label: 'Sanderling', activity: DAY, finish: 'feather', walker: true,
    colors: { back: '#a59a8e', belly: '#f6f3ee', breast: '#f6f3ee', head: '#b4aa9e', face: '#f6f3ee', wing: '#8e8478',
      tip: '#3a3532', tail: '#6e665e', beak: '#232020', legs: '#2a2626' }, legs: .085, beak: .075, beakWidth: .7, tail: .7 },
  ghostCrab: { rig: 'crab', label: 'Ghost crab', activity: NIGHT, finish: 'skin',
    colors: { shell: '#e6d1a5', claw: '#f3e3c0', legs: '#dcc596', eye: '#2b2622' }, stalks: 1.5 },
  commonBlue: { rig: 'butterfly', label: 'Common blue', activity: DAY, finish: 'feather',
    colors: { body: '#3a4250', fore: '#7ea7e6', band: '#6b94d8', hind: '#88afe9', edge: '#f5f7ff', dots: '#f1a04a' }, size: .82 },
  snowBunting: { rig: 'bird', label: 'Snow bunting', activity: DAY, finish: 'feather', cold: true,
    colors: { back: '#e9eef2', belly: '#f8fafb', breast: '#f8fafb', head: '#f2f5f7', face: '#f2f5f7', wing: '#2c2e35',
      tip: '#1e2025', tail: '#2c2e35', beak: '#e0a247', legs: '#2a2a2e' } },
  lemming: { rig: 'rodent', label: 'Lemming', activity: DAY, finish: 'coat', burrower: true,
    colors: { coat: '#b88a5d', belly: '#eadbc0', ear: '#c9937a', nose: '#3a2b22', tail: '#b88a5d', stripe: '#3b2c22' },
    ears: .45, tail: .22, round: 1.25 },
  ptarmigan: { rig: 'bird', label: 'Rock ptarmigan', activity: DAY, finish: 'feather', walker: true, cold: true,
    colors: { back: '#f1f3f5', belly: '#f8f9fa', breast: '#f8f9fa', head: '#f1f3f5', face: '#f1f3f5', wing: '#eef0f2',
      tip: '#2b2b30', tail: '#2b2b30', beak: '#2b2b30', legs: '#f4f4f2', comb: '#d8433a' }, size: 1.22, plump: 1.18, legs: .035, tail: .55 },
  paintedLady: { rig: 'butterfly', label: 'Painted lady', activity: DAY, finish: 'feather',
    colors: { body: '#4a3a2c', fore: '#e6883a', band: '#2a2220', hind: '#e98d3e', edge: '#2a2220', dots: '#f8f1e4' } },
  beeEater: { rig: 'bird', label: 'Bee-eater', activity: DAY, finish: 'feather',
    colors: { back: '#9b4a24', belly: '#35aaa0', breast: '#35aaa0', head: '#9b4a24', face: '#f3cd38', wing: '#3d9a6a',
      tip: '#2a5f80', tail: '#3d9a6a', beak: '#1e1c1c', legs: '#4a3a33', mask: '#151517' }, beak: .085, beakWidth: .75, tail: 1.25 },
  gerbil: { rig: 'rodent', label: 'Gerbil', activity: NIGHT, finish: 'coat',
    colors: { coat: '#d4ae78', belly: '#fbf2e2', ear: '#e9b9a0', nose: '#6a4a3a', tail: '#c49a66', tuft: '#6f5236' },
    ears: 1.05, tail: 1.4, hind: 1.45 },
  lunarRover: { rig: 'rover', label: 'Lunar rover', activity: ROBOT, finish: 'brushed', variant: 'lunar',
    colors: { body: '#e7e5df', panel: '#2b4d8c', wheel: '#3a3d46', hub: '#c9ccd4', trim: '#a9adb8' } },
  solarProbe: { rig: 'drone', label: 'Solar probe', activity: ROBOT, finish: 'brushed', variant: 'probe',
    colors: { body: '#d8dbe4', panel: '#27427e', dish: '#d4a84a', trim: '#8e95a8' } },
  miniSat: { rig: 'drone', label: 'Mini satellite', activity: ROBOT, finish: 'brushed', variant: 'sphere',
    colors: { body: '#c3c7d3', panel: '#d0a24c', dish: '#e7e9ee', trim: '#6c7388' }, size: .9 },
  courierBot: { rig: 'rover', label: 'Delivery robot', activity: ROBOT, finish: 'brushed', variant: 'courier',
    colors: { body: '#eceef2', panel: '#f2b33a', wheel: '#2e3038', hub: '#9aa0ad', trim: '#ff5d7a' } },
  adDrone: { rig: 'drone', label: 'Billboard drone', activity: ROBOT, finish: 'brushed', variant: 'quad',
    colors: { body: '#2f3346', panel: '#7bf4ff', dish: '#ff62c8', trim: '#5c6380' } },
  sweeperBot: { rig: 'rover', label: 'Street sweeper', activity: ROBOT, finish: 'brushed', variant: 'sweeper',
    colors: { body: '#ef7a3a', panel: '#f7d7a8', wheel: '#2e3038', hub: '#3a3f55', trim: '#3a3f55' } },
  glowMoth: { rig: 'moth', label: 'Glow moth', activity: NIGHT, finish: 'coat', lightLover: true, glow: true,
    colors: { body: '#cff5e4', fore: '#b7f7e6', hind: '#a6f2d6', edge: '#6fe0a6', spot: '#7dffb5', antenna: '#9be8c4' } },
  beeDrone: { rig: 'drone', label: 'Pollinator drone', activity: ROBOT, finish: 'brushed', variant: 'bee',
    colors: { body: '#f2c12e', panel: '#24242a', dish: '#e8f6f4', trim: '#24242a' } },
  gardenerBot: { rig: 'rover', label: 'Gardener robot', activity: ROBOT, finish: 'brushed', variant: 'gardener',
    colors: { body: '#5cbf7a', panel: '#d9e7ef', wheel: '#2f3a33', hub: '#a6c9b2', trim: '#3d8a5a' } },
  brassDragonfly: { rig: 'drone', label: 'Brass dragonfly', activity: ROBOT, finish: 'brushed', variant: 'dragonfly',
    colors: { body: '#c9a24a', panel: '#e6f2ee', dish: '#7fd8ff', trim: '#8a6a2c' } },
  windupBot: { rig: 'rover', label: 'Wind-up automaton', activity: ROBOT, finish: 'brushed', variant: 'windup',
    colors: { body: '#b8574a', panel: '#d9b45a', wheel: '#3a3236', hub: '#e7d39a', trim: '#e9e2d0' } },
  workshopMouse: { rig: 'rodent', label: 'Workshop mouse', activity: NIGHT, finish: 'coat',
    colors: { coat: '#8f8c91', belly: '#ddd8cf', ear: '#eab3ae', nose: '#4e3a3a', tail: '#d7a6a0' } },
  longTailedTit: { rig: 'bird', label: 'Long-tailed tit', activity: DAY, finish: 'feather',
    colors: { back: '#2c2729', belly: '#f4ece9', breast: '#f4ece9', head: '#f6f1ee', face: '#f6f1ee', wing: '#2c2729',
      tip: '#e7b3b8', tail: '#2c2729', beak: '#1d1b1c', legs: '#3a3436', cap: '#2c2729' }, plump: 1.15, beak: .028, tail: 1.9, size: .88 },
  cloudwing: { rig: 'butterfly', label: 'Cloudwing', activity: DAY, finish: 'feather',
    colors: { body: '#d8dff0', fore: '#f4f8ff', band: '#e2e9fa', hind: '#eaf0fc', edge: '#c3cde8', dots: '#ffffff' }, size: 1.1 },
  flycatcher: { rig: 'bird', label: 'Flycatcher', activity: DAY, finish: 'feather', walker: true,
    colors: { back: '#8c979f', belly: '#eef0ee', breast: '#d9ddd9', head: '#8c979f', face: '#d9ddd9', wing: '#727e88',
      tip: '#4b545c', tail: '#66717a', beak: '#262626', legs: '#3a3a3a' } },
  flyingSquirrel: { rig: 'squirrel', label: 'Flying squirrel', activity: NIGHT, finish: 'coat',
    colors: { coat: '#9a8a7b', belly: '#f3eee5', ear: '#c7a99c', nose: '#4a3a33', tail: '#8d7d6f', skin: '#a99a8b' }, ears: .9, size: 1.1 },
  deathsHead: { rig: 'moth', label: 'Death’s-head hawkmoth', activity: NIGHT, finish: 'coat', lightLover: true,
    colors: { body: '#e3a63a', fore: '#4a3a2d', hind: '#e3a63a', edge: '#231c17', spot: '#e8d8ae', antenna: '#3a2d24' }, narrow: .8, size: 1.15 },
  libraryMouse: { rig: 'rodent', label: 'Library mouse', activity: NIGHT, finish: 'coat', glasses: true,
    colors: { coat: '#a08a77', belly: '#ece2d4', ear: '#e9b6ad', nose: '#4b3631', tail: '#cfa59a' } },
  bookMoth: { rig: 'moth', label: 'Clothes moth', activity: NIGHT, finish: 'coat',
    colors: { body: '#d9d1c0', fore: '#cec6b5', hind: '#bfb7a8', edge: '#a69d8a', spot: '#8e8574', antenna: '#a69d8a' }, narrow: .7, size: .72 },
};

// The animals of each habitat. The first visits the main feature, the second the landmark and the
// third the pet's bed; a fourth, where present, roams.
const POPULATIONS = {
  grove: ['robin', 'redAdmiral', 'woodMouse'],
  moon: ['lunaMoth', 'harvestMouse', 'tigerMoth'],
  tide: ['sandpiper', 'ghostCrab', 'commonBlue'],
  aurora: ['snowBunting', 'lemming', 'ptarmigan'],
  oasis: ['paintedLady', 'beeEater', 'gerbil'],
  orbit: ['lunarRover', 'solarProbe', 'miniSat'],
  neon: ['courierBot', 'adDrone', 'sweeperBot'],
  cyber: ['glowMoth', 'beeDrone', 'gardenerBot'],
  workshop: ['brassDragonfly', 'windupBot', 'workshopMouse'],
  canopy: ['longTailedTit', 'cloudwing', 'flycatcher', 'flyingSquirrel'],
  archive: ['deathsHead', 'libraryMouse', 'bookMoth'],
};

const AIR_RIGS = new Set(['bird', 'butterfly', 'moth', 'drone']);
// Gestures of the pet that are too lively for a visitor to keep its seat or for a flier to stay landed nearby.
const LIVELY = new Set(['roll', 'chase', 'twirl', 'boing', 'pounce', 'leapfrog', 'dance', 'shake', 'splash', 'startled',
  'wakeHop', 'skyHop', 'catch', 'fetch', 'dribble', 'volley', 'flop', 'glee', 'scratch', 'sneeze', 'howl', 'pant',
  'claw', 'climb', 'thump', 'swim']);
// Loud gestures carry further: a howl, a song, a start or the rabbit's drumming send critters off from afar.
const LOUD = new Set(['howl', 'sing', 'startled', 'thump']);
// While the pet eats, crumbs fall from the bowl.
const FEEDING = new Set(['nibble', 'toss']);
const STEP = 1 / 60;
const TAU = Math.PI * 2;

const wrapAngle = (angle) => THREE.MathUtils.euclideanModulo(angle + Math.PI, TAU) - Math.PI;
const clamp = THREE.MathUtils.clamp;
const smooth = (value, target, rate, dt) => value + (target - value) * (1 - Math.exp(-rate * dt));
const smoothstep = (edge0, edge1, value) => {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

function build(model, finish, make) {
  return model.creature ? model.creature(finish, make) : make();
}

function eye(model, parent, position, size) {
  return model.mesh(parent, 'ball', '#16131c', position, [size, size * 1.08, size * .9], 'eye');
}

function birdRig(model, root, spec) {
  const { mesh, group, link } = model;
  const c = spec.colors;
  const legs = spec.legs ?? .05, plump = spec.plump ?? 1, tailLength = .11 * (spec.tail ?? 1);
  const beakLength = spec.beak ?? .05, beakWidth = spec.beakWidth ?? 1;
  const body = group(root, 0, legs + .07, 0);
  mesh(body, 'ball', c.back, [0, .004, -.01], [.086 * plump, .08 * plump, .125]);
  mesh(body, 'ball', c.belly, [0, -.022, .022], [.077 * plump, .066 * plump, .104]);
  mesh(body, 'ball', c.breast, [0, -.004, .066], [.062 * plump, .062 * plump, .05]);
  const head = group(body, 0, .074, .094);
  mesh(head, 'ball', c.head, [0, 0, 0], [.062, .06, .064]);
  mesh(head, 'ball', c.face, [0, -.016, .03], [.05, .042, .042]);
  if (c.cap) mesh(head, 'ball', c.cap, [0, .03, -.004], [.057, .03, .056]);
  if (c.mask) for (const side of [-1, 1]) mesh(head, 'box', c.mask, [side * .05, .008, .03], [.01, .012, .06]);
  const beak = mesh(head, 'cone', c.beak, [0, -.006, .058 + beakLength / 2], [.016 * beakWidth, beakLength, .016 * beakWidth]);
  beak.rotation.x = Math.PI / 2;
  for (const side of [-1, 1]) {
    eye(model, head, [side * .042, .012, .036], .012);
    if (c.comb) mesh(head, 'ball', c.comb, [side * .038, .034, .03], [.018, .007, .02]);
  }
  const tail = group(body, 0, .004, -.106);
  mesh(tail, 'box', c.tail, [0, 0, -tailLength / 2], [.058, .011, tailLength]);
  const wings = [-1, 1].map((side) => {
    const hinge = group(body, side * .056, .022, 0);
    mesh(hinge, 'facet', c.wing, [side * .066, 0, -.026], [.112, .021, .072]).rotation.y = -side * .2;
    mesh(hinge, 'facet', c.tip, [side * .132, -.004, -.056], [.056, .017, .046]);
    return { hinge, side };
  });
  const feet = group(root, 0, 0, 0);
  const legParts = [-1, 1].map((side) => {
    const leg = group(feet, side * .026, legs + .02, .004);
    link(leg, 'column', c.legs, [0, 0, 0], [0, -legs - .016, .01], .008);
    return { leg, side };
  });
  return (state) => {
    const fly = state.fly;
    const open = state.basking ? .22 : 0;
    for (const { hinge, side } of wings) {
      hinge.rotation.z = side * (fly * (Math.sin(state.flap) * 1.05 + .16) + (1 - fly) * (-.42 + open));
      hinge.rotation.y = (1 - fly) * -side * .22;
    }
    const bob = (1 - fly) * Math.abs(Math.sin(state.legPhase)) * .012;
    body.position.y = legs + .07 + bob - state.tuck * .018;
    body.rotation.x = state.peck * .55 - state.tuck * .08 + fly * state.pitch;
    body.rotation.z = fly * state.bank;
    body.scale.setScalar(1 + state.fluff * .12 + Math.sin(state.time * 4.2) * .012);
    head.rotation.x = state.peck * .25 + state.tuck * .55;
    head.rotation.y = state.look * .6;
    head.position.z = .094 - state.tuck * .03;
    tail.rotation.x = .12 + state.flick * .32 + fly * -.1;
    feet.scale.y = Math.max(.05, 1 - fly);
    for (const { leg, side } of legParts) leg.rotation.x = (1 - fly) * Math.sin(state.legPhase + (side > 0 ? 0 : Math.PI)) * .5;
  };
}

function wingedInsectRig(model, root, spec, moth) {
  const { mesh, group, link } = model;
  const c = spec.colors;
  const narrow = spec.narrow ?? 1;
  const thorax = group(root, 0, 0, 0);
  if (moth) {
    mesh(thorax, 'ball', c.body, [0, 0, -.01], [.026, .026, .07]);
    mesh(thorax, 'ball', c.spot, [0, .014, .02], [.017, .01, .018]);
  } else {
    mesh(thorax, 'column', c.body, [0, 0, 0], [.01, .11, .01]).rotation.x = Math.PI / 2;
  }
  mesh(thorax, 'ball', c.body, [0, .002, .06], [.018, .017, .018]);
  for (const side of [-1, 1]) {
    eye(model, thorax, [side * .012, .006, .072], .008);
    if (moth) mesh(thorax, 'ball', c.antenna, [side * .022, .028, .085], [.024, .004, .01]).rotation.y = side * .5;
    else {
      link(thorax, 'column', c.body, [side * .006, .008, .07], [side * .03, .05, .12], .003);
      mesh(thorax, 'ball', c.body, [side * .03, .05, .12], [.006, .006, .006]);
    }
  }
  const wings = [-1, 1].map((side) => {
    const hinge = group(thorax, side * .01, .012, 0);
    const fore = group(hinge, 0, 0, 0);
    mesh(fore, 'ball', c.fore, [side * .095, 0, .03], [.1, .006, .072 * narrow]).rotation.y = side * .35;
    // Moths have no band or dots of their own: their spot colour stands in.
    mesh(fore, 'ball', c.band ?? c.spot ?? c.fore, [side * .108, .002, .042], [.055, .0064, .027 * narrow]).rotation.y = side * .35;
    mesh(fore, 'ball', c.edge ?? c.fore, [side * .16, .001, .06], [.04, .0062, .022 * narrow]).rotation.y = side * .3;
    mesh(fore, 'ball', c.dots ?? c.spot ?? c.edge ?? c.fore, [side * .165, .004, .064], [.011, .006, .01], spec.glow ? 'glow' : undefined);
    const hind = group(hinge, 0, 0, 0);
    mesh(hind, 'ball', c.hind, [side * .072, -.002, -.045], [.078, .006, .066 * narrow]).rotation.y = -side * .25;
    if (moth) mesh(hind, 'ball', c.spot, [side * .08, .002, -.045], [.018, .007, .018], spec.glow ? 'glow' : undefined);
    if (spec.tails) mesh(hind, 'box', c.hind, [side * .085, -.002, -.1 - spec.tails / 2], [.016, .004, spec.tails]).rotation.y = -side * .25;
    return { hinge, side };
  });
  return (state) => {
    const fly = state.fly;
    // Butterflies rest with their wings closed upright and open them to bask; moths fold them back flat.
    const restAngle = moth ? -.06 : state.basking ? .1 + Math.max(0, Math.sin(state.flap * .18)) * .2 : 1.42;
    const beat = .18 + 1.15 * (.5 + .5 * Math.sin(state.flap));
    for (const { hinge, side } of wings) {
      hinge.rotation.z = side * (fly * beat + (1 - fly) * restAngle);
      hinge.rotation.y = moth ? side * (1 - fly) * .95 : 0;
    }
    thorax.rotation.x = fly * state.pitch * .6;
    thorax.rotation.z = fly * state.bank * .8;
  };
}

function rodentRig(model, root, spec, squirrel) {
  const { mesh, group, link } = model;
  const c = spec.colors;
  const ears = spec.ears ?? 1, tailLength = spec.tail ?? 1, round = spec.round ?? 1, hind = spec.hind ?? 1;
  const body = group(root, 0, 0, 0);
  mesh(body, 'ball', c.coat, [0, .1, -.028], [.112 * round, .088 * Math.min(1.12, round), .145]);
  mesh(body, 'ball', c.belly, [0, .072, -.006], [.09 * round, .056, .11]);
  if (c.stripe) mesh(body, 'ball', c.stripe, [0, .17, -.03], [.03, .016, .12]);
  const head = group(body, 0, .115, .086);
  mesh(head, 'ball', c.coat, [0, 0, 0], [.074, .067, .08]);
  mesh(head, 'ball', c.belly, [0, -.026, .03], [.05, .036, .05]);
  mesh(head, 'ball', c.nose, [0, -.016, .078], [.02, .016, .016]);
  for (const side of [-1, 1]) {
    eye(model, head, [side * .036, .022, .058], squirrel ? .021 : .017);
    const ear = group(head, side * .052, .052, -.016);
    mesh(ear, 'ball', c.coat, [0, .01, 0], [.04 * ears, .044 * ears, .024]);
    mesh(ear, 'ball', c.ear, [0, .01, .012], [.028 * ears, .03 * ears, .01]);
    if (spec.glasses) {
      const lens = mesh(head, 'ring', '#2d2a33', [side * .034, .022, .07], [.024, .024, 1.6]);
      lens.rotation.y = side * .25;
    }
  }
  const tail = group(body, 0, .085, -.168);
  if (squirrel) {
    mesh(tail, 'ball', c.tail, [0, .06, -.11], [.07, .045, .16]).rotation.x = -.7;
  } else {
    const length = .1 * tailLength;
    link(tail, 'column', c.tail, [0, 0, .02], [.012, .004, -length], .011);
    link(tail, 'column', c.tail, [.012, .004, -length], [.05 * tailLength, .03, -length * 1.6], .008);
    if (c.tuft) mesh(tail, 'ball', c.tuft, [.05 * tailLength, .03, -length * 1.6], [.022, .018, .03]);
  }
  const membrane = squirrel ? mesh(body, 'box', c.skin, [0, .09, -.02], [.28, .006, .16]) : undefined;
  const feet = [];
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      const back = end < 0;
      const foot = mesh(body, 'ball', c.belly, [side * .07, .022, end * .07], [.03, .022, .046 * (back ? hind : 1)]);
      feet.push({ foot, side, end, z: end * .07 });
    }
  }
  return (state) => {
    const stride = Math.sin(state.legPhase);
    const gallop = Math.abs(stride) * state.gait;
    body.position.y = gallop * .03 + state.glide * .02 - state.dig * .07 - state.tuck * .02;
    body.rotation.x = -state.sit * .65 + state.dig * .3 + state.glide * -.15 + state.tuck * .22;
    body.scale.y = 1 + Math.sin(state.time * 3.1) * .025 * (1 - state.gait);
    for (const { foot, side, end, z } of feet) {
      foot.rotation.x = stride * side * end * .85 * state.gait;
      foot.position.z = z + stride * side * end * .02 * state.gait;
    }
    head.rotation.x = state.sniff * .45 * Math.sin(state.time * 13) + state.sit * .3 + state.dig * .4 + state.tuck * .5;
    head.rotation.y = state.look * .5;
    tail.rotation.y = stride * .5 * state.gait + Math.sin(state.time * 2.3) * .12;
    if (membrane) membrane.scale.x = .28 * (.2 + .8 * state.glide);
  };
}

function crabRig(model, root, spec) {
  const { mesh, group, link } = model;
  const c = spec.colors;
  const stalks = spec.stalks ?? 1;
  const body = group(root, 0, 0, 0);
  mesh(body, 'ball', c.shell, [0, .085, 0], [.13, .058, .1]);
  for (const side of [-1, 1]) {
    link(body, 'column', c.shell, [side * .036, .11, .07], [side * .046, .11 + .05 * stalks, .078], .008);
    eye(model, body, [side * .046, .115 + .05 * stalks, .08], .016);
  }
  const claws = [-1, 1].map((side) => {
    const arm = group(body, side * .09, .07, .075);
    link(arm, 'column', c.claw, [0, 0, 0], [side * .04, .02, .05], .016);
    mesh(arm, 'facet', c.claw, [side * .05, .03, .07], [.04, .03, .045]).rotation.y = side * .3;
    return { arm, side };
  });
  const legs = [];
  for (const side of [-1, 1]) {
    for (let index = 0; index < 3; index++) {
      const hip = group(body, side * .1, .07, .03 - index * .045);
      link(hip, 'column', c.legs, [0, 0, 0], [side * .09, -.06, 0], .008);
      legs.push({ hip, side, index });
    }
  }
  return (state) => {
    const stride = state.legPhase;
    for (const { hip, side, index } of legs) hip.rotation.z = Math.sin(stride + index * 2.1 + (side > 0 ? 0 : Math.PI)) * .35 * state.gait;
    body.position.y = Math.abs(Math.sin(stride * 2)) * .008 * state.gait - state.dig * .05;
    for (const { arm, side } of claws) arm.rotation.x = -state.signal * .9 * (.6 + .4 * Math.sin(state.time * 6 + side));
  };
}

function roverRig(model, root, spec, theme) {
  const { mesh, group, link } = model;
  const c = spec.colors;
  const variant = spec.variant;
  const body = group(root, 0, 0, 0);
  const wheels = [];
  const legs = [];
  let key, brushes = [], flag;
  if (variant === 'windup') {
    mesh(body, 'ball', c.body, [0, .15, 0], [.075, .095, .068]);
    mesh(body, 'ball', c.hub, [0, .27, 0], [.055, .052, .055]);
    for (const side of [-1, 1]) {
      eye(model, body, [side * .02, .28, .048], .009);
      const leg = group(body, side * .032, .07, 0);
      mesh(leg, 'box', c.wheel, [0, -.03, 0], [.026, .07, .032]);
      legs.push({ leg, side });
      link(body, 'column', c.trim, [side * .07, .18, 0], [side * .06, .12, .07], .008);
    }
    const gear = mesh(body, 'column', c.panel, [0, .13, .085], [.042, .01, .042]);
    gear.rotation.x = Math.PI / 2;
    key = group(body, 0, .17, -.075);
    link(key, 'column', c.panel, [0, 0, 0], [0, 0, -.03], .007);
    mesh(key, 'box', c.panel, [0, 0, -.034], [.06, .026, .007]);
  } else {
    mesh(body, 'box', c.body, [0, .092, 0], [.2, .066, .16]);
    mesh(body, 'box', c.trim, [0, .062, 0], [.21, .014, .17]);
    for (const side of [-1, 1]) {
      for (const z of [-.06, 0, .06]) {
        const wheel = mesh(body, 'column', c.wheel, [side * .11, .035, z], [.034, .024, .034]);
        wheel.rotation.z = Math.PI / 2;
        mesh(body, 'ball', c.hub, [side * .124, .035, z], [.01, .014, .014]);
        wheels.push(wheel);
      }
    }
    if (variant === 'lunar') {
      mesh(body, 'box', c.panel, [0, .145, -.01], [.25, .008, .18]);
      link(body, 'column', c.trim, [.05, .13, .06], [.05, .21, .07], .008);
      mesh(body, 'box', c.trim, [.05, .225, .075], [.04, .028, .03]);
      eye(model, body, [.05, .225, .092], .009);
    } else if (variant === 'courier') {
      mesh(body, 'box', c.panel, [0, .175, -.01], [.15, .11, .12]);
      link(body, 'column', c.trim, [-.07, .13, -.07], [-.07, .34, -.075], .005);
      flag = mesh(body, 'box', c.trim, [-.045, .325, -.075], [.05, .03, .004]);
    } else if (variant === 'sweeper') {
      mesh(body, 'ball', c.panel, [0, .14, -.01], [.08, .055, .07]);
      for (const side of [-1, 1]) {
        const brush = mesh(body, 'column', c.hub, [side * .07, .022, .1], [.04, .016, .04]);
        brushes.push(brush);
      }
    } else {
      mesh(body, 'column', c.panel, [0, .17, -.01], [.05, .08, .05]);
      link(body, 'column', c.panel, [0, .18, .02], [0, .21, .1], .012);
      mesh(body, 'ball', c.trim, [-.06, .14, .04], [.03, .03, .03]);
    }
  }
  const tip = variant === 'windup' ? undefined
    : mesh(body, 'ball', theme.accent, [-.07, .25, -.06], [.022, .022, .022], 'glow');
  if (tip) link(body, 'column', c.trim, [-.07, .12, -.06], [-.07, .24, -.06], .006);
  return (state) => {
    for (const wheel of wheels) wheel.rotation.x = state.wheelPhase;
    for (const [index, brush] of brushes.entries()) brush.rotation.y = state.time * 9 * (index ? 1 : -1);
    if (flag) flag.rotation.y = Math.sin(state.time * 5) * .3;
    if (key) key.rotation.z = state.time * 2.4;
    for (const { leg, side } of legs) leg.rotation.x = Math.sin(state.legPhase + (side > 0 ? 0 : Math.PI)) * .55 * state.gait;
    body.position.y = legs.length ? Math.abs(Math.sin(state.legPhase)) * .012 * state.gait : 0;
    body.rotation.z = legs.length ? Math.sin(state.legPhase) * .08 * state.gait : 0;
    if (tip) tip.scale.setScalar(.022 * (1 + state.signal * .7 * (.5 + .5 * Math.sin(state.time * 9)) + state.charge * .35 * Math.sin(state.time * 2.2)));
  };
}

function droneRig(model, root, spec, theme) {
  const { mesh, group, link } = model;
  const c = spec.colors;
  const variant = spec.variant;
  const body = group(root, 0, 0, 0);
  const props = [];
  const wings = [];
  let light;
  if (variant === 'probe') {
    mesh(body, 'box', c.body, [0, 0, 0], [.08, .06, .08]);
    for (const side of [-1, 1]) {
      link(body, 'column', c.trim, [side * .04, 0, 0], [side * .065, 0, 0], .006);
      mesh(body, 'box', c.panel, [side * .13, 0, 0], [.13, .007, .07]);
    }
    const dish = mesh(body, 'cone', c.dish, [0, .06, 0], [.05, .03, .05]);
    dish.rotation.x = Math.PI;
    light = mesh(body, 'ball', theme.accent, [0, -.036, .03], [.014, .014, .014], 'glow');
  } else if (variant === 'sphere') {
    mesh(body, 'ball', c.body, [0, 0, 0], [.06, .06, .06]);
    mesh(body, 'column', c.panel, [0, 0, 0], [.064, .012, .064]);
    for (const [x, y, z] of [[.05, .07, 0], [-.05, .06, .03], [0, .05, -.07]]) link(body, 'column', c.trim, [0, 0, 0], [x, y, z], .004);
    light = mesh(body, 'ball', theme.light, [0, 0, .058], [.016, .016, .01], 'glow');
  } else if (variant === 'quad') {
    mesh(body, 'box', c.body, [0, 0, 0], [.1, .03, .1]);
    light = mesh(body, 'box', c.panel, [0, -.036, .03], [.09, .05, .006], 'glow');
    for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      link(body, 'column', c.trim, [0, 0, 0], [x * .08, .012, z * .08], .006);
      const prop = mesh(body, 'box', c.dish, [x * .08, .02, z * .08], [.075, .004, .012]);
      props.push(prop);
    }
  } else if (variant === 'bee') {
    mesh(body, 'ball', c.body, [0, 0, 0], [.055, .05, .075]);
    for (const z of [-.03, .012]) {
      const band = mesh(body, 'column', c.panel, [0, 0, z], [.057, .014, .057]);
      band.rotation.x = Math.PI / 2;
    }
    mesh(body, 'ball', c.panel, [0, .006, .07], [.03, .028, .028]);
    for (const side of [-1, 1]) {
      eye(model, body, [side * .016, .016, .088], .008);
      const hinge = group(body, side * .02, .04, .01);
      mesh(hinge, 'ball', c.dish, [side * .06, 0, -.01], [.06, .004, .03]);
      wings.push({ hinge, side });
    }
    light = mesh(body, 'ball', theme.accent, [0, -.01, -.07], [.012, .012, .012], 'glow');
  } else {
    const shaft = mesh(body, 'column', c.body, [0, 0, -.03], [.012, .19, .012]);
    shaft.rotation.x = Math.PI / 2;
    mesh(body, 'ball', c.body, [0, .004, .07], [.026, .024, .028]);
    for (const side of [-1, 1]) {
      mesh(body, 'ball', c.dish, [side * .016, .012, .085], [.012, .012, .012], 'glow');
      for (const z of [.035, .005]) {
        const hinge = group(body, side * .01, .012, z);
        mesh(hinge, 'box', c.panel, [side * .07, 0, 0], [.12, .003, .026]);
        wings.push({ hinge, side });
      }
    }
  }
  const lightBase = light ? light.scale.clone() : undefined;
  return (state) => {
    for (const prop of props) prop.rotation.y = state.flap * 3;
    for (const { hinge, side } of wings) hinge.rotation.z = side * (state.fly * Math.sin(state.flap * 1.7) * .5 + (1 - state.fly) * .02);
    body.rotation.x = state.pitch * .8;
    body.rotation.z = state.bank;
    body.position.y = Math.sin(state.time * 2.6) * .012 * state.fly;
    if (light) light.scale.copy(lightBase).multiplyScalar(1 + state.signal * .6 * (.5 + .5 * Math.sin(state.time * 9))
      + state.charge * .35 * Math.sin(state.time * 2.2));
  };
}

function makeRig(model, root, spec, theme) {
  return build(model, spec.finish, () => {
    if (spec.rig === 'bird') return birdRig(model, root, spec);
    if (spec.rig === 'butterfly') return wingedInsectRig(model, root, spec, false);
    if (spec.rig === 'moth') return wingedInsectRig(model, root, spec, true);
    if (spec.rig === 'rodent') return rodentRig(model, root, spec, false);
    if (spec.rig === 'squirrel') return rodentRig(model, root, spec, true);
    if (spec.rig === 'crab') return crabRig(model, root, spec);
    if (spec.rig === 'rover') return roverRig(model, root, spec, theme);
    return droneRig(model, root, spec, theme);
  });
}

// Motion constants per rig: cruise speed, acceleration, turn rate and how high they travel.
const MOTION = {
  bird: { speed: .95, accel: 1.5, turn: 4.6, lift: .5, flap: 17 },
  butterfly: { speed: .52, accel: 1.4, turn: 7, lift: .3, flap: 19 },
  moth: { speed: .46, accel: 1.3, turn: 6.5, lift: .32, flap: 23 },
  drone: { speed: .58, accel: 1.1, turn: 3.6, lift: .26, flap: 42 },
  rodent: { speed: .52, accel: 1.6, turn: 6, lift: 0, stride: .065 },
  squirrel: { speed: .6, accel: 1.6, turn: 6, lift: 0, stride: .075 },
  crab: { speed: .4, accel: 1.4, turn: 5, lift: 0, stride: .05 },
  rover: { speed: .34, accel: .9, turn: 2.8, lift: 0, stride: .07 },
};

export function makeWildlife(model, scene, habitat, theme, layout, features, random = Math.random, options = {}) {
  const [primary, landmark, bed] = features;
  const obstacles = (options.obstacles ?? []).filter((box) => [box.minX, box.maxX, box.minZ, box.maxZ].every(Number.isFinite));
  const point = (x, y, z) => new THREE.Vector3(x, y, z);
  const sign = Math.sign(primary.x) || 1;
  const water = features.find((feature) => feature.form === 'water');
  const lights = features.filter((feature) => ['light', 'spark', 'scan'].includes(feature.form) && feature.id !== 'bed');
  // Tops of trunks, rocks and posts where a bird can perch.
  const perches = obstacles.filter((box) => box.maxY > .3 && box.maxY < 1.3 && box.maxX - box.minX < .7 && box.maxZ - box.minZ < .7)
    .map((box) => point((box.minX + box.maxX) / 2, box.maxY + .01, (box.minZ + box.maxZ) / 2));
  // Tall scenery that keeps the rain off.
  const shelters = obstacles.filter((box) => box.maxY > .55).map((box) => point((box.minX + box.maxX) / 2, 0, box.maxZ + .14));

  const insideIsland = (x, z, margin = 0) => z > -.55 && z < layout.rz * .86
    && (x / (layout.rx - .42 - margin)) ** 2 + (z / (layout.rz - .16 - margin)) ** 2 < 1;
  const inObstacle = (x, z, pad = .1) => obstacles.some((box) => x > box.minX - pad && x < box.maxX + pad
    && z > box.minZ - pad && z < box.maxZ + pad && box.maxY > .1);

  function groundSpot(near, spread = 1.2) {
    for (let attempt = 0; attempt < 24; attempt++) {
      const angle = random() * TAU, distance = random() * spread;
      const x = (near?.x ?? 0) + Math.cos(angle) * distance, z = (near?.z ?? .5) + Math.sin(angle) * distance * .6;
      if (insideIsland(x, z, .1) && !inObstacle(x, z)) return point(x, .035, z);
    }
    return point(sign * layout.rx * .2, .035, .9);
  }

  function featureSpot(feature, airborne, kind) {
    if (airborne) {
      const hover = kind === 'drone' ? .3 : .085;
      return point(feature.x, feature.height + hover, feature.z + .11);
    }
    const side = Math.sign(feature.x) || 1;
    const x = feature.x - side * (feature.width + .23), z = Math.min(1.37, feature.z + .36);
    return insideIsland(x, z) && !inObstacle(x, z) ? point(x, .035, z) : groundSpot(point(x, 0, z), .6);
  }

  const critters = POPULATIONS[habitat].map((id, index) => {
    const spec = SPECIES[id];
    const airborne = AIR_RIGS.has(spec.rig);
    const motion = MOTION[spec.rig];
    const root = model.group(scene);
    const size = (spec.size ?? 1) * (index === 2 ? .91 : 1.04);
    root.scale.setScalar(size);
    const rig = makeRig(model, root, spec, theme);
    const home = airborne
      ? point(-sign * layout.rx * (.59 + index * .08), spec.walker ? .035 : .7 + index * .2, index ? .5 : -.59)
      : point(sign * layout.rx * (.56 - Math.min(index, 2) * .14), .035, Math.min(layout.rz * .8, .77 + index * .19));
    if (!airborne && (!insideIsland(home.x, home.z) || inObstacle(home.x, home.z))) home.copy(groundSpot(home, .8));
    const target = index === 0 ? primary : index === 1 ? landmark : index === 2 ? bed : undefined;
    const position = home.clone();
    const critter = {
      id, spec, root, rig, airborne, kind: spec.rig, label: spec.label, target, home, motion, size,
      position, velocity: new THREE.Vector3(), yaw: Math.atan2(-home.x, .8 - home.z), yawRate: 0,
      fly: airborne && !spec.walker ? 1 : 0, flap: random() * TAU, legPhase: 0, wheelPhase: 0,
      goal: undefined, next: undefined, rest: .4 + random() * 1.4, gesture: 'look', fleeing: false, retreat: 0,
      contactAge: -1, arrivedAt: -Infinity, perch: 0, follow: undefined, signal: 0, charge: 0, shy: random() < .4,
      pose: { fly: airborne && !spec.walker ? 1 : 0, flap: 0, legPhase: 0, wheelPhase: 0, peck: 0, tuck: 0, look: 0, flick: 0,
        fluff: 0, sniff: 0, sit: 0, dig: 0, glide: 0, gait: 0, pitch: 0, bank: 0, basking: false, signal: 0, charge: 0, time: 0 },
      bounds: new THREE.Sphere(position.clone(), airborne ? .235 : .186), crabSide: Math.PI / 2,
    };
    root.position.copy(position);
    root.rotation.y = critter.yaw;
    return critter;
  });

  // A destination: where, how long to stay, what to do there and whether it is the critter's feature.
  function goalFor(critter, env) {
    const { spec, airborne, kind } = critter;
    const robot = spec.activity === ROBOT;
    const asleep = !robot && ((spec.activity === DAY && env.night) || (spec.activity === NIGHT && !env.night));
    // The habitat's own drizzle or blowing sand sends the shyer critters under cover too.
    if ((env.wet || (env.drizzle || env.sandy) && critter.shy) && !robot) {
      const spot = nearest(shelters, critter.position) ?? featureSpot(bed, false, kind);
      const place = airborne && !spec.walker ? perchOver(spot) : point(spot.x, .035, spot.z);
      return { position: place, rest: [5, 9], gesture: airborne ? 'tuck' : 'sit', landed: true };
    }
    if (asleep) {
      // Day animals roost at night, night animals by day; moths and mice still stir now and then.
      if (spec.activity === NIGHT ? random() < .5 : random() < .15) return wander(critter);
      const roost = airborne && !spec.walker && kind !== 'butterfly' && kind !== 'moth'
        ? perchOver(nearest(perches, critter.position) ?? critter.home)
        : kind === 'butterfly' || kind === 'moth' ? landingSpot(critter) : burrowSpot(critter);
      return { position: roost, rest: [7, 13], gesture: 'tuck', landed: true };
    }
    if (spec.lightLover && env.night && lights.length && random() < .6) {
      const light = lights[Math.floor(random() * lights.length)];
      return { position: point(light.x, light.height + .2, light.z + .05), rest: 0, gesture: 'look', circle: light, until: 6 + random() * 5 };
    }
    const roll = random();
    if (critter.target && roll < .45) {
      const gesture = gestureAt(critter, critter.target);
      return { position: featureSpot(critter.target, airborne && !spec.walker, kind), rest: [1.6, 3.2], gesture, feature: critter.target,
        landed: kind !== 'drone' };
    }
    if (water && (kind === 'bird' || kind === 'butterfly') && roll < .6) {
      return { position: featureSpot(water, kind === 'butterfly', kind), rest: [1.4, 2.6], gesture: 'drink', landed: true };
    }
    if (airborne && !spec.walker && kind === 'bird' && perches.length && roll < .78) {
      const perch = perches[Math.floor(random() * perches.length)];
      return { position: perchOver(perch), rest: [1.8, 3.6], gesture: 'look', landed: true };
    }
    if (robot && roll < .7) {
      return { position: featureSpot(bed, airborne, kind), rest: [2.4, 4], gesture: 'charge', landed: kind !== 'drone' };
    }
    return wander(critter);
  }

  function wander(critter) {
    const { airborne, spec, kind } = critter;
    if (airborne && !spec.walker) {
      const spot = groundSpot(undefined, layout.rx * .7);
      if (kind === 'butterfly' || kind === 'moth') return { position: point(spot.x, .1 + random() * .25, spot.z), rest: [1.2, 2.4], gesture: 'bask', landed: true };
      return { position: point(spot.x, .55 + random() * .5, spot.z * .8), rest: 0, gesture: 'look' };
    }
    const spot = groundSpot(critter.position, 1.4);
    const gesture = kind === 'rodent' || kind === 'squirrel' ? random() < .5 ? 'sniff' : 'sit'
      : kind === 'crab' ? 'signal' : kind === 'bird' ? 'peck' : 'look';
    return { position: spot, rest: [1, 2.6], gesture, landed: true };
  }

  function gestureAt(critter, feature) {
    const { kind } = critter;
    if (kind === 'rover' || kind === 'drone') return feature.id === 'bed' ? 'charge' : 'signal';
    if (feature.form === 'water') return 'drink';
    if (feature.form === 'flower') return kind === 'butterfly' ? 'bask' : 'peck';
    if (feature.form === 'snow' && critter.spec.burrower) return 'dig';
    if (feature.id === 'bed') return kind === 'bird' ? 'tuck' : 'sit';
    return kind === 'rodent' || kind === 'squirrel' ? 'sniff' : 'look';
  }

  // The nearest spot that no other animal is heading for.
  function nearest(list, from) {
    let best, distance = Infinity;
    for (const spot of list) {
      if (critters?.some((other) => other.goal && Math.hypot(other.goal.position.x - spot.x, other.goal.position.z - spot.z) < .25
        && other.position !== from)) continue;
      const d = Math.hypot(spot.x - from.x, spot.z - from.z);
      if (d < distance) { distance = d; best = spot; }
    }
    return best;
  }

  function perchOver(spot) {
    return point(spot.x, Math.max(.035, spot.y ?? .035), spot.z);
  }

  function landingSpot(critter) {
    const spot = nearest(perches, critter.position) ?? groundSpot(critter.home, .8);
    return point(spot.x, Math.max(.06, spot.y ?? .06), spot.z);
  }

  function burrowSpot(critter) {
    const near = critter.target ?? landmark;
    const spot = featureSpot(near, false, critter.kind);
    return point(spot.x, .035, spot.z);
  }

  function chooseNext(critter, env) {
    if (critter.follow) {
      const leader = critter.follow.leader;
      const ground = !critter.airborne || critter.spec.walker;
      return { position: leader.position.clone(), rest: ground || critter.kind === 'drone' ? [.8, 1.4] : 0, gesture: 'signal', chase: leader,
        landed: ground };
    }
    return goalFor(critter, env);
  }

  // Walking birds take wing only for long trips.
  function assign(critter, goal) {
    critter.goal = goal;
    critter.flightTrip = critter.airborne && (!critter.spec.walker || critter.position.y > .07
      || Math.hypot(goal.position.x - critter.position.x, goal.position.z - critter.position.z) > 1.6 || critter.fleeing);
    return goal;
  }

  function restFor(goal) {
    return Array.isArray(goal.rest) ? goal.rest[0] + random() * (goal.rest[1] - goal.rest[0]) : goal.rest ?? 0;
  }

  let visitor;
  let nextVisit = 12 + random() * 10;
  let nextSocial = 18 + random() * 14;
  let lastTime;
  let accumulator = 0;
  let simTime = 0;
  let environment = {};
  const scratch = new THREE.Vector3();
  const desired = new THREE.Vector3();
  const perchSpot = new THREE.Vector3();

  function scheduleVisit(time, pet, landing) {
    if (visitor) {
      const { critter } = visitor;
      const lively = pet.clip && LIVELY.has(pet.clip);
      const restless = !landing || pet.walking > .05 || Math.abs(pet.turn ?? 0) > .6 && pet.walking > .01 || lively;
      if (visitor.state !== 'leaving' && (restless || time >= visitor.until)) {
        visitor.state = 'leaving';
        visitor.since = time;
        critter.position.copy(critter.root.position);
        critter.velocity.set(Math.sin(critter.yaw) * .3, 0, Math.cos(critter.yaw) * .3);
        assign(critter, goalFor(critter, environment));
        critter.rest = 0;
      }
      const age = time - visitor.since;
      if (visitor.state === 'arriving') {
        critter.perch = easeInOut(age, 0, 1.5);
        if (age >= 1.5) Object.assign(visitor, { state: 'perched', since: time });
      } else if (visitor.state === 'leaving') {
        critter.perch = 1 - easeInOut(age, 0, 1.2);
        if (age >= 1.2) {
          critter.perch = 0;
          visitor = undefined;
          nextVisit = time + 16 + random() * 16;
        }
      } else critter.perch = 1;
      return;
    }
    if (!landing || time < nextVisit || pet.walking > .02 || pet.clip || environment.wet) return;
    const fliers = critters.filter(({ airborne, spec }) => airborne && !spec.walker && !(spec.activity === DAY && environment.night));
    if (!fliers.length) return;
    const critter = fliers[Math.floor(random() * fliers.length)];
    critter.follow = undefined;
    visitor = { critter, state: 'arriving', since: time, until: time + 1.5 + 3.8 + random() * 2.8 };
  }

  // Two animals of the same kind now and then: one follows the other for a few seconds.
  function scheduleSocial(time) {
    if (time < nextSocial) return;
    nextSocial = time + 22 + random() * 18;
    for (let a = 0; a < critters.length; a++) {
      for (let b = 0; b < critters.length; b++) {
        if (a === b) continue;
        const leader = critters[a], follower = critters[b];
        if (leader.kind !== follower.kind || follower.spec.id === leader.spec.id && random() < .5) continue;
        if (follower === visitor?.critter || leader === visitor?.critter || follower.fleeing) continue;
        follower.follow = { leader, until: time + 3.5 + random() * 2.5 };
        assign(follower, chooseNext(follower, environment));
        follower.rest = 0;
        return;
      }
    }
  }

  function step(critter, dt, pet) {
    const { motion, airborne, spec, kind, position, velocity } = critter;
    const groundOnly = !airborne || spec.walker;
    // The pet: ground animals keep away with hysteresis; fliers lift off when it bounds about nearby.
    const petDistance = Math.hypot(position.x - pet.x, position.z - pet.z);
    const lively = pet.clip && LIVELY.has(pet.clip) || (pet.running ?? 0) > .3;
    const loud = pet.clip && LOUD.has(pet.clip);
    if (!airborne || spec.walker) {
      const enter = loud ? 2 : (pet.running ?? 0) > .3 ? 1.15 : .85, leave = enter + .4;
      if (!critter.fleeing && petDistance < enter && !pet.sleeping) {
        critter.fleeing = true;
        assign(critter, fleeGoal(critter, pet));
        critter.rest = 0;
      } else if (critter.fleeing && petDistance > leave) {
        critter.fleeing = false;
        assign(critter, goalFor(critter, environment));
      }
    } else if ((lively || loud) && petDistance < (loud ? 2.2 : 1) && critter.rest > 0 && critter.goal?.landed) {
      critter.rest = 0;
      assign(critter, goalFor(critter, environment));
    }
    // A flier the pet dashes after keeps out of reach: it rises and slips away.
    if (airborne && !spec.walker && (pet.chase === critter || (pet.running ?? 0) > .3) && petDistance < 1.7 && !critter.goal?.escape) {
      critter.rest = 0;
      assign(critter, escapeGoal(critter, pet));
    }
    // Crumbs: while the pet eats, a bird or a small walker may come for what falls from the bowl.
    if (pet.foodBowl && FEEDING.has(pet.clip) && !critter.fleeing && !critter.goal?.crumbs && spec.activity !== ROBOT
      && (kind === 'bird' || !airborne) && random() < dt * .3) {
      const bowl = pet.foodBowl;
      const side = bowl.x > pet.x ? 1 : -1;
      critter.rest = 0;
      assign(critter, { position: point(bowl.x + side * .58, .035, bowl.z + .26), rest: [1.8, 3], gesture: 'peck', landed: true, crumbs: true });
    }
    critter.retreat = smooth(critter.retreat, critter.fleeing ? 1 : 0, critter.fleeing ? 6 : 1.8, dt);
    if (critter.follow && simTime > critter.follow.until) {
      critter.follow = undefined;
      assign(critter, goalFor(critter, environment));
    }
    if (!critter.goal) assign(critter, chooseNext(critter, environment));
    let goal = critter.goal;
    if (goal.chase) goal.position.copy(goal.chase.position).add(scratch.set(-Math.sin(goal.chase.yaw) * .4, 0, -Math.cos(goal.chase.yaw) * .4));
    if (goal.circle) {
      const angle = simTime * 1.6 + critter.flap * .1;
      goal.position.set(goal.circle.x + Math.cos(angle) * .32, goal.circle.height + .18 + Math.sin(simTime * 2.3) * .06,
        goal.circle.z + Math.sin(angle) * .22);
      goal.until -= dt;
      if (goal.until <= 0) goal = assign(critter, landingGoal(goal.circle));
    }

    if (critter.rest > 0) {
      critter.rest -= dt;
      const brake = Math.exp(-6 * dt);
      velocity.multiplyScalar(brake);
      position.addScaledVector(velocity, dt);
      if (critter.rest <= 0) {
        assign(critter, chooseNext(critter, environment));
        critter.gesture = 'look';
      }
    } else {
      desired.subVectors(goal.position, position);
      if (groundOnly) desired.y = 0;
      const distance = Math.hypot(desired.x, desired.z);
      const restAhead = Array.isArray(goal.rest) || (goal.rest ?? 0) > 0;
      const chill = !airborne ? environment.cold ? .85 : environment.flurry ? .93 : 1 : 1;
      const cruise = motion.speed * (critter.fleeing ? 2.1 : goal.escape ? 1.8 : critter.follow ? 1.25 : 1) * chill;
      // Brake only for a declared stop at the destination; otherwise keep cruising through it.
      let speed = restAhead ? Math.min(cruise, Math.sqrt(2 * motion.accel * .8 * Math.max(0, distance - .02)) + .02) : cruise;
      const heading = Math.atan2(desired.x, desired.z);
      const error = Math.abs(wrapAngle(heading - critter.yaw));
      if (groundOnly && kind !== 'crab') speed *= .45 + .55 * Math.max(0, Math.cos(error));
      if (distance > 1e-4) desired.set(desired.x / distance * speed, 0, desired.z / distance * speed);
      else desired.set(0, 0, 0);
      // Butterflies and moths flutter: their course wavers.
      if (kind === 'butterfly' || kind === 'moth') {
        const waver = Math.sin(simTime * 3.1 + critter.flap * .3) * .6 + Math.sin(simTime * 5.3) * .3;
        desired.applyAxisAngle(THREE.Object3D.DEFAULT_UP, waver * .6);
      }
      if (airborne && !spec.walker) {
        const wind = environment.wind ?? 0;
        desired.x += wind * (kind === 'butterfly' || kind === 'moth' ? .22 : .08);
      }
      separation(critter, desired, smoothstep(.08, .45, distance));
      if (groundOnly) avoidObstacles(critter, desired);
      const change = scratch.subVectors(desired, velocity);
      change.y = 0;
      const limit = motion.accel * (critter.fleeing ? 2.2 : 1) * dt;
      if (change.length() > limit) change.setLength(limit);
      velocity.add(change);
      position.x += velocity.x * dt;
      position.z += velocity.z * dt;
      // Safety net: an animal that has barely moved for a moment counts as arrived (close by) or picks
      // somewhere else, so nothing can hold it still outside a declared rest.
      const slow = Math.hypot(velocity.x, velocity.z) < .06 && distance < (airborne && !spec.walker ? 1 : .6);
      critter.slowFor = slow ? (critter.slowFor ?? 0) + dt : 0;
      const arrived = !goal.circle && (distance < (restAhead ? .05 : .28) || (restAhead && distance < .18 && critter.slowFor > .05));
      if (!arrived && critter.slowFor > .18) {
        critter.slowFor = 0;
        assign(critter, chooseNext(critter, environment));
      }
      if (arrived) {
        if (restAhead) {
          critter.rest = restFor(goal);
          critter.gesture = goal.gesture ?? 'look';
          if (goal.feature) critter.arrivedAt = simTime;
        }
        if (goal.chase) {
          critter.signal = 1;
          if (critter.follow) critter.follow.leader.signal = 1;
          critter.follow = undefined;
        }
        if (!restAhead || critter.rest <= 0) assign(critter, chooseNext(critter, environment));
      }
    }
    // Height: ground animals stay on the ground; fliers arc up between places and settle onto perches.
    const airMode = airborne && (!spec.walker || critter.flightTrip);
    if (!airMode) {
      position.y += clamp(.035 - position.y, -.9 * dt, .9 * dt);
      velocity.y = 0;
    } else {
      const target = critter.goal.position;
      const away = Math.hypot(target.x - position.x, target.z - position.z);
      const lift = motion.lift * smoothstep(0, .9, away);
      let altitude = Math.max(target.y, .06) + lift;
      for (const box of obstacles) {
        if (position.x > box.minX - .1 && position.x < box.maxX + .1 && position.z > box.minZ - .1 && position.z < box.maxZ + .1) {
          altitude = Math.max(altitude, box.maxY + .12);
        }
      }
      if (lively && petDistance < 1.1) altitude = Math.max(altitude, 1.9);
      const climb = clamp(altitude - position.y, -.8 * dt, .9 * dt);
      position.y += climb;
      velocity.y = climb / dt;
    }
    // Ground animals stay on the island; a soft pull brings strays back.
    if (!airMode) {
      const rx = layout.rx - .42, rz = layout.rz - .16;
      const reach = Math.hypot(position.x / rx, position.z / rz);
      if (reach > 1) {
        const pull = 1 - 1 / (1 + (reach - 1) * 6 * dt * 4);
        position.x -= position.x * pull * (1 - 1 / reach);
        position.z -= position.z * pull * (1 - 1 / reach);
      }
      if (position.z < -.55) position.z += (-.55 - position.z) * Math.min(1, 4 * dt);
    }
    // Heading follows the actual travel direction at a limited rate.
    const speedNow = Math.hypot(velocity.x, velocity.z);
    if (speedNow > .03) {
      const want = Math.atan2(velocity.x, velocity.z);
      const error = wrapAngle(want - critter.yaw);
      const target = clamp(error * 7, -motion.turn, motion.turn);
      critter.yawRate = smooth(critter.yawRate, target, 14, dt);
    } else critter.yawRate = smooth(critter.yawRate, 0, 8, dt);
    critter.yaw = wrapAngle(critter.yaw + critter.yawRate * dt);
    // Flight weight, gait phases and gestures.
    const flying = airborne && (!spec.walker ? !(critter.rest > 0 && critter.goal?.landed) : airMode && position.y > .07);
    critter.fly = smooth(critter.fly, flying ? 1 : 0, flying ? 7 : 4, dt);
    if (spec.walker && airMode && critter.rest > 0 && position.y < .06) critter.flightTrip = false;
    critter.flap += dt * motion.flap * (.25 + .75 * critter.fly) * (kind === 'drone' ? 1 : critter.fly > .05 ? 1 : .15);
    if (kind === 'drone') critter.flap += dt * motion.flap * .5;
    critter.legPhase += speedNow * dt / (motion.stride ?? .05) * (1 - critter.fly);
    critter.wheelPhase -= speedNow * dt / .034;
    critter.signal = Math.max(0, critter.signal - dt * .7);
    critter.charge = smooth(critter.charge, critter.rest > 0 && critter.gesture === 'charge' ? 1 : 0, 3, dt);
  }

  function landingGoal(light) {
    const position = point(light.x + (random() - .5) * .2, light.height + .04, light.z + .12);
    return { position, rest: [1.6, 3], gesture: 'bask', landed: true };
  }

  function escapeGoal(critter, pet) {
    const away = Math.atan2(critter.position.x - pet.x, critter.position.z - pet.z);
    const x = clamp(critter.position.x + Math.sin(away) * 1.3, -layout.rx * .8, layout.rx * .8);
    const z = clamp(critter.position.z + Math.cos(away) * .8, -.6, layout.rz * .7);
    return { position: point(x, 1.35 + random() * .35, z), rest: 0, gesture: 'look', escape: true };
  }

  function fleeGoal(critter, pet) {
    let best, score = -Infinity;
    for (let index = 0; index < 10; index++) {
      const angle = Math.atan2(critter.position.x - pet.x, critter.position.z - pet.z) + (index - 4.5) * .35;
      const x = critter.position.x + Math.sin(angle) * 1.35, z = critter.position.z + Math.cos(angle) * 1.35;
      if (!insideIsland(x, z, .05)) continue;
      const value = Math.hypot(x - pet.x, z - pet.z) - (inObstacle(x, z) ? 1 : 0) - Math.abs(index - 4.5) * .05;
      if (value > score) { score = value; best = point(x, .035, z); }
    }
    return { position: best ?? groundSpot(undefined, layout.rx * .6), rest: [.6, 1.2], gesture: 'look', landed: true };
  }

  function separation(critter, out, weight = 1) {
    if (weight <= 0) return;
    for (const other of critters) {
      if (other === critter || other.perch > .5) continue;
      const dx = critter.position.x - other.position.x, dz = critter.position.z - other.position.z;
      const dy = critter.position.y - other.position.y;
      const distance = Math.hypot(dx, dz, dy * 2);
      if (distance > .34 || distance < 1e-4) continue;
      const push = (1 - distance / .34) * .5 * (other.size >= critter.size ? 1 : .4) * weight;
      out.x += dx / distance * push;
      out.z += dz / distance * push;
    }
  }

  // Scenery deflects ground animals sideways instead of stopping them; deep inside, they walk on through.
  function avoidObstacles(critter, out) {
    const { position } = critter;
    for (const box of obstacles) {
      if (box.maxY < .1) continue;
      const nx = clamp(position.x, box.minX, box.maxX), nz = clamp(position.z, box.minZ, box.maxZ);
      const dx = position.x - nx, dz = position.z - nz;
      const distance = Math.hypot(dx, dz);
      const reach = .22;
      if (distance > reach) continue;
      if (distance < 1e-4) continue;
      const strength = (1 - distance / reach) * .9;
      out.x += dx / distance * strength;
      out.z += dz / distance * strength;
      // Slide along the obstacle in the direction of travel.
      const along = out.x * -dz + out.z * dx;
      out.x += -dz / distance * Math.sign(along) * strength * .35;
      out.z += dx / distance * Math.sign(along) * strength * .35;
    }
  }

  function pose(critter, time, landing) {
    const { root, pose: p, spec, kind } = critter;
    const resting = critter.rest > 0;
    const gesture = resting ? critter.gesture : undefined;
    const dt = critter.poseTime === undefined ? 0 : Math.min(.1, Math.max(0, time - critter.poseTime));
    critter.poseTime = time;
    // With motion off the pose holds still: nothing eases while time stands still.
    const ease = (key, target, rate = 6) => { if (dt > 0) p[key] = smooth(p[key], target, rate, dt); };
    ease('peck', gesture === 'peck' || gesture === 'drink' ? Math.max(0, Math.sin(time * 5.2)) : 0, 10);
    ease('tuck', gesture === 'tuck' ? 1 : 0, 2.5);
    ease('sniff', gesture === 'sniff' ? 1 : 0, 5);
    ease('sit', gesture === 'sit' ? 1 : 0, 4);
    ease('dig', gesture === 'dig' ? 1 : 0, 3);
    ease('look', resting ? Math.sin(time * .9 + critter.flap * .05) * (gesture === 'look' ? 1 : .4) : 0, 3);
    ease('flick', kind === 'bird' && resting ? Math.max(0, Math.sin(time * 3.7)) ** 6 : 0, 12);
    ease('fluff', spec.cold && environment.cold ? 1 : environment.cold ? .5 : 0, 1.2);
    ease('glide', kind === 'squirrel' && critter.fleeing ? 1 : 0, 3);
    const speedNow = Math.hypot(critter.velocity.x, critter.velocity.z);
    ease('gait', clamp(speedNow / Math.max(.1, critter.motion.speed * .6), 0, 1.2), 8);
    const accel = critter.motion.speed > 0 ? clamp(speedNow / critter.motion.speed, 0, 1.4) : 0;
    ease('pitch', airborne(critter) ? accel * .25 - clamp(critter.velocity.y, -1, 1) * .35 : 0, 5);
    ease('bank', airborne(critter) ? clamp(-critter.yawRate * .12, -.6, .6) : 0, 5);
    p.fly = critter.fly;
    p.flap = critter.flap;
    p.legPhase = critter.legPhase;
    p.wheelPhase = critter.wheelPhase;
    p.basking = gesture === 'bask' || (kind === 'butterfly' && resting && environment.sunny);
    p.signal = Math.max(critter.signal, gesture === 'signal' ? .7 : 0);
    p.charge = critter.charge;
    p.time = time;
    // Place the root: free position, or blended onto the pet's head while visiting.
    root.position.copy(critter.position);
    let yaw = critter.yaw;
    if (kind === 'crab') {
      // Crabs scuttle sideways: keep whichever side is closer, so the body does not swing round.
      const other = -critter.crabSide;
      const keep = Math.abs(wrapAngle(yaw - critter.crabSide - root.rotation.y));
      if (Math.abs(wrapAngle(yaw - other - root.rotation.y)) + .6 < keep) critter.crabSide = other;
      // The body turns towards the new side at a crab's pace instead of flipping.
      const wanted = yaw - critter.crabSide;
      critter.shown = critter.shown === undefined ? wanted
        : critter.shown + clamp(wrapAngle(wanted - critter.shown), -3.5 * dt, 3.5 * dt);
      yaw = critter.shown;
    }
    if (critter.perch > 0 && landing) {
      const weight = critter.perch;
      perchSpot.set(landing.x, landing.y + (kind === 'drone' ? .08 : .02), landing.z);
      root.position.lerp(perchSpot, weight);
      root.position.y += Math.sin(weight * Math.PI) * .35;
      yaw += wrapAngle(landing.facing - yaw) * weight;
      const resting = weight > .98 ? 1 : 0;
      p.fly = p.fly * (1 - resting);
      p.basking = resting > 0 && kind === 'butterfly';
    }
    root.rotation.y = yaw;
    critter.rig(p);
    critter.bounds.center.copy(root.position);
    if (!critter.airborne) critter.bounds.center.y += .1;
  }

  const airborne = (critter) => critter.airborne && critter.fly > .2;

  function paint(time, motion, pet, landing, env = {}) {
    environment = env;
    if (lastTime === undefined || time < lastTime) lastTime = time;
    let dt = Math.min(.1, time - lastTime);
    lastTime = time;
    if (motion) {
      accumulator += dt;
      while (accumulator >= STEP - 1e-9) {
        accumulator -= STEP;
        simTime += STEP;
        // Visits and company are decided on the simulation's own clock, step by step, so the animals do
        // the same at 30 and at 60 frames a second.
        scheduleVisit(simTime, pet, landing);
        scheduleSocial(simTime);
        for (const critter of critters) {
          if (critter.perch >= 1) continue;
          step(critter, STEP, pet);
        }
      }
    } else dt = 0;
    for (const critter of critters) {
      pose(critter, simTime, landing);
      const arrival = simTime - critter.arrivedAt;
      critter.contactAge = motion && critter.perch === 0 && critter.retreat < .18 && arrival >= 0 && arrival < 1.52 ? arrival : -1;
    }
  }

  const hitPoint = new THREE.Vector3();
  const nearbyRadius = 2.25;

  function pick(ray, limit) {
    let target;
    for (const critter of critters) {
      if (!ray.intersectSphere(critter.bounds, hitPoint)) continue;
      const distance = ray.origin.distanceTo(hitPoint);
      if (distance >= limit) continue;
      limit = distance;
      target = critter;
    }
    return target;
  }

  function nearby(x, z) {
    return critters.find(({ root }) => Math.hypot(root.position.x - x, root.position.z - z) < nearbyRadius);
  }

  function contact(feature) {
    return critters.find((critter) => critter.target === feature)?.contactAge ?? -1;
  }

  // The flier resting on the pet's head, once it has landed.
  function perched() {
    return visitor?.state === 'perched' ? visitor.critter : undefined;
  }

  // Small spheres standing in for each critter's body, for ambient occlusion.
  function occluders() {
    return critters.map(({ bounds, airborne: flier }) => ({ center: bounds.center, radius: flier ? .07 : .09 }));
  }

  return { paint, pick, nearby, contact, perched, occluders, critters };
}

function easeInOut(value, start, end) {
  const t = clamp((value - start) / (end - start), 0, 1);
  return t * t * (3 - 2 * t);
}

export const WILDLIFE_SPECIES = SPECIES;
export const WILDLIFE_POPULATIONS = POPULATIONS;
