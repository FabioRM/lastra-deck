// The alien planet's invented animals move by mechanisms borrowed from real ones, so that what the panel
// shows reads as weight, push and recovery even in silhouette. Each form has a real analogue:
//
//   strider   harvestmen and stick insects: six long legs in two alternating tripods; the body vaults
//             over the planted tripod like an inverted pendulum and shifts towards its two-legged side.
//   grazer    tortoises and armadillos: a heavy, low body on short legs, slow to start and to turn, its
//             armour carried with inertia.
//   spire     giraffes and wading birds: a tall load (spire, crest, turret) balanced above a short body;
//             the tall part lags the body's accelerations and settles like a pendulum.
//   hopper    frogs and jerboas: a crouch that loads the hind legs before the leap, an extension at
//             take-off, the forefeet first on landing and a squat that absorbs it.
//   sail      albatrosses and frigatebirds: a coordinated turn begins with a bank, the tilted lift then
//             bends the path; flapping and gliding alternate, a turn costs height that flapping regains.
//   orb       jellyfish and salps: jet pulses of the bell, coasting between them; momentum carries the
//             body on while the bell turns, so it skids outward in a turn.
//   petal     butterflies and manta rays: flexible wings that beat with a wave from root to margin and
//             fold partly to brake.
//   ribbon    snakes and nemertean worms: the body follows the path its head traced, so a bend travels
//             from head to tail.
//   trilobe   isopods and millipedes: a wave of short legs under rigid plates, from the rear forwards.
//   stalker   wolf spiders and cats: a low approach, a braced stance before the dash, the legs gathered
//             in a pause.
//
// The locomotion calls the hooks below; the body's own motions over its planted feet (sway, vault,
// crouch, lean) and the lag of tall parts travel to the shader in one instanced attribute, the carriage.
import * as THREE from '../../node_modules/three/build/three.module.js';
import { liveryFor } from './habitat-liveries.mjs';

const { clamp, lerp } = THREE.MathUtils;
const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));
const approach = (value, target, amount) => value + clamp(target - value, -amount, amount);

// Height of the trunk above the ground in model units, per walking form, as built in
// habitat-animal-geometry.mjs: the trunk leans about it.
const TRUNK = { strider: .88, spire: .59, hopper: .38, grazer: .44, trilobe: .19, stalker: .24 };
// The middle of the stance of the tripod with two legs on the +z side: its legs' phase is 0, and a foot
// is planted for the first 62 % of its cycle (the shader's stance).
const MID_STANCE = .62 * Math.PI;

