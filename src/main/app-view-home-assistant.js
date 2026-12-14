// @ts-check
'use strict';

const { createHash, randomUUID } = require('node:crypto');
const { readMonitorConfig, openMonitorConfig } = require('./monitoring-config');
const { readResponseText } = require('./response-text');

const hash = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');
const clean = value => typeof value === 'string' && value.trim() && value.length <= 96 && !/[\p{Cc}\p{Cf}]/u.test(value);
const checked = (value, names) => value && typeof value === 'object' && !Array.isArray(value)
  && Object.keys(value).every(key => names.includes(key));

function normalizeHome(config) {
  if (!checked(config, ['version', 'url', 'dashboard', 'entities']) || config.version !== 1 ||
      !Array.isArray(config.entities) || config.entities.length > 16) throw Error('Use version 1 and up to 16 entities.');
  if (!config.entities.length) return null;
  let base;
  try { base = new URL(config.url); } catch { throw Error('Enter the Home Assistant base URL.'); }
  if (!(base.protocol === 'https:' || (base.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(base.hostname)))
      || base.username || base.password || base.pathname !== '/' || base.search || base.hash) {
    throw Error('Use an HTTPS origin or loopback HTTP without credentials or a path.');
  }
  const dashboard = config.dashboard ?? '/lovelace';
  if (typeof dashboard !== 'string' || !/^\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*\/?$/.test(dashboard)) {
    throw Error('Use a local dashboard path such as /lovelace.');
  }
  const ids = new Set();
  const entities = config.entities.map(item => {
    const { id, room, name, favourite = false, control = false, confirm = true } = item ?? {};
    if (!checked(item, ['id','room','name','favourite','control','confirm']) ||
        !clean(id) || !/^(?:switch|light|scene|sensor|binary_sensor|climate|cover)\.[a-z0-9_]+$/.test(id) || ids.has(id) ||
        !clean(room) || (name !== undefined && !clean(name)) || ![favourite,control,confirm].every(x => typeof x === 'boolean') ||
        (control && !/^(?:switch|light|scene|cover)\./.test(id))) {
      throw Error('Check entity IDs, rooms and control permissions. Climate and sensors are read only.');
    }
    ids.add(id);
    return { id, room, name, favourite, control, confirm };
  });
  return { origin: base.origin, dashboard: new URL(dashboard, base).href, entities };
}

function controls(domain, state, attrs) {
  const commands = [];
  function add(id, label, service, data = {}) { commands.push({ id, label, service, data }); }
  if (domain === 'scene') add('activate','Activate','turn_on');
  if (domain === 'cover' && ['blind','shade','curtain','shutter'].includes(attrs.device_class)) {
    const flags = Number.isInteger(attrs.supported_features) ? attrs.supported_features : 0;
    if ((flags & 1) && state !== 'open') add('open','Open','open_cover');
    if ((flags & 2) && state !== 'closed') add('close','Close','close_cover');
    if (flags & 8) add('stop','Stop','stop_cover');
  }
  if (!['light','switch'].includes(domain) || !['on','off'].includes(state)) return commands;
  if (state === 'off') add('on','Turn on','turn_on');
  else add('off','Turn off','turn_off');
  if (domain !== 'light') return commands;
  const modes = new Set(Array.isArray(attrs.supported_color_modes) ? attrs.supported_color_modes : []);
  const rgb = ['hs','xy','rgb','rgbw','rgbww'].some(mode => modes.has(mode));
  if (rgb || modes.has('brightness') || modes.has('color_temp')) {
    for (const percent of [25,50,75,100]) add('level-' + percent, percent + '%', 'turn_on', { brightness: Math.round(255 * percent / 100) });
  }
  if (rgb) {
    add('red','Red','turn_on',{ rgb_color: [255,32,12] });
    add('green','Green','turn_on',{ rgb_color: [0,255,90] });
    add('blue','Blue','turn_on',{ rgb_color: [32,96,255] });
  }
  const { min_color_temp_kelvin: min, max_color_temp_kelvin: max } = attrs;
  if (modes.has('color_temp') && Number.isInteger(min) && Number.isInteger(max) && min > 0 && max > min && max <= 50000) {
    for (const k of new Set([min, Math.round((min + max) / 2), max])) add('k-' + k, k + ' K', 'turn_on', { color_temp_kelvin: k });
  }
  return commands;
}

