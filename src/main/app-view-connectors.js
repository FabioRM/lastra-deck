// @ts-check
'use strict';

const { createHash, randomUUID } = require('node:crypto');
const { commandSpec, sendCommand } = require('./connector-commands');
const { readMonitorConfig } = require('./monitoring-config');
const { normalizeSources } = require('./widget-sources');

const { follows, fixtures } = require('./sports-fixtures');
const sourceName = 'Markets';
const revisionOf = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const alertId = market => 'markets:' + market.slot + ':' + market.symbol;
const field = /^[\w-]{1,60}(?:\.[\w-]{1,60}){0,7}$/;

function settings(raw) {
  const sources = normalizeSources(raw);
  const { commands = [], markets = [] } = raw;
  if (!Array.isArray(commands) || !Array.isArray(markets) || commands.length > 16 || markets.length > 24) {
    throw Error('Use up to 16 commands and 24 symbols.');
  }
  const actions = commands.map(commandSpec);
  if (new Set(actions.map(x => x.id)).size !== actions.length) throw Error('Use unique command IDs.');
  const used = new Set();
  const listings = markets.map(item => {
    const { slot, symbol, kind, currency, threshold, delayed = false, price, change, history, time } = item ?? {};
    if (!sources.some(s => s.kind === 'json' && s.slot === slot) || typeof symbol !== 'string' ||
        !/^[A-Z0-9.^/_-]{1,24}$/.test(symbol) || !['stock','index','crypto','fx'].includes(kind) ||
        typeof currency !== 'string' || !/^[A-Z]{3,8}$/.test(currency) || used.has(alertId(item)) ||
        typeof delayed !== 'boolean' || (threshold !== undefined && (!Number.isFinite(threshold) || threshold <= 0 || threshold > 10000)) ||
        ![price,change,history,time].every(path => typeof path === 'string' && field.test(path))) {
      throw Error('Check market symbols, JSON slots, prices, percentages, history and timestamps.');
    }
    used.add(alertId(item));
    return { slot, symbol, kind, currency, threshold, delayed, price, change, history, time };
  });
  return { sources, commands:actions, markets:listings, sports:follows(raw.sports ?? [],sources), revision:revisionOf(raw) };
}

function quote(market, source, body, state, now) {
  const { symbol, kind, currency, threshold, delayed } = market;
  const row = { symbol, kind, currency, threshold, delayed, provider:source.label, host:new URL(source.url).hostname };
  const lookup = path => path.split('.').reduce((value, key) =>
    value && typeof value === 'object' && Object.hasOwn(value,key) ? value[key] : undefined,body);
  const price = lookup(market.price), change = lookup(market.change), history = lookup(market.history);
  const stamp = lookup(market.time);
  const at = typeof stamp === 'string' && /(?:Z|[+-]\d\d:\d\d)$/.test(stamp) ? Date.parse(stamp) : stamp;
  if (!Number.isFinite(price) || price < 0 || !Number.isFinite(change) || !Array.isArray(history) || history.length < 2 ||
      !Number.isSafeInteger(at) || at <= 0 || at > now + 60000 || !['ready','stale'].includes(state)) {
    return { ...row, status:'unavailable' };
  }
  const points = history.slice(-90);
  if (!points.every(value => Number.isFinite(value) && value >= 0)) return { ...row, status:'unavailable' };
  const stale = state !== 'ready' || now - at > 30 * 60000;
  return { ...row, price, change, points, at, status:stale ? 'stale' : delayed ? 'delayed' : 'ready' };
}

class ConnectorsView {
  constructor(sources,{ alerts, canRead, canWrite, now = Date.now, send = sendCommand }) {
    this.sources = sources;
    this.alerts = alerts;
    this.canRead = canRead;
    this.canWrite = canWrite;
    this.now = now;
    this.send = send;
    this.generation = 0;
  }

  config() {
    const result = readMonitorConfig(this.sources.file,'Widget sources',settings);
    return Array.isArray(result) ? settings({version:1,sources:[]}) : result;
  }

