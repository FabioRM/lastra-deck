'use strict';

const {randomBytes,randomUUID,X509Certificate}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const tls=require('node:tls');
const https=require('node:https');
const {localIP}=require('./companion');
const {writeAtomic}=require('./write-atomic');

function destination({address,fingerprint}) {
  if (typeof address!=='string' || !localIP(address) || typeof fingerprint!=='string' ||
      !/^(?:[a-f0-9]{2}:){31}[a-f0-9]{2}$/i.test(fingerprint)) throw Error('Check the local address and fingerprint.');
  return {address,fingerprint:fingerprint.toUpperCase()};
}

// Never release a pairing code or cookie to the HTTP layer on an unverified socket.
// A one-request agent prevents both certificate and connection reuse across hosts.
function post(target,port,route,body,signal) {
  const {address,fingerprint}=destination(target);
  const agent=new https.Agent({keepAlive:false,maxCachedSessions:0});
  agent.createConnection=(_options,connected)=>{
    const socket=tls.connect({host:address,port,minVersion:'TLSv1.2',rejectUnauthorized:false,signal});
    const fail=()=>{ socket.destroy(); connected(Error('Peer unavailable.')); };
    socket.once('error',fail);
    socket.once('secureConnect',()=>{
      socket.removeListener('error',fail);
      try {
        const cert=new X509Certificate(socket.getPeerCertificate().raw);
        if (signal.aborted || cert.fingerprint256!==fingerprint || !cert.checkIP(address) ||
            Date.parse(cert.validFrom)>Date.now() || Date.parse(cert.validTo)<=Date.now()) return fail();
      } catch { return fail(); }
      connected(null,socket);
    });
  };
  return new Promise((resolve,reject)=>{
    const json=JSON.stringify(body);
    const req=https.request({hostname:address,port,method:'POST',agent,signal,path:route,headers:{
      Origin:'https://'+address+':'+port,'Content-Type':'application/json','Content-Length':Buffer.byteLength(json),
      ...(target.cookie?{Cookie:target.cookie}:{}),
    }},res=>{
      const chunks=[];
      let size=0;
      res.on('data',chunk=>{
        size+=chunk.length;
        if (size>65536) res.destroy(Error('Peer response too large.'));
        else chunks.push(chunk);
      });
      res.once('error',reject);
      res.once('end',()=>resolve({code:res.statusCode,cookie:res.headers['set-cookie']?.[0]?.split(';')[0],
        body:Buffer.concat(chunks).toString('utf8')}));
    });
    req.once('error',reject);
    req.end(json);
  }).finally(()=>agent.destroy());
}

const cookieValid=value=>typeof value==='string' && /^__Host-lastra=[0-9a-f]{64}$/.test(value);
const label=value=>typeof value==='string' && /^[^\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]{1,120}$/.test(value);
function parseView(body) {
  const {revision,pages,selected,buttons}=JSON.parse(body);
  if (!/^[a-f0-9]{64}$/.test(revision) || typeof revision!=='string' || !Array.isArray(pages) || pages.length>17 ||
      !pages.every(page=>label(page.id)&&label(page.name)) || (pages.length && !pages.some(page=>page.id===selected)) ||
      !Array.isArray(buttons) || buttons.length>72 || !buttons.every(label)) throw Error('Invalid remote deck.');
  return {revision,selected,pages:pages.map(({id,name})=>({id,name})),buttons};
}

class PeerDeck {
  constructor(folder,{storage,allowed,visible,port=38457}) {
    this.file=path.join(folder,'peer-deck.dat');
    Object.assign(this,{storage,allowed,visible,port});
    this.stop();
  }
  stop() {
    this.controller?.abort();
    this.controller=new AbortController();
    this.session=randomUUID();
    this.current=null;
    this.busy=false;
  }
  async load() {
    if (!fs.existsSync(this.file)) return;
    try {
      if (!await this.storage.isAsyncEncryptionAvailable()) throw Error();
      const data=JSON.parse((await this.storage.decryptStringAsync(fs.readFileSync(this.file))).result);
      if (!cookieValid(data.cookie)) throw Error();
      this.target={...destination(data),cookie:data.cookie};
    } catch { this.unreadable=true; }
  }
  info() {
    return this.target ? destination(this.target) : this.unreadable ? {unreadable:true} : null;
  }
  forget() {
    this.stop();
    if (fs.existsSync(this.file)) fs.unlinkSync(this.file);
    this.target=null;
    this.unreadable=false;
  }
  async pair(command) {
    if (this.target || this.unreadable || this.pairing || !this.allowed() || typeof command.code!=='string' ||
        !/^\d{10}$/.test(command.code)) throw Error('Check the pairing code.');
    const address=destination(command);
    this.pairing=true;
    const {signal}=this.controller;
    try {
      if (!await this.storage.isAsyncEncryptionAvailable() || !this.allowed() || signal.aborted) throw Error();
      const reply=await post(address,this.port,'/pair',{code:command.code},AbortSignal.any([signal,AbortSignal.timeout(6000)]));
      if (reply.code!==204 || !cookieValid(reply.cookie)) throw Error();
      const target={...address,cookie:reply.cookie};
      const bytes=await this.storage.encryptStringAsync(JSON.stringify(target));
      if (signal.aborted || !this.allowed()) throw Error();
      writeAtomic(this.file,bytes);
      this.target=target;
    } catch { throw Error('Pairing failed. Check HTTPS, the fingerprint, the code and protected storage.'); }
    finally { this.pairing=false; }
  }
  active() { return this.target && this.allowed() && this.visible(); }
  async snapshot() {
    if (!this.active()) return {status:this.target?'offline':'off'};
    const {signal}=this.controller;
    const host=this.target.address;
    if (this.busy) return this.current??{status:'offline',host};
    const seq=this.readId=randomUUID();
    try {
      const reply=await post(this.target,this.port,'/view',{},AbortSignal.any([signal,AbortSignal.timeout(3500)]));
      if (reply.code!==200 || !this.active() || signal.aborted || this.readId!==seq) throw Error();
      this.current={status:'ready',host,session:this.session,...parseView(reply.body)};
      return this.current;
    } catch {
      if (!signal.aborted && this.readId===seq) this.current=null;
      return {status:'offline',host};
    }
  }
  async change({action,index,page,session,revision}) {
    if (action==='leave') { this.stop(); return {ok:true}; }
    if (!this.active() || this.busy || session!==this.session || !this.current ||
        revision!==this.current.revision) return {ok:false};
    const press=action==='press' && Number.isInteger(index) && !!this.current.buttons[index];
    if (!press && !(action==='page' && this.current.pages.some(row=>row.id===page))) return {ok:false};
    const body=press?{action,index,revision,nonce:randomBytes(16).toString('hex')}:{action,page,revision};
    const {signal}=this.controller;
    this.readId=null;
    this.busy=true;
    try {
      const reply=await post(this.target,this.port,'/control',body,AbortSignal.any([signal,AbortSignal.timeout(24000)]));
      return {ok:!signal.aborted && this.active() && reply.code===204};
    } catch { return {ok:false}; }
    finally { if (!signal.aborted) { this.busy=false; this.current=null; } }
  }
}

module.exports={PeerDeck,parseView,destination};
