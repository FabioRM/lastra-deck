'use strict';

{
  const MAX_AGE = 15 * 60_000;
  const METRICS = ['cpu', 'ram', 'gpu', 'cpuTemp', 'gpuTemp'];
  const readingClock = (sample, metric) =>
    (typeof module === 'object' ? require('./reading-time') : window.LastraReadingTime).readingClock(sample, metric);

  function summarize({ count, total, peak }) {
    return count === 0 ? null : { average: total / count, peak };
  }

  class TelemetryHistory {
    // Two adjacent windows ending at the sensor's own last observation. Both the built-in
    // metrics and selected hardware sensors supply sorted points in their original units.
    static calculate(shape, points, at, maxAge, now = Date.now()) {
      if (!['mean30', 'peak30', 'low30', 'change30'].includes(shape)) return undefined;
      if (!Number.isFinite(at) || !Number.isFinite(maxAge) || at > now || now - at >= maxAge || !points?.length) return null;
      const start = at - (shape === 'change30' ? 60_000 : 30_000);
      let total = 0, count = 0, previous = 0, priorCount = 0, newest = null;
      let min = Infinity, max = -Infinity;
      for (let i = points.length - 1; i >= 0; i--) {
        const [time, value] = points[i];
        if (time <= start) break;
        if (!Number.isFinite(time) || !Number.isFinite(value) || time > at ||
          (newest === null ? at !== time : newest - time >= maxAge || newest <= time)) return null;
        newest = time;
        if (time <= at - 30_000) {
          previous += value;
          priorCount++;
        } else {
          total += value;
          count++;
          min = Math.min(min, value);
          max = Math.max(max, value);
        }
      }
      if (newest === null || newest - start >= maxAge || !count) return null;
      if (shape === 'change30') return priorCount ? total / count - previous / priorCount : null;
      return shape === 'peak30' ? max : shape === 'low30' ? min : total / count;
    }

    constructor(series = null) {
      this.series = series ?? Object.fromEntries(METRICS.map((name) => [name, []]));
    }

    record(sample) {
      const now = sample.sampledAt;
      if (!Number.isFinite(now)) return;

      for (const name of METRICS) {
        this.recordPoint(name, readingClock(sample, name).at, sample[name], now);
      }
    }

    recordPoint(metric, time, value, now) {
      const points = this.series[metric] ??= [];
      const cutoff = now - MAX_AGE;
      if (Number.isFinite(time) && time >= cutoff && (!points.length || time > points.at(-1)[0])) {
        points.push([time, Number.isFinite(value) ? value : null]);
      }
      while (points.length && points[0][0] < cutoff) points.shift();
    }

    compare(metric, now, rangeMs) {
      const start = now - rangeMs;
      const middle = start + rangeMs / 2;
      const previous = { count: 0, total: 0, peak: -Infinity };
      const latest = { count: 0, total: 0, peak: -Infinity };
      for (const [time, reading] of this.series[metric] ?? []) {
        if (!Number.isFinite(time) || !Number.isFinite(reading) || time < start || time > now) continue;
        const window = time < middle ? previous : latest;
        window.count++;
        window.total += reading;
        window.peak = Math.max(window.peak, reading);
      }
      return { latest: summarize(latest), previous: summarize(previous) };
    }
  }

  if (typeof module === 'object') module.exports = { TelemetryHistory };
  else window.TelemetryHistory = TelemetryHistory;
}
