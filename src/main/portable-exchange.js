'use strict';

const {createHash,randomBytes,scrypt,createCipheriv,createDecipheriv,randomUUID} = require('node:crypto');
const {promisify} = require('node:util');
const fs = require('node:fs/promises');
const path = require('node:path');
const {encodeExchange,decodeExchange} = require('./profile-exchange');
const {soundType} = require('../shared/sounds');
const {validAppearanceSetting} = require('../shared/appearance');

const THEME = ['theme','accent','keyStyle','backdrop','keyShape','iconWeight','hideKeyLabels','highContrast','textScale'];
const MAX = 32*1024*1024;
const INVALID = 'Invalid portable bundle.';
const LIMIT = 'Use a smaller bundle. The combined limit is 32 MiB before encryption.';
const FORMAT = 'lastra.portable.v1';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const ensure = (ok,message=INVALID) => { if (!ok) throw Error(message); };
const checked = (text,size) => {
  ensure(typeof text==='string' && text.length<=Math.ceil(size/3)*4);
  const bytes = Buffer.from(text,'base64');
  ensure(bytes.length<=size && bytes.toString('base64')===text);
  return bytes;
};
function themeFrom(settings) {
  return Object.fromEntries(THEME.map(key=>{
    ensure(settings && validAppearanceSetting(key,settings[key]),'Invalid shared theme.');
    return [key,settings[key]];
  }));
}

function clips(item) {
  const values = [];
  function visit(node) {
    if (!node || typeof node!=='object') return;
    if (node.type==='sound' && typeof node.file==='string') values.push(node);
    for (const value of Object.values(node)) visit(value);
  }
  visit(item);
  return values;
}

function checkAudio(bytes,ext) {
  const starts = (text,offset=0)=>bytes.subarray(offset,offset+text.length).equals(Buffer.from(text));
  ensure(soundType('clip.'+ext) && bytes.length>=12 && ({
    wav:starts('RIFF') && starts('WAVE',8),mp3:starts('ID3') || (bytes[0]===255 && (bytes[1]&224)===224),
    ogg:starts('OggS'),oga:starts('OggS'),opus:starts('OggS'),flac:starts('fLaC'),
    m4a:starts('ftyp',4),aac:bytes[0]===255 && (bytes[1]&246)===240,
    webm:bytes.readUInt32BE()===0x1a45dfa3,weba:bytes.readUInt32BE()===0x1a45dfa3,
  })[ext],'Choose supported audio clips with matching extensions.');
}

async function bounded(file,max) {
  const handle = await fs.open(file,'r');
  try {
    const stat = await handle.stat();
    ensure(stat.isFile() && stat.size<=max,LIMIT);
    const bytes = Buffer.alloc(stat.size+1);
    let at = 0;
    while (at<bytes.length) {
      const {bytesRead} = await handle.read(bytes,at,bytes.length-at,at);
      if (!bytesRead) break;
      at+=bytesRead;
    }
    ensure(at===stat.size,'The file changed while opening it. Try again.');
    return bytes.subarray(0,at);
  } finally { await handle.close(); }
}

async function portablePayload(bundle, selected=[]) {
  // Paths in a draft may be untrusted. Only open files from the native picker.
  const copy = JSON.parse(encodeExchange(bundle).text);
  const references = clips(copy.item);
  const byName = new Map();
  for (const ref of references) {
    const base = path.win32.basename(ref.file).toLowerCase();
    ensure(!byName.has(base) || byName.get(base)===ref.file,'Rename clips with duplicate filenames before sharing.');
    byName.set(base,ref.file);
  }
  ensure(selected.length===byName.size && selected.length<=64,'Select one file for each listed sound clip.');
  const mapped = new Map(), audio = {};
  let remaining = MAX;
  for (const file of selected) {
    const base = path.basename(file).toLowerCase();
    ensure(byName.has(base) && !mapped.has(base),'Select one file for each listed sound clip.');
    const bytes = await bounded(file,remaining);
    remaining-=bytes.length;
    const ext = path.extname(base).slice(1);
    checkAudio(bytes,ext);
    const id = digest(bytes)+'.'+ext;
    mapped.set(base,id);
    audio[id] = bytes.toString('base64');
  }
  for (const ref of references) ref.file='%LASTRA_SHARE%\\'+mapped.get(path.win32.basename(ref.file).toLowerCase());
  return {bundle:copy,audio};
}

async function keyFor(pass,salt) {
  ensure(typeof pass==='string' && pass.trim().length>=12 && pass.length<=256,'Use a passphrase of 12–256 characters.');
  return promisify(scrypt)(pass,salt,32,{N:32768,r:8,p:1,maxmem:64*1024*1024});
}

