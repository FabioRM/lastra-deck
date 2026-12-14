const fullTurn = Math.PI * 2;

// Moving a paw, shifting the weight and following through are separate beats so clips blend
// cleanly into idle. The last frame is neutral unless it completes a full rotation.
export const CLIPS = {
  nuzzle: { effect: 'hearts', frames: [[0], [.38, { tilt: .34, eyes: .84, wag: .44 }], [1.23, { tilt: .26, eyes: .91, wag: .62 }], [2]] },
  wave: { effect: 'stars', frames: [[0], [.28, { paw: 1.48, tilt: -.22 }], [.49, { paw: .86, tilt: -.16 }], [.72, { paw: 1.57, tilt: -.22 }], [.93, { paw: 1.05 }], [1.34]] },
  twirl: { effect: 'ribbon', frames: [[0], [.20, { squash: .23, turn: -.26 }], [.58, { turn: 2.25, lift: .33, arms: .54 }], [1.05, { turn: 5.6, lift: .22, arms: .33 }], [1.44, { turn: fullTurn, squash: .16 }], [1.78, { turn: fullTurn }]] },
  flop: { effect: 'hearts', frames: [[0], [.28, { tilt: -.22, paw: .76 }], [.70, { lean: .89, squash: .39, eyes: .86, arms: .64, shift: .19 }], [1.36, { lean: .89, squash: .34, eyes: .88, arms: .4, shift: .19 }], [2.05]] },
  boing: { effect: 'stars', frames: [[0], [.17, { squash: .26 }], [.52, { lift: .61, arms: .87, pitch: -.24 }], [.83, { squash: .18 }], [1.08, { lift: .23, tilt: .22 }], [1.44]] },
  fetch: { effect: 'ball', frames: [[0], [.26, { squash: .16, yaw: -.38 }], [.64, { lift: .54, shift: -.32, arms: .70, turn: -.48 }], [1.02, { squash: .26 }], [1.36, { lift: .40, shift: .43, arms: .72, turn: .58 }], [1.71, { squash: .22 }], [2.13]] },
  dribble: { effect: 'ball', frames: [
    [0], [.28, { yaw: .42, pitch: .18, paw: 1.10, shift: .14 }],
    [.64, { yaw: .38, pitch: .34, paw: .36, squash: .16 }],
    [.93, { pitch: .11, tilt: -.27, paw: 1.39, shift: .21 }],
    [1.24, { yaw: -.39, pitch: .31, paw: -.61, squash: .14, shift: -.19 }],
    [1.52, { yaw: -.41, lift: .10, paw: -1.38, shift: -.26, wag: .42 }],
    [1.85, { pitch: .26, squash: .15, paw: -.52, shift: -.10 }],
    [2.21, { pitch: -.11, arms: .52, eyes: .37, wag: .68 }], [2.62],
  ] },
  volley: { effect: 'ball', frames: [
    [0], [.31, { yaw: -.48, pitch: -.12, squash: .22, shift: -.29 }],
    [.65, { lift: .48, arms: .75, paw: -.76, pitch: -.26, turn: -.45 }],
    [.94, { squash: .26, shift: -.10 }],
    [1.31, { yaw: .54, shift: .37, lift: .68, paw: 1.38, turn: .46, open: .32 }],
    [1.69, { squash: .28, shift: .24, pitch: -.27 }],
    [2.10, { tilt: .29, paw: .58, wag: .69 }], [2.61],
  ] },
  leapfrog: { effect: 'ball', frames: [
    [0], [.24, { shift: -.42, squash: .27, yaw: .21 }],
    [.60, { shift: -.12, lift: .72, arms: .82, tilt: -.20 }],
    [.94, { shift: .39, squash: .31, turn: -.28 }],
    [1.27, { shift: .52, lift: .61, arms: .93, turn: .44 }],
    [1.58, { shift: .05, squash: .22, tilt: .15 }],
    [1.87, { shift: -.32, lift: .32, paw: -.83, eyes: .36 }], [2.34],
  ] },
  sing: { effect: 'music', frames: [
    [0], [.21, { pitch: .14, squash: .17, eyes: .47 }],
    [.43, { pitch: -.20, tilt: -.24, open: .75, paw: .52, eyes: .46 }],
    [.65, { open: .18, tilt: -.12 }],
    [.87, { open: .61, pitch: -.16, tilt: .28, paw: -.65, eyes: .63 }],
    [1.07, { open: .11, tilt: .13, squash: .09 }],
    [1.30, { open: .81, pitch: -.25, tilt: -.16, arms: .57, lift: .16 }],
    [1.54, { open: .19, tilt: .17, squash: .12 }],
    [1.76, { open: .67, pitch: -.30, tilt: .21, paw: 1.10, eyes: .63 }],
    [2.11, { open: .83, pitch: -.28, arms: .63, eyes: .73, wag: .66 }],
    [2.37, { pitch: .25, tilt: -.15, eyes: .72, paw: .41 }], [2.88],
  ] },
  pounce: { effect: 'dust', frames: [[0], [.36, { squash: .35, pitch: .24, shift: -.11, wag: .32 }], [.71, { lift: .46, shift: .43, arms: .83, pitch: -.22 }], [1.09, { shift: .60, pitch: .40, squash: .28 }], [1.55, { tilt: -.17 }], [1.92]] },
  dance: { effect: 'ribbon', frames: [[0], [.26, { lean: -.25, paw: 1.09, shift: -.28, lift: .12 }], [.55, { lean: .25, paw: -1.27, shift: .29, lift: .15 }], [.83, { lean: -.24, paw: 1.18, shift: -.27 }], [1.15, { lean: .27, paw: -1.44, shift: .28, lift: .26 }], [1.47, { arms: .88, lift: .42 }], [1.91]] },
  nibble: { effect: 'snack', frames: [[0], [.31, { pitch: .25, yaw: .24, paw: .53 }], [.84, { pitch: .33, chew: .67, eyes: .28, arms: .42 }], [1.4, { chew: 1, wag: .31 }], [2]] },
  toss: { effect: 'toss', frames: [[0], [.24, { squash: .19, pitch: .17 }], [.58, { pitch: -.36, open: .69, arms: .76, lift: .19 }], [1.02, { pitch: .10, chew: .78 }], [1.47, { chew: .50, eyes: .49 }], [1.91]] },
  sniff: { effect: 'sniff', frames: [[0], [.31, { pitch: .33, yaw: .30, chew: .29 }], [.55, { pitch: .19, yaw: -.18, tilt: .15 }], [.83, { pitch: .34, yaw: .18, chew: .61 }], [1.24, { eyes: .43, chew: .74, wag: .43 }], [1.75]] },
  rinse: { effect: 'bubbles', frames: [[0], [.26, { paws: .68, pitch: .30 }], [.68, { paw: 1.16, tilt: .14, eyes: .72 }], [1.10, { paw: -.96, tilt: -.14, eyes: .80 }], [1.62, { arms: .42, tilt: .12 }], [2.26]] },
  shake: { effect: 'splash', frames: [[0], [.23, { squash: .17, eyes: .30 }], [.57, { shake: 1, eyes: .81, arms: .35 }], [1.07, { shake: .92, eyes: .74, lift: .12 }], [1.49, { tilt: .21 }], [1.88]] },
  splash: { effect: 'splash', frames: [[0], [.30, { pitch: .35, paw: .52 }], [.62, { pitch: -.22, lift: .22, arms: .84 }], [.99, { pitch: .22, paw: -.74 }], [1.36, { pitch: -.16, lift: .18, arms: .54 }], [1.83]] },
  scrub: { effect: 'bubbles', frames: [[0], [.26, { tilt: .32, paw: 1.32, eyes: .33 }], [.56, { tilt: .35, paw: .85, eyes: .61 }], [.81, { tilt: -.30, paw: -1.30, eyes: .54 }], [1.12, { tilt: -.31, paw: -.7, eyes: .67 }], [1.75]] },
  curl: { effect: 'none', frames: [[0], [.27, { turn: -.39, tilt: .24 }], [.56, { squash: .22, eyes: .77 }], [1.08, { squash: .31, eyes: .9, lean: .19 }]] },
  loaf: { effect: 'none', frames: [[0], [.32, { lift: .12, pitch: -.21, arms: .31 }], [.67, { squash: .27, eyes: .68 }], [1.22, { squash: .31, eyes: .9, lean: .19 }]] },
  stretch: { effect: 'stars', frames: [[0], [.24, { squash: .18, eyes: .75 }], [.67, { squash: -.17, arms: 1.29, pitch: -.31, open: .58 }], [1.19, { tilt: -.31 }], [1.64]] },
  wakeHop: { effect: 'stars', frames: [[0], [.23, { eyes: .72, squash: .15 }], [.64, { lift: .37, arms: .74, open: .55 }], [.92, { squash: .21 }], [1.47]] },
  gaze: { effect: 'glints', frames: [[0], [.43, { pitch: -.30, tilt: .13, open: .35 }], [1.70, { pitch: -.19, open: .42 }], [2.47]] },
  shade: { effect: 'glints', frames: [[0], [.35, { paw: 1.53, pitch: -.18, eyes: .32 }], [1.53, { paw: 1.24, pitch: -.27, eyes: .46 }], [2.18]] },
  skyHop: { effect: 'stars', frames: [[0], [.29, { pitch: -.24, squash: .17 }], [.73, { lift: .46, paw: 1.4, pitch: -.43 }], [1.02, { squash: .22, pitch: -.14 }], [1.56, { pitch: -.21, tilt: .12 }], [2.25]] },
  inspect: { effect: 'none', frames: [[0], [.33, { pitch: .29, tilt: .22 }], [.68, { pitch: .12, tilt: -.29, yaw: .15 }], [1.2, { paw: .86, pitch: .22 }], [1.8]] },
  pawTap: { effect: 'dust', frames: [[0], [.32, { paw: .9, pitch: .29 }], [.51, { paw: .13, pitch: .37 }], [.72, { paw: 1.15, pitch: .17 }], [.92, { paw: .18, pitch: .23 }], [1.68]] },
  sip: { effect: 'none', frames: [[0], [.37, { pitch: .52, squash: .15, eyes: .25 }], [.74, { pitch: .44, chew: .65 }], [1.13, { pitch: .52, chew: .50 }], [1.55, { pitch: -.13, tilt: .20 }], [1.94]] },
  dig: { effect: 'dust', frames: [[0], [.32, { pitch: .39, paw: .86, squash: .12 }], [.55, { pitch: .34, paw: -.77 }], [.81, { pitch: .41, paw: 1.06 }], [1.08, { pitch: .26, paw: -.92 }], [1.40, { lift: .19, arms: .41, pitch: -.12 }], [1.87]] },
  yawn: { effect: 'none', frames: [[0], [.32, { squash: .13, eyes: .61 }], [.73, { pitch: -.30, open: .96, eyes: .90, arms: .21 }], [1.15, { squash: .21, eyes: .72 }], [1.79]] },
  rest: { effect: 'none', frames: [[0], [.47, { squash: .30, lean: .18, eyes: .80 }], [2.37, { squash: .36, lean: .23, eyes: .91 }], [3.02]] },
  listen: { effect: 'glints', frames: [[0], [.33, { tilt: -.34, yaw: .21 }], [.84, { tilt: .35, yaw: -.12 }], [1.17, { tilt: .29, pitch: -.12 }], [1.82]] },
  wonder: { effect: 'glints', frames: [[0], [.26, { tilt: -.28, pitch: -.16 }], [.65, { tilt: .24, open: .52, paw: .72 }], [1.45, { tilt: .21, open: .27 }], [2.14]] },
  startled: { effect: 'stars', frames: [[0], [.19, { lift: .44, arms: .92, open: .80, pitch: -.21 }], [.49, { squash: .23, paws: .68, open: .57 }], [.96, { tilt: -.31, paws: .54 }], [1.81]] },
  glee: { effect: 'hearts', frames: [[0], [.22, { squash: .17, eyes: .25 }], [.57, { lift: .34, paw: -.94, wag: .64, open: .43 }], [.96, { tilt: -.29, paw: .98, eyes: .53 }], [1.36, { wag: .79, open: .34 }], [1.94]] },
  droop: { effect: 'none', frames: [[0], [.43, { pitch: .29, squash: .16, eyes: .41 }], [.87, { pitch: .36, tilt: -.21, eyes: .67 }], [1.31, { tilt: -.13, eyes: .51, paws: .56 }], [2.28]] },
  grumble: { effect: 'none', frames: [[0], [.37, { pitch: .29, paws: .45, eyes: .27 }], [.73, { pitch: .40, paws: .91, squash: .14, open: .21 }], [1.28, { tilt: .21, paws: .74 }], [1.91]] },
  sigh: { effect: 'glints', frames: [[0], [.43, { squash: -.14, eyes: .38, pitch: -.16 }], [.95, { squash: .19, open: .42, eyes: .77, pitch: .21 }], [1.64, { tilt: .22, eyes: .45 }], [2.38]] },
  tonic: { effect: 'medicine', frames: [[0], [.34, { pitch: .18, paw: .85 }], [.80, { pitch: -.31, open: .57, paws: .81 }], [1.19, { eyes: .63, squash: .11 }], [1.56, { lift: .22, wag: .71 }], [2.15]] },
  remedy: { effect: 'medicine', frames: [[0], [.37, { tilt: -.25, paw: -.80 }], [.81, { pitch: .24, chew: .89, eyes: .52 }], [1.29, { tilt: .31, eyes: .57, wag: .48 }], [1.70, { paw: 1.1, pitch: -.10 }], [2.13]] },
  recover: { effect: 'medicine', frames: [[0], [.32, { tilt: .22, paws: .58, pitch: .22 }], [.76, { open: .48, pitch: -.24 }], [1.08, { eyes: .77, squash: .22 }], [1.46, { lift: .39, arms: .86, wag: .63 }], [2.16]] },
  // Everyday gestures. `scratch` shakes the raised paw quickly, `roll` turns the body over around its middle,
  // `pant` quickens the breath and `dizzy` wobbles the head after a spin.
  scratch: { effect: 'fluff', frames: [[0], [.30, { tilt: .30, squash: .10, paw: 1.18, eyes: .50 }], [.52, { tilt: .37, paw: 1.26, scratch: 1, eyes: .82 }],
    [1.52, { tilt: .37, paw: 1.22, scratch: 1, eyes: .86, wag: .34 }], [1.78, { tilt: .19, paw: .42, eyes: .30 }], [2.22]] },
  roll: { effect: 'debris', frames: [[0], [.28, { squash: .25, eyes: .40, pitch: .12 }], [.56, { roll: 1.45, squash: .16, arms: .62, eyes: .72 }],
    [.96, { roll: Math.PI, arms: .92, wag: .74, open: .52, eyes: .62 }], [1.36, { roll: 4.62, arms: .60, open: .30 }],
    [1.70, { roll: fullTurn, squash: .22 }], [2.08, { roll: fullTurn, shake: .9, eyes: .70 }], [2.48, { roll: fullTurn }]] },
  chase: { effect: 'dizzy', frames: [[0], [.22, { squash: .18, yaw: .52, pitch: .16 }], [.60, { turn: 2.4, lift: .12, wag: .82, lean: .16 }],
    [1.00, { turn: 5.3, lift: .10, wag: .92, lean: .18 }], [1.40, { turn: 8.6, wag: .90, lean: .16 }],
    [1.76, { turn: fullTurn * 2, squash: .15, dizzy: 1 }], [2.42, { turn: fullTurn * 2, dizzy: .70, tilt: .20 }], [2.92, { turn: fullTurn * 2 }]] },
  sneeze: { effect: 'puff', frames: [[0], [.34, { pitch: -.30, eyes: .66, open: .32 }], [.70, { pitch: -.43, eyes: .94, open: .56, squash: -.08 }],
    [.82, { pitch: .40, eyes: 1, open: .22, squash: .24, shift: -.08 }], [1.05, { pitch: .10, eyes: .58, shift: -.12, tilt: -.16 }],
    [1.60, { tilt: .12, eyes: .30 }], [2.02]] },
  lookout: { effect: 'none', frames: [[0], [.36, { lift: .07, squash: -.11, pitch: -.13, arms: .16 }], [.92, { lift: .07, squash: -.11, yaw: .56, pitch: -.16 }],
    [1.62, { lift: .07, squash: -.11, yaw: -.56, pitch: -.10 }], [2.22, { lift: .07, squash: -.11, tilt: .21 }], [2.72]] },
  sunbathe: { effect: 'none', frames: [[0], [.42, { lean: .48, squash: .20, eyes: .50 }], [.92, { lean: .94, squash: .34, eyes: .92, arms: .50, shift: .12 }],
    [3.62, { lean: .95, squash: .36, eyes: .95, arms: .56, shift: .12, wag: .22 }], [4.30, { lean: .30, eyes: .40 }], [4.82]] },
  shiver: { effect: 'breath', frames: [[0], [.26, { squash: .20, eyes: .40, shake: .32, paws: .40 }], [1.62, { squash: .23, shake: .40, eyes: .52, paws: .52 }],
    [2.02, { squash: .10, shake: .10 }], [2.32]] },
  catch: { effect: 'catch', frames: [[0], [.30, { pitch: -.46, open: .10 }], [.76, { pitch: -.52, yaw: .20 }], [1.00, { squash: .22, pitch: -.40 }],
    [1.28, { lift: .55, pitch: -.56, open: .82, arms: .72 }], [1.50, { lift: .44, open: .10, chew: .42 }], [1.76, { squash: .20, chew: .82 }],
    [2.10, { chew: .60, wag: .62, eyes: .40 }], [2.52]] },
  howl: { effect: 'howl', frames: [[0], [.36, { lift: .04, squash: -.08, pitch: -.22 }], [.76, { pitch: -.62, open: .66, eyes: .70, arms: .10 }],
    [2.12, { pitch: -.66, open: .82, eyes: .76 }], [2.52, { pitch: -.30, open: .20 }], [2.92]] },
  pant: { effect: 'none', frames: [[0], [.30, { open: .48, pant: 1, eyes: .20 }], [1.62, { open: .55, pant: 1, wag: .72 }], [2.02]] },
  // Species habits: the cat sharpens its claws on a trunk or a plank, the red panda climbs a little way up
  // a tree, the axolotl paddles about in the water and the rabbit drums its hind feet when alarmed.
  claw: { effect: 'debris', frames: [[0], [.30, { lift: .16, squash: -.12, pitch: -.18, arms: 1.12, paw: 1.18 }],
    [.55, { lift: .19, arms: 1.22, paw: .56, eyes: .35 }], [.80, { lift: .19, arms: 1.18, paw: 1.3, eyes: .55 }],
    [1.05, { lift: .19, arms: 1.22, paw: .5, eyes: .6 }], [1.30, { lift: .17, arms: 1.1, paw: 1.24, eyes: .5 }], [1.68, { tilt: .14 }], [2.02]] },
  climb: { effect: 'none', frames: [[0], [.35, { lift: .14, squash: -.15, pitch: -.34, arms: 1.25 }],
    [.82, { lift: .36, pitch: -.40, arms: 1.40, paw: .8 }], [1.32, { lift: .48, pitch: -.38, arms: 1.35, paw: -.8 }],
    [1.84, { lift: .42, pitch: -.30, arms: 1.30, eyes: .4 }], [2.32, { lift: .12, squash: .12 }], [2.72]] },
  swim: { effect: 'bubbles', frames: [[0], [.36, { lift: -.20, squash: .08, arms: .5 }],
    [.82, { lift: -.24, lean: .12, arms: .9, paw: .7, wag: .8 }], [1.32, { lift: -.24, lean: -.12, arms: .9, paw: -.7, wag: .8 }],
    [1.82, { lift: -.24, lean: .12, arms: .9, paw: .7, wag: .8, eyes: .4 }], [2.32, { lift: -.22, lean: -.1, arms: .8, paw: -.6, wag: .7 }],
    [2.80, { lift: -.08 }], [3.12]] },
  thump: { effect: 'dust', frames: [[0], [.18, { lift: .2, open: .6, arms: .6, eyes: .1 }], [.40, { squash: .22 }], [.55, { lift: .06, paws: .6 }],
    [.70, { squash: .2 }], [.85, { lift: .06 }], [1.00, { squash: .2 }], [1.48, { tilt: -.2 }], [1.90]] },
};

