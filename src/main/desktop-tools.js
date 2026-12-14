'use strict';

const path = require('node:path').win32;
const fs = require('node:fs');
const {randomUUID} = require('node:crypto');
const {writeAtomic} = require('./write-atomic');
const {DesktopLayout} = require('./desktop-layout');
const {FileSearch,local} = require('./desktop-search');

const reserved = new Set(('csrss winlogon wininit smss services lsass lsm dwm system explorer svchost ' +
  'sihost fontdrvhost taskhostw applicationframehost shellexperiencehost startmenuexperiencehost ' +
  'searchhost securityhealthsystray logonui conhost audiodg').split(' '));

function eligible(file) {
  return local(file) && /\.exe$/i.test(file) && !reserved.has(path.basename(file).toLowerCase().slice(0,-4));
}

function identity(file) {
  if (!eligible(file)) return;
  try {
    const stat = fs.lstatSync(file,{bigint:true});
    if (stat.isFile() && !stat.isSymbolicLink() && fs.realpathSync.native(file).toLowerCase() === file.toLowerCase()) {
      return [stat.dev,stat.ino,stat.size,stat.mtimeNs].join('-');
    }
  } catch { /* Missing or updated applications must be starred again. */ }
}

class DesktopTools {
  constructor(file,{windows,available,shell,confirm,identify = identity,search = undefined,layout = undefined}) {
    Object.assign(this,{file,windows,available,shell,confirm,identify});
    this.files = new FileSearch({shell,available,search});
    if (layout) this.layout = new DesktopLayout({...layout,identify});
    this.seen = new Map();
    this.pins = [];
    if (fs.existsSync(file)) {
      try {
        this.pins = JSON.parse(fs.readFileSync(file,'utf8')).filter(item =>
          eligible(item?.path) && typeof item.stamp === 'string' && typeof item.id === 'string').slice(0,12);
      } catch { this.unreadable = true; }
    }
  }

  snapshot() {
    const reader = this.available() && this.windows();
    if (!reader) return {status:'unavailable'};
    const rows = reader.desktopWindows();
    this.seen = new Map(rows.map(row => [row.id,row]));
    return {
      status:'available',
      windows:rows.map(({id,title,path:file}) => ({id,title,app:path.basename(file),allowed:eligible(file),
        pinned:this.pins.some(pin => pin.path === file)})),
      pins:this.pins.map(({id,path:file}) => ({id,app:path.basename(file),running:rows.some(row => row.path === file)})),
    };
  }

  save(pins) {
    if (this.unreadable) throw Error('Cannot read desktop favourites');
    if (pins.length > 12) throw Error('The dock is full');
    writeAtomic(this.file,JSON.stringify(pins,null,2) + '\n');
    this.pins = pins;
    return {ok:true};
  }

  async change(command) {
    const {action,id,filters} = command;
    if (!this.available()) throw Error('Open Windows & files on the deck');
    if (action === 'search') return this.files.find(filters);
    if (action === 'open' || action === 'show') return this.files.use(id,action === 'open');
    const reader = this.windows();
    if (!reader || this.review) throw Error('Window control unavailable');
    if (action === 'unpin') {
      if (!this.pins.some(item => item.id === id)) throw Error('Unknown favourite');
      return this.save(this.pins.filter(item => item.id !== id));
    }
    if (action === 'activate') {
      const pin = this.pins.find(item => item.id === id);
      if (!pin) throw Error('Unknown favourite');
      const status = reader.focusApp({path:pin.path});
      if (status === 'focused') return {ok:true};
      if (status !== 'missing') throw Error('Windows blocked activation');
      if (this.identify(pin.path) !== pin.stamp) throw Error('App changed. Star it again.');
      if (await this.shell.openPath(pin.path)) throw Error('App could not be opened');
      return {ok:true};
    }
    const before = this.seen.get(id);
    const current = () => reader.desktopWindows().find(row =>
      row.id === id && row.path === before?.path && row.title === before?.title);
    if (!before || !current()) throw Error('Refresh the window list');
    if (action === 'focus') {
      if (!reader.focusWindow(id,before.path)) throw Error('Windows blocked activation');
      return {ok:true};
    }
    if (!eligible(before.path)) throw Error('Protected window');
    if (this.layout && action === 'arrange') return this.layout.prepare(before,reader);
    if (this.layout && action === 'move') {
      this.review = true;
      try {
        return await this.layout.move(command,before,reader,() => this.available() && current());
      } finally { this.review = false; }
    }
    if (action === 'star') {
      if (this.pins.some(item => item.path === before.path)) return {ok:true};
      const stamp = this.identify(before.path);
      if (!stamp) throw Error('Cannot verify this app');
      return this.save([...this.pins,{id:randomUUID(),path:before.path,stamp}]);
    }
    if (action !== 'close') throw Error('Unknown window command');
    this.review = true;
    try {
      if (!await this.confirm(before)) return {ok:true,cancelled:true};
      if (!this.available() || !current() || !reader.requestClose(before)) throw Error('Window changed or protected');
      return {ok:true};
    } finally { this.review = false; }
  }
}

module.exports = { DesktopTools, eligible };
