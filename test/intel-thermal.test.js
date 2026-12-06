'use strict';

const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const path = require('node:path');
const { PassThrough } = require('node:stream');
const { setImmediate } = require('node:timers/promises');
const { test } = require('node:test');
const { IntelThermalMonitor, parseIpfReading } = require('../src/main/intel-thermal');
const { SensorPoller } = require('../src/main/sensors');
const { hardwareReadings, StatsMonitor } = require('../src/main/stats');
const { compileDotNetHelper, findCompiler } = require('../src/main/dotnet-helper');
const { readingClock } = require('../src/renderer/reading-time');
const { keyReading } = require('../src/renderer/key-live-state');
const { tempDir } = require('./helpers/temp-dir');

// Nodes as the Intel IPF 2.4 client returned them on a Core Ultra X7 358H.
const SOC = JSON.stringify({
  CurrentTemperature: { DRAM: null, Display: 51, GT: { Max: 52, Min: 0 }, IA: 98, IPU: 59, LLC: { Max: 65, Min: 59 },
    Media: 50, NPU: 52, PCH: 53, SA: 67 },
  GraphicsTCCOffset: 3202, GraphicsTemperatureValid: true, IsTCCOffsetProgrammable: false, PackageTemp: 3672,
  Status: { Diagnostics: { PmaxLog: 0, ProchotLog: 0, ThermalMonitorLog: 1 } }, TCCOffset: 2732, TjMax: 3732,
});
const CORES = JSON.stringify({
  Atom: [{ Max: 61, Min: 57 }, { Max: 62, Min: 56 }],
  Core: [{ Max: 65, Min: 62 }, { Max: 83, Min: 69 }],
});

test('Intel IPF package temperatures convert from decikelvin and core readings keep degrees Celsius', () => {
  const { cpuTemp, readings } = parseIpfReading({ soc: SOC, cores: CORES }, 'Intel Core Ultra X7 358H');
  assert.equal(cpuTemp, 94);
  assert.deepEqual(readings.map(({ id, name, value }) => [id, name, value]), [
    ['/intelipf/0/temperature/0', 'CPU Package', 94],
    ['/intelipf/0/temperature/1', 'CPU IA Cores', 98],
    ['/intelipf/0/temperature/10', 'P-core #1', 65],
    ['/intelipf/0/temperature/11', 'P-core #2', 83],
    ['/intelipf/0/temperature/30', 'E-core cluster #1', 61],
    ['/intelipf/0/temperature/31', 'E-core cluster #2', 62],
  ]);
  assert.ok(readings.every(({ device, kind, type }) => device === 'Intel Core Ultra X7 358H' && kind === 'IntelIpfCpu'
    && type === 'Temperature'));
});

test('Intel IPF readings outside a physical range, malformed nodes and missing nodes are not reported', () => {
  const soc = (fields) => JSON.stringify({ CurrentTemperature: { IA: 400 }, ...fields });
  assert.deepEqual(parseIpfReading({ soc: soc({ PackageTemp: 0 }) }).readings.map(({ value }) => value), [null, null]);
  assert.equal(parseIpfReading({ soc: soc({ PackageTemp: 9_999 }) }).cpuTemp, null);
  assert.equal(parseIpfReading({ soc: soc({ PackageTemp: '3672' }) }).cpuTemp, null);
  assert.deepEqual(parseIpfReading({ soc: '{not json', cores: 'null' }), { cpuTemp: null, readings: [] });
  assert.deepEqual(parseIpfReading({ soc: null, cores: JSON.stringify({ Core: 'hot' }) }), { cpuTemp: null, readings: [] });
  assert.deepEqual(parseIpfReading(null), { cpuTemp: null, readings: [] });
  assert.equal(parseIpfReading({ soc: SOC.padEnd(70_000) }).cpuTemp, null);
});

function fakeHelper() {
  const child = new EventEmitter();
  Object.assign(child, { stdout: new PassThrough(), stderr: new PassThrough(), stdin: new PassThrough(), pid: 4321,
    kill() {} });
  return child;
}

test('the Intel IPF helper supplies readings and stays stopped when IPF is missing', { skip: process.platform !== 'win32' }, async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const logs = [];
  const samples = [];
  const children = [];
  const monitor = new IntelThermalMonitor('cache', (...args) => logs.push(args.join(' ')), {
    intervalMs: 2_000, onSample: (source) => samples.push(source),
    spawn: (exe, args) => {
      const child = fakeHelper();
      children.push({ exe, args, child });
      return child;
    },
  });
  monitor.device = 'Intel Core Ultra X7 358H';
  monitor.prepare = async () => ({ exe: 'LastraIntelThermal.exe', args: [String(monitor.intervalMs)] });

  await monitor.start();
  assert.deepEqual(children.map(({ exe, args }) => [exe, args]), [['LastraIntelThermal.exe', ['2000']]]);
  children[0].child.stdout.write(JSON.stringify({ soc: SOC, cores: CORES }) + '\n');
  await setImmediate();
  assert.equal(monitor.latest.cpuTemp, 94);
  assert.equal(monitor.readings.length, 6);
  assert.deepEqual(samples, ['hardwareIpf']);

  // An unexpected exit restarts the helper after a delay.
  children[0].child.emit('close', 1, null);
  assert.equal(monitor.controller, null);
  t.mock.timers.tick(5_000);
  await setImmediate();
  assert.equal(children.length, 2);

  // A PC without IPF is not retried for the rest of the session.
  children[1].child.emit('close', 3, null);
  assert.equal(monitor.unsupported, true);
  assert.equal(monitor.restartTimer, null);
  await monitor.start();
  assert.equal(children.length, 2);
  assert.match(logs.join('\n'), /Intel IPF is not installed/);
  monitor.stop();
});

