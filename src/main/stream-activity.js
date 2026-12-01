'use strict';

class StreamActivity {
  constructor({ enabled, current, locked, select, delay = 1500 }) {
    Object.assign(this, { enabled, current, locked, select, delay });
    this.live = false;
    this.previous = null;
    this.timer = null;
  }

  manual() { this.previous = null; }

  stop() {
    clearTimeout(this.timer);
    this.timer = null;
    this.previous = null;
    this.live = false;
  }

  observe(view) {
    if (!this.enabled()) { this.stop(); return; }
    if (view?.status !== 'connected' || !view.streaming || view.streaming.phase) {
      clearTimeout(this.timer);
      this.timer = null;
      return;
    }
    if (view.streaming.active) {
      clearTimeout(this.timer);
      this.timer = null;
      if (this.live) return;
      this.live = true;
      if (this.locked() || this.current() === 'streaming') return;
      const previous = this.current();
      this.select('streaming');
      this.previous = previous;
    } else if (this.live && !this.timer) {
      this.timer = setTimeout(() => {
        const previous = this.previous;
        this.stop();
        if (previous && this.enabled() && !this.locked() && this.current() === 'streaming') this.select(previous);
      }, this.delay);
    }
  }
}

module.exports = {StreamActivity};
