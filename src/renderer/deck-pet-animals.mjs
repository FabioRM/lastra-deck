import * as THREE from '../../node_modules/three/build/three.module.js';
import { makeRobot } from './deck-pet-cyber.mjs';
import { emotionPose, sampleClip } from './deck-pet-behavior.mjs';

const ANIMALS = {
  fox: { coat: '#ee9553', cream: '#ffe5bb', paws: '#5e3c36', ears: 'pointed', earBack: '#6a4036', earHeight: 1.08 },
  rabbit: { coat: '#e0bbea', cream: '#fff0eb', paws: '#ba84ca', ears: 'long' },
  cat: { coat: '#a8bce1', cream: '#edf2ff', paws: '#6e87b4', ears: 'pointed', earTufts: true, earHeight: .92 },
  // The red panda's ears are large and triangular, white inside and dark rust behind.
  panda: { coat: '#c66a43', cream: '#ffe7c3', paws: '#603a3e', ears: 'pointed', earBack: '#8a4430', earInner: '#fff1dc',
    earWidth: 1.3, earHeight: .86 },
  axolotl: { coat: '#f4abd0', cream: '#ffdfeb', paws: '#db83b6', ears: 'gills' },
  penguin: { coat: '#303f67', cream: '#fff2df', paws: '#eb9e5b', ears: 'none' },
};

function gills(model, rig, outer, inner) {
  const { mesh, link } = model;
  for (const [x, y, z] of [[.45, .53, -.11], [.53, .25, -.02], [.44, -.04, .015]]) {
    const middle = [x * .63, y * .55, z];
    link(rig, 'column', outer, [0, 0, 0], middle, .069);
    link(rig, 'column', outer, middle, [x, y, z], .048);
    mesh(rig, 'ball', outer, middle, [.071, .074, .074]);
    for (let tuft = 0; tuft < 3; tuft++) {
      const amount = .55 + tuft * .21;
      const plume = mesh(rig, 'ball', inner, [x * amount, y * amount + .06, z + .016], [.066, .155 - tuft * .016, .053]);
      plume.rotation.z = -.78 - y * .3;
    }
    mesh(rig, 'ball', '#ffd6e6', [x, y, z], [.056, .06, .055]);
  }
}

function earRig(model, head, side, palette) {
  const { coat, cream, paws, ears } = palette;
  const { group, mesh } = model;
  const rig = group(head, side * (ears === 'gills' ? .58 : .40), ears === 'gills' ? .23 : .56, -.096);
  rig.rotation.z = -side * (ears === 'long' ? .19 : .27);
  if (ears === 'gills') {
    rig.scale.x = side;
    gills(model, rig, paws, '#f79fc3');
  } else if (ears === 'long') {
    mesh(rig, 'ball', coat, [0, .29, 0], [.22, .49, .17]);
    mesh(rig, 'ball', '#ffb2c3', [0, .31, .12], [.122, .345, .076]);
  } else {
    const width = palette.earWidth ?? 1, inner = palette.earInner;
    mesh(rig, 'cone', palette.earBack ?? coat, [0, .18, 0], [.24 * width, .58 * (palette.earHeight ?? 1), .176]);
    const lining = mesh(rig, 'cone', inner ?? '#ffb4b7', [0, inner ? .16 : .15, .103],
      [(inner ? .19 : .126) * width, (inner ? .46 : .35) * (palette.earHeight ?? 1), .081]);
    if (!inner) lining.material.userData.nightGlow = .7;
    if (palette.earTufts) mesh(rig, 'cone', cream, [0, .47 * (palette.earHeight ?? 1), 0], [.05, .14, .04]);
  }
  return { rig, side, tilt: rig.rotation.z };
}

