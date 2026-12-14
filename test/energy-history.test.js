'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { tempDir } = require('./helpers/temp-dir');
const { energyPoint } = require('../src/main/stats');
const { RetainedTelemetry } = require('../src/main/retained-telemetry');
const { EnergyHistory } = require('../src/main/energy-history');

const HOUR = 3600000;
const point = (at, watts, id='meter') => ({ at,maxGap:3000,pc:{id,watts} });
const sensor = (kind,name,value,index=0) => ({ kind, name, value, type:'Power', id:'/'+kind+'/'+index+'/power/0' });
const sample = { hardwareSource:'http',hardwareAt:800,hardwareStaleMs:3000,sampledAt:900 };

test('only explicit PSU input and a single CPU + GPU pair qualify for an energy reading', () => {
  const raw = [sensor('psu','12V Power',800), sensor('cpu','CPU Package',60),sensor('gpu','GPU Board Power',80)];
  assert.equal(energyPoint(sample,raw).pc,null);
  raw.push(sensor('psu','Total Input Power',200));
  assert.equal(energyPoint(sample,raw).pc.watts,200);
  assert.equal(energyPoint(sample,raw).components.watts,140);
  raw.push(sensor('gpu','GPU Power',45,1));
  assert.equal(energyPoint(sample,raw).components,null);
  assert.equal(energyPoint({...sample,gpuDevice:'/gpu/1'},raw).components.watts,105);
  raw.push(sensor('psu','AC Input Power',201,1));
  assert.equal(energyPoint(sample,raw).pc,null);
  assert.equal(energyPoint(sample,raw,3800),null);
  assert.equal(energyPoint(sample,raw,790),null);
  assert.equal(energyPoint({...sample,hardwareSource:'preview'},raw),null);
});

test('linear power changes cross minute boundaries without counting a partial minute or overlapping scopes twice', () => {
  const history = new EnergyHistory();
  for (const [at,watts] of [[59000,0],[61000,200]]) {
    history.record({...point(at,watts),components:{id:'cpu-gpu',watts:36}});
  }
  const [pc,components] = history.summary(HOUR,61000);
  assert.equal(pc.covered,1000);
  assert.equal(pc.kWh,50000/3600000000);
  assert.equal(components.kWh,36000/3600000000);
  assert.equal(history.summary(HOUR,120000)[0].kWh,200000/3600000000);
  assert.equal(history.summary(HOUR,HOUR+60000)[0].kWh,150000/3600000000);
});

test('missing samples, repeated timestamps, invalid values and changing meters never bridge gaps', () => {
  const store = new EnergyHistory();
  for (const p of [point(0,100),point(1000,100),point(1000,900),point(2000,100),null,point(3000,900),
    point(9000,900),point(10000,500,'new'),point(11000,NaN,'new'),point(12000,500,'new')]) store.record(p);
  const [row] = store.summary(HOUR,60000);
  assert.equal(row.covered,2000);
  assert.equal(row.kWh,200000/3600000000);
  store.restore([[-1,500,0,0,0],[0,65000,0,0,0],[0,10,999999,0,0],[0,1000,0,0,0],[0,500,500,0,0]],60000);
  assert.deepEqual(store.rows,[[0,1000,0,0,0]]);
  assert.equal(store.summary(HOUR,60000)[0].kWh,0);
});

test('retained hour and day energy survive restart, never store source identifiers, and respect opt-out', t => {
  const file=path.join(tempDir(t,'lastra-energy-'),'history.json');
  let now=0;
  const history=new RetainedTelemetry(file,{now:()=>now});
  history.record({sampledAt:now},point(now,1000));
  assert.equal(fs.existsSync(file),false);
  history.configure(24);
  history.lastSavedAt=24*HOUR;
  for (now=0;now<=24*HOUR;now+=3000) {
    history.record({sampledAt:now,cpu:.61487,ram:.35109,gpu:.77993,cpuTemp:62.1,gpuTemp:51.1,hardwareAt:now},
      {...point(now,1000,'private-source'),components:{id:'private-source',watts:300}});
  }
  history.flush();
  assert.ok(fs.statSync(file).size < 512*1024);
  assert.ok(!fs.readFileSync(file,'utf8').includes('private-source'));
  const loaded = new RetainedTelemetry(file,{hours:24,now:()=>now});
  const [pc,components] = loaded.energy.summary(24*HOUR,now);
  assert.equal(pc.kWh,24);
  assert.equal(components.kWh,7.2);
  assert.equal(pc.covered,24*HOUR);
  loaded.configure(1);
  assert.equal(loaded.energy.summary(HOUR,now)[0].kWh,1);
  loaded.configure(0);
  assert.deepEqual(loaded.energy.rows,[]);
});
