// @ts-check
'use strict';

const { createHash } = require('node:crypto');
const { readMonitorConfig, openMonitorConfig } = require('./monitoring-config');

const { readResponseText } = require('./response-text');
const { paths, requestFor, grafanaResult, netdataResult, lokiResult } = require('./monitoring-providers');

const MAX_SOURCES = 4;
const MAX_METRICS = 4;
const MAX_BYTES = 128 * 1024;
const MAX_PARALLEL = 2;
const REQUEST_BUDGET = 6_000;
const ID = /^[a-z0-9][a-z0-9_-]{0,31}$/;
const LOOPBACK = /^(?:localhost|127(?:\.\d{1,3}){3}|\[::1\])$/;
const BEARER_ENV = /^LASTRA_PROMETHEUS_[A-Z0-9_]{1,48}$/;
const BEARER = /^[A-Za-z0-9._~+/-]+={0,2}$/;
const SECRET_PARAMETER = /^(?:access[_-]?token|auth(?:orization)?|api[_-]?key|password|token)$/i;
const DECIMAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const rowKey = (source, metric) => source + ':' + metric;
const text = (value, max) => typeof value === 'string' && value === value.trim() && value.length > 0 && value.length <= max
  && !/[\p{Cc}\p{Cf}]/u.test(value);
const object = (value, fields) => value && typeof value === 'object' && !Array.isArray(value)
  && Object.keys(value).every((key) => fields.includes(key));

function parseUrl(value, dashboard = false, provider = 'prometheus') {
  let url;
  try { if (text(value, 2_048)) url = new URL(value); } catch {}
  if (!url || !(url.protocol === 'https:' || (url.protocol === 'http:' && LOOPBACK.test(url.hostname)))
      || url.username || url.password) throw new Error('Use HTTPS or a loopback HTTP URL without credentials.');
  if (dashboard) {
    const secrets = [...url.searchParams.keys(), ...new URLSearchParams(url.hash.slice(1)).keys()];
    if (secrets.some((key) => SECRET_PARAMETER.test(key))) throw new Error('Remove credentials from the dashboard link.');
    return url.href;
  }
  if (url.search || url.hash) throw new Error('Use the Prometheus base URL before the API path or query values.');
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  return new URL(paths[provider], url).href;
}

function normalizePrometheus(config) {
  const interval = config?.intervalSeconds ?? 15;
  if (!object(config, ['version', 'intervalSeconds', 'sources']) || config.version !== 1
      || !Number.isInteger(interval) || interval < 10 || interval > 60
      || !Array.isArray(config.sources) || config.sources.length > MAX_SOURCES) {
    throw new Error('Use version 1, up to four sources, and a refresh interval from 10 to 60 seconds.');
  }
  const sourceIds = new Set();
  const sources = config.sources.map((source) => {
    const { id, name, url, bearerEnv, dashboard, metrics, provider = 'prometheus', datasource, includeText } = source ?? {};
    if (!object(source, ['id', 'name', 'url', 'bearerEnv', 'dashboard', 'metrics', 'provider', 'datasource', 'includeText'])
        || typeof provider !== 'string' || !Object.hasOwn(paths, provider)
        || (provider === 'grafana' ? typeof datasource !== 'string' || !/^[a-zA-Z0-9_-]{1,40}$/.test(datasource) : datasource !== undefined)
        || (provider === 'loki' ? !dashboard || (includeText !== undefined && typeof includeText !== 'boolean') : includeText !== undefined)
        || typeof id !== 'string'
        || !ID.test(id) || sourceIds.has(id) || !text(name, 60)
        || (bearerEnv !== undefined && (typeof bearerEnv !== 'string' || !BEARER_ENV.test(bearerEnv)))
        || !Array.isArray(metrics) || !metrics.length || metrics.length > MAX_METRICS) {
      throw new Error('Give each source a unique ID, a name, and one to four metrics. Optional bearer variable names start with LASTRA_PROMETHEUS_.');
    }
    sourceIds.add(id);
    const metricIds = new Set();
    const selected = metrics.map((metric) => {
      const { id, name, query, host, service, unit = '', dimension, display } = metric ?? {};
      if (!object(metric, ['id', 'name', 'query', 'host', 'service', 'unit', 'dimension', 'display'])
          || (provider === 'netdata' ? !text(dimension, 100) || /[|,*]/.test(dimension) : dimension !== undefined)
          || (provider === 'loki' && (!/^\{[^{}]+\}$/.test(query) || display !== undefined || unit))
          || (display !== undefined && !['availability','backup','free-space','ups'].includes(display))
          || typeof id !== 'string'
          || !ID.test(id) || metricIds.has(id) || !text(name, 60) || !text(query, 2048)
          || !text(host, 48) || !text(service, 48) || (unit !== '' && !text(unit, 20))) {
        throw new Error('Give each metric a unique ID, a host, a service, a name, and a compatible query.');
      }
      metricIds.add(id);
      return { id, name, query, host, service, unit, dimension, display };
    });
    return { id, name, provider, datasource, includeText, endpoint: parseUrl(url, false, provider), bearerEnv, dashboard: dashboard === undefined ? null : parseUrl(dashboard, true),
      metrics: selected };
  });
  return { interval: interval * 1_000, sources };
}

