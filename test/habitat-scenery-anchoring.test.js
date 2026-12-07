const test = require('node:test');
const assert = require('node:assert/strict');

// Every plant and piece of furniture of the land habitats stands on the ground: its lowest point
// reaches the soil, no piece floats free of the rest, and rigid plants do not bend in the wind.
test('every land plant and piece of furniture is anchored to the ground', async () => {
  const { audit } = await import('../scripts/scenery-anchoring-audit.mjs');
  const rigid = new Set(['saguaro', 'barrel', 'stoneplant']);
  let models = 0;
  for (const habitat of ['terrarium', 'vivarium', 'paludarium', 'alien', 'rainforest']) {
    for (const row of audit(habitat)) {
      models++;
      const name = `${habitat} ${row.kind} ${row.id}`;
      assert.ok(row.lowest <= .03, `${name} starts ${row.lowest} above the ground`);
      assert.ok(row.lowest > -1.2, `${name} is buried ${row.lowest} deep`);
      assert.deepEqual(row.floating, [], `${name} has pieces floating free: ${row.floating.join(', ')}`);
      if (rigid.has(row.id)) assert.ok(Object.values(row.flex).every((w) => w === 0), `${name} bends in the wind`);
    }
  }
  assert.ok(models > 100, `only ${models} models were built`);
});
