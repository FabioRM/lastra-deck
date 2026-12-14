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

test('coiled and articulated tails keep a continuous station from root to tip at every detail', async () => {
  const { JOINT, makeHabitatAnimalGeometry } = await import('../src/renderer/habitat-animal-geometry.mjs');
  const species = { ...SPECIES.vivarium, ...SPECIES.rainforest, ...SPECIES.terrarium };
  for (const id of ['pantherChameleon','carpetChameleon','squirrelMonkey','tamarin','jerboa','emperor','barkScorpion']) {
    for (const quality of ['eco','balanced','high']) {
      const geometry = makeHabitatAnimalGeometry({keep:g=>g}, species[id], quality);
      const { habitatDetail:detail, habitatJoint:joint, habitatPigment:pigment, habitatSurface:surface, normal } = geometry.attributes;
      const stations = new Map();
      for (let i=0;i<detail.count;i++) {
        if (joint.getX(i)!==JOINT.tail || detail.getX(i)>-1) continue;
        const arc = -1-detail.getX(i), value = pigment.getW(i)&1023;
        assert.ok(Number.isFinite(arc) && Number.isFinite(normal.getX(i)),id);
        if (stations.has(arc)) assert.equal(stations.get(arc),value,id);
        stations.set(arc,value);
        if (id==='pantherChameleon') assert.ok(surface.getY(i)>0);
      }
      const ordered=[...stations].sort(([a],[b])=>a-b);
      assert.ok(ordered.length>=8,id);
      assert.equal(ordered[0][0],0,id);
      for (let j=1;j<ordered.length;j++) assert.ok(ordered[j][1]>ordered[j-1][1],id);
      assert.equal(ordered.at(-1)[1],1023,id);
      geometry.dispose();
    }
  }
});

test('bands follow both leg segments across the knee without changing phase or pigment bytes', async () => {
  const { JOINT, makeHabitatAnimalGeometry } = await import('../src/renderer/habitat-animal-geometry.mjs');
  for(const id of ['redKnee','desertLocust']) {
    for(const quality of ['eco','balanced','high']) {
      const geo=makeHabitatAnimalGeometry({keep:g=>g},SPECIES.terrarium[id],quality);
      const {habitatDetail:detail,habitatJoint:joint,habitatPigment:pigment}=geo.attributes;
      const legs=new Map();
      for(let i=0;i<joint.count;i++) {
        const word=(pigment.getX(i)>>>16)+256*(pigment.getY(i)>>>16);
        if(!word) continue;
        const key=[joint.getY(i),joint.getZ(i),joint.getW(i),detail.getX(i)].join(',');
        const leg=legs.get(key) ?? {upper:new Set(),lower:new Set(),colors:new Set()};
        const kind=joint.getX(i);
        assert.ok(kind===JOINT.leg || kind===JOINT.shin);
        (kind===JOINT.leg ? leg.upper : leg.lower).add(word-1);
        leg.colors.add([pigment.getX(i)&65535,pigment.getY(i)&65535,pigment.getZ(i)].join(','));
        legs.set(key,leg);
      }
      assert.equal(legs.size,id==='redKnee'?8:6);
      for(const {upper,lower,colors} of legs.values()) {
        assert.equal(colors.size,1);
        assert.equal(Math.min(...upper),0);
        const knee=Math.max(...upper);
        assert.ok(knee>0);
        assert.equal(Math.min(...lower),knee);
        assert.ok(Math.max(...lower)>knee);
      }
      geo.dispose();
    }
  }
});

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
      const pigment=geometry.attributes.habitatPigment;
      assert.equal(pigment.itemSize,4);
      assert.equal(pigment.count,geometry.attributes.position.count);
      let min=1024, max=-1, dorsal=false, ventral=false;
      for(let i=0;i<pigment.count;i++) {
        const word=pigment.getW(i);
        assert.ok(Number.isInteger(word) && word>=0 && word<12*1048576,info.id);
        min=Math.min(min,word&1023);
        max=Math.max(max,word&1023);
        const turn=(word>>>10)&1023;
        dorsal ||= turn<128 || turn>896;
        ventral ||= turn>384 && turn<640;
      }
      assert.equal(min,0,info.id);
      assert.equal(max,1023,info.id);
      assert.ok(dorsal && ventral,info.id);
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
