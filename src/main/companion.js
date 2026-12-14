'use strict';

const os = require('node:os');
const {isIPv4} = require('node:net');
const {randomInt,randomUUID,randomBytes,createHash,timingSafeEqual} = require('node:crypto');
const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');
const {writeAtomic} = require('./write-atomic');
const {certificate} = require('./companion-certificate');

const {timerFields} = require('../shared/timers');
const { CompanionFiles } = require('./companion-files');
const { loadTrust, metadata, pairedMcp } = require('./companion-mcp');
const scopes = ['playback','volume','timers','files','mcp'];
const commands = {prev:'Previous',playpause:'Play / pause',next:'Next',stop:'Stop',voldown:'Volume −',mute:'Mute',volup:'Volume +'};
const digest = value => createHash('sha256').update(value).digest('hex');
const cookie = '__Host-lastra';
const lifetime = 30 * 86400000;
function localIP(address) {
  return isIPv4(address) && /^(?:127\.0\.0\.1$|192\.168\.|10\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(address);
}
function addresses() {
  const values = Object.values(os.networkInterfaces()).flat().filter(row => row && !row.internal && localIP(row.address));
  return [...new Set([...values.map(row => row.address),'127.0.0.1'])];
}
function preferences(value) {
  const {name,columns,grants} = value;
  if (typeof name !== 'string' || !/^[^\x00-\x1f\u007f\u202a-\u202e\u2066-\u2069]{1,36}$/.test(name.trim()) ||
      ![2,3,4,5,6].includes(columns) || !Array.isArray(grants) || !grants.length ||
      grants.length > scopes.length || !grants.every(item => scopes.includes(item))) throw Error('Choose a name, layout and at least one capability.');
  return {name:name.trim(),columns,review:value.review===true,grants:[...new Set(grants)]};
}

function permitted(action,grants) {
  if (action?.type === 'media' && typeof action.key === 'string' && Object.hasOwn(commands,action.key)) {
    const volume = ['volup','voldown','mute'].includes(action.key);
    if (grants.includes(volume ? 'volume' : 'playback')) return {type:'media',key:action.key};
  }
  if (action?.type === 'timer' && grants.includes('timers') && ['toggle','restart'].includes(action.command ?? 'toggle') &&
      !action.fromStep && !action.expression) {
    try { return {type:'timer',...timerFields(action)}; } catch { return; }
  }
}

function layouts(profile,grants,review=false) {
  const result = [];
  const controls = Object.entries(commands).map(([key,label]) => ({label,action:permitted({type:'media',key},grants)}))
    .filter(row => row.action);
  if (controls.length) result.push({id:'pad',name:'Media',controls});
  for (const page of profile.pages) {
    if (page.generated || page.apps?.length || page.appIds?.length || page.windowTitle || page.pack) continue;
    const controls = [];
    for (const key of page.keys) {
      if (!key || (key.confirm && !review) || key.hold || key.double || key.release || key.repeatOnHold || key.controlId || key.unavailable) continue;
      const action = permitted(key.action,grants);
      if (action) controls.push({label:key.label || key.id,action});
    }
    if (controls.length) result.push({id:'page-' + page.id,name:page.name,controls});
  }
  return result;
}

class Companion {
  constructor(folder,{storage,context,run,files,mcpTrust,approve=async()=>false,now = Date.now,identity = certificate,port = 38457}) {
    Object.assign(this,{folder,storage,context,run,approve,now,identity,port});
    this.file = path.join(folder,'companion-devices.json');
    this.trust = loadTrust(mcpTrust);
    this.files = new CompanionFiles({ ...files, now, allowed: device => {
      const session = this.context();
      return Boolean(this.origin && session.allowed && device?.enabled && device.activity === session.activity &&
        device.expires > this.now() && this.devices.includes(device) && device.grants.includes('files'));
    } });
    this.devices = [];
    this.active = new Map();
    this.streams = new Map();
    this.generation = randomUUID();
    this.pending = null;
    if (fs.existsSync(this.file)) {
      try {
        const data = JSON.parse(fs.readFileSync(this.file,'utf8'));
        if (data.version !== 1 || data.devices.length > 8) throw Error();
        this.devices = data.devices.map(item => {
          if (!/^[a-f0-9]{64}$/.test(item.hash) || typeof item.id !== 'string' ||
              !Number.isSafeInteger(item.expires) || typeof item.activity !== 'string') throw Error();
          return {...preferences(item),id:item.id,hash:item.hash,expires:item.expires,activity:item.activity,
            enabled:item.enabled === true,page:typeof item.page === 'string' ? item.page : 'pad'};
        });
      } catch { this.corrupt = true; }
    }
  }

  save(devices) {
    if (this.corrupt) throw Error('Cannot read companion devices.');
    writeAtomic(this.file,JSON.stringify({version:1,devices}) + '\n');
    this.devices = devices;
  }

  hide(id) {
    this.files.clear(id);
    if (!id) {
      this.pending = null;
      this.generation = randomUUID();
    }
    for (const [device,response] of this.streams) {
      if (!id || id === device) {
        this.streams.delete(device);
        response.end('data: clear\n\n');
      }
    }
    if (id) this.active.delete(id);
    else this.active.clear();
  }

  stop() {
    this.hide();
    this.starting = null;
    this.origin = null;
    this.fingerprint = null;
    const server = this.server;
    this.server = null;
    server?.close();
    server?.closeAllConnections();
  }

  async start(address) {
    if (this.corrupt || this.server || this.starting || !addresses().includes(address) || !this.context().allowed) {
      throw Error('Companion cannot start here.');
    }
    const token = this.starting = randomUUID();
    try {
      const {options,fingerprint} = await this.identity(this.folder,address,this.storage);
      if (this.starting !== token || !this.context().allowed) throw Error();
      const server = this.server = https.createServer({...options,minVersion:'TLSv1.2',maxHeaderSize:4096,
        requestTimeout:30000,headersTimeout:5000,handshakeTimeout:5000},(req,res) => {
        void this.handle(req,res,server).catch(() => {
          if (!res.headersSent) res.writeHead(400);
          res.end();
        });
      });
      server.maxConnections = 32;
      server.keepAliveTimeout = 4000;
      await new Promise((resolve,reject) => {
        server.once('error',reject);
        server.once('close',() => reject(Error('Closed')));
        server.listen(this.port,address,resolve);
      });
      if (this.server !== server || !this.context().allowed) throw Error();
      server.on('error',() => { if (this.server === server) this.stop(); });
      this.origin = 'https://' + address + ':' + server.address().port;
      this.fingerprint = fingerprint;
    } catch {
      if (this.starting === token) this.stop();
      throw Error('Could not start HTTPS. Check the address, port and certificate.');
    } finally { if (this.starting === token) this.starting = null; }
  }

  status() {
    const {allowed,activity} = this.context();
    const pending = this.pending;
    if (!allowed || pending && (pending.expires <= this.now() || pending.activity !== activity)) this.pending = null;
    return {addresses:addresses(),origin:this.origin,fingerprint:this.fingerprint,activity,
      code:this.pending?.code,expires:this.pending?.expires,
      devices:this.devices.map(device => {
        const {id,name,columns,grants,review,activity,enabled,expires}=device;
        return {
          id,name,columns,grants,review,activity,enabled,expires,connected:this.streams.has(id),
          mcpConfigured:this.trust?.deviceId === id,transfer:this.files.view(device),
        };
      })};
  }

  async edit(command) {
    const {action,id} = command;
    if (action === 'stop') this.stop();
    else if (!['status','cancel','revoke'].includes(action) && !this.context().allowed) throw Error('Unlock Windows and leave view-only mode first.');
    else if (action === 'start') await this.start(command.address);
    else if (action === 'invite') {
      if (!this.origin || this.devices.length >= 8) throw Error('Start the companion and keep up to eight devices.');
      const activity = this.context().activity;
      this.pending = {...preferences(command),activity,code:String(randomInt(1000000000,10000000000)),tries:5,expires:this.now()+120000};
    } else if (action === 'cancel') this.pending = null;
    else if (['send-file','receive-file','save-file','discard-file'].includes(action)) {
      await this.files.edit(this.devices.find(item => item.id === id), command);
    }
    else if (action !== 'status') {
      const old = this.devices.find(item => item.id === id);
      if (!old || !['revoke','update','toggle'].includes(action)) throw Error('Unknown device.');
      const next = action === 'update' ? {...old,...preferences(command)} : {...old,enabled:!old.enabled};
      this.save(action === 'revoke' ? this.devices.filter(item => item !== old) : this.devices.map(item => item === old ? next : item));
      this.generation = randomUUID();
      this.hide(id);
    }
    return this.status();
  }

  pair(code) {
    const {allowed,activity} = this.context();
    const pending = this.pending;
    if (!pending || !allowed || pending.activity !== activity || pending.expires <= this.now() || this.devices.length >= 8) {
      this.pending = null;
      return;
    }
    if (typeof code !== 'string' || !/^\d{10}$/.test(code) || !timingSafeEqual(Buffer.from(code),Buffer.from(pending.code))) {
      if (--pending.tries === 0) this.pending = null;
      return;
    }
    this.pending = null;
    const secret = randomBytes(32).toString('hex');
    this.save([...this.devices,{...preferences(pending),id:randomUUID(),activity,enabled:true,page:'pad',
      expires:this.now()+lifetime,hash:digest(secret)}]);
    return secret;
  }

  authorize(raw) {
    const token = /(?:^|;\s*)__Host-lastra=([0-9a-f]{64})(?:;|$)/.exec(raw ?? '')?.[1];
    if (!token) return;
    const hash = digest(token);
    return this.devices.find(item => item.hash === hash && item.expires > this.now());
  }

  content(device) {
    const {allowed,activity,profile,dim} = this.context();
    if (!allowed || !device.enabled || device.activity !== activity || !this.devices.includes(device) || device.expires <= this.now()) return;
    const pages = layouts(profile,device.grants,device.review);
    const page = pages.find(row => row.id === device.page) ?? pages[0];
    const revision = digest(JSON.stringify([this.generation,device.id,device.columns,device.grants,device.review,activity,page]));
    return {page,view:{name:device.name,columns:device.columns,dim,revision,selected:page?.id,transfer:this.files.view(device),
      pages:pages.map(({id,name}) => ({id,name})),buttons:page?.controls.map(item => item.label) ?? []}};
  }

  async perform(device,request,connected=()=>true) {
    const data = this.content(device);
    if (!data || request.revision !== data.view.revision) return false;
    const state = this.active.get(device.id) ?? {recent:new Set(),until:0};
    if (request.action === 'page') {
      if (state.busy || state.nextPage > this.now()) return false;
      if (request.page === device.page) return true;
      state.nextPage = this.now() + 200;
      this.active.set(device.id,state);
      if (!data.view.pages.some(item => item.id === request.page)) return false;
      this.save(this.devices.map(item => item === device ? {...item,page:request.page} : item));
      return true;
    }
    const control = Number.isInteger(request.index) && data.page?.controls[request.index];
    if (request.action !== 'press' || !control || typeof request.nonce !== 'string' || !/^[a-f0-9]{32}$/.test(request.nonce)) return false;
    if (state.busy || state.until > this.now() || state.recent.has(request.nonce)) return false;
    state.recent.add(request.nonce);
    if (state.recent.size > 128) state.recent.delete(state.recent.values().next().value);
    state.until = this.now() + 180;
    state.busy = true;
    this.active.set(device.id,state);
    try {
      const guard=()=>connected() && this.content(device)?.view.revision===request.revision ? null : 'Device disconnected.';
      if (device.review && !await this.approve(device.name,control)) return false;
      if (guard()) return false;
      return (await this.run(control.action,guard)).ok;
    } finally { state.busy = false; }
  }

  stream(device,response) {
    this.streams.get(device.id)?.end('data: clear\n\n');
    this.streams.set(device.id,response);
    response.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8'});
    let last = '';
    const tick = () => {
      if (response.writableEnded || response.destroyed) return;
      const current = this.devices.find(item => item.id === device.id);
      if (!current || !current.enabled || current.expires <= this.now() || response.writableLength > 65536) {
        response.end('data: clear\n\n');
        return;
      }
      let payload = 'clear';
      try {
        const data = this.content(current);
        if (data) payload = JSON.stringify(data.view);
      } catch { /* A missing profile must blank the display. */ }
      response.write('data: ' + (last === payload ? 'alive' : payload) + '\n\n');
      last = payload;
    };
    const timer = setInterval(tick,2000);
    timer.unref();
    response.once('close',() => {
      clearInterval(timer);
      if (this.streams.get(device.id) === response) this.streams.delete(device.id);
    });
    tick();
  }

  async handle(req,res,server) {
    const reply = (status,body = '') => { res.writeHead(status); res.end(body); };
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Cross-Origin-Resource-Policy','same-origin');
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    if (server !== this.server || !localIP(req.socket.remoteAddress) ||
        'https://' + req.headers.host !== this.origin) return reply(403);
    if (req.url === '/mcp' || req.url === metadata) return pairedMcp(this,req,res);
    if (req.method === 'GET') {
      const assets = {'/':['index.html','text/html'],'/pad.css':['pad.css','text/css'],'/pad.js':['pad.js','text/javascript']};
      if (Object.hasOwn(assets,req.url)) {
        const [file,type] = assets[req.url];
        res.setHeader('Content-Type',type + '; charset=utf-8');
        return reply(200,fs.readFileSync(path.join(__dirname,'../companion',file)));
      }
      if (req.url !== '/events') return reply(404);
      if (req.headers.origin && req.headers.origin !== this.origin ||
          req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') return reply(403);
      const device = this.authorize(req.headers.cookie);
      if (!device) return reply(401);
      if (!device.enabled || !this.context().allowed) return reply(423);
      return this.stream(device,res);
    }
    if (req.method === 'POST' && req.url === '/upload') {
      if (req.headers.origin !== this.origin || req.headers['content-type'] !== 'application/octet-stream') return reply(403);
      const device = this.authorize(req.headers.cookie);
      if (!device || !this.files.allowed(device)) return reply(403);
      return reply(await this.files.upload(device, req) ? 204 : 409);
    }
    if (req.method !== 'POST' || req.headers.origin !== this.origin ||
        req.headers['content-type'] !== 'application/json' || !['/pair','/view','/control','/download'].includes(req.url)) return reply(403);
    const length = Number(req.headers['content-length']);
    if (!Number.isInteger(length) || length < 2 || length > 1024) return reply(413);
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!body || typeof body !== 'object' || Array.isArray(body) || server !== this.server) return reply(400);
    if (req.url === '/pair') {
      const token = this.pair(body.code);
      if (!token) return reply(403);
      res.setHeader('Set-Cookie',cookie + '=' + token + '; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=' + lifetime/1000);
      return reply(204);
    }
    const device = this.authorize(req.headers.cookie);
    if (!device) return reply(401);
    if (!device.enabled || !this.context().allowed) return reply(423);
    if (req.url === '/download') {
      const bytes = this.files.take(device, body.token);
      if (!bytes) return reply(409);
      res.setHeader('Content-Type','application/octet-stream');
      res.setHeader('Content-Length',bytes.length);
      res.setHeader('Content-Disposition','attachment');
      return reply(200,bytes);
    }
    if (req.url === '/view') {
      const data = this.content(device);
      if (!data) return reply(423);
      res.setHeader('Content-Type','application/json; charset=utf-8');
      return reply(200,JSON.stringify(data.view));
    }
    return reply(await this.perform(device,body,()=>!res.destroyed && server===this.server) ? 204 : 409);
  }
}

module.exports = {Companion,layouts,localIP,preferences};