function queryResult(response) {
  const { resultType, result } = response?.data ?? {};
  if (response?.status !== 'success' || !Array.isArray(result)) return { status: 'invalid-result' };
  if (resultType === 'vector' && result.length !== 1) return { status: result.length ? 'multiple-series' : 'empty' };
  const reading = resultType === 'scalar' ? result : resultType === 'vector' ? result[0]?.value : undefined;
  if (!Array.isArray(reading) || reading.length !== 2 || !Number.isFinite(reading[0])
      || typeof reading[1] !== 'string' || !DECIMAL.test(reading[1])) return { status: 'invalid-result' };
  const value = Number(reading[1]);
  return Number.isFinite(value) ? { status: 'ready', value } : { status: 'invalid-result' };
}

function dashboardRevision(source) {
  return source.dashboard ? hash([source.id, source.dashboard]).slice(0, 24) : null;
}

class PrometheusView {
  /**
   * @param {string} file
   * @param {{ fetcher?: typeof globalThis.fetch, env?: NodeJS.ProcessEnv, now?: () => number, openConfig?: (file: string) => any,
   *   openExternal?: (url: string) => Promise<unknown>, canRead?: () => boolean }} [options]
   */
  constructor(file, { fetcher = globalThis.fetch, env = process.env, now = Date.now, openConfig, openExternal, canRead = () => true } = {}) {
    this.file = file;
    this.fetcher = fetcher;
    this.env = env;
    this.now = now;
    this.openConfig = openConfig;
    this.openExternal = openExternal;
    this.canRead = canRead;
  }

  settings() { return readMonitorConfig(this.file, 'Prometheus', normalizePrometheus); }

  configuration() {
    const settings = this.settings();
    if (!settings.sources?.length) return null;
    const tokens = settings.sources.map(({ bearerEnv }) => {
      const token = bearerEnv ? this.env[bearerEnv] : null;
      return typeof token === 'string' && token.length <= 4096 && BEARER.test(token) ? token : null;
    });
    return { ...settings, tokens, signature: hash([settings, tokens]) };
  }

  stop() {
    this.pending?.controller.abort();
    this.pending = null;
  }

  reset() {
    this.stop();
    this.cached = null;
  }

