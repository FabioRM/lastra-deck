import * as THREE from '../../node_modules/three/build/three.module.js';

// What the pet leaves on the ground. Paws press prints into sand and snow that fade slowly, and flatten
// moss and grass for a moment; robots leave tread marks. Running and landing kick up sand, snow, dust,
// sawdust or water, in the colour of the habitat's ground. Metal plates and planks keep no prints.
export const GROUND_TRACES = Object.freeze({
  grove: { print: '#3c6c50', puff: '#a6cf8f', depth: .30, fade: 2.6 },
  moon: { print: '#4b3f74', puff: '#cdb9ee', depth: .30, fade: 2.6 },
  tide: { print: '#94764f', puff: '#ead3a9', depth: .7, fade: 7.5 },
  aurora: { print: '#7f9fc6', puff: '#f5fbff', depth: .75, fade: 9 },
  oasis: { print: '#94614a', puff: '#f0c28e', depth: .7, fade: 7.5 },
  orbit: { print: null, puff: '#bac6ff', depth: 0, fade: 0 },
  neon: { print: '#b866a7', puff: '#ffd3ef', depth: .24, fade: 1.8 },
  cyber: { print: '#2d5752', puff: '#a6e7c6', depth: .28, fade: 2.6 },
  workshop: { print: null, puff: '#e9c494', depth: 0, fade: 0 },
  canopy: { print: '#4b7f62', puff: '#d1ebc9', depth: .28, fade: 2.6 },
  archive: { print: null, puff: '#dccde8', depth: 0, fade: 0 },
});

// Feet under the pet's body, relative to its root. A rabbit lands with both feet together.
const FOOT_X = .27;
const FOOT_Z = .30;

// Which feet touched the ground between two readings of the distance walked: one print every half stride,
// alternating sides, or both at once for animals that hop.
export function footfalls(previous, travelled, strideLength, together = false) {
  if (!Number.isFinite(previous) || !Number.isFinite(travelled) || travelled <= previous) return [];
  const half = strideLength / 2;
  const from = Math.floor(previous / half);
  const to = Math.min(Math.floor(travelled / half), from + 4);
  const falls = [];
  for (let step = from + 1; step <= to; step++) {
    if (together) {
      if (step % 2 === 0) falls.push(-1, 1);
    } else falls.push(step % 2 ? -1 : 1);
  }
  return falls;
}

function printTexture(model, robot) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ink = canvas.getContext('2d');
  const gradient = (x, y, radius) => {
    const fill = ink.createRadialGradient(x, y, 0, x, y, radius);
    fill.addColorStop(0, '#fff');
    fill.addColorStop(.6, '#fffc');
    fill.addColorStop(1, '#fff0');
    return fill;
  };
  if (robot) {
    for (const y of [12, 26, 40, 54]) {
      ink.fillStyle = gradient(32, y, 14);
      ink.fillRect(14, y - 5, 36, 10);
    }
  } else {
    ink.fillStyle = gradient(32, 40, 16);
    ink.beginPath();
    ink.ellipse(32, 40, 14, 12, 0, 0, Math.PI * 2);
    ink.fill();
    for (const [x, y] of [[17, 22], [27, 15], [37, 15], [47, 22]]) {
      ink.fillStyle = gradient(x, y, 7);
      ink.beginPath();
      ink.arc(x, y, 6.5, 0, Math.PI * 2);
      ink.fill();
    }
  }
  return model.track(new THREE.CanvasTexture(canvas));
}

