'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { AgentWorkflows, parameters, normalize } = require('../src/main/mcp-workflows');
const { tempDir } = require('./helpers/temp-dir');

const rule = { id: 'check', project: 'Demo', prompt: 'Summarize failures', triggers: ['job-failed','alert','deck','meeting','manual'], cooldownSeconds: 10 };
function setup(t) {
  const file = path.join(tempDir(t, 'lastra-workflows-'), 'rules.json');
  const save = (next = rule) => fs.writeFileSync(file, JSON.stringify({ version: 1, rules: [next] }));
  save();
  const a = { id: 'a'.repeat(32), scopes: ['workflows'], profile: 'work' };
  const b = { ...a, id: 'b'.repeat(32) };
  const state = { now: Date.now(), activity: 'work', page: 'home', clients: [a, b], authorized: true, reads: 0,
    agenda: async () => ({ event: null }) };
  const hub = new AgentWorkflows({ file, openConfig() {}, now: () => state.now, page: () => state.page, activity: () => state.activity,
    clients: () => state.clients, agenda: () => { state.reads++; return state.agenda(); } });
  const control = (action, route = hub.preview().routes[0]) => hub.control({ ...route, action: 'workflow-' + action });
  const read = (params = {}, client = a) => hub.read(client, parameters(params), () => state.authorized);
  return { hub, a, b, control, read, save, state };
}

test('routes require session activation and fresh content, client, page and activity', async t => {
  const { hub, control, read, save, state, b } = setup(t);
  await assert.rejects(read(), /Enable/);
  const old = hub.preview().routes[0];
  state.page = 'other';
  assert.throws(() => control('enable', old), /Review/);
  control('enable');
  await assert.rejects(read({}, b), /Enable/);
  control('send');
  const { reports } = await read();
  assert.equal(reports[0].page, 'other');
  assert.equal(reports[0].project, 'Demo');
  assert.equal(reports[0].prompt, rule.prompt);
  save({ ...rule, prompt: 'A new prompt' });
  await assert.rejects(read(), /Enable/);
  control('enable');
  state.activity = 'play';
  await assert.rejects(read(), /Enable/);
  state.activity = 'work';
  assert.equal(hub.preview().routes[0].enabled, false);
  control('enable');
  state.clients = [b];
  await assert.rejects(read(), /Enable/);
});

test('filter event sources and fields, deduplicate meetings, enforce pause, cooldown and cursor replay', async t => {
  const { hub, control, read, state } = setup(t);
  const startAt = state.now + 500;
  state.agenda = async () => ({ event: { title: 'secret', startAt, join: 'secret-url' } });
  control('enable');
  const emit = (type, data) => hub.publish(type, 'work', { ...data, text: 'secret' });
  emit('action', { origin: 'agent', outcome: 'failed' });
  emit('action', { origin: 'deck', outcome: 'succeeded', gesture: 'tap' });
  emit('job-failed', { status: 'nonzero' });
  emit('job-failed', { status: 'timed-out' });
  emit('alerts', { unacknowledged: 1 });
  emit('alerts', { unacknowledged: 2 });
  const first = await read({ limit: 2 });
  assert.equal(first.more, true);
  assert.deepEqual(first.reports.map(r => r.trigger), ['deck', 'job-failed']);
  const next = await read({ after: first.cursor });
  assert.equal(next.more, false);
  assert.deepEqual(next.reports.map(r => r.data), [{ count: 1 }, { startAt }]);
  assert.doesNotMatch(JSON.stringify([first, next]), /secret/);
  assert.deepEqual(await read({ after: first.cursor }), next);
  assert.equal(state.reads, 1);
  control('pause');
  state.now += 31000;
  emit('job-failed', { status: 'failed' });
  assert.throws(() => control('send'));
  control('resume');
  control('send');
  assert.throws(() => control('send'));
  assert.deepEqual((await read({ after: next.cursor })).reports.map(r => r.trigger), ['manual']);
  state.now += 31 * 60000;
  assert.equal((await read({ after: next.cursor })).resyncRequired, true);
  control('disable');
  await assert.rejects(read(), /Enable/);
});

test('revocation during a calendar read suppresses the response', async t => {
  const { state, control, read } = setup(t);
  control('enable');
  state.agenda = async () => { state.clients = []; return { event: null }; };
  await assert.rejects(read(), /changed/);
});

test('strict rules and bounded per-agent replay', async t => {
  for (const bad of [{ cooldownSeconds: 0 }, { triggers: ['any'] }, { prompt: 'hidden\ntext' }, { url: 'secret' }]) {
    assert.throws(() => normalize({ version: 1, rules: [{ ...rule, ...bad }] }));
  }
  for (const bad of [{ after: 'other' }, { limit: 13 }, { agent: 'id' }]) assert.throws(() => parameters(bad));
  const { state, control, read } = setup(t);
  control('enable');
  const { cursor } = await read();
  for (let i = 0; i < 50; i++) { control('send'); state.now += 11000; }
  const result = await read({ after: cursor });
  assert.equal(result.resyncRequired, true);
  assert.equal(result.reports[0].revision, 3);
  assert.equal(result.reports.length, 12);
});
