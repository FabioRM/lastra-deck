'use strict';

// Keep the full set of species in the scene before allocating second individuals.
function fullStock(species, limit) {
  const stock = Object.fromEntries(Object.keys(species).map(id => [id, 0]));
  let remaining = limit;
  while (remaining > 0) {
    const before = remaining;
    for (const [id, info] of Object.entries(species)) {
      if (stock[id] >= info.max) continue;
      stock[id]++;
      if (--remaining === 0) break;
    }
    if (remaining === before) throw new Error('Species limits below requested population');
  }
  return stock;
}

function populations() {
  const { SPECIES, STOCK_LIMIT } = require('../src/shared/aquarium');
  const land = require('../src/shared/habitat-fauna').SPECIES;
  return Object.entries({ ...land, aquarium: SPECIES }).map(([id, species]) =>
    ({ id, stock: fullStock(species, STOCK_LIMIT) }));
}

function loadCases() {
  const { habitatFrameRate } = require('../src/shared/aquarium');
  const rows = [];
  for (const [index, {id, stock}] of populations().entries()) {
    for (const powerSaver of index % 2 ? [true, false] : [false, true]) {
      rows.push({ id, stock, powerSaver, rate: habitatFrameRate('high', powerSaver), seed: 32356,
        phase: 'day', quality: 'high', textures: true, lights: null, repeat: 1, duration: 12000,
        variant: powerSaver ? 'saving' : 'regular' });
    }
  }
  return rows;
}

// Compare cumulative CPU on the same set of processes. A restarted GPU process
// resets its CPU counter and should invalidate the sample instead of looking cheaper.
function cpuUsage(first, last) {
  const unknown = {cpuMsPerSecond:null, cpuByType:null};
  if (!first || !last || last.at <= first.at || first.processes.size !== last.processes.size) return unknown;
  const cpuByType = {};
  let total = 0;
  for (const [pid, { seconds, type }] of last.processes) {
    const before = first.processes.get(pid);
    if (!before || before.type !== type) return unknown;
    const delta = seconds - before.seconds;
    if (!Number.isFinite(delta) || delta < 0) return unknown;
    const ms = 1e6 * delta / (last.at - first.at);
    cpuByType[type] = (cpuByType[type] ?? 0) + ms;
    total += ms;
  }
  for (const type of Object.keys(cpuByType)) cpuByType[type] = Math.round(cpuByType[type]);
  return {cpuMsPerSecond:Math.round(total),cpuByType};
}

module.exports = { populations, loadCases, cpuUsage };
