import * as THREE from '../../node_modules/three/build/three.module.js';
import { makeCompanion, poseCompanion } from './deck-pet-animals.mjs';
import { makeAtmosphere } from './deck-pet-atmosphere.mjs';
import { makeReactions } from './deck-pet-reactions.mjs';
import { addWorldDetails, surfaceDetail, WORLDS } from './deck-pet-worlds.mjs';
import { makeWorldInteraction } from './deck-pet-interaction.mjs';
import { makeWildlife } from './deck-pet-wildlife.mjs';
import { petSurfaces } from './deck-pet-surfaces.mjs';
import { makePetWeather } from './deck-pet-weather.mjs';
import { configureShadows, environmentMap, localSphere, occlusionField, occlusionTexture, OCCLUSION_BOUNDS, placeSphere,
  sunTarget } from './deck-pet-lighting.mjs';
import { makeTraces } from './deck-pet-traces.mjs';

const worldFinishes = { foliage: 'canopy', crystal: 'crystal', cap: 'crystal', column: 'wood', facet: 'stone' };
// The island's top surface in each habitat.
const GROUND_FINISHES = { grove: 'grass', moon: 'moss', tide: 'sand', aurora: 'snow', oasis: 'sand', orbit: 'plate',
  neon: 'plate', cyber: 'moss', workshop: 'planks', canopy: 'moss', archive: 'planks' };
const COMPANION_FINISHES = new Set(['coat', 'feather', 'skin', 'brushed', 'eye']);
const petFinishes = { fox: 'coat', rabbit: 'coat', cat: 'coat', panda: 'coat', penguin: 'feather', axolotl: 'skin' };
// Markings drawn by the surface shader: 1 tabby stripes, 2 gold speckles, 3 panel seams and rivets.
const PET_LIVERIES = { cat: 1, axolotl: 2, robodog: 3, drone: 3, rover: 3 };
// The rain, snow and sand each habitat shows of its own: pet and fauna feel them, more lightly than real weather.
const HABITAT_PARTICLES = { neon: 'rain', aurora: 'snow', oasis: 'sand' };

const RIPPLE_RADII = [2.96, 3.29, 3.88, 4.48];
const LAYOUTS = {
  wide: { width: 1.62, scenery: 1.30, rx: 4.22, rz: 2.05, water: 1.42 },
  tall: { width: 1.09, scenery: 1.03, rx: 2.81, rz: 1.98, water: 1.04 },
};

