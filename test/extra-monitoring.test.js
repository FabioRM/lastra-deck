'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {tempDir}=require('./helpers/temp-dir');
const {compileDotNetHelper}=require('../src/main/dotnet-helper');
const {ExtraMonitoring,AlternateSensors,BatteryReadings}=require('../src/main/extra-monitoring');
const {TelemetryThresholds}=require('../src/main/telemetry-thresholds');
const {StatsMonitor}=require('../src/main/stats');

test('shared memory settings default off and persist without starting a helper',t=>{
  const folder=tempDir(t,'lastra-extra-');
  const create=()=>new ExtraMonitoring(folder,{supported:true});
  const first=create();
  assert.equal(first.status().source,'off');
  assert.equal(first.status().batteries,false);
  assert.throws(()=>first.configure({source:'file',batteries:false}));
  first.configure({source:'hwinfo',batteries:true});
  assert.equal(create().status().source,'hwinfo');
  assert.equal(first.sensor,null);
});

test('alternate readings preserve metric identity, source clocks and normal fallback',()=>{
  let now=100000;
  const sensor=new AlternateSensors('','hwinfo',()=>{},()=>now);
  const raw={status:'available',stamp:200,cpuTemp:55,gpu:.8,gpuTemp:400};
  sensor.accept(raw);
  const sample={gpuTemp:42,cpuTemp:40,gpu:.3,hardwareAt:now-5000,hardwareSource:'managed',sampledAt:now};
  sensor.apply(sample);
  assert.equal(sample.gpuTemp,42);
  assert.equal(sample.cpuTemp,55);
  assert.equal(sample.metricSources.gpu.source,'hwinfo');
  const monitor=new StatsMonitor({now:()=>now,display:()=>({}),foreground:()=>null,sample:()=>({sample,hardware:[],history:{}})});
  const view=monitor.snapshot({refresh:false});
  assert.equal(view.readings.find(row=>row.id==='cpuTemp').source,'HWiNFO');
  assert.equal(view.readings.find(row=>row.id==='gpu').value,80);
  now+=16000;
  sensor.accept(raw);
  assert.equal(sensor.describe(),'stale');
  const fallback={cpuTemp:38};
  sensor.apply(fallback);
  assert.equal(fallback.cpuTemp,38);
  sensor.accept({...raw,stamp:201});
  sensor.apply(fallback);
  assert.equal(fallback.cpuTemp,55);
  sensor.accept({status:'missing'});
  assert.equal(sensor.latest,null);
});

test('sleeping devices stay visible but only fresh devices can sustain a low charge alert',t=>{
  const folder=tempDir(t,'lastra-charge-');
  let now=1000;
  const battery=new BatteryReadings(()=>now);
  const extras=new ExtraMonitoring(folder,{});
  extras.battery=battery;
  const file=path.join(folder,'rules.json');
  fs.writeFileSync(file,JSON.stringify({version:1,rules:[{id:'low',name:'Low',metric:'peripheralBattery',
    direction:'below',limit:20,holdSeconds:60}]}));
  const events=[];
  const thresholds=new TelemetryThresholds(file,{now:()=>now,onResult:(_rule,active)=>events.push(active)});
  thresholds.reload();
  const report={ok:true,items:[{name:'Mouse',percent:10,charging:false},{name:'Case',percent:60,charging:true},
    {name:'Invalid',percent:101}]};
  battery.accept(report);
  thresholds.observe(extras.thresholds({}));
  assert.equal(battery.snapshot().items.length,2);
  assert.equal(battery.minimum().percent,10);
  now+=120000;
  battery.accept(report);
  thresholds.observe(extras.thresholds({}));
  assert.deepEqual(events,[true]);
  now+=120000;
  battery.accept({ok:true,items:[report.items[1]]});
  assert.ok(battery.snapshot().items.find(row=>row.name==='Mouse').sleeping);
  assert.equal(battery.minimum().charging,true);
  thresholds.observe(extras.thresholds({}));
  assert.deepEqual(events,[true,false]);
  now+=280000;
  assert.equal(battery.minimum(),undefined);
  now+=86400000;
  assert.equal(battery.snapshot().items.length,0);
});

test('native parsers read bounded AIDA64 XML and variable-stride SM2 without opening a vendor mapping',
  {skip:process.platform!=='win32'},async t=>{
    const cache=tempDir(t,'lastra-alt-');
    const source=path.join(cache,'Fixture.cs');
    const code=fs.readFileSync(path.resolve(__dirname,'../src/main/alternate-sensors.cs'),'utf8');
    fs.writeFileSync(source,code+String.raw`
class Fixture {
    static void Set(byte[] b,int at,int n){BitConverter.GetBytes(n).CopyTo(b,at);}
    static void Put(byte[] b,int at,string text){Encoding.ASCII.GetBytes(text).CopyTo(b,at);}
    static void Main(){
        var a=AlternateSensors.Aida(Encoding.ASCII.GetBytes("<temp><id>TCPU</id><value>45,2</value></temp><temp><id>TGPU1</id><value>56</value></temp>\0"));
        if(a.cpuTemp!=45.2 || a.gpuTemp!=56) throw new Exception();
        var b=new byte[1280];
        Put(b,0,"HWiS"); Set(b,4,2); Set(b,12,100);
        Set(b,20,48); Set(b,24,392); Set(b,28,1);
        Set(b,32,440); Set(b,36,460); Set(b,40,1);
        Put(b,56,"GPU [#0]"); Set(b,440,7); Put(b,452,"GPU Core Load"); Put(b,708,"%");
        BitConverter.GetBytes(35.5).CopyTo(b,724);
        if(AlternateSensors.Hw(b).gpu!=0.355) throw new Exception();
        Set(b,40,200000);
        try {AlternateSensors.Hw(b);throw new Exception();} catch (InvalidDataException){}
        Console.Write("ok");
    }
}`);
    const exe=await compileDotNetHelper({cache,source,exeName:'Test.exe',args:['/main:Fixture','/r:System.Web.Extensions.dll']});
    assert.equal(execFileSync(exe,[],{encoding:'utf8',windowsHide:true}),'ok');
  });
