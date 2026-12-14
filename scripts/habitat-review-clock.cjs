'use strict';

// Sample only completed simulation frames. Changing the contact-sheet spacing
// must not split an irregular step or change the trajectory being compared.
const periods = {
  '30': [1 / 30],
  '60': [1 / 60],
  irregular: [1 / 30, 1 / 60, 1 / 24, 1 / 45, 1 / 30, .05],
};

function framePeriods(rate = '30') {
  if (!Object.hasOwn(periods, rate)) throw new RangeError('Expected 30, 60 or irregular');
  return periods[rate].slice();
}

function captureSchedule({ rate = '30', camera = 'fixed', frames = 16, from = 12, every = .1 }) {
  if (!['fixed', 'normal'].includes(camera)) throw new RangeError('Expected fixed or normal');
  if (!Number.isInteger(frames) || frames < 1 || frames > 240) throw new RangeError('Expected 1–240 frames');
  if (!Number.isFinite(from) || from < 0 || !Number.isFinite(every) || every <= 0 ||
      from + every * frames > 3600) throw new RangeError('Expected a positive interval within one hour');
  const steps = framePeriods(rate);
  let frame = 0, time = 0;
  function reach(target) {
    while (time + 1e-9 < target) time += steps[frame++ % steps.length];
    return { frame, time };
  }
  const start = reach(from);
  const samples = Array.from({ length: frames }, (_, index) => {
    const previous = frame;
    const sample = reach(from + every * (index + 1));
    if (sample.frame === previous) throw new RangeError('Two samples share a frame. Increase --every or select a higher --rate');
    return sample;
  });
  return { camera, rate: String(rate), steps, start, samples };
}

module.exports = { framePeriods, captureSchedule };
