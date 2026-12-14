'use strict';

// Offline reconciliation for the Notepad marker protocol. Read only the
// measurements from a diagnostics export and print aggregate numbers only.
const fs=require('node:fs');
const {parseArgs,isDeepStrictEqual}=require('node:util');
const {RUN_MS}=require('../src/main/panel-measurement');

function count(value) {
  if(!Number.isSafeInteger(value) || value<0) throw Error('Expected a non-negative count');
  return value;
}

function series(values) {
  const valid=values.filter(v=>Number.isFinite(v) && v>=0).sort((a,b)=>a-b);
  return {count:valid.length,p95:valid[Math.ceil(valid.length*.95)-1] ?? null,max:valid.at(-1) ?? null};
}

function reconcile(pair,physical,received) {
  count(physical);
  count(received);
  if(!physical || pair?.version!==1 || pair.comparison?.status!=='comparable' || pair.runs?.length!==2)
    throw Error('Expected a completed matched pair and a positive physical tap count');
  const idle=pair.runs.find(r=>r.phase==='idle'), active=pair.runs.find(r=>r.phase==='active');
  if(!idle || !active || !(Date.parse(active.startedAt)>=Date.parse(idle.startedAt)+RUN_MS) ||
      !isDeepStrictEqual(idle.setup,active.setup) || idle.setup?.windowed!==false || idle.setup.view!=='keys' ||
      idle.setup.powerSaver==='mixed' || [idle,active].some(r=>r.durationMs!==RUN_MS || r.displayChanged!==false))
    throw Error('Expected idle then active with unchanged panel settings');
  const display=active.setup.display;
  if(!display || [display.width,display.height].sort((a,b)=>a-b).join(',')!=='720,2560')
    throw Error('Expected a 2560 by 720 panel in landscape or portrait');
  const issues=[];
  const taps=active.input.taps;
  if(!Array.isArray(taps) || !Array.isArray(idle.input.taps)) throw Error('Missing contacts');
  if(idle.input.taps.length || count(idle.input.finalRelease.groups)) issues.push('idle-input');
  if([idle,active].some(r=>count(r.input.untaggedCommands.requests) || count(r.input.untaggedCommands.executions)))
    issues.push('untagged-command');
  const requests=taps.reduce((sum,t)=>sum+count(t.requests),0);
  const executions=taps.reduce((sum,t)=>sum+count(t.executions),0);
  const successes=taps.filter(t=>t.outcome==='success').length;
  if(taps.length!==physical) issues.push('tap-count');
  if(taps.some(t=>t.requests!==1)) issues.push('requests');
  if(taps.some(t=>t.executions!==1)) issues.push('executions');
  if(successes!==taps.length) issues.push('outcomes');
  if(received!==physical || received!==successes) issues.push('receiver-count');
  if([idle,active].some(r=>count(r.input.foregroundTransitions)) || taps.some(t=>t.foregroundChanged===true))
    issues.push('focus-change');
  if(taps.some(t=>typeof t.foregroundChanged!=='boolean')) issues.push('missing-focus');
  const release=active.input.finalRelease;
  const settled=count(release.counts.settledOnPanel ?? 0), outside=count(release.counts.offPanel ?? 0);
  const groups=count(release.groups), multiple=count(release.multiple);
  if(settled+outside>groups || multiple>groups) throw Error('Invalid release counts');
  if(groups!==physical || multiple || settled+outside!==groups) issues.push('release-evidence');
  const displacementAfterPx=series(taps.map(t=>t.displacementAfterPx));
  const outcomeMs=series(taps.map(t=>t.outcomeMs));
  if(displacementAfterPx.count!==taps.length || outcomeMs.count!==taps.length) issues.push('missing-samples');
  const resources=[idle,active].map(run=>{
    const row=run.resources.find(r=>r.id==='electron');
    const mean=key=>Number.isFinite(row?.[key]?.mean) && row[key].count>=28 ? row[key].mean : null;
    return {cpu:mean('cpuPercent'),mib:mean('workingSetMiB')};
  });
  const delta=key=>resources.every(row=>row[key]!==null) ? +(resources[1][key]-resources[0][key]).toFixed(2) : null;
  if(delta('cpu')===null || delta('mib')===null) issues.push('resource-samples');
  return {issues,delivery:{physical,recorded:taps.length,requests,executions,successes,received},
    cursor:{groups,multiple,settledOnPanel:settled,offPanel:outside,other:groups-settled-outside,displacementAfterPx},
    outcomeMs,meanCpuPointChange:delta('cpu'),meanWorkingSetMiBChange:delta('mib')};
}

if(require.main===module) {
  try {
    const {values}=parseArgs({options:{file:{type:'string'},physical:{type:'string'},received:{type:'string'}}});
    if(!values.file || ![values.physical,values.received].every(v=>/^\d+$/.test(v)))
      throw Error('Expected --file export.json --physical 30 --received 30');
    const data=JSON.parse(fs.readFileSync(values.file,'utf8').replace(/^\uFEFF/,''));
    const report=reconcile(data.panelMeasurement,Number(values.physical),Number(values.received));
    console.log(JSON.stringify(report,null,2));
    if(report.issues.length) process.exitCode=2;
  } catch {
    console.error('Cannot reconcile the export. Check the panel pair and --file, --physical and --received arguments.');
    process.exitCode=1;
  }
}
module.exports={reconcile};
