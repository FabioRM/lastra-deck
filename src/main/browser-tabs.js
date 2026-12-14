'use strict';

const {createHmac,randomBytes,randomUUID} = require('node:crypto');
const {WebSocketServer} = require('ws');
const UUID = /^[a-f0-9-]{36}$/;

function project(message) {
  if (typeof message.revision !== 'string' || !UUID.test(message.revision) || !Array.isArray(message.tabs) || message.tabs.length > 100) throw Error();
  const ids = new Set();
  const tabs = message.tabs.map(({id,origin,title,active,pinned,audible,muted}) => {
    if (!Number.isSafeInteger(id) || id < 0 || ids.has(id) || typeof origin !== 'string' || origin.length > 256 ||
        !origin.startsWith('https://') || new URL(origin).origin !== origin ||
        typeof title !== 'string' || title.length > 120 || ![active,pinned,audible,muted].every(v => typeof v === 'boolean')) throw Error();
    ids.add(id);
    return {id,origin,title:title.replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,''),active,pinned,audible,muted};
  });
  return {status:'ready',revision:message.revision,tabs};
}

class BrowserTabs {
  constructor({available,session}) {
    Object.assign(this,{available,session});
  }

  valid() {
    return this.server && this.available() && this.revision === this.session() && Date.now() < this.expires;
  }

  stop() {
    const server = this.server;
    this.server = this.socket = this.state = this.code = null;
    clearInterval(this.timer);
    this.pending?.end(false);
    if (!server) return;
    for (const client of server.clients) client.terminate();
    server.close();
  }

  async start() {
    this.stop();
    this.revision = this.session();
    this.expires = Date.now()+120000;
    const secret = randomBytes(8).toString('hex');
    const server = new WebSocketServer({host:'127.0.0.1',port:0,path:'/tabs',perMessageDeflate:false,maxPayload:128*1024,
      verifyClient:({origin,req}) => this.valid() && !this.socket && server.clients.size < 3 &&
        /^chrome-extension:\/\/[a-p]{32}$/.test(origin) && req.headers.host === '127.0.0.1:' + server.address().port});
    this.server = server;
    this.timer = setInterval(() => { if (!this.valid()) this.stop(); },500);
    this.timer.unref();
    server.on('connection',client => {
      let nonce;
      const limit = setTimeout(() => client.terminate(),5000);
      client.on('close',() => {
        clearTimeout(limit);
        if (client === this.socket) this.stop();
      });
      client.on('error',() => client.terminate());
      client.on('message',(data,binary) => {
        try {
          if (binary || !this.valid() || this.server !== server || (this.socket && this.socket !== client)) throw Error();
          const msg = JSON.parse(data.toString('utf8'));
          const proof = prefix => createHmac('sha256',secret).update(prefix + nonce).digest('hex');
          if (!nonce) {
            if (typeof msg.nonce !== 'string' || !UUID.test(msg.nonce)) throw Error();
            nonce = msg.nonce;
            client.send(JSON.stringify({proof:proof('deck/')}));
          } else if (!this.socket) {
            if (msg.proof !== proof('tabs/')) throw Error();
            clearTimeout(limit);
            this.socket = client;
            this.code = null;
            this.expires = Date.now()+3600000;
          } else {
            if (!this.pending || msg.request !== this.pending.request) throw Error();
            this.state = project(msg);
            this.pending.end(msg.ok === true);
          }
        } catch { client.terminate(); }
      });
    });
    await new Promise((resolve,reject) => {
      server.once('listening',() => resolve(true));
      server.on('error',() => {
        if (this.server === server) this.stop();
        reject(Error('Browser connection unavailable'));
      });
    });
    if (this.server !== server || !this.valid()) throw Error('Browser connection unavailable');
    this.code = server.address().port + '-' + secret;
  }

  async request(command) {
    if (!this.valid() || !this.socket || this.pending) return false;
    const request = randomUUID();
    return new Promise(resolve => {
      const timer = setTimeout(() => this.stop(),4000);
      this.pending = {request,end:ok => {
        clearTimeout(timer);
        this.pending = null;
        resolve(ok);
      }};
      this.socket.send(JSON.stringify({request,...command}));
    });
  }

  async snapshot() {
    if (!this.valid()) this.stop();
    if (!this.socket) return this.code ? {status:'pairing',code:this.code} : {status:'setup'};
    if (!this.pending) {
      this.reading = this.request({action:'read'});
      try { await this.reading; } finally { this.reading = null; }
    }
    return this.valid() && this.state || {status:'setup'};
  }

  async change({action,id,revision}, authorized=()=>true) {
    if (action === 'disconnect') {
      this.stop();
      return {ok:true};
    }
    if (!this.available()) throw Error('Browser connection unavailable');
    if (action === 'pair') {
      await this.start();
      return {ok:true};
    }
    if (this.reading) await this.reading;
    if (!authorized() || !['switch','mute','open'].includes(action) || !this.state || this.state.revision !== revision ||
        !this.state.tabs.some(tab => tab.id === id) || !await this.request({action,id,revision})) {
      throw Error('The tab changed. Refresh and try again.');
    }
    return {ok:true};
  }
}

module.exports = {BrowserTabs,project};