const BUTTONS = {
  pet: ['nuzzle', 'wave', 'twirl', 'flop', 'boing', 'roll'],
  play: ['fetch', 'dribble', 'volley', 'leapfrog', 'sing', 'pounce', 'dance', 'boing', 'chase', 'catch'],
  feed: ['nibble', 'toss', 'sniff'],
  wash: ['rinse', 'shake', 'scrub', 'splash'],
  medicine: ['tonic', 'remedy', 'recover'],
  sleep: ['curl', 'loaf'],
  wake: ['stretch', 'wakeHop', 'wave'],
  sky: ['gaze', 'shade', 'skyHop', 'lookout'],
  wildlife: ['wonder', 'startled', 'listen', 'lookout'],
};

export const FEATURE_CLIPS = {
  light: ['pawTap', 'listen', 'boing'],
  spark: ['inspect', 'pawTap', 'listen'],
  water: ['sip', 'splash', 'pawTap'],
  scan: ['inspect', 'wave', 'dance'],
  flower: ['sniff', 'listen', 'inspect', 'sneeze'],
  shell: ['listen', 'pawTap', 'inspect', 'dig'],
  snow: ['dig', 'boing', 'inspect', 'roll'],
  rest: ['rest', 'yawn', 'stretch'],
  food: ['nibble', 'sniff'],
  bath: ['scrub', 'shake'],
};

