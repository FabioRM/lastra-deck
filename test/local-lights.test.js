'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { tempDir } = require('./helpers/temp-dir');
const { LocalLights, normalize } = require('../src/main/local-lights');
const wire = require('../src/main/light-transport');
const { send, observe } = require('../src/main/light-protocols');
const { describe } = require('../src/main/app-view-home-assistant');
const { deckRequestAllowed } = require('../src/main/deck-view-only');

const device = { id: 'light.desk', kind: 'wled', enabled: true, host: '192.168.10.20', name: 'Desk', room: 'Study', control: true };
const wled = { on: true, bri: 64, mainseg: 2, seg: [{ id: 2, col: [[10,20,30,0]] }] };
const config = (...devices) => ({ version: 1, devices, discover: ['wled'] });

function setup(t, initial = device) {
  const file = path.join(tempDir(t), 'local-lights.json');
  const save = d => fs.writeFileSync(file, JSON.stringify(config(d)));
  save(initial);
  const calls = [];
  const state = { visible: true, control: true, read: wled };
  const storage = { isAsyncEncryptionAvailable: async () => true,
    encryptStringAsync: async text => Buffer.from(text).reverse(),
    decryptStringAsync: async data => ({ result: data.reverse().toString() }) };
  const panel = new LocalLights(file, { storage, canRead: () => state.visible, canWrite: () => state.control, wire: {
    request: async (_, url, method, data) => {
      calls.push({ url, method, data });
      if (url === '/api') return [{ success: { username: 'secret-user' } }];
      if (url === '/api/v1/new') return { auth_token: 'secret-user' };
      return method === 'GET' ? state.read : { success: true };
    },
    search: async kind => { calls.push(kind); return [{ host: '192.168.10.100' }]; },
  } });
  return { panel, calls, state, save };
}

test('discovery and providers stay off until selected, only private addresses are accepted', async t => {
  for (const host of ['127.0.0.1','169.254.1.2','10.1.2.255','172.32.0.1','192.0.2.1','lamp.local','10.0.0.1/path','::1']) {
    assert.throws(() => normalize(config({ ...device, host })));
  }
  for (const bad of [{ kind: 'hue' }, { kind: 'lifx' }, { enabled: 'yes' }, { white: [3500,2100] }]) {
    assert.throws(() => normalize(config({ ...device, ...bad })));
  }
  const { panel, calls } = setup(t, { ...device, enabled: false });
  const result = await panel.snapshot();
  assert.equal(result.status, 'setup');
  assert.equal(calls.length, 0);
  await assert.rejects(panel.change({ action: 'discover', config: result.config, kind: 'hue' }));
  assert.equal(calls.length, 0);
  await panel.change({ action: 'discover', config: result.config, kind: 'wled' });
  assert.equal((await panel.snapshot()).found[0].host, '192.168.10.100');
  assert.deepEqual(calls, ['wled']);
  for (const action of ['pair','control','discover','stop']) {
    assert.equal(deckRequestAllowed('app-views:change', { type: 'provider', viewId: 'local-lights', action }), action === 'stop');
  }
});

test('reuse the light controls after fresh validation, reject stale revisions, replaced devices and hidden windows', async t => {
  const { panel, state, calls, save } = setup(t);
  const result = await panel.snapshot();
  const [row] = result.rows;
  assert.ok(row.controls.some(c => c.id === 'red'));
  const press = () => panel.change({ action: 'control', id: row.id, control: 'red', revision: row.revision, config: result.config });
  await press();
  assert.deepEqual(calls.at(-1).data, { on: true, seg: [{ id: 2, on: true, col: [[255,32,12]] }] });
  state.read = { ...wled, bri: 10 };
  await assert.rejects(press());
  state.read = wled;
  state.control = false;
  await assert.rejects(press());
  state.control = true;
  save({ ...device, host: '10.0.2.4' });
  await assert.rejects(press());
  save(device);
  state.visible = false;
  await assert.rejects(press());
  assert.equal(calls.filter(item => item.method === 'POST').length, 1);
});