function describe(entity, raw) {
  const { id, room, favourite } = entity;
  const domain = id.split('.')[0];
  const attrs = raw?.attributes ?? {};
  const name = entity.name || (clean(attrs.friendly_name) ? attrs.friendly_name : id);
  const state = raw?.entity_id === id && clean(raw.state) ? raw.state : 'unavailable';
  const available = state !== 'unavailable' && (state !== 'unknown' || domain === 'scene');
  const unit = clean(attrs.unit_of_measurement) ? attrs.unit_of_measurement : '';
  const details = [];
  if (available && domain === 'climate') {
    const temperature = n => Number.isFinite(n) ? n + (unit || '°') : '';
    if (temperature(attrs.current_temperature)) details.push('Current ' + temperature(attrs.current_temperature));
    if (temperature(attrs.temperature)) details.push('Target ' + temperature(attrs.temperature));
    else if (temperature(attrs.target_temp_low) && temperature(attrs.target_temp_high)) {
      details.push('Target ' + temperature(attrs.target_temp_low) + ' – ' + temperature(attrs.target_temp_high));
    }
    if (clean(attrs.hvac_action)) details.push(attrs.hvac_action);
  }
  if (available && domain === 'light' && state === 'on') {
    if (Number.isFinite(attrs.brightness)) details.push(Math.round(100 * attrs.brightness / 255) + '%');
    if (Number.isFinite(attrs.color_temp_kelvin)) details.push(attrs.color_temp_kelvin + ' K');
    if (Array.isArray(attrs.rgb_color) && attrs.rgb_color.length === 3 && attrs.rgb_color.every(Number.isInteger)) {
      details.push('RGB ' + attrs.rgb_color.join(', '));
    }
  }
  if (available && domain === 'cover' && Number.isFinite(attrs.current_position)) details.push(attrs.current_position + '%');
  const commands = available && entity.control ? controls(domain, state, attrs) : [];
  const row = { id, name, room, favourite, domain, available, state: state + (available && unit && domain === 'sensor' ? ' ' + unit : ''),
    details, controls: commands.map(({ id, label }) => ({ id, label })) };
  return { row, commands, signature: hash([row, commands, raw?.last_changed]) };
}

class HomeAssistantView {
  constructor(file, { fetcher = globalThis.fetch, openConfig, openExternal, canRead, canWrite,
    now = Date.now, token = () => process.env.LASTRA_HA_TOKEN }) {
    this.file = file;
    this.fetcher = fetcher;
    this.openConfig = openConfig;
    this.openExternal = openExternal;
    this.canRead = canRead;
    this.canWrite = canWrite;
    this.now = now;
    this.token = token;
  }

  settings() {
    const value = readMonitorConfig(this.file, 'Home Assistant', normalizeHome);
    if (!value?.entities) return null;
    const token = this.token();
    if (typeof token !== 'string' || !/^[\w.~-]{1,4096}$/.test(token)) throw Error('Set LASTRA_HA_TOKEN and restart Lastra.');
    return { ...value, token, revision: hash([value,token]) };
  }

  stop() {
    this.reading?.controller.abort();
    this.writing?.abort();
    this.reading = this.cached = this.challenge = null;
  }

  current(config, signal) {
    return !signal.aborted && this.canRead() && this.settings()?.revision === config.revision;
  }

