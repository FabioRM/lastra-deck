// The rules every moving animal in Lastra keeps (chapter 1 of docs/todo-abitanti-habitat.md), written
// once and shared by the land habitats, the aquarium and the Deck pet:
//
// - a fixed simulation step, with the time left over carried to the next frame and a limit on how much
//   time one frame may run, so a window that was hidden does not make anything jump;
// - turns with a limited rate and a limited angular acceleration;
// - speed eased towards its target, braking harder than it accelerates;
// - position corrections spread over several frames instead of applied at once;
// - declared rests kept between a minimum and a maximum;
// - the next goal chosen before the current one is reached, so nothing brakes to a standstill on arrival.

const approach = (value, target, amount) => value + Math.max(-amount, Math.min(amount, target - value));

// Fixed steps of `step` seconds. advance(delta, each) runs `each(step)` for every whole step in the time
// carried over plus `delta` (at most `limit` seconds of it) and returns how far the next step has come,
// from 0 to 1, for drawing between two steps.
export function makeStepper(step, { limit = .5 } = {}) {
  let carried = 0;
  return {
    advance(delta, each) {
      carried += Math.min(limit, Math.max(0, delta || 0));
      while (carried >= step - 1e-10) {
        carried -= step;
        each(step);
      }
      return Math.min(1, Math.max(0, carried / step));
    },
    reset() { carried = 0; },
  };
}

// How many equal steps of at most `step` seconds cover `elapsed`, for a loop that must end exactly on
// the frame's time (the Deck pet). Rounding of the frame times never adds a step.
export function stepsFor(elapsed, step) {
  return Math.max(1, Math.ceil(elapsed / step - 1e-6));
}

// Bound a frame while retaining its exact endpoint for procedural poses and collisions.
export function advanceSubsteps(delta, step, limit, advance, ...args) {
  const elapsed = Math.min(limit, Math.max(0, delta || 0));
  if (!elapsed) return;
  const count = stepsFor(elapsed, step);
  for (let i = 0; i < count; i++) advance(elapsed / count, ...args);
}

// A turn rate moving towards the rate that would close `error` radians, within `maxRate` and changing
// by at most `maxAccel` per second.
export function limitedTurn(rate, error, { response = 3.2, maxRate = 2.35, maxAccel = 6.4, maxDecel, damping = 0 }, dt) {
  const wanted = Math.max(-maxRate, Math.min(maxRate, response * error));
  const target = damping ? damp(rate, wanted, damping, dt) : wanted;
  if (maxDecel !== undefined) return Math.max(rate - maxDecel * dt, Math.min(rate + maxAccel * dt, target));
  return approach(rate, target, maxAccel * dt);
}

// Exponential response in the water, with a separate hard bound on the change per second.
function damp(value, target, rate, dt) {
  const t = 1 - Math.exp(-rate * dt);
  return (1 - t) * value + t * target;
}

// A speed eased towards `target`: up by at most `accel`, down by at most `brake` metres per second each
// second.
export function easedSpeed(speed, target, { accel, brake, damping = 0 }, dt) {
  if (damping) target = damp(speed, target, damping, dt);
  if (damping) return Math.max(speed - brake * dt, Math.min(speed + accel * dt, target));
  return approach(speed, target, (target > speed ? accel : brake) * dt);
}

// What is left of a position correction after `dt` seconds, taken off at `rate` metres per second.
export function spreadCorrection(offset, rate, dt) {
  return approach(offset, 0, rate * dt);
}

// A declared rest of `seconds`, kept between `min` and `max`.
export function declaredRest(seconds, min, max) {
  return Math.max(min, Math.min(max, seconds));
}

// Whether it is time to choose the next goal: within the distance covered in `lead` seconds at the
// current speed, and never less than `near`.
export function chooseAhead(distance, speed, { lead = .6, near = .2 } = {}) {
  return distance < Math.max(near, speed * lead);
}