for (const kind of ['hue','nanoleaf']) test(kind + ' pairs on request, binds protected credentials to one host and forgets them', async t => {
  const target = { ...device, kind, ...(kind === 'hue' && { light: 1, fingerprint: Array(32).fill('AA').join(':') }) };
  const { panel, state, calls, save } = setup(t, target);
  state.read = kind === 'hue' ? { state: { on: true, bri: 120, hue: 30, sat: 40 } }
    : { on: { value: true }, brightness: { value: 10 }, hue: { value: 15 }, sat: { value: 30 } };
  const before = await panel.snapshot();
  assert.equal(before.rows[0].pair, 'pair');
  assert.equal(calls.length, 0);
  const pair = { action: 'pair', id: device.id, config: before.config, binding: before.rows[0].binding };
  await panel.change(pair);
  await assert.rejects(panel.change(pair));
  const view = await panel.snapshot();
  assert.doesNotMatch(JSON.stringify(view), /secret-user/);
  assert.doesNotMatch(fs.readFileSync(panel.authFile, 'utf8'), /secret-user/);
  assert.equal(view.rows[0].available, true);
  assert.equal(view.rows[0].pair, 'forget');
  assert.equal(calls.length, 2);
  save({ ...target, host: '10.10.1.2' });
  assert.equal((await panel.snapshot()).rows[0].pair, 'pair');
  assert.equal(calls.length, 2);
  save(target);
  await panel.change({ ...pair, action: 'forget', binding: view.rows[0].binding });
  assert.equal((await panel.snapshot()).rows[0].pair, 'pair');
});

test('brightness, white and RGB use the six native message formats', async () => {
  const signal = new AbortController().signal;
  for (const kind of ['hue','nanoleaf','yeelight','lifx','govee','wled']) {
    const d = { ...device, kind, light: 1, white: kind === 'wled' ? undefined : [2700,6000] };
    const calls = [];
    const fixture = {
      request: async (_, url, method, data) => {
        if (method === 'GET') return kind === 'hue' ? { state: { on: true, hue: 42, bri: 100 } } :
          kind === 'wled' ? wled : { on: { value: true }, brightness: { value: 50 }, hue: {}, sat: {} };
        calls.push(data);
        return kind === 'hue' ? [{ success: true }] : { success: true };
      },
      yeelight: async (_, method, data) => {
        if (method === 'get_prop') return ['on','50','1','255','3000'];
        calls.push({ method, data }); return ['ok'];
      },
      govee: async (_, cmd, data) => {
        if (cmd === 'devStatus') return { onOff: 1, brightness: 30, color: { r: 0, g: 0, b: 255 } };
        calls.push({ cmd, data });
      },
      lifx: async (_, type, body) => {
        if (type !== 101) return calls.push({ type, body });
        const status = Buffer.alloc(52);
        status.writeUInt16LE(65535, 10);
        status.writeUInt16LE(3500, 6);
        return status;
      },
    };
    const { state, raw } = await observe(d, 'test-user', signal, fixture);
    const { commands } = describe(d, raw);
    for (const id of ['level-50','green',...(kind === 'wled' ? [] : ['k-2700']),'off']) {
      await send(d, 'test-user', state, commands.find(c => c.id === id), signal, () => true, fixture);
    }
    if (kind === 'hue') assert.equal(calls[2].ct, 370);
    if (kind === 'nanoleaf') assert.equal(calls[0].brightness.value, 50);
    if (kind === 'govee') assert.deepEqual(calls.map(c => c.cmd), ['brightness','colorwc','colorwc','turn']);
    if (kind === 'yeelight') assert.deepEqual(calls.map(c => c.method), ['set_bright','set_rgb','set_ct_abx','set_power']);
    if (kind === 'wled') assert.deepEqual(calls[0], { on: true, bri: 128 });
    if (kind === 'lifx') {
      assert.equal(calls[0].body.readUInt16LE(5), 128 * 257);
      assert.equal(calls[2].body.readUInt16LE(7), 2700);
      assert.equal(calls[3].type, 117);
    }
  }
});

