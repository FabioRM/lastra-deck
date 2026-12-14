'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { panelReport, ROUNDS } = require('../scripts/mcp-panel-report.cjs');

function pair() {
  const values = Array.from({length: ROUNDS}, (_,i) => ROUNDS-i);
  const runs = ['idle','active'].map(phase => ({
    phase, setup:{windowed:false, keys:1, view:'keys'}, durationMs:60000,
    resources:[{id:'electron',cpuPercent:{count:30,mean:.4}, workingSetMiB:{count:30,mean:176}}],
    latency:{outcomeMs:{count:30,p95:153}},
    input:{taps:values.map((_,i) => ({requests:1,executions:1,outcome:'success',offsetMs:1000+2000*i})),
      untaggedCommands:{requests:0,executions:0},cursor:'private'},
  }));
  return [{runs,comparison:{status:'comparable',resourceDelta:[{id:'electron'}]}}, {connection:values,providers:values}];
}

test('the panel probe summarizes both tool series and omits the raw contacts', () => {
  const report = panelReport(...pair());
  assert.equal(report.source,'physical-display-synthetic-input');
  assert.deepEqual(report.connection,{count:30,p50Ms:15,p95Ms:29,maxMs:30});
  assert.equal(report.phases[1].reads,true);
  assert.ok(!JSON.stringify(report).includes('private'));
});

test('reject unmatched workloads, offscreen windows and missing metrics', () => {
  for (const change of [
    row => { row.input.taps[2].executions++; },
    row => { row.input.taps[29].offsetMs += 300; },
    row => { row.input.taps[3].outcome = 'ignored'; },
    row => { row.setup.windowed = true; },
    row => { row.resources[0].cpuPercent.count = 0; },
    row => { row.latency.outcomeMs.count--; },
    row => { row.input.untaggedCommands.requests++; },
  ]) {
    const [snapshot,timings] = pair();
    change(snapshot.runs[1]);
    assert.throws(() => panelReport(snapshot,timings));
  }
  const [snapshot,timings] = pair();
  assert.throws(() => panelReport(snapshot,{ ...timings, providers:[] }), /series/);
  snapshot.comparison.status = 'different-setup';
  assert.throws(() => panelReport(snapshot,timings), /changed/);
});
