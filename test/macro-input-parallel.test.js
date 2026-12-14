'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createActionRunner } = require('../src/main/actions');
const { ChoicePrompts } = require('../src/main/choice-prompts');
const { choiceFields } = require('../src/shared/action-flow');
const { simulateGesture } = require('../src/main/mcp-simulate');
const { validateProfile } = require('../src/main/profile');
const { flowFeedback } = require('../src/renderer/flow-feedback');

const ask = (mode) => ({ type: 'choose', id: 'name', mode, prompt: 'Enter name', saveAs: 'reply',
  ...(mode === 'text' ? {} : { items: ['One', 'Two', 'Three'] }) });
const send = { type: 'text', fromStep: 'reply' };
const delay = (ms) => ({ type: 'delay', ms });
const sequence = (...steps) => ({ type: 'sequence', steps });
const parallel = (...steps) => ({ ...sequence(...steps), parallel: true });
const profile = (action) => ({ grid: { cols: 1, rows: 1 }, keys: [{ id: 'run', action }] });
const simulate = (action, opts = {}) => simulateGesture({ profile: profile(action), key: 'run', ...opts });

test('touch prompts reject malformed, empty, duplicate and stale answers before resolving', async () => {
  let view;
  const prompts = new ChoicePrompts((data) => { view = data; });
  for (const [mode, valid, invalid] of [
    ['text', 'Caffè', [' ', 'abc\n', 'x'.repeat(121), ['1']]],
    ['multiple', ['3', '1'], ['1', ['1', '1'], [], ['9']]],
    ['single', '2', [['1'], '4']],
  ]) {
    const waiting = prompts.ask(choiceFields(ask(mode)), () => {});
    const { token } = view;
    assert.equal(view.mode, mode);
    for (const value of invalid) assert.equal(prompts.answer(token, value), false);
    assert.equal(prompts.answer(token, valid), true);
    assert.deepEqual(await waiting, { id: valid });
    assert.equal(prompts.answer(token, valid), false);
    assert.equal(view, null);
  }
});

test('named answers are per run, use profile order and never appear in traces', async () => {
  const typed = [];
  const runner = createActionRunner({ input: { sendText: (text) => typed.push(text) },
    chooseAction: async () => ({ id: ['3', '1'] }) });
  const result = await runner.run(sequence(ask('multiple'), send), [], { trace: true });
  assert.equal(result.ok, true, result.message);
  assert.deepEqual(typed, ['One, Three']);
  assert.ok(!JSON.stringify(result).includes('One'));
  assert.equal((await runner.run(send)).ok, false);
  assert.equal(typed.length, 1);
  const simulated = await simulate(sequence(ask('text'), send), { answers: { name: 'Confidential' } });
  assert.equal(simulated.status, 'success', simulated.message);
  assert.equal(simulated.effects[0].characters, 12);
  assert.ok(!JSON.stringify(simulated).includes('Confidential'));
});

test('invalid answers, timeouts, cancel and changing the target stop before typing', async () => {
  const action = sequence({ ...ask('text'), onError: 'continue' }, delay(500), send);
  for (const options of [{}, { answers: { name: 'a\rb' } },
    { answers: { name: 'sample' }, windowId: 1, timeline: [{ atMs: 200, windowId: 2 }] }]) {
    const result = await simulate(action, options);
    assert.notEqual(result.status, 'success');
    assert.deepEqual(result.effects, []);
  }
  const runner = createActionRunner({ chooseAction: async () => ({ cancelled: true }) });
  assert.equal((await runner.run(action)).cancelled, true);
});

test('independent waits overlap, join before typing, and expose separate branch progress', async () => {
  const waiting = { type: 'wait-for', condition: 'obs-scene', expected: 'Live', saveAs: 'reply' };
  const action = sequence(parallel(delay(700), delay(100), waiting), send);
  const result = await simulate(action, { values: { 'obs-scene': 'Idle' }, timeline: [{ atMs: 300, values: { 'obs-scene': 'Live' } }] });
  assert.equal(result.status, 'success', result.message);
  assert.equal(result.elapsedMs, 700);
  assert.deepEqual(result.effects, [{ atMs: 700, type: 'text', characters: 4 }]);
  const pending = new Map();
  const updates = [];
  const runner = createActionRunner({ sleep: (ms) => new Promise((resolve) => pending.set(ms, resolve)) });
  const running = runner.run(parallel(delay(50), delay(100)), [], { onStepProgress: (item) => {
    if (item?.parallel) updates.push(flowFeedback(item));
  } });
  assert.equal(pending.size, 2);
  pending.get(100)();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(updates.at(-1).badge, '1/2');
  pending.get(50)();
  assert.equal((await running).ok, true);
  assert.equal(updates.at(-1).badge, '2/2');
});

test('parallel failures join siblings and disallow conflicting actions and result names', async () => {
  const wait = { type: 'wait-for', condition: 'obs-streaming', expected: true, timeoutMs: 150, saveAs: 'flag' };
  for (const action of [parallel(wait, wait), parallel(delay(1), send), parallel(delay(1)), { ...send, text: 'extra' },
    { ...ask('text'), saveAs: '' }, { ...ask('multiple'), items: ['A', ' A'] }]) {
    assert.throws(() => validateProfile(profile(action)));
  }
  const failed = await simulate(sequence(parallel(wait, delay(550)), { type: 'text', text: 'never' }));
  assert.equal(failed.status, 'failed');
  assert.equal(failed.elapsedMs, 550);
  assert.deepEqual(failed.effects, []);
});
