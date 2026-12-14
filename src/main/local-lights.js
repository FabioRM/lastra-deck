'use strict';

const { createHash } = require('node:crypto');
const fs = require('node:fs');
const { readMonitorConfig, openMonitorConfig } = require('./monitoring-config');
const { describe } = require('./app-view-home-assistant');
const { writeAtomic } = require('./write-atomic');
const transport = require('./light-transport');
const protocol = require('./light-protocols');

const KINDS = ['hue','nanoleaf','wled','lifx','govee','yeelight'];
const hash = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');
const clean = value => typeof value === 'string' && value.trim() && value.length <= 64 && !/[\p{Cc}\p{Cf}]/u.test(value);
const changed = 'Open Local lights and check the device again.';
const paired = device => ['nanoleaf','hue'].includes(device.kind);
const identity = d => hash([d.kind, d.host, d.fingerprint]);

function normalize(input) {
  const { version, devices, discover = [] } = input ?? {};
  if (version !== 1 || !Array.isArray(devices) || devices.length > 12 || !Array.isArray(discover)
      || discover.some(kind => !KINDS.includes(kind)) || discover.length !== new Set(discover).size) {
    throw Error('Use version 1 with up to 12 lights and optional discovery providers.');
  }
  const ids = new Set(), addresses = new Set();
  const active = [];
  for (const device of devices) {
    const { id, kind, host, name, room, light, serial, fingerprint, white, enabled } = device ?? {};
    if (!KINDS.includes(kind) || typeof id !== 'string' || !/^light\.[a-z0-9_]{1,32}$/.test(id) || ids.has(id)
        || !clean(name) || !clean(room) || !transport.local(host) || typeof enabled !== 'boolean'
        || ['control','color','favourite'].some(k => device[k] !== undefined && typeof device[k] !== 'boolean')
        || (kind === 'hue' && (!Number.isInteger(light) || light < 1 || light > 65535
          || typeof fingerprint !== 'string' || !/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(fingerprint)))
        || (kind === 'lifx' && (typeof serial !== 'string' || !/^[a-f0-9]{12}$/.test(serial) || serial === '000000000000'))
        || (white !== undefined && (kind === 'wled' || !Array.isArray(white) || white.length !== 2
          || !white.every(Number.isInteger) || white[0] < 1000 || white[1] > 10000 || white[0] >= white[1]))) {
      throw Error('Check each light ID, private IPv4 address, model settings and room.');
    }
    ids.add(id);
    if (!enabled) continue;
    const address = JSON.stringify([kind, host, kind === 'hue' && light]);
    if (addresses.has(address)) throw Error('Use one entry for each light.');
    addresses.add(address);
    active.push(device);
  }
  return { devices: active, discover, revision: hash([active, discover]) };
}

class LocalLights {
  constructor(file, { openConfig, storage, canRead, canWrite, wire = transport }) {
    Object.assign(this, { file, openConfig, storage, canRead, canWrite, wire });
    this.authFile = file + '.protected';
  }

  config() {
    const data = readMonitorConfig(this.file, 'local lights', normalize);
    return Array.isArray(data) ? normalize({ version: 1, devices: [] }) : data;
  }

  stop() {
    this.session?.abort();
    this.session = null;
    this.searchResults = null;
  }

  current(config, controller, write = false) {
    return this.session === controller && !controller.signal.aborted && this.canRead() && (!write || this.canWrite())
      && this.config().revision === config.revision;
  }

  async tokens() {
    if (!fs.existsSync(this.authFile)) return {};
    if (!await this.storage?.isAsyncEncryptionAvailable() || fs.statSync(this.authFile).size > 65536) throw Error(changed);
    const { result } = await this.storage.decryptStringAsync(fs.readFileSync(this.authFile));
    return JSON.parse(result);
  }

  async details(device, token, signal) {
    const { state, raw } = await protocol.observe(device, token, signal, this.wire);
    const { row, commands } = describe(device, raw);
    row.revision = hash([device, state, token, commands]);
    return { row, state, commands };
  }