export function sculpt(scene) {
  let companionFinish;
  let petScope = false;
  // While a small animal is built: its parts get their own surfaces, drawn in the animal's body space.
  let critterScope = false;
  const rootOf = (node) => { let root = node; while (root.parent && root.parent !== scene) root = root.parent; return root; };
  // Each pet surface follows the part it belongs to, so its markings stay put when the head turns.
  const petFrames = [];
  const shapes = new Map();
  const materials = new Map();
  const resources = new Set();
  const builders = {
    ball: () => new THREE.SphereGeometry(1, 24, 16),
    facet: () => new THREE.IcosahedronGeometry(1, 0),
    foliage: () => new THREE.IcosahedronGeometry(1, 1),
    box: () => new THREE.BoxGeometry(1, 1, 1),
    ring: () => new THREE.TorusGeometry(1, .009, 6, 80),
    crystal: () => new THREE.CylinderGeometry(.68, 1, 1, 6, 1),
    cap: () => new THREE.ConeGeometry(.68, .36, 6),
    cone: () => new THREE.ConeGeometry(1, 1, 8),
    column: () => new THREE.CylinderGeometry(1, 1, 1, 12),
    disc: () => new THREE.PlaneGeometry(2, 2),
  };

  function geometry(key, build = builders[key]) {
    if (!shapes.has(key)) shapes.set(key, build());
    return shapes.get(key);
  }

  function material(color, style, finish, scope = '') {
    return custom(`${color}:${style}:${finish}${scope}`, () => {
      if (style === 'glow') return new THREE.MeshBasicMaterial({ color });
      const roughness = { eye: .18, skin: .38, brushed: .34, crystal: .30, leaf: .51, feather: .62, coat: .88 }[finish] ?? .71;
      const base = { color, roughness, metalness: finish === 'brushed' ? .42 : 0, flatShading: style === 'facet' };
      // Companions are lit like soft toys: velvet sheen on fur and plumage, a wet gloss on skin and eyes.
      const companion = COMPANION_FINISHES.has(finish) ? {
        coat: { sheen: 1, sheenRoughness: .55, sheenColor: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), .5) },
        feather: { sheen: .85, sheenRoughness: .4, sheenColor: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), .55) },
        skin: { clearcoat: .6, clearcoatRoughness: .22 },
        brushed: { clearcoat: .35, clearcoatRoughness: .28 },
        eye: { clearcoat: 1, clearcoatRoughness: .05 },
      }[finish] : undefined;
      const surface = companion ? new THREE.MeshPhysicalMaterial({ ...base, ...companion }) : new THREE.MeshStandardMaterial(base);
      surface.userData.habitatFinish = finish;
      return surface;
    });
  }

  function custom(key, build) {
    if (!materials.has(key)) materials.set(key, build());
    return materials.get(key);
  }

  function track(resource) {
    resources.add(resource);
    return resource;
  }

  function mesh(parent, shape, color, position, scale, style, finish) {
    const scope = petScope ? `:pet:${parent.id}` : critterScope ? `:critter:${parent.id}` : '';
    let surface = typeof color === 'string' ? material(color, style, style === 'eye' ? 'eye'
      : finish ?? companionFinish ?? (typeof shape === 'string' ? worldFinishes[shape] : undefined) ?? 'grain', scope) : color;
    if (scope && typeof color !== 'string' && surface?.isMeshStandardMaterial) {
      const shared = surface;
      surface = custom(`${shared.uuid}${scope}`, () => shared.clone());
    }
    const node = new THREE.Mesh(typeof shape === 'string' ? geometry(shape) : shape, surface);
    if (companionFinish && surface?.isMeshStandardMaterial) {
      surface.userData.habitatFinish ??= companionFinish;
      if (petScope && !surface.userData.petBody) {
        surface.userData.petBody = true;
        petFrames.push({ material: surface, frame: parent });
      } else if (critterScope && !surface.userData.critterBody) {
        // The fauna's fur, feathers and scales run on from part to part in the animal's own resting body
        // space, at the same density on head, body and legs.
        surface.userData.critterBody = true;
        petFrames.push({ material: surface, frame: parent, root: rootOf(parent) });
      }
    }
    node.position.set(...position);
    node.scale.set(...scale);
    parent.add(node);
    return node;
  }

  function group(parent, x = 0, y = 0, z = 0) {
    const node = new THREE.Group();
    node.position.set(x, y, z);
    parent.add(node);
    return node;
  }

  function radial(key, color, opacity, additive = false) {
    if (materials.has(key)) return materials.get(key);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ink = canvas.getContext('2d');
    const gradient = ink.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, '#fff');
    gradient.addColorStop(.28, '#fffb');
    gradient.addColorStop(.7, '#fff2');
    gradient.addColorStop(1, '#fff0');
    ink.fillStyle = gradient;
    ink.fillRect(0, 0, 64, 64);
    const map = track(new THREE.CanvasTexture(canvas));
    const result = new THREE.MeshBasicMaterial({ color, map, opacity, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    materials.set(key, result);
    return result;
  }

  // Bake repeated opaque scenery in its parent's coordinates. Moving branches can be batched
  // separately so their animation still carries all of the leaves or machinery.
  function batch(parent) {
    parent.updateWorldMatrix(true, true);
    const inverseParent = parent.matrixWorld.clone().invert();
    const bins = new Map();
    function collect(node) {
      if (!node.visible || node.userData.moving || node.isInstancedMesh) return;
      if (node.isMesh && !node.material.transparent && node.matrixWorld.determinant() > 0) {
        const key = `${node.geometry.id}:${node.material.id}`;
        if (!bins.has(key)) bins.set(key, []);
        bins.get(key).push(node);
      }
      for (const child of node.children) collect(child);
    }
    for (const child of parent.children) collect(child);
    for (const items of bins.values()) {
      if (items.length < 3) continue;
      const [{ geometry, material }] = items;
      const instances = track(new THREE.InstancedMesh(geometry, material, items.length));
      const matrix = new THREE.Matrix4();
      items.forEach((node, index) => {
        instances.setMatrixAt(index, matrix.multiplyMatrices(inverseParent, node.matrixWorld));
        node.removeFromParent();
      });
      instances.instanceMatrix.needsUpdate = true;
      parent.add(instances);
    }
  }

  function dispose() {
    scene.clear();
    for (const item of [...resources, ...shapes.values(), ...materials.values()]) item.dispose();
  }

  return { geometry, custom, mesh, group, radial, batch, track, dispose, petFrames,
    companion(species) {
      companionFinish = petFinishes[species] ?? 'brushed';
      petScope = true;
      try {
        const first = petFrames.length;
        const pet = makeCompanion(this, scene, species);
        // Bind before the first pose. Starting in a sleeping or walking pose must not
        // change where the stripes cross the shoulders or where the socks end.
        pet.root.updateMatrixWorld(true);
        const inverse = pet.root.matrixWorld.clone().invert();
        const joints = new Map();
        for (let i = first; i < petFrames.length; i++) {
          const part = petFrames[i];
          if (!joints.has(part.frame)) joints.set(part.frame, inverse.clone().multiply(part.frame.matrixWorld));
          part.rest = joints.get(part.frame);
        }
        return pet;
      }
      finally { companionFinish = undefined; petScope = false; }
    },
    // Small animals get a creature's surface (feathers, fur, skin, metal) rather than the scenery's.
    creature(finish, build) {
      const previous = companionFinish, scoped = critterScope;
      companionFinish = finish;
      critterScope = !petScope;
      try { return build(); }
      finally { companionFinish = previous; critterScope = scoped; }
    },
    link: (parent, shape, color, from, to, width) => connect({ mesh }, parent, shape, color, from, to, width) };
}

function connect({ mesh }, parent, shape, color, from, to, width) {
  const origin = new THREE.Vector3(...from);
  const direction = new THREE.Vector3(...to).sub(origin);
  const middle = origin.addScaledVector(direction, .5);
  const part = mesh(parent, shape, color, middle.toArray(), [width, direction.length(), width]);
  part.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  return part;
}

function freezeIslandTransforms(node, movingParent = false) {
  const moving = node.userData.moving === true;
  if (!moving) node.matrixAutoUpdate = false;
  if (!moving && !movingParent) node.matrixWorldAutoUpdate = false;
  for (const child of node.children) freezeIslandTransforms(child, moving || movingParent);
}

