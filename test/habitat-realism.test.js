'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeAquarium, CHOICES } = require('../src/shared/aquarium');
const fauna = require('../src/shared/habitat-fauna');

test('rain and misting default to occasional showers and keep a valid choice across profiles', () => {
  assert.deepEqual(Object.keys(CHOICES.rain), ['off', 'occasional', 'frequent']);
  assert.equal(normalizeAquarium({}).rain, 'occasional');
  assert.equal(normalizeAquarium({ rain: 'frequent' }).rain, 'frequent');
  assert.equal(normalizeAquarium({ rain: 'off' }).rain, 'off');
  assert.equal(normalizeAquarium({ rain: 'monsoon' }).rain, 'occasional');
  assert.equal(normalizeAquarium(normalizeAquarium({ rain: 'off' })).rain, 'off', 'round trip');
});

test('showers ease in and out without jumps, frequent ones fall more often and none fall when rain is off', async () => {
  const { showerLevel, SHOWER_PLANS, RAIN_HABITATS } = await import('../src/renderer/habitat-rain.mjs');
  assert.deepEqual(Object.keys(RAIN_HABITATS).sort(), ['alien', 'paludarium', 'rainforest', 'vivarium']);
  assert.equal(RAIN_HABITATS.alien.kind, 'dust');
  assert.equal(RAIN_HABITATS.vivarium.kind, 'mist');
  const sample = (mode) => Array.from({ length: 20 * 900 }, (_, index) => showerLevel(index / 20, mode));
  const occasional = sample('occasional');
  const frequent = sample('frequent');
  assert.ok(sample('off').every((level) => level === 0));
  assert.ok(sample(undefined).every((level) => level === 0));
  for (const levels of [occasional, frequent]) {
    assert.ok(levels.every((level) => level >= 0 && level <= 1));
    assert.ok(levels.some((level) => level > .8), 'a shower reaches full strength');
    const largestStep = Math.max(...levels.slice(1).map((level, index) => Math.abs(level - levels[index])));
    assert.ok(largestStep < .03, `the shower never switches on or off at once (largest step ${largestStep.toFixed(3)})`);
  }
  const wet = (levels) => levels.filter((level) => level > .05).length / levels.length;
  assert.ok(wet(frequent) > wet(occasional) * 1.5, 'frequent showers fall more often');
  assert.ok(wet(occasional) > .1 && wet(occasional) < .3, 'occasional showers leave most of the time dry');
  assert.equal(showerLevel(SHOWER_PLANS.occasional.first - 1, 'occasional'), 0, 'the first shower waits a little');
});

test('every land species either has a resting gesture or keeps its own continuous motion', async () => {
  const { FORM_GESTURES, GESTURE_KINDS, GESTURE_LENGTHS } = await import('../src/renderer/habitat-gestures.mjs');
  const continuous = new Set(['fish', 'catfish', 'shrimp', 'newt', 'turtle', 'hummingbird', 'dragonfly', 'firefly', 'snail', 'sail', 'orb']);
  for (const habitat of ['terrarium', 'vivarium', 'paludarium', 'alien', 'rainforest']) {
    for (const species of Object.values(fauna.SPECIES[habitat])) {
      const gestures = FORM_GESTURES[species.form];
      assert.ok(gestures || continuous.has(species.form), `${habitat} ${species.id} (${species.form})`);
      for (const name of gestures ?? []) {
        assert.ok(GESTURE_KINDS[name] > 0 && GESTURE_LENGTHS[name] > 1, name);
      }
    }
  }
  assert.deepEqual(FORM_GESTURES.agama, ['bob']);
  assert.deepEqual(FORM_GESTURES.frog, ['call']);
  assert.ok(FORM_GESTURES.rodent.includes('rear'));
});