test('the Intel IPF helper is not built on processors from other makers', async () => {
  const monitor = new IntelThermalMonitor('cache', () => {}, { spawn: () => assert.fail('no helper expected') });
  monitor.device = 'AMD Ryzen 9 7950X 16-Core Processor';
  assert.equal(await monitor.prepare(new AbortController().signal), null);
  assert.equal(monitor.unsupported, true);
});

test('the Intel IPF helper source compiles with the .NET Framework compiler', async (t) => {
  if (!await findCompiler()) {
    t.skip('csc.exe is unavailable');
    return;
  }
  const exe = await compileDotNetHelper({
    cache: tempDir(t, 'lastra-intel-thermal-'), source: path.join(__dirname, '..', 'src', 'main', 'intel-thermal.cs'),
    exeName: 'LastraIntelThermal.exe', args: ['/optimize+', '/platform:x64', '/reference:System.Web.Extensions.dll'],
  });
  assert.match(exe, /LastraIntelThermal\.exe$/);
});

function thermalStub(latest = null, latestAt = null, readings = null) {
  return { latest, latestAt, readings, starts: 0, async start() { this.starts++; } };
}

test('Intel IPF fills the CPU temperature only when LibreHardwareMonitor reports none', async () => {
  const at = Date.now() - 500;
  const readings = parseIpfReading({ soc: SOC, cores: CORES }, 'Intel CPU').readings;
  const thermal = thermalStub({ cpuTemp: 94 }, at, readings);
  const hardware = { latest: { gpu: 0.4, gpuTemp: 50, cpuTemp: null }, latestAt: Date.now(), readings: [
    { id: '/gpu-nvidia/0/load/0', kind: 'GpuNvidia', type: 'Load', name: 'GPU Core', value: 40 },
  ] };
  const sensors = new SensorPoller({ hardware, thermal, fetchImpl: null, managedIntervalMs: 2_000 });
  let sample;
  sensors.on('data', (data) => { sample = data; });
  await sensors.tick();
  assert.equal(thermal.starts, 1, 'a LibreHardwareMonitor sample without a CPU temperature starts Intel IPF');
  assert.equal(sample.cpuTemp, 94);
  assert.equal(sample.gpuTemp, 50);
  assert.deepEqual(sample.metricSources, { cpuTemp: { source: 'ipf', at, staleMs: 6_000 } });
  assert.equal(sensors.history.series.cpuTemp.at(-1)[0], at, 'history records the IPF reading time');
  assert.deepEqual(readingClock(sample, 'cpuTemp'), { at, maxAge: 6_000, provider: 'ipf' });
  assert.equal(readingClock(sample, 'gpuTemp').provider, 'managed');

  const detail = sensors.detail('managed');
  assert.deepEqual(detail.map(({ id }) => id), [...readings.map(({ id }) => id), '/gpu-nvidia/0/load/0']);
  assert.deepEqual([detail[0].provider, detail[0].at, detail[0].maxAge], ['ipf', at, 6_000]);
  assert.equal(detail.at(-1).provider, undefined);

  hardware.latest.cpuTemp = 61;
  await sensors.tick();
  assert.equal(sample.cpuTemp, 61, 'LibreHardwareMonitor keeps precedence');
  assert.equal(sample.metricSources, undefined);
  assert.equal(thermal.starts, 1);
});

test('Intel IPF waits for LibreHardwareMonitor before it starts without any hardware sample', async () => {
  const thermal = thermalStub();
  const sensors = new SensorPoller({ thermal, fetchImpl: null });
  await sensors.tick();
  assert.equal(thermal.starts, 0);
  sensors.startedAt -= 20_000;
  await sensors.tick();
  assert.equal(thermal.starts, 1);
});

test('Stats and keys attribute an Intel IPF CPU temperature to its own provider and clock', () => {
  const now = 50_000;
  const sample = { cpu: 0.3, cpuTemp: 94, sampledAt: now, hardwareAt: now - 20_000, hardwareStaleMs: 6_000,
    hardwareSource: 'managed', metricSources: { cpuTemp: { source: 'ipf', at: now - 1_000, staleMs: 6_000 } } };
  const hardware = [
    ...parseIpfReading({ soc: SOC }, 'Intel CPU').readings.map((reading) => ({ ...reading, provider: 'ipf', at: now - 1_000, maxAge: 6_000 })),
    { id: '/gpu-nvidia/0/temperature/0', kind: 'GpuNvidia', type: 'Temperature', name: 'GPU Core', value: 45 },
  ];
  const { entries } = hardwareReadings(sample, hardware);
  const packageReading = entries.find(({ name }) => name === 'CPU Package');
  assert.deepEqual([packageReading.group, packageReading.source, packageReading.at], ['cpu', 'Intel IPF', now - 1_000]);
  assert.deepEqual([entries.at(-1).source, entries.at(-1).at], ['LibreHardwareMonitor', now - 20_000]);

  const stats = new StatsMonitor({ now: () => now, display: () => ({}), foreground: () => null,
    sample: () => ({ sample, hardware, history: {} }) });
  const view = stats.snapshot({ refresh: false });
  const cooling = view.overview.find(({ id }) => id === 'cpuTemp');
  assert.deepEqual([cooling.value, cooling.source, cooling.status, cooling.device], [94, 'Intel IPF', 'live', 'Intel CPU']);
  assert.equal(view.readings.find(({ id }) => id === 'lhm:/gpu-nvidia/0/temperature/0').status, 'stale');

  assert.deepEqual(keyReading('cpuTemp', null, { sensors: sample }, now), { text: 'CPU 94 °C', sampledAt: now - 1_000, stale: false });
});
