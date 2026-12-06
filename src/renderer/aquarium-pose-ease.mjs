// Pose values that ease towards a new target instead of switching when an animal changes what it is
// doing (biting, displaying, retreating, resting). Timed by the animal's own pose clock, so the
// result is the same at any frame rate.
export function poseEaser() {
  const values = new Map();
  let last, dt = 0;
  return {
    frame(time) {
      dt = last === undefined ? 0 : Math.min(.25, Math.max(0, time - last));
      last = time;
    },
    to(key, target, rate = 8) {
      if (!values.has(key) || !Number.isFinite(values.get(key))) {
        values.set(key, target);
        return target;
      }
      const value = values.get(key) + (target - values.get(key)) * (1 - Math.exp(-rate * dt));
      values.set(key, value);
      return value;
    },
  };
}
