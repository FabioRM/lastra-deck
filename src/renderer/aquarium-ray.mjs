import * as THREE from '../../node_modules/three/build/three.module.js';
import { floorAt } from './aquarium-habitat.mjs';
import { faunaDetail, faunaRings, placeMesh, waterLit } from './aquarium-materials.mjs';
import { addFaunaEmission } from './aquarium-fauna-glow.mjs';

// The blue-spotted ray: an ochre disc with round electric-blue spots and a white belly, eyes raised on
// low turrets with the spiracles just behind them, a thin rippling margin, and a tail with two blue
// stripes and a spine. It banks and bends its disc into a turn, and where it settles it works itself
// into the sand until only the eyes and the spiracles show, throwing up a cloud as it leaves.

const SPAN = 1.46;
const UP = new THREE.Vector3(0, 1, 0), FORWARD = new THREE.Vector3(1, 0, 0);
const yaw = new THREE.Quaternion(), tilt = new THREE.Quaternion(), banked = new THREE.Quaternion(), inverse = new THREE.Quaternion();
const curve = (points) => new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));

// The outline of the disc, as in a seen-from-above plan: `u` runs from the trailing edge (0) to the
// snout (1), `span` across the wings from one tip (-1) to the other (1).
function discPoint(span, u) {
  const tip = Math.abs(span), reach = Math.pow(1 - tip, .52);
  const sweep = -.47 * tip - .13 * Math.sin(tip * 3);
  return { x: sweep + (u * 1.46 - .64) * reach, z: span * SPAN, tip };
}

