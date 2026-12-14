'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {PanelMeasurements,MeasurementRun,RUN_MS}=require('../src/main/panel-measurement');
const {reconcile}=require('../scripts/reconcile-panel.cjs');

function sample() {
  const panel=new PanelMeasurements({});
  for(const phase of ['idle','active']) {
    const active=phase==='active';
    const run=new MeasurementRun({id:1,phase,now:active ? 70000 : 0,durationMs:RUN_MS,
      setup:{view:'keys',windowed:false,powerSaver:false,keys:1,display:{width:2560,height:720}}});
    for(let i=0;i<30;i++) {
      const at=run.startedAt+1000+i*2000;
      run.sample(at,[{id:'electron',status:'ready',cpuPercent:active?3:2,workingSetMiB:active?299:301}]);
      if(!active) continue;
      const id=i+1;
      for(let d=-160;d<=280;d+=20) run.observe(at+d,{window:1,cursor:{x:d>=0?2000:0,y:0},onPanel:d>=0});
      run.releaseGroups.set(id,{start:at,end:at+60});
      Object.assign(run.contact(id),{at,outcome:'success',requests:1,executions:1,completedAt:at+30});
    }
    panel.runs.set(phase,run.summary());
  }
  return panel.snapshot();
}

test('reconciliation separates physical counts, receiver totals, focus, releases and resources',()=>{
  const pair=sample();
  const report=reconcile(pair,30,30);
  assert.deepEqual(report.issues,[]);
  assert.equal(report.cursor.settledOnPanel,30);
  assert.equal(report.meanCpuPointChange,1);
  assert.equal(report.meanWorkingSetMiBChange,-2);
  assert.equal(report.outcomeMs.p95,30);
  const input=pair.runs[1].input;
  input.taps[0].requests=0;
  input.taps[1].requests=2;
  input.taps[2].executions=0;
  input.taps[3].foregroundChanged=true;
  input.taps[4].outcomeMs=null;
  input.taps[5].outcome='error';
  input.finalRelease.multiple=1;
  pair.runs[0].resources[0].cpuPercent.count=4;
  const mixed=reconcile(pair,31,29);
  assert.equal(mixed.delivery.requests,30);
  assert.equal(mixed.meanCpuPointChange,null);
  assert.deepEqual(mixed.issues,['tap-count','requests','executions','outcomes','receiver-count','focus-change',
    'release-evidence','missing-samples','resource-samples']);
});

test('rejects mismatched or incomplete pairs even if the cached comparison says comparable',()=>{
  for(const patch of [{startedAt:'invalid'},{durationMs:1000},{displayChanged:true},{setup:{windowed:true}}]) {
    const pair=sample();
    Object.assign(pair.runs[1],patch);
    assert.throws(()=>reconcile(pair,30,30));
  }
  assert.throws(()=>reconcile(sample(),0,0));
  assert.throws(()=>reconcile(sample(),30,-1));
  assert.throws(()=>reconcile({},30,30));
});

test('offline command prints only aggregate data and signals delivery discrepancies',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lastra-counts-'));
  const file=path.join(dir,'sample.json');
  fs.writeFileSync(file,JSON.stringify({other:'private fixture',panelMeasurement:sample()}));
  t.after(()=>{fs.unlinkSync(file);fs.rmdirSync(dir);});
  const run=received=>spawnSync(process.execPath,[require.resolve('../scripts/reconcile-panel.cjs'),
    '--file',file,'--physical','30','--received',received],{encoding:'utf8'});
  const mismatch=run('29');
  assert.equal(mismatch.status,2);
  assert.deepEqual(JSON.parse(mismatch.stdout).issues,['receiver-count']);
  assert.doesNotMatch(mismatch.stdout,/private fixture|startedAt|window|taps/);
  assert.equal(run('30').status,0);
  assert.equal(run('missing').status,1);
});