function tree(model, island, x, z, size, colors, blossom) {
  const { group, mesh } = model;
  const crown = group(island, x, 0, z);
  crown.scale.setScalar(size);
  crown.rotation.y = x * 2;
  connect(model, crown, 'column', '#694b5d', [0, 0, 0], [.17, .98, .02], .09);
  if (blossom) {
    for (const [side, height, color] of [[-1, .85, 0], [0, 1.24, 1], [1, 1.03, 2]]) {
      connect(model, crown, 'column', '#694b5d', [.10, .5, 0], [side * .38, height, .02], .043);
      mesh(crown, 'foliage', colors[color], [side * .39, height + .11, .02], [.48, .33, .43], 'facet');
    }
  } else {
    for (let tier = 0; tier < 3; tier++) {
      const width = .53 - tier * .095;
      mesh(crown, 'cone', colors[tier], [.04, .57 + tier * .34, 0], [width, .78 - tier * .1, width], 'facet').material.userData.habitatFinish = 'canopy';
    }
  }
  model.batch(crown);
  crown.userData.moving = true;
  return crown;
}

function crystal(model, parent, x, z, size, color) {
  const { group, mesh } = model;
  const cluster = group(parent, x, 0, z);
  cluster.scale.setScalar(size);
  for (const [offset, height, tilt] of [[-.23, .47, .36], [0, .82, -.16], [.22, .36, -.49]]) {
    const piece = group(cluster, offset, 0, 0);
    piece.rotation.z = tilt;
    mesh(piece, 'crystal', color, [0, height * .5, 0], [.13, height, .13], 'facet');
    mesh(piece, 'cap', color, [0, height + .085, 0], [.13, .48, .13], 'facet');
  }
  halo(model, cluster, 'crystal glow', color, [0, .42, .12], .95, .14);
}

// A soft additive halo that brightens with the night glow.
function halo(model, parent, name, color, position, size, opacity) {
  const glow = model.mesh(parent, 'disc', model.radial(name, color, opacity, true), position, [size, size, 1]);
  glow.material.userData.halo = true;
  return glow;
}

function coral(model, island, x, z, size, color) {
  const { group, mesh } = model;
  const plant = group(island, x, 0, z);
  plant.scale.setScalar(size);
  plant.rotation.y = x;
  for (const [tipX, tipY, tipZ] of [[-.46, .52, .02], [-.22, .78, -.05], [.12, .92, .03], [.42, .59, -.02], [.2, .51, .24]]) {
    const bend = [tipX * .7, tipY * .58, tipZ * .8];
    const tip = [tipX, tipY, tipZ];
    connect(model, plant, 'column', color, [0, .06, 0], bend, .067);
    connect(model, plant, 'column', color, bend, tip, .052);
    mesh(plant, 'ball', color, bend, [.065, .067, .065]);
    mesh(plant, 'ball', color, tip, [.053, .055, .053]).material.userData.nightGlow = .9;
  }
}

function lantern(model, island, x, z, size, color) {
  const { group, mesh, radial } = model;
  const stand = group(island, x, 0, z);
  stand.scale.setScalar(size);
  mesh(stand, 'column', '#7c5852', [0, .34, 0], [.042, .68, .042]);
  mesh(stand, 'box', '#63544f', [0, .56, 0], [.27, .065, .27]);
  mesh(stand, 'box', color, [0, .70, 0], [.195, .24, .195], 'glow');
  mesh(stand, 'cone', '#854f4c', [0, .87, 0], [.235, .18, .235]);
  mesh(stand, 'disc', radial('lantern glow', color, .50, true), [0, .70, .15], [.54, .54, 1]).material.userData.halo = true;
  for (const cornerX of [-.103, .103]) {
    for (const cornerZ of [-.103, .103]) {
      mesh(stand, 'box', '#6d4f48', [cornerX, .70, cornerZ], [.026, .30, .026]);
    }
  }
}

// Ground footprints of the solid scenery the pet should walk around: anything that stands
// between ankle and head height. Flat discs, halos and high canopies are left out.
function footprints(root) {
  root.updateWorldMatrix(true, true);
  const box = new THREE.Box3();
  const result = [];
  root.traverse((node) => {
    if (!node.isMesh || node.material?.transparent) return;
    box.setFromObject(node, true);
    if (box.isEmpty() || box.max.y < .14 || box.min.y > 1.25 || box.max.y - Math.max(0, box.min.y) < .08) return;
    const width = box.max.x - box.min.x, depth = box.max.z - box.min.z;
    if (Math.max(width, depth) < .06 || width * depth > 5) return;
    result.push({ minX: box.min.x, maxX: box.max.x, minZ: box.min.z, maxZ: box.max.z, maxY: box.max.y,
      wood: ['wood', 'planks'].includes(node.material?.userData?.habitatFinish) });
  });
  return result;
}