// Per form, then per species on top of it (see ALIEN_SPECIES).
//   pace          share of the form's walking pace
//   cadence       share of the form's wing beat
//   turnBeat      a petal flier's outer wing beating wider in a turn and its inner one narrower, by this share
//                 at a turn of 1.6 rad/s
//   brakeFold     how far a petal flier closes its petals as it brakes (as when it folds them perched)
//   sway, vault   sideways shift and rise of the trunk over the planted tripod, model units at full pace
//   wobble        sideways give of the trunk to the pull of a turn (model units per m/s²), on a spring of
//                 wobbleHz and wobbleDamping: on a narrow stance it overshoots and comes back
//   settle        dip of the trunk under braking (model units per m/s²), held up again on its legs
//   pendulum      lean of a part hanging on a stalk under the body's accelerations (rad per m/s²), on a
//                 spring of pendulumHz and pendulumDamping
//   strideFloor   share of its stride a walker keeps as it slows: its steps shorten when it brakes
//   brake         how hard it brakes, as a share of the usual deceleration
//   brakeLean     lean back of the trunk while braking (rad per m/s²)
//   swing         lean of the tall parts against the body's accelerations (rad per m/s², fore and aft)
//                 and sway (rad per m/s², sideways in a turn), on a spring of swingHz and swingDamping
//   shieldRoll    roll of a heavy shield out of a turn (rad per m/s²); shieldShift the trunk's with it
//   carapace      shift of a trilobite's heavy carapace out of a turn (model units per m/s²), at most
//                 carapaceMax, on a spring of carapaceHz and carapaceDamping
//   search        how low the trunk goes while it searches the ground for food (model units), with
//                 searchLean nose down and searchPace of its pace
//   loadShift     sideways shift of the trunk onto the tripod that stays down, at the end of a pause before
//                 it sets off (model units), with loadLean forward
//   turret        how far the turret sways the trunk over the two feet down while the third steps; the
//                 turret itself is held level
//   probe         a walker that slows as each tripod comes down, to set its feet precisely: the least share
//                 of its pace while a foot is placed
//   stepTurn      a walker that turns only while a tripod is planted: how much of the turn gathers there
//   bend          a crawler whose body follows its path: the tightest its path turns, per model unit of travel
//   turnMax       the fastest a walker turns (rad/s), where it is slower than the usual: a top-heavy one
//   upright       a spire that holds its crown upright against the tilt of the ground under it
//   crouch, crouchTime   how low a hopper squats before the leap (model units) and for how long
//   landing       a hopper landing forefeet first, then the hind feet: its dips (model units) and lean
//   hop           length and height of a hopper's leaps, as shares of the form's; hops alternates a
//                 long and a short leap of these shares
//   bankMax, rollRate   a sail's greatest bank and how fast it rolls into it
//   sink          a sail's height traded for its glides: how fast it sinks gliding and climbs back
//                 flapping (m/s), and how far it sinks at most (m)
//   turnSink      how fast a sail sinks at its greatest bank, beating or not (m/s): a turn costs height
//   flare         how far a sail raises its nose against its braking (rad per m/s²), to slow down
//   slip          how quickly an orb's path follows its heading (1/s): lower skids further in a turn
//   hold          an orb that keeps its height between beats: how far each beat lifts it (m)
//   drift         an orb carried off its way by the air: how fast it drifts (m/s) and how far it lets itself
//                 go before its beats take it back (m)
//   brace         a stalker's stance before its dash: how low the trunk goes (model units) and how far the
//                 nose dips (rad), held for braceTime seconds before it springs
//   low           how low a stalker keeps its trunk while it dashes (model units)
//   rush          a stalker whose prey dodges aside as it springs, by so many radians off straight away,
//                 and which turns at the end of its dash and rushes after it a second time
//   gather, push  how low a stalker sinks while it pauses (model units) and its nose with it (rad), and
//                 how far it leans into the push as it sets off (rad per m/s²)
export const ALIEN_FORMS = Object.freeze({
  strider: { sway: .045, vault: .03 },
  grazer: { sway: .03, vault: .012 },
  spire: { sway: .03, vault: .02, swing: .35, swingSide: .3, swingHz: 1.4, swingDamping: .3 },
  hopper: { crouch: .05, crouchTime: .18 },
  sail: { bankMax: .52, rollRate: 1.5, sink: [.2, .35, .8], turnSink: .45, flare: .25 },
  orb: { slip: 1.7, tilt: .5 },
  petal: { turnBeat: .3 },
  ribbon: { bend: 1.7 },
  stalker: { brace: [.04, .1], braceTime: .45 },
});
export const ALIEN_SPECIES = Object.freeze({
  // Weight passes from one tripod to the other: the trunk swings well out over the two-legged side and
  // vaults over each.
  prismStrider: { sway: .08, vault: .045 },
  // Slow, deliberate steps; stopping, the trunk dips a little and is held up again on straight legs
  // while the lantern on its brow swings and settles.
  duskStrider: { pace: .72, sway: .05, vault: .03, settle: .05, pendulum: .6, pendulumHz: .9, pendulumDamping: .16 },
  // On its narrow stance the trunk gives to the pull of a turn, well out over the outer feet, and rocks
  // back past the middle before it settles: two or three swings, slower than its steps.
  iceStilt: { sway: .035, vault: .03, wobble: .32, wobbleHz: 1.1, wobbleDamping: .15 },
  // Braking, it runs its speed off over a few steps instead of stopping dead, its steps shortening as it
  // slows, while it leans back on its forelegs.
  amberStilt: { sway: .05, vault: .03, strideFloor: .15, brakeLean: .8, brake: .15 },
  // The shield's mass swings out of a turn and takes the trunk a little with it; as the turn ends it
  // swings back past level and settles.
  shieldGrazer: { shieldRoll: 1.1, shieldShift: .1 },
  // Its blades lag as it sets off and swing past upright before they settle.
  crownback: { swing: .55, swingHz: 1.5, swingDamping: .22 },
  // Searching the ground it walks slowly with its body low and its nose down.
  sulphurGrazer: { search: .07, searchLean: .16, searchPace: .62 },
  // At the end of a pause it moves its load onto the tripod that will stay down, then steps.
  cinderback: { loadShift: .12, loadLean: .15 },
  // The trunk sways over the two feet down while the third steps; the turret stays level.
  turretWalker: { turret: .3, swing: 0, swingSide: 0 },
  // A tall crown: after a stop it rocks back and forth two or three times and settles, without being
  // pumped into flailing by stops and starts that follow each other closely.
  dawnSpire: { swing: .35, swingSide: .25, swingHz: 1.1, swingDamping: .2 },
  // It slows as each foot comes down, to set its thin legs exactly.
  needleWalker: { probe: .4, swing: .25, swingHz: 2.2, swingDamping: .15 },
  // It turns in steps, about a quarter of a radian with each tripod down, so a turn round takes six or
  // seven steps, its column of cubes upright: never faster than 1.6 rad/s, where its steps swung the
  // column round at up to 4.3. On a slope it holds the column plumb over its base, as one balances a stack.
  saltSpire: { stepTurn: .85, turnMax: 1.6, upright: true, swing: .2, swingSide: .15, swingHz: 1.2, swingDamping: .5 },
  // A deep, slow squat that loads the legs before each leap.
  pulseHopper: { crouch: .11, crouchTime: .4 },
  // Landing on its forefeet, then on its hind feet, it takes the landing in two dips.
  pollenHopper: { landing: [.035, .07, .16], crouchTime: .14 },
  // Short, quick hops from one footing to the next.
  mossHopper: { hop: [.55, .55], crouch: .035, crouchTime: .12 },
  // A long leap and a short one by turns, the squat between them matched to the leap to come.
  plasmaHopper: { hops: [1.35, .65], crouch: .06, crouchTime: .26 },
  // The ice kite loses more height in a turn, and flaps it back after.
  iceKite: { turnSink: .75 },
  // Braking, the violet kite raises its nose high, the whole wing against the air.
  violetKite: { flare: .55 },
  // The carbon orb is the heaviest: it skids furthest before its path comes round.
  carbonOrb: { slip: .8, tilt: .7 },
  // The amethyst orb keeps its height: each beat lifts it, and it settles back and hangs there.
  amethystOrb: { hold: .13 },
  // The pearl orb drifts slowly on the air, a third of a metre or so, and pulses its way back.
  pearlOrb: { drift: [.12, .35] },
  // The orchid ray rows on the air as a manta does in the water, with slow beats of its fins down which a
  // wave runs from the root to the margin (its own style in the animal shader).
  orchidRay: { cadence: .6 },
  // The copper bloomwing turns on its beat: the outer wing sweeps far wider than the inner one.
  copperBloom: { turnBeat: .8 },
  // The glacier bloomwing's pointed tips trail and flex on the upstroke (its own style in the shader).
  // The aurora petal brakes by half closing its petals, as it folds them when it settles.
  auroraPetal: { brakeFold: .5 },
  // The cinder ribbonworm runs its speed off over a second or so as it comes to a stop, its crawling wave
  // slowing with it and its bends staying where they press on the ground.
  cinderRibbon: { brake: .3 },
  // The crystal stalker settles into a low, braced stance, its weight on its gathered legs and its nose
  // down, for most of a second before it springs, as a cat does.
  crystalStalker: { brace: [.07, .16], braceTime: .8 },
  // The magma trilobite's heavy carapace makes it slow to turn, never faster than 1.1 rad/s where it
  // spun round at up to 2.35, and swings out of a turn over its outer legs and back.
  magmaTrilobe: { turnMax: 1.1, carapace: .9, carapaceMax: .07, carapaceHz: 1.2, carapaceDamping: .3 },
  // The obsidian stalker runs in low and leans back on its forelegs as it brakes.
  nightStalker: { low: .06, brakeLean: .2 },
  // The rose stalker pauses gathered low on its legs and pushes off into its first steps.
  roseStalker: { gather: [.05, .06], push: .14 },
  // The acid stalker's prey jinks aside as it springs; pulling up, it turns and rushes after it again, as
  // a cat does after a mouse that dodges.
  acidStalker: { rush: 1.4 },
});
const settings = new Map();
function motionOf(info) {
  if (!settings.has(info.id)) settings.set(info.id, { ...(ALIEN_FORMS[info.form] ?? {}), ...(ALIEN_SPECIES[info.id] ?? {}) });
  return settings.get(info.id);
}

