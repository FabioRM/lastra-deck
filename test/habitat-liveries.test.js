'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { SPECIES } = require('../src/shared/habitat-fauna.js');

// A coarse geometric signature: the bounding box and the highest point along twelve slices of the body.
function signature(geometry) {
  const box = geometry.boundingBox, position = geometry.attributes.position.array, bins = new Array(12).fill(0);
  for (let i = 0; i < position.length; i += 3) {
    const slice = Math.min(11, Math.max(0, Math.floor((position[i] - box.min.x) / (box.max.x - box.min.x + 1e-9) * 12)));
    bins[slice] = Math.max(bins[slice], position[i + 1]);
  }
  return { values: [box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z, ...bins], vertices: position.length / 3 };
}

test('every land species has its own livery and a shape no other species of its habitat shares', async () => {
  const { HABITAT_LIVERIES } = await import('../src/renderer/habitat-liveries.mjs');
  const { makeHabitatAnimalGeometry } = await import('../src/renderer/habitat-animal-geometry.mjs');
  const keep = { keep: (geometry) => geometry };
  for (const [habitat, species] of Object.entries(SPECIES)) {
    const built = Object.values(species).map((info) => {
      assert.ok(HABITAT_LIVERIES[info.id], `${info.id} has a livery`);
      const geometry = makeHabitatAnimalGeometry(keep, info, 'balanced');
      assert.ok([...geometry.attributes.position.array].every(Number.isFinite), `${info.id} is finite`);
      assert.equal(geometry.attributes.habitatSurface.itemSize, 4);
      if (!['orb'].includes(info.form)) assert.ok(geometry.boundingBox.min.y > -.08, `${info.id} stands on the ground`);
      return { id: info.id, ...signature(geometry) };
    });
    for (let i = 0; i < built.length; i++) {
      for (let j = i + 1; j < built.length; j++) {
        const a = built[i], b = built[j];
        if (a.vertices !== b.vertices) continue;
        const difference = Math.max(...a.values.map((value, index) =>
          Math.abs(value - b.values[index]) / Math.max(.05, Math.abs(value), Math.abs(b.values[index]))));
        assert.ok(difference > .04, `${habitat}: ${a.id} and ${b.id} share a shape (${difference.toFixed(3)})`);
      }
    }
  }
});

test('liveries colour body regions and carry up to two marking layers with their own colours', async () => {
  const { makeHabitatAnimalGeometry } = await import('../src/renderer/habitat-animal-geometry.mjs');
  const keep = { keep: (geometry) => geometry };
  // The red-headed agama: an orange head on a blue body.
  const agama = makeHabitatAnimalGeometry(keep, SPECIES.terrarium.redAgama, 'eco');
  const colors = agama.attributes.color, positions = agama.attributes.position;
  let headRed = 0, bodyBlue = 0;
  for (let i = 0; i < colors.count; i++) {
    const x = positions.getX(i);
    if (x > .5 && colors.getX(i) > colors.getZ(i) + .2) headRed++;
    if (x > -.3 && x < .1 && colors.getZ(i) > colors.getX(i) + .1) bodyBlue++;
  }
  assert.ok(headRed > 20 && bodyBlue > 20, `head ${headRed}, body ${bodyBlue}`);
  // The leopard gecko has spots on the body and rings on the tail, in separate layers.
  const gecko = makeHabitatAnimalGeometry(keep, SPECIES.terrarium.leopardGecko, 'eco');
  const surface = gecko.attributes.habitatSurface;
  const layers = new Set(), second = new Set();
  for (let i = 0; i < surface.count; i++) { layers.add(surface.getY(i)); second.add(surface.getZ(i)); }
  assert.ok(layers.size >= 2 && second.size >= 2);
});
