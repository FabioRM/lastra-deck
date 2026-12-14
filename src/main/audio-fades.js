// @ts-check
'use strict';

const { fadeFields } = require('../shared/action-flow');

class AudioFades {
  constructor(audio, now = () => performance.now()) {
    this.audio = audio;
    this.now = now;
    this.active = new Map();
  }

  cancel(device, id = undefined) {
    for (const [key, owner] of this.active) {
      if (device === owner.device && (id == null || id === owner.id)) this.active.delete(key);
    }
  }

  read(device, appId) {
    if (appId) {
      const session = this.audio.listAppControls?.().find(item => item.id === appId);
      if (!session?.binding || session.mixedLevel || !session.canPin) throw Error('Choose an available app with matching session levels.');
      return {id:appId,level:session.level,identity:session.binding.identity,stamp:session.binding.revision};
    }
    const endpoint = this.audio.read()[device];
    if (!endpoint?.id || !Number.isInteger(endpoint.level)) throw Error('Audio endpoint unavailable.');
    return {id:endpoint.id,level:endpoint.level,identity:endpoint.id,stamp:endpoint.level};
  }

  async run(action, verify, sleep) {
    const { level, durationMs, appId } = fadeFields(action);
    verify();
    const first = this.read(action.device,appId);
    const device = appId ? 'app' : action.device;
    const owner = {device,id:first.id};
    const key = device + ':' + first.id;
    this.active.set(key,owner);
    const start = this.now();
    const changed = 'Audio changed during the fade. Stopped at the current level.';
    const current = () => this.active.get(key) === owner;
    let last = first;
    try {
      while (last.level !== level) {
        const elapsed = this.now() - start;
        if (elapsed < durationMs) await sleep(Math.min(100,durationMs - elapsed));
        verify();
        if (!current()) throw Error(changed);
        const observed = this.read(action.device,appId);
        if (observed.identity !== first.identity || observed.stamp !== last.stamp) throw Error(changed);
        const fraction = Math.min(1,(this.now() - start) / durationMs);
        const next = fraction === 1 ? level : Math.round(first.level + (level - first.level) * fraction);
        if (next === observed.level || (next === level && fraction < 1)) continue;
        verify();
        if (appId) this.audio.setAppLevel(appId,next,observed.stamp,current);
        else await this.audio.change(device,next,first.id);
        verify();
        if (!current()) throw Error(changed);
        last = this.read(action.device,appId);
        if (last.identity !== first.identity || last.level !== next) throw Error('Windows did not confirm the requested level.');
      }
      return 'Volume ' + level + '%';
    } finally { if (current()) this.active.delete(key); }
  }
}

module.exports = { AudioFades };