// A petal flier in a turn and braking, eased for the shader: the share by which its outer wing beats wider
// and its inner one narrower (petalTurn, positive in a turn to the left, which the right wing rows round),
// and how far it closes its petals as it brakes (petalFold).
export function alienPetal(a, dt) {
  const s = a.alien;
  if (a.info.form !== 'petal' || !s) return null;
  const m = motionOf(a.info), flying = a.flies && !a.onSupport;
  const turn = flying ? (m.turnBeat ?? 0) * clamp((a.turnRate ?? 0) / 1.6, -1, 1) : 0;
  s.petalTurn = (s.petalTurn ?? 0) + (turn - (s.petalTurn ?? 0)) * (1 - Math.exp(-dt * 6));
  const close = flying && m.brakeFold ? m.brakeFold * smooth(-s.accel / .8) : 0;
  s.petalFold = (s.petalFold ?? 0) + (close - (s.petalFold ?? 0)) * (1 - Math.exp(-dt * 5));
  return s;
}

// The coordinated turn of a sail: it rolls towards the bank its wanted turn needs, and only the bank
// turns its path, so the wing tilts before the heading swings and levels before the turn ends. A walker
// turns as the locomotion has it, no faster than its turnMax.
const GRAVITY = 3.2;
export function alienTurnRate(a, idealTurn, dt) {
  if (a.info.form !== 'sail' || !a.flies) {
    const m = motionOf(a.info);
    // A ribbon worm's body lies along the path its head traced and bends no tighter than `bend` per model
    // unit, so even pressed by a rock its path turns no tighter than that: turning faster swung the body
    // round its middle and dragged the bends that grip the ground sideways over it.
    const most = m.bend ? Math.min(m.turnMax ?? Infinity, Math.abs(a.velocity) * m.bend / a.scale) : m.turnMax;
    return most !== undefined ? clamp(a.turnRate, -most, most) : a.turnRate;
  }
  // Taking off, it has little airspeed yet: it turns as if it had most of its cruising pace.
  const m = motionOf(a.info), speed = Math.max(a.gait[0] * a.pace * .7, a.velocity);
  const wanted = clamp(Math.atan(idealTurn * speed / GRAVITY), -m.bankMax, m.bankMax);
  // It rolls on from the bank it shows: in flight that is the bank it had, and leaving a perch it is level,
  // where the bank it had when it alighted snapped back in a single frame.
  a.bankAngle = approach(-(a.roll ?? 0), wanted, m.rollRate * dt);
  return clamp(GRAVITY * Math.tan(a.bankAngle) / speed, -2.35, 2.35);
}

// An orb's path follows its heading with a lag: thrust comes along the bell's axis, momentum keeps the
// old way, so in a turn it skids outward and comes round.
export function alienTravel(a, travelYaw, dt) {
  if (a.info.form !== 'orb' || !a.flies || a.onSupport) { a.slipYaw = undefined; return travelYaw; }
  const m = motionOf(a.info);
  a.slipYaw = a.slipYaw === undefined ? travelYaw : a.slipYaw + wrap(travelYaw - a.slipYaw) * (1 - Math.exp(-dt * m.slip));
  return a.slipYaw;
}

