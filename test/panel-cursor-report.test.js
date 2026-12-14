'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const { MeasurementRun,PanelMeasurements,SETTLE_MS }=require('../src/main/panel-measurement');

function report({cancelled=false,mouse=false,change=false,focus=false,shift=false,late=false,off=false}={}) {
  const run=new MeasurementRun({id:1,phase:'active',now:0,setup:{}});
  const base=SETTLE_MS+500;
  for(let offset=-180;offset<=700;offset+=20) {
    const onPanel=offset>=0 && !off;
    run.observe(base+offset,{window:focus && offset===60?'other':'private',
      cursor:{x:onPanel?4444+(shift && offset===580?20:0):2900,y:1723},onPanel});
  }
  run.displayChanged=change;
  const group=1;
  run.receive({run:1,events:[
    {kind:'release-start',group,at:base},
    {kind:'release-end',group,at:base+400,mouse,multiple:true,cancelled},
    ...(late?[{kind:'release-mouse',group,at:base+480}]:[]),
  ]});
  return run.summary().input.finalRelease;
}

test('cursor observation follows the last contact of a long gesture without exporting coordinates',()=>{
  const data=report();
  assert.deepEqual(data,{groups:1,multiple:1,counts:{settledOnPanel:1}});
  assert.doesNotMatch(JSON.stringify(data),/private|4444|1723/);
  for(const [field,reason] of Object.entries({cancelled:'cancelled',mouse:'mouseActivity',late:'mouseActivity',
    focus:'focusChanged',change:'displayChanged',shift:'unstable',off:'offPanel'})) {
    assert.deepEqual(report({[field]:true}).counts,{[reason]:1});
  }
});

test('a monitor change invalidates a matched pair even when both runs end at the same resolution',()=>{
  const recorder=new PanelMeasurements({input:()=>null,resources:()=>({}),setup:()=>({}),update:()=>{}});
  for(const phase of ['idle','active']){
    const run=new MeasurementRun({id:1,phase,now:phase==='active'?70000:0,setup:{display:{width:2560,height:720}}});
    run.displayChanged=phase==='active';
    recorder.runs.set(phase,run.summary());
  }
  assert.deepEqual(recorder.snapshot().comparison,{status:'different-setup',differences:['displayChanged']});
});

test('incomplete or overlapping contact groups cannot pass the settling check',()=>{
  const run=new MeasurementRun({id:5,phase:'active',now:0,setup:{}});
  const send=events=>run.receive({run:5,events});
  const at=SETTLE_MS+100;
  send([{kind:'release-start',group:1,at},{kind:'release-end',group:1,at:at+100},
    {kind:'release-start',group:2,at:at+110},{kind:'release-end',group:2,at:at+200},
    {kind:'release-start',group:3,at:at+500},{kind:'release-start',group:258,at:at+501}]);
  assert.deepEqual(run.summary().input.finalRelease.counts,{overlap:1,incomplete:1,unfinished:1});
});

test('opt-in renderer groups simultaneous contacts and removes observers at the end of the run',()=>{
  const window=new EventTarget();
  let start;
  const events=[];
  window.lastra={onPanelMeasurement:fn=>{start=fn;},reportPanelMeasurement:batch=>events.push(...batch.events)};
  const listeners=new Map();
  window.addEventListener=(name,fn,{signal})=>{
    listeners.set(name,fn);
    signal.addEventListener('abort',()=>listeners.delete(name));
  };
  const sandbox={window,document:{getElementById:()=>({})},performance:{timeOrigin:0},AbortController,
    MutationObserver:class {observe(){} disconnect(){}},setTimeout,clearTimeout};
  require('node:vm').runInNewContext(require('node:fs').readFileSync('src/renderer/panel-measurement.js','utf8'),sandbox);
  assert.equal(listeners.size,0);
  start({id:1,startedAt:0,endedAt:1500});
  function emit(type,pointerId,timeStamp,pointerType='touch') {
    listeners.get(type)({type,pointerId,timeStamp,pointerType,isTrusted:true});
  }
  emit('pointerdown',1,5);
  emit('pointerdown',2,45);
  emit('pointerup',1,50);
  emit('lostpointercapture',1,51);
  emit('pointerup',2,400);
  emit('pointermove',7,470,'mouse');
  emit('pointerdown',8,750);
  emit('pointercancel',8,800);
  start(null);
  assert.equal(listeners.size,0);
  assert.deepEqual(events.map(event=>event.kind),['release-start','release-end','release-mouse','release-start','release-end']);
  assert.equal(events[1].at,400);
  assert.ok(events[1].multiple && !events[1].cancelled);
  assert.ok(events.at(-1).cancelled);
});
