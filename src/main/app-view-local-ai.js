// @ts-check
'use strict';

const { randomUUID } = require('node:crypto');
const { readMonitorConfig, openMonitorConfig } = require('./monitoring-config');

const providers = { ollama:'Ollama', lmstudio:'LM Studio', openai:'OpenAI compatible' };
const validName = name => typeof name === 'string' && name.trim() && name.length <= 180 && !/[\p{Cc}\p{Cf}]/u.test(name);
const bytes = n => Number.isSafeInteger(n) && n >= 0 ? n : null;

function normalizeRuntimes(data) {
  if (data?.version !== 1 || !Array.isArray(data.runtimes) || data.runtimes.length > 4 ||
      Object.keys(data).some(k => !['version','runtimes'].includes(k))) throw Error('Use version 1 and up to four local runtimes.');
  const used = new Set();
  return data.runtimes.map(row => {
    const { provider, port } = row ?? {};
    if (typeof provider !== 'string' || !Object.hasOwn(providers,provider) || !Number.isInteger(port) ||
        port < 1 || port > 65535 || used.has(port) || Object.keys(row).some(k => !['provider','port'].includes(k))) {
      throw Error('Choose ollama, lmstudio or openai and a unique local port.');
    }
    used.add(port);
    return { provider, port, origin:'http://127.0.0.1:' + port };
  });
}

async function json(response) {
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw Error('Runtime unavailable');
  }
  const reader = response.body.getReader();
  const chunks = [];
  let length = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return JSON.parse(Buffer.concat(chunks).toString('utf8'));
      length += value.byteLength;
      if (length > 512 * 1024) throw Error('Model list too large');
      chunks.push(Buffer.from(value));
    }
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
}

function list(value) {
  if (!Array.isArray(value)) throw Error('Missing model list');
  return value.slice(0,200);
}

async function models(provider, get) {
  if (provider === 'openai') {
    return list((await get('/v1/models')).data).filter(row => validName(row?.id))
      .map(row => ({ name:row.id, loaded:null }));
  }
  if (provider === 'lmstudio') {
    return list((await get('/api/v1/models')).models).filter(row => validName(row?.key)).flatMap(row => {
      const loaded = list(row.loaded_instances).filter(item => validName(item?.id));
      return loaded.length ? loaded.map(item => ({ name:row.key, instance:item.id, loaded:true, disk:bytes(row.size_bytes) }))
        : [{ name:row.key, loaded:false, disk:bytes(row.size_bytes) }];
    }).slice(0,200);
  }
  const [tags, running] = await Promise.all([get('/api/tags'),get('/api/ps')]);
  const result = new Map();
  for (const row of list(tags.models)) if (validName(row?.name)) {
    result.set(row.name,{name:row.name, loaded:false, disk:bytes(row.size)});
  }
  for (const row of list(running.models)) if (validName(row?.name)) {
    result.set(row.name,{...result.get(row.name), name:row.name, instance:row.name, digest:row.digest,
      loaded:true, memory:bytes(row.size), vram:bytes(row.size_vram)});
  }
  return [...result.values()].sort((a,b) => Number(b.loaded) - Number(a.loaded)).slice(0,200);
}

class LocalAIView {
  constructor(file, { fetcher = globalThis.fetch, openConfig, openExternal, canRead }) {
    this.file = file;
    this.fetcher = fetcher;
    this.openConfig = openConfig;
    this.openExternal = openExternal;
    this.canRead = canRead;
    this.targets = new Map();
  }

  settings() { return readMonitorConfig(this.file,'Local AI',normalizeRuntimes); }

  stop() {
    this.controller?.abort();
    this.targets.clear();
  }

  async request(runtime, controller, path, body = undefined) {
    if (!this.canRead() || controller.signal.aborted) throw Error('Open Local AI first.');
    const response = await this.fetcher(runtime.origin + path, {
      method:body ? 'POST' : 'GET', redirect:'error', credentials:'omit', cache:'no-store',
      ...(body ? {headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)} : {}),
      signal:AbortSignal.any([controller.signal,AbortSignal.timeout(4000)]),
    });
    return json(response);
  }

  async snapshot() {
    if (!this.canRead()) { this.stop(); return {status:'unavailable'}; }
    if (this.busy) return {status:'busy'};
    let runtimes;
    try { runtimes = this.settings(); } catch (e) { this.stop(); return {status:'invalid',message:e.message}; }
    if (!runtimes.length) { this.stop(); return {status:'setup'}; }
    this.controller?.abort();
    const controller = this.controller = new AbortController();
    const targets = new Map();
    const results = await Promise.all(runtimes.map(async runtime => {
      const { port, provider } = runtime;
      const label = providers[provider] + ' · ' + port;
      try {
        const all = await models(provider,path => this.request(runtime,controller,path));
        if (controller.signal.aborted) throw Error();
        const rows = all.map(({name,instance,digest,loaded,memory,vram,disk}) => {
          let token;
          if (instance) {
            token = randomUUID();
            targets.set(token, {port,provider,name,instance,digest});
          }
          return {name, loaded, memory, vram, disk, token, ...(provider === 'lmstudio' ? {instance} : {})};
        });
        return { label, port, rows };
      } catch { return {label,port,rows:null}; }
    }));
    if (controller.signal.aborted || !this.canRead()) return {status:'unavailable'};
    this.targets = targets;
    return {status:'ready',runtimes:results};
  }

  async change(command) {
    const {action,port,token} = command;
    if (action === 'stop') { this.stop(); return {ok:true}; }
    if (!this.canRead() || this.busy) throw Error('Open Local AI and wait for any pending action.');
    if (action === 'configure') return openMonitorConfig(this.file,'Local AI','runtimes',this.openConfig);
    const runtime = this.settings().find(row => row.port === port);
    if (!runtime) throw Error('Runtime changed. Refresh first.');
    if (action === 'open') { await this.openExternal(runtime.origin); return {ok:true}; }
    const target = this.targets.get(token);
    if (action !== 'unload' || command.confirm !== true || target?.port !== port || target.provider !== runtime.provider) {
      throw Error('Confirm an active model first.');
    }
    this.stop();
    this.busy = true;
    const controller = this.controller = new AbortController();
    const request = (path, body = undefined) => this.request(runtime,controller,path,body);
    try {
      const current = () => this.settings().some(row => row.port === port && row.provider === runtime.provider);
      const match = row => row.instance === target.instance && row.name === target.name && row.digest === target.digest;
      const fresh = await models(runtime.provider,request);
      if (!current() || !fresh.some(match)) throw Error('The active model changed. Refresh first.');
      if (runtime.provider === 'ollama') await request('/api/generate',{model:target.instance,keep_alive:0,stream:false});
      else await request('/api/v1/models/unload',{instance_id:target.instance});
      if (!current() || (await models(runtime.provider,request)).some(match)) throw Error('Could not verify the model was unloaded.');
      return {ok:true};
    } finally { this.busy = false; }
  }
}

module.exports = { LocalAIView, normalizeRuntimes };