// Attitude of an alien flier, after the locomotion's own: a sail lies at its bank, which leads the turn
// (a negative roll lowers the left wing, the inner one in a left turn, as the heading grows to the
// left); an orb tilts its bell into its skid, the more the faster it goes. A petal keeps the bank into
// the turn that the locomotion gives every flier.
export function alienAttitude(a, dt) {
  if (!a.flies || a.onSupport) { a.bankAngle = a.climbRate = a.sunk = 0; a.drift = undefined; return; }
  const pace = clamp(a.velocity / Math.max(.05, a.gait[0] * a.pace), 0, 1.5);
  // A sail trades height for its glides: gliding it sinks slowly, beating its wings it climbs back, so
  // the panel sees a swoop between two bouts of flapping. Making for its perch it climbs back at once.
  let sinking = 0;
  if (a.info.form === 'sail') {
    const m = motionOf(a.info), [sink, climb, most] = m.sink, old = a.sunk ?? 0;
    const homing = a.support && a.returnIn <= 0, power = a.wingPower ?? 1;
    // A banked turn costs height too, which the beating after it wins back.
    const turning = m.turnSink * Math.abs(a.bankAngle ?? 0) / m.bankMax;
    const rate = homing ? -1 : (power < .4 ? sink : -climb * power) + turning;
    // Never within 0.8 m of the ground; over rising ground it climbs back as fast as making for a perch.
    const room = Math.max(0, a.y - a.floor - .8);
    a.sunk = clamp(old + rate * dt, 0, most);
    if (a.sunk > room) a.sunk = Math.max(room, old - dt);
    a.y -= a.sunk;
    sinking = (a.sunk - old) / dt;
  }
  // The body follows its smoothed climb, not each step's: over uneven ground a flier's height is
  // corrected in small steps that would otherwise rock its nose up and down from one frame to the next.
  const climb = (a.base - a.oldBase) / dt - sinking;
  a.climbRate = (a.climbRate ?? 0) + (climb - (a.climbRate ?? 0)) * (1 - Math.exp(-dt * 3));
  const steepest = a.info.movement === 'hover' ? .24 : .52;
  let pitch = clamp(Math.atan2(a.climbRate, Math.max(.9, a.velocity)), -steepest, steepest);
  // A sail brakes by raising its nose, the wing meeting the air at a steeper angle.
  if (a.info.form === 'sail') pitch = Math.min(.8, pitch + motionOf(a.info).flare * clamp(-(a.alien?.accel ?? 0), 0, 1.2));
  // Eased from the attitude shown at the last tick, whatever else set it meanwhile.
  a.pitch = a.oldPitch + (pitch - a.oldPitch) * (1 - Math.exp(-dt * 6));
  if (a.info.form === 'sail') { a.roll = -(a.bankAngle ?? 0); return; }
  if (a.info.form !== 'orb') return;
  const m = motionOf(a.info), skid = a.slipYaw === undefined ? 0 : wrap(a.heading - a.slipYaw);
  const target = clamp(-m.tilt * Math.sin(skid) * Math.min(1, pace), -.38, .38);
  a.roll = a.oldRoll + (target - a.oldRoll) * (1 - Math.exp(-dt * 4.8));
  if (m.drift) drift(a, m, dt);
}

// An orb that lets itself drift (drift) is carried slowly off its place or its way by the air, now to one
// side and now to the other as the current turns, mostly across the view; when it has gone far enough, or
// flees, it takes itself back with the thrust of its next beats, as a moon jelly holding its place does.
// The drift is kept as an offset from where the locomotion has the orb, so it never adds up: the beats
// that correct it undo it.
function drift(a, m, dt) {
  const [speed, most] = m.drift, s = a.drift ??= { x: 0, z: 0, clock: a.phase * 40, back: false };
  s.clock += dt;
  let dx, dz;
  if (s.back || a.intent === 'escape' && Math.hypot(s.x, s.z) > .05) {
    // The thrust of the beat, as in alienClimbShare: a beat takes back nineteen parts in twenty.
    const k = Math.min(1, 6 * Math.max(0, Math.cos(a.beat - .48)) ** 2 * dt);
    dx = -s.x * k; dz = -s.z * k;
    s.back = Math.hypot(s.x + dx, s.z + dz) >= .03;
  } else if (a.intent === 'escape') {
    dx = dz = 0;
  } else {
    const way = a.phase * 2 * Math.PI + s.clock * .09;
    dx = Math.cos(way) * speed * dt; dz = .4 * Math.sin(way) * speed * dt;
    if (Math.hypot(s.x + dx, s.z + dz) > most) s.back = true;
  }
  s.x += dx; s.z += dz; a.x += dx; a.z += dz;
}

// An orb climbs as a jellyfish does, on the beats of its bell: each contraction thrusts it up and it
// hardly rises between them, so the panel sees the pulse and the rise with it; going down, it sinks
// between the beats. The share of its usual rate of climb at this point of the beat: rising, half of it
// on average, a body length or two at each beat; sinking, all of it.
export function alienClimbShare(a) {
  if (a.info.form !== 'orb' || !a.flies) return 1;
  const thrust = Math.max(0, Math.cos(a.beat - .48)) ** 2;
  return a.goalLevel > a.level ? .1 + 1.6 * thrust : 1.25 - thrust;
}

// The rise and fall of an orb about its height with the beats of its bell (m). Most swell up
// and down with each beat. One that holds its height (hold, the rise at a beat) takes each push as a
// jellyfish keeping its depth does: the contraction lifts it, it sinks back a little past its height,
// settles there and hangs at that height until the next beat. The thrust of a beat runs over the half
// of the cycle round beat 0.48 (alienClimbShare); the body rises over most of it, lagging the push.
export function alienBob(a) {
  const hold = motionOf(a.info).hold;
  if (!hold) return .075 * Math.sin(a.beat - .85);
  const cycle = (((a.beat - .48 + Math.PI / 2) / (2 * Math.PI)) % 1 + 1) % 1;
  if (cycle < .35) return hold * smooth(cycle / .35);
  // Back down past its height by a sixth of the rise, and up again to it, level as it arrives.
  const u = Math.min(1, (cycle - .35) / .45);
  return hold * Math.cos(1.5 * Math.PI * u) * (1 - u) ** 2;
}

// A sail that has given up half the height it can spare, gliding or turning, beats its wings until it has
// won it back, and only then glides again.
export function alienRegains(a) {
  if (a.info.form !== 'sail') return false;
  const sunk = a.sunk ?? 0;
  if (sunk > .5 * motionOf(a.info).sink[2]) a.regaining = true;
  else if (sunk < .05) a.regaining = false;
  return Boolean(a.regaining);
}

// A damped spring of the animal's own (natural frequency in Hz, damping ratio) pulled towards a target.
function spring(s, i, target, dt, hz, damping) {
  const w = 2 * Math.PI * hz;
  s.speeds[i] += (w * w * (target - s.springs[i]) - 2 * damping * w * s.speeds[i]) * dt;
  s.springs[i] += s.speeds[i] * dt;
  return s.springs[i];
}

