'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

test('fixed steps carry the time left over and never run more than the limit in one frame', async () => {
  const { makeStepper, stepsFor } = await import('../src/renderer/motion-contract.mjs');
  const stepper = makeStepper(1 / 30, { limit: .5 });
  let steps = 0;
  // Two frames of a sixtieth make one step, with nothing lost in between.
  assert.equal(stepper.advance(1 / 60, () => steps++), .5);
  stepper.advance(1 / 60, () => steps++);
  assert.equal(steps, 1);
  // A window hidden for a minute runs half a second, not sixty.
  steps = 0;
  stepper.advance(60, () => steps++);
  assert.equal(steps, 15);
  assert.equal(stepsFor(1 / 30, 1 / 60), 2);
  assert.equal(stepsFor(1 / 60, 1 / 60), 1);
  assert.equal(stepsFor(.1 + 1e-12, 1 / 60), 6, 'rounding of frame times never adds a step');
});

test('aquatic substeps cap a hidden frame and retain day and neighbours for each tick', async () => {
  const { advanceSubsteps, limitedTurn, easedSpeed } = await import('../src/renderer/motion-contract.mjs');
  const ticks = [], neighbours = [{}];
  const run = delta => advanceSubsteps(delta, 1 / 30, .12, (dt, day, others) => {
    assert.equal(day, .68);
    assert.equal(others, neighbours);
    ticks.push(dt);
  }, .68, neighbours);
  run(0);
  run(-.01);
  run(60);
  assert.deepEqual(ticks, [.03, .03, .03, .03]);
  run(1 / 60);
  assert.equal(ticks.at(-1), 1 / 60);
  const turn = { maxRate: 4, maxAccel: 8, maxDecel: 3, damping: 9 };
  assert.equal(limitedTurn(0, Math.PI, turn, .1), .8);
  assert.equal(limitedTurn(2, 0, turn, .1), 1.7);
  const pace = { accel: 2, brake: 5, damping: 4 };
  assert.equal(easedSpeed(0, 3, pace, .1), .2);
  assert.equal(easedSpeed(3, 0, pace, .1), 2.5);
  assert.ok(easedSpeed(.99, 1, pace, .1) < 1);
});

test('turns, speed and corrections change by bounded amounts per second', async () => {
  const { limitedTurn, easedSpeed, spreadCorrection, declaredRest, chooseAhead } = await import('../src/renderer/motion-contract.mjs');
  let rate = 0;
  for (let i = 0; i < 3; i++) rate = limitedTurn(rate, Math.PI, { response: 3.2, maxRate: 2, maxAccel: 6 }, 1 / 30);
  assert.ok(Math.abs(rate - .6) < 1e-9, 'the turn rate builds up at its angular acceleration');
  for (let i = 0; i < 60; i++) rate = limitedTurn(rate, Math.PI, { response: 3.2, maxRate: 2, maxAccel: 6 }, 1 / 30);
  assert.equal(rate, 2, 'and never passes its limit');
  assert.ok(Math.abs(easedSpeed(0, 1, { accel: 2, brake: 4 }, .1) - .2) < 1e-9);
  assert.ok(Math.abs(easedSpeed(1, 0, { accel: 2, brake: 4 }, .1) - .6) < 1e-9);
  assert.ok(Math.abs(spreadCorrection(1, .8, .5) - .6) < 1e-9);
  assert.equal(spreadCorrection(-.1, .8, .5), 0);
  assert.equal(declaredRest(30, 1, 12), 12);
  assert.equal(declaredRest(.1, .5, 12), .5);
  assert.ok(chooseAhead(.5, 1) && !chooseAhead(.7, 1) && chooseAhead(.15, 0));
});
