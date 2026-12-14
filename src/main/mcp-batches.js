// @ts-check
'use strict';

const { randomBytes } = require('node:crypto');
const { AgentActions, AgentActionError, actionInput, actionParams } = require('./mcp-actions');
const { draftInput, draftParams } = require('./mcp-drafts');

const TTL = 15 * 60_000;
const LIMIT = 8;
const commands = ['preview', 'run', 'status', 'cancel', 'undo'];
const modes = ['sequential', 'parallel'];
const policies = ['stop', 'continue'];
const fields = { key: ['page', 'id', 'gesture', 'revision'], draft: ['draft', 'revision', 'edits'] };
const inputSchema = { type: 'object', additionalProperties: false, required: ['command'], properties: {
  command: { enum: commands }, batch: draftInput.properties.draft, mode: { enum: modes }, onError: { enum: policies },
  steps: { type: 'array', minItems: 1, maxItems: LIMIT, items: { oneOf: Object.entries(fields).map(([kind, names]) => ({
    type: 'object', required: ['kind', ...names], additionalProperties: false,
    properties: { kind: { const: kind }, after: { type: 'array', uniqueItems: true, maxItems: LIMIT - 1,
      items: { type: 'integer', minimum: 0, maximum: LIMIT - 2 } },
    ...Object.fromEntries(names.map(name => [name, (kind === 'key' ? actionInput : draftInput).properties[name]])) },
  })) } },
} };
const outputSchema = { type: 'object', required: ['batch', 'status', 'steps'], properties: {
  batch: { type: 'string' }, status: { type: 'string' }, steps: { type: 'array', items: { type: 'object' } },
} };

function check(condition, message = 'Choose a valid batch command and its fields.') {
  if (!condition) throw new AgentActionError(message);
}
function parameters(value) {
  check(value && commands.includes(value.command) && !Array.isArray(value));
  const { command, batch, mode = 'sequential', onError = 'stop', steps } = value;
  if (command !== 'preview') {
    check(typeof batch === 'string' && /^[a-f0-9]{24}$/.test(batch) && Object.keys(value).length === 2);
    return { command, batch };
  }
  check(Object.keys(value).every(k => ['command', 'mode', 'onError', 'steps'].includes(k))
    && modes.includes(mode) && policies.includes(onError) && Array.isArray(steps) && steps.length && steps.length <= LIMIT);
  const drafts = new Set();
  return { command, mode, onError, steps: steps.map((step, index) => {
    check(step && typeof step.kind === 'string' && Object.hasOwn(fields, step.kind));
    const { kind, after = [], ...args } = step;
    check(Array.isArray(after) && after.length === new Set(after).size && after.every(n => Number.isInteger(n) && n >= 0 && n < index),
      'Dependencies must be distinct earlier step indices, starting at zero.');
    check(Object.keys(args).every(k => fields[kind].includes(k)));
    if (kind === 'key') actionParams({ ...args, command: 'run', idempotencyKey: 'validate' });
    else {
      draftParams({ ...args, command: 'edit' });
      check(!drafts.has(args.draft), 'Combine edits to the same draft into one step.');
      drafts.add(args.draft);
    }
    return { kind, after, args };
  }) };
}

function snapshot(job) {
  const { batch, status, mode, onError, createdAt, updatedAt, steps } = job;
  const items = steps.map(({ summary, observation }) => {
    const action = observation?.read();
    return { ...summary, ...(action && { action }) };
  });
  return { batch, status, mode, onError, createdAt, updatedAt: Math.max(updatedAt, ...items.map(s => s.action?.updatedAt || 0)),
    ttlMs: TTL, steps: items };
}

class AgentBatches {
  constructor({ drafts, prepare, approve, history, activity, canReview, draftChanged, now = Date.now }) {
    this.drafts = drafts;
    this.prepare = prepare;
    this.activity = activity;
    this.canReview = canReview;
    this.draftChanged = draftChanged;
    this.now = now;
    this.jobs = new Map();
    this.runner = new AgentActions({ prepare: ({ plan }) => plan, approve, history, now });
  }

  preview(owner, activity, { mode, onError, steps }) {
    check(this.jobs.size < 32 && [...this.jobs.values()].filter(job => job.owner === owner).length < 8,
      'Wait for a previous batch to expire.');
    const batch = randomBytes(12).toString('hex');
    const createdAt = this.now();
    const entries = steps.map(({ kind, after, args }, index) => {
      const summary = { index, kind, after, revision: args.revision, status: 'pending', confirmation: kind === 'key',
        reversible: kind === 'draft' };
      if (kind === 'key') {
        const plan = this.prepare(args);
        return { plan, args, summary: { ...summary, id: args.id, page: args.page, gesture: args.gesture } };
      }
      const draft = this.drafts.resolve(owner, activity, args.draft, args.revision);
      this.drafts.edited(draft, args.edits);
      return { args, summary: { ...summary, draft: args.draft, operations: args.edits.map(edit => edit.op) } };
    });
    const job = { batch, owner, activity, mode, onError, steps: entries, status: 'preview', createdAt, updatedAt: createdAt };
    this.jobs.set(batch, job);
    setTimeout(() => {
      this.cancel(job);
      this.jobs.delete(batch);
    }, TTL).unref();
    return snapshot(job);
  }