function makeTail(model, body, species, { coat, cream, paws }) {
  const { group, mesh, geometry } = model;
  const tail = group(body, .27, .17, -.29);
  if (species === 'fox' || species === 'panda') {
    const puff = group(tail, .41, .21, -.12);
    puff.rotation.z = .38;
    // The fox's brush is fuller; the red panda's longer and thinner.
    puff.scale.set(species === 'fox' ? 1.12 : 1.18, species === 'fox' ? 1.12 : .92, species === 'fox' ? 1.12 : .92);
    mesh(puff, 'ball', coat, [.04, 0, 0], [.61, .245, .255]);
    if (species === 'panda') {
      for (const [x, width, height] of [[-.21, .12, .221], [.06, .14, .257], [.36, .127, .222]]) {
        mesh(puff, 'ball', '#925044', [x, 0, .002], [width, height, height * 1.09]);
      }
    }
    mesh(puff, 'ball', species === 'fox' ? cream : paws, [.445, 0, -.006], [.223, .174, .195]);
  } else if (species === 'rabbit') {
    mesh(tail, 'ball', cream, [-.49, .10, -.11], [.23, .23, .22]);
  } else if (species === 'axolotl') {
    const fin = group(tail, .34, .20, -.15);
    mesh(fin, 'ball', coat, [.25, .035, 0], [.53, .137, .153]).rotation.z = .31;
    mesh(fin, 'ball', paws, [.40, .172, -.011], [.44, .226, .067]).rotation.z = .39;
    mesh(fin, 'ball', '#ffe0ed', [.49, .17, .034], [.272, .054, .032]).rotation.z = .4;
  } else if (species === 'cat') {
    const curve = new THREE.CatmullRomCurve3([[0, 0, 0], [.40, .07, -.12], [.67, .38, -.13], [.66, .65, -.12],
      [.49, .68, -.09]].map((point) => new THREE.Vector3(...point)));
    mesh(tail, geometry('cat tail', () => new THREE.TubeGeometry(curve, 22, .092, 10)), coat, [0, 0, 0], [1, 1, 1]);
    mesh(tail, 'ball', paws, [.49, .68, -.09], [.097, .097, .097]);
  }
  return tail;
}