  async request(config, signal, path, body = undefined) {
    const response = await this.fetcher(config.origin + '/api/' + path, {
      method: body ? 'POST' : 'GET', redirect: 'error', cache: 'no-store', credentials: 'omit',
      headers: { Authorization: 'Bearer ' + config.token, 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]),
    });
    if (body) {
      await response.body?.cancel();
      if (!response.ok) throw Error('Service rejected');
      return;
    }
    return JSON.parse(await readResponseText(response, 65536));
  }

  async collect(config, controller) {
    if (!this.current(config, controller.signal)) return { status: 'unavailable' };
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(9000)]);
    const samples = [];
    let index = 0;
    const worker = async () => {
      while (index < config.entities.length && this.current(config, signal)) {
        const i = index++;
        const entity = config.entities[i];
        let raw;
        try { raw = await this.request(config, signal, 'states/' + entity.id); } catch { /* mark just this entity offline */ }
        samples[i] = describe(entity, raw);
      }
    };
    await Promise.all(Array.from({ length: 3 }, worker));
    if (!this.current(config, controller.signal)) return { status: 'unavailable' };
    const rows = config.entities.map((entity,i) => {
      const sample = samples[i] ?? describe(entity, null);
      return { ...sample.row, revision: hash([config.revision,sample.signature]) };
    });
    const data = { status: rows.some(row => row.available) ? 'ready' : 'offline', rows, revision: config.revision };
    this.cached = { data, at: this.now() };
    return data;
  }

  async snapshot() {
    if (!this.canRead()) { this.stop(); return { status: 'unavailable' }; }
    if (this.writing) return { status: 'busy' };
    let config;
    try { config = this.settings(); } catch (error) {
      this.stop();
      return { status: 'invalid', message: error.message };
    }
    if (!config) { this.stop(); return { status: 'setup' }; }
    if (this.reading?.revision === config.revision) return this.reading.pending;
    if (this.cached?.data.revision === config.revision && this.now() >= this.cached.at && this.now() - this.cached.at < 10000) {
      return this.cached.data;
    }
    this.reading?.controller.abort();
    const controller = new AbortController();
    const pending = Promise.resolve().then(() => this.collect(config, controller)).catch(() => ({ status: 'unavailable' }))
      .finally(() => { if (this.reading?.controller === controller) this.reading = null; });
    this.reading = { revision: config.revision, controller, pending };
    return pending;
  }

  async change(command, stillAllowed = () => true) {
    const { action, id, revision, control, confirmation } = command;
    if (action === 'stop') { this.stop(); return { ok: true }; }
    if (!this.canRead() || !this.canWrite()) throw Error('Open Home Assistant with controls enabled.');
    if (action === 'configure') return openMonitorConfig(this.file,'Home Assistant','entities',this.openConfig);
    if (action === 'cancel') { this.challenge = null; return { ok: true }; }
    if (this.writing) throw Error('Wait for the current command.');
    const config = this.settings();
    const changed = 'Device or connection changed. Refresh and try again.';
    if (!config || this.cached?.data.revision !== config.revision) throw Error(changed);
    if (action === 'dashboard' && config.revision === revision) {
      await this.openExternal(config.dashboard);
      return { ok: true };
    }
    const entity = config.entities.find(item => item.id === id);
    const row = this.cached.data.rows.find(item => item.id === id);
    const choice = row?.controls.find(item => item.id === control);
    if (action !== 'control' || !entity?.control || !choice || revision !== row.revision ||
        this.now() < this.cached.at || this.now() - this.cached.at > 30000) throw Error(changed);
    const previous = this.challenge;
    this.challenge = null;
    if (entity.confirm && control !== 'stop') {
      if (!confirmation) {
        this.challenge = { nonce: randomUUID(), id, revision, control, at: this.now() };
        return { ok: true, challenge: this.challenge.nonce };
      }
      if (!previous || previous.nonce !== confirmation || previous.id !== id || previous.revision !== revision ||
          previous.control !== control || this.now() < previous.at || this.now() - previous.at > 12000) throw Error(changed);
    }
    this.reading?.controller.abort();
    this.reading = this.cached = null;
    const controller = new AbortController();
    this.writing = controller;
    let sent = false;
    try {
      const fresh = describe(entity, await this.request(config, controller.signal, 'states/' + id));
      const target = fresh.commands.find(item => item.id === control);
      if (!target || revision !== hash([config.revision, fresh.signature]) ||
          !this.current(config, controller.signal) || !this.canWrite() || !stillAllowed()) throw Error(changed);
      sent = true;
      await this.request(config, controller.signal, 'services/' + fresh.row.domain + '/' + target.service,
        { entity_id: id, ...target.data });
      return { ok: true, sent: true };
    } catch {
      throw Error(sent ? 'Command outcome unknown. Check the device state.' : changed);
    } finally { this.writing = null; }
  }
}

module.exports = { HomeAssistantView, normalizeHome, describe };
