'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { normalizeAquarium } = require('../src/shared/aquarium');

async function turtles(stock, options = {}, scenery = () => {}) {
  const [THREE, { makeTurtles, FORAGE }, { aquariumResources, seededRandom }, { floorAt }] = await Promise.all([
    import('three'), import('../src/renderer/aquarium-turtles.mjs'), import('../src/renderer/aquarium-materials.mjs'),
    import('../src/renderer/aquarium-habitat.mjs')]);
  const scene = new THREE.Scene(), resources = aquariumResources();
  scenery(THREE, scene, floorAt);
  const settings = normalizeAquarium({ quality: 'eco', turtleVisits: 'resident', stock });
  const swim = makeTurtles(scene, resources, { tankTime: { value: 0 } }, settings, seededRandom(5), (z) => 9 * (1 - z / 17.5),
    { waterline: 7.25, ...options });
  const nodes = scene.children.filter((child) => child.isGroup);
  return { THREE, FORAGE, floorAt, swim, nodes, dispose: () => resources.dispose() };
}

test('the green turtle and the hawksbill differ in head, beak, scutes and rear margin', async () => {
  const { THREE, swim, nodes: [green, hawksbill], dispose } = await turtles({ greenTurtle: 1, hawksbill: 1 });
  try {
    swim(0, 1);
    for (const node of [green, hawksbill]) node.updateMatrixWorld(true);
    const head = (node) => node.children.find((child) => child.isGroup && child.position.x > .6);
    const length = (group) => {
      const box = new THREE.Box3();
      for (const part of group.children) {
        part.geometry.computeBoundingBox();
        box.union(part.geometry.boundingBox.clone().applyMatrix4(part.matrix));
      }
      return box.max.x;
    };
    assert.ok(length(head(hawksbill)) > length(head(green)) * 1.12, 'the hawksbill has the longer head with a hooked beak');
    const shell = (node) => node.children.find((child) => child.isMesh && child.geometry.index && child.geometry.attributes.position.count > 2000);
    // The rear margin: serrated on the hawksbill, smooth on the green turtle.
    const rear = (node) => {
      const position = shell(node).geometry.attributes.position, reach = [];
      for (let i = 0; i < position.count; i++) {
        if (position.getX(i) < -.7) reach.push(Math.hypot(position.getX(i), position.getZ(i) / .73));
      }
      return Math.max(...reach);
    };
    assert.ok(rear(hawksbill) > rear(green) + .05, 'serrated rear margin');
    // Overlapping scutes lift at their rear edges: the hawksbill's shell has steps the green turtle's has not.
    const roughness = (node) => {
      const position = shell(node).geometry.attributes.position;
      let steps = 0;
      for (let i = 1; i < position.count; i++) {
        const along = Math.abs(position.getX(i) - position.getX(i - 1)), rise = Math.abs(position.getY(i) - position.getY(i - 1));
        if (Math.hypot(position.getX(i), position.getZ(i)) < .8 && along < .2 && rise > .02 && rise > along * .5) steps++;
      }
      return steps;
    };
    assert.ok(roughness(hawksbill) > roughness(green) + 20, 'tiled scutes');
  } finally {
    dispose();
  }
});

test('a turtle goes down to graze and rest on the bottom without stopping, then swims back up its tour', async () => {
  const { FORAGE, floorAt, swim, nodes: [node], dispose } = await turtles({ greenTurtle: 1 });
  try {
    const head = node.children.find((child) => child.isGroup && child.position.x > .6);
    let time = 0, lowest = Infinity, dipped = 0, slowest = Infinity, jump = 0;
    const previous = node.position.clone();
    swim(time, 1);
    for (time = 1 / 40; time < 70; time += 1 / 40) {
      swim(time, 1);
      const moved = previous.distanceTo(node.position) * 40;
      if (time > 1) {
        slowest = Math.min(slowest, moved);
        jump = Math.max(jump, moved);
      }
      previous.copy(node.position);
      lowest = Math.min(lowest, node.position.y - floorAt(node.position.x, node.position.z));
      dipped = Math.min(dipped, head.rotation.z);
    }
    assert.ok(FORAGE.end > FORAGE.rest && FORAGE.rest > FORAGE.graze);
    assert.ok(lowest < .75, `down close to the bed (${lowest.toFixed(2)})`);
    assert.ok(dipped < -.25, 'head down to graze');
    assert.ok(slowest > .3, `never stops (${slowest.toFixed(2)})`);
    assert.ok(jump < 2.2, `never jumps (${jump.toFixed(2)})`);
    let highest = 0;
    for (const end = time + 25; time < end; time += 1 / 40) {
      swim(time, 1);
      highest = Math.max(highest, node.position.y);
    }
    assert.ok(highest > 2, 'and back up along its tour');
  } finally {
    dispose();
  }
});

test('a hawksbill feeding over a reef pokes its beak down into it', async () => {
  const lib = await turtles({ hawksbill: 1 });
  lib.dispose();
  // Coral everywhere below the turtle's tour: every probe under the snout meets it.
  const reef = { clear: (from, to) => !(to.y < from.y) };
  const { swim, nodes: [node], dispose } = await turtles({ hawksbill: 1 }, { obstacles: reef });
  try {
    const head = node.children.find((child) => child.isGroup && child.position.x > .6);
    let reach = 0;
    for (let time = 0; time < 60; time += 1 / 40) {
      swim(time, 1);
      reach = Math.max(reach, head.position.x - .69);
    }
    assert.ok(reach > .05, 'the beak reaches forward and down into the reef');
  } finally {
    dispose();
  }
});

test('the green turtle grazes at a tuft of seagrass on the bed', async () => {
  const tufts = [];
  const meadow = (THREE, scene, floorAt) => {
    const leaf = new THREE.MeshStandardMaterial();
    leaf.userData.habitatFinish = 'leaf';
    const grass = new THREE.InstancedMesh(new THREE.BoxGeometry(.1, .5, .1), leaf, 40);
    const at = new THREE.Matrix4();
    for (let k = 0; k < 40; k++) {
      const x = -15 + (k % 8) * 6 + (Math.floor(k / 8) % 2) * 3, z = 6 - Math.floor(k / 8) * 5.5;
      tufts.push(new THREE.Vector3(x, floorAt(x, z), z));
      grass.setMatrixAt(k, at.makeTranslation(x, floorAt(x, z), z));
    }
    scene.add(grass);
  };
  const { swim, nodes: [node], dispose } = await turtles({ greenTurtle: 1 }, {}, meadow);
  try {
    const head = node.children.find((child) => child.isGroup && child.position.x > .6);
    const gaps = [];
    for (let time = 0; time < 70; time += 1 / 40) {
      swim(time, 1);
      if (head.rotation.z > -.32) continue;
      gaps.push(Math.min(...tufts.map((tuft) => Math.hypot(tuft.x - node.position.x, tuft.z - node.position.z))));
    }
    gaps.sort((a, b) => a - b);
    assert.ok(gaps.length > 40, 'it grazes for a while');
    assert.ok(gaps[Math.floor(gaps.length / 2)] < 1.6, `close over a tuft (${gaps[Math.floor(gaps.length / 2)]?.toFixed(2)})`);
  } finally {
    dispose();
  }
});
