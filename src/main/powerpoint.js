'use strict';

const path = require('node:path');
const {spawn} = require('node:child_process');
const {createInterface} = require('node:readline');
const {compileDotNetHelper} = require('./dotnet-helper');

async function launch(cache) {
  const file = await compileDotNetHelper({cache,source:path.join(__dirname,'powerpoint.cs'),exeName:'LastraPowerPoint.exe',
    args:['/target:exe','/optimize+','/r:System.Web.Extensions.dll','/r:Microsoft.CSharp.dll']});
  return spawn(file,[],{windowsHide:true,stdio:['pipe','pipe','ignore']});
}

class PowerPoint {
  constructor({cache,allowed,foreground,platform=process.platform,start=()=>launch(cache),now=Date.now}) {
    Object.assign(this,{allowed,foreground,platform,start,now});
    this.generation = 0;
    this.version = 0;
  }
  stop() {
    ++this.generation;
    clearTimeout(this.idle);
    this.reading = null;
    const child = this.child;
    this.child = null;
    this.finish?.(null);
    child?.kill();
  }
  available(scope) {
    return this.platform==='win32' && this.allowed() && (scope==='show' ||
      scope==='editor' && this.foreground()?.executable?.toLowerCase()==='powerpnt.exe');
  }
  async request(command) {
    const {scope,action,id,value,notes} = command ?? {};
    if (!this.available(scope)) {
      if (this.reading?.kind===scope) this.reading = null;
      return null;
    }
    if (this.busy) return null;
    if (action!=='read') {
      const current = this.reading;
      if (!current || current.kind!==scope || id!==current.id || this.now()-current.at>3500) return null;
      if (scope==='editor') {
        if (action!=='zoom' || !Number.isInteger(value) || value<10 || value>400) return null;
      } else if (action!=='black' && (current.black ||
          !(action==='next' && current.index<current.total || action==='previous' && current.index>1))) return null;
    }
    this.busy = true;
    clearTimeout(this.idle);
    const generation = this.generation;
    try {
      if (!this.child) {
        const child = await this.start();
        const disconnect = ()=>{ if (this.child===child) this.stop(); };
        child.on('error',disconnect);
        child.once('exit',disconnect);
        child.stdin.on('error',disconnect);
        if (generation!==this.generation || !this.available(scope)) { child.kill(); return null; }
        this.child = child;
        const lines = createInterface({input:child.stdout});
        lines.on('line',line=>{
          if (this.child!==child) return;
          try { this.finish?.(JSON.parse(line)); }
          catch { disconnect(); }
        });
      }
      const result = await new Promise(resolve=>{
        const timeout = setTimeout(()=>this.stop(),2500);
        this.finish = data=>{ clearTimeout(timeout); this.finish=null; resolve(data); };
        this.child.stdin.write(JSON.stringify({scope,action,id:action==='read'?undefined:id,
          value:action==='zoom'?value:undefined,notes:scope==='show' && notes===true})+'\n');
      });
      if (generation!==this.generation || !this.available(scope)) return null;
      if (this.reading?.kind===scope) this.reading = null;
      if (!result || result.kind!==scope || !/^[0-9a-f]{32}$/.test(result.id)) return null;
      const base = {id:result.id,kind:scope,version:++this.version};
      if (scope==='editor') {
        if (!Number.isInteger(result.zoom) || result.zoom<10 || result.zoom>400 ||
            action==='zoom' && result.zoom!==value) return null;
        this.reading = {...base,at:this.now()};
        return {...base,zoom:result.zoom};
      }
      const {index,total,elapsed,black} = result;
      if (![index,total,elapsed].every(Number.isSafeInteger) || index<1 || index>total || elapsed<0 || typeof black!=='boolean') return null;
      this.reading = {...base,index,total,black,at:this.now()};
      return {...base,index,total,elapsed,black,notes:notes===true && typeof result.notes==='string'?result.notes.slice(0,3000):''};
    } catch { this.stop(); return null; }
    finally {
      this.busy = false;
      if (this.child) this.idle = setTimeout(()=>this.stop(),6500);
    }
  }
}

module.exports = {PowerPoint};
