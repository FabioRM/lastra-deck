'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { HomeAssistantView, normalizeHome, describe } = require('../src/main/app-view-home-assistant');
const { deckRequestAllowed } = require('../src/main/deck-view-only');

const lamp = { id: 'light.desk', room: 'Study', control: true, favourite: true };
const plug = { id: 'switch.plug', room: 'Study', control: true, confirm: false };
const sensor = { id: 'sensor.room', room: 'Study' };
const initial = { version: 1, url: 'https://ha.example.org', entities: [lamp, plug, sensor] };
const reading = (entity, state, attributes = {}) => ({ entity_id: entity.id, state, attributes });
const control = (row, control) => ({ action: 'control', id: row.id, control, revision: row.revision });

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lastra-home-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir,'ha.json');
  const save = data => fs.writeFileSync(file, JSON.stringify(data));
  save(initial);
  const state = { now: 1, visible: true, write: true, calls: [], opened: [], posts: [], before: null, key: 'secret-token' };
  const samples = {
    [lamp.id]: reading(lamp, 'on', { friendly_name: 'Desk lamp', supported_color_modes: ['rgb','color_temp'],
      min_color_temp_kelvin: 2000, max_color_temp_kelvin: 6000, brightness: 128 }),
    [plug.id]: reading(plug, 'off'),
  };
  const view = new HomeAssistantView(file, {
    canRead: () => state.visible, canWrite: () => state.write, openExternal: url => state.opened.push(url),
    token: () => state.key, openConfig: () => ({ ok: true }), now: () => state.now,
    fetcher: async (url, opts) => {
      state.calls.push({ url, opts });
      if (opts.method === 'POST') {
        state.posts.push([url, JSON.parse(opts.body)]);
        return new Response('[]', { status: state.reject ? 500 : 200 });
      }
      const sample = samples[url.split('/').pop()];
      await state.before?.();
      return sample ? Response.json(sample) : new Response('secret-token', { status: 401 });
    },
  });
  return { view, state, samples, save };
}

test('Home Assistant only accepts a declared origin and explicit device permissions', () => {
  for (const url of ['http://lan/', 'https://user:pass@home/', 'file:///home', 'https://home/api', 'https://home/?token=a']) {
    assert.throws(() => normalizeHome({ ...initial, url }));
  }
  assert.ok(normalizeHome({ ...initial, url: 'http://127.0.0.1:8123' }));
  assert.throws(() => normalizeHome({ ...initial, dashboard: '//elsewhere' }));
  assert.throws(() => normalizeHome({ ...initial, token: 'bad' }));
  for (const entities of [[lamp,lamp], [{ ...lamp, id: 'lock.a' }], [{ ...sensor, control: true }], [{ ...lamp, confirm: 'false' }]]) {
    assert.throws(() => normalizeHome({ ...initial, entities }));
  }
  for (const action of ['control','configure','dashboard','stop']) {
    assert.equal(deckRequestAllowed('app-views:change', { type:'provider', viewId:'home-assistant', action }), action === 'stop');
  }
});

test('visible reads share a bounded cache and expose device summaries without tokens or API URLs', async t => {
  const { view, state } = setup(t);
  const [a,b] = await Promise.all([view.snapshot(), view.snapshot()]);
  assert.deepEqual(a,b);
  assert.deepEqual(await view.snapshot(),a);
  assert.equal(state.calls.length,3);
  assert.ok(state.calls.every(({ opts }) => opts.redirect === 'error' && opts.headers.Authorization === 'Bearer secret-token'));
  assert.doesNotMatch(JSON.stringify(a), /secret-token|ha\.example|turn_on/);
  assert.equal(a.rows[0].name, 'Desk lamp');
  assert.equal(a.rows[0].favourite,true);
  assert.deepEqual(a.rows[0].details,['50%']);
  assert.equal(a.rows[2].available,false);
  await view.change({ action:'dashboard', revision:a.revision });
  assert.deepEqual(state.opened,['https://ha.example.org/lovelace']);
  state.visible=false;
  assert.equal((await view.snapshot()).status,'unavailable');
  assert.equal(state.calls.length,3);
});

