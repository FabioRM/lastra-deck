'use strict';

const fs=require('node:fs');
const path=require('node:path');
const {randomUUID,createHash}=require('node:crypto');
const {writeAtomic}=require('./write-atomic');
const {midiDevices,midiPort,oscPort}=require('./control-ports');

const integer=(n,min=0,max=127)=>Number.isInteger(n) && n>=min && n<=max;
const label=(s,max=64)=>typeof s==='string' && s.trim() && s.length<=max && !/[\x00-\x1f\u007f]/.test(s);
const key=s=>label(s,128) && !s.startsWith('edit:');
const address=s=>typeof s==='string' && /^\/[\w/-]{1,99}$/.test(s);
const signals=['speaker-muted','microphones-muted','obs-recording','obs-streaming','obs-connected'];
function check(ok) { if (!ok) throw Error('Invalid surface configuration.'); }

function normalizeSurfaces(data) {
  check(data?.version===1 && Array.isArray(data.devices) && data.devices.length<=10);
  const names=new Set(),inputs=new Set(),outputs=new Set(),ports=new Set();
  return data.devices.map(row=>{
    check(label(row?.name) && !names.has(row.name));
    names.add(row.name);
    const {name,kind}=row;
    if (kind==='osc') {
      const {port,listen,address:send,feedback}=row;
      check(integer(port,1024,65535) && integer(listen,1024,65535) && port!==listen && !ports.has(listen) &&
        address(send) && address(feedback));
      ports.add(listen);
      return {name,kind,port,listen,address:send,feedback};
    }
    const {input,output,channel=1,bindings=[],fader}=row;
    check(kind==='midi' && label(input) && !inputs.has(input) && integer(channel,1,16));
    inputs.add(input);
    if (output!==undefined) {check(label(output) && !outputs.has(output));outputs.add(output);}
    check(Array.isArray(bindings) && bindings.length<=64 && (bindings.length || fader!==undefined));
    const used=new Set();
    if (fader!==undefined) {
      check(output && integer(fader));
      used.add('cc'+fader);
    }
    const controls=bindings.map(binding=>{
      const {type,number,mode}=binding;
      check(['note','cc'].includes(type) && integer(number) && !used.has(type+number));
      used.add(type+number);
      const base={type,number,mode};
      if (mode==='modifier') return base;
      if (mode==='talk') {check(label(binding.microphone,512));return {...base,microphone:binding.microphone};}
      if (mode==='turn') {
        const {up,down,fineUp,fineDown}=binding;
        check(type==='cc' && key(up) && key(down) &&
          ((fineUp===undefined && fineDown===undefined) || (key(fineUp) && key(fineDown))));
        return {...base,up,down,fineUp,fineDown};
      }
      check(mode==='tap' && key(binding.key) && (binding.shift===undefined || key(binding.shift)) &&
        (binding.led===undefined || (output && type==='note' && signals.includes(binding.led))));
      return {...base,key:binding.key,shift:binding.shift,led:binding.led};
    });
    return {name,kind,input,output,channel,bindings:controls,fader};
  });
}

