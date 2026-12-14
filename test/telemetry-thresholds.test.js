'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { TelemetryThresholds, normalizeRules } = require('../src/main/telemetry-thresholds');
const { tempDir } = require('./helpers/temp-dir');

const rule = { id: 'gpu', name: 'High GPU load', metric: 'gpu', limit: 80, holdSeconds: 4 };
const config = (rules) => ({ version: 1, rules });

function monitorRules(t, rules) {
  let now = 0;
  const alerts = [];
  const file = path.join(tempDir(t, 'lastra-baseline-'), 'rules.json');
  fs.writeFileSync(file, JSON.stringify(config(rules)));
  const monitor = new TelemetryThresholds(file, { now: () => now,
    onResult: (entry, active) => { if (active) alerts.push([entry.id, now]); } });
  monitor.reload();
  assert.equal(monitor.snapshot().error, null);
  return { alerts, monitor, read(second, gpu, extra = {}) {
    now = second * 1000;
    monitor.observe({ gpu, sampledAt: now, hardwareAt: now, ...extra });
    return monitor.snapshot().rules[0];
  } };
}

test('long sustained drift is measured against the pre-spike mean and does not repeat', t => {
  const { read, alerts } = monitorRules(t, [{ ...rule, baselineSeconds: 10, limit: 20, holdSeconds: 900 }]);
  for (let second = 0; second < 10; second++) assert.equal(read(second, .3).baseline, null);
  assert.equal(read(10, .5).baseline, 30);
  for (let second = 11; second < 910; second++) assert.equal(read(second, .5).state, 'pending');
  assert.equal(read(910, .5).state, 'active');
  assert.equal(read(911, .6).baseline, 30);
  assert.equal(read(912, .3).state, 'normal');
  assert.deepEqual(alerts, [['gpu', 910_000]]);
});

test('baseline resets on missing data, provider changes and long gaps and ignores cached readings', t => {
  const { read } = monitorRules(t, [{ ...rule, baselineSeconds: 10, limit: 15, direction: 'below' }]);
  for (let i = 0; i < 10; i++) read(i, .75);
  assert.equal(read(10, .55).state, 'pending');
  assert.equal(read(14, .55, { hardwareAt: 10_000 }).state, 'pending');
  assert.equal(read(15, .55).state, 'active');
  assert.equal(read(16, null).baseline, null);
  for (let i = 17; i <= 27; i++) read(i, .65);
  assert.equal(read(28, .64).baseline, 65);
  assert.equal(read(34, .6).baseline, null);
  for (let i = 35; i <= 45; i++) read(i, .65);
  assert.equal(read(46, .5, { hardwareSource: 'http' }).baseline, null);
});

test('one cooldown per metric across rules survives reload and never blocks another metric', t => {
  const { read, monitor, alerts } = monitorRules(t, [
    { ...rule, cooldownSeconds: 10 }, { ...rule, id: 'gpu2', limit: 85 }, { ...rule, id: 'ram', metric: 'ram' },
  ]);
  for (let i = 0; i <= 4; i++) read(i, .9, { ram: .81 });
  assert.deepEqual(alerts, [['gpu', 4000], ['ram', 4000]]);
  monitor.reload();
  for (let i = 5; i <= 14; i++) read(i, .95, { ram: .6 });
  assert.deepEqual(alerts.at(-1), ['gpu2', 14_000]);
  assert.equal(alerts.length, 3);
  for (const invalid of [{ baselineSeconds: 9 }, { baselineSeconds: 20, limit: 0 }, { cooldownSeconds: 0 },
    { baselineSeconds: 3601 }, { cooldownSeconds: 86401 }, { baselineSeconds: '10' }]) {
    assert.throws(() => normalizeRules(config([{ ...rule, ...invalid }])), /Rule 1/);
  }
});

