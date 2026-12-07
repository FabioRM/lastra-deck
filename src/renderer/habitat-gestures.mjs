// Gestures for resting animals: what each body does while it is already standing still. A gesture
// never starts a pause and never lengthens one, so motion is never held up; when the animal sets off,
// the gesture fades out within a quarter of a second.
//
// Agamas and lizards bob their heads, frogs inflate their vocal sacs, rodents and hares sit up to
// sniff, snakes raise their heads, mantises and chameleons rock like a leaf in the wind, birds turn
// their heads, butterflies open and close their wings, tortoises draw their heads in, crickets chirp,
// scorpions raise their tails, beetles and spiders quiver their antennae and palps, geckos wave their
// tails, foxes and monkeys stretch and alien walkers flare their crests.
//
// Some species have gestures of their own (SPECIES_GESTURES): the bearded dragon's beard and wave,
// the anole's dewlap, the blue-tongued skink's open mouth, the sidewinder's rattle, the millipedes
// rolling up, the kangaroo rat's sand bath, the egret resting on one leg and so on.
export const GESTURE_KINDS = Object.freeze({
  bob: 1, call: 2, rear: 3, periscope: 4, sway: 5, preen: 6, retract: 7, tail: 8, tap: 9, chirp: 10, flare: 11,
  stretch: 12, wag: 13, fan: 14, strike: 15,
  shake: 16, beard: 17, wave: 18, gape: 19, dewlap: 20, flash: 21, rattle: 22, roll: 23, dig: 24, puff: 25,
  drum: 26, headstand: 27, knob: 28, unken: 29, flick: 30, tuck: 31, look: 32, curl: 33, toss: 34, breathe: 35,
  elytra: 36,
});
export const GESTURE_LENGTHS = Object.freeze({
  bob: 1.7, call: 2.6, rear: 2.4, periscope: 2.8, sway: 3.2, preen: 2.6, retract: 3, tail: 2.2, tap: 1.4,
  chirp: 2, flare: 2.4, stretch: 2.2, wag: 1.8, fan: 3.4, strike: .9,
  shake: 1.3, beard: 3.2, wave: 2.4, gape: 2.6, dewlap: 2.4, flash: 2.2, rattle: 2.4, roll: 3, dig: 2.6, puff: 3.4,
  drum: 1.4, headstand: 4.5, knob: 1.8, unken: 2.8, flick: 1.6, tuck: 6, look: 3, curl: 3.6, toss: 1.5, breathe: 4,
  elytra: 2.6,
});
// Gestures of single species, in place of or besides those of their form: `idle` replaces the form's
// list, `night` and `twilight` replace it in those hours, `social` is the display to another of the
// same species, `touch` the answer to a touch beside it, `threat` the warning when a larger animal comes
// close (played on the move too).
export const SPECIES_GESTURES = Object.freeze({
  // Terrarium
  knobtail: { idle: ['knob', 'wag'] }, helmetGecko: { idle: ['breathe'] }, bandedGecko: { threat: 'tail' },
  beardedDragon: { idle: ['wave', 'bob'], social: 'beard' }, redAgama: { idle: ['bob', 'shake'], social: 'shake' },
  chuckwalla: { touch: 'puff' }, whiptail: { idle: ['dig', 'bob'] }, zebraTail: { idle: ['wag', 'bob'] },
  blueTongue: { idle: ['breathe'], touch: 'gape' }, sidewinder: { threat: 'rattle' },
  gerbil: { idle: ['dig', 'rear'], touch: 'drum', threat: 'drum' }, kangarooRat: { idle: ['roll', 'rear'] },
  jackrabbit: { idle: ['rear', 'look'] }, fennec: { idle: ['look', 'rear', 'stretch'] },
  wheatear: { idle: ['flick', 'preen'] }, duneBeetle: { idle: ['tap'], twilight: ['headstand'] },
  desertMillipede: { touch: 'curl' },
  // Vivarium
  redEye: { touch: 'flash' }, tomatoFrog: { idle: ['dig', 'call'], touch: 'puff' }, tigerSalamander: { idle: ['dig', 'periscope'] },
  electricGecko: { social: 'shake' }, leafGecko: { touch: 'gape' }, greenAnole: { idle: ['bob', 'dewlap'], social: 'dewlap' },
  flowerMantis: { touch: 'flash' }, jungleNymph: { touch: 'tail' }, regalJumping: { idle: ['look', 'tap'] },
  giantMillipede: { touch: 'curl' }, bumbleMillipede: { touch: 'curl' },
  // Paludarium
  belliedToad: { touch: 'unken' }, fiddlerCrab: { idle: ['wave', 'tap'], social: 'wave' },
  yellowWagtail: { idle: ['flick', 'preen'] }, egret: { idle: ['tuck', 'preen'] }, greenHeron: { idle: ['strike', 'preen'] },
  peacock: { touch: 'fan' },
  // Alien planet
  turretWalker: { idle: ['look', 'flare'] }, coralRibbon: { touch: 'retract' },
  // Rainforest
  toco: { idle: ['toss', 'preen'] }, marmoset: { idle: ['tap', 'stretch'] }, tamarin: { idle: ['dig', 'rear'] },
  lowlandTapir: { idle: ['tap', 'stretch'] }, agouti: { idle: ['dig', 'rear'] }, pitta: { idle: ['dig', 'preen'] },
  tokay: { night: ['call', 'wag'] }, oliveMillipede: { touch: 'curl' },
});
// Swimmers, hoverers and the snail keep their own continuous motion.
export const FORM_GESTURES = Object.freeze({
  lizard: ['bob'], agama: ['bob'], iguana: ['bob'], gecko: ['wag', 'bob'], chameleon: ['sway'],
  snake: ['periscope'], viper: ['periscope'], tortoise: ['retract'],
  frog: ['call'], toad: ['call'], salamander: ['periscope'],
  rodent: ['rear'], hare: ['rear'], fox: ['rear', 'stretch'], monkey: ['rear', 'stretch'], tapir: ['stretch'],
  bird: ['preen'], parrot: ['preen'], toucan: ['preen'], kingfisher: ['preen'], wader: ['preen'],
  beetle: ['tap'], mantis: ['sway'], ant: ['tap'], cricket: ['chirp'], butterfly: ['fan'], moth: ['fan'], stick: ['sway'],
  spider: ['tap'], scorpion: ['tail'], millipede: ['tap'], crab: ['tap'],
  strider: ['flare'], grazer: ['flare'], spire: ['flare'], hopper: ['flare', 'rear'], petal: ['fan'],
  ribbon: ['periscope'], trilobe: ['tap'], stalker: ['periscope'],
});
const CALLERS = new Set(['frog', 'toad']);

