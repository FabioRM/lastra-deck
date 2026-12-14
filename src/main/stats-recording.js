// @ts-check
'use strict';

// Only numeric data and fixed identifiers leave the process. A change of foreground target
// starts a new frame segment without recording application names, titles, paths or window IDs.
const FIELDS = {
  cpu: '%', ram: '%', gpu: '%', cpuTemp: '°C', gpuTemp: '°C', cpuPower: 'W', gpuPower: 'W',
  fps: 'FPS', fpsMin: 'FPS', fpsLow: 'FPS', frameMs: 'ms', frame95: 'ms', frame99: 'ms',
};
const MAX_SAMPLES = 3600;

class StatsRecording {
  constructor(now = Date.now) {
    this.now = now;
    this.clear();
  }

  clear() {
    this.active = false;
    this.started = this.ended = null;
    this.rows = [];
    this.segment = 0;
    this.target = null;
    this.ranges = new Map();
    this.stamps = new Map();
  }

  start() {
    if (this.active || this.rows.length) return false;
    this.started = this.now();
    this.active = true;
    return true;
  }

  stop() {
    if (this.active) this.ended = this.now();
    this.active = false;
    this.target = null;
  }

  record(snapshot, target) {
    if (!this.active) return;
    const now = this.now(), last = this.rows.at(-1);
    if (now < this.started || now - this.started >= 3600000) { this.stop(); return; }
    if (last && now - last.at < 950) return;
    if (target !== this.target) {
      this.target = target;
      if (target) this.segment++;
    }
    const row = { at: now, segment: target ? this.segment : null, values: new Map() };
    const items = new Map();
    for (const item of [...snapshot.readings, ...snapshot.overview]) {
      if (Object.hasOwn(FIELDS, item.id)) items.set(item.id, item);
      if (item.group === 'gpu' && item.unit === '°C' && /^(GPU Core|GPU Temperature)$/i.test(item.name) &&
        !items.has('gpuTemp')) items.set('gpuTemp', item);
    }
    for (const [id, item] of items) {
      if (item.status !== 'live' || !Number.isFinite(item.at) || item.at > now || item.at < this.started ||
        item.at <= (this.stamps.get(id) ?? -Infinity) || !Number.isFinite(item.value) || item.unit !== FIELDS[id]) continue;
      this.stamps.set(id, item.at);
      row.values.set(id, item.value);
      const range = this.ranges.get(id) ?? { id, unit: FIELDS[id], min: Infinity, max: -Infinity, total: 0, count: 0 };
      range.min = Math.min(range.min, item.value);
      range.max = Math.max(range.max, item.value);
      range.total += item.value;
      range.count++;
      this.ranges.set(id, range);
    }
    this.rows.push(row);
    if (this.rows.length >= MAX_SAMPLES) this.stop();
  }

  snapshot() {
    return { active: this.active, count: this.rows.length,
      seconds: this.started == null ? 0 : Math.max(0, Math.floor(((this.ended ?? this.now()) - this.started) / 1000)),
      ranges: [...this.ranges.values()].map(({ total, ...rest }) => ({ ...rest, mean: total / rest.count })) };
  }

  csv() {
    const keys = Object.keys(FIELDS);
    const lines = [['utc', 'frame_segment', ...keys.map(id => id + ' (' + FIELDS[id] + ')')].join(',')];
    for (const row of this.rows) {
      lines.push([new Date(row.at).toISOString(), row.segment, ...keys.map(id => row.values.get(id))].join(','));
    }
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }
}

module.exports = { StatsRecording };
