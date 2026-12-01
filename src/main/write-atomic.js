// @ts-check
'use strict';

const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

// Antivirus scanners, the search indexer and OneDrive briefly hold files open on Windows,
// which makes the final rename fail with one of these codes. They usually clear within milliseconds.
const TRANSIENT = new Set(['EPERM', 'EBUSY', 'EACCES']);
const RETRY_DELAYS_MS = [20, 40, 80, 160];
const pause = new Int32Array(new SharedArrayBuffer(4));

function sleep(ms) {
  Atomics.wait(pause, 0, 0, ms);
}

function renameWithRetry(from, to, rename = fs.renameSync) {
  for (let attempt = 0; ; attempt++) {
    try {
      rename(from, to);
      return;
    } catch (err) {
      if (!TRANSIENT.has(err?.code) || attempt >= RETRY_DELAYS_MS.length) throw err;
      sleep(RETRY_DELAYS_MS[attempt]);
    }
  }
}

/**
 * Replace a file so readers see either the old or the new text, never a partial one.
 * The data is flushed before the rename so a power loss cannot leave an empty file behind.
 * Errors keep their original `code` so callers can tell a lock from a full disk.
 * @param {string} file
 * @param {string | Buffer} text
 * @param {{ rename?: (from: string, to: string) => void, mode?: number }} [options]
 */
function writeAtomic(file, text, { rename, mode = 0o666 } = {}) {
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    const fd = fs.openSync(temporary, 'wx',mode);
    try {
      const data = Buffer.isBuffer(text) ? text : Buffer.from(String(text), 'utf8');
      for (let offset = 0; offset < data.length;) offset += fs.writeSync(fd, data, offset, data.length - offset);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    renameWithRetry(temporary, file, rename);
  } finally {
    try { fs.unlinkSync(temporary); } catch { /* already renamed or never created */ }
  }
}

const pending = new Map();

function writeAtomicAsync(file, text, { rename = fs.promises.rename } = {}) {
  const absolute = path.resolve(file);
  const key = process.platform === 'win32' ? absolute.toLowerCase() : absolute;
  const previous = pending.get(key) ?? Promise.resolve();
  const write = previous.catch(() => {}).then(async () => {
    await fs.promises.mkdir(path.dirname(absolute), { recursive: true });
    const temporary = absolute + '.' + randomUUID() + '.tmp';
    const handle = await fs.promises.open(temporary, 'wx');
    try {
      try { await handle.writeFile(text); await handle.sync(); }
      finally { await handle.close(); }
      for (let attempt = 0; ; attempt++) {
        try { await rename(temporary, absolute); break; }
        catch (error) {
          if (!TRANSIENT.has(error.code) || attempt >= RETRY_DELAYS_MS.length) throw error;
          await delay(RETRY_DELAYS_MS[attempt]);
        }
      }
    } finally { await fs.promises.unlink(temporary).catch(() => {}); }
  });
  pending.set(key, write);
  const clear = () => { if (pending.get(key) === write) pending.delete(key); };
  write.then(clear, clear);
  return write;
}

function pendingAtomicWrites() {
  return pending.size ? Promise.allSettled([...pending.values()]) : null;
}

module.exports = { writeAtomic, renameWithRetry, writeAtomicAsync, pendingAtomicWrites };