test('LIFX filters replies by serial and sequence and Yeelight reads fragmented responses on loopback', async t => {
  const host = '127.0.0.1';
  const udp = require('node:dgram').createSocket('udp4');
  await new Promise(resolve => udp.bind(0, host, resolve));
  t.after(() => udp.close());
  udp.on('message', (message, peer) => {
    const reply = Buffer.concat([message, Buffer.alloc(52)]);
    reply.writeUInt16LE(reply.length);
    reply.writeUInt16LE(107, 32);
    const stale = Buffer.from(reply);
    stale[23] ^= 1;
    const other = Buffer.from(reply);
    other[8] ^= 1;
    reply.writeUInt16LE(65535, 46);
    for (const packet of [stale, other, reply]) udp.send(packet, peer.port, peer.address);
  });
  const signal = new AbortController().signal;
  const bytes = await wire.lifx({ host, serial: 'd073d5012345' }, 101, undefined, signal, udp.address().port);
  assert.equal(bytes.readUInt16LE(10), 65535);
  const server = require('node:net').createServer(socket => socket.once('data', line => {
    const { id } = JSON.parse(line);
    socket.write('{"method":"props"}\r\n{"id":');
    setImmediate(() => socket.end(id + ',"result":["on"]}\r\n'));
  }));
  await new Promise(resolve => server.listen(0, host, resolve));
  t.after(() => server.close());
  assert.deepEqual(await wire.yeelight({ host }, 'get_prop', ['power'], signal, server.address().port), ['on']);
});

test('Hue verifies the TLS pin before sending the token path', { skip: process.platform !== 'win32' }, async t => {
  const host = '127.0.0.1';
  const pair = await require('../src/main/companion-certificate').generate(host);
  const fingerprint = new (require('node:crypto').X509Certificate)(Buffer.from(pair.cert, 'base64')).fingerprint256;
  const paths = [];
  const server = require('node:https').createServer({ pfx: Buffer.from(pair.pfx, 'base64') }, (req, res) => {
    paths.push(req.url);
    res.end('{"state":{"on":true}}');
  });
  await new Promise(resolve => server.listen(0, host, resolve));
  t.after(() => server.close());
  const get = pin => wire.request({ kind: 'hue', host, fingerprint: pin }, '/api/fixture/lights/1', 'GET',
    undefined, new AbortController().signal, server.address().port);
  await assert.rejects(get('wrong'));
  assert.deepEqual(paths, []);
  assert.equal((await get(fingerprint)).state.on, true);
  assert.deepEqual(paths, ['/api/fixture/lights/1']);
});

test('discovery frames reject unrelated responses and LIFX uses explicit targets outside discovery', () => {
  const query = wire.discovery('lifx');
  const response = Buffer.concat([query.packet, Buffer.alloc(5)]);
  response.writeUInt16LE(3, 32);
  Buffer.from('d073d5012345', 'hex').copy(response, 8);
  assert.equal(query.accept(response).serial, 'd073d5012345');
  const command = wire.lifxPacket(117, 'd073d5012345', Buffer.alloc(6));
  assert.equal(command.readUInt16LE(2), 0x1400);
  assert.equal(command[22], 2);
  assert.equal(command.subarray(8, 14).toString('hex'), 'd073d5012345');
  assert.equal(wire.discovery('govee').bind, 4002);
  assert.equal(wire.discovery('yeelight').port, 1982);
  for (const kind of ['wled','hue','nanoleaf']) {
    const mdns = wire.discovery(kind);
    assert.ok(!mdns.accept(mdns.packet));
    const reply = Buffer.from(mdns.packet);
    reply[2] = 128;
    assert.ok(mdns.accept(reply));
  }
});