  async query(source, metric, token, signal) {
    if (source.bearerEnv && !token) return { status: 'authentication' };
    if (signal.aborted || !this.canRead()) return { status: 'unavailable' };
    try {
      const now = this.now();
      const { url, method, body } = requestFor(source, metric, now);
      const response = await this.fetcher(url, {
        method, redirect: 'error', signal, credentials: 'omit', cache: 'no-store',
        headers: { Accept: 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}),
          ...(source.provider === 'grafana' ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body } : {}),
      });
      if (!response.ok) {
        void response.body?.cancel().catch(() => {});
        return { status: response.status === 401 || response.status === 403 ? 'authentication'
          : response.status >= 400 && response.status < 500 ? 'invalid-result' : 'unavailable' };
      }
      const payload = JSON.parse(await readResponseText(response, MAX_BYTES));
      if (source.provider === 'grafana') return grafanaResult(payload);
      if (source.provider === 'netdata') return netdataResult(payload);
      if (source.provider === 'loki') return lokiResult(payload, source.includeText, now);
      return queryResult(payload);
    } catch { return { status: 'unavailable' }; }
  }

  async collect(config, signal, previous) {
    const metrics = config.sources.flatMap((source, index) => source.metrics.map((metric) => ({ source, metric, token: config.tokens[index] })));
    const rows = new Map();
    for (let offset = 0; offset < metrics.length; offset += MAX_PARALLEL) {
      await Promise.all(metrics.slice(offset, offset + MAX_PARALLEL).map(async ({ source, metric, token }) => {
        const key = rowKey(source.id, metric.id);
        const sample = await this.query(source, metric, token, signal);
        const { status } = sample;
        const prior = previous?.get(key);
        if (status === 'ready') rows.set(key, { ...sample, updatedAt: this.now() });
        else if (source.provider !== 'loki' && status === 'unavailable' && prior?.updatedAt !== undefined && this.now() - prior.updatedAt <= config.interval * 3) {
          rows.set(key, { ...prior, status: 'cached' });
        } else rows.set(key, { status });
      }));
    }
    const sources = config.sources.map((source) => ({
      id: source.id, name: source.name, provider: source.provider, dashboardRevision: dashboardRevision(source),
      metrics: source.metrics.map(({ id, name, host, service, unit, display }) =>
        ({ id, name, host, service, unit, display, ...rows.get(rowKey(source.id, id)) })),
    }));
    return { rows, snapshot: { status: 'ready', sources } };
  }

  async snapshot() {
    if (!this.canRead()) {
      this.stop();
      return { status: 'unavailable' };
    }
    let config;
    try { config = this.configuration(); }
    catch (error) { this.reset(); return { status: 'invalid', message: error.message }; }
    if (!config) { this.reset(); return { status: 'disabled' }; }
    if (this.pending?.signature === config.signature) return this.pending.promise;
    if (this.pending || (this.cached && this.cached.signature !== config.signature)) this.reset();
    if (this.cached && this.now() - this.cached.at < config.interval) return this.cached.snapshot;
    const ticket = { signature: config.signature, controller: new AbortController() };
    const signal = AbortSignal.any([ticket.controller.signal, AbortSignal.timeout(REQUEST_BUDGET)]);
    const previous = this.cached?.rows;
    this.pending = ticket;
    ticket.promise = this.collect(config, signal, previous).then((result) => {
      let current;
      try { current = this.configuration(); } catch {}
      if (this.pending !== ticket || !this.canRead() || current?.signature !== ticket.signature) return { status: 'loading' };
      this.cached = { ...result, signature: ticket.signature, at: this.now() };
      return result.snapshot;
    }).finally(() => { if (this.pending === ticket) this.pending = null; });
    return ticket.promise;
  }

  /** @param {{ action?: string, id?: string, revision?: any, at?: number, metricId?: string }} [command] */
  async change({ action, id, revision, at, metricId } = {}) {
    if (action === 'stop') { this.stop(); return { ok: true }; }
    if (action === 'configure') return openMonitorConfig(this.file, 'Prometheus', 'sources', this.openConfig);
    if (!['open-dashboard','open-event'].includes(action) || typeof id !== 'string' || !ID.test(id)
        || typeof revision !== 'string' || !/^[a-f0-9]{24}$/.test(revision)) throw new Error('Choose a configured Prometheus dashboard.');
    if (!this.canRead()) throw new Error('Open the Prometheus view to use its dashboard link.');
    const source = this.settings().sources?.find((item) => item.id === id);
    if (!source?.dashboard || dashboardRevision(source) !== revision) throw new Error('The dashboard link changed. Read the current connection again.');
    if (action === 'open-event') {
      const row = this.cached?.rows.get(rowKey(id, metricId));
      if (source.provider !== 'loki' || this.cached?.signature !== this.configuration()?.signature ||
          !Number.isSafeInteger(at) || this.now() - at > 900000 || at > this.now() || !row?.events?.some(event => event.at === at)) {
        throw Error('This log entry is no longer available.');
      }
      const target = new URL(source.dashboard);
      target.searchParams.set('from', String(at - 30000));
      target.searchParams.set('to', String(at + 30000));
      await this.openExternal(target.href);
    } else await this.openExternal(source.dashboard);
    return { ok: true };
  }
}

module.exports = { PrometheusView, normalizePrometheus, queryResult };
