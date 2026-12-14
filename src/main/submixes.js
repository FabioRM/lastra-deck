'use strict';

const path=require('node:path');
const fs=require('node:fs');
const {randomUUID}=require('node:crypto');
const {setTimeout:sleep}=require('node:timers/promises');

const editions=new Map([[1,{name:'Voicemeeter',strips:3,virtual:1}],
  [2,{name:'Banana',strips:5,virtual:3}],[3,{name:'Potato',strips:8,virtual:5}]]);

function remoteApi(lib) {
  const bind=(name,args='')=>lib.func('int32_t __stdcall VBVMR_'+name+'('+args+')');
  const login=bind('Login'),logout=bind('Logout'),dirty=bind('IsParametersDirty');
  const version=bind('GetVoicemeeterType','_Out_ int32_t *');
  const get=bind('GetParameterFloat','const char *, _Out_ float *');
  const set=bind('SetParameterFloat','const char *, float');
  const requireOk=code=>{if (code!==0) throw Error('Voicemeeter unavailable');};
  const read=(fn,...args)=>{
    const value=[0];
    requireOk(fn(...args,value));
    return value[0];
  };
  return {
    connect(){
      const code=login();
      if (code===1) logout(); // Login succeeded without a running mixer.
      requireOk(code);
    },
    type(){
      if (dirty()<0) throw Error('Voicemeeter unavailable');
      return read(version);
    },
    get:key=>read(get,key),set:(key,value)=>requireOk(set(key,value)),close:()=>logout(),
  };
}

function loadRemote() {
  if (process.platform!=='win32' || process.arch!=='x64') return;
  for (const root of [process.env['ProgramFiles(x86)'],process.env.ProgramFiles]) {
    if (!root || !/^[a-z]:\\/i.test(root)) continue;
    const file=path.join(root,'VB','Voicemeeter','VoicemeeterRemote64.dll');
    if (!fs.existsSync(file) || fs.realpathSync.native(file).toLowerCase()!==file.toLowerCase()) continue;
    return remoteApi(require('koffi').load(file));
  }
}

function readMix(remote) {
  const type=remote.type(),edition=editions.get(type);
  if (!edition) throw Error('Voicemeeter unavailable');
  const value=key=>{
    const level=remote.get(key);
    if (!Number.isFinite(level) || level< -60 || level>12) throw Error('Invalid mixer level');
    return Math.round(level*100)/100;
  };
  const enabled=key=>{
    const flag=remote.get(key);
    if (flag!==0 && flag!==1) throw Error('Invalid mixer switch');
    return flag===1;
  };
  const mixes=['A1','B1'].map((id,i)=>{
    const bus=i?edition.virtual:0;
    const strips=Array.from({length:edition.strips},(_,index)=>({
      index,routed:enabled('Strip['+index+'].'+id),
      ...(type===3?{gain:value('Strip['+index+'].GainLayer['+bus+']')}:{}),
    }));
    return {id,bus,gain:value('Bus['+bus+'].Gain'),mute:enabled('Bus['+bus+'].Mute'),strips};
  });
  return {edition:edition.name,mixes};
}

function target(state,{mix,index,action}) {
  const bus=state.mixes.find(row=>row.id===mix);
  const channel=Number.isInteger(index) && bus?.strips[index];
  if (!bus || (index!==undefined && !channel)) throw Error('Invalid mixer target');
  const prefix='Bus['+bus.bus+'].';
  if (action==='mute' && index===undefined) return {key:prefix+'Mute',value:Number(!bus.mute)};
  if (action==='route' && channel) return {key:'Strip['+index+'].'+mix,value:Number(!channel.routed)};
  if (action!=='up' && action!=='down') throw Error('Invalid mixer target');
  const gain=channel?channel.gain:bus.gain;
  if (!Number.isFinite(gain)) throw Error('Invalid mixer target');
  return {key:channel?'Strip['+index+'].GainLayer['+bus.bus+']':prefix+'Gain',
    value:Math.min(12,Math.max(-60,gain+(action==='up'?1:-1)))};
}

class Submixes {
  constructor({available,confirm,create=loadRemote,delay=sleep}) {
    Object.assign(this,{available,confirm,create,delay});
    this.status='offline';
  }
  stop(status='offline') {
    clearInterval(this.guard);
    const remote=this.remote;
    this.remote=this.state=null;
    this.status=status;
    try {remote?.close();} catch { /* The mixer may have already exited. */ }
  }
  sample() {
    const data=readMix(this.remote);
    const signature=JSON.stringify(data);
    if (signature!==this.signature) {
      this.revision=randomUUID();
      this.signature=signature;
    }
    this.state=data;
    return {status:'ready',revision:this.revision,...data};
  }
  snapshot() {
    if (!this.available()) this.stop();
    if (!this.remote) return {status:this.status};
    try {return this.sample();}
    catch {this.stop('unavailable');return {status:this.status};}
  }
  async change(command, stillAllowed = () => true) {
    const {action,revision}=command;
    if (action==='disconnect') {this.stop();return {ok:true};}
    if (!this.available() || this.busy) throw Error('Voicemeeter unavailable');
    if (action==='connect') {
      if (this.remote) return {ok:true};
      try {
        const driver=this.create();
        if (!driver) {this.status='missing';return {ok:true};}
        driver.connect();
        this.remote=driver;
        this.signature=null;
        this.sample();
        this.guard=setInterval(()=>{if (!this.available()) this.stop();},400);
        this.guard.unref();
      } catch {this.stop('unavailable');}
      return {ok:true};
    }
    const driver=this.remote;
    const valid=()=>stillAllowed() && driver && driver===this.remote && this.available();
    if (!valid() || !revision || this.sample().revision!==revision) throw Error('Mixer changed. Review the current levels.');
    const {key,value}=target(this.state,command);
    this.busy=true;
    try {
      if (['mute','route'].includes(action) && !await this.confirm(command.mix,command.index,action,value)) {
        return {ok:true,cancelled:true};
      }
      if (!valid() || this.sample().revision!==revision) throw Error('Mixer changed. Review the current levels.');
      driver.set(key,value);
      for (let i=0;i<8;i++) {
        await this.delay(80);
        if (!valid()) break;
        this.sample();
        if (Math.abs(driver.get(key)-value)<0.011) return {ok:true};
      }
      throw Error('Voicemeeter did not confirm the change');
    } finally {this.busy=false;}
  }
}

module.exports={Submixes,readMix,remoteApi};
