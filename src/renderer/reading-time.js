'use strict';

{
  const clocks = new Map();

  function readingTime(stamp) {
    if (!Number.isFinite(stamp) || stamp <= 0 || stamp > 8.64e15) return '';
    const language = typeof window === 'object' ? window.LastraI18n?.language : undefined;
    if (!clocks.has(language)) clocks.set(language, new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    return clocks.get(language).format(stamp);
  }

  function lastReading(stamp) {
    const time = readingTime(stamp);
    if (!time) return '';
    return typeof window === 'object' && window.LastraI18n
      ? window.LastraI18n.t('Updated {time}', { time }) : 'Updated ' + time;
  }

  /**
   * When a live metric was measured, how long it stays fresh and which provider supplied it.
   * CPU and RAM come from the operating system. Hardware metrics follow the sample's hardware source unless the
   * metric names its own (`metricSources`), as an Intel IPF CPU temperature next to LibreHardwareMonitor GPU data does.
   * @param {any} sample
   * @param {string} metric
   * @returns {{ at: number | undefined, maxAge: number, provider: string | undefined }}
   */
  function readingClock(sample, metric) {
    if (metric === 'cpu' || metric === 'ram') return { at: sample?.sampledAt, maxAge: 3_000, provider: 'system' };
    const own = sample?.metricSources?.[metric];
    if (own && typeof own === 'object') return { at: own.at, maxAge: own.staleMs ?? 6_000, provider: own.source };
    return { at: sample?.hardwareAt, maxAge: sample?.hardwareStaleMs ?? 6_000, provider: sample?.hardwareSource };
  }

  const api = { readingTime, lastReading, readingClock };
  if (typeof module === 'object') module.exports = api;
  else window.LastraReadingTime = api;
}
