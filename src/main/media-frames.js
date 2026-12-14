// @ts-check
'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { readMonitorConfig } = require('./monitoring-config');

const IMAGE = 8 * 1024 * 1024;
const VIDEO = 32 * 1024 * 1024;
const types = new Map(Object.entries({
  '.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.gif':'image/gif','.webp':'image/webp',
  '.mp4':'video/mp4','.webm':'video/webm',
}));
const typeOf = file => types.get(path.extname(file).toLowerCase());
const slotOK = slot => Number.isInteger(slot) && slot >= 1 && slot <= 12;

function local(file) {
  return typeof file === 'string' && path.isAbsolute(file) && !/^[\\/]{2}|[\p{Cc}]/u.test(file)
    && (process.platform !== 'win32' || (/^[a-z]:[\\/]/i.test(file) && !file.slice(2).includes(':')));
}

function frameSettings(raw) {
  const {frames = [],cameras = []} = raw ?? {};
  if (raw?.version !== 1 || ![frames,cameras].every(list => Array.isArray(list) && list.length <= 12)) throw Error('Invalid media slots');
  const media = new Map(), snapshots = new Map();
  let idle;
  for (const item of frames) {
    const {slot,file,folder,fit = 'fill',interval = 30} = item ?? {};
    if (!slotOK(slot) || media.has(slot) || (file === undefined) === (folder === undefined) ||
        !local(file ?? folder) || (file !== undefined && !typeOf(file)) ||
        !['fill','fit'].includes(fit) || !Number.isInteger(interval) || interval < 5 || interval > 3600 ||
        (item.idle !== undefined && typeof item.idle !== 'boolean') || (item.idle && idle)) throw Error('Invalid media slot');
    const config = {slot,file,folder,fit,interval};
    media.set(slot,config);
    if (item.idle) idle = config;
  }
  for (const item of cameras) {
    const {slot,url} = item ?? {};
    const address = new URL(url);
    if (!slotOK(slot) || snapshots.has(slot) || typeof url !== 'string' || url.length > 2048 || address.username ||
        address.password || address.hash || address.search || !(address.protocol === 'https:' ||
        (address.protocol === 'http:' && address.hostname === '127.0.0.1'))) throw Error('Invalid camera slot');
    snapshots.set(slot,address.href);
  }
  return {media,snapshots,idle};
}

function sniff(bytes) {
  const header = (start,end) => bytes.toString('latin1',start,end);
  if (header(0,8) === '\x89PNG\r\n\x1a\n') return 'image/png';
  if (header(0,3) === '\xff\xd8\xff') return 'image/jpeg';
  if (['GIF87a','GIF89a'].includes(header(0,6))) return 'image/gif';
  if (header(0,4) === 'RIFF' && header(8,12) === 'WEBP') return 'image/webp';
  if (header(4,8) === 'ftyp') return 'video/mp4';
  if (header(0,4) === '\x1a\x45\xdf\xa3') return 'video/webm';
  throw Error('Unsupported media');
}

async function resolveLocal(file) {
  const stat = await fs.lstat(file);
  if (stat.isSymbolicLink() || !local(await fs.realpath(file))) throw Error('Choose a local file');
  return stat;
}

async function readFrame({file,folder,fit,interval}, index) {
  let total = 1;
  if (folder) {
    if (!(await resolveLocal(folder)).isDirectory()) throw Error('Invalid folder');
    const dir = await fs.opendir(folder);
    const entries = [];
    let scanned = 0;
    for await (const entry of dir) {
      if (++scanned > 4096) throw Error('Use a smaller folder');
      if (entry.isFile() && typeOf(entry.name)?.startsWith('image/')) entries.push(entry.name);
    }
    if (!entries.length) throw Error('No pictures');
    entries.sort();
    total = entries.length;
    file = path.join(folder,entries[index % total]);
  }
  const mime = typeOf(file);
  const limit = mime.startsWith('video/') ? VIDEO : IMAGE;
  const stat = await resolveLocal(file);
  if (!stat.isFile() || stat.size > limit) throw Error('Invalid file');
  const input = await fs.open(file,'r');
  try {
    const after = await input.stat();
    if (!after.isFile() || after.size !== stat.size || after.ino !== stat.ino) throw Error('Media changed');
    const bytes = Buffer.alloc(after.size);
    let offset = 0;
    while (offset < bytes.length) {
      const {bytesRead} = await input.read(bytes,offset,bytes.length - offset,offset);
      if (!bytesRead) throw Error('Media changed');
      offset += bytesRead;
    }
    if (sniff(bytes) !== mime) throw Error('Invalid media type');
    return {mime,bytes,fit,interval,total};
  } finally { await input.close(); }
}

async function snapshot(url,fetcher,signal) {
  const response = await fetcher(url,{credentials:'omit',cache:'no-store',redirect:'error',signal});
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw Error('Camera unavailable');
  }
  const reader = response.body.getReader();
  const parts = [];
  let size = 0;
  try {
    for (;;) {
      const {value,done} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > IMAGE) throw Error('Image too large');
      parts.push(value);
    }
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
  const bytes = Buffer.concat(parts);
  const mime = sniff(bytes);
  if (!['image/jpeg','image/png'].includes(mime)) throw Error('Unsupported camera format');
  return {bytes,mime};
}

class MediaFrames {
  constructor(file,{fetcher = globalThis.fetch,now = Date.now} = {}) {
    this.file = file;
    this.fetcher = fetcher;
    this.now = now;
    this.last = new Map();
    this.pending = new Map();
  }

  async read(kind,slot,index = 0) {
    if (!['camera','frame','idle'].includes(kind) || (kind !== 'idle' && !slotOK(slot)) ||
        !Number.isSafeInteger(index) || index < 0) return {status:'invalid'};
    const camera = kind === 'camera';
    const get = () => {
      const data = readMonitorConfig(this.file,'Widget sources',frameSettings);
      if (!Array.isArray(data)) return kind === 'idle' ? data.idle : (camera ? data.snapshots : data.media).get(slot);
    };
    try {
      const spec = get();
      if (!spec) return {status:'setup'};
      const key = JSON.stringify([kind,spec,index]);
      if (this.pending.has(key)) return await this.pending.get(key);
      if (this.pending.size >= 3) return {status:'busy'};
      if (camera) {
        const at = this.now();
        if (at >= this.last.get(slot) && at - this.last.get(slot) < 1500) return {status:'busy'};
        this.last.set(slot,at);
      }
      const pending = (camera ? snapshot(spec,this.fetcher,AbortSignal.timeout(6000)) : readFrame(spec,index))
        .then(data => JSON.stringify(get()) === JSON.stringify(spec) ? {status:'ready',...data} : {status:'unavailable'})
        .finally(() => this.pending.delete(key));
      this.pending.set(key,pending);
      return await pending;
    } catch { return {status:'unavailable'}; }
  }
}

module.exports = { MediaFrames, frameSettings };