function makeAnimal(model, scene, species) {
  const { group, mesh, link } = model;
  const palette = ANIMALS[species];
  const { coat, cream, paws } = palette;
  const penguin = species === 'penguin';
  const axolotl = species === 'axolotl';
  const root = group(scene, .25, 0, .57);
  const body = group(root);
  // The cat's body is longer and the red panda's lower than the other furry pets'.
  const cat = species === 'cat', low = species === 'panda' ? .06 : 0;
  mesh(body, 'ball', coat, [0, .54 - low, cat ? -.17 : -.11], [.47, .56 - low, cat ? .50 : .415]);
  mesh(body, 'ball', species === 'panda' ? '#3a2428' : cream, [0, .46 - low * .8, .21], [penguin ? .365 : .304, penguin ? .442 : .365, .226]);
  const head = group(body, 0, (axolotl ? .93 : 1.03) - low, .152);
  mesh(head, 'ball', coat, [0, .25, 0], [axolotl ? .68 : cat ? .60 : .631, cat ? .47 : .49, .531]);
  // A cat's head narrows to the chin under wide cheeks, so it reads as a soft triangle.
  if (cat) for (const side of [-1, 1]) mesh(head, 'ball', coat, [side * .26, .12, .12], [.27, .21, .3]);
  const eyes = [];
  const brows = [];
  const ears = [];
  const limbs = [];
  const blush = [];
  const feet = [];
  for (const side of [-1, 1]) {
    // Each paw sits on its own pivot so it can lift and swing with the stride.
    const footRig = group(body, side * .279, .128, .295);
    footRig.rotation.y = side * .11;
    mesh(footRig, 'ball', paws, [0, 0, 0], [.193, .125, .255]);
    feet.push({ rig: footRig, side, y: .128, z: .295 });
    const arm = group(body, side * .369, .63, .088);
    mesh(arm, 'ball', penguin || axolotl ? coat : paws, [0, -.215, .05],
      [penguin ? .121 : .135, penguin ? .323 : .233, axolotl ? .109 : .167]);
    // The axolotl's thin fingers, spread at the end of each arm.
    if (axolotl) {
      for (const finger of [-1, 0, 1]) {
        mesh(arm, 'ball', palette.paws, [finger * .045, -.43, .085 + Math.abs(finger) * -.012], [.017, .05, .017]).rotation.z = finger * .35;
      }
    }
    if (!penguin && !axolotl) mesh(arm, 'ball', coat, [0, -.13, .003], [.141, .18, .147]);
    limbs.push({ rig: arm, side });
    if (palette.ears !== 'none') ears.push(earRig(model, head, side, palette));

    if (penguin || species === 'panda') {
      const patch = mesh(head, 'ball', cream, [side * .243, penguin ? .247 : .331, .378],
        [penguin ? .31 : .12, penguin ? .304 : .065, .141]);
      patch.rotation.z = side * .15;
    }
    if (species === 'fox' || species === 'panda') {
      mesh(head, 'ball', cream, [side * .372, .105, .319], [.207, .135, .198]).rotation.z = side * .33;
    }
    // The red panda's tear marks run down from the eyes.
    if (species === 'panda') mesh(head, 'ball', '#7a3a2e', [side * .27, .17, .48], [.045, .1, .02]).rotation.z = side * .25;
    // The rabbit's long hind feet.
    if (species === 'rabbit') footRig.scale.set(1, 1, 1.28);
    if (!penguin) mesh(head, 'ball', cream, [side * .144, .095, .366], [axolotl ? .29 : .258, .201, .197]);
    const eye = group(head, side * (axolotl ? .28 : .263), .292, penguin ? .50 : .470);
    const dark = '#241b2e';
    // The axolotl's eyes are small, round and lidless.
    const size = axolotl ? .64 : 1;
    const iris = mesh(eye, 'ball', dark, [0, 0, 0], [.107 * size, (axolotl ? .107 : .135) * size, .049], 'eye');
    iris.rotation.y = side * .17;
    mesh(eye, 'ball', '#fff8e9', [-.035 * size, .046 * size, .047], [.032 * size, .035 * size, .015], 'glow');
    mesh(eye, 'ball', '#e3c9f0', [.030 * size, -.049 * size, .042], [.015 * size, .016 * size, .01], 'glow');
    eyes.push(eye);
    brows.push(mesh(head, 'ball', paws, [side * (axolotl ? .28 : .263), .487, penguin ? .49 : .463],
      [.061, .015, .019]));
    const cheek = mesh(head, 'ball', '#e88b9c', [side * .39, .146, penguin ? .483 : .441], [.087, .045, .025]);
    cheek.rotation.y = side * .35;
    cheek.material.userData.nightGlow = .85;
    blush.push(cheek);
    if (species === 'cat') {
      for (const offset of [-1, 1]) {
        link(head, 'column', paws, [side * .41, .127, .46], [side * .61, .129 + offset * .058, .43], .011);
      }
    }
    if (axolotl) {
      for (let spot = 0; spot < 3; spot++) {
        const radius = .016 + spot * .006;
        mesh(head, 'ball', '#ffc3e2', [side * (.37 + spot * .06), .20 + spot * .046, .46 - spot * .041],
          [radius, radius, .015]).material.userData.nightGlow = 1;
      }
    }
  }
  const mouth = group(head, 0, .079, penguin ? .574 : .561);
  mesh(mouth, 'ball', penguin ? '#e28b52' : '#823f60', [0, 0, 0], [.064, .033, .023]);
  if (species === 'fox') mesh(head, 'ball', cream, [0, .135, .5], [.17, .115, .17]);
  if (penguin) {
    const beak = mesh(head, 'cone', '#ffb24a', [0, .15, .63], [.075, .2, .06]);
    beak.rotation.x = Math.PI / 2;
  } else if (!axolotl) {
    mesh(head, 'ball', '#4a2f40', [0, .156, species === 'fox' ? .64 : .565], [.078, .048, .047]);
    mesh(head, 'ball', '#d2988f', [-.023, .177, species === 'fox' ? .675 : .602], [.021, .014, .012]);
  }
  // The axolotl's crest runs along its back to the tail fin.
  if (axolotl) mesh(body, 'ball', palette.paws, [0, .98, -.24], [.045, .17, .32]);
  if (species === 'cat') {
    for (const [x, size] of [[0, .115], [-.122, .075], [.122, .075]]) {
      mesh(head, 'ball', paws, [x, .596, .373], [.040, size, .026]).rotation.x = -.56;
    }
  }
  const tail = makeTail(model, body, species, palette);
  return { root, body, head, eyes, brows, ears, limbs, feet, tail, mouth, blush, species, center: .54 };
}

export function makeCompanion(model, scene, species) {
  const mechanical = !Object.hasOwn(ANIMALS, species);
  const pet = mechanical ? makeRobot(model, scene, species) : makeAnimal(model, scene, species);
  const stains = model.group(pet.body);
  const dirt = model.track(new THREE.MeshBasicMaterial({ color: mechanical ? '#5c535b' : '#624d46', transparent: true, depthWrite: false }));
  for (const [x, y, z, size] of [[-.24, .53, .358, .075], [-.18, .46, .411, .047], [.23, .51, .381, .059], [.19, .69, .37, .036]]) {
    const spot = model.mesh(stains, 'ball', dirt, [x, y, z], [size, size * .64, .028]);
    spot.rotation.set(-.14, x * 1.25, x * 3.15);
  }
  return { ...pet, stains, dirt };
}