const smooth = (t) => { const u = clamp(t, 0, 1); return u * u * (3 - 2 * u); };
// A rise from `from` to its peak and a fall to `to`, 0 outside.
const bump = (t, from, peak, to) => (t < from || t > to ? 0 : t < peak ? smooth((t - from) / (peak - from)) : 1 - smooth((t - peak) / (to - peak)));
// Where the step cycle of the tripod with two legs on the +z side stands, from 0 to 1.
const cycleOf = (a) => ((a.beat / (2 * Math.PI)) % 1 + 1) % 1;

// The two tripods of a six-legged walker: the trunk vaults over the planted one, highest at its
// mid-stance, and shifts towards its side with two legs.
function tripods(a, m, c) {
  const amount = clamp(a.amplitude ?? 0, 0, 1), mid = a.beat - MID_STANCE;
  c[0] += (m.sway ?? 0) * amount * Math.cos(mid);
  c[1] += (m.vault ?? 0) * amount * Math.cos(2 * mid);
}

// Feet of the three-legged turret walker in model units (habitat-animal-geometry.mjs): front right, the
// single left one, rear right, in the order they step. While one steps, the body's weight must lie over
// the line between the two others: the point of that line nearest the body's centre.
const TURRET_FEET = [[.46, .42], [.02, -.42], [-.19, .42]];
const TURRET_HOLDS = TURRET_FEET.map((_, i) => {
  const [p, q] = TURRET_FEET.filter((__, j) => j !== i), dx = q[0] - p[0], dz = q[1] - p[1];
  const t = -(p[0] * dx + p[1] * dz) / (dx * dx + dz * dz);
  return [p[0] + dx * t, p[1] + dz * t];
});

// A ribbon worm's line in model units at s along it from its middle, as the shader lays it (trailAngle and
// trailPoint in habitat-fauna.mjs, with its TRAIL_NODE): curvature k0 to the head, running through k1 half a
// tail behind and k2 a whole tail behind, the line keeping its length through the bend.
const RIBBON_NODE = .62;
function ribbonAngle(s, k0, k1, k2) {
  if (s >= 0) return k0 * s;
  let d = Math.max(s, -RIBBON_NODE), angle = k0 * d - (k1 - k0) * d * d / (2 * RIBBON_NODE);
  if (s < -RIBBON_NODE) {
    d = Math.max(s + RIBBON_NODE, -RIBBON_NODE); angle += k1 * d - (k2 - k1) * d * d / (2 * RIBBON_NODE);
    angle += k2 * Math.min(0, s + 2 * RIBBON_NODE);
  }
  return angle;
}
function ribbonLine(s, k0, k1, k2) {
  let x = 1, z = 0;
  for (let i = 1; i <= 8; i++) {
    const angle = ribbonAngle(s * i / 8, k0, k1, k2), w = i === 8 ? 1 : i % 2 ? 4 : 2;
    x += w * Math.cos(angle); z += w * Math.sin(angle);
  }
  return [x * s / 24, z * s / 24];
}
// Where along a ribbon worm (shares of its half length) the ground under its line is sampled.
const RIBBON_SAMPLES = [-1, -2 / 3, -1 / 3, 1 / 3, 2 / 3, 1];

// A ribbon worm's body lies on the ground along its whole length, over bumps, hollows and slopes, as a
// snake's does: the height the ground asks of its line above the line pitched and rolled at its middle,
// fitted as b1 s + b2 s² + b3 s³ (model units, s along it), eased in. A stiff line pitched to the ground
// just ahead of its middle stood off a hollow or sank into a rise by up to a quarter of a metre at its ends.
function ribbonGround(a, s, dt, floorAt) {
  const g = s.ground ??= [0, 0, 0];
  let b1 = 0, b2 = 0, b3 = 0;
  if (floorAt && !a.onSupport && !a.climbTarget && !(a.coilLeft > 0)) {
    const reach = a.halfX / a.scale * .95, k0 = a.shownCurve ?? 0, [k1, k2] = a.shownTrail ?? [k0, k0];
    const cp = Math.cos(a.pitch), sp = Math.sin(a.pitch), cr = Math.cos(a.roll), sr = Math.sin(a.roll);
    const ch = Math.cos(a.heading), sh = Math.sin(a.heading), lift = a.scale * Math.max(.5, cp * cr);
    const middle = (a.floor - a.y) / lift;
    let s2 = 0, s4 = 0, s6 = 0, d1 = 0, d2 = 0, d3 = 0;
    for (const share of RIBBON_SAMPLES) {
      const along = share * reach, [lx, lz] = ribbonLine(along, k0, k1, k2);
      // The body's model axes in the world: pitch about z, then roll about x, then the heading about y.
      const x1 = lx * cp, y1 = lx * sp * cr - lz * sr, z1 = lx * sp * sr + lz * cr;
      const wx = a.x + a.scale * (x1 * ch + z1 * sh), wz = a.z + a.scale * (z1 * ch - x1 * sh);
      const need = (floorAt(wx, wz) - a.y - a.scale * y1) / lift - middle;
      s2 += along ** 2; s4 += along ** 4; s6 += along ** 6;
      d1 += along * need; d2 += along * along * need; d3 += along ** 3 * need;
    }
    // The samples lie evenly either side of the middle, so the even term fits on its own and the two odd
    // ones together.
    b2 = d2 / s4;
    const det = s2 * s6 - s4 * s4;
    if (Math.abs(det) > 1e-9) { b1 = (d1 * s6 - d3 * s4) / det; b3 = (d3 * s2 - d1 * s4) / det; }
    // Never more than a third of its half length up or down at the ends.
    const most = reach / 3;
    b1 = clamp(b1, -most / reach, most / reach); b2 = clamp(b2, -most / reach ** 2, most / reach ** 2); b3 = clamp(b3, -most / reach ** 3, most / reach ** 3);
  }
  const ease = 1 - Math.exp(-dt * 8);
  g[0] += (b1 - g[0]) * ease; g[1] += (b2 - g[1]) * ease; g[2] += (b3 - g[2]) * ease;
  return g;
}

