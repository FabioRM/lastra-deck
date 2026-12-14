'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { setImmediate: tick } = require('node:timers/promises');
const { Integrations, viewSpec, actionSpec } = require('../src/main/mcp-integrations');

const home = () => ({ status: 'ready', revision: 'connection', config: 'private-config', rows: [
  { id: 'light.hidden', name: 'Desk', domain: 'light', available: true, revision: 'state', state: 'on', room: 'Study',
    controls: [{ id: 'off', label: 'Turn off' }] },
  { id: 'switch.hidden', name: 'Display', domain: 'switch', available: false, state: 'offline', controls: [] },
] });
function setup(source, sample, change) {
  const effects = [], approvals = [];
  const ctx = { visible: true, authorized: true, sample, accepts: true, supported: true, reads: 0 };
  const provider = {
    snapshot() { ctx.reads++; return ctx.sample; },
    available: () => ctx.supported,
    active: new Map([['Mixer', { config: { channel: 3, input: 'private-port' } }]]),
    async change(payload, allowed) {
      assert.ok(allowed());
      effects.push(payload);
      return change?.(payload) ?? { ok: true };
    },
  };
  const service = new Integrations({
    providers: { [source]: provider }, canReview: () => true, visible: () => ctx.visible,
    approve: async review => { approvals.push(review); return ctx.accepts; },
    describeKey: () => ({ shortcut: 'Ctrl+1' }), history: { run: async () => ({}) },
  });
  const owner = { id: 'owner', profile: 'work' };
  const authorized = () => ctx.authorized;
  const read = (view = source, client = owner) => service.read(viewSpec.parameters({ source: view }), client, authorized);
  const call = (params, client = owner) => service.change(actionSpec.parameters(params), client, authorized);
  const run = async target => {
    const params = { command: 'request', source, action: 'invoke', target, idempotencyKey: 'fixture-key' };
    const { request } = call(params);
    await tick();
    assert.equal(call(params).request, request);
    assert.throws(() => call({ command: 'status', request }, { ...owner, id: 'other' }));
    return call({ command: 'status', request }).status;
  };
  return { ctx, service, approvals, effects, read, run, call };
}

test('discovery never opens devices and missing and hidden integrations refuse reads', async () => {
  const { ctx, read } = setup('flight', { status: 'offline' });
  ctx.supported = false;
  assert.ok((await read('catalog')).items.every(row => row.status === 'unsupported'));
  ctx.supported = true;
  ctx.visible = false;
  assert.equal((await read()).status, 'hidden');
  assert.equal(ctx.reads, 0);
  ctx.visible = true;
  assert.equal((await read()).status, 'offline');
  await assert.rejects(read('flight', { project: {} }));
  assert.throws(() => viewSpec.parameters({ source: 'other' }));
});

test('Home Assistant controls keep local confirmation, require an exact target and never publish credentials', async () => {
  const { effects, approvals, read, run } = setup('home-assistant', home(),
    p => p.confirmation ? { ok: true } : { challenge: 'nonce' });
  const result = await read();
  assert.equal(result.items[1].target, undefined);
  assert.doesNotMatch(JSON.stringify(result), /hidden|private|nonce/);
  const target = result.items[0].target;
  assert.notEqual((await read('home-assistant', { id: 'other', profile: 'work' })).items[0].target, target);
  assert.equal(await run(target), 'accepted');
  assert.equal(effects.length, 2);
  assert.equal(effects[1].confirmation, 'nonce');
  assert.equal(approvals.length, 1);
  assert.equal(approvals[0].details[1].value.entity, 'light.hidden');
});

test('revocation, view change, refusal and changed light revisions suppress all writes', async () => {
  for (const reason of ['visible', 'authorized', 'revision', 'refuse']) {
    const f = setup('local-lights', home());
    const { target } = (await f.read()).items[0];
    f.service.approve = async () => {
      if (reason === 'revision') f.ctx.sample.rows[0].revision = 'updated';
      else f.ctx[reason] = false;
      return reason !== 'refuse';
    };
    f.call({ command: 'request', source: 'local-lights', target, action: 'invoke', idempotencyKey: 'fixture-2' });
    await tick();
    assert.deepEqual(f.effects, []);
    assert.equal(f.service.pending, null);
  }
});

test('OpenRGB excludes workspace and audio effects and verifies actual devices after approval', async () => {
  const preset = { name: 'Movie', color: '#ffffff', devices: ['Panel'] };
  for (const replaced of [true, false]) {
    const f = setup('desk-lighting', { status: 'ready', revision: 'config', devices: [{ name: 'Panel', direct: true }],
      presets: [preset, { ...preset, audio: 'work' }, { ...preset, workspace: 'folder' }] },
    p => p.action === 'review' ? { token: 'token', devices: [replaced ? 'Other' : 'Panel'] } : { ok: true });
    const [item, audio, workspace] = (await f.read()).items;
    assert.deepEqual([audio.actions, workspace.actions], [[], []]);
    assert.equal(await f.run(item.target), replaced ? 'unconfirmed' : 'accepted');
    assert.equal(f.effects.length, replaced ? 1 : 2);
  }
});

test('surface, creative, submix, flight and Companion operations rebuild provider payloads internally', async () => {
  for (const [source, state, expected, targetIndex = 0] of [
    ['control-surfaces', { items: [{ name: 'Mixer', status: 'ready', fader: true, kind: 'midi', value: 64 }] },
      { name: 'Mixer', value: 127 }, 4],
    ['creative', { token: 'private', app: 'Editor', tools: [{ name: 'Timeline', down: 'left', up: 'right', enabled: true }],
      groups: [] }, { action: 'step', token: 'private', index: 0, delta: -1 }],
    ['submixes', { revision: 'private', mixes: [{ id: 'A1', mute: false, strips: [{ index: 2, routed: false }] }] },
      { action: 'route', mix: 'A1', revision: 'private', index: 2 }, 1],
    ['flight', { state: { revision: 'private', gear: true }, actions: ['gear'] }, { action: 'gear', revision: 'private' }],
    ['bitfocus', { session: 'private', host: '10.0.0.8', keys: [{ text: 'Preview', revision: 3 }] },
      { session: 'private', key: 0, revision: 3, action: 'tap' }],
  ]) {
    const f = setup(source, { status: 'ready', ...state });
    const { items } = await f.read();
    assert.doesNotMatch(JSON.stringify(items), /private|10\.0\.0\.8|Ctrl/);
    const status = await f.run(items[targetIndex].target);
    assert.equal(status, ['flight', 'submixes'].includes(source) ? 'confirmed' : 'accepted');
    assert.deepEqual(f.effects, [expected]);
  }
  const f = setup('simhub', { status: 'ready', rpm: 4000 });
  assert.deepEqual((await f.read()).items[0].actions, []);
});