const smooth = (value) => {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
};
const hash = (value) => {
  const x = Math.sin(value) * 43758.5453;
  return x - Math.floor(x);
};

// Whether an animal is already at rest: stopped on the ground, waiting on a branch or a rock, or perched.
export function isResting(a) {
  if (!a.visible || a.swims || a.rockHop || (a.velocity ?? 0) > .05) return false;
  if (a.flies) return Boolean(a.onSupport) && (a.fold ?? 0) > .8;
  return (a.rest ?? 0) > .3 || (a.supportWait ?? 0) > .25;
}

// Seconds until the next gesture. Frogs call more often at night and in the rain.
export function gestureInterval(a, seed, night = 0, rain = 0) {
  const base = CALLERS.has(a.info.form) ? 5.5 - 3.2 * Math.max(night, rain) : 6.5;
  return base * (.55 + .9 * hash(seed));
}

// The gestures an animal chooses from while at rest, at this hour.
export function gestureChoices(a, night = 0) {
  const own = SPECIES_GESTURES[a.info.id];
  if (own?.night && night > .6) return own.night;
  if (own?.twilight && night > .2 && night < .75) return own.twilight;
  return own?.idle ?? FORM_GESTURES[a.info.form];
}

// Advance one animal's gesture and return [kind, amount, age] for the vertex shader.
export function stepGesture(a, time, delta, { night = 0, rain = 0 } = {}) {
  const choices = gestureChoices(a, night);
  if (!choices && !a.gesturePending && !a.gesture) return [0, 0, 0];
  const resting = isResting(a);
  a.gestureCount ??= 0;
  const seed = (a.index ?? 0) * 12.9898 + a.gestureCount * 78.233 + (a.phase ?? 0) * 3.17;
  a.nextGesture ??= time + 1.2 + 3.5 * hash(seed + 1);
  let gesture = a.gesture;
  // A strike at a passing insect (tongue or raptorial legs) starts at once, whatever was under way.
  if (a.strikePending) {
    a.strikePending = false;
    gesture = a.gesture = { name: 'strike', kind: GESTURE_KINDS.strike, start: time, length: GESTURE_LENGTHS.strike, hold: 1, free: true };
  }
  // An answer to a touch starts as soon as the animal is at rest; a warning to a larger animal starts at
  // once and goes on while it moves.
  if (a.gesturePending && (resting || a.gesturePending.free) && gesture?.name !== a.gesturePending.name) {
    const { name, free } = a.gesturePending;
    a.gesturePending = null;
    gesture = a.gesture = { name, kind: GESTURE_KINDS[name], start: time, length: GESTURE_LENGTHS[name], hold: 0, free: Boolean(free) };
    a.gestureCount += 1;
  }
  // A display to a companion of the same species starts as soon as the animal is at rest.
  if (choices && !gesture && resting && a.socialPending) {
    a.socialPending = false;
    const name = SPECIES_GESTURES[a.info.id]?.social ?? choices[0];
    gesture = a.gesture = { name, kind: GESTURE_KINDS[name], start: time, length: GESTURE_LENGTHS[name], hold: 0 };
    a.gestureCount += 1;
  }
  if (choices && !gesture && resting && time >= a.nextGesture) {
    const name = choices[Math.floor(hash(seed + 2) * choices.length) % choices.length];
    gesture = a.gesture = { name, kind: GESTURE_KINDS[name], start: time, length: GESTURE_LENGTHS[name], hold: 0 };
    a.gestureCount += 1;
  }
  if (!gesture) return [0, 0, 0];
  const step = Math.max(0, delta);
  // Setting off cuts a gesture short within a quarter of a second; it never holds the animal back.
  gesture.hold = resting || gesture.free ? Math.min(1, gesture.hold + step * 4) : Math.max(0, gesture.hold - step * 4);
  const age = time - gesture.start;
  const envelope = smooth(age / .35) * (1 - smooth((age - gesture.length + .4) / .4));
  const amount = envelope * gesture.hold;
  if (age >= gesture.length || (!resting && !gesture.free && gesture.hold <= 0)) {
    a.gesture = undefined;
    a.nextGesture = time + gestureInterval(a, seed + 3, night, rain);
    return [0, 0, 0];
  }
  return [gesture.kind, amount, age];
}