const CARRIAGES = {
  // A ribbon worm (style 28 in the shader) carries the fit of its line to the ground in its first three
  // channels.
  ribbon(a, m, s, c, dt, clock, floorAt) {
    const g = ribbonGround(a, s, dt, floorAt);
    c[0] = g[0]; c[1] = g[1]; c[2] = g[2];
  },
  strider(a, m, s, c, dt) {
    tripods(a, m, c);
    // The pull of a turn sends the trunk outward (to +z in a left turn), and the narrow stance lets it
    // overshoot before it comes back over the feet.
    // No further than over its outer feet.
    if (m.wobble) c[0] += spring(s, 0, clamp(m.wobble * s.speed * a.turnRate, -.18, .18), dt, m.wobbleHz, m.wobbleDamping);
    // Braking, the trunk sinks a little onto its legs and is held up again.
    if (m.settle) c[1] += spring(s, 1, m.settle * Math.min(0, s.accel), dt, 1.6, .5);
    // A part hanging on a stalk swings forward as the body stops and back as it sets off.
    if (m.pendulum) c[3] = spring(s, 2, clamp(m.pendulum * s.accel, -.6, .6), dt, m.pendulumHz, m.pendulumDamping);
    if (m.brakeLean) c[2] = spring(s, 3, m.brakeLean * clamp(-s.accel, 0, 1.2), dt, 1.2, .8);
  },
  grazer(a, m, s, c, dt, clock) {
    tripods(a, m, c);
    const pull = s.speed * a.turnRate;
    // The shield's mass carries on out of the turn: it rolls outward (its top towards +z in a left
    // turn) and pulls the trunk a little after it, and both swing back as the turn ends.
    if (m.shieldRoll) {
      c[4] = spring(s, 0, clamp(-m.shieldRoll * pull, -.35, .35), dt, .9, .22);
      c[0] += spring(s, 1, m.shieldShift * pull, dt, .9, .4);
    }
    // Starting off, the blades lag behind (lean back); stopping, they swing on.
    if (m.swing) c[3] = spring(s, 2, clamp(m.swing * s.accel, -.6, .6), dt, m.swingHz, m.swingDamping);
    if (m.search) {
      s.search = approach(s.search ?? 0, searching(a, clock) ? 1 : 0, dt * 1.6);
      const k = smooth(s.search);
      c[1] -= m.search * k; c[2] -= m.searchLean * k;
    }
    if (m.loadShift) {
      // In the last moments of a pause, the load goes onto the tripod whose feet stay down when the other
      // lifts first, and forward over them; then it steps.
      const ending = a.rest > 0 && a.rest < .8 ? smooth((.8 - a.rest) / .5) : 0;
      const cycle = cycleOf(a), liftA = ((.62 - cycle) % 1 + 1) % 1, liftB = ((.12 - cycle) % 1 + 1) % 1;
      // The tripod with two legs on +z lifts first: the weight goes to the other, two legs on -z. Chosen
      // once as the shift begins: turning towards its way at the end of the pause steps the feet round,
      // and the load must not swing from one side to the other meanwhile.
      if (ending <= 0) s.loadSide = undefined;
      else s.loadSide ??= liftA < liftB ? -1 : 1;
      const side = s.loadSide ?? 0;
      c[0] += spring(s, 3, side * m.loadShift * ending, dt, 1.4, .7);
      c[2] += spring(s, 4, -m.loadLean * ending, dt, 1.4, .7);
    }
  },
  spire(a, m, s, c, dt) {
    if (m.turret) {
      // One leg steps at a time; the trunk sways over the line between the two feet down, leaning
      // towards it, and the turret is held level against the lean and the ground's tilt.
      const amount = clamp(a.amplitude ?? 0, 0, 1), cycle = cycleOf(a);
      let x = 0, z = 0;
      for (let i = 0; i < 3; i++) {
        const swing = (((cycle - i / 3) % 1 + 1) % 1 - .62) / .38;
        if (swing < 0) continue;
        const w = Math.sin(Math.PI * swing);
        x += TURRET_HOLDS[i][0] * w; z += TURRET_HOLDS[i][1] * w;
      }
      c[0] = m.turret * z * amount;
      c[2] = -m.turret * .8 * x * amount;
      c[3] = -(c[2] + a.pitch);
      c[4] = a.roll;
      return;
    }
    tripods(a, m, c);
    // The tall crown leans against the body's accelerations (back as it sets off, on as it stops) and
    // out of a turn, and swings back and forth before it settles.
    c[3] = spring(s, 2, clamp(m.swing * s.accel, -.6, .6), dt, m.swingHz, m.swingDamping);
    c[4] = spring(s, 3, clamp(-m.swingSide * s.speed * a.turnRate, -.4, .4), dt, m.swingHz, m.swingDamping);
    // A balanced crown leans against the trunk's pitch and roll, as the turret does, and swings about
    // the plumb line instead of about the body's.
    if (m.upright) { c[3] -= c[2] + a.pitch; c[4] += a.roll; }
  },
  hopper(a, m, s, c, dt) {
    const grounded = a.jumpPhase >= 1;
    if (grounded) {
      s.sinceLanding = (s.sinceLanding ?? 9) + dt;
      // The squat before the leap: the legs load as the wait runs out, deeper before a longer leap, and
      // stay loaded while the leap is put off; resting, it stands up again. Eased, so it never pops up or
      // down from one tick to the next.
      const depth = m.crouch * (s.nextHop ?? 1);
      const wanted = a.rest > 0 ? 0 : smooth(1 - a.jumpWait / m.crouchTime);
      s.load = approach(s.load ?? 0, wanted, 1.5 * dt / m.crouchTime);
      c[1] = -depth * s.load;
      c[2] = .5 * depth * s.load;
      // Landing: a dip as the legs take the weight; forefeet first, then the hind feet, for some.
      const t = s.sinceLanding, k = s.lastHop ?? 1;
      if (m.landing) {
        const [first, second, lean] = m.landing;
        c[1] -= k * (first * bump(t, 0, .05, .16) + second * bump(t, .1, .22, .42));
        c[2] -= k * lean * bump(t, 0, .06, .2);
      } else c[1] -= .025 * k * bump(t, 0, .06, .24);
      s.squat = c[1];
    } else {
      // Leaving the ground, the squat springs open.
      const release = 1 - smooth(a.jumpPhase / .18);
      c[1] = (s.squat ?? 0) * release;
    }
  },
  trilobe(a, m, s, c, dt) {
    // The heavy carapace carries on out of a turn: it shifts outward over the outer legs (to +z in a left
    // turn), no further than over their feet, and swings back past the middle as the turn ends before it
    // settles, slower than the legs step.
    if (m.carapace) c[0] = spring(s, 0, clamp(m.carapace * s.speed * a.turnRate, -m.carapaceMax, m.carapaceMax), dt, m.carapaceHz, m.carapaceDamping);
    // The body bows to the ground under it (a.bow, set by the locomotion, m at either end): a trilobite
    // never rises on its legs, so its rise carries instead the bow per square model unit from its middle
    // (style 27 in the shader), which brings each plate and its legs onto the ground under them.
    const reach = (a.halfX - .025) / a.scale;
    c[1] = (a.bow ?? 0) / a.scale / Math.max(.01, reach * reach);
  },
  stalker(a, m, s, c, dt, clock) {
    // Braced before the dash (a.brace, set by the locomotion): the trunk sinks onto the gathered legs and
    // the nose dips towards the prey; at the dash it springs open in a sixth of a second.
    s.brace = approach(s.brace ?? 0, a.brace ? 1 : 0, dt / (a.brace ? .6 * m.braceTime : .16));
    const k = smooth(s.brace);
    c[1] -= m.brace[0] * k; c[2] -= m.brace[1] * k;
    if (m.low) {
      s.low = approach(s.low ?? 0, a.intent === 'pounce' && clock < (a.dashUntil ?? 0) ? 1 : 0, dt * 3);
      c[1] -= m.low * smooth(s.low);
    }
    // Braking out of its run it leans back on its forelegs; settling into the braced stance, it does not.
    if (m.brakeLean) c[2] += (1 - k) * spring(s, 3, m.brakeLean * clamp(-s.accel, 0, 1.2), dt, 1.2, .8);
    if (m.gather) {
      // Pausing, it sinks onto its gathered legs, settling over half a second, nose a little down; setting
      // off, it rises again and leans into the push of its first steps.
      s.gather = approach(s.gather ?? 0, a.rest > 0 && !a.brace ? 1 : 0, dt / (a.rest > 0 ? .5 : .25));
      const g = smooth(s.gather) * (1 - k);
      c[1] -= m.gather[0] * g; c[2] -= m.gather[1] * g;
      c[2] -= spring(s, 4, m.push * clamp(s.accel, 0, 1.2), dt, 1.4, .7);
    }
  },
};

