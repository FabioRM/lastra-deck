'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { setImmediate: tick } = require('node:timers/promises');
const { AgentBatches, parameters } = require('../src/main/mcp-batches');
const { AgentDrafts } = require('../src/main/mcp-drafts');
const { createSession } = require('../extensions/lastra-mcp/stdio');

const key = { kind: 'key', id: 'key', page: 'home', gesture: 'tap', revision: 1 };

function setup() {
  const drafts = new AgentDrafts();
  const state = { visible: true, current: true, activity: 'work', now: Date.now(), approvals: 0, executions: 0,
    approve: async () => true, run: async () => ({ ok: true }) };
  const batches = new AgentBatches({ drafts, history: { run: async () => {} }, activity: () => state.activity,
    canReview: () => state.visible, now: () => state.now, draftChanged() {},
    approve: review => { state.approvals++; return state.approve(review); },
    prepare: () => ({ details: [{ value: 'private URL' }], isCurrent: () => state.current,
      execute: (...args) => { state.executions++; return state.run(...args); } }),
  });
  const call = (params, id = 'owner') => batches.change({ id }, parameters(params), () => true);
  const draft = () => ({ kind: 'draft', draft: drafts.create('owner', 'work').id, revision: 1,
    edits: [{ op: 'add-page', id: 'second' }] });
  const plan = (steps, settings = {}) => {
    const preview = call({ command: 'preview', steps, ...settings });
    return { preview, send: (command = 'status', id) => call({ batch: preview.batch, command }, id) };
  };
  return { state, plan, drafts, draft, batches };
}

test('preview rejects invalid edges, extra commands, duplicate targets and invalid edits atomically', () => {
  const { plan, draft, drafts } = setup();
  const a = draft();
  for (const steps of [[], [a, a], [{ ...a, after: [0] }], [a, { ...key, after: [0, 0] }],
    [a, { ...key, command: 'run' }], [key, { ...a, edits: [{ op: 'remove-page', id: 'missing' }] }],
    Array(9).fill(key)]) assert.throws(() => plan(steps));
  assert.equal(drafts.snapshot('owner', 'work', a.draft).revision, 1);
});

test('one reviewed macro overlaps an independent draft and exposes only safe progress, retries never replay', async () => {
  const { state, draft, plan, drafts } = setup();
  let resolve;
  state.run = (_, progress) => {
    progress.onStepProgress({ type: 'delay', path: [0], secret: 'private' });
    return new Promise(done => { resolve = done; });
  };
  const a = draft();
  const { send, preview } = plan([key, a, { ...draft(), after: [0] }], { mode: 'parallel' });
  assert.equal(preview.steps[0].confirmation, true);
  assert.doesNotMatch(JSON.stringify(preview), /private/);
  assert.throws(() => send('run', 'other'), /unavailable/);
  assert.equal(send('run').steps[1].status, 'confirmed');
  await tick();
  const pending = send('run');
  assert.equal(pending.steps[2].status, 'pending');
  assert.deepEqual(pending.steps[0].action.progress, { type: 'delay', path: [0] });
  resolve({ ok: true });
  await tick();
  assert.equal(send('run').status, 'completed');
  assert.equal(state.approvals, 1);
  assert.equal(state.executions, 1);
  assert.equal(send('undo').steps[1].undoRevision, 3);
  assert.equal(send('undo').steps[1].undoRevision, 3);
  assert.equal(drafts.resolve('owner', 'work', a.draft).profile.pages.length, 1);
  state.activity = 'play';
  assert.throws(() => send(), /unavailable/);
  state.activity = 'work';
  state.now += 900001;
  assert.throws(() => send(), /expired/);
});

test('stale undo leaves every draft intact', async () => {
  const { plan, draft, drafts } = setup();
  const a = draft(), b = draft();
  const { send } = plan([a, b]);
  send('run');
  await tick();
  drafts.edit('owner', 'work', b.draft, 2, [{ op: 'add-page', id: 'third' }]);
  assert.throws(() => send('undo'), /changed/);
  assert.equal(drafts.resolve('owner', 'work', a.draft).revision, 2);
});

test('decline stops by default, continue skips failed dependencies and serializes gesture reviews', async () => {
  for (const onError of ['stop', 'continue']) {
    const { state, plan, draft } = setup();
    state.approve = async () => state.approvals > 1;
    const { send } = plan([key, { ...draft(), after: [0] }, key], { onError, mode: 'parallel' });
    send('run');
    await tick();
    assert.equal(send().status, 'failed');
    assert.deepEqual(send().steps.map(s => s.status), ['declined', 'skipped', onError === 'continue' ? 'confirmed' : 'skipped']);
  }
});

test('cancellation, visibility and stale target stop pending and running actions', async () => {
  for (const reason of ['cancel', 'visible', 'current']) {
    const { batches, state, plan, draft } = setup();
    state.run = (_, { signal }) => new Promise(resolve => signal.addEventListener('abort', () => resolve({ ok: false })));
    if (reason === 'visible') state.approve = () => new Promise(() => {});
    const { send } = plan([key, draft()]);
    send('run');
    await tick();
    if (reason === 'cancel') send('cancel');
    else { state[reason] = false; batches.checkPending(); }
    await tick();
    assert.equal(send().steps[0].status, 'cancelled');
    assert.equal(send().steps[1].status, 'skipped');
    if (reason === 'visible') assert.equal(state.executions, 0);
  }
});

test('stdio negotiates Tasks per call, supports polling and cancel, and preserves legacy responses', async () => {
  const batch = 'a'.repeat(24);
  const now = Date.now();
  const data = { batch, status: 'running', createdAt: now, updatedAt: now, ttlMs: 900000, steps: [] };
  let reply;
  const session = createSession({ credential: {}, send: packet => { reply = packet; }, connect: async () => ({
    call: async (_, args) => { if (args.command === 'cancel') data.status = 'cancelled'; return { ok: true, data }; },
  }) });
  const ext = 'io.modelcontextprotocol/tasks';
  const meta = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' };
  const caps = { ...meta, 'io.modelcontextprotocol/clientCapabilities': { extensions: { [ext]: {} } } };
  const request = async (method, params = {}, _meta = meta) => {
    await session.receive({ id: 1, method, jsonrpc: '2.0', params: { ...params, _meta } });
    return reply.result || reply.error;
  };
  const run = { name: 'batch', arguments: { command: 'run', batch } };
  assert.deepEqual((await request('server/discover')).capabilities.extensions[ext], {});
  assert.equal((await request('tools/call', run, caps)).resultType, 'task');
  assert.equal((await request('tools/call', run)).resultType, 'complete');
  assert.equal((await request('tasks/get', { taskId: batch })).status, 'working');
  assert.equal((await request('tasks/get', { taskId: 'other' })).code, -32602);
  assert.equal((await request('tasks/cancel', { taskId: batch })).resultType, 'complete');
  assert.equal((await request('tasks/get', { taskId: batch })).status, 'cancelled');
  data.status = 'failed';
  assert.equal((await request('tasks/get', { taskId: batch })).result.isError, true);
  await request('initialize', {}, {});
  assert.equal((await request('tools/call', run, {})).resultType, undefined);
});
