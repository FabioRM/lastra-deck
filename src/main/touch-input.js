'use strict';

// The renderer supplies relative motion and the identity of a saved widget.
// It cannot choose a virtual key, screen coordinate or native event flags.
class TouchInput {
  constructor({ input, display, now = () => performance.now(), available }) {
    this.input = input;
    this.display = display;
    this.now = now;
    this.available = available;
    this.contacts = new Map();
    this.pending = new Map();
  }

  begin(owner, token, widget, control) {
    if (!this.input.press || !widget || !this.available() ||
        typeof token !== 'string' || !/^[a-z0-9-]{1,64}$/i.test(token) ||
        this.contacts.has(token) || this.contacts.size >= 8) throw Error('Input unavailable');
    const key = widget.type === 'held-key' && control === 'key' ? widget.settings.key : null;
    const mouse = widget.type === 'trackpad' && ['move','scroll','left','right'].includes(control);
    if (!key && !mouse) throw Error('Unknown control');
    const code = key || control;
    if (this.pending.has(code) || [...this.contacts.values()].some(other => other.code === code)) {
      throw Error('Control busy');
    }
    const now = this.now();
    const item = { owner, code, deadline:now + 1000, limit:now + 30000,
      gain:(widget.settings.speed ?? 150) / 100, scroll:0 };
    if (mouse) {
      const area = this.display();
      if (!area) throw Error('Main display unavailable');
      if (this.displayId !== area.id) {
        this.displayId = area.id;
        this.point = { x:area.x + area.width / 2, y:area.y + area.height / 2 };
      }
      this.area = area;
      this.move(0,0);
    }
    item.keyboard = Boolean(key);
    if (key || ['left','right'].includes(control)) item.release = this.input.press(code);
    this.contacts.set(token,item);
    if (!this.timer) {
      this.timer = setInterval(() => this.check(),100);
      this.timer.unref?.();
    }
  }

  move(dx,dy) {
    const area = this.area;
    if (!area || area.id !== this.displayId) throw Error('Main display unavailable');
    const p = this.point;
    p.x = Math.min(area.x + area.width - 1,Math.max(area.x,p.x + dx));
    p.y = Math.min(area.y + area.height - 1,Math.max(area.y,p.y + dy));
    this.input.move({x:Math.round(p.x),y:Math.round(p.y)});
  }

  update(owner,token,dx,dy) {
    const item = this.contacts.get(token);
    if (!item || owner !== item.owner) throw Error('Contact expired');
    try {
      const now = this.now();
      if (now >= item.deadline || now >= item.limit || !this.available()) throw Error('Contact expired');
      item.deadline = now + 1000;
      if (dx === undefined && dy === undefined) return;
      if (![dx,dy].every(value => Number.isFinite(value) && Math.abs(value) <= 8192)) throw Error('Invalid motion');
      if (item.code === 'move') this.move(dx * item.gain,dy * item.gain);
      else if (item.code === 'scroll') {
        item.scroll -= dy;
        const steps = Math.max(-6,Math.min(6,Math.trunc(item.scroll / 32)));
        item.scroll %= 32;
        if (steps) {
          this.move(0,0);
          this.input.scroll(steps);
        }
      } else throw Error('Invalid motion');
    } catch (error) {
      this.end(owner,token);
      throw error;
    }
  }

  end(owner,token) {
    const item = this.contacts.get(token);
    if (!item || owner !== item.owner) return;
    this.contacts.delete(token);
    if (item.release) this.release(item);
    this.cleanup();
  }

  release(item) {
    try {
      item.release();
      this.pending.delete(item.code);
    } catch {
      this.pending.set(item.code,item);
    }
  }

  check() {
    for (const item of this.pending.values()) this.release(item);
    const now = this.now();
    for (const [token,item] of this.contacts) {
      if (now >= item.deadline || now >= item.limit || !this.available()) this.end(item.owner,token);
    }
    this.cleanup();
  }

  cleanup() {
    if (!this.contacts.size && !this.pending.size) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  cancel(keyboardOnly = false) {
    for (const [token,item] of this.contacts) {
      if (!keyboardOnly || item.keyboard) this.end(item.owner,token);
    }
    this.check();
  }
}

module.exports = { TouchInput };