// How long a stalker holds its braced stance before it dashes, in seconds; 0 for any other animal.
export function alienBrace(a) {
  return a.info.form === 'stalker' ? motionOf(a.info).braceTime ?? 0 : 0;
}

// How far off straight away from a stalker its prey dodges as it springs, in radians, for a stalker that
// rushes after it a second time; 0 for any other.
export function alienRush(a) {
  return a.info.form === 'stalker' ? motionOf(a.info).rush ?? 0 : 0;
}

// Searching the ground for something to crop: on its way to a plant and while it picks at it.
const searching = (a, clock) => a.intent === 'graze' || (a.grazingUntil ?? -Infinity) > clock;

// A share of an alien walker's pace: slower while it searches the ground, halting for a moment as each
// tripod comes down for a walker that sets its feet precisely.
export function alienPace(a, clock, turnBrake = 1) {
  const m = motionOf(a.info);
  let share = alienPlacing(a);
  // A searching grazer already slows to steer. Cap its straight-line pace without
  // multiplying two brakes on a tight turn and leaving it shuffling in place.
  if (m.searchPace && searching(a, clock)) share *= Math.min(1, m.searchPace / Math.max(.01, turnBrake));
  return share;
}

// The share of its pace a walker that sets its feet precisely keeps as each tripod comes down (probe). It
// slows there whichever way it walks, on its way out of a corner too, where it used to walk on at an even
// pace and set its feet down anyhow.
export function alienPlacing(a) {
  const m = motionOf(a.info);
  if (!m.probe) return 1;
  const cycle = cycleOf(a);
  return 1 - (1 - m.probe) * Math.max(bump(cycle, .8, .93, 1), bump(cycle, .3, .43, .5));
}

// How hard an alien walker slows down, as a share of the usual: a long-legged one runs its speed off over
// a few shortening steps instead of stopping dead.
export function alienBrake(a) {
  return motionOf(a.info).brake ?? 1;
}

// How much of a tick's turn a walker takes now: one that turns in steps turns while a tripod stands
// planted and hardly at all while the feet change over.
export function alienTurnShare(a) {
  const m = motionOf(a.info);
  return m.stepTurn ? 1 + m.stepTurn * Math.cos(2 * (a.beat - MID_STANCE)) : 1;
}

// A hopper leaving the ground: the height and length of this leap, for those whose leaps differ from
// their form's, short ones or a long and a short by turns.
export function alienLaunch(a) {
  const m = motionOf(a.info), s = a.alien;
  if (!s) return;
  s.load = 0;
  s.base ??= { time: a.flightTime, height: a.jumpHeight };
  const turn = s.hops = (s.hops ?? 0) + 1;
  const k = m.hops ? m.hops[turn % m.hops.length] : 1;
  const [length, height] = m.hop ?? [1, 1];
  const rise = height * k;
  a.flightTime = s.base.time * Math.sqrt(rise);
  a.jumpHeight = s.base.height * rise;
  // The same push carries it the leap's length in the leap's time, never past its goal.
  const left = Math.hypot(a.goalX - a.x, a.goalZ - a.z);
  a.launchSpeed = Math.min(a.launchSpeed * length * k / Math.sqrt(rise), Math.max(left, .05) / a.flightTime);
  s.lastHop = k;
  s.nextHop = m.hops ? m.hops[(turn + 1) % m.hops.length] : 1;
}