export function makeTraces(model, scene, habitat, species) {
  const ground = GROUND_TRACES[habitat] ?? GROUND_TRACES.grove;
  const robot = species === 'robodog' || species === 'rover';
  const hover = species === 'drone';
  const together = species === 'rabbit';
  const prints = [];
  if (ground.print && !hover) {
    const map = printTexture(model, species === 'rover');
    for (let index = 0; index < 28; index++) {
      const material = model.track(new THREE.MeshBasicMaterial({ color: ground.print, map, transparent: true, depthWrite: false, opacity: 0 }));
      const print = model.mesh(scene, 'disc', material, [0, 0, 0], [1, 1, 1]);
      print.rotation.order = 'YXZ';
      print.renderOrder = 1;
      print.visible = false;
      prints.push({ print, at: -Infinity });
    }
  }
  // Small animals on the ground leave tiny prints in sand and snow.
  const small = [];
  if (ground.print && ground.depth >= .5) {
    const map = printTexture(model, false);
    for (let index = 0; index < 24; index++) {
      const material = model.track(new THREE.MeshBasicMaterial({ color: ground.print, map, transparent: true, depthWrite: false, opacity: 0 }));
      const print = model.mesh(scene, 'disc', material, [0, 0, 0], [1, 1, 1]);
      print.rotation.order = 'YXZ';
      print.renderOrder = 1;
      print.visible = false;
      small.push({ print, at: -Infinity });
    }
  }
  const walked = new WeakMap();
  let nextSmall = 0;
  const puffs = Array.from({ length: 16 }, () => {
    const puff = model.mesh(scene, 'disc', model.track(model.radial('step puff', ground.puff, .55).clone()), [0, 0, 0], [1, 1, 1]);
    puff.visible = false;
    return { puff, at: -Infinity, x: 0, y: 0, z: 0, spread: 0 };
  });
  let nextPrint = 0;
  let nextPuff = 0;
  let travelled;
  let height = 0;
  let falling = 0;

  function press(time, x, z, facing, side, elevation, shape) {
    if (!prints.length) return;
    const slot = prints[nextPrint];
    nextPrint = (nextPrint + 1) % prints.length;
    const lateral = side * (species === 'rover' ? .29 : FOOT_X);
    const forward = species === 'rover' ? 0 : FOOT_Z;
    slot.print.position.set(x + Math.cos(facing) * lateral + Math.sin(facing) * forward, elevation + .011 + nextPrint * .0002,
      z - Math.sin(facing) * lateral + Math.cos(facing) * forward);
    // Laid flat, the texture's toes would point away from the camera; turn them the way the pet faces.
    slot.print.rotation.set(-Math.PI / 2, facing + Math.PI, 0);
    const size = shape ?? (species === 'rover' ? [.17, .2] : robot ? [.11, .12] : species === 'penguin' ? [.13, .12] : [.105, .12]);
    slot.print.scale.set(size[0], size[1], 1);
    slot.at = time;
  }

  function kick(time, x, y, z, count, spread) {
    for (let index = 0; index < count; index++) {
      const slot = puffs[nextPuff];
      nextPuff = (nextPuff + 1) % puffs.length;
      Object.assign(slot, { at: time + index * .025, x, y, z, spread: spread * (.7 + (index % 3) * .2), angle: index * 2.399 + time });
    }
  }

  function pressSmall(time, x, z, facing, side, size) {
    const slot = small[nextSmall];
    nextSmall = (nextSmall + 1) % small.length;
    const lateral = side * .035 * size;
    slot.print.position.set(x + Math.cos(facing) * lateral, .012 + nextSmall * .0002, z - Math.sin(facing) * lateral);
    slot.print.rotation.set(-Math.PI / 2, facing + Math.PI, 0);
    slot.print.scale.set(.04 * size, .045 * size, 1);
    slot.at = time;
  }

  function critterPrints(time, critters = []) {
    if (!small.length) return;
    for (const critter of critters) {
      const { x, y, z } = critter.root.position;
      if ((critter.airborne && !critter.spec?.walker) || y > .08) {
        walked.delete(critter);
        continue;
      }
      const last = walked.get(critter);
      if (!last) {
        walked.set(critter, { x, z, side: 1 });
        continue;
      }
      const size = critter.size ?? 1;
      if (Math.hypot(x - last.x, z - last.z) < .085 * size) continue;
      Object.assign(last, { x, z, side: -last.side });
      pressSmall(time, x, z, critter.root.rotation.y, last.side, size);
    }
  }

  // `pet` is the posed companion; `movement` comes from the interaction model; `critters` the fauna.
  function update(time, motion, pet, movement, camera, critters) {
    // With motion off time stands still: prints and puffs stay as they are rather than vanishing.
    if (!motion) {
      travelled = undefined;
      return;
    }
    const { x, z, elevation = 0, running = 0, stride, slide = 0 } = movement;
    const facing = pet.root.rotation.y;
    const strideLength = (species === 'rabbit' ? .62 : .36) * (1 + running * .55);
    const onBed = elevation > .02;
    for (const side of footfalls(travelled, stride, strideLength, together || species === 'rover')) {
      // Sliding on its belly, the penguin smooths a wide furrow and throws up a little snow.
      if (slide > .5) {
        if (!onBed) press(time, x, z, facing, 0, elevation, [.34, .2]);
        kick(time, x + Math.sin(facing) * .3, elevation, z + Math.cos(facing) * .3, 1, .14);
        continue;
      }
      if (!onBed && !hover) press(time, x, z, facing, side, elevation);
      if (running > .3 && side > 0 && !hover) kick(time, x - Math.sin(facing) * .2, elevation, z - Math.cos(facing) * .2, 2, .18);
    }
    travelled = stride;
    // A landing after a hop or a pounce throws up a ring of dust.
    const above = pet.root.position.y - elevation - (pet.hover ?? 0);
    falling = above < height ? falling + (height - above) : 0;
    if (!hover && above < .015 && height > .05 && falling > .1) kick(time, x, elevation, z, 6, .34);
    height = above;
    critterPrints(time, critters);
    for (const slot of [...prints, ...small]) {
      const age = time - slot.at;
      const visible = age >= 0 && age < ground.fade;
      slot.print.visible = visible;
      if (visible) slot.print.material.opacity = ground.depth * (1 - THREE.MathUtils.smoothstep(age, ground.fade * .45, ground.fade));
    }
    for (const slot of puffs) {
      const age = time - slot.at;
      const visible = age >= 0 && age < .72;
      slot.puff.visible = visible;
      if (!visible) continue;
      const progress = age / .72;
      const reach = slot.spread * (.4 + progress);
      slot.puff.position.set(slot.x + Math.cos(slot.angle) * reach, slot.y + .05 + progress * .2, slot.z + Math.sin(slot.angle) * reach * .6);
      const size = .07 + progress * .2;
      slot.puff.scale.set(size, size, 1);
      slot.puff.quaternion.copy(camera.quaternion);
      slot.puff.material.opacity = .5 * (1 - progress) * Math.min(1, age * 12);
    }
  }

  return { update };
}