const clamp = (number) => Math.min(1, Math.max(0, number));
const smooth = (number) => {
  const value = clamp(number);
  return value * value * (3 - 2 * value);
};
export const easeInOut = (age, start, end) => smooth((age - start) / (end - start));
export const pulse = (age, start, peak, end) => easeInOut(age, start, peak) * (1 - easeInOut(age, peak, end));

// Pets that follow a scent along the ground as they walk.
const SCENT_FOLLOWERS = new Set(['fox', 'rabbit', 'robodog']);
export function arc(age, start, end) {
  return age > start && age < end ? Math.sin((age - start) / (end - start) * Math.PI) : 0;
}

const CLIP_CHANNELS = ['lift', 'shift', 'lean', 'turn', 'squash', 'pitch', 'yaw', 'tilt', 'chew', 'open', 'eyes', 'wag', 'paw', 'paws',
  'arms', 'shake', 'roll', 'scratch', 'pant', 'dizzy'];
const FEELING_CHANNELS = ['wag', 'cheeks', 'lid', 'smile', 'perk', 'droop', 'bounce', 'brow', 'pitch', 'tilt', 'open'];
// Whole turns: a spin or roll that ends at 2π is the same pose as 0, so a blend never unwinds it.
const TURNING = new Set(['turn', 'roll']);
const CROSSFADE = .28;

// Clip channels with a short cross-fade whenever the clip changes, restarts or is interrupted, so
// one gesture flows into the next and an interrupted roll or jump settles instead of snapping.
function blendClip(motor, clip, age, time, previous = time) {
  const sampled = sampleClip(clip, age);
  if (clip !== motor.clip || age + 1e-6 < (motor.clipAge ?? 0)) {
    motor.from = { ...(motor.out ?? {}) };
    // The fade starts at the last pose drawn: after a long pause it is already complete.
    motor.fadeAt = previous;
    motor.clip = clip;
  }
  motor.clipAge = age;
  const weight = easeInOut(time - (motor.fadeAt ?? -10), 0, CROSSFADE);
  const out = {};
  for (const channel of CLIP_CHANNELS) {
    const target = sampled[channel] ?? 0;
    let from = motor.from?.[channel] ?? target;
    if (TURNING.has(channel)) from -= Math.round((from - target) / (Math.PI * 2)) * Math.PI * 2;
    out[channel] = from + (target - from) * weight;
  }
  motor.out = out;
  return out;
}

// Slow channels (moods, needs) ease towards their new value instead of switching.
function easeChannels(store, target, channels, rate, dt) {
  const k = 1 - Math.exp(-rate * dt);
  for (const channel of channels) {
    const goal = target[channel] ?? 0;
    store[channel] = store[channel] === undefined ? goal : store[channel] + (goal - store[channel]) * k;
  }
  return store;
}

// Per-pet state for natural timing: randomised blinks, idle glances and springy ears and tail.
function motorOf(pet, time) {
  if (!pet.motor) {
    let seed = 0x9e3779b9 ^ (pet.species?.length ?? 3) * 2654435761;
    const random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32);
    pet.motor = { random, time, blinkAt: -10, nextBlink: time + 1.4, lookAt: time + 2, lookYaw: 0, lookPitch: 0,
      headYaw: 0, headPitch: 0, earVelocity: 0, earLag: 0, tailVelocity: 0, tailLag: 0,
      gait: 0, travelled: undefined, twitchAt: -10, nextTwitch: time + 3, twitchSide: 1,
      idlePhase: 0, wagPhase: 0, feeling: {}, needs: {}, gaze: { face: 0, yaw: 0, pitch: 0 }, sleep: 0 };
  }
  return pet.motor;
}

const TAIL_WRAP = { panda: 1.25, fox: 1.1, cat: .9 };

