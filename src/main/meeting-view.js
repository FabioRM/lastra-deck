'use strict';

const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {PowerShellWorker}=require('./powershell-worker');

const applications={teams:['ms-teams.exe'],zoom:['zoom.exe'],meet:['chrome.exe','msedge.exe']};
const actions=new Set(['mute','unmute','camera-on','camera-off','leave']);
const script=`
if (-not ('LastraMeeting' -as [type])) {
  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
  Add-Type -Path $env:LASTRA_CALL_SOURCE -ReferencedAssemblies @(
    [Windows.Automation.AutomationElement].Assembly.Location,
    [Windows.Automation.ControlType].Assembly.Location
  )
}
if ($env:LASTRA_CALL_ACTION -in @('ring','answer','decline')) {
  [LastraMeeting]::Incoming([long]$env:LASTRA_CALL_HANDLE,[uint32]$env:LASTRA_CALL_PID,$env:LASTRA_CALL_PERSON,$env:LASTRA_CALL_ACTION)
} else {
  [LastraMeeting]::Inspect([long]$env:LASTRA_CALL_HANDLE,[uint32]$env:LASTRA_CALL_PID,$env:LASTRA_CALL_APP,$env:LASTRA_CALL_ACTION)
}
`;

class MeetingView {
  constructor(app,{foreground,allowed,windowsMute,agenda,platform=process.platform,
    worker=new PowerShellWorker({mta:true,idleMs:10000}),now=Date.now}) {
    Object.assign(this,{app,foreground,allowed,windowsMute,agenda,platform,worker,now});
    this.generation=0;
  }
  target() {
    if (this.platform!=='win32' || !this.allowed()) return null;
    const target=this.foreground();
    return target?.windowId && target.pid && applications[this.app].includes(target.executable) ? {id:target.id,windowId:target.windowId,pid:target.pid}:null;
  }
  async inspect(target,action,caller='') {
    const controller=this.controller=new AbortController();
    try {
      const result=await this.worker.run(script,{timeout:2600,maxBuffer:160,signal:controller.signal,env:{
        LASTRA_CALL_SOURCE:path.join(__dirname,'meeting-controls.cs'),LASTRA_CALL_HANDLE:String(target.windowId),
        LASTRA_CALL_PID:String(target.pid),LASTRA_CALL_APP:this.app,LASTRA_CALL_ACTION:action,
        LASTRA_CALL_PERSON:caller,
      }});
      return result.trim();
    } finally {if (controller===this.controller) this.controller=null;}
  }
  stop() {
    this.generation++;
    this.controller?.abort();
    this.current=this.challenge=null;
  }
  dispose() {this.stop();this.worker.dispose();}
  async snapshot() {
    if (!this.allowed()) return {status:'blocked'};
    if (this.busy) return {status:'busy'};
    this.busy=true;
    const generation=this.generation;
    try {
      const event=await this.agenda.forMeeting(this.app).catch(()=>null);
      if (generation!==this.generation || !this.allowed()) return {status:'blocked'};
      const base={event,windowsMute:this.windowsMute()};
      const target=this.target();
      const raw=target?await this.inspect(target,'read').catch(()=>''):'';
      if (generation!==this.generation || !this.allowed()) return {status:'blocked'};
      const found=raw.split(',');
      this.current=null;
      if (!target || target.id!==this.target()?.id || !found.includes('leave') ||
          !found.every(role=>actions.has(role)) || found.includes('mute')===found.includes('unmute') ||
          (found.includes('camera-on') && found.includes('camera-off'))) return {...base,status:'inactive'};
      const token=randomUUID();
      this.current={target,token,found,at:this.now()};
      return {...base,status:'ready',token,mute:found.includes('unmute'),
        camera:found.includes('camera-on')?false:found.includes('camera-off')?true:null};
    } finally {this.busy=false;}
  }
  // Agents see only the foreground call the user is already viewing on Lastra.
  agentState() {
    const state=this.current;
    const target=this.target();
    if (!state || !target || this.challenge || state.target.id!==target.id || state.target.pid!==target.pid ||
        state.target.windowId!==target.windowId || this.now()-state.at>6000 || this.now()<state.at) return;
    return {app:this.app,id:JSON.stringify([this.app,String(target.id),String(target.windowId),target.pid,this.generation]),
      muted:state.found.includes('unmute'),
      camera:state.found.includes('camera-on')?false:state.found.includes('camera-off')?true:null};
  }
  async reduceExposure(id,action,allowed) {
    if (!['mute','camera-off'].includes(action) || !allowed() || this.agentState()?.id!==id || this.busy) return false;
    const target=this.current.target;
    this.busy=true;
    try {
      const fresh=(await this.inspect(target,'read')).split(',');
      if (!fresh.includes(action) || !fresh.includes('leave') || !allowed() || this.agentState()?.id!==id ||
          fresh.slice().sort().join()!==this.current.found.slice().sort().join()) return false;
      this.current=null;
      if (await this.inspect(target,action)!=='sent') return false;
    } finally { this.busy=false; }
    if (!allowed()) return false;
    await this.snapshot();
    return allowed() && this.agentState()?.id===id;
  }
  async change(command) {
    const failed={ok:false};
    if (command.action==='stop') {this.stop();return {ok:true};}
    if (this.busy || !this.allowed()) return failed;
    const generation=this.generation;
    const valid=()=>generation===this.generation && this.allowed();
    this.busy=true;
    try {
      if (command.action==='join') {
        const event=await this.agenda.forMeeting(this.app);
        if (!event?.join || command.token!==event.join || !valid()) return failed;
        await this.agenda.join(event.join,valid);
        return {ok:true};
      }
      const state=this.current;
      if (!state || state.token!==command.token || state.target.id!==this.target()?.id ||
          !state.found.includes(command.action) || this.now()-state.at>12000 || this.now()<state.at) return failed;
      if (['unmute','camera-on','leave'].includes(command.action)) {
        const prior=this.challenge;
        this.challenge=null;
        if (!command.confirm) {
          this.challenge={confirm:randomUUID(),state,action:command.action};
          return {ok:true,confirm:this.challenge.confirm};
        }
        if (prior?.state!==state || prior.action!==command.action || prior.confirm!==command.confirm) return failed;
      }
      this.current=this.challenge=null;
      const result=await this.inspect(state.target,command.action);
      return {ok:valid() && result==='sent'};
    } catch {return failed;}
    finally {this.busy=false;}
  }
}

module.exports={MeetingView};