// Habits of single pets at a feature, in place of the common clips: the rabbit nibbles at flowers and
// shoots, the cat pats and pounces at the light spots, the axolotl splashes in the bath rather than shake.
export const SPECIES_FEATURE_CLIPS = {
  rabbit: { flower: ['nibble', 'sniff', 'nibble', 'listen'] },
  cat: { light: ['pawTap', 'pounce', 'pawTap', 'boing'] },
  axolotl: { bath: ['splash', 'scrub', 'splash'], water: ['splash', 'sip', 'splash'] },
};

// A pet's own way of doing a common thing: the penguin curls up in the cold instead of shivering, the
// axolotl rests while it dries instead of shaking itself.
export const SPECIES_CLIP_SWAPS = {
  penguin: { shiver: 'curl' },
  axolotl: { shake: 'sigh' },
};

export const clipLength = (name) => CLIPS[name]?.frames.at(-1)[0] ?? 0;
export const clipEffect = (name) => CLIPS[name]?.effect;

const EMOTION_POSES = {
  joyful: { wag: .36, cheeks: .34, lid: .17, smile: .31, perk: .13, bounce: .042 },
  affectionate: { wag: .45, cheeks: .67, lid: .42, smile: .43, tilt: .17, bounce: .014 },
  curious: { lid: -.16, brow: .18, perk: .30, pitch: -.085, tilt: .18, smile: -.19 },
  surprised: { lid: -.29, brow: .25, perk: .43, pitch: -.13, smile: -.24, open: .33 },
  relaxed: { lid: .34, cheeks: .26, smile: .32, tilt: -.13, pitch: .06 },
  hungry: { brow: -.18, droop: .13, pitch: .16, smile: -.21, open: .12 },
  lonely: { lid: .21, brow: -.25, droop: .39, pitch: .25, tilt: -.10, smile: -.31 },
  bored: { lid: .34, brow: .12, droop: .24, pitch: .12, tilt: .14, smile: -.25 },
  sleepy: { lid: .40, droop: .38, pitch: .22, tilt: .072 },
  uncomfortable: { lid: .22, brow: .29, droop: .18, pitch: .15, tilt: -.071, smile: -.26 },
  unwell: { lid: .37, brow: -.30, droop: .53, pitch: .21, tilt: -.09, smile: -.31, cheeks: -.29 },
};