  stop() {
    this.generation++;
    this.challenge = null;
    this.revision = null;
    this.controller?.abort();
  }

  async snapshot() {
    if (!this.canRead()) { this.stop(); return {status:'unavailable'}; }
    try {
      const { sources, commands, markets, sports, revision } = this.config();
      if (this.revision !== revision) this.stop();
      const generation = this.generation;
      this.revision = revision;
      const readings = new Map();
      let index = 0;
      const current = () => generation === this.generation && this.canRead();
      const worker = async () => {
        while (index < sources.length && current()) {
          const {kind,slot} = sources[index++];
          const activeSports = sports.some(row => row.slot === slot);
          readings.set(slot,await this.sources.read(kind,slot,activeSports));
        }
      };
      await Promise.all([worker(),worker(),worker()]);
      if (!current() || this.config().revision !== revision) return {status:'unavailable'};
      const rows = sources.map(({label,slot,kind}) => {
        const {status,value,at,rows} = readings.get(slot);
        return { label,slot,kind,status,at,value:value ?? rows?.[0]?.title };
      });
      const quotes = markets.map(market => {
        const source = sources.find(item => item.slot === market.slot);
        const row = quote(market,source,this.sources.marketBody(source),readings.get(market.slot).status,this.now());
        if ('change' in row && row.threshold && ['ready','delayed'].includes(row.status)) {
          const active = Math.abs(row.change) >= row.threshold;
          const detail = row.change.toFixed(2) + '% · ' + row.provider + (row.delayed ? ' · delayed' : '') + ' · ' + new Date(row.at).toISOString();
          this.alerts.update({id:alertId(market), name:market.symbol, source:sourceName, viewId:'connectors', targetId:undefined},
            active ? 'active' : 'recovered',detail);
        }
        return row;
      });
      this.alerts.retireMissing(sourceName,markets.filter(item => item.threshold).map(alertId));
      const competitions = sports.map(follow => {
        const source = sources.find(item => item.slot === follow.slot);
        const reading = readings.get(follow.slot);
        return {...fixtures(follow,this.sources.marketBody(source),reading.status,this.now()),at:reading.at};
      });
      return { status:rows.length || commands.length ? 'ready' : 'setup', revision, rows, quotes, competitions,
        commands:commands.map(({id,kind,label,destination}) => ({id,kind,label,destination})) };
    } catch (error) {
      this.stop();
      return { status:'invalid', message:error.message };
    }
  }

  async change({action,id,revision,confirmation}) {
    if (action === 'stop') { this.stop(); return {ok:true}; }
    if (!this.canRead() || !this.canWrite()) throw Error('Open Connectors with controls enabled.');
    const previous = this.challenge;
    this.challenge = null;
    if (action === 'cancel') return {ok:true};
    if (this.controller) throw Error('Wait for the current command.');
    if (action === 'configure') return this.sources.configure();
    const config = this.config();
    const command = config.commands.find(item => item.id === id);
    const changed = 'Command changed or expired. Refresh and try again.';
    if (action !== 'send' || !command || this.revision !== revision || config.revision !== revision) throw Error(changed);
    if (!confirmation) {
      this.challenge = { nonce:randomUUID(), id, revision, at:this.now() };
      return {ok:true,challenge:this.challenge.nonce};
    }
    if (previous?.nonce !== confirmation || previous.id !== id || previous.revision !== revision ||
        this.now() < previous.at || this.now() - previous.at > 12000) throw Error(changed);
    const controller = new AbortController();
    this.controller = controller;
    const signal = AbortSignal.any([controller.signal,AbortSignal.timeout(6000)]);
    try {
      const reply = await this.send(command,signal);
      if (signal.aborted || !this.canRead() || !this.canWrite() || this.config().revision !== revision) throw Error(changed);
      return {ok:true,reply};
    } catch {
      return {ok:false,message:'Reply unavailable. Check the service before sending again.'};
    } finally { this.controller = null; }
  }
}

module.exports = { settings, quote, ConnectorsView };
