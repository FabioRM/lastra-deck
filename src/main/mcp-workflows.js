// @ts-check
'use strict';

const { randomBytes, createHash } = require('node:crypto');
const { readMonitorConfig, openMonitorConfig } = require('./monitoring-config');
const { AgentActionError } = require('./mcp-actions');

const TRIGGERS = ['job-failed', 'alert', 'meeting', 'deck', 'manual'];
const MAX = 48;
const TTL = 30 * 60_000;
const input = { type: 'object', additionalProperties: false, properties: {
  after: { type: 'string', pattern: '^[a-f0-9]{16}:[0-9]{1,12}$' },
  limit: { type: 'integer', minimum: 1, maximum: 12 },
} };
const output = { type: 'object', required: ['cursor', 'reports', 'resyncRequired', 'more'], properties: {
  cursor: { type: 'string' }, reports: { type: 'array', items: { type: 'object' } },
  resyncRequired: { type: 'boolean' }, more: { type: 'boolean' },
} };
/** @param {any} [value] Untrusted tool arguments. */
function parameters(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(k => !['after', 'limit'].includes(k))
      || (value.after !== undefined && (typeof value.after !== 'string' || !new RegExp(input.properties.after.pattern).test(value.after)))
      || (value.limit !== undefined && (!Number.isInteger(value.limit) || value.limit < 1 || value.limit > 12))) {
    throw new AgentActionError('Choose a workflow cursor and a limit from 1 to 12.');
  }
  return { after: value.after, limit: value.limit ?? 12 };
}
const label = (text, max) => typeof text === 'string' && text.trim() && text.length <= max
  && !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(text);
function normalize(config) {
  if (config?.version !== 1 || !Array.isArray(config.rules) || config.rules.length > 12) {
    throw Error('Use version 1 with up to 12 agent workflow rules.');
  }
  const ids = new Set();
  return config.rules.map(rule => {
    const { id, project, prompt, triggers, cooldownSeconds } = rule ?? {};
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,32}$/.test(id) || ids.has(id)
        || !label(project, 60) || !label(prompt, 320) || !Array.isArray(triggers) || !triggers.length
        || triggers.length !== new Set(triggers).size || triggers.some(type => !TRIGGERS.includes(type))
        || !Number.isInteger(cooldownSeconds) || cooldownSeconds < 5 || cooldownSeconds > 86400
        || Object.keys(rule).some(k => !['id','project','prompt','triggers','cooldownSeconds'].includes(k))) {
      throw Error('Check the workflow ID, project, prompt, event types and cooldown.');
    }
    ids.add(id);
    const revision = createHash('sha256').update(JSON.stringify([id, project, prompt, triggers, cooldownSeconds])).digest('hex');
    return { id, project, prompt, triggers, cooldownSeconds, revision };
  });
}

function mailbox() {
  return { epoch: randomBytes(8).toString('hex'), revision: 0, reports: [], rules: new Map() };
}

class AgentWorkflows {
  constructor({ file, openConfig, activity, clients, page, agenda, now = Date.now }) {
    this.file = file;
    this.openConfig = openConfig;
    this.activity = activity;
    this.clients = clients;
    this.page = page;
    this.agenda = agenda;
    this.now = now;
    this.boxes = new Map();
    this.jobs = undefined;
  }

  clear() { this.boxes.clear(); }
  eligible() {
    return this.clients().filter(c => c.profile === this.activity() && c.scopes.includes('workflows'));
  }

  reconcile() {
    const owners = this.eligible();
    for (const id of this.boxes.keys()) if (!owners.some(c => c.id === id)) this.boxes.delete(id);
    return owners;
  }

  config() {
    try { return readMonitorConfig(this.file, 'agent workflows', normalize); }
    catch (error) { this.clear(); throw error; }
  }

  reload() {
    const rules = this.config();
    for (const [owner, box] of this.boxes) {
      if ([...box.rules.values()].some(entry => !rules.some(rule => rule.revision === entry.rule.revision))) {
        this.boxes.delete(owner);
      }
    }
    return rules;
  }

  preview() {
    const owners = this.reconcile();
    const jobs = this.jobs?.deckJobs(this.activity()) ?? [];
    try {
      const rules = this.reload();
      const page = this.page();
      return { jobs, owners: owners.map(c => c.id.slice(0, 8)), routes: owners.flatMap(client => {
        const box = this.boxes.get(client.id);
        return rules.map(rule => {
          const entry = box?.rules.get(rule.id);
          return { ...rule, page, agent: client.id.slice(0, 8), enabled: Boolean(entry), paused: Boolean(entry?.paused),
            sent: entry?.sent ?? 0, retryAt: entry?.cooldowns.get('manual') ?? 0 };
        });
      }) };
    } catch (error) { return { jobs, error: error.message, routes: [] }; }
  }

