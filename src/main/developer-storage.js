'use strict';

const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs/promises');
const {promisify} = require('node:util');
const {execFile} = require('node:child_process');
const {createHash,randomUUID} = require('node:crypto');
const {scan,direct,local} = require('./storage-map');

const registry = [
  "$ErrorActionPreference='Stop'",
  '[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)',
  "$items=@(Get-ChildItem -LiteralPath 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Lxss' | ForEach-Object {",
  "  [pscustomobject]@{name=$_.GetValue('DistributionName');folder=$_.GetValue('BasePath');file=$_.GetValue('VhdFileName')}",
  '})',
  'ConvertTo-Json -Compress -InputObject $items',
].join('\n');

async function registeredDisks(signal) {
  const exe=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  const {stdout}=await promisify(execFile)(exe,['-NoProfile','-NonInteractive','-Command',registry],
    {timeout:5000,windowsHide:true,maxBuffer:65536,signal});
  return JSON.parse(stdout);
}

async function disks(wsl,signal,read=registeredDisks,platform=process.platform,localAppData=process.env.LOCALAPPDATA) {
  if (platform!=='win32') return {state:'unsupported',items:[]};
  const items=[];
  const files=new Set();
  async function add(name,file,state) {
    if (!local(file) || files.has(file.toLowerCase())) return;
    try {
      await direct(file);
      const stat=await fs.lstat(file);
      if (!stat.isFile()) return;
      files.add(file.toLowerCase());
      items.push({name,bytes:stat.size,state});
    } catch { /* Missing or relocated virtual disk. */ }
  }
  const snapshot=await wsl.snapshot({fresh:true});
  const rows=await read(signal).catch(()=>[]);
  for (const distro of snapshot.distributions) {
    const row=rows.find(item=>item.name===distro.name);
    const file=row?.file || 'ext4.vhdx';
    if (typeof row?.folder!=='string' || typeof file!=='string' || !/^[^\\/:]+\.vhdx$/i.test(file)) continue;
    const folder=row.folder.replace(/^\\\\\?\\(?=[a-z]:\\)/i,'');
    await add(distro.name,path.join(folder,file),distro.state);
  }
  if (local(localAppData)) {
    const base=path.join(localAppData,'Docker','wsl');
    for (const rel of ['disk/docker_data.vhdx','data/ext4.vhdx','distro/ext4.vhdx']) {
      await add('Docker Desktop · '+rel,path.join(base,rel),'disk');
    }
  }
  return {state:snapshot.status,items,missing:snapshot.distributions.filter(d=>d.version===2&&!items.some(item=>item.name===d.name)).length};
}

async function models(signal) {
  const home=os.homedir();
  const items=[];
  const folders=[
    ['Ollama',process.env.OLLAMA_MODELS || path.join(home,'.ollama','models')],
    ['Hugging Face',process.env.HF_HUB_CACHE || path.join(process.env.HF_HOME || path.join(home,'.cache','huggingface'),'hub')],
    ['LM Studio',path.join(home,'.lmstudio','models')],
  ];
  for (const [name,folder] of folders) {
    signal.throwIfAborted();
    if (!local(folder)) continue;
    try {
      const row=await scan(folder,{signal,limit:50000});
      items.push({name,bytes:row.bytes,partial:row.partial||row.skipped>0});
    } catch { signal.throwIfAborted(); }
  }
  return items;
}

function signature(context,engine,items) {
  const rows=items.map(item=>[item.ID,item.Size,item.InUse,item.Containers,item.RepoTags]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])));
  return createHash('sha256').update(JSON.stringify([context.key,engine,rows])).digest('hex');
}
async function dockerUsage(provider) {
  const context=await provider.context({fresh:true});
  if (context.status!=='local') return {view:{status:context.status}};
  try {
    const info=await provider.json(context,'/info',{maxBytes:1024*1024});
    if (typeof info?.ID!=='string' || !info.ID) throw Error();
    const data=await provider.json(context,'/system/df',{maxBytes:16*1024*1024,timeout:15000});
    const images=data.Images ?? [],cache=data.BuildCache ?? [];
    if (!Array.isArray(images) || !Array.isArray(cache)) throw Error();
    const amount = rows=>rows.reduce((sum,item)=>sum+(Number.isSafeInteger(item.Size)&&item.Size>0?item.Size:0),0);
    const view={status:'ready',context:context.name,controls:provider.enabledContext===context.key,
      images:{count:images.length,bytes:Number.isSafeInteger(data.LayersSize)&&data.LayersSize>=0?data.LayersSize:amount(images)},
      cache:{count:cache.length,bytes:amount(cache)}};
    return {view,context,token:randomUUID(),expires:Date.now()+120000,
      images:signature(context,info.ID,images),cache:signature(context,info.ID,cache)};
  } catch { return {view:{status:'offline',context:context.name}}; }
}

const routes = {
  images:'/images/prune?filters='+encodeURIComponent(JSON.stringify({dangling:['false']})),
  cache:'/build/prune?all=true',
};

async function prune(provider,plan,kind,allowed) {
  if (!Object.hasOwn(routes,kind) || !plan?.view.controls || !plan.view[kind].count ||
      provider.mutating || !allowed() || plan.expires<=Date.now()) throw Error('Review expired.');
  provider.mutating=true;
  try {
    const current=await dockerUsage(provider);
    if (!current.view.controls || current[kind]!==plan[kind] || provider.enabledContext!==plan.context.key ||
        !allowed() || plan.expires<=Date.now()) throw Error('Review expired.');
    const reply=await provider.json(current.context,routes[kind],{method:'POST',timeout:60000,maxBytes:8*1024*1024});
    if (!Number.isSafeInteger(reply.SpaceReclaimed) || reply.SpaceReclaimed<0) throw Error('Unknown outcome.');
    return {bytes:reply.SpaceReclaimed};
  } finally { provider.mutating=false; provider.cache=null; }
}

module.exports={disks,models,dockerUsage,prune};
