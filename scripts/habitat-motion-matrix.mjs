// node scripts/habitat-motion-matrix.mjs [seconds per run] [habitat ...] > out/motion.json
// Run this same harness on both revisions to compare matching seeds and populations.
import { auditHabitat } from './fauna-motion-audit.mjs';
import { auditAquarium, presetSettings } from './aquarium-motion-audit.mjs';
import load from './habitat-load.cjs';

const seconds = Number(process.argv[2] ?? 60);
if (!Number.isFinite(seconds) || seconds < 1) throw new RangeError('Expected seconds >= 1');
const rows = [];
const check = process.argv.includes('--check');
const targets = process.argv.slice(3).filter(id => id !== '--check');
const populations = load.populations();
if (targets.some(id => !populations.some(p => p.id === id))) throw new Error('Unknown habitat');
for (const { id, stock } of populations) {
  if (targets.length && !targets.includes(id)) continue;
  for (const seed of [32356, 40275, 48194]) {
    for (const rate of ['30', '60', 'irregular']) {
      const entries = id === 'aquarium'
        ? await auditAquarium({ ...presetSettings('reef'), seed, stock, turtleVisits:'resident' }, { seconds, rate })
        : auditHabitat(id, seed, true, { seconds, rate, stock });
      if (!entries.length) throw new Error('Empty motion sample for ' + id);
      const metrics = {};
      for (const name of ['stall', 'pinned', 'step', 'turn']) {
        const worst = entries.reduce((a,b) => a[name] >= b[name] ? a : b);
        if (entries.some(e => !Number.isFinite(e[name]))) throw new Error('Invalid reading for ' + name);
        metrics[name] = { species: worst.id, value: +worst[name].toFixed(5) };
      }
      const stalls = entries.filter(e => e.stall > .100001).map(e => e.id);
      const rawStall = Math.max(...entries.map(e => e.rawStall ?? e.stall));
      rows.push({ id, seed, rate, seconds, species: entries.length, stalls, rawStall, ...metrics });
      console.error(id, seed, rate, entries.length, metrics.stall.species, metrics.stall.value);
    }
  }
}
console.log(JSON.stringify(rows, null, 2));
if (check) {
  const failures = rows.filter(row => row.stalls.length);
  for (const row of failures) console.error('Undeclared stop over 0.1 s', row.id, row.seed, row.rate, row.stalls.join(', '));
  console.error(failures.length + ' runs with long stops out of ' + rows.length);
  if (failures.length) process.exitCode = 1;
}