export function poseCompanion(pet, time, motion, clip, age, movement, needs, emotion) {
  const { sleeping, walking: pace, turn, gaze, x, z, elevation = 0, yawRate = 0, stride: travelled, running = 0, wind = 0, slide = 0,
    perch = 0 } = movement;
  // On its belly the penguin slides rather than steps.
  const walking = pace * (1 - slide);
  const first = !pet.motor;
  const motor = motorOf(pet, time);
  const previous = Math.min(motor.time, time);
  const dt = Math.min(.1, Math.max(0, time - motor.time));
  motor.time = time;
  // With motion off the pet holds its pose; only its place on the island follows the walk.
  if (!motion && !first && motor.posed) {
    pet.root.position.x = x;
    pet.root.position.z = z;
    return;
  }
  motor.posed = true;
  const { lift, shift, lean, turn: spin, squash, pitch, yaw, tilt, chew, open, eyes, wag, paw, paws, arms, shake,
    roll, scratch, pant, dizzy } = blendClip(motor, clip, age, time, previous);
  const { wag: feelingWag, cheeks, lid, smile, perk, droop, bounce, brow, pitch: feelingPitch, tilt: feelingTilt,
    open: feelingOpen } = easeChannels(motor.feeling, emotionPose(emotion, clip, age, time), FEELING_CHANNELS, first ? 1e3 : 4.5, dt || (first ? 1 : 0));
  const { tired, lowMood, hungry, dirty } = easeChannels(motor.needs, {
    tired: Math.max(clamp((59 - (needs?.energy ?? 80)) / 45), clamp((53 - (needs?.health ?? 100)) / 53)),
    lowMood: clamp((51 - (needs?.joy ?? 88)) / 38),
    hungry: clamp((53 - (needs?.fullness ?? 84)) / 38),
    dirty: clamp((52 - (needs?.hygiene ?? 90)) / 36),
  }, ['tired', 'lowMood', 'hungry', 'dirty'], first ? 1e3 : 1.2, dt || (first ? 1 : 0));
  const relaxed = 1 - tired * .47;
  // Breathing and tail wagging accumulate their phase, so a change of pace never makes them jump.
  motor.idlePhase += dt * (2.6 - tired * 1.1);
  motor.wagPhase += dt * (2.15 + 4 * (wag + feelingWag));
  const idle = motion ? Math.sin(motor.idlePhase) : 0;
  const tailWag = motion ? Math.sin(motor.wagPhase + shift) : 0;
  // Lying down and getting up take about a second, whichever way the nap starts or ends.
  motor.sleep = first ? (sleeping ? 1 : 0) : motor.sleep + ((sleeping ? 1 : 0) - motor.sleep) * (1 - Math.exp(-dt * (sleeping ? 2.6 : 3.4)));
  // Blinks come at irregular intervals, sometimes in pairs, and slow down when the pet is tired.
  if (motion && time >= motor.nextBlink) {
    motor.blinkAt = time;
    motor.nextBlink = time + (motor.random() < .18 ? .3 : 1.9 + motor.random() * (3.6 - tired * 1.2));
  } else if (!motion) motor.nextBlink = time + 1;
  const blink = motion ? pulse(time - motor.blinkAt, 0, .07, .17 + tired * .2) : 0;
  // The gait follows the ground covered, so the paws no longer slide. A run lengthens the stride, so the
  // phase is accumulated rather than derived from the distance and never jumps when the pace changes.
  const strideLength = (pet.species === 'rabbit' ? .62 : .36) * (1 + running * .55);
  if (Number.isFinite(travelled) && !pet.hover) {
    const covered = motor.travelled === undefined ? 0 : Math.max(0, travelled - motor.travelled);
    motor.gait += Math.min(covered, .5) / strideLength * Math.PI * 2;
    motor.travelled = travelled;
  } else motor.gait += dt * (pet.hover ? 9 : pet.species === 'rabbit' ? 12 : 15) * relaxed;
  const gaitPhase = motor.gait;
  const step = motion ? Math.sin(gaitPhase) * walking : 0;
  const bob = (pet.hover ? .038 : pet.species === 'rabbit' ? .17 : pet.species === 'penguin' ? .045 : .098) * (1 + running * .7);
  const hover = pet.hover ? pet.hover + idle * .041 : 0;
  const vibration = motion ? Math.sin(age * 29) * shake : 0;
  // A single ear flicks now and then, as if at a fly or a faraway sound.
  if (motion && !sleeping && time >= motor.nextTwitch) {
    motor.twitchAt = time;
    motor.twitchSide = motor.random() < .5 ? -1 : 1;
    motor.nextTwitch = time + 3.4 + motor.random() * 5.2;
  }
  const flick = motion ? pulse(time - motor.twitchAt, 0, .06, .24) : 0;
  const breeze = motion ? wind * (.6 + .4 * Math.sin(time * 1.7)) : 0;
  const sniff = motion && !clip ? Math.sin(time * 9) * pulse(time % 4.5, 1.93, 2.23, 2.55) * hungry : 0;
  // On a scent: a fox and a rabbit lower their nose to the ground every couple of metres as they walk,
  // and the robot dog sweeps its scanner down the same way; at rest a rabbit's nose twitches.
  const scent = motion && !clip && !running && SCENT_FOLLOWERS.has(pet.species)
    ? pulse((travelled ?? 0) % 2.6, 0, .14, .46) * Math.min(1, walking * 3) : 0;
  const twitch = motion && !clip && pet.species === 'rabbit' && walking < .05 && !sleeping ? Math.sin(time * 21) * .011 : 0;
  const mouth = Math.max(open, feelingOpen, chew * (.56 + Math.sin(age * 23) * .44));
  const direction = turn ?? 0;
  let faceAngle = .33 + direction;
  const looking = { face: 0, yaw: 0, pitch: 0 };
  if (gaze) {
    const dx = gaze.x - x;
    const dz = gaze.z - z;
    const offset = THREE.MathUtils.euclideanModulo(Math.atan2(dx, dz) - faceAngle + Math.PI, Math.PI * 2) - Math.PI;
    const turnTo = THREE.MathUtils.clamp(offset, -.91, .91);
    looking.face = turnTo * gaze.weight;
    looking.yaw = THREE.MathUtils.clamp(offset - turnTo, -.62, .62) * gaze.weight;
    const angle = Math.atan2(gaze.y - 1.22, Math.max(.2, Math.hypot(dx, dz)));
    looking.pitch = THREE.MathUtils.clamp(-angle - (gaze.sky ? .31 : 0), -.60, .39) * gaze.weight;
  }
  // The head and body follow what holds the pet's attention smoothly, whatever starts or stops it.
  easeChannels(motor.gaze, looking, ['face', 'yaw', 'pitch'], first ? 1e3 : 6.5, dt || (first ? 1 : 0));
  faceAngle += motor.gaze.face;
  const gazeYaw = motor.gaze.yaw;
  const gazePitch = motor.gaze.pitch;

  // A lunge or hop in a gesture goes the way the pet faces, not sideways across the screen.
  pet.root.position.set(x + Math.sin(faceAngle) * shift * .67 + vibration * .012,
    elevation + lift + hover + Math.abs(step) * bob + Math.abs(lean) * .11 + Math.max(0, idle) * bounce * (1 - walking) + slide * .15,
    z + Math.cos(faceAngle) * shift * .67 - Math.abs(shift) * .05);
  // Idle glances: small head turns that change every few seconds when nothing holds the pet's attention.
  const resting = motion && !gaze && !clip && walking < .05 && !sleeping;
  if (resting && time >= motor.lookAt) {
    motor.lookAt = time + 1.5 + motor.random() * 2.8;
    const glance = motor.random();
    motor.lookYaw = glance < .3 ? 0 : (motor.random() - .5) * .7;
    motor.lookPitch = (motor.random() - .4) * .22;
  }
  const settle = 1 - Math.exp(-dt * 6);
  motor.headYaw += ((resting ? motor.lookYaw : 0) - motor.headYaw) * settle;
  motor.headPitch += ((resting ? motor.lookPitch : 0) - motor.headPitch) * settle;
  // Ears and tail trail the body's turn and spring back.
  const spring = (lag, velocity, target, stiffness, damping) => {
    const acceleration = (target - lag) * stiffness - velocity * damping;
    const next = velocity + acceleration * dt;
    return [lag + next * dt, next];
  };
  [motor.earLag, motor.earVelocity] = spring(motor.earLag, motor.earVelocity, -yawRate * .07 + step * .05, 90, 9);
  [motor.tailLag, motor.tailVelocity] = spring(motor.tailLag, motor.tailVelocity, -yawRate * .16, 60, 7);
  // Species gaits: the penguin waddles from foot to foot, the axolotl swings its body and tail,
  // the drone pitches into its flight and banks through turns, and every pet leans into a run.
  const waddle = pet.species === 'penguin' ? Math.sin(gaitPhase) * .17 * walking : step * .047;
  const bank = pet.hover ? THREE.MathUtils.clamp(-yawRate * .05, -.22, .22) * walking : 0;
  pet.root.rotation.set(0, faceAngle + spin, lean + waddle + bank);
  const wiggle = pet.species === 'axolotl' && motion ? Math.sin(gaitPhase) * .14 * walking : 0;
  const center = pet.center ?? .54;
  pet.body.rotation.set((pet.hover ? walking * .22 + running * .08 : running * .11) + slide * 1.25, wiggle, roll);
  pet.body.position.set(center * Math.sin(roll), center * (1 - Math.cos(roll)), 0);
  const panting = motion ? Math.sin(time * 17) * .034 * pant : 0;
  pet.body.scale.set(1 + squash * .29 - lift * .08, 1 + idle * .028 - squash + lift * .13 - tired * .075 + panting, 1 + squash * .22);
  const itch = motion ? Math.sin(age * 31) * scratch : 0;
  const wobble = motion ? dizzy : 0;
  pet.head.rotation.set(pitch + gazePitch + feelingPitch + (tired * .10 + lowMood * .06) + step * .053 + sniff * .13 + scent * .36 + twitch + motor.headPitch
    + Math.cos(time * 7) * .10 * wobble - running * .08 - slide * .95,
  yaw + gazeYaw + vibration * .24 + motor.headYaw - yawRate * .05 - wiggle * .6,
  tilt + feelingTilt + .032 * tailWag + vibration * .16 - motor.headYaw * .18 + itch * .035 + Math.sin(time * 7) * .22 * wobble);
  pet.tail.rotation.set(tailWag * .055 - lowMood * .16 + running * .24,
    tailWag * (.14 + (wag + feelingWag) * .42) * relaxed + lift * .42 + motor.tailLag
      + (pet.species === 'axolotl' ? Math.sin(gaitPhase - 1.2) * .42 * walking : 0) + Math.sin(time * 2.7) * breeze * .12
      // Asleep, the red panda, the fox and the cat wrap their tail round their body.
      - motor.sleep * (TAIL_WRAP[pet.species] ?? 0),
    lean * .27 + lift * .20);
  // Paws step in turn while walking (a rabbit hops with both together).
  // The rover's tread cleats run backwards along the top of the track as it drives.
  // Turning on the spot drives the two tracks in opposite directions.
  motor.spin = (motor.spin ?? 0) + yawRate * dt * .29;
  for (const cleat of pet.treads ?? []) {
    const side = Math.sign(cleat.mesh.position.x) || 1;
    cleat.mesh.position.z = cleat.start + THREE.MathUtils.euclideanModulo(cleat.base - cleat.start - (travelled ?? 0) * 1.1
      + side * motor.spin * 1.1, cleat.span);
  }
  for (const foot of pet.feet ?? []) {
    const offset = pet.species === 'rabbit' ? 0 : foot.side < 0 ? 0 : Math.PI;
    const cycle = gaitPhase + offset;
    const lift = motion ? Math.max(0, Math.sin(cycle)) * walking : 0;
    foot.rig.position.y = foot.y + lift * .085;
    foot.rig.position.z = foot.z + (motion ? Math.cos(cycle) * walking * .075 : 0);
    foot.rig.rotation.x = -lift * .45;
  }
  pet.mouth.scale.set(1 + mouth * .11 + smile, 1 + mouth * 2.3 - smile * .50, 1);
  pet.stains.visible = dirty > .03;
  pet.dirt.opacity = dirty * .49;
  // Without eyelids the axolotl never blinks or droops its lids; it only narrows its eyes in a gesture.
  const lidless = pet.species === 'axolotl';
  for (const [index, eye] of pet.eyes.entries()) {
    const side = index === 0 ? -1 : 1;
    eye.scale.y = Math.max(.065, 1 - (lidless ? eyes : Math.max(eyes, blink * .94, lid + tired * .15 + lowMood * .07)));
    eye.rotation.z = side * (brow * .43 + motor.sleep * .08);
    if (pet.brows) {
      pet.brows[index].rotation.z = side * brow;
      pet.brows[index].position.y = .474 + perk * .15 - droop * .045;
    }
  }
  if (pet.tailLight) {
    // The robot dog's tail light flares at each end of the wag, brighter the happier the dog, and dims
    // while it charges.
    const flare = .42 + .58 * Math.abs(tailWag) * Math.min(1, .45 + wag + feelingWag);
    pet.tailLight.color.set(pet.faceColor).multiplyScalar(flare * (1 - motor.sleep * .6));
  }
  if (pet.scanBeam) {
    // The scanner's beam shows while the robot dog sweeps it down to the ground on a scent.
    pet.scanBeam.visible = scent > .02;
    pet.scanBeam.children[0].material.opacity = .30 * scent;
    pet.scanBeam.rotation.y = Math.sin(time * 5.5) * .32;
  }
  if (pet.faceLight) {
    // The robot's display fades to its new colour.
    const ink = faceInk.set(ROBOT_EMOTION_INK[emotion] ?? pet.faceColor);
    if (first || !dt) pet.faceLight.color.copy(ink);
    else pet.faceLight.color.lerp(ink, 1 - Math.exp(-dt * 4));
  }
  for (const cheek of pet.blush) cheek.scale.set(.087 + (wag + cheeks) * .033, .045 + (wag + cheeks) * .023, .025);
  // A rabbit lays its ears back along its back when it rests, sleeps or is content, and lifts them again
  // when it is alert; the change takes about a second.
  const earsDown = pet.species === 'rabbit' && (sleeping || ['curl', 'loaf', 'rest', 'sigh'].includes(clip)
    || emotion === 'relaxed' || emotion === 'sleepy') ? 1 : 0;
  motor.earsBack = first || !dt ? earsDown : (motor.earsBack ?? 0) + (earsDown - (motor.earsBack ?? 0)) * (1 - Math.exp(-dt * 2.6));
  for (const ear of pet.ears) {
    const twitch = ear.side === motor.twitchSide ? flick : 0;
    const flutter = Math.sin(time * 13 + ear.side * 1.7) * breeze * .05;
    ear.rig.rotation.x = .12 * step + squash * .41 - lift * .43 + tired * .16 + droop * .39 - perk * .34 + vibration * .28 + motor.earLag * .6
      - running * .36 - twitch * .26 + flutter + motor.earsBack * 1.15;
    ear.rig.rotation.z = ear.tilt + ear.side * (.039 * idle + lift * .23 + tired * .125 + droop * .35 - perk * .29 + twitch * .34 + running * .16)
      + motor.earLag + flutter * .6;
  }
  // The rover's pincers open as an arm reaches out and close as it takes hold (the chewing beat of a
  // snack), so it picks things up rather than eating them.
  const grip = clamp(Math.max(Math.abs(paw), arms, paws) * 1.5 - chew * 1.3);
  for (const pincer of pet.pincers ?? []) {
    pincer.rig.position.x = pincer.x + pincer.finger * grip * .035;
    pincer.rig.rotation.z = -pincer.finger * grip * .42;
  }
  for (const { rig, side } of pet.limbs) {
    const wave = Math.max(0, paw * side);
    rig.rotation.z = side * (.23 + (lift * (pet.species === 'penguin' ? 1.4 : 1.1)) + arms * .83 + wave * .53);
    rig.rotation.x = side * step * .56 * (1 + running * .5) - wave * .95 - paws * .57 - arms * .44 - (wave > .2 ? itch * .32 : 0);
  }
  if (motor.sleep > .002) {
    const settled = easeInOut(motor.sleep, 0, 1);
    pet.root.position.y = elevation + (pet.root.position.y - elevation) * (1 - settled * .75);
    pet.root.rotation.z += (.17 - lean) * settled;
    pet.body.scale.y += (.72 + idle * .025 - pet.body.scale.y) * settled;
    pet.head.rotation.x += (.29 - pet.head.rotation.x) * settled;
    for (const eye of pet.eyes) eye.scale.y += (.095 - eye.scale.y) * settled;
  }
  // Above its rest (the drone over the lantern it charges from), after the pet has settled.
  pet.root.position.y += perch;
}

const faceInk = new THREE.Color();

const ROBOT_EMOTION_INK = {
  affectionate: '#ff9fda', joyful: '#a6fff4', curious: '#b9a6ff', surprised: '#b6ecff',
  sleepy: '#9ba9ec', sleeping: '#889bdb', lonely: '#91b8fc', hungry: '#ffd58f',
  bored: '#baacda', uncomfortable: '#f6a795', unwell: '#e2b0a2', relaxed: '#a2ffc7',
};