test('a gesture plays only while the animal already rests and fades within a quarter second when it moves', async () => {
  const { stepGesture, isResting, fannedFold } = await import('../src/renderer/habitat-gestures.mjs');
  const agama = { info: { form: 'agama' }, visible: true, velocity: 0, rest: 5, index: 2, phase: 1.3 };
  assert.equal(isResting(agama), true);
  let time = 0;
  let started;
  let peak = 0;
  for (; time < 20 && !started; time += 1 / 30) {
    const [kind, amount] = stepGesture(agama, time, 1 / 30);
    if (kind === 1 && amount > 0) started = time;
  }
  assert.ok(started !== undefined, 'the agama bobs its head while resting');
  for (let step = 0; step < 15; step++, time += 1 / 30) peak = Math.max(peak, stepGesture(agama, time, 1 / 30)[1]);
  assert.ok(peak > .8);
  // It sets off: the gesture fades fast, and the rest timer is never touched.
  Object.assign(agama, { velocity: .6, rest: 0 });
  let faded;
  for (let step = 0; step < 20; step++, time += 1 / 30) {
    const [, amount] = stepGesture(agama, time, 1 / 30);
    if (amount === 0 && faded === undefined) faded = step / 30;
  }
  assert.ok(faded !== undefined && faded <= .3, `faded after ${faded}s`);
  assert.equal(agama.rest, 0, 'gestures never hold an animal back');
  // A walking animal never starts one.
  const runner = { info: { form: 'lizard' }, visible: true, velocity: .8, rest: 0, index: 1, phase: .4 };
  for (let step = 0; step < 900; step++) assert.equal(stepGesture(runner, step / 30, 1 / 30)[1], 0);
  // Swimmers keep their own motion; a perched butterfly fans its wings open and shut.
  assert.deepEqual(stepGesture({ info: { form: 'fish' }, visible: true }, 1, 1 / 30), [0, 0, 0]);
  assert.equal(isResting({ info: { form: 'butterfly' }, visible: true, flies: true, onSupport: true, fold: 1, velocity: 0 }), true);
  const folds = Array.from({ length: 60 }, (_, index) => fannedFold(1, 1, index / 10));
  assert.ok(Math.min(...folds) < .45 && Math.max(...folds) > .95);
});

test('frogs call more often at night and in the rain', async () => {
  const { gestureInterval } = await import('../src/renderer/habitat-gestures.mjs');
  const frog = { info: { form: 'frog' } };
  const lizard = { info: { form: 'lizard' } };
  for (const seed of [1, 7, 19]) {
    assert.ok(gestureInterval(frog, seed, 1, 0) < gestureInterval(frog, seed, 0, 0) * .5);
    assert.ok(gestureInterval(frog, seed, 0, 1) < gestureInterval(frog, seed, 0, 0) * .5);
    assert.equal(gestureInterval(lizard, seed, 1, 1), gestureInterval(lizard, seed, 0, 0));
  }
});

test('ground animals leave alternating prints, snakes grooves and hoppers a pair of prints, but not from branches or water', async () => {
  const { footfallsBetween, traceStyle, TRACE_GROUNDS } = await import('../src/renderer/habitat-traces.mjs');
  assert.deepEqual(footfallsBetween(undefined, 4), []);
  assert.deepEqual(footfallsBetween(3, 2), []);
  assert.deepEqual(footfallsBetween(0, Math.PI + .1), [-1]);
  assert.deepEqual(footfallsBetween(0, 2 * Math.PI + .1), [-1, 1]);
  assert.equal(footfallsBetween(0, 100).length, 3, 'a long frame never floods the ground with prints');
  const animal = (movement, extra = {}) => ({ visible: true, info: { movement }, ...extra });
  assert.equal(traceStyle(animal('walk')), 'feet');
  assert.equal(traceStyle(animal('scurry')), 'feet');
  assert.equal(traceStyle(animal('slither')), 'groove');
  assert.equal(traceStyle(animal('slither', { sidewinding: true })), 'sidewind');
  assert.equal(traceStyle(animal('hop', { hops: true })), 'hop');
  assert.equal(traceStyle(animal('walk', { onSupport: true })), null, 'on a branch');
  assert.equal(traceStyle(animal('walk', { immersion: .8 })), null, 'wading in water');
  assert.equal(traceStyle(animal('soar', { flies: true })), null);
  assert.equal(traceStyle(animal('swim', { swims: true })), null);
  assert.ok(TRACE_GROUNDS.terrarium.fade > TRACE_GROUNDS.vivarium.fade, 'sand keeps prints longer than leaf litter');
  assert.ok(TRACE_GROUNDS.terrarium.dust && TRACE_GROUNDS.alien.dust && !TRACE_GROUNDS.rainforest.dust);
});
