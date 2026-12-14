'use strict';

// Windows x64 SimConnect client. Only the simulator's user object is addressed.
const { setTimeout: delay } = require('node:timers/promises');
const { randomUUID } = require('node:crypto');
const variables = [
  ['autopilot', 'AUTOPILOT MASTER'], ['gear', 'GEAR HANDLE POSITION'],
  ['flaps', 'FLAPS HANDLE INDEX', 'Number'], ['positions', 'FLAPS NUM HANDLE POSITIONS', 'Number'],
  ['landing', 'LIGHT LANDING'], ['ground', 'SIM ON GROUND'], ['retractable', 'IS GEAR RETRACTABLE'],
  ['hasAutopilot', 'AUTOPILOT AVAILABLE'],
];
const events = ['AP_MASTER', 'GEAR_UP', 'GEAR_DOWN', 'FLAPS_INCR', 'FLAPS_DECR', 'LANDING_LIGHTS_SET'];
const fields = variables.map(v => v[0]);

function choices(s) {
  const commands = [];
  if (s.hasAutopilot) commands.push('autopilot');
  if (s.retractable && (!s.gear || !s.ground)) commands.push('gear');
  if (s.flaps > 0) commands.push('less');
  if (s.flaps < s.positions) commands.push('more');
  commands.push('landing');
  return commands;
}

function operation(s, action) {
  if (!choices(s).includes(action)) throw Error('Unavailable simulator action');
  switch (action) {
    case 'autopilot': return [1, 0, 'autopilot', !s.autopilot];
    case 'gear': return [s.gear ? 2 : 3, 0, 'gear', !s.gear];
    case 'more': return [4, 0, 'flaps', s.flaps + 1];
    case 'less': return [5, 0, 'flaps', s.flaps - 1];
    case 'landing': return [6, Number(!s.landing), 'landing', !s.landing];
  }
}

function open(file) {
  const koffi = require('koffi');
  const dll = koffi.load(file);
  const api = (name, args) => dll.func('int32_t __stdcall SimConnect_' + name + '(' + args + ')');
  const connect = api('Open', '_Out_ void **, const char *, void *, uint32_t, void *, uint32_t');
  const close = api('Close', 'void *');
  const add = api('AddToDataDefinition', 'void *, uint32_t, const char *, const char *, int32_t, float, uint32_t');
  const map = api('MapClientEventToSimEvent', 'void *, uint32_t, const char *');
  const request = api('RequestDataOnSimObject', 'void *, uint32_t, uint32_t, uint32_t, int32_t, uint32_t, uint32_t, uint32_t, uint32_t');
  const dispatch = api('GetNextDispatch', 'void *, _Out_ void **, _Out_ uint32_t *');
  const transmit = api('TransmitClientEvent', 'void *, uint32_t, uint32_t, uint32_t, uint32_t, uint32_t');
  const check = code => { if (code < 0) throw Error('Simulator unavailable'); };
  const out = [null];
  check(connect(out, 'Lastra', null, 0, null, 0xffffffff));
  const handle = out[0];
  if (!handle) throw Error('Simulator unavailable');
  const session = randomUUID();
  let sequence = 0;
  try {
    for (const [, name, units = 'Bool'] of variables) check(add(handle, 1, name, units, 1, 0, 0xffffffff));
    events.forEach((event, i) => check(map(handle, i + 1, event)));
  } catch (error) { close(handle); throw error; }

  async function sample() {
    const id = ++sequence;
    check(request(handle, id, 1, 0, 1, 0, 0, 0, 0));
    const deadline = performance.now() + 700;
    const message = [null], size = [0];
    while (performance.now() < deadline) {
      if (dispatch(handle, message, size) < 0) { await delay(12); continue; }
      if (!message[0] || size[0] < 12) throw Error('Short simulator header');
      const header = koffi.decode(message[0], 'uint32_t', 3);
      if (header[2] === 1 || header[2] === 3) throw Error('Disconnected');
      if (header[2] !== 8) { await delay(4); continue; }
      const words = 10 + fields.length;
      if (size[0] < 4 * words || header[0] < 4 * words) throw Error('Short aircraft state');
      const data = koffi.decode(message[0], 'int32_t', words);
      if (data[3] !== id || data[5] !== 1 || data[9] !== fields.length) continue;
      const state = Object.fromEntries(variables.map(([field,, unit], i) => [field, unit ? data[10 + i] : Boolean(data[10 + i])]));
      if (state.flaps < 0 || state.positions < state.flaps || state.positions > 64) throw Error('Invalid flap state');
      return { ...state, revision: session + '-' + fields.map(key => Number(state[key])).join('.') };
    }
    throw Error('No current simulator state');
  }

  return { sample, close: () => close(handle), async change(action, revision, authorize = () => true) {
    const s = await sample();
    if (s.revision !== revision || !choices(s).includes(action)) return { confirmed: false, state: s };
    const [event, value, field, expected] = operation(s, action);
    if (!await authorize()) return { confirmed: false, state: s };
    check(transmit(handle, 0, event, value, 1, 16));
    let state;
    for (let attempt = 0; attempt < 4; attempt++) {
      await delay(70);
      state = await sample();
      if (state[field] === expected) return { confirmed: true, state };
    }
    return { confirmed: false, state };
  } };
}

module.exports = { open, choices, operation };
