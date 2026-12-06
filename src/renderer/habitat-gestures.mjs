// Gestures for resting animals: what each body does while it is already standing still. A gesture
// never starts a pause and never lengthens one, so motion is never held up; when the animal sets off,
// the gesture fades out within a quarter of a second.
//
// Agamas and lizards bob their heads, frogs inflate their vocal sacs, rodents and hares sit up to
// sniff, snakes raise their heads, mantises and chameleons rock like a leaf in the wind, birds turn
// their heads, butterflies open and close their wings, tortoises draw their heads in, crickets chirp,
// scorpions raise their tails, beetles and spiders quiver their antennae and palps, geckos wave their
// tails, foxes and monkeys stretch and alien walkers flare their crests.
export const GESTURE_KINDS = Object.freeze({
  bob: 1, call: 2, rear: 3, periscope: 4, sway: 5, preen: 6, retract: 7, tail: 8, tap: 9, chirp: 10, flare: 11,
  stretch: 12, wag: 13, fan: 14, strike: 15,
});
export const GESTURE_LENGTHS = Object.freeze({
  bob: 1.7, call: 2.6, rear: 2.4, periscope: 2.8, sway: 3.2, preen: 2.6, retract: 3, tail: 2.2, tap: 1.4,
  chirp: 2, flare: 2.4, stretch: 2.2, wag: 1.8, fan: 3.4, strike: .9,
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

// Advance one animal's gesture and return [kind, amount, age] for the vertex shader.
export function stepGesture(a, time, delta, { night = 0, rain = 0 } = {}) {
  const choices = FORM_GESTURES[a.info.form];
  if (!choices) return [0, 0, 0];
  const resting = isResting(a);
  a.gestureCount ??= 0;
  const seed = (a.index ?? 0) * 12.9898 + a.gestureCount * 78.233 + (a.phase ?? 0) * 3.17;
  a.nextGesture ??= time + 1.2 + 3.5 * hash(seed + 1);
  let gesture = a.gesture;
  // A strike at a passing insect (tongue or raptorial legs) starts at once, whatever was under way.
  if (a.strikePending) {
    a.strikePending = false;
    gesture = a.gesture = { name: 'strike', kind: GESTURE_KINDS.strike, start: time, length: GESTURE_LENGTHS.strike, hold: 1 };
  }
  // A display to a companion of the same species starts as soon as the animal is at rest.
  if (!gesture && resting && a.socialPending) {
    a.socialPending = false;
    const name = choices[0];
    gesture = a.gesture = { name, kind: GESTURE_KINDS[name], start: time, length: GESTURE_LENGTHS[name], hold: 0 };
    a.gestureCount += 1;
  }
  if (!gesture && resting && time >= a.nextGesture) {
    const name = choices[Math.floor(hash(seed + 2) * choices.length) % choices.length];
    gesture = a.gesture = { name, kind: GESTURE_KINDS[name], start: time, length: GESTURE_LENGTHS[name], hold: 0 };
    a.gestureCount += 1;
  }
  if (!gesture) return [0, 0, 0];
  const step = Math.max(0, delta);
  // Setting off cuts a gesture short within a quarter of a second; it never holds the animal back.
  gesture.hold = resting ? Math.min(1, gesture.hold + step * 4) : Math.max(0, gesture.hold - step * 4);
  const age = time - gesture.start;
  const envelope = smooth(age / .35) * (1 - smooth((age - gesture.length + .4) / .4));
  const amount = envelope * gesture.hold;
  if (age >= gesture.length || (!resting && gesture.hold <= 0)) {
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
    }
    return q;
  }
`;