const CLIP_EMOTIONS = {
  nuzzle: 'affectionate', flop: 'affectionate', glee: 'joyful', dance: 'joyful', fetch: 'joyful', boing: 'joyful',
  dribble: 'joyful', volley: 'joyful', leapfrog: 'joyful', sing: 'joyful',
  twirl: 'joyful', wakeHop: 'joyful', splash: 'joyful', rinse: 'relaxed', sigh: 'relaxed', rest: 'relaxed',
  wonder: 'curious', listen: 'curious', inspect: 'curious', gaze: 'curious', shade: 'curious', skyHop: 'curious',
  startled: 'surprised', droop: 'lonely', grumble: 'hungry', yawn: 'sleepy',
  tonic: 'relaxed', remedy: 'relaxed', recover: 'joyful',
  scratch: 'relaxed', roll: 'joyful', chase: 'joyful', sneeze: 'surprised', lookout: 'curious', sunbathe: 'relaxed',
  shiver: 'uncomfortable', catch: 'joyful', howl: 'curious', pant: 'joyful',
};

export function emotionPose(emotion, clip, age, time) {
  const idle = EMOTION_POSES[emotion] ?? {};
  const expression = EMOTION_POSES[CLIP_EMOTIONS[clip]];
  const gain = clipLength(clip) ? Math.sin(Math.PI * Math.min(1, Math.max(0, age / clipLength(clip)))) : 0;
  const fields = { ...idle };
  if (expression) {
    for (const [key, value] of Object.entries(expression)) fields[key] = (idle[key] ?? 0) * (1 - gain) + value * gain;
  }
  fields.tilt = (fields.tilt ?? 0) * (.76 + Math.sin(time * 2.3) * .24);
  return fields;
}

