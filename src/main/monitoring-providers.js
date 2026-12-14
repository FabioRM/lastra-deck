// @ts-check
'use strict';

const paths = { prometheus: 'api/v1/query', grafana: 'api/ds/query', netdata: 'api/v1/data', loki: 'loki/api/v1/query_range' };
const invalid = { status: 'invalid-result' };
const empty = { status: 'empty' };
const multiple = { status: 'multiple-series' };
const scalar = value => Number.isFinite(value) ? { status: 'ready', value } : invalid;

function requestFor(source, metric, now) {
  const url = new URL(source.endpoint);
  const { query } = metric;
  if (source.provider === 'netdata') {
    url.search = new URLSearchParams({ chart: query, dimensions: metric.dimension, format: 'json',
      after: '-60', points: '1', group: 'average' }).toString();
    return { url: url.href, method: 'GET' };
  }
  if (source.provider === 'loki') {
    url.search = new URLSearchParams({ query: query + ' |~ "(?i)error|fatal|exception|panic|critical"',
      start: (now - 900000) + '000000', end: now + '000000', limit: '5', direction: 'backward' }).toString();
    return { url: url.href, method: 'GET' };
  }
  if (source.provider === 'grafana') {
    const body = JSON.stringify({ from: 'now-5m', to: 'now', queries: [{ refId: 'A', datasource: { uid: source.datasource, type: 'prometheus' },
      expr: query, instant: true, range: false, format: 'time_series', maxDataPoints: 1 }] });
    return { url: url.href, method: 'POST', body };
  }
  return { url: url.href, method: 'POST', body: new URLSearchParams({ query, timeout: '3s', limit: '2' }) };
}

function grafanaResult(payload) {
  const result = payload?.results?.A;
  if (!Array.isArray(result?.frames) || result.error) return invalid;
  if (result.frames.length !== 1) return result.frames.length ? multiple : empty;
  const frame = result.frames[0];
  const fields = frame?.schema?.fields;
  const columns = frame?.data?.values;
  if (!Array.isArray(fields) || !Array.isArray(columns) || fields.length !== columns.length) return invalid;
  const numbers = columns.filter((_,index) => fields[index]?.type === 'number');
  if (numbers.length !== 1) return numbers.length ? multiple : invalid;
  const values = numbers[0];
  if (!Array.isArray(values)) return invalid;
  return values.length ? scalar(values.at(-1)) : empty;
}

function netdataResult(payload) {
  if (!Array.isArray(payload?.labels) || !Array.isArray(payload.data)) return invalid;
  if (!payload.data.length) return empty;
  if (payload.labels.length > 2) return multiple;
  const [row] = payload.data;
  if (payload.labels.length !== 2 || !Array.isArray(row) || row.length !== 2) return invalid;
  return scalar(row[1]);
}

function lokiResult(payload, includeText, now) {
  const data = payload?.data;
  if (payload?.status !== 'success' || data?.resultType !== 'streams' || !Array.isArray(data.result)) return invalid;
  const events = [];
  for (const stream of data.result) {
    if (!Array.isArray(stream?.values)) return invalid;
    for (const pair of stream.values) {
      if (!Array.isArray(pair) || typeof pair[0] !== 'string' || !/^\d{19}$/.test(pair[0]) || typeof pair[1] !== 'string') continue;
      const at = Number(pair[0].slice(0,13));
      if (at < now - 900000 || at > now) continue;
      const line = pair[1].slice(0,500).replace(/[\p{Cc}\p{Cf}]/gu,' ').trim();
      const sensitive = /password|passwd|secret|token|cookie|authorization|bearer|api[-_ ]?key|private key/i.test(line);
      events.push({ at, text: includeText && !sensitive ? line.slice(0,180) : '' });
    }
  }
  return { status: 'ready', events: events.sort((a,b) => b.at - a.at).slice(0,5) };
}

module.exports = { paths, requestFor, grafanaResult, netdataResult, lokiResult };
