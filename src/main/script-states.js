// @ts-check
'use strict';

const { resolveLinkedKey } = require('../shared/linked-controls');

const schema = {
  type: 'object', additionalProperties: false, required: ['name', 'active'],
  properties: { name: { type: 'string', pattern: '^[a-z][a-z0-9_-]{0,31}$' }, active: { type: 'boolean' } },
};

function parameters(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 2 ||
      typeof value.name !== 'string' || !new RegExp(schema.properties.name.pattern).test(value.name) ||
      typeof value.active !== 'boolean') throw Error('Invalid script state.');
  return { name: value.name, active: value.active };
}

class ScriptStates {
  constructor({ profile, activity, allowed, publish, now = Date.now }) {
    this.profile = profile;
    this.activity = activity;
    this.allowed = allowed;
    this.publish = publish;
    this.now = now;
    this.values = new Map();
    this.timer = undefined;
    this.previous = '[]';
  }

  change(params, client, authorized) {
    const { name, active } = parameters(params);
    const profile = this.profile();
    const ages = [...profile.pages, profile.bar].flatMap(page => page?.keys ?? [])
      .map(key => resolveLinkedKey(profile, key)?.scriptFace)
      .filter(face => face?.name === name).map(face => face.staleSeconds);
    if (!ages.length || !authorized() || client.profile !== this.activity() || !this.allowed(client.id)) {
      throw Error('State unavailable.');
    }
    this.values.set(name, { active, profile, activity: client.profile, owner: client.id,
      until: this.now() + Math.min(...ages) * 1000 });
    this.sync();
    return { name, active };
  }

  snapshot() {
    if (!this.values.size) return [];
    const now = this.now();
    const result = [];
    for (const [name, value] of this.values) {
      if (value.until <= now || value.profile !== this.profile() || value.activity !== this.activity() ||
          !this.allowed(value.owner)) this.values.delete(name);
      else result.push({ name, active: value.active });
    }
    return result;
  }

  sync() {
    clearTimeout(this.timer);
    const current = this.snapshot();
    if (this.values.size) {
      const until = Math.min(...Array.from(this.values.values(), value => value.until));
      this.timer = setTimeout(() => this.sync(), Math.max(1, until - this.now())).unref();
    }
    const signature = JSON.stringify(current);
    if (signature !== this.previous) {
      this.previous = signature;
      this.publish(current);
    }
    return current;
  }

  clear() {
    this.values.clear();
    this.sync();
  }
}

module.exports = { ScriptStates, parameters, schema };
