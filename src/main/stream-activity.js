'use strict';

const {matchesEvent,matchesWindow} = require('./context-rules');

class StreamActivity {
  constructor({ enabled, current, locked, select, delay = 1500, rules = [], apply = () => {}, log = () => {} }) {
    Object.assign(this,{enabled,current,locked,select,delay,apply,log});
    this.stream = rules.find(rule => rule.kind === 'stream') ?? {kind:'stream',activity:'streaming',reason:'OBS live'};
    this.configuredStream = rules.includes(this.stream);
    this.windows = rules.filter(rule => ['game','call'].includes(rule.kind));
    this.calendar = rules.filter(rule => rule.kind === 'calendar');
    this.active = new Map();
    this.previous = null;
    this.owner = null;
    this.pending = false;
    this.nextCheck = 0;
    this.nextAgenda = 0;
    this.generation = 0;
  }

  get reason() { return this.owner?.reason; }

  manual() {
    this.previous = null;
    this.owner = null;
    for (const state of this.active.values()) state.suppressed = true;
  }

  stop() {
    this.manual();
    this.generation++;
    for (const state of this.active.values()) clearTimeout(state.timer);
    this.active.clear();
    this.nextCheck = this.nextAgenda = 0;
  }

  update(rule,present) {
    const state = this.active.get(rule);
    if (state) {
      if (present === false && state.timer) return;
      clearTimeout(state.timer);
      state.timer = null;
      if (present === false) state.timer = setTimeout(() => this.finish(rule),this.delay);
      return;
    }
    if (!present) return;
    const suppressed = this.locked();
    this.active.set(rule,{suppressed,timer:null});
    if (suppressed) return;
    if (!this.owner) this.previous = this.current();
    this.enter(rule);
  }

  enter(rule) {
    this.owner = rule;
    this.select(rule.activity);
    if (this.current() !== rule.activity || this.locked()) return this.manual();
    if (rule.audioPreset) {
      const current = () => this.owner === rule && this.current() === rule.activity && !this.locked();
      Promise.resolve().then(() => current() && this.apply(rule.audioPreset,current))
        .catch(() => this.log('The automatic audio preset could not be applied.'));
    }
  }

  finish(rule) {
    const state = this.active.get(rule);
    if (!state) return;
    clearTimeout(state.timer);
    this.active.delete(rule);
    if (this.owner !== rule) return;
    if (this.locked() || this.current() !== rule.activity) return this.manual();
    const fallback = [...this.active.entries()].reverse().find(([,state]) => !state.suppressed && !state.timer);
    if (fallback) return this.enter(fallback[0]);
    const previous = this.previous;
    this.owner = this.previous = null;
    if (previous) this.select(previous);
  }

  observe(view) {
    if (!this.configuredStream && !this.enabled()) {
      if (this.owner === this.stream) this.manual();
      this.finish(this.stream);
      return;
    }
    const live = view?.status === 'connected' && !view.streaming?.phase ? view.streaming?.active : undefined;
    this.update(this.stream,typeof live === 'boolean' ? live : null);
  }

  async poll({list,agenda,now = Date.now}) {
    if (this.pending || now() < this.nextCheck) return;
    this.nextCheck = now() + 5000;
    const generation = this.generation;
    this.pending = true;
    try {
      if (this.windows.length) {
        const entries = list(item => this.windows.some(rule => matchesWindow(rule,item)));
        for (const rule of this.windows) this.update(rule,entries.some(item => matchesWindow(rule,item)));
      }
      if (this.calendar.length && now() >= this.nextAgenda) {
        this.nextAgenda = now() + 15000;
        const {event} = await agenda();
        if (generation !== this.generation) return;
        for (const rule of this.calendar) this.update(rule,matchesEvent(rule,event,now()));
      }
    } catch { this.log('Activity context unavailable.'); }
    finally { this.pending = false; }
  }
}

module.exports = {StreamActivity};
