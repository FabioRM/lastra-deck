'use strict';

const path = require('node:path');
const fs = require('node:fs');
const {promisify} = require('node:util');
const {execFile} = require('node:child_process');
const {compileDotNetHelper} = require('./dotnet-helper');
const {SensorHelper} = require('./sensor-helper');
const {writeAtomic} = require('./write-atomic');

const MAX_AGE = 15000;
const BATTERY_AGE = 270000;
const options = (cache,source,exeName,signal)=>({cache,source:path.join(__dirname,source),exeName,signal,
  args:['/target:exe','/optimize+','/r:System.Web.Extensions.dll','/r:System.Runtime.WindowsRuntime.dll']});

class AlternateSensors extends SensorHelper {
  constructor(cache,source,log,now=Date.now) {
    super('Alternate sensors',log);
    Object.assign(this,{cache,source,now});
    this.status='waiting';
  }
  async prepare(signal) {
    const exe=await compileDotNetHelper(options(this.cache,'alternate-sensors.cs','LastraSensors.exe',signal));
    return {exe,args:[this.source]};
  }
  accept(data) {
    this.latest=null;
    this.status=['available','missing','denied'].includes(data?.status)?data.status:'invalid';
    if (this.status!=='available') return;
    const now=this.now();
    if (this.source==='hwinfo') {
      if (!Number.isSafeInteger(data.stamp) || data.stamp<=0) { this.status='invalid';return; }
      if (this.stamp!==data.stamp) { this.stamp=data.stamp; this.measuredAt=now; }
      if (now-this.measuredAt>=MAX_AGE) { this.status='stale';return; }
    } else this.measuredAt=now;
    const values={};
    for (const id of ['cpuTemp','gpuTemp','gpu']) {
      const n=data[id];
      if (Number.isFinite(n) && (id==='gpu'?n>=0 && n<=1:n>=-40 && n<=150)) values[id]=n;
    }
    if (Object.keys(values).length) this.latest=values;
    else this.status='empty';
  }
  describe() {
    if (this.status==='available' && this.now()-this.measuredAt>=MAX_AGE) return 'stale';
    return this.status;
  }
  apply(sample) {
    if (!this.latest || this.describe()!=='available') return;
    const clocks={...sample.metricSources};
    for (const [id,value] of Object.entries(this.latest)) {
      sample[id]=value;
      clocks[id]={source:this.source,at:this.measuredAt,staleMs:MAX_AGE};
    }
    sample.metricSources=clocks;
  }
}

async function readBatteries(cache,signal) {
  const file=await compileDotNetHelper(options(cache,'device-batteries.cs','LastraDeviceBatteries.exe',signal));
  const {stdout}=await promisify(execFile)(file,[],{timeout:14000,windowsHide:true,maxBuffer:64000,signal});
  return JSON.parse(stdout);
}

class BatteryReadings {
  constructor(now=Date.now) {
    this.now=now;
    this.devices=new Map();
    this.status='waiting';
  }
  accept(data) {
    const now=this.now();
    this.status=data?.ok && Array.isArray(data.items)?'ready':'unavailable';
    for (const item of this.devices.values()) item.sleeping=true;
    if (this.status==='ready') for (const row of data.items.slice(0,32)) {
      if (typeof row?.name!=='string' || !row.name.trim() || row.name.length>100 ||
          !Number.isInteger(row.percent) || row.percent<0 || row.percent>100) continue;
      const name=row.name.replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,'').trim();
      if (!name) continue;
      this.devices.delete(name);
      this.devices.set(name,{name,percent:row.percent,charging:typeof row.charging==='boolean'?row.charging:null,at:now,sleeping:false});
    }
    while (this.devices.size>32) this.devices.delete(this.devices.keys().next().value);
  }
  snapshot() {
    const now=this.now();
    return {status:this.status,items:[...this.devices.values()].filter(item=>now-item.at<86400000).map(item=>({
      ...item,sleeping:item.sleeping || now<item.at || now-item.at>=BATTERY_AGE,
    }))};
  }
  minimum() {
    return this.snapshot().items.filter(item=>!item.sleeping).sort((a,b)=>a.percent-b.percent)[0];
  }
}

function normalize(value) {
  if (!['off','aida64','hwinfo'].includes(value?.source) || typeof value.batteries!=='boolean') throw Error('Invalid settings.');
  return {source:value.source,batteries:value.batteries};
}

class ExtraMonitoring {
  constructor(folder,{log,read=readBatteries,supported=process.platform==='win32'}) {
    this.file=path.join(folder,'extra-monitoring.json');
    this.cache=path.join(folder,'extra-monitoring');
    this.settings={source:'off',batteries:false};
    Object.assign(this,{log,read,supported});
    try { this.settings=normalize(JSON.parse(fs.readFileSync(this.file,'utf8'))); }
    catch { /* Missing or invalid settings leave optional readers off. */ }
  }
  status() {
    return {...this.settings,supported:this.supported,state:this.sensor?.describe()??'off',
      count:this.battery?.snapshot().items.length??0,batteryStatus:this.battery?.status??'off'};
  }
  configure(value) {
    if (!this.supported) throw Error();
    const settings=normalize(value);
    writeAtomic(this.file,JSON.stringify(settings));
    const active=this.active;
    this.stop();
    this.settings=settings;
    if (active) this.start();
    return this.status();
  }
  start() {
    if (this.active || !this.supported) return;
    this.active=true;
    const {source,batteries}=this.settings;
    if (source!=='off') {
      this.sensor=new AlternateSensors(this.cache,source,this.log);
      void this.sensor.start();
    }
    if (batteries) {
      this.battery=new BatteryReadings();
      const controller=this.controller=new AbortController();
      const tick=async()=>{
        let result;
        try { result=await this.read(this.cache,controller.signal); } catch { result=null; }
        if (controller.signal.aborted) return;
        this.battery.accept(result);
        this.timer=setTimeout(tick,120000);
        this.timer.unref();
      };
      void tick();
    }
  }
  stop() {
    this.active=false;
    this.sensor?.stop();
    this.controller?.abort();
    clearTimeout(this.timer);
    this.sensor=this.battery=null;
  }
  thresholds(sample) {
    const low=this.battery?.minimum();
    return low ? {...sample,peripheralBattery:low.percent,metricSources:{...sample.metricSources,
      peripheralBattery:{source:'devices',at:low.at,staleMs:BATTERY_AGE}}} : sample;
  }
}

module.exports={ExtraMonitoring,AlternateSensors,BatteryReadings};