// A hopper landing: it stays down long enough to take the landing and to squat for the next leap.
export function alienLanding(a) {
  const m = motionOf(a.info), s = a.alien;
  if (!s) return;
  s.sinceLanding = 0;
  if (m.landing) a.jumpWait = Math.max(a.jumpWait, .42);
}

// The carriage, each tick after the locomotion has moved the animal: [sideways shift, rise, lean of the
// trunk, lean of its tall parts, roll of its tall parts], model units and radians. dt is the tick, clock
// the locomotion's, floorAt the height of the ground at a point (for the ribbon worms' fit to it).
export function alienStep(a, dt = 1 / 30, clock = 0, floorAt = null) {
  const c = a.carriage ??= [0, 0, 0, 0, 0];
  const old = a.oldCarriage ??= [0, 0, 0, 0, 0];
  for (let i = 0; i < 5; i++) old[i] = c[i];
  const m = motionOf(a.info);
  let s = a.alien;
  if (!s) {
    s = a.alien = { speed: a.velocity, accel: 0, springs: new Float64Array(6), speeds: new Float64Array(6), stride: a.stride };
    a.carriagePivot = (TRUNK[a.info.form] ?? 0) * (liveryFor(a.info).shape.height ?? 1);
    if (m.pace) a.pace *= m.pace;
    if (m.cadence) a.wingRate *= m.cadence;
  }
  if (!a.visible) return;
  // The body's speed and its change, smoothed over a few ticks: the accelerations its parts answer.
  const speed = s.speed + (a.velocity - s.speed) * (1 - Math.exp(-dt * 8));
  s.accel = (speed - s.speed) / dt; s.speed = speed;
  // Slowing down, it shortens its stride; the shader plants the feet with the same stride.
  if (m.strideFloor) a.stride = s.stride * (m.strideFloor + (1 - m.strideFloor) * clamp(speed / (a.gait[0] * a.pace), 0, 1));
  for (let i = 0; i < 5; i++) c[i] = 0;
  CARRIAGES[a.info.form]?.(a, m, s, c, dt, clock, floorAt);
}

// The carriage for the shader at a point between two ticks, packed into four numbers: the shift, the
// rise and the lean of the trunk as they are, then the lean and the roll of the tall parts with the
// height of the trunk's pivot in one integer (pivot * 201 + lean) * 101 + roll, levels of 0.02 m and
// 0.01 rad.
export function packCarriage(a, blend, into) {
  const c = a.carriage, old = a.oldCarriage ?? c;
  const at = (i) => (c ? lerp(old[i], c[i], blend) : 0);
  const pivot = clamp(Math.round((a.carriagePivot ?? 0) / .02), 0, 100);
  const lean = clamp(Math.round(at(3) / .01), -100, 100) + 100, roll = clamp(Math.round(at(4) / .01), -50, 50) + 50;
  into[0] = at(0); into[1] = at(1); into[2] = at(2);
  into[3] = (pivot * 201 + lean) * 101 + roll;
  return into;
}

// The trunk carries everything fixed to it, and the legs from the hip down to a planted foot, which stays
// where it is; parts hinged on the trunk (crest, spire, turret, shield) lean and roll about their hinge.
export const ALIEN_CARRIAGE_GLSL = /* glsl */`
  attribute vec4 habitatCarriage;
  vec3 alienCarriage(vec3 p, bool normalOnly) {
    vec4 c = habitatCarriage;
    float code = floor(c.w + .5);
    float above = floor((code + .5) / 101.);
    float roll = (code - above * 101. - 50.) * .01;
    float pivotLevel = floor((above + .5) / 201.);
    float lean = (above - pivotLevel * 201. - 100.) * .01;
    float pivot = pivotLevel * .02;
    float kind = habitatJoint.x;
    vec3 q = p;
    bool hinged = kind == 0. && abs(habitatJoint.y) + abs(habitatJoint.z) + abs(habitatJoint.w) > .001;
    if (hinged) {
      vec3 hinge = normalOnly ? vec3(0.) : habitatJoint.yzw;
      q -= hinge;
      q.xy = habitatTurn(lean) * q.xy;
      q.zy = habitatTurn(roll) * q.zy;
      q += hinge;
    }
    // A ribbon worm (style 28) lies along the ground from head to tail: its first three channels carry the
    // height of its line above the pitched one as b1 s + b2 s² + b3 s³, s along it in model units.
    if (habitatAction.x == 28.) {
      float s = position.x;
      if (normalOnly) q.xy = habitatTurn(atan(c.x + s * (2. * c.y + 3. * c.z * s))) * q.xy;
      else q.y += s * (c.x + s * (c.y + s * c.z));
      return q;
    }
    float carried = kind == 1. || kind == 7. ? smoothstep(.055, max(.09, habitatJoint.z), position.y) : 1.;
    float pitch = c.z * carried;
    // A trilobite (style 27) bows along its length to the ground under it, feet and all: its rise channel
    // carries the bow per square model unit from its middle.
    float bow = habitatAction.x == 27. ? c.y : 0.;
    if (normalOnly) { q.xy = habitatTurn(pitch + 2. * bow * position.x) * q.xy; return q; }
    q.y -= pivot;
    q.xy = habitatTurn(pitch) * q.xy;
    q.y += pivot;
    q.z += c.x * carried;
    q.y += (c.y - bow) * carried + bow * position.x * position.x;
    return q;
  }
`;