test('hardware thresholds validate measured units and use an inclusive configurable limit', () => {
  const [normalized] = normalizeRules(config([rule]));
  assert.equal(normalized.direction, 'above');
  assert.throws(() => normalizeRules(config([{ ...rule, metric: 'constructor' }])), /Rule 1.*Choose/);
  assert.throws(() => normalizeRules(config([{ ...rule, limit: 101 }])), /between 0 and 100/);
  assert.throws(() => normalizeRules(config([{ ...rule, holdSeconds: 1 }])), /2 and 3,600 seconds/);
});

test('short spikes, repeated cached readings and gaps cannot sustain an alert; fresh data can', (t) => {
  let monitor;
  t.after(() => monitor?.stop());
  const directory = tempDir(t, 'lastra-thresholds-');
  const file = path.join(directory, 'rules.json');
  fs.writeFileSync(file, JSON.stringify(config([rule])));
  let now = 0;
  const results = [];
  monitor = new TelemetryThresholds(file, { now: () => now, onResult: (_rule, active) => results.push(active) });
  monitor.start();
  const record = (value, at = now) => monitor.observe({ gpu: value, hardwareAt: at, sampledAt: now });
  const state = () => monitor.snapshot().rules[0].state;
  record(0.9);
  now = 4_000;
  record(0.9, 0);
  assert.equal(state(), 'pending');
  now = 6_500;
  record(0.9, 0);
  assert.equal(state(), 'unavailable');
  record(0.95);
  now = 8_000;
  record(0.5);
  assert.equal(state(), 'normal');
  now = 9_000;
  record(0.8);
  now = 13_000;
  record(0.8);
  assert.equal(state(), 'active');
  now = 20_000;
  record(null);
  assert.equal(state(), 'unavailable');
  now++;
  record(0.6);
  assert.equal(state(), 'normal');
  assert.deepEqual(results, [false, true, false]);
  fs.writeFileSync(file, '{}');
  monitor.reload();
  assert.match(monitor.snapshot().error, /require version 1/);
  assert.equal(state(), 'normal');
});

test('slower hardware refresh can sustain a threshold using its own freshness window', (t) => {
  let monitor;
  t.after(() => monitor?.stop());
  const directory = tempDir(t, 'lastra-threshold-gap-');
  const file = path.join(directory, 'rules.json');
  fs.writeFileSync(file, JSON.stringify(config([rule])));
  let now = 0;
  monitor = new TelemetryThresholds(file, { now: () => now });
  monitor.start();
  const record = (at) => monitor.observe({ gpu: .9, hardwareAt: at, sampledAt: now, hardwareStaleMs: 30_000 });
  record(0);
  now = 8_000;
  record(0);
  assert.equal(monitor.snapshot().rules[0].state, 'pending');
  now = 10_000;
  record(now);
  assert.equal(monitor.snapshot().rules[0].state, 'active');
});

test('a CPU temperature threshold follows the clock of the provider that measured it', (t) => {
  let monitor;
  t.after(() => monitor?.stop());
  const file = path.join(tempDir(t, 'lastra-thresholds-'), 'rules.json');
  fs.writeFileSync(file, JSON.stringify(config([{ id: 'cpu-hot', name: 'Hot CPU', metric: 'cpuTemp', limit: 90, holdSeconds: 2 }])));
  const now = 60_000;
  monitor = new TelemetryThresholds(file, { now: () => now, onResult: () => {} });
  monitor.start();
  const ipf = (at) => ({ source: 'ipf', at, staleMs: 6_000 });
  monitor.observe({ sampledAt: now, hardwareAt: now - 30_000, cpuTemp: 95, metricSources: { cpuTemp: ipf(now - 1_000) } });
  assert.equal(monitor.snapshot().rules[0].state, 'pending');
  monitor.observe({ sampledAt: now, hardwareAt: now, cpuTemp: 95, metricSources: { cpuTemp: ipf(now - 30_000) } });
  assert.equal(monitor.snapshot().rules[0].state, 'unavailable');
});