async function seal(payload,pass='') {
  const plain = Buffer.from(JSON.stringify(payload));
  ensure(plain.length<=MAX,LIMIT);
  if (pass==='') return JSON.stringify({format:FORMAT,payload});
  const salt = randomBytes(16), iv = randomBytes(12);
  const key = await keyFor(pass,salt);
  try {
    const cipher = createCipheriv('aes-256-gcm',key,iv);
    cipher.setAAD(Buffer.from(FORMAT));
    const data = Buffer.concat([cipher.update(plain),cipher.final()]);
    return JSON.stringify({format:FORMAT,salt:salt.toString('base64'),iv:iv.toString('base64'),
      tag:cipher.getAuthTag().toString('base64'),data:data.toString('base64')});
  } finally { key.fill(0); }
}

async function unseal(envelope,pass) {
  ensure(envelope?.format===FORMAT);
  if (Object.hasOwn(envelope,'payload')) {
    ensure(Object.keys(envelope).length===2 && Buffer.byteLength(JSON.stringify(envelope.payload))<=MAX);
    return envelope.payload;
  }
  ensure(Object.keys(envelope).length===5);
  const salt = checked(envelope.salt,16), iv = checked(envelope.iv,12), tag = checked(envelope.tag,16);
  ensure(salt.length===16 && iv.length===12 && tag.length===16);
  const data = checked(envelope.data,MAX);
  const key = await keyFor(pass,salt);
  try {
    const cipher = createDecipheriv('aes-256-gcm',key,iv);
    cipher.setAAD(Buffer.from(FORMAT));
    cipher.setAuthTag(tag);
    return JSON.parse(Buffer.concat([cipher.update(data),cipher.final()]).toString('utf8'));
  } catch { throw Error('Wrong passphrase or damaged bundle.'); }
  finally { key.fill(0); }
}

class PortableReview {
  constructor(folder) { this.folder=folder; }
  clear() { clearTimeout(this.expiry); this.pending=undefined; }
  async open(file) {
    this.clear();
    const envelope = JSON.parse((await bounded(file,46*1024*1024)).toString('utf8'));
    ensure(envelope?.format===FORMAT);
    this.clear();
    this.pending={ticket:randomUUID(),envelope};
    this.expiry=setTimeout(()=>this.clear(),10*60*1000);
    this.expiry.unref();
    if (!Object.hasOwn(envelope,'payload')) return {locked:true,ticket:this.pending.ticket};
    return this.unlock(this.pending.ticket,'');
  }
  async unlock(ticket,pass) {
    const pending = this.pending;
    ensure(pending && ticket===pending.ticket && pending.envelope && !pending.busy);
    pending.busy=true;
    let payload;
    try { payload=await unseal(pending.envelope,pass); }
    finally { pending.busy=false; }
    ensure(pending===this.pending && payload && typeof payload==='object');
    if (payload.theme) {
      const theme = themeFrom(payload.theme);
      this.pending={ticket,theme};
      return {ticket,theme};
    }
    const audio = payload.audio;
    ensure(audio && typeof audio==='object' && !Array.isArray(audio) && Object.keys(audio).length<=64);
    const {bundle} = decodeExchange(JSON.stringify(payload.bundle));
    const files = new Map();
    for (const ref of clips(bundle.item)) {
      const id = path.win32.basename(ref.file);
      ensure(/^[a-f0-9]{64}\.[a-z0-9]{2,4}$/.test(id) && ref.file==='%LASTRA_SHARE%\\'+id && Object.hasOwn(audio,id));
      if (!files.has(id)) {
        const bytes = checked(audio[id],MAX);
        checkAudio(bytes,id.slice(65));
        ensure(digest(bytes)===id.slice(0,64));
        files.set(id,bytes);
      }
      ref.file=path.join(this.folder,id);
    }
    ensure(files.size===Object.keys(audio).length);
    const result = decodeExchange(JSON.stringify(bundle));
    this.pending={ticket,files};
    return {...result,ticket,clips:files.size};
  }
  async accept(ticket) {
    const pending = this.pending;
    ensure(pending && pending.ticket===ticket && (pending.files||pending.theme));
    if (pending.theme) { this.clear(); return pending.theme; }
    if (pending.files.size) await fs.mkdir(this.folder,{recursive:true});
    for (const [id,bytes] of pending.files) {
      const target = path.join(this.folder,id);
      try { await fs.writeFile(target,bytes,{flag:'wx',mode:0o600}); }
      catch (error) {
        if (error.code!=='EEXIST') throw error;
        ensure((await bounded(target,bytes.length)).equals(bytes),'A stored clip has changed.');
      }
    }
    ensure(pending===this.pending);
    this.clear();
    return null;
  }
}

module.exports={PortableReview,themeFrom,portablePayload,clips,seal,unseal};
