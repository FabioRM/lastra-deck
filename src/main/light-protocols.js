'use strict';

const transport = require('./light-transport');

function hsv([r, g, b]) {
  const max = Math.max(r, g, b), delta = max - Math.min(r, g, b);
  const component = max === r ? (g - b) : max === g ? (b - r) : (r - g);
  const sector = max === r ? 0 : max === g ? 2 : 4;
  return { hue: delta ? Math.round((sector + component / delta + 6) % 6 * 60) % 360 : 0,
    sat: max ? Math.round(delta * 100 / max) : 0 };
}
const percent = value => Math.max(1, Math.round(value * 100 / 255));
const byte = value => Math.round(value * 255 / 100);
const word = (value, max) => Math.round(value * 65535 / max);
const validToken = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{8,128}$/.test(value);

async function pair(device, signal, wire = transport) {
  let token;
  if (device.kind === 'hue') {
    const reply = await wire.request(device, '/api', 'POST', { devicetype: 'Lastra#deck' }, signal);
    token = reply[0]?.success?.username;
  } else if (device.kind === 'nanoleaf') {
    token = (await wire.request(device, '/api/v1/new', 'POST', undefined, signal)).auth_token;
  }
  if (!validToken(token)) throw Error('Press the pairing button and retry.');
  return token;
}

async function observe(device, token, signal, wire = transport) {
  const get = path => wire.request(device, path, 'GET', undefined, signal);
  const { kind } = device;
  if (['hue', 'nanoleaf'].includes(kind) && !validToken(token)) throw Error('Pair this light.');
  let state;
  if (kind === 'hue') {
    const { state: s } = await get('/api/' + token + '/lights/' + device.light);
    if (!s || s.reachable === false) throw Error();
    state = { on: s.on, brightness: s.bri, hue: s.hue, sat: s.sat, rgb: Number.isInteger(s.hue), kelvin: s.ct && Math.round(1000000 / s.ct) };
  } else if (kind === 'nanoleaf') {
    const s = await get('/api/v1/' + token + '/state');
    state = { on: s.on.value, brightness: byte(s.brightness.value), hue: s.hue?.value,
      sat: s.sat?.value, rgb: Boolean(s.hue && s.sat), kelvin: s.colorMode === 'ct' && s.ct?.value };
  } else if (kind === 'wled') {
    const s = await get('/json/state');
    const segment = s.seg?.find(item => item.id === (s.mainseg ?? 0));
    state = { on: s.on, brightness: s.bri, segment: segment?.id, rgb: Boolean(segment), color: segment?.col?.[0]?.slice(0, 3) };
  } else if (kind === 'govee') {
    const s = await wire.govee(device, 'devStatus', {}, signal);
    const color = s.color && [s.color.r, s.color.g, s.color.b];
    state = { on: [false, true][s.onOff], brightness: byte(s.brightness), rgb: Boolean(color),
      color: s.colorTemInKelvin ? undefined : color, kelvin: s.colorTemInKelvin || undefined };
  } else if (kind === 'yeelight') {
    const [power, bright, mode, color, ct] = await wire.yeelight(device, 'get_prop', ['power','bright','color_mode','rgb','ct'], signal);
    state = { on: power === 'on' ? true : power === 'off' ? false : undefined, brightness: byte(Number(bright)),
      rgb: Boolean(color), color: mode === '1' ? [color >> 16 & 255, color >> 8 & 255, color & 255] : undefined,
      kelvin: mode === '2' && Number(ct) };
  } else if (kind === 'lifx') {
    const s = await wire.lifx(device, 101, undefined, signal);
    const hsbk = s.subarray(0, 8);
    state = { on: s.readUInt16LE(10) > 0, brightness: Math.round(s.readUInt16LE(4) / 257),
      hsbk, rgb: true, kelvin: !s.readUInt16LE(2) && s.readUInt16LE(6) };
  }
  if (typeof state?.on !== 'boolean') throw Error('Missing power state');
  const modes = [];
  if (Number.isInteger(state.brightness) && state.brightness >= 0 && state.brightness <= 255) modes.push('brightness');
  else state.brightness = undefined;
  if (state.rgb && device.color !== false) modes.push('rgb');
  if (device.white) modes.push('color_temp');
  const attributes = { brightness: state.brightness, rgb_color: state.color,
    color_temp_kelvin: state.kelvin || undefined, supported_color_modes: modes,
    min_color_temp_kelvin: device.white?.[0], max_color_temp_kelvin: device.white?.[1] };
  return { state, raw: { entity_id: device.id, state: state.on ? 'on' : 'off', attributes } };
}

