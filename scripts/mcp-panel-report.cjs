'use strict';

const ROUNDS = 30;

function timing(samples) {
  if (samples.length !== ROUNDS || samples.some(n => !Number.isFinite(n) || n < 0)) throw new Error('Incomplete tool series');
  const sorted = [...samples].sort((a,b) => a-b);
  const at = share => Number(sorted[Math.ceil(share * sorted.length) - 1].toFixed(2));
  return { count: samples.length, p50Ms: at(.5), p95Ms: at(.95), maxMs: at(1) };
}

function panelReport({ runs, comparison }, timings) {
  if (comparison.status !== 'comparable' || runs.length !== 2) throw new Error('Panel setup changed during comparison');
  const phases = runs.map(({ phase, setup, input, latency, resources, durationMs, redrawFrames }, index) => {
    const electron = resources.find(row => row.id === 'electron');
    if (phase !== (index ? 'active' : 'idle') || setup.windowed !== false || setup.view !== 'keys' ||
        setup.keys !== 1 || durationMs !== 60000 || !electron || electron.cpuPercent.count < 28 ||
        electron.workingSetMiB.count < 28) throw new Error('Incomplete XENEON EDGE resource series');
    if (input.taps.length !== ROUNDS || input.taps.some((tap,i) => tap.requests !== 1 || tap.executions !== 1 ||
        tap.outcome !== 'success' || Math.abs(tap.offsetMs - (1000 + i * 2000)) > 250) ||
        input.untaggedCommands.requests || input.untaggedCommands.executions ||
        latency.outcomeMs.count !== ROUNDS) throw new Error('Unmatched deck workload in '+phase);
    return { reads: Boolean(index), taps: input.taps.length, outcomeMs: latency.outcomeMs, meanElectronCpu: electron.cpuPercent.mean,
      meanElectronMiB: electron.workingSetMiB.mean, redrawFrames };
  });
  return { source:'physical-display-synthetic-input', durationMs: runs[0].durationMs, setup: runs[0].setup, phases,
    connection: timing(timings.connection), providers: timing(timings.providers),
    delta: comparison.resourceDelta.find(row => row.id === 'electron'),
    providerReadDelta: comparison.providerReadDelta };
}

module.exports = { panelReport, ROUNDS };