// For the pet's routes, a large piece (an arch, a bridge, a building, a long fence) gives its real
// outline rather than its bounding box, which would close the passages under and between its parts:
// points sampled along its triangles' edges at the heights that matter.
function outline(root) {
  root.updateWorldMatrix(true, true);
  const box = new THREE.Box3(), a = new THREE.Vector3(), b = new THREE.Vector3(), point = new THREE.Vector3();
  const result = [];
  root.traverse((node) => {
    if (!node.isMesh || node.material?.transparent) return;
    box.setFromObject(node, true);
    if (box.isEmpty() || box.max.y < .14 || box.min.y > 1.25 || box.max.y - Math.max(0, box.min.y) < .08) return;
    const width = box.max.x - box.min.x, depth = box.max.z - box.min.z;
    if (Math.max(width, depth) < .06 || width * depth > 5) return;
    const wood = ['wood', 'planks'].includes(node.material?.userData?.habitatFinish);
    if (width * depth < .3 && Math.max(width, depth) < 1 || node.isInstancedMesh) {
      result.push({ minX: box.min.x, maxX: box.max.x, minZ: box.min.z, maxZ: box.max.z, maxY: box.max.y, wood });
      return;
    }
    const positions = node.geometry.attributes.position, index = node.geometry.index;
    const corner = (i, out) => out.fromBufferAttribute(positions, index ? index.getX(i) : i).applyMatrix4(node.matrixWorld);
    const seen = new Set();
    const count = index ? index.count : positions.count;
    for (let i = 0; i + 2 < count; i += 3) {
      for (let edge = 0; edge < 3; edge++) {
        corner(i + edge, a); corner(i + (edge + 1) % 3, b);
        const steps = Math.max(1, Math.ceil(a.distanceTo(b) / .07));
        for (let k = 0; k <= steps; k++) {
          point.lerpVectors(a, b, k / steps);
          if (point.y < .14 || point.y > 1.25) continue;
          const key = Math.round(point.x / .05) * 4096 + Math.round(point.z / .05);
          if (seen.has(key)) continue;
          seen.add(key);
          result.push({ minX: point.x, maxX: point.x, minZ: point.z, maxZ: point.z, maxY: box.max.y, wood });
        }
      }
    }
  });
  return result;
}

