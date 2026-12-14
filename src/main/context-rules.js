'use strict';

const fs = require('node:fs');
const { knownActivity } = require('./activity-profiles');

const kinds = ['game', 'call', 'calendar', 'stream'];
const events = ['login', 'timer', 'scene'];
const destinations = {game:'gaming',call:'meeting',calendar:'meeting',stream:'streaming'};
const reasons = {game:'Game opened',call:'Call window',calendar:'Calendar event',stream:'OBS live'};
const label = value => typeof value === 'string' && /^\P{Cc}{1,120}$/u.test(value) && value === value.trim() && value.length > 0;
const executable = value => label(value) && !/[\\/:*?"<>|]/.test(value) && /\.exe$/i.test(value);
function valid(object, keys) {
  return object && typeof object === 'object' && !Array.isArray(object) && Object.keys(object).every(k => keys.includes(k));
}

function parseRules(config) {
  if (!valid(config,['version','contexts','triggers']) || config.version !== 1) throw Error('Invalid rules version');
  const {contexts = [],triggers = []} = config;
  if (![contexts,triggers].every(rows => Array.isArray(rows) && rows.length <= 24)) throw Error('Invalid rules list');
  const rules = contexts.map(row => {
    const kind = row?.kind;
    const fields = {game:['app','recapMinutes'],call:['app','title'],calendar:['title','minutesBefore'],stream:[]};
    if (!kinds.includes(kind) || !valid(row,['kind','activity','audioPreset',...fields[kind]]) ||
        (row.activity !== undefined && !knownActivity(row.activity)) ||
        (row.audioPreset !== undefined && !knownActivity(row.audioPreset)) ||
        (fields[kind].includes('app') && !executable(row.app)) ||
        (fields[kind].includes('title') && !label(row.title)) ||
        (row.recapMinutes !== undefined && (!Number.isInteger(row.recapMinutes) || row.recapMinutes < 1 || row.recapMinutes > 240)) ||
        (row.minutesBefore !== undefined && (!Number.isInteger(row.minutesBefore) || row.minutesBefore < 0 || row.minutesBefore > 60))) {
      throw Error('Invalid context rule');
    }
    return {...row,activity:row.activity ?? destinations[kind],reason:reasons[kind]};
  });
  const commands = triggers.map(row => {
    const login = row?.event === 'login';
    if (!events.includes(row?.event) || !valid(row, login ? ['event','activity','key'] : ['event','activity','key','match']) ||
        !knownActivity(row.activity) || (!login && !label(row.match)) ||
        typeof row.key !== 'string' || !/^bar:[a-zA-Z0-9_-]{1,60}$/.test(row.key)) throw Error('Invalid event trigger');
    return {...row};
  });
  if (new Set(commands.map(row => JSON.stringify([row.event,row.activity,row.match,row.key]))).size !== commands.length) {
    throw Error('Duplicate event trigger');
  }
  return {contexts:rules,triggers:commands};
}

function readRules(file, log) {
  try {
    if (fs.statSync(file).size > 65536) throw Error('Rules file too large');
    return parseRules(JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')));
  } catch (error) {
    if (error.code !== 'ENOENT') log('Check activity-rules.json. Automatic rules disabled.');
    return {contexts:[],triggers:[]};
  }
}

function matchesWindow(rule, item) {
  return rule.app.toLowerCase() === item.executable?.toLowerCase() &&
    (rule.kind === 'game' || Boolean(item.title?.toLowerCase().includes(rule.title.toLowerCase())));
}

function matchesEvent(rule,event,now) {
  return Boolean(event && !event.allDay && event.title === rule.title && now < event.endAt &&
    now >= event.startAt - (rule.minutesBefore ?? 5) * 60000);
}

// Rules may only invoke non-interactive local effects. Never synthesize input,
// start another timer, or change OBS scenes from an unattended event.
function eligibleKey(key) {
  if (!key || key.confirm || key.release || key.unavailable || key.onBusy === 'queue-one') return false;
  return ['sound','media'].includes(key.action?.type);
}

class EventTriggers {
  constructor({rules,current,blocked,run,log}) {
    Object.assign(this,{rules,current,blocked,run,log});
    this.scene = null;
    this.loggedIn = false;
    this.running = new Set();
  }

  observe(view) {
    const next = view?.status === 'connected' && view.program || null;
    const previous = this.scene;
    this.scene = next;
    if (previous && next && previous !== next) return this.fire('scene',next);
  }

  async fire(event,match = undefined) {
    if (event === 'login') {
      if (this.loggedIn) return;
      this.loggedIn = true;
    }
    if (!this.rules.length || this.blocked()) return;
    const activity = this.current();
    for (const rule of this.rules) {
      if (rule.event !== event || rule.match !== match || rule.activity !== activity || this.running.has(rule.key)) continue;
      if (activity !== this.current() || this.blocked()) return;
      this.running.add(rule.key);
      try { await this.run(rule); }
      catch { this.log('The configured event action is unavailable.'); }
      finally { this.running.delete(rule.key); }
    }
  }
}

module.exports = {parseRules,readRules,matchesWindow,matchesEvent,eligibleKey,EventTriggers};
