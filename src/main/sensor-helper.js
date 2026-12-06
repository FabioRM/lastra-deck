// @ts-check
'use strict';

const { spawn: spawnProcess } = require('node:child_process');
const { createInterface } = require('node:readline');
const { DEFAULTS } = require('./monitoring-settings');

/**
 * Runs a compiled Windows sensor helper that prints one JSON reading per line. A failed run is restarted with a delay
 * that grows from 5 s to 5 min, interval changes travel on the helper's standard input, and closing that input stops it.
 * Subclasses prepare the executable and accept each reading.
 */
class SensorHelper {
  /**
   * @param {string} label Name used in log lines.
   * @param {(...args: any[]) => void} log
   * @param {{ intervalMs?: number, onSample?: (source: string, at: number) => void, sampleSource?: string,
   *   spawn?: typeof spawnProcess }} [options]
   */
  constructor(label, log, { intervalMs = DEFAULTS.hardware, onSample, sampleSource = 'hardwareManaged', spawn = spawnProcess } = {}) {
    this.label = label;
    this.log = log;
    this.latest = null;
    this.latestAt = null;
    this.readings = null;
    this.child = null;
    this.controller = null;
    this.intervalMs = intervalMs;
    this.onSample = onSample;
    this.sampleSource = sampleSource;
    this.spawn = spawn;
    this.failures = 0;
    this.restartTimer = null;
    /** Set when the helper reported that it cannot run on this PC; start() then does nothing until the next launch. */
    this.unsupported = false;
  }

  /**
   * Locate or build the helper. Resolve null to try again on the next start().
   * @param {AbortSignal} _signal
   * @returns {Promise<{ exe: string, args: string[] } | null>}
   */
  async prepare(_signal) {
    return null;
  }

  /**
   * Store one parsed reading.
   * @param {any} _reading
   */
  accept(_reading) {}

  /**
   * Whether an exit code means the helper cannot run on this PC, so restarting it would not help.
   * @param {number | null} _code
   */
  isPermanentExit(_code) {
    return false;
  }

  /** Release the failed run and try again later, backing off from 5 s to 5 min. */
  scheduleRestart(controller) {
    if (controller.signal.aborted || this.controller !== controller) return;
    this.controller = null;
    const delay = Math.min(5_000 * 2 ** this.failures, 300_000);
    this.failures++;
    clearTimeout(this.restartTimer);
    this.restartTimer = setTimeout(() => { this.restartTimer = null; void this.start(); }, delay);
    this.restartTimer.unref?.();
  }

  setIntervalMs(intervalMs) {
    if (this.intervalMs === intervalMs) return;
    this.intervalMs = intervalMs;
    if (this.child?.stdin?.writable) this.child.stdin.write(`${intervalMs}\n`);
  }

  async start() {
    if (process.platform !== 'win32' || this.controller || this.unsupported) return;
    const controller = new AbortController();
    this.controller = controller;
    try {
      const launch = await this.prepare(controller.signal);
      if (controller.signal.aborted) return;
      if (!launch) {
        this.controller = null;
        return;
      }

      const child = this.spawn(launch.exe, launch.args, { windowsHide: true });
      this.child = child;
      child.stdin.on('error', (err) => {
        if (!controller.signal.aborted) this.log(`${this.label} refresh:`, err.message);
      });
      const output = createInterface({ input: child.stdout });
      output.on('line', (line) => {
        if (this.child !== child) return;
        try {
          this.accept(JSON.parse(line));
        } catch {
          this.log(`${this.label} returned an invalid reading`);
          return;
        }
        this.latestAt = Date.now();
        this.failures = 0;
        this.onSample?.(this.sampleSource, this.latestAt);
      });
      child.stderr.on('data', (chunk) => this.log(`${this.label}:`, String(chunk).trim()));
      child.once('error', (err) => this.log(`${this.label}:`, err.message));
      child.once('close', (code, signal) => {
        if (this.child !== child) return;
        this.child = null;
        if (controller.signal.aborted) return;
        if (this.isPermanentExit(code)) {
          this.unsupported = true;
          this.controller = null;
          return;
        }
        this.log(`${this.label} helper exited:`, signal ?? `code ${code}`);
        this.scheduleRestart(controller);
      });
    } catch (err) {
      if (controller.signal.aborted) return;
      this.log(`${this.label}:`, err.stderr?.trim() || err.stdout?.trim() || err.message);
      this.scheduleRestart(controller);
    }
  }

  stop() {
    clearTimeout(this.restartTimer);
    this.restartTimer = null;
    this.failures = 0;
    this.controller?.abort();
    this.controller = null;
    this.child?.kill();
    this.child = null;
    this.latest = null;
    this.latestAt = null;
    this.readings = null;
  }
}

module.exports = { SensorHelper };