// A closed disc: a domed back and a flatter belly that meet in a thin margin. Each vertex knows which
// side it is on (0 back, 1 belly) and how close it lies to the margin (0 middle, 1 rim).
export function rayDiscGeometry(columns = 30, rows = 16) {
  const positions = [], sides = [], indices = [];
  for (const under of [0, 1]) {
    const offset = positions.length / 3;
    for (let i = 0; i <= columns; i++) {
      const span = i / columns * 2 - 1;
      for (let j = 0; j <= rows; j++) {
        const u = j / rows, { x, z, tip } = discPoint(span, u);
        const middle = Math.sin(u * Math.PI);
        const back = .18 * middle * (1 - tip) ** 2 - .11 * tip;
        // Thick over the body, paper thin at the margin.
        const thickness = .14 * Math.pow(middle, .8) * Math.pow(1 - tip, 1.6) + .004;
        positions.push(x, under ? back - thickness : back, z);
        sides.push(under, Math.max(tip ** 2, 1 - middle));
        if (i && j) {
          const k = offset + i * (rows + 1) + j;
          if (under) indices.push(k - rows - 2, k - rows - 1, k - 1, k - 1, k - rows - 1, k);
          else indices.push(k - rows - 2, k - 1, k - rows - 1, k - 1, k, k - rows - 1);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('raySide', new THREE.Float32BufferAttribute(sides, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// The back's height at a point of the disc, for placing the eyes and spiracles on it.
function backAt(x, z) {
  const span = z / SPAN, tip = Math.abs(span), reach = Math.pow(1 - tip, .52);
  const sweep = -.47 * tip - .13 * Math.sin(tip * 3);
  const u = THREE.MathUtils.clamp(((x - sweep) / reach + .64) / 1.46, 0, 1);
  return .18 * Math.sin(u * Math.PI) * (1 - tip) ** 2 - .11 * tip;
}

function discMaterial(resources, uniforms, stroke, buried) {
  const material = resources.keep(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .7, side: THREE.DoubleSide }));
  material.userData.habitatFinish = 'skin';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, { swimStroke: { value: stroke }, rayBuried: buried });
    shader.uniforms.tankTextured ??= { value: 1 };
    shader.vertexShader = `attribute vec2 raySide; varying vec3 rayPoint; varying vec2 rayFace; uniform vec3 swimStroke;\n` +
      shader.vertexShader.replace('#include <begin_vertex>', /* glsl */`
        #include <begin_vertex>
        rayPoint = position;
        rayFace = raySide;
        float wing = abs(position.z) / ${SPAN.toFixed(2)};
        // The wing beat runs back along the disc; the thin margin ripples on its own, a little behind.
        transformed.y += pow(wing, 1.16) * mix(.12, .40, swimStroke.y) * sin(swimStroke.x - position.x * 2.1 - wing * 1.75);
        transformed.y += raySide.y * raySide.y * .03 * sin(swimStroke.x * 1.6 - position.x * 9. - position.z * 5.);
        // In a turn the disc bends: snout and tail curve to the inside, the inner wing dips.
        transformed.z += swimStroke.z * position.x * position.x * .34;
        transformed.y -= swimStroke.z * position.z * wing * .3;
      `);
    shader.fragmentShader = 'varying vec3 rayPoint; varying vec2 rayFace; uniform float rayBuried; uniform float tankTextured;\n' +
      shader.fragmentShader.replace('#include <color_fragment>', /* glsl */`
        #include <color_fragment>
        vec2 samplePos = rayPoint.xz * 7.4;
        samplePos.x += mod(floor(samplePos.y), 2.) * .5;
        vec2 sampleCell = floor(samplePos);
        vec2 jitter = vec2(cos(sampleCell.x * 4.31 + sampleCell.y * 7.1), sin(sampleCell.x * 3.53 - sampleCell.y * 5.6)) * .23;
        float d = length(fract(samplePos) - .5 + jitter);
        float size = .13 + .07 * fract(sin(dot(sampleCell, vec2(12.9898, 78.233))) * 43758.5453);
        float spot = 1. - smoothstep(size, size + .05, d);
        float rim = (1. - smoothstep(size + .03, size + .08, d)) * (1. - spot);
        // The fine mottling of the ochre and the grains of settled sand are micro-detail: with textures off
        // they give way to their mean tone, and the blue spots stay.
        vec3 back = vec3(.5, .33, .15) * (.84 + .2 * sin(rayPoint.z * 9. + rayPoint.x * 4.) * tankTextured);
        back = mix(back, vec3(.08, .17, .34), rim * .7);
        back = mix(back, vec3(.06, .5, 1.), spot * (1. - rayFace.y * .4));
        // Sand settles on the back of a buried ray.
        float dust = mix(.5, smoothstep(.3, .8, fract(sin(dot(floor(rayPoint.xz * 40.), vec2(27.1, 61.7))) * 9174.31)), tankTextured);
        back = mix(back, vec3(dot(back, vec3(.3, .59, .11))) * .85, rayBuried * (.3 + .35 * dust));
        diffuseColor.rgb *= mix(back, vec3(.93, .92, .88), rayFace.x);
      `);
    addFaunaEmission(shader, uniforms, /* glsl */`
      vec3 blue = mix(vec3(.24, .43, 1.58), vec3(.03, 1.32, 1.17), clamp(abs(rayPoint.z) / ${SPAN.toFixed(2)}, 0., 1.));
      totalEmissiveRadiance += faunaNight * blue * (1. - rayFace.x) * (spot * .9 + rayFace.y * rayFace.y * .5);
    `);
  };
  return material;
}

// The tail: ochre with a blue stripe along each side.
function tailMaterial(resources, uniforms) {
  const material = waterLit(resources, uniforms, { color: '#ffffff', roughness: .66 }, { grain: 'organic', fauna: true });
  const underWater = material.onBeforeCompile;
  material.customProgramCacheKey = () => 'aquarium-ray-tail';
  material.onBeforeCompile = (shader) => {
    underWater(shader);
    shader.vertexShader = 'varying vec2 tailUv;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n tailUv = uv;');
    shader.fragmentShader = 'varying vec2 tailUv;\n' + shader.fragmentShader.replace('#include <color_fragment>', /* glsl */`
      #include <color_fragment>
      float around = fract(tailUv.y);
      float stripe = 1. - smoothstep(.04, .08, min(abs(around - .25), abs(around - .75)));
      diffuseColor.rgb *= mix(vec3(.6, .41, .2), vec3(.06, .48, 1.), stripe * (1. - smoothstep(.8, 1., tailUv.x)));
    `);
  };
  return material;
}

// Built finer or coarser with the quality, like the invertebrates (FAUNA_DETAIL): Balanced is the look the ray
// was drawn at, Eco takes rings off the disc, the tail and the eyes, and High adds them.
export function makeRays(scene, resources, uniforms, random, count, quality = 'balanced') {
  if (!count) return [];
  const detail = faunaDetail(quality);
  const disc = resources.keep(rayDiscGeometry(faunaRings(detail, 30), faunaRings(detail, 16)));
  const tail = resources.keep(new THREE.TubeGeometry(curve([[0, -.03, 0], [-.33, 0, .02], [-.64, -.02, .089], [-.96, .038, .22], [-1.18, .12, .33]]),
    faunaRings(detail, 20), .026, detail.limb + 1));
  const round = resources.keep(new THREE.SphereGeometry(1, faunaRings(detail, 15), faunaRings(detail, 9)));
  const ring = resources.keep(new THREE.TorusGeometry(1, .28, 6, faunaRings(detail, 14)).rotateX(Math.PI / 2));
  const spine = resources.keep(new THREE.ConeGeometry(1, 1, 5).rotateZ(Math.PI / 2));
  const bodyMat = waterLit(resources, uniforms, { color: '#9a7046', roughness: .72 }, { grain: 'organic', fauna: true });
  const turretMat = waterLit(resources, uniforms, { color: '#a87a48', roughness: .6 }, { grain: 'organic', fauna: true });
  const eyeMat = resources.keep(new THREE.MeshStandardMaterial({ color: '#d7b25c', roughness: .3 }));
  const pupilMat = resources.keep(new THREE.MeshStandardMaterial({ color: '#141615', roughness: .2 }));
  const holeMat = resources.keep(new THREE.MeshStandardMaterial({ color: '#2a1d12', roughness: .9 }));
  const spineMat = waterLit(resources, uniforms, { color: '#e7dcc4', roughness: .45 }, { grain: 'organic', fauna: true });
  const stripes = tailMaterial(resources, uniforms);
  return Array.from({ length: count }, (_, i) => {
    const node = new THREE.Group();
    node.scale.setScalar(.78 + random() * .28);
    node.userData.species = 'ray';
    scene.add(node);
    // The fish motion writes the stroke: its phase, its effort and, in a turn, the bend.
    const stroke = node.userData.swimStroke = new THREE.Vector3();
    const buried = { value: 0 };
    const body = new THREE.Group();
    node.add(body);
    placeMesh(body, disc, discMaterial(resources, uniforms, stroke, buried), 0, 0, 0);
    placeMesh(body, round, bodyMat, .18, -.01, 0, .61, .13, .36);
    for (const side of [-1, 1]) {
      // Eyes on low turrets, and behind each the round opening of a spiracle with its raised rim.
      const y = backAt(.37, side * .15);
      placeMesh(body, round, turretMat, .37, y + .04, side * .15, .085, .09, .075);
      placeMesh(body, round, eyeMat, .385, y + .118, side * .155, .05, .042, .042);
      placeMesh(body, round, pupilMat, .39, y + .13, side * .178, .03, .012, .018);
      const back = backAt(.23, side * .17);
      placeMesh(body, ring, turretMat, .23, back + .02, side * .17, .045, .03, .036);
      placeMesh(body, round, holeMat, .23, back + .024, side * .17, .034, .008, .026);
    }
    const whip = new THREE.Group();
    whip.position.set(-.54, -.025, 0);
    body.add(whip);
    placeMesh(whip, tail, stripes, 0, 0, 0);
    // The venomous spine lies along the tail a third of the way down, pointing back.
    const barb = placeMesh(whip, spine, spineMat, -.42, .045, .035, .13, .018, .018);
    barb.rotation.set(0, -.12, .14);
    const phase = i * 1.9 + random();
    let sink = 0, bank = 0, wasBuried = false;
    const ray = { node, whip, phase, stroke };
    // Each frame: the tail follows the beat, the body banks into the turn, and a ray at rest on the
    // sand works itself in until only the eyes and the spiracles show; leaving, it lifts a cloud.
    ray.animate = (delta, actor, puff) => {
      whip.rotation.y = (.08 + .18 * stroke.y) * Math.sin(stroke.x + phase) + stroke.z * .5;
      const stay = actor?.activity;
      const resting = Boolean(stay?.until && (stay.kind === 'bury' || stay.kind === 'rest'));
      sink = THREE.MathUtils.damp(sink, resting ? 1 : 0, resting ? 1.1 : 2.2, delta);
      bank = THREE.MathUtils.damp(bank, -stroke.z * .55 * (1 - sink), 4, delta);
      const level = THREE.MathUtils.smoothstep(sink, 0, 1);
      // On the sand the disc lies level, whatever pitch and roll the swimming body above it has:
      // the body undoes the node's tilt, keeping only its heading, as it settles.
      yaw.setFromAxisAngle(UP, node.rotation.y);
      tilt.copy(yaw).invert().multiply(node.quaternion).invert();
      body.quaternion.identity().slerp(tilt, level).multiply(banked.setFromAxisAngle(FORWARD, bank));
      const { x, y, z } = node.position, scale = node.scale.y || 1;
      // Bring the plane a tenth above the disc's middle down to the sand, straight down in the tank.
      const drop = Math.max(0, y - floorAt(x, z) + .1 * scale) * level;
      body.position.set(0, -drop, 0).applyQuaternion(inverse.copy(node.quaternion).invert()).divideScalar(scale);
      buried.value = THREE.MathUtils.smoothstep(sink, .6, 1);
      if (wasBuried && !resting && sink > .5) {
        // Taking off, the ray throws up sand from under its whole disc.
        for (let k = 0; k < 5; k++) {
          const angle = k / 5 * Math.PI * 2 + phase;
          puff?.(x + Math.cos(angle) * .7 * scale, z + Math.sin(angle) * .9 * scale, (1.2 + .3 * (k % 2)) * scale);
        }
      }
      wasBuried = resting;
    };
    return ray;
  });
}
