'use strict';

const dgram = require('node:dgram');

const PORT = 58961;
const FLAGS = ['yellow','blue','black','orange','white','green','checkered'];
function frame(bytes, now) {
  if (!Buffer.isBuffer(bytes) || bytes.length > 768) return;
  let input;
  try { input = JSON.parse(bytes.toString()); } catch { return; }
  const { version, session, seq, at, running, gear, rpm, fuel, delta, flags } = input ?? {};
  const range = (n, low, high) => Number.isFinite(n) && n >= low && n <= high;
  if (version !== 1 || typeof session !== 'string' || !/^[0-9a-f]{32}$/.test(session)
      || !Number.isSafeInteger(seq) || seq < 0 || !Number.isSafeInteger(at) || !range(now - at, -250, 1200)
      || typeof running !== 'boolean') return;
  if (!running) return { session, seq, at, status: 'waiting' };
  if (typeof gear !== 'string' || !/^(?:N|R|[0-9]{1,2}|-)$/.test(gear) || !range(rpm, 0, 100000)
      || (fuel !== null && !range(fuel, 0, 20000)) || (delta !== null && !range(delta, -86400, 86400))
      || !Array.isArray(flags) || flags.length !== new Set(flags).size || !flags.every(f => FLAGS.includes(f))) return;
  return { session, seq, at, status: 'ready', gear, rpm: Math.round(rpm), fuel, delta, flags };
}

class SimHub {
  constructor(visible, { port = PORT, now = Date.now } = {}) {
    Object.assign(this, { visible, port, now });
  }
  stop() {
    clearTimeout(this.idle);
    const socket = this.socket;
    this.socket = this.latest = null;
    try { socket?.close(); } catch { /* Failed bind. */ }
  }
  accept(bytes) {
    const next = frame(bytes, this.now());
    if (!next) return;
    const old = this.latest;
    if (old && (old.at > next.at || (old.session === next.session && old.seq >= next.seq))) return;
    this.latest = next;
  }
  read() {
    if (!this.visible()) { this.stop(); return { status: 'unavailable' }; }
    if (!this.socket) {
      const socket = this.socket = dgram.createSocket('udp4');
      socket.on('error', () => { if (this.socket === socket) this.stop(); });
      socket.on('message', (bytes, peer) => {
        if (this.socket === socket && peer.address === '127.0.0.1') this.accept(bytes);
      });
      socket.bind(this.port, '127.0.0.1');
    }
    clearTimeout(this.idle);
    this.idle = setTimeout(() => this.stop(), 2000).unref();
    return this.snapshot();
  }
  snapshot() {
    if (!this.latest || this.now() - this.latest.at > 1200 || this.latest.at - this.now() > 250) return { status: 'offline' };
    const { session, seq, ...sample } = this.latest;
    return sample;
  }
}
module.exports = { SimHub, frame, PORT };
