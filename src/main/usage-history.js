// @ts-check
'use strict';

const fs = require('node:fs');
const { writeAtomic } = require('./write-atomic');
const DAY = 86400000;
const REMINDERS = { eyes:20, water:45, stand:60 };
const CALL = /(?:^|[\\/: ])(?:ms-teams|teams|zoom|zoomhost|webex|discord|skype|slack|faceTime|meet|jitsi)(?:\.exe)?(?:$|[ .])/i;
const BROWSER = /(?:^|[\\/: ])(?:chrome|firefox|msedge|brave|opera|vivaldi|chromium)(?:\.exe)?$/i;

function calendarDay(at) {
  const d = new Date(at);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY;
}

function identity(value) {
  if (typeof value !== 'string') return '';
  const name = value.split(/[\\/]/).at(-1).trim().toLowerCase();
  return name.length <= 128 && !/[\x00-\x1f]/.test(name) ? name : '';
}

// Use the existing audio session list only when a reminder falls due. A browser
// with active audio might be hosting a web meeting, even while in the background.
function busyAudio(apps) {
  return apps.some(app => app.active && [app.id, app.name].some(v => CALL.test(v) || BROWSER.test(v)));
}

class UsageHistory {
  constructor(file, now = Date.now) {
    this.file = file;
    this.now = now;
    this.days = new Map();
    this.enabled = false;
    this.reminders = new Set();
    this.next = new Map();
    this.activeMs = 0;
    this.day = calendarDay(now());
    this.lastWrite = now();
    this.dirty = false;
    this.paused = false;
    this.previous = null;
    this.failed = false;
    try {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (data.version !== 1 || !Array.isArray(data.days) || !Array.isArray(data.reminders)) return;
      for (const [day, rows] of data.days) {
        if (!Number.isInteger(day) || day < this.day - 29 || day > this.day) continue;
        for (const [name, game, ms] of rows) {
          if (identity(name) === name && name && typeof game === 'boolean' && Number.isFinite(ms) && ms > 0) {
            this.add(day,name,game,Math.min(ms,DAY));
          }
        }
      }
      this.enabled = data.enabled === true;
      for (const key of data.reminders) if (Object.hasOwn(REMINDERS,key)) this.reminders.add(key);
      this.dirty = false;
    } catch (error) {
      this.days.clear();
      this.failed = error.code !== 'ENOENT';
    }
  }

  get interested() { return this.enabled || this.reminders.size > 0; }

  add(day,name,game,ms) {
    const rows = this.days.get(day) ?? new Map();
    const key = Number(game) + name;
    if (rows.size >= 256 && !rows.has(key)) return;
    rows.set(key,[name,game,(rows.get(key)?.[2] ?? 0) + ms]);
    this.days.set(day,rows);
    this.dirty = true;
  }

  observe(foreground, games, idleSeconds, quiet) {
    if (!this.interested || this.paused) return null;
    const at = this.now();
    const day = calendarDay(at);
    if (day !== this.day) {
      this.day = day;
      this.next.clear();
      this.activeMs = 0;
      for (const d of this.days.keys()) if (d < day - 29 || d > day) {
        this.days.delete(d);
        this.dirty = true;
      }
    }
    const last = this.previous;
    const name = foreground?.shell ? '' : identity(foreground?.executable);
    const game = Boolean(name && games?.has(name));
    const active = idleSeconds < 60;
    this.previous = { at, day, name, game, active };
    const delta = last ? at - last.at : 0;
    // A long gap may include sleep or a lost hook. Never extrapolate it.
    if (!last || delta <= 0 || delta > 5000) return null;
    const todayMs = day === last.day ? delta : Math.min(delta, at - new Date(at).setHours(0,0,0,0));
    if (this.enabled && last.name) {
      if (delta > todayMs) this.add(last.day,last.name,last.game,delta - todayMs);
      if (todayMs > 0) this.add(day,last.name,last.game,todayMs);
    }
    if (at - this.lastWrite >= 60000) this.flush();
    if (!active || !last.active || !this.reminders.size) return null;
    this.activeMs += todayMs;
    for (const key of this.reminders) {
      const interval = REMINDERS[key] * 60000;
      if (this.activeMs < (this.next.get(key) ?? interval)) continue;
      this.next.set(key,this.activeMs + interval);
      if (!name || game || last.game || CALL.test(name) || quiet()) return null;
      // Do not stack two prompts on consecutive polls.
      for (const k of this.reminders) {
        const next = this.next.get(k) ?? REMINDERS[k] * 60000;
        this.next.set(k,Math.max(next,this.activeMs + 120000));
      }
      return key;
    }
    return null;
  }

  pause(paused = true) {
    this.paused = paused;
    this.previous = null;
    if (paused) this.flush();
  }

  flush() {
    this.lastWrite = this.now();
    if (!this.dirty) return;
    try {
      const days = [...this.days].map(([day, rows]) => [day,[...rows.values()]]);
      writeAtomic(this.file, JSON.stringify({version:1,enabled:this.enabled,reminders:[...this.reminders],days}));
      this.failed = this.dirty = false;
    } catch { this.failed = true; }
  }

  command(command) {
    const { type, period = 1, key, enabled } = command ?? {};
    if (![1,7,30].includes(period)) throw new Error('Invalid period');
    if (type !== 'read') {
      if (type === 'clear') this.days.clear();
      else if (type === 'track' && typeof enabled === 'boolean') this.enabled = enabled;
      else if (type === 'remind' && Object.hasOwn(REMINDERS,key) && typeof enabled === 'boolean') {
        if (enabled) this.reminders.add(key);
        else this.reminders.delete(key);
        this.next.set(key,this.activeMs + REMINDERS[key]*60000);
      } else throw new Error('Invalid usage setting');
      this.previous = null;
      this.dirty = true;
      this.flush();
    }
    const rows = new Map();
    const today = calendarDay(this.now());
    for (const [day, data] of this.days) {
      if (day <= today - period || day > today) continue;
      for (const [id,[name,game,ms]] of data) {
        rows.set(id,{ name,game,ms:(rows.get(id)?.ms ?? 0) + ms });
      }
    }
    return { enabled:this.enabled, reminders:[...this.reminders], failed:this.failed,
      rows:[...rows.values()].sort((a,b) => b.ms - a.ms) };
  }
}

module.exports = { UsageHistory, busyAudio };