  change(client, params, authorized) {
    check(authorized(), 'The batch grant changed.');
    const activity = this.activity();
    if (params.command === 'preview') return this.preview(client.id, activity, params);
    const job = this.jobs.get(params.batch);
    check(job && job.owner === client.id && job.activity === activity && this.now() - job.createdAt < TTL,
      'The batch is unavailable or expired.');
    if (params.command === 'cancel') this.cancel(job);
    if (params.command === 'undo') this.undo(job);
    if (params.command === 'run' && job.status === 'preview') {
      job.allowed = () => job.status === 'running' && authorized() && this.activity() === activity
        && this.now() - job.createdAt < TTL && Boolean(this.canReview());
      job.status = 'running';
      job.updatedAt = this.now();
      void this.run(job, client);
    }
    return snapshot(job);
  }

  checkPending() {
    this.runner.checkPending();
    for (const job of this.jobs.values()) {
      if (job.status === 'running' && !job.allowed()) this.cancel(job);
    }
  }

  cancel(job) {
    if (!['running', 'preview'].includes(job.status)) return;
    job.status = job.status === 'preview' ? 'cancelled' : 'cancelling';
    for (const step of job.steps) {
      if (step.summary.status === 'pending') step.summary.status = 'skipped';
      if (step.summary.status === 'running') step.observation?.cancel();
      if (step.summary.status === 'skipped') step.plan = undefined;
    }
    job.updatedAt = this.now();
  }

  undo(job) {
    check(['completed', 'failed', 'cancelled'].includes(job.status), 'Stop the batch before undoing draft edits.');
    const changes = job.steps.filter(s => s.before).map(step => ({ step, draft:
      this.drafts.resolve(job.owner, job.activity, step.args.draft, step.summary.resultRevision) }));
    // Validate every revision before restoring any draft. Never roll back revision numbers.
    for (const { step, draft } of changes) {
      draft.profile = step.before;
      step.before = undefined;
      step.summary.undoRevision = ++draft.revision;
      step.summary.undone = true;
    }
    if (changes.length) {
      job.updatedAt = this.now();
      this.draftChanged();
    }
  }

  async execute(job, client, step) {
    const { summary, args } = step;
    summary.status = 'running';
    try {
      if (job.status !== 'running' || !job.allowed()) return this.cancel(job);
      if (summary.kind === 'draft') {
        const draft = this.drafts.resolve(job.owner, job.activity, args.draft, args.revision);
        const before = draft.profile;
        this.drafts.edit(job.owner, job.activity, args.draft, args.revision, args.edits);
        step.before = before;
        summary.resultRevision = draft.revision;
        summary.status = 'confirmed';
        this.draftChanged();
      } else {
        check(step.plan.isCurrent());
        const { request } = this.runner.change(client, { ...args, command: 'run', plan: step.plan,
          idempotencyKey: job.batch + '-' + summary.index }, job.allowed);
        step.observation = this.runner.observe(request);
        await step.observation.finished;
        summary.status = step.observation.read().status;
      }
    } catch {
      summary.status = 'failed';
    } finally {
      if (summary.status === 'running') summary.status = 'cancelled';
      step.plan = undefined;
      job.updatedAt = this.now();
    }
  }

  async run(job, client) {
    let failed = false;
    try {
      while (job.status === 'running') {
        if (!job.allowed()) { this.cancel(job); break; }
        const ready = [];
        for (const step of job.steps) {
          if (step.summary.status !== 'pending') continue;
          const needs = step.summary.after.map(n => job.steps[n].summary.status);
          if (needs.includes('pending')) continue;
          if (needs.some(status => status !== 'confirmed')) {
            step.summary.status = 'skipped';
            continue;
          }
          // Independent drafts may overlap a macro. The deck has one approval surface.
          if (step.plan && ready.some(other => other.plan)) continue;
          ready.push(step);
          if (job.mode === 'sequential') break;
        }
        if (!ready.length) break;
        await Promise.all(ready.map(step => this.execute(job, client, step)));
        if (ready.some(step => step.summary.status !== 'confirmed')) failed = true;
        if (failed && job.onError === 'stop') break;
      }
    } catch {
      failed = true;
    } finally {
      for (const step of job.steps) {
        if (step.summary.status === 'pending') step.summary.status = 'skipped';
        step.plan = undefined;
      }
      job.status = job.status === 'cancelling' ? 'cancelled' : failed ? 'failed' : 'completed';
      job.allowed = undefined;
      job.updatedAt = this.now();
    }
  }
}

module.exports = { AgentBatches, parameters, inputSchema, outputSchema };
