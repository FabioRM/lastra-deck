// Builds every plant and every piece of furniture of the land habitats on its own and reports how it
// stands: its lowest point against the ground, pieces that float free of the rest, and how much each
// style of piece bends in the wind. Run: node scripts/scenery-anchoring-audit.mjs [habitat]
import * as THREE from '../node_modules/three/build/three.module.js';
import { createRequire } from 'node:module';
import { habitatForms, objectModel, plantModel } from '../src/renderer/habitat-forms.mjs';
import { seededRandom } from '../src/renderer/aquarium-materials.mjs';

const require = createRequire(import.meta.url);
require('../src/shared/habitat-scenery.js');
const catalog = globalThis.LastraHabitatScenery?.SCENERY ?? globalThis.LastraHabitatScenery;

// One model on its own: each instanced piece with its world-space bounds and its wind flexibility.
export function buildPieces(kind, model, seed = 7) {
  const forms = habitatForms({ keep: (x) => x }, {}, {});
  const group = new THREE.Group();
  const batch = forms.batch(group, [], [], null);
  batch.at(0, 0, 0, model.size ?? 1);
  (kind === 'plant' ? plantModel : objectModel)(batch, model, seededRandom(seed));
  batch.finish();
  const pieces = [], matrix = new THREE.Matrix4(), point = new THREE.Vector3();
  for (const mesh of group.children) {
    if (!mesh.isInstancedMesh) continue;
    const position = mesh.geometry.attributes.position, stem = mesh.geometry.attributes.habitatStem;
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      const box = new THREE.Box3();
      for (let v = 0; v < position.count; v++) box.expandByPoint(point.fromBufferAttribute(position, v).applyMatrix4(matrix));
      pieces.push({ name: mesh.name, box, flex: stem ? stem.getW(i) : 0 });
    }
  }
  return pieces;
}

// Pieces that touch neither the ground nor, through a chain of overlapping pieces, anything that does.
export function floatingPieces(pieces, tolerance = .03) {
  const grounded = new Set(pieces.filter((p) => p.box.min.y <= tolerance).map((p) => pieces.indexOf(p)));
  let grew = true;
  while (grew) {
    grew = false;
    for (let i = 0; i < pieces.length; i++) {
      if (grounded.has(i)) continue;
      const box = pieces[i].box.clone().expandByScalar(tolerance);
      for (const j of grounded) if (box.intersectsBox(pieces[j].box)) { grounded.add(i); grew = true; break; }
    }
  }
  return pieces.filter((_, i) => !grounded.has(i));
}

export function audit(habitat) {
  const data = catalog[habitat], rows = [];
  for (const [kind, models] of [['plant', data.plantModels], ['object', data.objectModels]]) {
    for (const [id, model] of Object.entries(models ?? {})) {
      const pieces = buildPieces(kind, model);
      const lowest = Math.min(...pieces.map((p) => p.box.min.y));
      const flex = {};
      for (const p of pieces) flex[p.name] = Math.max(flex[p.name] ?? 0, p.flex);
      rows.push({ habitat, kind, id, pieces: pieces.length, lowest: +lowest.toFixed(3), floating: floatingPieces(pieces).map((p) => p.name), flex });
    }
  }
  return rows;
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
  const habitats = process.argv[2] ? [process.argv[2]] : ['terrarium', 'vivarium', 'paludarium', 'alien', 'rainforest'];
  for (const habitat of habitats) for (const row of audit(habitat)) {
    const flex = Object.entries(row.flex).filter(([, w]) => w > 0).map(([n, w]) => `${n}:${w.toFixed(2)}`).join(' ');
    console.log(`${row.habitat}\t${row.kind}\t${row.id}\tpieces ${row.pieces}\tlowest ${row.lowest}\tfloating ${row.floating.length ? row.floating.join(',') : '-'}\t${flex}`);
  }
}