class ControlSurfaces {
  constructor(folder,{context,run,talk,state,openConfig,devices=midiDevices,ports={midi:midiPort,osc:oscPort}}) {
    Object.assign(this,{context,run,talk,state,openConfig,devices,ports});
    this.file=path.join(folder,'control-surfaces.json');
    this.cache=path.join(folder,'midi-helper');
    this.active=new Map();
    this.errors=new Set();
  }
  load() {
    if (!fs.existsSync(this.file)) return [];
    check(fs.statSync(this.file).size<=131072);
    return normalizeSurfaces(JSON.parse(fs.readFileSync(this.file,'utf8')));
  }
  valid(unit) {
    const current=this.context();
    return this.active.get(unit.config.name)===unit && current.allowed && unit.scope===current.scope;
  }
  stop(unit,failed=false) {
    if (this.active.get(unit.config.name)!==unit) return;
    this.active.delete(unit.config.name);
    unit.cancel.abort();
    this.release(unit);
    unit.port?.close();
    if (failed) this.errors.add(unit.config.name);
  }
  stopAll() { for (const unit of this.active.values()) this.stop(unit); }
  release(unit) {
    if (unit.talking) void this.talk.stop(unit,unit.talking.token);
    unit.talking=null;
  }
  pulse(unit) {
    if (!this.valid(unit)) return this.stop(unit);
    unit.ready=true;
    if (unit.talking) this.talk.renew(unit,unit.talking.token);
    for (const binding of unit.config.bindings??[]) {
      if (!binding.led || !unit.port) continue;
      const value=this.state(binding.led)===true?127:0;
      if (unit.leds.get(binding.number)!==value) {
        unit.leds.set(binding.number,value);
        unit.port.send(143+unit.config.channel,binding.number,value);
      }
    }
  }
  midi(unit,status,number,value) {
    const config=unit.config;
    if (!this.valid(unit) || !unit.ready || (status&15)!==config.channel-1) return;
    const type=status&240;
    if (![128,144,176].includes(type)) return;
    if (type===176 && number===config.fader) {unit.value=value;return;}
    const link=config.bindings.find(row=>row.type===(type===176?'cc':'note') && row.number===number);
    if (!link) return;
    const shifted=[...unit.pressed].some(row=>row.mode==='modifier');
    let target;
    if (link.mode==='turn') {
      if (value===0 || value===64) return;
      target=value<64?(shifted&&link.fineUp||link.up):(shifted&&link.fineDown||link.down);
    } else {
      const pressed=type===176?value>=64:type===144 && value!==0;
      if (!pressed) {
        unit.pressed.delete(link);
        if (unit.talking?.link===link) this.release(unit);
        return;
      }
      if (unit.pressed.has(link)) return;
      unit.pressed.add(link);
      if (link.mode==='modifier') return;
      if (link.mode==='talk') {
        if (unit.talking) return;
        const token=randomUUID();
        try {this.talk.start(unit,token,link.microphone);unit.talking={link,token};}
        catch {unit.rejected=true;}
        return;
      }
      target=shifted&&link.shift||link.key;
    }
    // Bound a noisy encoder and do not queue delayed turns behind a running action.
    const now=performance.now();
    if (unit.busy || now-unit.last<35) return;
    unit.last=now;
    unit.busy=true;
    Promise.resolve().then(()=>this.valid(unit) && this.run(target,()=>this.valid(unit),unit.cancel.signal))
      .then(result=>{unit.rejected=!result?.ok;},()=>{unit.rejected=true;}).finally(()=>{unit.busy=false;});
  }
  async start(config) {
    const {allowed,scope}=this.context();
    check(allowed && !this.active.has(config.name));
    const unit={scope,config,cancel:new AbortController(),pressed:new Set(),leds:new Map(),last:-Infinity};
    this.errors.delete(config.name);
    this.active.set(config.name,unit);
    try {
      unit.port=await this.ports[config.kind](this.cache,config,{
        active:()=>this.valid(unit),pulse:()=>this.pulse(unit),lost:()=>this.stop(unit,true),
        midi:(...args)=>this.midi(unit,...args),value:value=>{if (this.valid(unit)) unit.value=value;},
      });
      if (!this.valid(unit)) {unit.port.close();this.stop(unit);}
    } catch {this.stop(unit,true);}
  }
  describe(config) {
    const unit=this.active.get(config.name);
    return {name:config.name,kind:config.kind,status:unit?(unit.ready?'ready':'starting'):this.errors.has(config.name)?'failed':'off',
      fader:config.kind==='osc'||config.fader!==undefined,value:unit?.value,rejected:unit?.rejected};
  }
  snapshot() {
    return {items:[...this.active.values()].filter(unit=>this.valid(unit)).map(unit=>this.describe(unit.config))};
  }
  change({name,value}) {
    const unit=this.active.get(name);
    if (!unit?.ready || !this.valid(unit) || !integer(value) || !unit.port) return {ok:false};
    const {kind,fader,channel}=unit.config;
    if (kind==='midi' && fader===undefined) return {ok:false};
    unit.port.send(kind==='midi'?175+channel:0,fader,value);
    return {ok:true};
  }
  async edit(command) {
    const {allowed,scope,microphones,keys}=this.context();
    if (command.action==='disable') {
      const unit=this.active.get(command.name);
      if (unit) this.stop(unit);
    }
    if (command.action==='configure') {
      if (!fs.existsSync(this.file)) writeAtomic(this.file,JSON.stringify({version:1,devices:[]},null,2));
      return this.openConfig(this.file);
    }
    const hardware=command.action==='scan'?await this.devices(this.cache):undefined;
    let configs;
    try {configs=this.load();} catch {this.stopAll();return {ok:false,hardware};}
    for (const unit of this.active.values()) {
      if (!this.valid(unit) || !configs.some(config=>JSON.stringify(config)===JSON.stringify(unit.config))) this.stop(unit);
    }
    const revision=createHash('sha256').update(JSON.stringify(configs)).digest('hex');
    if (command.action==='enable') {
      const config=configs.find(row=>row.name===command.name);
      check(config && allowed && revision===command.revision && !this.active.has(config.name));
      await this.start(config);
    }
    return {ok:true,hardware,revision,allowed:Boolean(allowed && scope),microphones,keys,
      items:configs.map(config=>({...this.describe(config),config}))};
  }
}

module.exports={ControlSurfaces,normalizeSurfaces};
