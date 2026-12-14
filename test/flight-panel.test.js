'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { EventEmitter } = require('node:events');
const { FlightPanel } = require('../src/main/flight-panel');
const { choices, operation } = require('../src/main/simconnect');

const aircraft = { gear: true, retractable: true, ground: true, hasAutopilot: true,
  autopilot: false, positions: 3, flaps: 3, landing: false, revision: 'session' };
function setup(t) {
  const state = { now: 1000, visible: true, write: true, configured: true };
  const jobs = [];
  const panel = new FlightPanel({ fork: () => {
    const child = new EventEmitter();
    child.postMessage = item => { jobs.push(item); if (item.stop) child.emit('exit'); };
    child.kill = () => child.emit('exit');
    return child;
  }, canRead: () => state.visible, canWrite: () => state.write, available: () => state.configured, now: () => state.now });
  t.after(() => panel.stop());
  const sample = async (data = aircraft) => {
    const promise = panel.snapshot();
    panel.worker.emit('message', { state: data });
    return promise;
  };
  return { state, jobs, panel, sample };
}

test('aircraft state restricts control choices and supported readbacks', () => {
  assert.deepEqual(choices(aircraft), ['autopilot', 'less', 'landing']);
  assert.throws(() => operation(aircraft, 'gear'));
  assert.throws(() => operation(aircraft, 'more'));
  assert.deepEqual(operation(aircraft, 'less'), [5, 0, 'flaps', 2]);
  assert.deepEqual(operation({ ...aircraft, ground: false }, 'gear'), [2, 0, 'gear', false]);
  assert.deepEqual(choices({ ...aircraft, retractable: false, hasAutopilot: false, positions: 0, flaps: 0 }), ['landing']);
});

test('Flight Simulator starts only for a configured visible panel and disables every key on disconnect', async t => {
  const { state, jobs, panel, sample } = setup(t);
  state.configured = false;
  assert.equal((await panel.snapshot()).status, 'setup');
  assert.equal(jobs.length, 0);
  state.configured = true;
  const first = await sample();
  assert.equal(first.status, 'ready');
  assert.deepEqual(first.actions, choices(aircraft));
  const next = panel.snapshot();
  panel.worker.emit('exit');
  assert.deepEqual(await next, { status: 'offline', actions: [] });
  await assert.rejects(panel.change({ action: 'landing', revision: 'session' }));
  state.write = false;
  assert.deepEqual((await sample()).actions, []);
  state.visible = false;
  assert.deepEqual((await panel.snapshot()).actions, []);
  assert.ok(jobs.at(-1).stop);
});

test('stale, concurrent and unsupported flight requests never transmit and a missed readback fails', async t => {
  const { state, jobs, panel, sample } = setup(t);
  await sample();
  const turn = { action: 'autopilot', revision: 'session' };
  await assert.rejects(panel.change({ ...turn, revision: 'old' }));
  await assert.rejects(panel.change({ ...turn, action: 'gear' }));
  state.now += 3000;
  await assert.rejects(panel.change(turn));
  assert.equal(jobs.length, 1);
  await sample();
  const unconfirmed = panel.change(turn, () => false);
  panel.worker.emit('message', { authorize: true });
  assert.equal(jobs.at(-1).authorized, false);
  await assert.rejects(panel.change(turn));
  panel.worker.emit('message', { confirmed: false, state: aircraft });
  await assert.rejects(unconfirmed, /not confirm/);
  const approved = panel.change(turn);
  panel.worker.emit('message', { authorize: true });
  assert.equal(jobs.at(-1).authorized, true);
  panel.worker.emit('message', { confirmed: true, state: { ...aircraft, revision: 'new', autopilot: true } });
  assert.equal((await approved).ok, true);
  await assert.rejects(panel.change(turn));
  const lost = panel.change({ ...turn, revision: 'new' });
  await panel.change({ action: 'stop' });
  await assert.rejects(lost);
});