async function send(device, token, state, command, signal, guard, wire = transport) {
  const { kind } = device;
  const on = command.service === 'turn_on';
  const { brightness, rgb_color: rgb, color_temp_kelvin: k } = command.data;
  const { hue, sat } = rgb ? hsv(rgb) : {};
  const level = brightness && percent(brightness);
  const put = (path, data) => wire.request(device, path, 'PUT', data, signal);
  const check = () => { if (!guard() || signal.aborted) throw Error('Device changed'); };
  check();
  if (kind === 'hue') {
    const result = await put('/api/' + token + '/lights/' + device.light + '/state', { on,
      ...(brightness && { bri: Math.min(254, brightness) }), ...(k && { ct: Math.round(1000000 / k) }),
      ...(rgb && { hue: word(hue, 360), sat: Math.round(sat * 2.54) }) });
    if (!Array.isArray(result) || !result.length || result.some(item => !item.success)) throw Error();
  } else if (kind === 'nanoleaf') {
    await put('/api/v1/' + token + '/state', { on: { value: on }, ...(level && { brightness: { value: level } }),
      ...(rgb && { hue: { value: hue }, sat: { value: sat } }), ...(k && { ct: { value: k } }) });
  } else if (kind === 'wled') {
    const reply = await wire.request(device, '/json/state', 'POST', { on, ...(brightness && { bri: brightness }),
      ...(rgb && { seg: [{ id: state.segment, on: true, col: [rgb] }] }) }, signal);
    if (reply.success !== true && reply.on !== on) throw Error();
  } else if (kind === 'govee') {
    const set = (cmd, value) => { check(); return wire.govee(device, cmd, value, signal); };
    if (state.on !== on) await set('turn', { value: Number(on) });
    if (level) await set('brightness', { value: level });
    if (rgb || k) {
      const [r, g, b] = rgb ?? [0, 0, 0];
      await set('colorwc', { color: { r, g, b }, colorTemInKelvin: k ?? 0 });
    }
  } else if (kind === 'yeelight') {
    const set = async (method, value) => {
      check();
      if ((await wire.yeelight(device, method, [value, 'sudden', 0], signal))[0] !== 'ok') throw Error();
    };
    if (state.on !== on) await set('set_power', on ? 'on' : 'off');
    if (level) await set('set_bright', level);
    if (rgb) await set('set_rgb', rgb[0] * 65536 + rgb[1] * 256 + rgb[2]);
    if (k) await set('set_ct_abx', k);
  } else if (kind === 'lifx') {
    if (brightness || rgb || k) {
      const payload = Buffer.alloc(13);
      state.hsbk.copy(payload, 1);
      if (brightness) payload.writeUInt16LE(brightness * 257, 5);
      if (rgb) { payload.writeUInt16LE(word(hue, 360), 1); payload.writeUInt16LE(word(sat, 100), 3); }
      if (k) { payload.writeUInt16LE(0, 3); payload.writeUInt16LE(k, 7); }
      await wire.lifx(device, 102, payload, signal);
    }
    if (state.on !== on) {
      check();
      const payload = Buffer.alloc(6);
      payload.writeUInt16LE(on ? 65535 : 0);
      await wire.lifx(device, 117, payload, signal);
    }
  }
}

module.exports = { observe, send, pair, validToken };
