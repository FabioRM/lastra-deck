'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { setImmediate: tick } = require('node:timers/promises');
const { SurfaceControls, registered, params } = require('../src/main/mcp-surface-controls');
const { ActionHistory } = require('../src/main/action-history');
const { BUILT_IN_APP_VIEWS } = require('../src/main/app-view-catalog');
const { validateProfile, toView } = require('../src/main/profile');

function fixture(view = 'keys') {
  const profile = validateProfile({ version: 2, name: 'Test', grid: { cols: 6, rows: 3 },
    pages: [{ id: 'home', name: 'Home', keys: [], widgets: [
      { id: 'quick', type: 'timers', layout: { column: 0, row: 1, cols: 2, rows: 1 }, settings: { quickMinutes: 7 } },
    ] }] });
  const state = { owner: {}, profile, activity: 'work', page: 'home', revision: 3, size: [2560, 720], sheet: 0,
    view, app: BUILT_IN_APP_VIEWS.find(row => row.id === 'claude'), layout: toView(profile, { page: profile.pages[0] }) };
  let decide;
  const calls = [];
  const controls = new SurfaceControls({ context: () => state, history: new ActionHistory(),
    approve: () => new Promise(resolve => { decide = resolve; }),
    execute(item, _state, allowed) {
      assert.ok(allowed());
      calls.push(item.action);
      return { ok: true, steps: [{ path: [], type: item.action.type, status: 'succeeded', attempts: [] }] };
    } });
  const change = value => controls.runner.change({ id: 'testclient' }, params(value), () => true);
  const run = { command: 'run', id: controls.read().items[0]?.id, page: 'home', revision: 3, gesture: 'tap', idempotencyKey: 'fixture-1' };
  return { state, controls, calls, change, run, approve: () => decide(true) };
}

test('timer widget registers only its own preset and stopwatch on the visible sheet', async () => {
  const { state, controls, calls, change, run, approve } = fixture();
  assert.deepEqual(controls.read().items.map(row => row.control), ['countdown', 'stopwatch']);
  assert.throws(() => change({ ...run, gesture: 'hold' }));
  assert.throws(() => change({ ...run, durationMs: 1 }));
  assert.throws(() => change({ ...run, revision: 2 }));
  const { request } = change(run);
  assert.equal(change(run).request, request);
  assert.equal(calls.length, 0);
  approve();
  await tick();
  assert.equal(change(run).status, 'confirmed');
  assert.deepEqual(calls, [{ type: 'start', label: '7 min', durationMs: 420000 }]);
  assert.deepEqual(registered({ ...state, sheet: 99 }), []);
  for (const property of ['stackId', 'visibility', 'isolation']) {
    const widget = { ...state.layout.widgets[0], [property]: 'conditional' };
    assert.deepEqual(registered({ ...state, layout: { ...state.layout, widgets: [widget] } }), []);
  }
});

test('app discovery omits command arguments, refuses custom content and reports external delivery', async () => {
  const { state, controls, calls, change, run, approve } = fixture('apps');
  assert.ok(run.id);
  assert.doesNotMatch(JSON.stringify(controls.read()), /https|target/);
  assert.deepEqual(registered({ ...state, app: { ...state.app, custom: true } }), []);
  change(run);
  approve();
  await tick();
  assert.equal(change(run).status, 'unconfirmed');
  assert.deepEqual(calls, [state.app.commands[0].action]);
});

test('changed surface, session, profile or layout invalidates approval', async () => {
  for (const patch of [{ owner: {} }, { profile: {} }, { session: 8 }, { page: 'other' }, { revision: 4 },
    { sheet: 2 }, { size: [720, 2560] }, { largeKeys: true }, { view: 'apps' }, { activity: 'play' }]) {
    const { state, calls, change, run, approve } = fixture();
    change(run);
    Object.assign(state, patch);
    approve();
    await tick();
    assert.equal(change(run).status, 'unavailable');
    assert.deepEqual(calls, []);
  }
});