// Fold of a resting butterfly's wings while it fans them: 1 closed upright, lower values open.
export function fannedFold(fold, amount, age) {
  return fold - amount * .62 * (.5 + .5 * Math.sin(age * 2.6 - Math.PI / 2));
}

// Vertex deformation for the gestures, applied after the gait. `position` is the unposed vertex, with
// the head towards +x; `habitatTurn` and `habitatJoint` come from the animal shader.
export const GESTURE_GLSL = /* glsl */`
  attribute vec4 habitatIdle;
  // A bend of the body around a ring of curvature k, from the head end: the vertex at (s, z) goes to the
  // circle of radius 1/k, so the body rolls up without stretching.
  vec3 habitatRing(vec3 q, float k, bool normalOnly) {
    float angle = k * q.x;
    if (normalOnly) { q.xz = habitatTurn(angle) * q.xz; return q; }
    float s = sin(angle), c = cos(angle);
    return vec3(s / k - q.z * s, q.y + .035 * angle, (1. - c) / k + q.z * c);
  }
  vec3 speciesGesture(vec3 q, float kind, float amount, float t, bool normalOnly, float trunk, float front, float rear, float raised) {
    float leg = habitatJoint.x == 1. || habitatJoint.x == 7. ? 1. : 0.;
    float fore = leg * step(0., habitatJoint.y), hind = leg * (1. - step(0., habitatJoint.y));
    float side = sign(habitatJoint.w);
    float head = smoothstep(.16, .38, position.x);
    float throat = smoothstep(.10, .30, position.x) * (1. - smoothstep(.48, .72, position.x)) * (1. - smoothstep(.10, .24, position.y)) * trunk;
    if (kind == 16.) {
      // A quick shake of the head from side to side.
      float angle = amount * .32 * sin(t * 15.) * head;
      q.xz = normalOnly ? habitatTurn(angle) * q.xz : habitatTurn(angle) * (q.xz - vec2(.16, 0.)) + vec2(.16, 0.);
    } else if (kind == 17.) {
      // The beard puffs out under the jaw while the head bobs.
      if (!normalOnly) {
        q += (position - vec3(.34, .19, 0.)) * vec3(.25, 1.25, 1.6) * amount * throat * (.85 + .15 * sin(t * 3.));
        q.y += amount * max(0., sin(t * 6.)) * .045 * front * raised;
      }
    } else if (kind == 18.) {
      // One forefoot rises and circles slowly: the wave of a dragon or the big claw of a fiddler crab.
      float limb = fore * step(0., side);
      float angle = amount * limb * (1. + .3 * sin(t * 4.));
      vec2 hip = vec2(habitatJoint.y, habitatJoint.z);
      q.xy = normalOnly ? habitatTurn(angle) * q.xy : habitatTurn(angle) * (q.xy - hip) + hip;
      if (!normalOnly) q.z += amount * limb * .03 * sin(t * 4.) * side;
    } else if (kind == 19.) {
      // The threat of a skink or a gecko: the body flattens and widens, the head tips back with the mouth open.
      float angle = amount * .34 * head;
      vec2 neck = vec2(.24, .12);
      q.xy = normalOnly ? habitatTurn(angle) * q.xy : habitatTurn(angle) * (q.xy - neck) + neck;
      if (!normalOnly) { q.z *= 1. + .22 * amount * trunk; q.y -= .025 * amount * trunk * raised; }
    } else if (kind == 20.) {
      // The dewlap fans out downwards under the throat, twice, while the head nods.
      if (!normalOnly) {
        float fan = amount * max(0., sin(t * 2.6)) * throat;
        q.y -= fan * .10;
        q.x += fan * .03;
        q.y += amount * max(0., sin(t * 7.)) * .03 * front * raised;
      }
    } else if (kind == 21.) {
      // A startle display: the animal rises on straightened legs and broadens to show its flanks.
      if (!normalOnly) {
        float lift = amount * (.05 + .01 * sin(t * 9.));
        q.y += lift * (leg > 0. ? smoothstep(0., max(.06, habitatJoint.z), position.y) : 1.);
        q.z *= 1. + .25 * amount * trunk;
      }
    } else if (kind == 22.) {
      // The tail tip rises and buzzes.
      float tip = 1. - smoothstep(-1.15, -.80, position.x);
      if (!normalOnly) { q.y += amount * .14 * tip; q.z += amount * .018 * sin(t * 62.) * tip; }
    } else if (kind == 23.) {
      // A sand bath: the body rolls on its side one way and the other.
      float angle = amount * 1.1 * sin(t * 3.2);
      vec2 axis = vec2(.10, 0.);
      q.yz = normalOnly ? habitatTurn(angle) * q.yz : habitatTurn(angle) * (q.yz - axis) + axis;
    } else if (kind == 24.) {
      // Digging: the forequarters go down and the forefeet scrape in turn.
      float angle = -amount * .16;
      vec2 pivot = vec2(-.20, 0.);
      q.xy = normalOnly ? habitatTurn(angle) * q.xy : habitatTurn(angle) * (q.xy - pivot) + pivot;
      if (!normalOnly) q.x += amount * .05 * sin(t * 15. + side * 1.57) * fore;
    } else if (kind == 25.) {
      // Puffed up: the body fills with air and empties slowly.
      if (!normalOnly) {
        float fill = amount * trunk * (1. - leg);
        q.y += (position.y - .10) * .40 * fill;
        q.z *= 1. + .38 * fill;
      }
    } else if (kind == 26.) {
      // The hind feet drum on the ground.
      if (!normalOnly) q.y += amount * .035 * max(0., sin(t * 19.)) * (hind + rear * (1. - leg));
    } else if (kind == 27.) {
      // Head down and abdomen up, as a fog-basking beetle catches the dew.
      float angle = -amount * .42;
      vec2 pivot = vec2(.30, 0.);
      q.xy = normalOnly ? habitatTurn(angle) * q.xy : habitatTurn(angle) * (q.xy - pivot) + pivot;
    } else if (kind == 28.) {
      // The knob at the tip of the tail quivers.
      float tip = 1. - smoothstep(-.75, -.45, position.x);
      if (!normalOnly) { q.y += amount * (.03 + .012 * sin(t * 38.)) * tip; q.z += amount * .010 * sin(t * 31.) * tip; }
    } else if (kind == 29.) {
      // The unken reflex: head and rear rise, the back hollows and the bright belly shows.
      if (!normalOnly) q.y += amount * .07 * (head + rear) * (1. - leg * .5);
    } else if (kind == 30.) {
      // The tail flicks up and down.
      if (!normalOnly) q.y += amount * .05 * sin(t * 11.) * rear;
    } else if (kind == 31.) {
      // Resting on one leg, the other drawn up under the body.
      float limb = leg * step(0., side);
      if (!normalOnly) {
        q.y += amount * limb * .85 * max(0., habitatJoint.z - position.y);
        q.x = mix(q.x, habitatJoint.y, amount * limb * .5);
      }
    } else if (kind == 32.) {
      // The head turns slowly to one side and the other, following something.
      float angle = amount * .55 * sin(t * 1.1) * smoothstep(.0, .3, position.x) * (1. - leg * .7);
      q.xz = normalOnly ? habitatTurn(angle) * q.xz : habitatTurn(angle) * (q.xz - vec2(.05, 0.)) + vec2(.05, 0.);
    } else if (kind == 33.) {
      // Rolled up into a ring, head inside.
      q = habitatRing(q, max(.001, amount * 4.6), normalOnly);
    } else if (kind == 34.) {
      // The head jerks up to toss a fruit and catch it.
      float angle = amount * .6 * max(0., sin(t * 4.2)) * head;
      vec2 neck = vec2(.18, .28);
      q.xy = normalOnly ? habitatTurn(angle) * q.xy : habitatTurn(angle) * (q.xy - neck) + neck;
    } else if (kind == 36.) {
      // In flight a beetle holds its wing cases up and apart, each swung up about the midline of the
      // back, and the body hums.
      float shell = smoothstep(.24, .30, position.y) * (1. - smoothstep(.02, .14, position.x)) * trunk * (1. - leg);
      float angle = -sign(position.z) * amount * .8 * shell;
      vec2 hinge = vec2(.30, 0.);
      q.yz = normalOnly ? habitatTurn(angle) * q.yz : habitatTurn(angle) * (q.yz - hinge) + hinge;
      if (!normalOnly) q.y += amount * .005 * sin(t * 90.) * trunk;
    } else if (kind == 35.) {
      // Slow deep breaths that show while it lies still.
      if (!normalOnly) {
        float breath = amount * .07 * (.5 + .5 * sin(t * 1.7)) * trunk * (1. - leg);
        q.z *= 1. + breath;
        q.y += breath * max(0., position.y - .08);
      }
    }
    return q;
  }
  vec3 idleGesture(vec3 p, bool normalOnly) {
    float kind = habitatIdle.x, amount = habitatIdle.y, t = habitatIdle.z;
    if (amount <= 0. || kind <= 0.) return p;
    vec3 q = p;
    float trunk = habitatJoint.x == 0. ? 1. : 0.;
    float front = smoothstep(.02, .5, position.x);
    float rear = 1. - smoothstep(-.55, -.12, position.x);
    float raised = smoothstep(.04, .18, position.y);
    if (kind == 1.) {
      // Push-ups: the forequarters rise and drop while the feet stay planted.
      if (!normalOnly) q.y += amount * max(0., sin(t * 8.)) * (.02 + .07 * smoothstep(-.35, .55, position.x)) * raised * mix(.4, 1., trunk);
    } else if (kind == 2.) {
      // The vocal sac swells under the jaw and empties again.
      float throat = smoothstep(.12, .36, position.x) * (1. - smoothstep(.5, .78, position.x)) * (1. - smoothstep(.10, .30, position.y)) * trunk;
      float sac = amount * pow(max(0., sin(t * 4.4)), 2.);
      if (!normalOnly) q += (position - vec3(.42, .12, 0.)) * vec3(.35, .9, 1.3) * sac * throat;
    } else if (kind == 3. || kind == 12.) {
      // Sitting up pivots the body on the hind feet; a stretch lowers the chest towards the forefeet.
      vec2 pivot = kind == 3. ? vec2(-.32, 0.) : vec2(.36, 0.);
      float angle = kind == 3. ? amount * (.48 + .05 * sin(t * 9.)) : -amount * .2 * (1. - .3 * cos(t * 2.4));
      q.xy = normalOnly ? habitatTurn(angle) * q.xy : habitatTurn(angle) * (q.xy - pivot) + pivot;
    } else if (kind == 4.) {
      // The front of a snake rises and looks around.
      if (!normalOnly) {
        q.y += amount * .2 * front * front;
        q.z += amount * .05 * sin(t * 1.8) * front;
      }
    } else if (kind == 5.) {
      // Rocking like a leaf, more at the top of the body.
      float sway = amount * smoothstep(0., .5, position.y);
      if (!normalOnly) {
        q.z += sway * .045 * sin(t * 2.6);
        q.x += sway * .02 * sin(t * 2.6 + 1.1);
      }
    } else if (kind == 6.) {
      // A bird turns its head from side to side around the neck.
      float head = smoothstep(.12, .32, position.x) * trunk;
      float angle = amount * head * .85 * sin(t * 1.9);
      vec2 neck = vec2(.18, 0.);
      q.xz = normalOnly ? habitatTurn(angle) * q.xz : habitatTurn(angle) * (q.xz - neck) + neck;
    } else if (kind == 7.) {
      if (!normalOnly) q.x -= amount * .14 * smoothstep(.28, .55, position.x) * (.5 - .5 * cos(t * 1.6));
    } else if (kind == 8.) {
      if (!normalOnly) {
        q.y += amount * .10 * rear * (.6 + .4 * sin(t * 2.));
        q.x += amount * .04 * rear;
      }
    } else if (kind == 9.) {
      if (!normalOnly) {
        q.z += amount * .018 * sin(t * 23.) * front;
        q.y += amount * .008 * sin(t * 17.) * front;
      }
    } else if (kind == 10.) {
      if (!normalOnly) q.y += amount * .010 * sin(t * 70.) * smoothstep(.12, .26, position.y) * (1. - front);
    } else if (kind == 11.) {
      float crest = smoothstep(.15, .5, position.y) * trunk;
      if (!normalOnly) q += (position - vec3(0., .3, 0.)) * amount * .07 * (.5 + .5 * sin(t * 3.2)) * crest;
    } else if (kind == 13.) {
      if (!normalOnly) q.z += amount * .06 * sin(t * 6.) * rear;
    } else if (kind == 15.) {
      // A strike: the head and forelegs shoot forward and draw back.
      if (!normalOnly) q.x += amount * .17 * front * max(0., sin(min(t * 6., 3.1416)));
    } else if (kind >= 16.) {
      q = speciesGesture(q, kind, amount, t, normalOnly, trunk, front, rear, raised);
    }
    return q;
  }
`;
