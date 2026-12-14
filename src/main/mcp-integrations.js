'use strict';

const { ReviewedViews, specs, check } = require('./mcp-reviewed-views');

const sources = ['home-assistant','local-lights','desk-lighting','submixes','bitfocus','creative','control-surfaces','flight','simhub'];
const { viewSpec, actionSpec } = specs(['catalog', ...sources], ['invoke']);
const readOnly = (display) => ({ display, actions: [] });
function command(display, operation, payload, identity, review = {}) {
  return { display: { ...display, operation }, actions: ['invoke'], payload,
    identity: [display, operation, payload, identity], review: { ...display, operation, ...review } };
}

function devices(source, state) {
  return state.rows.flatMap(row => {
    const display = { name: row.name, room: row.room, domain: row.domain, state: row.state,
      available: row.available, details: row.details };
    if (!row.available || !row.controls.length) return [readOnly(display)];
    return row.controls.map(control => command(display, control.label, {
      action: 'control', id: row.id, control: control.id, revision: row.revision,
      ...(source === 'local-lights' && { config: state.config }),
    }, state.revision, { entity: row.id }));
  });
}
function lighting(state) {
  return state.presets.map(preset => {
    const { name, devices, color, workspace, audio } = preset;
    const display = { name, color, devices };
    if (workspace || audio) return readOnly({ ...display, reason: 'Composite scenes require the deck.' });
    if (!devices.every(name => state.devices.filter(d => d.direct && d.name === name).length === 1)) {
      return readOnly({ ...display, reason: 'Scan and verify OpenRGB devices on the deck.' });
    }
    return command(display, 'Apply light preset', { action: 'review', name, revision: state.revision }, state.devices);
  });
}
function mixes(state) {
  return state.mixes.flatMap(({ id: mix, gain, mute, strips }) => {
    const bus = { mix, gain, mute };
    return [command(bus, mute ? 'Unmute bus' : 'Mute bus', { action: 'mute', mix, revision: state.revision }),
      ...strips.map(({ index, routed }) => command({ mix, input: index + 1, routed },
        routed ? 'Remove input from bus' : 'Route input to bus', { action: 'route', mix, index, revision: state.revision }))];
  });
}
function creative(state, describeKey) {
  const rows = [];
  const add = (id, name, operation, payload) => {
    const detail = describeKey(id);
    if (!detail) return;
    rows.push(command({ app: state.app, name }, operation, { ...payload, token: state.token }, detail, detail));
  };
  state.tools.forEach((tool, index) => {
    if (!tool.enabled) return;
    for (const delta of [-1, 1]) add(delta < 0 ? tool.down : tool.up, tool.name, delta < 0 ? 'Decrease' : 'Increase',
      { action: 'step', index, delta });
  });
  for (const group of state.groups) for (const key of group.keys) {
    if (key.enabled) add(key.id, key.name, group.name, { action: 'tap', id: key.id });
  }
  return rows;
}
function satellite(state) {
  return state.keys.flatMap((item, key) => {
    if (!item) return [];
    const display = { position: key + 1, name: item.text, color: item.color, location: item.location, pressed: item.pressed };
    if (!item.text || item.pressed) return [readOnly(display)];
    return [command(display, 'Press and release Companion button',
      { action: 'tap', session: state.session, key, revision: item.revision }, [state.host,state.port],
      { destination: state.host + ':' + state.port, effect: 'Companion executes the remote button assignment.' })];
  });
}
function surfaces(state, provider) {
  return state.items.flatMap(item => {
    const { name, kind, value, status } = item;
    const display = { name, kind, value, status };
    const unit = provider.active.get(name);
    if (!unit || status !== 'ready' || !item.fader) return [readOnly(display)];
    return [0,32,64,96,127].map(next =>
      command(display, 'Send fader ' + next, { name, value: next }, unit.config, { channel: unit.config.channel }));
  });
}
function flight(state) {
  const { revision, ...display } = state.state;
  const labels = { gear: display.gear ? 'Raise simulated gear' : 'Lower simulated gear',
    more: 'Extend simulated flaps', less: 'Retract simulated flaps',
    autopilot: 'Toggle simulated autopilot', landing: 'Toggle simulated landing lights' };
  return state.actions.map(action => command(display, labels[action], { action, revision }));
}

class Integrations extends ReviewedViews {
  audit = 'Review linked control';
  operation = 'Approve one linked control';
  constructor(options) {
    super(options);
    this.visible = options.visible;
    this.describeKey = options.describeKey;
  }
  availability(source) {
    if (!this.providers[source] || (source === 'flight' && !this.providers.flight.available())) return 'unsupported';
    return this.visible(source) ? 'visible' : 'hidden';
  }
  async inspect({ source }, client, authorized) {
    check(authorized() && !client.project);
    if (source === 'catalog') {
      const items = sources.map(name => ({ source: name, status: this.availability(name), readOnly: name === 'simhub' }));
      return { source, status: 'ready', items, rows: [], related: {
        obs: 'obs-actions', playback: 'production', windowsRouting: 'audio-routing', registeredKeys: 'actions',
      } };
    }
    check(sources.includes(source));
    const empty = status => ({ source, status, rows: [], items: [] });
    const status = this.availability(source);
    if (status !== 'visible') return empty(status);
    const provider = this.providers[source];
    const state = await provider.snapshot();
    check(authorized() && this.visible(source));
    if (state.status !== 'ready' && source !== 'control-surfaces') return empty(state.status ?? 'unavailable');
    let rows;
    switch (source) {
      case 'home-assistant':
      case 'local-lights': rows = devices(source, state); break;
      case 'desk-lighting': rows = lighting(state); break;
      case 'submixes': rows = mixes(state); break;
      case 'bitfocus': rows = satellite(state); break;
      case 'creative': rows = creative(state, this.describeKey); break;
      case 'control-surfaces': rows = surfaces(state, provider); break;
      case 'flight': rows = flight(state); break;
      case 'simhub': rows = [readOnly(state)]; break;
    }
    for (const row of rows) if (row.actions.length) row.target = this.alias(client, source, row.identity);
    const items = rows.map(({ display, actions, target }) => ({ ...display, actions, ...(target && { target }) }));
    return { source, status: rows.length ? 'ready' : 'empty', rows, items };
  }
  checkPending() {
    super.checkPending();
    if (this.pending && !this.visible(this.pending.source)) this.finish(this.pending, 'cancelled');
  }
  async apply(source, row, action, current) {
    check(current() && action === 'invoke' && row.payload);
    const provider = this.providers[source];
    const payload = row.payload;
    let result = await provider.change(payload, current);
    if (source === 'home-assistant' && result?.challenge) {
      check(current());
      result = await provider.change({ ...payload, confirmation: result.challenge }, current);
    } else if (source === 'desk-lighting') {
      check(current() && result?.token && !result.workspace && !result.channels
        && JSON.stringify(result.devices) === JSON.stringify(row.display.devices));
      result = await provider.change({ ...payload, action: 'apply', token: result.token }, current);
    }
    check(result?.ok && !result.cancelled);
    return ['submixes', 'flight'].includes(source) ? { confirmed: true } : { ok: true };
  }
}
module.exports = { Integrations, viewSpec, actionSpec };
