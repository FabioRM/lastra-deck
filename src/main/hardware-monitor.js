// @ts-check
'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { compileDotNetHelper, isFile } = require('./dotnet-helper');
const { SensorHelper } = require('./sensor-helper');

const LIBRARY = 'LibreHardwareMonitorLib.dll';
const PACKAGE_PREFIX = 'librehardwaremonitor.librehardwaremonitor_';
const SOURCE = path.join(__dirname, 'hardware-monitor.cs');

async function findLibrary(env) {
  if (env.LASTRA_LHM_DIR) {
    const file = path.join(path.resolve(env.LASTRA_LHM_DIR), LIBRARY);
    if (await isFile(file)) return file;
    throw new Error(`${LIBRARY} was not found in LASTRA_LHM_DIR`);
  }

  const roots = [
    env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Packages'),
    env.ProgramFiles && path.join(env.ProgramFiles, 'WinGet', 'Packages'),
  ].filter(Boolean);
  for (const root of roots) {
    const entries = await fs.readdir(root, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (!entry.name.toLowerCase().startsWith(PACKAGE_PREFIX)) continue;
      const file = path.join(root, entry.name, LIBRARY);
      if (await isFile(file)) return file;
    }
  }
  return null;
}

async function buildHelper(cache, library, signal) {
  const { mtimeMs, size } = await fs.stat(library);
  return compileDotNetHelper({
    cache, source: SOURCE, exeName: 'LastraHardwareMonitor.exe', signal,
    fingerprint: JSON.stringify([library, mtimeMs, size]),
    args: ['/optimize+', '/reference:System.Web.Extensions.dll', `/reference:${library}`],
  });
}

/** LibreHardwareMonitor sensors read by a managed helper built against the WinGet installation. */
class HardwareMonitor extends SensorHelper {
  /**
   * @param {string} cache
   * @param {(...args: any[]) => void} log
   * @param {{ intervalMs?: number, onSample?: (source: string, at: number) => void }} [options]
   */
  constructor(cache, log, options = {}) {
    super('LibreHardwareMonitor', log, { ...options, sampleSource: 'hardwareManaged' });
    this.cache = cache;
  }

  async prepare(signal) {
    const library = await findLibrary(process.env);
    // Search again on the next start() so a later WinGet install is picked up.
    if (!library || signal.aborted) return null;
    const exe = await buildHelper(this.cache, library, signal);
    return { exe, args: [path.dirname(library), String(this.intervalMs)] };
  }

  accept(reading) {
    const { readings, ...summary } = reading;
    this.latest = summary;
    this.readings = readings;
  }
}

module.exports = { HardwareMonitor };
