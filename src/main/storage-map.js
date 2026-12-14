'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const {randomUUID} = require('node:crypto');

const day = 86400000;
function largest(list,item,limit=20) {
  if (!item.bytes || (list.length===limit && list.at(-1).bytes>=item.bytes)) return;
  list.push(item);
  list.sort((a,b)=>b.bytes-a.bytes);
  if (list.length>limit) list.pop();
}

function local(file) {
  return typeof file==='string' && path.isAbsolute(file) && !/^[\\/]{2}/.test(file);
}

async function direct(file) {
  if (!local(file)) throw Error('Choose a local folder.');
  const absolute = path.resolve(file);
  const real = await fs.realpath(absolute);
  if (path.relative(absolute,real)!=='') throw Error('Choose a folder without links.');
  return absolute;
}

// Visit directories depth first. Only the largest rows and the traversal stack
// survive each batch. Metadata reads never open the contents of user files.
async function scan(folder,{signal,limit=250000,depthLimit=64,progress}={}) {
  const root = await direct(folder);
  const rootStat = await fs.lstat(root);
  if (!rootStat.isDirectory()) throw Error('Choose a folder.');
  const result = {root,visited:0,files:0,skipped:0,partial:false,largest:[],folders:[],children:[]};
  let last = Date.now();
  async function visit(directory,depth) {
    let bytes = 0;
    try {
      const entries = await fs.opendir(directory);
      let batch = [];
      async function flush() {
        signal?.throwIfAborted();
        const stats = await Promise.all(batch.map(name=>fs.lstat(path.join(directory,name)).catch(()=>null)));
        const names = batch;
        batch = [];
        for (const [i,stat] of stats.entries()) {
          signal?.throwIfAborted();
          const name=names[i],file=path.join(directory,name);
          if (!stat || stat.isSymbolicLink() || stat.dev!==rootStat.dev || !(stat.isFile() || stat.isDirectory())) {
            result.skipped++;
            continue;
          }
          const dir=stat.isDirectory();
          if (dir && depth>=depthLimit) { result.partial=true; continue; }
          const size=dir ? await visit(file,depth+1) : stat.size;
          if (!dir) result.files++;
          const item = {name,relative:path.relative(root,file),bytes:size,dir};
          largest(dir?result.folders:result.largest,item);
          if (depth===0) largest(result.children,item,28);
          bytes+=size;
          if (Date.now()-last>=350) {
            last=Date.now();
            progress?.(result.visited);
          }
        }
      }
      for await (const entry of entries) {
        signal?.throwIfAborted();
        if (result.visited>=limit) { result.partial=true; break; }
        result.visited++;
        batch.push(entry.name);
        if (batch.length>=32) await flush();
      }
      if (batch.length) await flush();
    } catch (error) {
      if (!depth || signal?.aborted) throw error;
      result.skipped++;
    }
    return bytes;
  }
  result.bytes=await visit(root,0);
  return result;
}

function categories() {
  const windows=process.platform==='win32';
  const base=windows ? process.env.LOCALAPPDATA : path.join(os.homedir(),'.cache');
  if (!local(base)) return [];
  return [
    ...(windows?[{id:'temporary',folder:path.join(base,'Temp'),older:14,match:/^[^\\/]+\.tmp$/i}]:[]),
    {id:'pip',folder:path.join(base,'pip','http-v2'),older:60,
      match:/^[a-f0-9][\\/][a-f0-9][\\/][a-f0-9][\\/][a-f0-9][\\/][a-f0-9][\\/][a-f0-9]{56}(?:\.body)?$/,nested:true},
  ];
}

const signature = stat=>[stat.dev,stat.ino,stat.size,stat.mtimeMs,stat.ctimeMs,stat.birthtimeMs].join(':');
async function candidate(base,relative,now) {
  if (!base.match.test(relative)) return null;
  const file=path.join(base.folder,relative);
  if (!file.startsWith(base.folder+path.sep)) return null;
  const stat=await fs.lstat(file);
  if (!stat.isFile() || stat.nlink!==1 || !stat.ino || !stat.size ||
      Math.max(stat.mtimeMs,stat.ctimeMs,stat.birthtimeMs,stat.atimeMs)>now-base.older*day) return null;
  return {file,relative,stamp:signature(stat),bytes:stat.size};
}

async function review(base,signal,now=Date.now()) {
  await direct(base.folder);
  const files=[];
  let visited=0,skipped=0;
  async function find(directory,level) {
    const entries=await fs.opendir(directory);
    for await (const entry of entries) {
      signal?.throwIfAborted();
      if (++visited>20000 || files.length>=500) break;
      const file=path.join(directory,entry.name);
      try {
        if (base.nested && level<5 && entry.isDirectory() && /^[a-f0-9]$/.test(entry.name)) {
          await direct(file);
          await find(file,level+1);
        } else if (entry.isFile()) {
          const item=await candidate(base,path.relative(base.folder,file),now);
          if (item) files.push(item);
        }
      } catch {
        signal?.throwIfAborted();
        skipped++;
      }
    }
  }
  await find(base.folder,0);
  return {base,files,skipped,partial:visited>20000 || files.length>=500,token:randomUUID(),
    bytes:files.reduce((sum,item)=>sum+item.bytes,0),expires:now+120000};
}

async function freeBytes(folder) {
  const value=await fs.statfs(folder);
  return value.bavail*value.bsize;
}

async function recycle(plan,{trash,allowed,now=Date.now,free=freeBytes}) {
  if (!allowed() || now()>=plan.expires) throw Error('Review expired.');
  const result={moved:0,bytes:0,skipped:0,freed:null};
  const before=await free(plan.base.folder).catch(()=>null);
  for (const old of plan.files) {
    if (!allowed() || now()>=plan.expires) break;
    try {
      await direct(old.file);
      const current=await candidate(plan.base,old.relative,now());
      if (!current || current.stamp!==old.stamp || !allowed()) continue;
      await trash(current.file);
      result.moved++;
      result.bytes+=old.bytes;
    } catch { /* Continue with other verified files. No permanent deletion fallback. */ }
  }
  result.skipped=plan.files.length-result.moved;
  const after=await free(plan.base.folder).catch(()=>null);
  if (before!==null && after!==null) result.freed=after-before;
  return result;
}

module.exports={categories,review,recycle,scan,local,direct};
