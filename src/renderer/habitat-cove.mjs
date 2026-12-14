import * as THREE from '../../node_modules/three/build/three.module.js';
import { plantModel } from './habitat-forms.mjs';
import { seededRandom } from './aquarium-materials.mjs';
import { habitatBack } from './habitat-locomotion.mjs';

// The ground of a land habitat does not stop at a backdrop: it bends up in a cove and climbs in irregular
// terraces, one continuous surface with the floor, each terrace fringed with plants. In the terrarium the
// slope runs up to the top of the tank; in the vivarium, the rainforest and on the alien planet it stops at
// a plateau, where the distant forest, ridges and crater stand. On the alien planet the terraces are the
// ledges of a stratified cliff, planted with its own flora. Animals walk up the curve; plants grow on the
// curve, the terraces and along the rim of the plateau.
const TAU = Math.PI * 2;
export const COVE = Object.freeze({
  terrarium: { bend: -13.6, radius: 5.4, height: 24, plateau: false, humid: true, slope: 1.9, step: 1.15, riser: .42,
    face: ['#5f4b37', '#33291f', '#5d7a32', '#94a645'] },
  vivarium: { bend: -11.4, radius: 4.8, height: 8.4, plateau: true, humid: true, slope: 1.8, step: 1.2, riser: .45, rows: 2,
    face: ['#4c4434', '#2c271e', '#5c7a32', '#8ba146'] },
  rainforest: { bend: -11.8, radius: 5.2, height: 9.4, plateau: true, humid: true, slope: 1.8, step: 1.25, riser: .45, sparse: .5,
    face: ['#56473a', '#33291f', '#557a39', '#7f9f4a'] },
  alien: { bend: -13.6, radius: 4.6, height: 7.8, plateau: true, humid: false, slope: 2.4, step: 1, riser: .5,
    face: ['#6c5a79', '#433650', '#8b709b', '#b9a0c9'] },
});

const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash = (x, y) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };
function noise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// Where the cove bends, how tight the bend is and how high the face rises, varying along the panorama.
export function coveShape(id, x) {
  const cove = COVE[id];
  if (!cove) return null;
  const radius = cove.radius * (1 + .12 * Math.sin(x * .23 + 2));
  return {
    bend: cove.bend + 1.1 * Math.sin(x * .15 + .6) + .4 * Math.sin(x * .41),
    radius,
    height: cove.height * (1 + .14 * Math.sin(x * .19 + 1) + .07 * Math.sin(x * .67)),
    rim: 1.3, plateau: cove.plateau, ...terraced(cove, radius),
  };
}

// A terraced slope leaves the cove at the angle of its mean slope; the arc ends where the two meet.
function terraced(cove, radius) {
  const angle = Math.atan(cove.slope);
  return { slope: cove.slope, step: cove.step, riser: cove.riser,
    arcDepth: radius * Math.sin(angle), arcRise: radius * (1 - Math.cos(angle)) };
}

// The terraces' edges wander along the panorama, so that no step runs straight across the tank.
const terracePhase = (x) => .35 * Math.sin(x * .13 + 1.1) + .22 * Math.sin(x * .41 - .3) + .1 * Math.sin(x * 1.07);
const stair = (v, riser) => Math.floor(v) + smooth(1 - riser, 1, v - Math.floor(v));

// Height of a terraced slope at a depth u past the arc: nearly flat treads and steep risers about the
// mean slope, with soft lumps so that no tread is level.
function terraceRise(shape, x, u) {
  const phase = terracePhase(x), lift = shape.slope * shape.step;
  const steps = stair(u / shape.step + phase, shape.riser) - stair(phase, shape.riser);
  const lumps = .2 * (noise(x * .45 + 3, u * .8) - .5) * smooth(0, .6, u);
  return .22 * shape.slope * u + .78 * lift * steps + lumps;
}

// Where the terraced slope stands at a given height: its depth behind the bend, by bisection.
export function coveDepth(id, x, rise) {
  let near = 0, far = 40;
  for (let i = 0; i < 28; i++) {
    const middle = (near + far) / 2;
    if (coveRise(id, x, coveShape(id, x).bend - middle) < rise) near = middle; else far = middle;
  }
  return (near + far) / 2;
}

// How far the ground has risen at (x, z): the curve of the cove, then the terraces, then the plateau or
// the top of the tank.
export function coveRise(id, x, z) {
  const shape = coveShape(id, x);
  if (!shape || z >= shape.bend) return 0;
  const d = shape.bend - z;
  if (d < shape.arcDepth) return shape.radius - Math.sqrt(shape.radius * shape.radius - d * d);
  return Math.min(shape.height, shape.arcRise + terraceRise(shape, x, d - shape.arcDepth));
}

