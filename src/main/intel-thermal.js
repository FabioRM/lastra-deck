// @ts-check
'use strict';

const os = require('node:os');
const path = require('node:path');
const { compileDotNetHelper } = require('./dotnet-helper');
const { SensorHelper } = require('./sensor-helper');

// Intel processor temperatures from the Intel Innovation Platform Framework (IPF), installed with Intel Dynamic Tuning
// on most recent Intel laptops. It needs no administrator rights and no driver beyond the one the PC maker installs.

const SOURCE = path.join(__dirname, 'intel-thermal.cs');
const NOT_INSTALLED = 3;
const INCOMPATIBLE = 4;
const ZERO_CELSIUS = 2732; // IPF reports package temperatures in decikelvin.
const MAX_NODE_LENGTH = 65_536;
const MAX_CLUSTERS = 16;

/** @param {unknown} text */
function parseNode(text) {
  if (typeof text !== 'string' || text.length > MAX_NODE_LENGTH) return null;
  try {
    const node = JSON.parse(text);
    return node && typeof node === 'object' && !Array.isArray(node) ? node : null;
  } catch {
    return null;
  }
}

/** @param {unknown} value */
function plausible(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > -40 && value < 150 ? value : null;
}

/** @param {unknown} value */
function fromDecikelvin(value) {
  return typeof value === 'number' && Number.isFinite(value) ? plausible((value - ZERO_CELSIUS) / 10) : null;
}

/**
 * Turn one helper line into the CPU package temperature and Stats readings.
 * `soc` is the Platform.SOC.Thermal node (PackageTemp in decikelvin, CurrentTemperature in °C) and `cores` the
 * Platform.System.Thermal.CurrentTemperature node (performance cores and efficient-core clusters in °C).
 * @param {{ soc?: unknown, cores?: unknown } | null | undefined} line
 * @param {string} [device]
 */
function parseIpfReading(line, device = 'Intel processor') {
  const thermal = parseNode(line?.soc);
  const clusters = parseNode(line?.cores);
  const cpuTemp = fromDecikelvin(thermal?.PackageTemp);
  /** @type {{ id: string, device: string, kind: string, type: string, name: string, value: number | null }[]} */
  const readings = [];
  const add = (index, name, value) => readings.push({
    id: `/intelipf/0/temperature/${index}`, device, kind: 'IntelIpfCpu', type: 'Temperature', name, value: plausible(value),
  });
  if (thermal) {
    add(0, 'CPU Package', cpuTemp);
    add(1, 'CPU IA Cores', thermal.CurrentTemperature?.IA);
  }
  const list = (key) => Array.isArray(clusters?.[key]) ? clusters[key].slice(0, MAX_CLUSTERS) : [];
  list('Core').forEach((entry, index) => add(10 + index, `P-core #${index + 1}`, entry?.Max));
  list('Atom').forEach((entry, index) => add(30 + index, `E-core cluster #${index + 1}`, entry?.Max));
  return { cpuTemp, readings };
}

function processorName() {
  const model = os.cpus()[0]?.model?.trim();
  return model ? model.slice(0, 96) : 'Intel processor';
}

class IntelThermalMonitor extends SensorHelper {
  /**
   * @param {string} cache
   * @param {(...args: any[]) => void} log
   * @param {{ intervalMs?: number, onSample?: (source: string, at: number) => void, spawn?: any }} [options]
   */
  constructor(cache, log, options = {}) {
    super('Intel IPF', log, { ...options, sampleSource: 'hardwareIpf' });
    this.cache = cache;
    this.device = processorName();
  }

  async prepare(signal) {
    // IPF ships only with Intel platforms; skip building the helper elsewhere.
    if (!/intel/i.test(this.device)) {
      this.unsupported = true;
      return null;
    }
    const exe = await compileDotNetHelper({
      cache: this.cache, source: SOURCE, exeName: 'LastraIntelThermal.exe', signal,
      args: ['/optimize+', '/platform:x64', '/reference:System.Web.Extensions.dll'],
    });
    return { exe, args: [String(this.intervalMs)] };
  }

  accept(line) {
    const { cpuTemp, readings } = parseIpfReading(line, this.device);
    this.latest = { cpuTemp };
    this.readings = readings;
  }

  isPermanentExit(code) {
    if (code === NOT_INSTALLED) {
      this.log('Intel IPF is not installed; CPU temperature stays with LibreHardwareMonitor.');
      return true;
    }
    return code === INCOMPATIBLE;
  }
}

module.exports = { IntelThermalMonitor, parseIpfReading };
