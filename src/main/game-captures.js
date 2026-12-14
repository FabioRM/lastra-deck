'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const {setTimeout:wait} = require('node:timers/promises');
const {randomUUID} = require('node:crypto');

class GameCaptures {
  constructor({folder,foreground,available,send,show,sleep = wait}) {
    Object.assign(this,{folder,foreground,available,send,show,sleep});
    this.recent = new Map();
    this.busy = false;
  }

  async files() {
    const names = await fs.readdir(this.folder,{withFileTypes:true}).catch(() => []);
    const rows = [];
    for (const entry of names) {
      if (!this.available()) return [];
      if (!entry.isFile() || !/\.(png|mp4)$/i.test(entry.name)) continue;
      const file = path.join(this.folder,entry.name);
      const stat = await fs.lstat(file).catch(() => null);
      if (stat?.isFile() && !stat.isSymbolicLink()) rows.push({file,name:entry.name,bytes:stat.size,time:stat.mtimeMs});

    }
    return rows.sort((a,b) => b.time - a.time);
  }

  async snapshot() {
    if (!this.available()) return {status:'unavailable'};
    const rows = await this.files();
    if (!this.available()) return {status:'unavailable'};
    const recent = rows.slice(0,12).map(row => ({...row,id:randomUUID()}));
    this.recent = new Map(recent.map(row => [row.id,row]));
    const active = this.foreground();
    return {status:'ready',recent:recent.map(({id,name,bytes,time}) => ({id,name,bytes,time})),
      app:active?.executable,target:active?.id};
  }

  async change({action,target,id}) {
    if (!this.available() || this.busy) throw Error('Capture unavailable');
    if (action === 'show') {
      const row = this.recent.get(id);
      if (!row) throw Error('Refresh recent captures');
      const stat = await fs.lstat(row.file).catch(() => null);
      if (!stat?.isFile() || stat.mtimeMs !== row.time || !this.available()) throw Error('Refresh recent captures');
      this.show(row.file);
      return {ok:true};
    }
    if (!target || !['screenshot','clip'].includes(action)) throw Error('Choose a capture target');
    this.busy = true;
    try {
      const before = new Set(await fs.readdir(this.folder).catch(error => {
        if (error.code === 'ENOENT') return [];
        throw Error('Capture folder unavailable');
      }));
      if (!this.available() || this.foreground()?.id !== target) throw Error('The active window changed');
      this.send(action === 'clip' ? 'Win+Alt+G' : 'Win+Alt+PrintScreen');
      const ext = action === 'clip' ? '.mp4' : '.png';
      let candidate;
      for (let i=0; i<16; i++) {
        await this.sleep(500);
        if (!this.available()) break;
        const names = await fs.readdir(this.folder).catch(() => []);
        const matches = names.filter(name => !before.has(name) && name.toLowerCase().endsWith(ext));
        if (matches.length > 1) break;
        if (!matches.length) continue;
        const name = matches[0];
        const stat = await fs.lstat(path.join(this.folder,name)).catch(() => null);
        if (!stat?.isFile() || !stat.size) continue;
        if (candidate?.name === name && candidate.size === stat.size && candidate.time === stat.mtimeMs) {
          return {ok:true,saved:name};
        }
        candidate = {name,size:stat.size,time:stat.mtimeMs};
      }
      return {ok:true,saved:null};
    } finally { this.busy = false; }
  }
}

module.exports = {GameCaptures};
