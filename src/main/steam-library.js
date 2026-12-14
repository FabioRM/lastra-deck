'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const {execFile} = require('node:child_process');
const {promisify} = require('node:util');
const {embeddedImageDataUrl} = require('./icons');

async function steamRoot() {
  if (process.platform !== 'win32') return;
  const custom = process.env.LASTRA_STEAM_DIR;
  if (custom && /^[a-z]:[\\/][^:*?"<>|\x00-\x1f]*$/i.test(custom)) return path.normalize(custom);
  const reg = path.join(process.env.SystemRoot,'System32','reg.exe');
  const {stdout} = await promisify(execFile)(reg,['query','HKCU\\Software\\Valve\\Steam','/v','SteamPath'],
    {windowsHide:true,timeout:3000}).catch(() => ({stdout:''}));
  const root = stdout.match(/REG_SZ\s+([a-z]:[\\/][^\r\n]+)/i)?.[1]?.trim();
  return root || path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)','Steam');
}

async function small(file,limit) {
  try {
    const stat = await fs.lstat(file);
    if (!stat.isFile() || stat.size > limit || stat.isSymbolicLink()) return;
    return await fs.readFile(file);
  } catch { return; }
}

function fields(text) {
  return [...text.matchAll(/^\s*"(\w+)"\s+"((?:[^"\\\r\n]|\\.)*)"\s*$/gm)].map(([,key,value]) =>
    [key.toLowerCase(),value.replace(/\\(["\\])/g,'$1')]);
}

function manifest(source,id) {
  if (!/^[1-9]\d{0,9}$/.test(id)) return;
  const {appid,installdir,name,stateflags} = Object.fromEntries(fields(source));
  if (appid !== id || !(Number(stateflags) & 4) || !name?.trim() || !installdir ||
      /[<>:"|?*\\/\x00-\x1f]/.test(installdir) || /[ .]$/.test(installdir) ||
      /[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(name)) return;
  return {id,name:name.trim().slice(0,120),folder:installdir};
}

async function libraries(root) {
  if (!root) return [];
  const text = await small(path.join(root,'steamapps','libraryfolders.vdf'),1024*1024);
  const folders = new Set([root]);
  if (text) for (const [key,value] of fields(text.toString())) {
    if (key === 'path' && /^[a-z]:[\\/][^:*?"<>|\x00-\x1f]*$/i.test(value)) folders.add(path.normalize(value));
    if (folders.size >= 24) break;
  }
  return [...folders].map(folder => path.join(folder,'steamapps'));
}

async function installed(dir,id) {
  const data = await small(path.join(dir,'appmanifest_' + id + '.acf'),512*1024);
  const game = data && manifest(data.toString(),id);
  if (!game) return;
  const directory = path.join(dir,'common',game.folder);
  const stat = await fs.lstat(directory).catch(() => null);
  if (stat?.isDirectory() && !stat.isSymbolicLink()) return {id,name:game.name,directory};
}

class SteamLibrary {
  constructor({root = steamRoot,windows,openExternal,thumbnail}) {
    Object.assign(this,{root,windows,openExternal,thumbnail});
  }

  async cover(root,id) {
    const cache = path.join(root,'appcache','librarycache');
    const dir = path.join(cache,id);
    const stat = await fs.lstat(dir).catch(() => null);
    const nested = stat?.isDirectory() && !stat.isSymbolicLink() ? await fs.readdir(dir).catch(() => []) : [];
    const candidates = [id + '_library_600x900.jpg',id + '_header.jpg',
      ...nested.filter(name => /^(?:library_600x900|header|[a-f0-9]{40})\.jpg$/i.test(name))
        .sort((a,b) => Number(b.startsWith('library')) - Number(a.startsWith('library'))).slice(0,6).map(name => path.join(id,name))];
    for (const name of candidates) {
      const bytes = await small(path.join(cache,name),2*1024*1024);
      if (!bytes) continue;
      const image = embeddedImageDataUrl(this.thumbnail(bytes));
      if (image) return image;
    }
  }

  async list(selected) {
    if (selected !== undefined && (!Array.isArray(selected) || selected.length > 72 ||
        selected.some(id => typeof id !== 'string' || !/^[1-9]\d{0,9}$/.test(id)))) throw Error('Select up to 72 games.');
    const root = await this.root();
    const found = new Map();
    for (const dir of await libraries(root)) {
      const names = selected ?? (await fs.readdir(dir).catch(() => [])).map(name =>
        /^appmanifest_([1-9]\d{0,9})\.acf$/i.exec(name)?.[1]).filter(Boolean).slice(0,3000);
      for (const id of names) {
        if (found.has(id)) continue;
        const game = await installed(dir,id);
        if (!game) continue;
        const image = selected && await this.cover(root,id);
        found.set(id,{id,name:game.name,...(image ? {image} : {})});
      }
    }
    return [...found.values()].sort((a,b) => a.name.localeCompare(b.name));
  }

  async open(id) {
    if (!/^[1-9]\d{0,9}$/.test(id)) throw Error('Invalid game ID');
    for (const dir of await libraries(await this.root())) {
      const game = await installed(dir,id);
      if (!game) continue;
      const windows = this.windows();
      const prefix = game.directory.toLowerCase() + path.sep;
      const match = windows?.desktopWindows().find(row => row.path.toLowerCase().startsWith(prefix));
      if (match) {
        if (!windows.focusWindow(match.id,match.path)) throw Error('Windows blocked activation');
        return;
      }
      await this.openExternal('steam://run/' + id);
      return;
    }
    throw Error('Steam game no longer installed');
  }
}
module.exports = {SteamLibrary,manifest,fields};