export function sampleClip(name, age) {
  const frames = CLIPS[name]?.frames;
  if (!frames || age <= 0 || age >= frames.at(-1)[0]) return {};
  const index = frames.findIndex(([at]) => at > age);
  const [start, left = {}] = frames[index - 1];
  const [end, right = {}] = frames[index];
  const t = (age - start) / (end - start);
  const eased = t * t * (3 - 2 * t);
  const pose = {};
  for (const field of new Set([...Object.keys(left), ...Object.keys(right)])) {
    const from = left[field] ?? 0;
    pose[field] = from + ((right[field] ?? 0) - from) * eased;
  }
  return pose;
}

export function shuffleClips(random = Math.random) {
  const bags = new Map();
  return (name, variants = BUTTONS[name]) => {
    if (!variants?.length) return undefined;
    const state = bags.get(name) ?? { queued: [], last: undefined };
    if (!state.queued.length) {
      state.queued = [...variants];
      for (let index = state.queued.length - 1; index > 0; index--) {
        const other = Math.floor(random() * (index + 1));
        [state.queued[index], state.queued[other]] = [state.queued[other], state.queued[index]];
      }
      if (state.queued.length > 1 && state.queued.at(-1) === state.last) {
        [state.queued[0], state.queued[state.queued.length - 1]] = [state.queued.at(-1), state.queued[0]];
      }
    }
    state.last = state.queued.pop();
    bags.set(name, state);
    return state.last;
  };
}