function terrain(model, scene, id, theme, random, layout) {
  const { geometry, mesh, group, radial } = model;
  const island = group(scene);
  const shell = group(island);
  shell.scale.x = layout.width;
  const scenery = group(island);
  const trees = [];
  scenery.scale.x = layout.scenery;
  const foundation = geometry('foundation', () => new THREE.LatheGeometry([
    [0, -.91], [1.44, -.91], [2.07, -.64], [2.55, -.39], [2.72, -.16], [2.62, -.07], [0, -.07],
  ].map(([x, y]) => new THREE.Vector2(x, y)), 14));
  const surface = geometry('surface', () => new THREE.LatheGeometry([
    [2.55, -.23], [2.73, -.14], [2.69, -.045], [2.55, 0], [0, 0],
  ].map(([x, y]) => new THREE.Vector2(x, y)), 28));
  mesh(shell, foundation, theme.soil, [0, 0, 0], [1, 1, .78], 'facet', 'soil');
  mesh(shell, surface, theme.grass, [0, 0, 0], [1, 1, .78], 'facet', GROUND_FINISHES[id] ?? 'grass');
  const detail = surfaceDetail(model, shell, id, theme);
  const shelf = geometry('stone strata', () => new THREE.LatheGeometry([
    [2.36, -.49], [2.45, -.45], [2.46, -.41], [2.42, -.395],
  ].map(([x, y]) => new THREE.Vector2(x, y)), 14));
  mesh(shell, shelf, theme.rim, [0, 0, 0], [1, 1, .78], 'facet', 'stone');
  const reflection = mesh(island, 'disc', radial('reflection', theme.accent, .35, true), [0, -.93, 0], [4.55 * layout.water, 3.05, 1]);
  reflection.rotation.x = -Math.PI / 2;
  reflection.material.userData.halo = true;
  mesh(shell, 'disc', radial('island shadow', '#050710', .83), [0, -.925, 0], [2.92, 2.0, 1]).rotation.x = -Math.PI / 2;
  const rings = RIPPLE_RADII.map((radius, index) => {
    const ring = mesh(island, 'ring', theme.accent, [0, -.92 - index * .007, 0], [radius, radius * .67, 1], 'glow');
    ring.material = model.track(ring.material.clone());
    ring.material.transparent = true;
    ring.material.depthWrite = false;
    ring.material.opacity = [.38, .23, .16, .08][index];
    ring.rotation.x = -Math.PI / 2;
    ring.userData.moving = true;
    return ring;
  });
  const fragments = layout.width > 1.2 ? 38 : 26;
  for (let index = 0; index < fragments; index++) {
    const angle = index * Math.PI * 2 / fragments;
    const size = .055 + random() * .17;
    const radius = 2.36 + random() * .18;
    mesh(island, 'facet', index % 3 ? theme.rim : theme.stone,
      [Math.cos(angle) * radius * layout.width, -.17 - random() * .27, Math.sin(angle) * radius * .78], [size * 1.6, size, size], 'facet');
  }
  for (let index = 0; index < 57; index++) {
    const x = (random() - .5) * 4.7;
    const z = (random() - .5) * 3.7;
    if (Math.hypot(x, z / .78) > 2.45 || (Math.abs(x - .17) < .72 && z > -.1)) continue;
    const size = .027 + random() * .065;
    const shrub = mesh(island, 'foliage', index % 3 ? theme.plants[index % 3] : theme.accent, [x, size * .34, z],
      [size * 1.7, size * .72, size], 'facet');
    if (!(index % 3)) shrub.material.userData.nightGlow = 1;
  }
  for (let index = 0; index < 8; index++) {
    const z = index * .25 - .73;
    const x = -1.10 + Math.sin(index * .68) * .37;
    mesh(island, 'foliage', theme.stone, [x, .014, z], [.22 + random() * .10, .035, .14], 'facet', 'stone').rotation.y = random() * 3;
  }

  if (id === 'tide') {
    for (const [x, z, size, shade] of [[-1.75, -.61, 1.3, 2], [-.95, -1.23, .91, 0], [.48, -1.36, 1.18, 2],
      [1.32, -1.02, 1.65, 1], [1.88, -.45, .85, 2], [-1.67, .81, .46, 1]]) {
      coral(model, scenery, x, z, size, theme.plants[shade]);
    }
    const star = group(scenery, 1.15, .045, 1.08);
    for (let point = 0; point < 5; point++) {
      const angle = point * Math.PI * 2 / 5;
      mesh(star, 'ball', '#e78d91', [.14 * Math.sin(angle), 0, .14 * Math.cos(angle)], [.055, .045, .15]).rotation.y = angle;
    }
  } else if (id === 'grove' || id === 'moon') {
    for (const [x, z, size] of [[-2.02, -.38, .93], [-1.54, -.96, 1.24], [-.72, -1.42, .82],
      [.48, -1.36, .92], [1.36, -.98, 1.33], [1.92, -.41, .82]]) {
      trees.push(tree(model, scenery, x, z, size, theme.plants, id === 'moon'));
    }
    if (id === 'moon') {
      crystal(model, scenery, -1.75, .55, .85, '#d1a7ff');
      crystal(model, scenery, 1.71, .54, 1.05, '#e8aadc');
      crystal(model, scenery, .92, -1.3, .66, '#d3c2ff');
    } else {
      lantern(model, scenery, -1.32, .66, .91, theme.light);
      lantern(model, scenery, 1.50, -.05, 1.08, theme.light);
      for (const [x, z, size] of [[-1.77, .40, .82], [-1.64, .52, .50], [1.37, .94, 1], [1.57, .79, .63], [.86, -.88, .76]]) {
        mesh(scenery, 'column', '#ffe0b0', [x, .105 * size, z], [.038 * size, .21 * size, .038 * size]);
        mesh(scenery, 'ball', '#e78972', [x, .205 * size, z], [.14 * size, .069 * size, .14 * size]).material.userData.nightGlow = .6;
        mesh(scenery, 'ball', '#ffefce', [x + .047 * size, .257 * size, z], [.024 * size, .016 * size, .025 * size]).material.userData.nightGlow = 1.1;
      }
    }
  }

  for (const side of [-1, 1]) {
    for (let index = 0; index < (layout.width > 1.2 ? 14 : 5); index++) {
      const angle = -.59 + index * .084;
      const distance = .78 + random() * .16;
      const x = side * layout.rx * Math.cos(angle) * distance;
      const z = layout.rz * Math.sin(angle) * distance;
      const size = .055 + random() * .11;
      mesh(island, 'foliage', index % 3 ? theme.plants[index % 3] : theme.stone,
        [x, .027, z], [size * 1.32, size * .58, size], 'facet', index % 3 ? undefined : 'stone');
    }
  }
  const animateDetails = addWorldDetails(model, scenery, id, theme);
  const shadow = mesh(island, 'disc', radial('pet shadow', '#192630', .72), [.25, .057, .55], [.84, .58, 1]);
  shadow.rotation.x = -Math.PI / 2;
  shadow.userData.moving = true;
  const obstacles = footprints(scenery), routeOutline = outline(scenery);
  model.batch(island);
  island.updateWorldMatrix(true, true);
  freezeIslandTransforms(island);
  // Tree crowns sway by an accumulated phase, so a change of wind changes the pace without a jump.
  let swayPhase = 0, swayTime;
  return { rings, shadow, detail, obstacles, outline: routeOutline, animate(time, wind, landmarkPulse) {
    animateDetails(time, landmarkPulse, wind);
    swayPhase += Math.min(.1, Math.max(0, time - (swayTime ?? time))) * (1.16 + wind * .96);
    swayTime = time;
    for (const [index, crown] of trees.entries()) {
      crown.rotation.z = Math.sin(swayPhase + index * .73) * (.027 + wind * .086) + wind * .065;
    }
  } };
}

// Points on the pet used by its effects and visitors, in world coordinates.
function headPoints(pet, occluders, target) {
  const head = placeSphere(target.sphere, occluders.head);
  target.head.set(head.x, head.y, head.z);
  target.top.set(head.x, head.y + head.w * .98, head.z);
  const facing = pet.root.rotation.y;
  target.mouth.set(head.x + Math.sin(facing) * head.w * .95, head.y - head.w * .35, head.z + Math.cos(facing) * head.w * .95);
  return target;
}

function petRenderer(canvas, antialias) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias, powerPreference: 'low-power' });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  return renderer;
}