  control(command) {
    const { action, agent, id, revision, page } = command;
    if (action === 'workflow-edit') return openMonitorConfig(this.file, 'agent workflows', 'rules', this.openConfig);
    if (action === 'workflow-stop') return this.jobs?.stopFromDeck(this.activity(), id, revision);
    const clients = this.reconcile().filter(c => c.id.slice(0, 8) === agent);
    const rule = this.reload().find(r => r.id === id && r.revision === revision);
    if (clients.length !== 1 || !rule || page !== this.page()) throw Error('Review the workflow and destination again.');
    const owner = clients[0].id;
    const box = this.boxes.get(owner) ?? mailbox();
    const entry = box.rules.get(id);
    if (action === 'workflow-enable' && !entry) {
      box.rules.set(id, { rule, sent: 0, paused: false, cooldowns: new Map() });
      this.boxes.set(owner, box);
    } else if (entry && action === 'workflow-disable') {
      box.rules.delete(id);
      // A revoked route must never be readable through a previously issued cursor.
      if (!box.rules.size) this.boxes.delete(owner);
      else this.boxes.set(owner, { ...mailbox(), rules: box.rules });
    } else if (entry && ['workflow-pause', 'workflow-resume'].includes(action)) {
      entry.paused = action === 'workflow-pause';
    } else if (entry && action === 'workflow-send' && this.append(box, entry, 'manual', {})) {
      return { ok: true };
    } else throw Error('Workflow unavailable or cooling down.');
    return { ok: true };
  }

  append(box, entry, trigger, data) {
    const { rule } = entry;
    const at = this.now();
    if (entry.paused || !rule.triggers.includes(trigger) || at < (entry.cooldowns.get(trigger) ?? 0)) return false;
    entry.cooldowns.set(trigger, at + rule.cooldownSeconds * 1000);
    entry.sent++;
    box.reports.push({ revision: ++box.revision, at, trigger, workflow: rule.id, project: rule.project,
      page: this.page(), prompt: rule.prompt, data });
    if (box.reports.length > MAX) box.reports.shift();
    return true;
  }

  publish(type, activity, data) {
    if (!this.boxes.size || activity !== this.activity()) return;
    let trigger, details;
    if (type === 'action' && data.origin === 'deck') {
      trigger = 'deck';
      details = { outcome: data.outcome, gesture: data.gesture, stepCount: data.stepCount };
    } else if (type === 'alerts' && data.unacknowledged > 0) {
      trigger = 'alert';
      details = { count: data.unacknowledged };
    } else if (type === 'job-failed') {
      trigger = type;
      details = { status: data.status };
    } else return;
    this.reconcile();
    for (const box of this.boxes.values()) for (const entry of box.rules.values()) this.append(box, entry, trigger, details);
  }

  async read(client, { after, limit }, authorized) {
    this.reconcile();
    this.reload();
    const box = this.boxes.get(client.id);
    if (!box || !authorized()) throw new AgentActionError('Enable this workflow destination on the deck.');
    const meetings = [...box.rules.values()].filter(entry => !entry.paused && entry.rule.triggers.includes('meeting'));
    if (meetings.length && this.now() >= (box.nextCheck ?? 0)) {
      box.nextCheck = this.now() + 30000;
      const { event } = await this.agenda();
      this.reconcile();
      this.reload();
      if (!authorized() || this.boxes.get(client.id) !== box) throw new AgentActionError('The workflow grant changed.');
      const remaining = event?.startAt - this.now();
      if (event?.join && !event.allDay && remaining >= -60_000 && remaining <= 300_000) {
        for (const entry of meetings) {
          if (entry.meeting === event.startAt || box.rules.get(entry.rule.id) !== entry) continue;
          if (this.append(box, entry, 'meeting', { startAt: event.startAt })) entry.meeting = event.startAt;
        }
      }
    }
    while (box.reports[0]?.at <= this.now() - TTL) box.reports.shift();
    const [epoch, number] = after?.split(':') ?? [];
    const floor = (box.reports[0]?.revision ?? box.revision + 1) - 1;
    const resyncRequired = Boolean(after && (epoch !== box.epoch || Number(number) < floor || Number(number) > box.revision));
    const offset = resyncRequired || !after ? floor : Number(number);
    const reports = box.reports.filter(report => report.revision > offset).slice(0, limit);
    const revision = reports.at(-1)?.revision ?? offset;
    return { reports, cursor: box.epoch + ':' + revision, resyncRequired, more: revision < box.revision };
  }
}
module.exports = { AgentWorkflows, input, output, parameters, normalize };
