import * as THREE from '../../node_modules/three/build/three.module.js';

// Where grazers bite, for the plants to answer: the last few bites as (x, y, z, time) in the
// `tankBites` uniform. The swaying plants (algae, kelp, seagrass, anemone tentacles) read them in
// aquarium-materials.mjs: the leaves within half a unit of a bite are tugged towards the mouth and
// shiver back, starting from rest so that nothing jumps.
export const BITE_SLOTS = 4;
// Invertebrates that browse the algae by a rock during a rest (as in aquarium-invertebrate-motion.mjs).
const GRAZERS = new Set(['urchin', 'nerite', 'turbo', 'cowrie', 'emerald']);
const MOVING = new Set(['feed', 'roam', 'hop', 'retreat', 'approach']);

export function biteUniform() {
  return { value: Array.from({ length: BITE_SLOTS }, () => new THREE.Vector4(0, -100, 0, -100)) };
}

// The motion code keeps its bites to itself, so they are read from the animals as they happen: a fish
// grazing in a declared stay takes a bite when its bite timer jumps up; an urchin, snail or emerald crab
// resting by a rock nibbles about once a second for as long as it browses.
export function makeGrazingBites(uniform, swimmingContacts, visitors = []) {
  const slots = uniform.value, last = new Map(), mouth = new THREE.Vector3();
  let next = 0, total = 0;
  // The latest bites, for the tests and the audit.
  const bites = [];
  function bite(x, y, z, time) {
    total++;
    slots[next].set(x, y, z, time);
    next = (next + 1) % slots.length;
    bites.push([x, y, z, time]);
    if (bites.length > 64) bites.shift();
  }
  function update(time) {
    for (const [mesh, fish] of swimmingContacts) {
      if (!fish.behaviour) continue;
      const before = last.get(fish) ?? 0;
      last.set(fish, fish.bite);
      if (!mesh.visible || fish.activity?.kind !== 'graze' || !fish.activity.until || !(fish.bite > before + 1e-6)) continue;
      mouth.copy(fish.heading).multiplyScalar(fish.nose ?? .4).add(mesh.position);
      bite(mouth.x, mouth.y, mouth.z, time);
    }
    for (const animal of visitors) {
      if (!animal.profile || !GRAZERS.has(animal.id)) continue;
      const browsing = animal.node.visible && animal.bite > 0 && !animal.piece && !MOVING.has(animal.mode);
      if (!browsing) { last.delete(animal); continue; }
      const due = last.get(animal) ?? time + .25 + (animal.phase ?? 0) % .5;
      if (time < due) { last.set(animal, due); continue; }
      last.set(animal, time + .75 + (animal.phase ?? 0) % .4);
      const { position } = animal.node, reach = animal.radius * .63;
      bite(position.x + Math.cos(animal.bearing) * reach, position.y + animal.height * .58, position.z + Math.sin(animal.bearing) * reach, time);
    }
  }
  return { update, bites, get total() { return total; } };
}