export function createPetScene(canvas, antialias = true) {
  let renderer = petRenderer(canvas, antialias);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 60);
  const snackOrigin = new THREE.Vector3();
  const points = { sphere: new THREE.Vector4(), head: new THREE.Vector3(), top: new THREE.Vector3(), mouth: new THREE.Vector3() };
  const anchors = { head: new THREE.Vector3(), mouth: new THREE.Vector3(), ground: new THREE.Vector3(), facing: 0 };
  const landing = { x: 0, y: 0, z: 0, facing: 0 };
  const sunPosition = new THREE.Vector3();
  const sunColor = new THREE.Color();
  let sunReady = false;
  let rendering = { occlusion: true, shadows: true, reflections: true };
  let environment;
  let traces;
  let occluders;
  let wetLevel = 0;
  let lastFlash = 0;
  let scene;
  let model;
  let pet;
  let ground;
  let atmosphere;
  let paintWeather;
  let lights;
  let props;
  let propLayer;
  let interaction;
  let wildlife;
  let previousReaction;
  let previousTime;
  let ambientTime = 0;
  let visibleHeight = 5.1;
  let tall = false;
  let currentSettings;
  let surfaces;
  let aura;
  let textured = false;
  let glowLevel = 0;
  let lastWidth;
  let lastHeight;
  let pixelRatio = 1;

  function setWorld(settings, retainReaction = false) {
    // A rebuild of the same pet and habitat (a change of window shape) keeps the pet where it was and
    // the scene's clock running, so nothing jumps back to the start.
    const same = retainReaction && currentSettings?.habitat === settings.habitat && currentSettings?.species === settings.species;
    const keep = same ? interaction?.state?.() : undefined;
    currentSettings = settings;
    model?.dispose();
    textured = false;
    scene = new THREE.Scene();
    model = sculpt(scene);
    const theme = WORLDS[settings.habitat];
    const sun = new THREE.DirectionalLight(settings.habitat === 'oasis' ? '#ffdbb0' : '#fff1e3', 2.55);
    sun.position.copy(sunTarget('day', settings.habitat).position);
    sun.target.position.set(0, .3, 0);
    scene.add(sun.target);
    configureShadows(renderer, sun, tall);
    const rim = new THREE.DirectionalLight(theme.accent, 2.30);
    rim.position.set(3, 4, -5);
    const fill = new THREE.DirectionalLight(theme.sky, .55);
    fill.position.set(5, 1.4, 6);
    const ambient = new THREE.HemisphereLight(theme.sky, '#60526f', 1.85);
    scene.add(ambient, sun, rim, fill);
    lights = { sun, ambient, rim };
    let seed = theme.seed;
    const random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32);
    const layout = tall ? LAYOUTS.tall : LAYOUTS.wide;
    ground = terrain(model, scene, settings.habitat, theme, random, layout);
    atmosphere = makeAtmosphere(model, scene, settings.habitat, theme, random, tall);
    pet = model.companion(settings.species);
    propLayer = model.group(scene);
    props = makeReactions(model, propLayer, theme);
    interaction = makeWorldInteraction(model, scene, settings.habitat, theme, layout, Math.random, keep, { species: settings.species });
    interaction.setObstacles(ground.obstacles, ground.outline);
    wildlife = makeWildlife(model, scene, settings.habitat, theme, layout, interaction.features, Math.random,
      { obstacles: ground.obstacles });
    paintWeather = makePetWeather(model, scene, random, layout);
    traces = makeTraces(model, scene, settings.habitat, settings.species);
    // Ambient occlusion from the scenery's footprints, the care stations and the landmark.
    const furniture = interaction.features.filter(({ id }) => id !== 'primary').map(({ x, z, width, height, action }) => {
      const depth = action === 'sleep' ? .44 : width * .8;
      return { minX: x - width * .85, maxX: x + width * .85, minZ: z - depth, maxZ: z + depth, maxY: height };
    });
    const field = model.track(occlusionTexture(occlusionField([...ground.obstacles, ...furniture])));
    surfaces = petSurfaces(scene, { accept: material => !material.transparent, glowColor: theme.light });
    surfaces.setOcclusionField(field, OCCLUSION_BOUNDS);
    occluders = { body: localSphere(pet.body), head: localSphere(pet.head) };
    // Solid, lit surfaces cast shadows and receive them; glows, halos and the sky do neither.
    scene.traverse((node) => {
      if (!node.isMesh) return;
      const solid = Boolean(node.material?.isMeshStandardMaterial && !node.material.transparent);
      node.castShadow = solid;
      node.receiveShadow = solid;
    });
    // A soft pool of light under the pet at night.
    aura = model.mesh(scene, 'disc', model.track(model.radial('pet aura', theme.light, 0, true).clone()), [0, .06, 0], [1.05, .74, 1]);
    aura.rotation.x = -Math.PI / 2;
    aura.renderOrder = 2;
    surfaces.setGlow(glowLevel);
    setTextures(settings.textures);
    environment = undefined;
    sunReady = false;
    wetLevel = 0;
    rendering = renderingOf(settings);
    applyRendering();
    if (!retainReaction) previousReaction = undefined;
    previousTime = undefined;
    if (!keep) ambientTime = 0;
  }

  function renderingOf(settings = {}) {
    return { occlusion: settings.occlusion !== false, shadows: settings.shadows !== false, reflections: settings.reflections !== false };
  }

  function applyRendering() {
    if (!model) return;
    lights.sun.castShadow = rendering.shadows;
    surfaces.setOcclusion(rendering.occlusion ? 1 : 0);
    if (rendering.reflections && !environment) {
      environment = model.track(environmentMap(renderer, WORLDS[currentSettings.habitat], currentSettings.habitat));
    }
    scene.environment = rendering.reflections ? environment.texture : null;
  }

  // Ambient occlusion, cast shadows and environment reflections can each be turned off in Settings.
  function setRendering(settings) {
    const next = renderingOf(settings);
    currentSettings = { ...currentSettings, ...next };
    if (Object.keys(next).every((key) => next[key] === rendering[key])) return;
    rendering = next;
    applyRendering();
  }

  function setTextures(enabled = false) {
    if (!model || enabled === textured) return;
    textured = enabled;
    ground.detail.visible = enabled;
    currentSettings = { ...currentSettings, textures: enabled };
    surfaces.setTextures(enabled);
  }

  // The default framebuffer's sample count is fixed when the context is created.
  // Keep the interaction and care state, replacing only the canvas and its GPU resources.
  function setAntialias(enabled) {
    if (enabled === antialias) return canvas;
    const replacement = canvas.cloneNode(false);
    const next = petRenderer(replacement, enabled);
    canvas.replaceWith(replacement);
    canvas = replacement;
    renderer.dispose();
    renderer.forceContextLoss();
    renderer = next;
    antialias = enabled;
    lastWidth = undefined;
    pixelRatio = 1;
    if (currentSettings) setWorld(currentSettings, true);
    return canvas;
  }

  function resize(width, height, powerSaver = false) {
    const budget = powerSaver ? 460_800 : 1_500_000;
    const ratio = Math.min(window.devicePixelRatio, Math.sqrt(budget / (width * height)));
    if (width === lastWidth && height === lastHeight && ratio === pixelRatio) return;
    lastWidth = width;
    lastHeight = height;
    const aspect = width / height;
    const changed = tall !== (aspect < .82);
    tall = aspect < .82;
    const halfHeight = Math.max(2.25, (tall ? 3.15 : 4.75) / aspect);
    visibleHeight = halfHeight * 2;
    const halfWidth = halfHeight * aspect;
    camera.left = -halfWidth;
    camera.right = halfWidth;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.updateProjectionMatrix();
    if (ratio !== pixelRatio) {
      pixelRatio = ratio;
      renderer.setPixelRatio(ratio);
    }
    renderer.setSize(width, height, false);
    if (changed && currentSettings) setWorld(currentSettings, true);
  }

  function pause() { previousTime = undefined; }

  let lastGlowAt;
  // Without a weather reading the local clock decides when night falls.
  function clockPhase(date = new Date()) {
    const hour = date.getHours() + date.getMinutes() / 60;
    return hour < 6 || hour >= 20.5 ? 'night' : hour < 7.5 ? 'dawn' : hour >= 19 ? 'dusk' : 'day';
  }

  function draw(seconds, motion, reaction, sleeping = false, needs, emotion, climate, showStation) {
    if (!scene) return;
    if (motion && previousTime !== undefined) ambientTime += Math.min(.08, Math.max(0, seconds - previousTime));
    previousTime = seconds;
    // Time stands still with motion off, so turning it off or on never snaps the scene back to its start.
    const time = ambientTime;
    camera.position.set((tall ? 2.55 : 2.40) + Math.sin(time * .23) * .31, 4.07 + Math.sin(time * .29) * .11, 9.6);
    camera.lookAt(0, .79, 0);
    const pixelsPerUnit = canvas.height / visibleHeight;
    const weather = paintWeather(climate, time, motion, camera, pixelsPerUnit);
    const { cloud, wind, flash, haze } = weather;
    const phase = climate?.phase ?? clockPhase();
    const night = phase === 'night';
    const twilight = phase === 'dawn' || phase === 'dusk';
    const delta = Math.max(.016, seconds - (lastGlowAt ?? seconds));
    // Ease the night glow in and out instead of switching it at dusk.
    const glowTarget = currentSettings?.glow === false ? 0 : night ? 1 : twilight ? .4 : 0;
    glowLevel += (glowTarget - glowLevel) * (motion ? Math.min(1, .9 * delta) : 1);
    lastGlowAt = seconds;
    surfaces.setGlow(glowLevel);
    // The sun climbs, sinks and turns into the moon gradually, changing the colour and the length of the shadows.
    const sky = sunTarget(phase, currentSettings.habitat);
    if (!sunReady || !motion) {
      sunPosition.copy(sky.position);
      sunColor.copy(sky.color);
      sunReady = true;
    } else {
      sunPosition.lerp(sky.position, Math.min(1, .6 * delta));
      sunColor.lerp(sky.color, Math.min(1, .6 * delta));
    }
    lights.sun.position.copy(sunPosition);
    lights.sun.color.copy(sunColor);
    lights.sun.shadow.intensity = (night ? .6 : twilight ? .8 : .9) * (1 - cloud * .45);
    // With the glow on, the night darkens further so that luminous details carry the scene.
    const dim = 1 - .5 * glowLevel;
    const reflect = rendering.reflections ? 1 : 0;
    // With cast shadows the sun carries more of the light and the sky and back light ease off,
    // so that the shade on the ground reads without changing the overall brightness much.
    const shade = rendering.shadows ? 1 : 0;
    lights.sun.intensity = (night ? 1.27 : twilight ? 1.92 : 2.55) * (1 - cloud * .36) * dim * (1 + .18 * shade) + flash * .75;
    lights.ambient.intensity = (night ? 1.48 : 1.85) * (1 - haze * .17) * dim * (1 - .36 * reflect) * (1 - .2 * shade);
    lights.rim.intensity = (night ? 2.60 : 2.30) * (1 - .5 * glowLevel) * (1 - .3 * shade) + flash * .45;
    scene.environmentIntensity = (night ? .30 : twilight ? .48 : .62) * dim * (1 - cloud * .25);
    // Puddles form in the rain and dry slowly afterwards; plants sway with the wind and part around the pet.
    const wet = climate ? weather.wet ?? 0 : 0;
    wetLevel += (wet - wetLevel) * (motion ? Math.min(1, (wet > wetLevel ? .5 : .05) * delta) : 1);
    surfaces.setWet(wetLevel);
    surfaces.setPlants(pet.root.position.x, pet.root.position.z, motion ? 1 : 0, time, motion ? .25 + wind * .9 : 0);
    if (motion && !sleeping && flash > .45 && lastFlash <= .45) interaction.startle(time);
    lastFlash = flash;
    if (reaction && reaction !== previousReaction) interaction.react(reaction, time, motion, needs);
    previousReaction = reaction;
    const particles = HABITAT_PARTICLES[currentSettings.habitat];
    const context = {
      wet: wetLevel > .3, night, air: true,
      drizzle: particles === 'rain', flurry: particles === 'snow', sandy: particles === 'sand',
      cold: (weather.cold ?? 0) > .3 || (currentSettings.habitat === 'aurora' && night),
      sunny: phase === 'day' && cloud < .35 && wetLevel < .1,
    };
    const movement = interaction.update(time, motion, sleeping, needs, camera, atmosphere, wildlife, context);
    movement.wind = wind;
    const { clip, age, action } = movement;
    poseCompanion(pet, time, motion, clip, age, movement, needs, emotion);
    pet.root.updateMatrixWorld(true);
    // The pet's body and head and the critters shade what lies under and beside them.
    placeSphere(surfaces.spheres[0], occluders.body);
    headPoints(pet, occluders, points);
    surfaces.spheres[1].copy(points.sphere);
    for (let index = 2; index < surfaces.spheres.length; index++) {
      const critter = wildlife.occluders()[index - 2];
      if (critter) surfaces.spheres[index].set(critter.center.x, critter.center.y, critter.center.z, critter.radius);
      else surfaces.spheres[index].set(0, 0, 0, 0);
    }
    traces.update(time, motion, pet, movement, camera, wildlife.critters);
    // A real shadow and the occlusion already ground the pet; the painted contact shadow only completes them.
    const contactShade = (rendering.shadows ? .45 : 1) * (rendering.occlusion ? .72 : 1);
    ground.shadow.material.opacity = (.77 - (pet.root.position.y - movement.elevation) * .62) * contactShade;
    ground.shadow.position.x = pet.root.position.x;
    ground.shadow.position.y = movement.elevation + .057;
    ground.shadow.position.z = pet.root.position.z;
    aura.position.set(pet.root.position.x, movement.elevation + .06, pet.root.position.z + .05);
    aura.material.opacity = glowLevel * .34;
    aura.visible = glowLevel > .01;
    ground.rings.forEach((ring, index) => {
      const wave = Math.sin(time * 1.05 - index * 1.06);
      const radius = RIPPLE_RADII[index] * (1 + wave * .027);
      ring.scale.set(radius * (tall ? LAYOUTS.tall.water : LAYOUTS.wide.water), radius * .67, 1);
      ring.material.opacity = [.32, .21, .15, .074][index] * (.79 + wave * .21);
    });
    ground.animate(time, wind, movement.landmarkPulse);
    Object.assign(landing, { x: points.top.x, y: points.top.y, z: points.top.z, facing: pet.root.rotation.y });
    wildlife.paint(time, motion, movement, landing, { ...context, wind });
    atmosphere.paint(time, camera, pixelsPerUnit, movement.skyPulse, climate, cloud);
    propLayer.position.set(movement.x - .25, 0, movement.z - .57);
    const bowl = movement.foodBowl;
    if (bowl) snackOrigin.set(bowl.x - propLayer.position.x, .29, bowl.z - propLayer.position.z);
    anchors.head.copy(points.head).sub(propLayer.position);
    anchors.mouth.copy(points.mouth).sub(propLayer.position);
    anchors.ground.set(pet.root.position.x, movement.elevation, pet.root.position.z).sub(propLayer.position);
    anchors.facing = pet.root.rotation.y;
    props(motion ? clip : undefined, age, camera, sleeping, time, action, bowl ? snackOrigin : undefined, anchors);
    // The body spaces of the pet and of the fauna, once everything has moved for this frame.
    surfaces.setPet?.(model.petFrames, PET_LIVERIES[currentSettings.species] ?? 0);
    renderer.render(scene, camera);
    if (showStation) interaction.projectStations(camera, showStation, movement.activeStation);
    return movement.effect;
  }

  function pick(clientX, clientY) {
    if (!interaction) return null;
    const { left, top, width, height } = canvas.getBoundingClientRect();
    if (width < 1 || height < 1) return null;
    return interaction.pick((clientX - left) / width, (clientY - top) / height, camera, pet, atmosphere, wildlife);
  }

  function walk(point, motion, needs) {
    interaction.walk(point, ambientTime, motion, { marker: true, needs, care: 'explore', automatic: false });
  }

  function setGlow(enabled = true) {
    if (currentSettings) currentSettings = { ...currentSettings, glow: enabled };
  }

  // For previews and diagnostics: the pet starts the given activity (a swim, a slide, the scenery).
  function perform(choice) {
    interaction.perform(choice, ambientTime, undefined, wildlife, {});
  }

  return { setWorld, setTextures, setGlow, setRendering, setAntialias, resize, draw, pause, pick, walk, perform, skyLabel: () => atmosphere.label };
}