test('a command requires the right one-shot confirmation, then reads actual state without assuming success', async t => {
  const { view, state, samples } = setup(t);
  const request = control((await view.snapshot()).rows[0], 'k-4000');
  await assert.rejects(view.change({ ...request, confirmation:'fake' }));
  const { challenge } = await view.change(request);
  assert.equal(state.posts.length, 0);
  await assert.rejects(view.change({ ...request, control:'off', confirmation:challenge }));
  const confirmation = (await view.change(request)).challenge;
  const result = await view.change({ ...request, confirmation, url: 'https://bad/', body: { entity_id:'all' } });
  assert.equal(result.sent,true);
  assert.deepEqual(state.posts, [['https://ha.example.org/api/services/light/turn_on', { entity_id:lamp.id, color_temp_kelvin:4000 }]]);
  samples[lamp.id].state = 'off';
  assert.equal((await view.snapshot()).rows[0].state,'off');
  await assert.rejects(view.change({ ...request, confirmation }));
  assert.equal(state.posts.length,1);
});

test('expired, cancelled or stale approvals cannot command a different state or connection', async t => {
  const { view, state, samples, save } = setup(t);
  const request = control((await view.snapshot()).rows[0], 'red');
  const approve = async () => ({ ...request, confirmation: (await view.change(request)).challenge });
  const expired = await approve();
  state.now += 13000;
  await assert.rejects(view.change(expired));
  const cancelled = await approve();
  await view.change({action:'cancel'});
  await assert.rejects(view.change(cancelled));
  const stale = await approve();
  samples[lamp.id].attributes.supported_color_modes = ['brightness'];
  await assert.rejects(view.change(stale));
  const row = (await view.snapshot()).rows[0];
  const changed = control(row, 'level-25');
  const confirmation = (await view.change(changed)).challenge;
  save({ ...initial, url:'https://replacement.example.org' });
  await assert.rejects(view.change({ ...changed, confirmation }));
  assert.equal(state.posts.length,0);
});

test('stop, view-only or a new connection during the preflight blocks the write', async t => {
  for (const change of ['stop','readonly','token']) {
    const {view,state} = setup(t);
    const request = control((await view.snapshot()).rows[1], 'on');
    state.before = () => {
      if (change === 'stop') view.stop();
      if (change === 'readonly') state.write = false;
      if (change === 'token') state.key = 'changed';
    };
    await assert.rejects(view.change(request));
    assert.equal(state.posts.length,0);
  }
});

test('a rejected service call is never retried and a hidden view forgets pending results', async t => {
  const { view, state } = setup(t);
  const request = control((await view.snapshot()).rows[1], 'on');
  state.reject = true;
  await assert.rejects(view.change(request), /outcome unknown/);
  assert.equal(state.posts.length,1);
  state.before = () => view.stop();
  assert.equal((await view.snapshot()).status, 'unavailable');
  await assert.rejects(view.change(request));
});

test('climate, sensor, scene, light and blind controls follow device capabilities', () => {
  const row = (id, state, attrs, control = true) => describe({id,control}, reading({id}, state, attrs)).row;
  const climate = row('climate.study', 'heat', {current_temperature:20,temperature:22,hvac_action:'heating'}, false);
  assert.deepEqual(climate.details, ['Current 20°','Target 22°','heating']);
  assert.equal(climate.state,'heat');
  assert.equal(row('sensor.temp','0',{unit_of_measurement:'°C'},false).state,'0 °C');
  assert.equal(row('scene.study','unknown',{}).controls[0].id,'activate');
  assert.equal(row('light.lamp','on',{supported_color_modes:['onoff']}).controls.length,1);
  assert.equal(row('switch.read','on',{},false).controls.length,0);
  assert.equal(row('cover.garage','open',{device_class:'garage',supported_features:11}).controls.length,0);
  assert.deepEqual(row('cover.study','closed',{device_class:'blind',supported_features:11}).controls.map(c=>c.id),['open','stop']);
});
