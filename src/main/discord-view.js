'use strict';

const path=require('node:path');
const fs=require('node:fs');
const {createHash}=require('node:crypto');
const {PowerShellWorker}=require('./powershell-worker');

const script=String.raw`$ErrorActionPreference="Stop"
if (-not ("LastraDiscord" -as [type])) {
  Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
  Add-Type -Path $env:LASTRA_DISCORD_SOURCE -ReferencedAssemblies @(
    [Windows.Automation.AutomationElement].Assembly.Location,
    [Windows.Automation.ControlType].Assembly.Location
  )
}
[LastraDiscord]::Inspect([long]$env:LASTRA_DISCORD_HANDLE,[uint32]$env:LASTRA_DISCORD_PID)`;

const hash=text=>createHash('sha256').update(text).digest('hex');
const appPath=file=>typeof file==='string' && /^[a-z]:\\/i.test(file) && /^discord(?:ptb|canary)?\.exe$/i.test(path.win32.basename(file));
function settings(file) {
  if (!fs.existsSync(file)) return {channels:[],voice:false};
  try {
    if (fs.statSync(file).size>24000) throw Error();
    const data=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
    if (!Array.isArray(data.channels) || data.channels.length>24) throw Error();
    const channels=data.channels.map(({name,url})=>{
      if (typeof name!=='string' || !name.trim() || name.length>64 || typeof url!=='string' ||
          !/^https:\/\/discord\.com\/channels\/(?:@me|[1-9]\d{0,19})\/[1-9]\d{0,19}$/.test(url)) throw Error();
      return {id:hash(JSON.stringify([name,url])),name,url};
    });
    return {channels,voice:data.voice===true};
  } catch {return {invalid:true,channels:[],voice:false};}
}

class DiscordView {
  constructor(file,{available,session,windows,foreground,windowsMute,list,set,open,edit,
    worker=new PowerShellWorker({mta:true,idleMs:8000})}) {
    Object.assign(this,{file,available,session,windows,foreground,windowsMute,list,set,open,edit,worker});
  }
  mixer() {
    const ids=new Set((this.windows()?.desktopWindows()??[]).filter(row=>appPath(row.path))
      .map(row=>hash('exe:'+row.path.toLowerCase())));
    if (!ids.size) return;
    const matches=this.list().filter(row=>ids.has(row.id));
    if (matches.length===1) return matches[0];
  }
  async voice() {
    const active=this.foreground();
    if (!active?.windowId || !active.pid || !/^discord(?:ptb|canary)?\.exe$/i.test(active.executable)) return;
    const result=await this.worker.run(script,{timeout:2300,maxBuffer:64,env:{
      LASTRA_DISCORD_HANDLE:String(active.windowId),LASTRA_DISCORD_PID:String(active.pid),
      LASTRA_DISCORD_SOURCE:path.join(__dirname,'discord-state.cs'),
    }});
    const match=/^(mic-on|mic-off),(deaf|listen)$/.exec(result.trim());
    if (match && this.foreground()?.id===active.id && settings(this.file).voice) {
      return {mute:match[1]==='mic-off',deaf:match[2]==='deaf'};
    }
  }
  async snapshot() {
    if (!this.available()) return {status:'blocked'};
    const revision=this.session();
    const data=settings(this.file);
    const voice=data.voice ? await this.voice().catch(()=>undefined) : undefined;
    if (!this.available() || revision!==this.session()) return {status:'blocked'};
    let mixer;
    try {
      const row=this.mixer();
      if (row) mixer={level:row.level,muted:row.mixedMute?null:row.muted,
        token:row.binding && !row.mixedLevel ? hash([revision,row.id,row.binding.revision].join('/')) : null};
    } catch { /* Missing audio sessions leave saved links available. */ }
    return {status:data.invalid?'invalid':'ready',voice,enabled:data.voice,mixer,windowsMute:this.windowsMute(),
      channels:data.channels.map(({id,name})=>({id,name}))};
  }
  async change({action,id,token}) {
    if (!this.available()) throw Error('Open Discord on the deck');
    if (action==='edit') {
      if (!fs.existsSync(this.file)) fs.writeFileSync(this.file,'{\n  "voice": false,\n  "channels": []\n}\n',{flag:'wx'});
      return this.edit(this.file);
    }
    if (action==='open') {
      const target=settings(this.file).channels.find(channel=>channel.id===id);
      if (!target) throw Error('Discord channel changed');
      await this.open(target.url);
      return {ok:true};
    }
    const revision=this.session();
    const row=this.mixer();
    if (!row?.binding || row.mixedLevel || !['up','down'].includes(action) ||
        token!==hash([revision,row.id,row.binding.revision].join('/'))) throw Error('Discord mixer changed');
    const target=Math.max(0,Math.min(100,row.level+(action==='up'?5:-5)));
    this.set(row.id,target,row.binding.revision,()=>this.available() && this.session()===revision);
    return {ok:true};
  }
  dispose() {this.worker.dispose();}
}

module.exports={DiscordView,settings};
