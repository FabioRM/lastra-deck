'use strict';

const {execFile} = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path').win32;
const {randomUUID} = require('node:crypto');

const documents = new Set('txt md csv pdf jpg jpeg png gif webp bmp tif tiff mp3 mp4 mov wav m4a flac mkv avi docx xlsx pptx odt ods odp'.split(' '));
const ranges = ['day','week','month'];
const sizes = ['small','medium','large'];

function query({name = '',extension = '',date = '',size = ''}, now = Date.now()) {
  if (![name,extension,date,size].every(v => typeof v === 'string') ||
      name.length > 100 || /[\x00-\x1f%*?[\]\\/]/.test(name) ||
      (extension && !/^\.?[a-z0-9]{1,14}$/i.test(extension)) ||
      (date && !ranges.includes(date)) || (size && !sizes.includes(size))) {
    throw Error('Check the search filters');
  }
  const tests = ["SCOPE='file:'","System.FileExtension IS NOT NULL"];
  if (name.trim()) tests.push("System.FileName LIKE '%" + name.trim().replaceAll("'","''") + "%'");
  if (extension) tests.push("System.FileExtension = '." + extension.replace(/^\./,'').toLowerCase() + "'");
  if (date) {
    const days = [1,7,30][ranges.indexOf(date)];
    tests.push("System.DateModified >= '" + new Date(now - days * 86400000).toISOString().slice(0,19) + "Z'");
  }
  if (size === 'small') tests.push('System.Size < 1048576');
  if (size === 'medium') tests.push('System.Size >= 1048576 AND System.Size < 104857600');
  if (size === 'large') tests.push('System.Size >= 104857600');
  if (tests.length === 2) throw Error('Choose a filter first');
  return 'SELECT TOP 40 System.ItemPathDisplay, System.Size, System.DateModified FROM SystemIndex WHERE ' +
    tests.join(' AND ') + ' ORDER BY System.DateModified DESC';
}

// The command is constant. The SQL string never passes through a shell parser.
const script = [
  "$ErrorActionPreference='Stop'",
  '[Console]::OutputEncoding=[Text.Encoding]::UTF8',
  '$db=New-Object -ComObject ADODB.Connection',
  '$db.Open(\'Provider=Search.CollatorDSO;Extended Properties="Application=Windows"\')',
  '$rs=$db.Execute($env:LASTRA_INDEX_FILTER)',
  'while (!$rs.EOF) {',
  '  $date=$rs.Fields.Item(2).Value',
  '  if ($date -is [DateTime]) { $date=$date.ToString("yyyy-MM-dd") } else { $date="" }',
  '  [pscustomobject]@{file=[string]$rs.Fields.Item(0).Value;bytes=[string]$rs.Fields.Item(1).Value;date=$date} | ConvertTo-Json -Compress',
  '  $rs.MoveNext()',
  '}',
  '$rs.Close(); $db.Close()',
].join('\n');

function searchIndex(sql) {
  return new Promise((resolve,reject) => {
    const ps = path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
    execFile(ps,['-NoProfile','-NonInteractive','-Command',script],{
      windowsHide:true,timeout:12000,maxBuffer:512000,env:{...process.env,LASTRA_INDEX_FILTER:sql},
    },(error,stdout) => {
      if (!error) {
        try { return resolve(stdout.trim().split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line))); }
        catch { /* Treat malformed provider responses as unavailable. */ }
      }
      reject(Error('Windows Search is unavailable'));
    });
  });
}

function local(file) {
  return typeof file === 'string' && /^[a-z]:\\[^:<>|?*\x00-\x1f]+$/i.test(file) &&
    file === path.normalize(file) && !/[ .](\\|$)/.test(file);
}

function canOpen(file) {
  return local(file) && documents.has(path.extname(file).slice(1).toLowerCase());
}

class FileSearch {
  constructor({shell,available,search = searchIndex,files = fs}) {
    Object.assign(this,{shell,available,search,files});
    this.hits = new Map();
  }

  async find(filters) {
    if (this.busy) throw Error('Search already running');
    this.busy = true;
    this.hits.clear();
    try {
      const rows = await this.search(query(filters));
      if (!this.available()) throw Error('Search interrupted');
      const results = [];
      for (const {file,bytes,date} of rows.slice(0,40)) {
        if (!local(file) || (filters.name && !path.basename(file).toLowerCase().includes(filters.name.trim().toLowerCase()))) continue;
        const id = randomUUID();
        this.hits.set(id,{file,expires:Date.now()+300000});
        results.push({id,file,bytes:Number(bytes)||0,date,open:canOpen(file)});
      }
      return {ok:true,results};
    } finally { this.busy = false; }
  }

  async use(id,open) {
    const hit = this.hits.get(id);
    if (!hit || hit.expires < Date.now()) throw Error('Search again');
    const {file} = hit;
    const stat = await this.files.lstat(file).catch(() => null);
    if (!stat?.isFile() || stat.isSymbolicLink() ||
        (await this.files.realpath(file)).toLowerCase() !== file.toLowerCase() ||
        !this.available() || this.hits.get(id) !== hit) throw Error('File no longer available');
    if (!open) this.shell.showItemInFolder(file);
    else {
      if (!canOpen(file)) throw Error('Show in folder only');
      if (await this.shell.openPath(file)) throw Error('File could not be opened');
    }
    return {ok:true};
  }
}

module.exports = { FileSearch, query, searchIndex, local, canOpen };
