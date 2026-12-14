// @ts-check
'use strict';

const MINUTE = 60_000, MAX_WATTS = 20_000;
const scopes = ['pc', 'components'];

// Each minute holds elapsed milliseconds and integrated watt-milliseconds per scope.
// The two totals overlap. Never add them together or fill missing PSU time with component data.
class EnergyHistory {
  constructor() {
    this.rows = [];
    this.previous = null;
  }

  restore(rows, now) {
    this.rows = [];
    this.previous = null;
    if (!Array.isArray(rows)) return;
    for (const row of rows.slice(-1441)) {
      if (!Array.isArray(row) || row.length !== 5 || !row.every(Number.isSafeInteger)) continue;
      const start = row[0]*MINUTE;
      if (start < 0 || start > now || row[0] <= (this.rows.at(-1)?.[0] ?? -1)) continue;
      if ([1,3].some(i => row[i] < 0 || row[i] > Math.min(MINUTE,now-start)
          || row[i+1] < 0 || row[i+1] > row[i]*MAX_WATTS)) continue;
      this.rows.push(row);
    }
  }

  prune(cutoff) {
    const first = Math.floor(cutoff/MINUTE);
    const length = this.rows.length;
    while (this.rows.length && (this.rows[0][0] < first || this.rows.length > 1441)) this.rows.shift();
    return length !== this.rows.length;
  }

  record(point) {
    const previous = this.previous;
    if (!point) { this.previous = null; return false; }
    if (previous && point.at <= previous.at) return false;
    this.previous = point;
    if (!previous || !Number.isSafeInteger(point.at) || !Number.isSafeInteger(previous.at)) return false;
    const dt = point.at - previous.at;
    if (!(dt <= Math.min(point.maxGap,previous.maxGap,MINUTE))) return false;
    let changed = false;
    for (const [index,scope] of scopes.entries()) {
      const a = previous[scope], b = point[scope];
      if (!a || !b || a.id !== b.id || ![a.watts,b.watts].every(w => Number.isFinite(w) && w >= 0 && w <= MAX_WATTS)) continue;
      const offset = 1+2*index;
      const watts = t => a.watts+(b.watts-a.watts)*((t-previous.at)/dt);
      for (let from = previous.at; from < point.at;) {
        const minute = Math.floor(from/MINUTE);
        const end = Math.min(point.at,(minute+1)*MINUTE);
        let row = this.rows.at(-1);
        if (!row || row[0] < minute) {
          row = [minute,0,0,0,0];
          this.rows.push(row);
        } else if (row[0] > minute) row = this.rows.at(-2);
        if (row?.[0] === minute && row[offset]+end-from <= MINUTE) {
          row[offset] += end-from;
          row[offset+1] += Math.round((end-from)*(watts(from)+watts(end))/2);
          changed = true;
        }
        from = end;
      }
    }
    return changed;
  }

  summary(range, now) {
    const end = Math.floor(now/MINUTE);
    const totals = [0,0,0,0];
    for (const row of this.rows) {
      if (row[0] >= end || row[0] < end-range/MINUTE) continue;
      for (let i=0;i<4;i++) totals[i] += row[i+1];
    }
    return scopes.flatMap((scope,i) => totals[2*i] ? [{
      scope, end: end*MINUTE, range, covered: totals[2*i], kWh: totals[2*i+1]/3_600_000_000,
    }] : []);
  }
}

module.exports = { EnergyHistory };
