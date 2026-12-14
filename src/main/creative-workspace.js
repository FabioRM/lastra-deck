'use strict';

const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {writeAtomic}=require('./write-atomic');

const apps={
  'adobe premiere pro.exe':'Premiere Pro','photoshop.exe':'Photoshop',
  'illustrator.exe':'Illustrator','resolve.exe':'DaVinci Resolve','blender.exe':'Blender',
};
const video={tools:[
  {name:'Frames',down:'previous-frame',up:'next-frame'},
  {name:'Timeline zoom',down:'zoom-out',up:'zoom-in'},
],groups:[
  {name:'Transport',keys:['play-pause','stop','mark-in','mark-out']},
  {name:'Editing',keys:['split','add-edit','undo']},
  {name:'Export',keys:['export']},{name:'Workspaces',keys:['editing','colour','audio']},
]};
const paint={tools:[
  {name:'Brush size',down:'smaller-brush',up:'larger-brush'},
  {name:'Opacity',down:'less-opacity',up:'more-opacity'},
  {name:'Zoom',down:'zoom-out',up:'zoom-in'},
],groups:[
  {name:'Brushes',keys:['brush','eraser','pencil']},{name:'Opacity',keys:['opacity-25','opacity-50','opacity-100']},
  {name:'Colours',keys:['swap-colours','default-colours','eyedropper']},{name:'Export',keys:['export','save-as']},
  {name:'Workspaces',keys:['painting','photography']},
]};
const defaults={version:1,apps:{'adobe premiere pro.exe':video,'resolve.exe':video,'photoshop.exe':paint,'illustrator.exe':paint,'blender.exe':video}};
const text=(value,n=64)=>typeof value==='string' && value.trim() && value.length<=n && !/[\p{Cc}\p{Cf}]/u.test(value);
const id=value=>text(value,128) && !value.startsWith('edit:');
function check(value) {if (!value) throw Error('Invalid creative workspace.');}
function normalize(data) {
  check(data?.version===1 && data.apps && typeof data.apps==='object' && !Array.isArray(data.apps));
  for (const [exe,entry] of Object.entries(data.apps)) {
    check(Object.hasOwn(apps,exe) && Array.isArray(entry.tools) && Array.isArray(entry.groups) &&
      entry.tools.length<=12 && entry.groups.length<=12);
    for (const tool of entry.tools) check(text(tool.name) && id(tool.down) && id(tool.up) && tool.down!==tool.up);
    for (const group of entry.groups) check(text(group.name) && Array.isArray(group.keys) &&
      group.keys.length<=24 && group.keys.every(id));
  }
  return data.apps;
}

function read(file,max) {
  if (fs.statSync(file).size>max) throw Error();
  return JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
}

function premiere(file,now) {
  try {
    const data=read(file,4096);
    if (data.version!==1 || !Number.isSafeInteger(data.at) || data.at>now+1000 || now-data.at>3500 ||
        !text(data.project,200) || !text(data.sequence,200) ||
        !Number.isFinite(data.seconds) || data.seconds<0 || data.seconds>9999999) return null;
    return {project:data.project,sequence:data.sequence,seconds:data.seconds};
  } catch {return null;}
}

class CreativeWorkspace {
  constructor(folder,{context,run,openConfig,now=Date.now}) {
    this.file=path.join(folder,'creative-tools.json');
    this.resolve=new (require('./resolve-reader').ResolveReader)({now});
    this.sequence=path.join(folder,'lastra-premiere.json');
    Object.assign(this,{context,run,openConfig,now});
  }
  bindings() {
    return normalize(fs.existsSync(this.file)?read(this.file,65536):defaults);
  }
  snapshot() {
    try {
      const current=this.context();
      if (current?.exe!=='resolve.exe') this.resolve.stop();
      if (!current) return {status:'inactive'};
      const {exe,revision,window,keys}=current;
      const config=this.bindings()[exe];
      if (!config || !window) return {status:'inactive'};
      const available=new Map(keys.map(key=>[key.id,key.label]));
      const tools=config.tools.map(({name,down,up})=>({name,down,up,enabled:available.has(down)&&available.has(up)}));
      const groups=config.groups.map(({name,keys:ids})=>({name,keys:ids.map(key=>({
        id:key,name:available.get(key)??key,enabled:available.has(key),
      }))}));
      const token=createHash('sha256').update(JSON.stringify([exe,revision,String(window),tools,groups])).digest('hex');
      return {status:'ready',token,tools,groups,keys,app:apps[exe],
        context:exe==='adobe premiere pro.exe'?premiere(this.sequence,this.now()):exe==='resolve.exe'?this.resolve.read():null};
    } catch {return {status:'invalid'};}
  }
  async change(command, stillAllowed = () => true) {
    if (command.action==='stop') {this.stop();return {ok:true};}
    if (command.action==='configure') {
      if (!fs.existsSync(this.file)) writeAtomic(this.file,JSON.stringify(defaults,null,2));
      return this.openConfig(this.file);
    }
    const current=this.snapshot();
    if (this.busy || current.status!=='ready' || command.token!==current.token) return {ok:false};
    let id,count=1;
    if (command.action==='tap') {
      const key=current.groups.flatMap(group=>group.keys).find(item=>item.id===command.id && item.enabled);
      if (!key) return {ok:false};
      id=key.id;
    } else if (command.action==='step' && Number.isInteger(command.index) &&
        Number.isInteger(command.delta) && command.delta!==0 && Math.abs(command.delta)<=10) {
      const tool=current.tools[command.index];
      if (!tool?.enabled) return {ok:false};
      id=command.delta<0?tool.down:tool.up;
      count=Math.abs(command.delta);
    } else return {ok:false};
    const abort=this.busy=new AbortController();
    const allowed=()=>stillAllowed() && !abort.signal.aborted && this.snapshot().token===current.token;
    let sent=0;
    try {
      for (;sent<count;sent++) {
        if (!allowed() || !(await this.run(id,allowed,abort.signal))?.ok) return {ok:false,sent};
      }
      return {ok:true,sent};
    } catch {return {ok:false,sent};}
    finally {this.busy=null;}
  }
  stop() {this.busy?.abort();this.resolve.stop();}
}

module.exports={CreativeWorkspace,normalize,premiere,apps};
