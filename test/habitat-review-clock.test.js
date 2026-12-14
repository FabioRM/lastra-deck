'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { framePeriods, captureSchedule } = require('../scripts/habitat-review-clock.cjs');

test('fixed and normal camera samples describe the same completed simulation ticks', () => {
  for (const rate of ['30', '60', 'irregular']) {
    const options = { from: .7, frames: 6, every: .1, rate };
    const plan = captureSchedule(options);
    const normal = captureSchedule({ ...options, camera: 'normal', every: .2, frames: 3 });
    assert.deepEqual(normal.start, plan.start);
    assert.deepEqual(normal.samples, plan.samples.filter((_, i) => i % 2));
    const steps = framePeriods(rate);
    let elapsed = 0, index = 0;
    for (const [i, sample] of [plan.start, ...plan.samples].entries()) {
      while (index < sample.frame) elapsed += steps[index++ % steps.length];
      assert.equal(elapsed, sample.time);
      const target = options.from + i * options.every;
      assert.ok(elapsed >= target - 1e-9);
      assert.ok(elapsed - steps[(index - 1) % steps.length] < target + 1e-9);
    }
  }
});

test('capture clock rejects bad timing and duplicate samples', () => {
  assert.throws(() => captureSchedule({ camera: 'side' }));
  assert.throws(() => captureSchedule({ rate: 'toString' }));
  assert.throws(() => captureSchedule({ frames: NaN }));
  assert.throws(() => captureSchedule({ every: 0 }));
  assert.throws(() => captureSchedule({ from: Infinity }));
  assert.throws(() => captureSchedule({ every: .01, rate: 30 }), /share a frame/);
  const plan = captureSchedule({ from: 0, every: 1 / 60, rate: 60, frames: 60 });
  assert.equal(plan.start.frame, 0);
  assert.equal(plan.samples.at(-1).frame, 60);
});

test('missing the swing does not turn a whole stride into a sliding foot', async () => {
  const { sampleStance } = await import('../scripts/foot-contact-audit.mjs');
  const { Vector3 } = await import('three');
  const foot = {}, readings = { drifts: [], singleFrames: 0 };
  const sample = (phase, x, planted = true) => sampleStance(foot, phase, planted, new Vector3(x, 0, 0), 2, readings);
  sample(.4, 0);
  sample(.6, .25);
  sample(1.05, 2);
  sample(2.03, 4);
  sample(2.5, 4);
  sample(2.8, 5, false);
  assert.deepEqual(readings, { drifts: [.125, 0], singleFrames: 1 });
});