// The terraced ground: the floor, then the cove and the slope sampled finely in depth, so that every riser
// keeps its edge. Treads are soil under moss; risers are bare cork and rock, darker in their crevices.
export function makeCoveGround(scene, resources, material, { id, palette, width, quality, groundBase }) {
  const cove = COVE[id];
  const columns = quality === 'eco' ? 110 : quality === 'high' ? 240 : 180;
  const pitch = quality === 'eco' ? .14 : quality === 'high' ? .07 : .09;
  const reach = cove.radius + (cove.height + 2) / cove.slope + 2;
  const rows = [];
  const floorRows = quality === 'eco' ? 40 : 64;
  for (let i = 0; i < floorRows; i++) rows.push(['floor', i / floorRows]);
  for (let d = 0; d <= reach; d += pitch) rows.push(['slope', d]);
  rows.push(['end', 0]);
  const positions = [], colors = [];
  const soil = new THREE.Color(palette.soil), gravel = new THREE.Color(palette.gravel), greenery = new THREE.Color(palette.foliage);
  const [rock, crevice, moss, bright] = cove.face.map((c) => new THREE.Color(c)), tint = new THREE.Color(), faceTint = new THREE.Color();
  for (const [kind, t] of rows) {
    for (let c = 0; c <= columns; c++) {
      const x = (c / columns - .5) * width, shape = coveShape(id, x);
      const z = kind === 'floor' ? 16.5 + (shape.bend - 16.5) * t : kind === 'end' ? -66 : shape.bend - t;
      const rise = kind === 'floor' ? 0 : coveRise(id, x, z), y = groundBase(x, z) + rise;
      positions.push(x, y, z);
      const patch = .5 + .5 * Math.sin(x * .31 - z * .24 + Math.cos(z * .32));
      tint.copy(soil).lerp(gravel, .18 + .37 * patch);
      if (id === 'vivarium' || id === 'rainforest') tint.lerp(greenery, .31 * smooth(.42, .9, patch));
      if (kind === 'slope' && rise > .05) {
        // How steep the slope is here: the risers take the colours of the face, the treads stay soil under moss.
        const grade = (coveRise(id, x, z - .06) - coveRise(id, x, z + .06)) / .12;
        const steep = smooth(.9, 3.2, grade), grain = noise(x * 1.7, y * 1.7) * .6 + noise(x * 5.3, y * 5.3) * .4;
        faceTint.copy(rock).lerp(crevice, smooth(.45, .8, grain) * .75);
        if (cove.humid) {
          const cushions = noise(x * .8 + 11, y * .8 + 5) * .7 + noise(x * 3, y * 3) * .3;
          faceTint.lerp(noise(x * 2.2, y * 2.2 + 4) > .62 ? bright : moss, smooth(.58, .74, cushions) * .8);
          tint.lerp(moss, .45 * smooth(.3, .7, noise(x * .6 + 2, z * .9))).multiplyScalar(.82);
        } else {
          // Bands of paler and darker rock run along the cliff; dust settles on the ledges.
          faceTint.lerp(bright, .3 * (.5 + .5 * Math.sin(y * 3.1 + noise(x * .5, y) * 2))).lerp(moss, .3 * noise(x * .7, y * .7));
          tint.lerp(gravel, .25 * noise(x * .9 + 5, z * .9));
        }
        tint.lerp(faceTint, steep * smooth(0, 1.2, rise));
        tint.multiplyScalar(.9 + .14 * noise(x * .4, y * .4));
      }
      colors.push(tint.r, tint.g, tint.b);
    }
  }
  const indices = [], stride = columns + 1;
  for (let r = 0; r < rows.length - 1; r++) for (let c = 0; c < columns; c++) {
    const a = r * stride + c, b = a + stride;
    indices.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const geometry = resources.keep(new THREE.BufferGeometry());
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  material.vertexColors = true;
  material.side = THREE.DoubleSide;
  const ground = new THREE.Mesh(geometry, material);
  ground.receiveShadow = true;
  scene.add(ground);
  return { ground };
}

// The terraces of the slope carry a dense fringe of ferns, bromeliads, mosses and leafy plants along
// their edges, with trailing plants hanging over the risers and ferns breaking out of them, so that the
// slope reads as a planted wall from the front of the tank. Out of reach of the animals: a batch of its own.
function plantTerraces(face, { id, models, green, width, floorAt, random }) {
  const rows = COVE[id].rows ?? 1, humid = COVE[id].humid, keys = Object.keys(models);
  const leafy = Object.values(models).filter((model) => ['fern', 'veined', 'aroid', 'rosette', 'orchid'].includes(model.form));
  const fern = (size) => ({ form: 'fern', color: random() < .5 ? '#5f8f3a' : '#6f9a44', accent: '#88aa55', size });
  const bromeliad = (size) => ({ form: 'bromeliad', color: random() < .4 ? '#4f8a3a' : random() < .5 ? '#7a4a5a' : '#5e7f45', accent: random() < .55 ? '#7fa24a' : random() < .5 ? '#d2453a' : '#e08a3a', size });
  const aroid = (size) => ({ form: random() < .6 ? 'aroid' : 'veined', color: random() < .5 ? '#3f7a35' : '#568c3d', accent: '#9bbf6a', size });
  // Plants on the higher terraces are further away: they grow larger, so that they read across the tank.
  const choose = (far) => {
    if (!humid) { const model = models[keys[Math.floor(random() * keys.length)]]; return { ...model, size: model.size * (1.1 + random() * .6) * far }; }
    const roll = random();
    if (roll < .34) return fern((1.3 + random() * .9) * far);
    if (roll < .56 && leafy.length) { const model = leafy[Math.floor(random() * leafy.length)]; return { ...model, size: model.size * (1.4 + random() * .8) * far }; }
    if (roll < .88) return aroid((1.5 + random() * .9) * far);
    return bromeliad((1.1 + random() * .8) * far);
  };
  // Behind the trees of the rainforest the slope is half hidden: fewer plants there keep the frame light.
  const spacing = 1.15 / Math.sqrt(Math.max(.15, green * (COVE[id].sparse ?? 1)));
  // The top of the curve, where it steepens into the first terrace, beyond where even climbers reach.
  for (let x = -width(-14) * 1.06; x < width(-14) * 1.06; x += spacing * (.7 + random() * .8)) {
    const shape = coveShape(id, x), z = shape.bend - shape.arcDepth * (.55 + random() * .45);
    if (z > habitatBack(id, x, true) - .4) continue;
    const model = choose(1);
    face.at(x, floorAt(x, z) - .04, z, model.size, random() * TAU);
    plantModel(face, model, random);
  }
  for (let k = 1; k < 14; k++) {
    let any = false;
    const half = width(-18 - k * 1.4) * 1.06;
    for (let x = -half + random() * spacing; x < half; x += spacing * (.6 + random() * .8)) {
      const shape = coveShape(id, x), phase = terracePhase(x);
      // Along the front of the tread, where the plants can be seen over its edge; in a misty habitat a
      // second row further back fills the riser above with its crowns.
      const row = Math.floor(random() * rows), tread = 1 - shape.riser;
      const along = k + .04 + (row ? tread * .45 + random() * tread * .4 : random() * (.6 - shape.riser));
      const depth = shape.arcDepth + (along - phase) * shape.step;
      if (depth < shape.arcDepth + .2) continue;
      const z = shape.bend - depth, y = floorAt(x, z);
      if (y > 17.5 || (shape.plateau && coveRise(id, x, z) > shape.height - .35)) continue;
      any = true;
      const far = 1 + .1 * k, model = choose(far);
      face.at(x, y - .04, z, model.size, random() * TAU);
      plantModel(face, model, random);
      // A trailing plant hangs over the riser below the tread, swinging from where it is rooted.
      if (humid && random() < .3 * green) {
        const edge = shape.bend - (shape.arcDepth + (k + .02 - phase) * shape.step), top = floorAt(x, edge);
        const base = top - coveRise(id, x, edge), length = Math.min(shape.slope * shape.step * .9, 1.2 + random() * 1.4);
        face.at(x, top - .02, edge + .08, far, 0);
        face.bend(.22);
        let last = [0, 0, 0];
        for (let t = 1; t <= 9; t++) {
          // Down the riser, a hand's breadth off its surface.
          const dy = -length * t / 9, dx = .14 * Math.sin(t * .9 + x);
          const p = [dx, dy / far, Math.max(0, shape.bend - coveDepth(id, x + dx, top + dy - base) - edge) / far];
          face.line(last, p, .015, '#5d7a34', 'wood', 'rod');
          face.piece('heart', 'leaf', t % 2 ? '#6f9e3c' : '#8cb04c', ...p, .42, .42, .38, 1.2 + .3 * Math.sin(t), t * 2.1 + x);
          last = p;
        }
      }
      // Now and then a fern breaks out of the riser itself.
      if (humid && random() < .22 * green) {
        const middle = shape.bend - (shape.arcDepth + (k - shape.riser * .5 - phase) * shape.step);
        face.at(x + (random() - .5), floorAt(x, middle) - .05, middle + .05, (1 + random() * .6) * far, random() * TAU);
        plantModel(face, fern(1), random);
      }
    }
    if (!any) break;
  }
}

// Along the rim of the plateau, a fringe of the world's plants against the sky.
function rimFringe(face, id, models, green, width, floorAt, random, edge) {
  const keys = Object.keys(models);
  for (let k = 0; k < Math.round(width(-16) * 1.2 * green); k++) {
    const x = (random() * 2 - 1) * width(-16) * 1.1, z = coveShape(id, x).bend - edge(x) - .2 - random() * 1.6;
    const model = models[keys[Math.floor(random() * keys.length)]];
    face.at(x, floorAt(x, z) - .05, z, model.size * (1 + random() * .8), random() * TAU);
    plantModel(face, model, random);
  }
}

// Plants on the curve (reachable, part of the scenery's planting), then rocks, the planted terraces, the
// rim of the plateau and driftwood out of the animals' reach, in a batch of their own. The terraces cast no
// shadows: on the far slope they would hardly show, and they would cost the panel a second pass of geometry.
export function plantCove(scene, forms, parts, { id, models, plantDensity, rockDensity, width, floorAt, shade, seed, groundBase }) {
  const cove = COVE[id];
  if (!cove) return;
  const random = seededRandom((seed ^ 0x2b77) >>> 0), green = plantDensity / 100, keys = Object.keys(models);
  const pick = () => models[keys[Math.floor(random() * keys.length)]];
  // On the curve, up to where it gets steep.
  for (let i = 0; i < Math.round(plantDensity * .45); i++) {
    const x = (random() * 2 - 1) * width(-12) * 1.08, shape = coveShape(id, x);
    const z = shape.bend + .6 - random() * shape.radius * .82, back = Math.min(1, (shape.bend - z) / shape.radius);
    const model = pick(), size = model.size * (.7 + random() * .6) * (1 + .35 * back);
    parts.at(x, floorAt(x, z) - .03, z, size, random() * TAU, id==='terrarium' ? model.id : undefined);
    plantModel(parts, model, random);
    shade(x, z - .1 * size, size, size * .74, .82);
  }
  const terraces = new THREE.Group();
  scene.add(terraces);
  const face = forms.batch(terraces, null, null);
  // Rocks break out of the steep upper curve, above where the animals walk: turned any way, their front
  // (up to 1.5 of their size from the centre, set .3 forward) stays behind the furthest a climber goes.
  for (let i = 0; i < Math.round(rockDensity * .1); i++) {
    const x = (random() * 2 - 1) * width(-12) * 1.05, shape = coveShape(id, x), size = .6 + random() * 1.1;
    const z = Math.min(shape.bend - shape.arcDepth * (.8 + random() * .25), habitatBack(id, x, true) - 1.8 * size - .2);
    face.at(x, floorAt(x, z) - .25 * size, z + .3 * size, size, random() * TAU);
    face.piece('boulder', 'stone', id === 'alien' ? '#675977' : '#64604f', 0, .25, 0, 1.2, .85, 1, .12, random() * TAU);
  }
  if (green) {
    plantTerraces(face, { id, models, green, width, floorAt, random });
    if (cove.plateau) rimFringe(face, id, models, green, width, floorAt, random, (x) => coveDepth(id, x, coveShape(id, x).height - .05));
    if (id === 'terrarium') driftwood(face, id, width, groundBase, random);
  }
  face.finish();
  terraces.traverse((node) => { node.castShadow = false; });
}

// Pale driftwood climbing the terraces of the terrarium.
function driftwood(face, id, width, groundBase, random) {
  const count = Math.max(2, Math.round(width(-14) / 9));
  for (let b = 0; b < count; b++) {
    let x = ((b + .2 + random() * .6) / count * 2 - 1) * width(-14) * .85, rise = 0;
    const lean = (random() < .5 ? -1 : 1) * (.55 + random() * .5);
    // It rises from just behind where the climbers reach, so that none walks through its foot.
    let radius = .3 + random() * .1, shape = coveShape(id, x);
    const foot = habitatBack(id, x, true) - .3;
    rise = coveRise(id, x, foot);
    let last = [x, groundBase(x, foot) + rise + .1, foot + .1];
    face.at(0, 0, 0);
    for (let s = 0; s < 8; s++) {
      x += lean * (.9 + random() * .6); rise += 1.1 + random() * .7;
      shape = coveShape(id, x);
      const top = shape.plateau ? shape.height - shape.rim : shape.height;
      if (rise > top - .5) break;
      const z = shape.bend - coveDepth(id, x, rise) + .45;
      const next = [x, groundBase(x, z) + rise, z];
      face.line(last, next, radius, s % 3 ? '#a8916f' : '#bba383', 'wood', s ? 'limb' : 'buttress');
      last = next; radius *= .9;
    }
  }
}
