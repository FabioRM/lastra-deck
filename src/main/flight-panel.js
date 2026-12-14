'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { choices } = require('./simconnect');

function configured() {
  const file = process.env.LASTRA_SIMCONNECT_DLL;
  if (process.platform !== 'win32' || process.arch !== 'x64' || typeof file !== 'string'
      || !/^[a-z]:[\\/]/i.test(file) || path.basename(file).toLowerCase() !== 'simconnect.dll') return false;
  try { return fs.lstatSync(file).isFile(); } catch { return false; }
}

class FlightPanel {
  constructor({ fork, canRead, canWrite, available = configured, now = Date.now }) {
    Object.assign(this, { fork, canRead, canWrite, available, now });
  }
  stop() {
    clearTimeout(this.idle);
    const worker = this.worker;
    this.worker = this.last = undefined;
    this.pending?.(null);
    if (!worker) return;
    try {
      const timer = setTimeout(() => worker.kill(), 500).unref();
      worker.once('exit', () => clearTimeout(timer));
      worker.postMessage({ stop: true });
    } catch { worker.kill(); }
  }

  async exchange(data, allowed = () => true) {
    if (this.pending || !this.canRead()) return null;
    clearTimeout(this.idle);
    try {
      if (!this.worker) {
        const child = this.worker = this.fork(path.join(__dirname, 'simconnect-worker.js'), [], { serviceName: 'Lastra SimConnect' });
        const lost = () => {
          if (this.worker !== child) return;
          this.worker = this.last = undefined;
          this.pending?.(null);
        };
        child.once('error', lost);
        child.once('exit', lost);
        child.on('message', packet => { if (this.worker === child) this.pending?.(packet); });
      }
      const worker = this.worker;
      const result = await new Promise(resolve => {
        const timer = setTimeout(() => this.stop(), 3200).unref();
        this.pending = packet => {
          if (packet?.authorize) {
            try { worker.postMessage({ authorized: Boolean(data.action && allowed() && this.canRead() && this.canWrite()) }); }
            catch { this.stop(); }
            return;
          }
          clearTimeout(timer);
          this.pending = undefined;
          resolve(packet);
        };
        worker.postMessage(data);
      });
      if (worker !== this.worker) return null;
      if (!this.canRead()) { this.stop(); return null; }
      this.idle = setTimeout(() => this.stop(), 5000).unref();
      if (!result?.state) { this.last = undefined; return null; }
      this.last = { state: result.state, at: this.now() };
      return result;
    } catch { this.stop(); return null; }
  }

  async snapshot() {
    if (!this.canRead() || !this.available()) {
      this.stop();
      return { status: 'setup', actions: [] };
    }
    if (this.pending) return { status: 'busy', actions: [] };
    const result = await this.exchange({});
    if (!result) return { status: 'offline', actions: [] };
    return { status: 'ready', state: result.state, actions: this.canWrite() ? choices(result.state) : [] };
  }

  async change({ action, revision }, allowed = () => true) {
    if (action === 'stop') { this.stop(); return { ok: true }; }
    if (!this.last || this.pending || !this.canRead() || !this.canWrite() || this.now() - this.last.at > 2500
        || this.last.state.revision !== revision || !choices(this.last.state).includes(action)) {
      throw Error('Check the current simulator state.');
    }
    this.last = undefined;
    const result = await this.exchange({ action, revision }, allowed);
    if (!result?.confirmed) throw Error('The simulator did not confirm the requested change.');
    return { ok: true };
  }
}
module.exports = { FlightPanel, configured };
