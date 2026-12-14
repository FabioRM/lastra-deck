'use strict';

const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const LIMIT = 16 * 1024 * 1024;
const TTL = 120000;
const extension = /\.(?:png|jpe?g|gif|webp|heic|avif|pdf|txt|csv|mp3|wav|m4a|mp4|mov|webm|docx|xlsx|pptx|odt|ods)$/i;

function validName(name) {
  return typeof name === 'string' && name.length <= 120 && extension.test(name) &&
    !/^[. ]|[<>:"/\\|?*\p{Cc}\p{Cf}]|^(?:con|prn|aux|nul|com\d|lpt\d) *\./iu.test(name);
}

// A single, explicitly opened transfer for the whole host. A phone can neither
// select a local path nor cause a native file dialog to open.
class CompanionFiles {
  constructor({ choose, destination, now = Date.now, allowed }) {
    Object.assign(this, { choose, destination, now, allowed });
  }

  clear(id) {
    if (id && this.slot?.owner !== id) return;
    clearTimeout(this.timer);
    this.slot = null;
  }

  active(device) {
    const slot = this.slot;
    if (!slot || slot.owner !== device.id) return;
    if (slot.expires <= this.now() || !this.allowed(device)) {
      this.clear();
      return;
    }
    return slot;
  }

  view(device) {
    const slot = this.active(device);
    if (!slot || slot.state === 'choosing') return;
    const { state, token, expires, name, size } = slot;
    return { state, token, expires, name, size };
  }

  async edit(device, command) {
    if (!this.allowed(device)) throw Error('Device unavailable.');
    const current = this.active(device);
    if (command.action === 'discard-file' || command.action === 'save-file') {
      if (!current || command.token !== current.token) throw Error('Transfer expired.');
      if (command.action === 'discard-file') return this.clear();
      if (current.state !== 'received' || current.saving) throw Error('File unavailable.');
      current.saving = true;
      try {
        const file = await this.destination(current.name);
        if (!file) return;
        if (this.active(device) !== current || !validName(path.basename(file)) ||
            path.extname(file).toLowerCase() !== path.extname(current.name).toLowerCase()) throw Error();
        // Never overwrite an existing file, even if the native dialog allowed it.
        await fs.writeFile(file, current.bytes, { flag: 'wx', mode: 0o600 });
        if (this.slot === current) this.clear();
      } catch {
        throw Error('Choose a new file name with the original extension.');
      } finally { current.saving = false; }
      return;
    }
    if (this.slot && this.slot.expires > this.now()) throw Error('Finish the open transfer first.');
    const receive = command.action === 'receive-file';
    const slot = this.slot = { owner: device.id, state: receive ? 'waiting' : 'choosing',
      token: randomUUID(), expires: this.now() + TTL };
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.clear(), TTL).unref();
    if (receive) return;
    try {
      const file = await this.choose();
      if (!file) return;
      const name = path.basename(file);
      if (!validName(name) || this.active(device) !== slot) throw Error();
      const handle = await fs.open(file, 'r');
      try {
        const stat = await handle.stat();
        if (!stat.isFile() || !stat.size || stat.size > LIMIT) throw Error();
        const bytes = Buffer.alloc(stat.size);
        let offset = 0;
        while (offset < stat.size) {
          const result = await handle.read(bytes, offset, stat.size - offset, offset);
          if (!result.bytesRead || this.active(device) !== slot) throw Error();
          offset += result.bytesRead;
        }
        Object.assign(slot, { state: 'download', name, size: stat.size, bytes });
      } finally { await handle.close(); }
    } catch { throw Error('Choose a supported file up to 16 MiB.'); }
    finally { if (this.slot === slot && slot.state === 'choosing') this.clear(); }
  }

  async upload(device, request) {
    const slot = this.active(device);
    if (!slot || slot.state !== 'waiting' || slot.token !== request.headers['x-lastra-transfer']) return false;
    const name = decodeURIComponent(request.headers['x-lastra-name'] ?? '');
    const size = Number(request.headers['content-length']);
    if (!validName(name) || !Number.isSafeInteger(size) || size <= 0 || size > LIMIT) return false;
    slot.state = 'uploading';
    try {
      const bytes = Buffer.alloc(size);
      let offset = 0;
      for await (const chunk of request) {
        if (this.active(device) !== slot || chunk.length > size - offset) return false;
        offset += chunk.copy(bytes, offset);
      }
      if (offset !== size || this.active(device) !== slot) return false;
      Object.assign(slot, { state: 'received', name, size, bytes });
      return true;
    } finally { if (this.slot === slot && slot.state === 'uploading') this.clear(); }
  }

  take(device, token) {
    const slot = this.active(device);
    if (!slot || slot.token !== token || slot.state !== 'download') return;
    this.clear();
    return slot.bytes;
  }
}

module.exports = { CompanionFiles, validName, LIMIT };