  async snapshot() {
    if (!this.canRead()) { this.stop(); return { status: 'unavailable' }; }
    if (this.writing) return { status: 'busy', local: true };
    let config;
    try { config = this.config(); }
    catch (error) { this.stop(); return { status: 'invalid', local: true, message: error.message }; }
    this.session?.abort();
    const controller = this.session = new AbortController();
    const { signal } = controller;
    let tokens = {};
    if (config.devices.some(paired)) {
      try { tokens = await this.tokens(); } catch { return { status: 'invalid', local: true, message: 'Protected light credentials unavailable.' }; }
    }
    if (!this.current(config, controller)) return { status: 'unavailable' };
    // Govee replies to one fixed local port. Serialize only those reads.
    let govee = Promise.resolve();
    const rows = await Promise.all(config.devices.map(async device => {
      const token = tokens[identity(device)];
      const { row } = describe(device, undefined);
      row.revision = config.revision;
      if (paired(device)) {
        row.pair = token ? 'forget' : 'pair';
        row.binding = hash([identity(device), token]);
      }
      if (row.pair === 'pair') return row;
      const read = async () => {
        if (!this.current(config, controller)) return row;
        try {
          const fresh = await this.details(device, token, signal);
          return { ...fresh.row, ...(row.pair && { pair: row.pair, binding: row.binding }) };
        } catch { return row; }
      };
      if (device.kind !== 'govee') return read();
      govee = govee.then(read);
      return govee;
    }));
    if (!this.current(config, controller)) return { status: 'unavailable' };
    return { local: true, status: rows.length ? 'ready' : 'setup', rows, discover: config.discover,
      config: config.revision, searched: this.searchResults?.revision === config.revision, found: this.searchResults?.revision === config.revision ? this.searchResults.found : [] };
  }

  async change(command, stillAllowed = () => true) {
    const { action, config: revision, kind, id } = command;
    if (action === 'stop') { this.stop(); return { ok: true }; }
    if (!this.canRead() || !this.canWrite() || this.writing) throw Error(changed);
    if (action === 'configure') return openMonitorConfig(this.file, 'local lights', 'devices', this.openConfig);
    if (action === 'cancel') return { ok: true };
    const config = this.config();
    if (revision !== config.revision) throw Error(changed);
    this.session?.abort();
    const controller = this.session = new AbortController();
    const { signal } = controller;
    this.writing = true;
    const valid = () => stillAllowed() && this.current(config, controller, true);
    let sending = false;
    try {
      if (action === 'discover' && config.discover.includes(kind)) {
        const results = await this.wire.search(kind, signal);
        if (!valid()) throw Error();
        this.searchResults = { revision, found: results.map(({ host, serial }) => ({ kind, host, serial })) };
        return { ok: true, count: results.length };
      }
      const device = config.devices.find(item => item.id === id);
      if (!device) throw Error();
      const tokens = paired(device) ? await this.tokens() : {};
      if (!valid()) throw Error();
      const key = identity(device);
      if (paired(device) && ['pair', 'forget'].includes(action)) {
        if (command.binding !== hash([key, tokens[key]]) || !await this.storage?.isAsyncEncryptionAvailable() || !valid()) throw Error();
        if (action === 'forget' && tokens[key]) delete tokens[key];
        else if (action === 'pair' && !tokens[key]) tokens[key] = await protocol.pair(device, signal, this.wire);
        else throw Error();
        const bytes = await this.storage.encryptStringAsync(JSON.stringify(tokens));
        if (bytes.length > 65536 || !valid()) throw Error();
        writeAtomic(this.authFile, bytes, { mode: 0o600 });
        return { ok: true };
      }
      if (!device.control || action !== 'control') throw Error();
      const fresh = await this.details(device, tokens[key], signal);
      const target = fresh.commands.find(item => item.id === command.control);
      if (!target || command.revision !== fresh.row.revision || !valid()) throw Error();
      sending = true;
      await protocol.send(device, tokens[key], fresh.state, target, signal, valid, this.wire);
      return { ok: true, sent: true };
    } catch {
      throw Error(sending ? 'Command outcome unknown. Check the device state.' :
        action === 'pair' ? 'Check the pairing button, bridge identity and protected storage.' : changed);
    } finally { this.writing = false; }
  }
}

module.exports = { LocalLights, normalize };
