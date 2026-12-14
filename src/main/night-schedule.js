'use strict';

const fs = require('node:fs');
const {writeAtomic} = require('./write-atomic');
const defaults = {enabled:false,start:22,end:7,dim:55,hardware:false,percent:30};

function normalize(raw) {
  const {enabled,start,end,dim,hardware,percent} = raw;
  if (typeof enabled !== 'boolean' || typeof hardware !== 'boolean' ||
      ![start,end].every(hour => Number.isInteger(hour) && hour >= 0 && hour <= 23) || start === end ||
      ![35,55,80,100].includes(dim) || !Number.isInteger(percent) || percent < 10 || percent > 100) {
    throw Error('Choose different hours and a backlight level from 10 to 100.');
  }
  return {enabled,start,end,dim,hardware,percent};
}

class NightSchedule {
  constructor(file,{backlight,available,notify,now = () => new Date()}) {
    Object.assign(this,{file,backlight,available,notify,now});
    this.settings = {...defaults};
    this.restore = null;
    this.last = null;
    this.message = '';
    if (fs.existsSync(file)) {
      try {
        const {settings,restore} = JSON.parse(fs.readFileSync(file,'utf8'));
        this.settings = normalize(settings);
        if (typeof restore?.identity === 'string' && [restore.before,restore.after].every(n =>
          Number.isInteger(n) && n >= 0 && n <= 100)) this.restore = restore;
      } catch { this.message = 'Check night settings.'; }
    }
  }

  save() {
    writeAtomic(this.file,JSON.stringify({settings:this.settings,restore:this.restore}));
  }

  get night() {
    const {enabled,start,end} = this.settings;
    const hour = this.now().getHours();
    return enabled && (start < end ? hour >= start && hour < end : hour >= start || hour < end);
  }

  apply(settings) {
    return this.night ? {...settings,screenDim:Math.min(settings.screenDim ?? 100,this.settings.dim)} : settings;
  }

  status() { return {...this.settings,night:this.night,message:this.message}; }

  async configure(value) {
    if (this.busy || !this.available()) throw Error('Night settings unavailable.');
    const previous = this.settings;
    this.settings = normalize(value);
    try { this.save(); } catch (error) { this.settings = previous; throw error; }
    this.last = null;
    this.message = '';
    await this.sync();
    return this.status();
  }

  async sync() {
    if (this.busy) return;
    clearTimeout(this.timer);
    const night = this.night;
    const needed = night && this.settings.hardware;
    if (this.last !== night) {
      this.last = night;
      this.retryAt = 0;
      this.applied = false;
      this.notify();
    }
    const now = this.now().getTime();
    if (this.settings.enabled || this.restore) {
      this.timer = setTimeout(() => void this.sync(),60000 - now % 60000);
      this.timer.unref?.();
    }
    if (this.applied || (!needed && !this.restore) || now < this.retryAt || !this.available()) return;
    this.busy = true;
    const scope = 'night';
    const allowed = () => this.available() && night === this.night && !this.disposed;
    try {
      const reading = await this.backlight.read(scope);
      const review = this.backlight.reviews.get(scope);
      if (!reading.ok || !review || !allowed()) throw Error('Waiting for the panel.');
      if (this.restore && (review.identity !== this.restore.identity || reading.percent !== this.restore.after)) {
        this.restore = null;
        this.save();
        this.applied = true;
        this.message = 'Manual brightness kept.';
        return;
      }
      const before = this.restore?.before ?? reading.percent;
      const target = needed ? Math.min(before,this.settings.percent) : before;
      if (target !== reading.percent) {
        const confirmed = await this.backlight.change(reading.token,target,{scope,allowed});
        if (!confirmed.ok) throw Error('Could not verify brightness.');
        this.restore = needed ? {identity:review.identity,before,after:confirmed.percent} : null;
        this.save();
        this.backlight.invalidate();
      } else if (!needed && this.restore) {
        this.restore = null;
        this.save();
      }
      this.message = 'Brightness verified.';
      this.applied = true;
    } catch (error) {
      this.retryAt = now + 300000;
      this.message = error.message;
    } finally { this.busy = false; }
  }

  dispose() {
    this.disposed = true;
    clearTimeout(this.timer);
  }
}

module.exports = {NightSchedule,normalize};
