'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { SPECIES, DECORATIONS } = require('../src/shared/aquarium');

const ARTWORK = path.join(__dirname, '..', 'src', 'editor', 'aquarium-artwork');

function visuals() {
  const context = { window: {}, document: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'editor', 'aquarium-visuals.js'), 'utf8'), context);
  return context.window.LastraAquariumVisuals;
}

// The width and height of a WebP picture, from its header.
function size(file) {
  const data = fs.readFileSync(file);
  const chunk = data.toString('ascii', 12, 16);
  if (chunk === 'VP8X') return [1 + data.readUIntLE(24, 3), 1 + data.readUIntLE(27, 3)];
  if (chunk === 'VP8L') {
    const bits = data.readUInt32LE(21);
    return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1];
  }
  return [data.readUInt16LE(26) & 0x3fff, data.readUInt16LE(28) & 0x3fff];
}

// scripts/render-aquarium-artwork.js paints the editor's pictures of the aquarium from the models the panel
// draws. Every species and every decoration, the sea anemone included, has a tile of its own, and each
// atlas has the size the editor's grid expects.
test('every aquarium species and decoration has a picture in the editor\'s atlases', () => {
  const { atlasLayout } = visuals();
  const species = atlasLayout('species'), decorations = atlasLayout('decorations'), footprints = atlasLayout('footprints');
  assert.deepEqual([...species.tiles].sort(), Object.keys(SPECIES).sort());
  assert.deepEqual([...decorations.tiles].sort(), Object.keys(DECORATIONS).sort());
  assert.deepEqual(footprints.tiles, decorations.tiles);
  for (const [name, layout, tile] of [['species', species, [112, 68]], ['decorations', decorations, [160, 110]], ['footprints', footprints, [144, 144]]]) {
    assert.ok(layout.tiles.length <= layout.columns * layout.rows, `${name}: the tiles fit the grid`);
    assert.deepEqual(size(path.join(ARTWORK, name + '.webp')), [layout.columns * tile[0], layout.rows * tile[1]], `${name}.webp has the grid's size`);
  }
});