const NEED_ACTIVITIES = {
  fullness: ['sniff', 'sip'],
  joy: ['wave', 'nuzzle'],
  play: ['pounce', 'dance'],
  energy: ['yawn', 'rest'],
  hygiene: ['scrub', 'shake'],
  health: ['rest', 'sigh'],
};

// The surroundings shape what a contented pet does: rain sends it to shelter, cold makes it shiver, a clear day
// invites a sunbathe, the night a howl or a look at the stars, and falling petals, snow or bubbles something to catch.
export function chooseActivity(needs, previous, random = Math.random, context = {}) {
  const urgent = Object.keys(NEED_ACTIVITIES)
    .filter((key) => needs?.[key] < 49)
    .sort((a, b) => needs[a] - needs[b]);
  const highest = urgent[0];
  const closeNeeds = highest ? urgent.filter((key) => needs[key] <= needs[highest] + 9) : [];
  let candidates;
  if (highest) {
    candidates = [...NEED_ACTIVITIES[highest], ...closeNeeds.flatMap((key) => NEED_ACTIVITIES[key]), 'visit', 'wander',
      ...(highest === 'joy' ? ['droop'] : highest === 'fullness' ? ['grumble'] : []), ...(context.cold ? ['shiver'] : [])];
  } else if (context.wet) {
    candidates = ['shelter', 'shelter', 'shake', 'listen', 'lookout'];
  } else {
    candidates = ['visit', 'visit', 'wander', 'pace', 'listen', 'stretch', 'boing', 'glee', 'sigh', 'scratch', 'lookout', 'roll', 'chase'];
    if ((needs?.play ?? 80) >= 70 && (needs?.energy ?? 80) >= 62) candidates.push('zoomies', 'zoomies');
    if (context.air) candidates.push('catch');
    if (context.sunny) candidates.push('sunbathe', 'sunbathe');
    if (context.night) candidates.push('howl', 'stargaze');
    if (context.cold) candidates.push('shiver', 'shiver');
    if (context.critter) candidates.push('stalk');
    // The scenery beyond the main feature, a butterfly to chase, and the species' own pleasures.
    if (context.scenery) candidates.push('scenery', 'scenery');
    if (context.flier) candidates.push('chaseFlier');
    if (context.slide) candidates.push('slide', 'slide');
    if (context.swim) candidates.push('swim', 'swim');
    // The habitat's own rain, snow or sand counts too, more lightly than real weather.
    if (context.drizzle) candidates.push('shelter', 'shake');
    if (context.flurry) candidates.push('shiver');
    if (context.sandy) candidates.push('shake', 'sneeze');
  }
  const fresh = candidates.filter((value) => value !== previous);
  return fresh[Math.floor(random() * fresh.length)];
}
