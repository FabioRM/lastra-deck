import * as THREE from '../../node_modules/three/build/three.module.js';
import { paludariumChannel } from './habitat-paludarium.mjs';

// The paludarium's water runs along the channel. Stones, roots and the logs of a dam that break the
// surface split the current, which bends round them and squeezes through the gaps between them. The
// field is baked into a small texture that the water surface uses to carry its streaks downstream.
const SIZE_X = 256, SIZE_Z = 64, SPEED = .30;

export function creekFlow(uniforms, { left, right, back, front, level }) {
  const data = new Uint8Array(SIZE_X * SIZE_Z * 4);
  const texture = new THREE.DataTexture(data, SIZE_X, SIZE_Z, THREE.RGBAFormat);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  uniforms.creekFlow = { value: texture };
  uniforms.creekFlowUV = { value: new THREE.Vector4(1 / (right - left), 1 / (front - back), -left / (right - left), -back / (front - back)) };
  const box = new THREE.Box3(), matrix = new THREE.Matrix4(), point = new THREE.Vector3();

  // Anything that pierces the surface within reach of it, as a set of circles on the water plane.
  function emergent(meshes) {
    const circles = [], seen = new Set();
    const add = (x, z, r) => {
      if (z < back - 1 || z > front + 1 || x < left - 1 || x > right + 1) return;
      const key = Math.round(x / .15) + ',' + Math.round(z / .15) + ',' + Math.round(r * 10);
      if (!seen.has(key)) { seen.add(key); circles.push([x, z, r]); }
    };
    const sample = (mesh, transform) => {
      const position = mesh.geometry.attributes.position;
      const step = Math.max(1, Math.floor(position.count / 400));
      for (let v = 0; v < position.count; v += step) {
        point.fromBufferAttribute(position, v).applyMatrix4(transform);
        if (Math.abs(point.y - level) < .09) add(point.x, point.z, .16);
      }
    };
    for (const mesh of meshes) {
      mesh.updateWorldMatrix(true, false);
      if (mesh.isInstancedMesh) {
        mesh.geometry.computeBoundingBox();
        for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, matrix);
          matrix.premultiply(mesh.matrixWorld);
          box.copy(mesh.geometry.boundingBox).applyMatrix4(matrix);
          if (box.min.y > level || box.max.y < level) continue;
          const sx = box.max.x - box.min.x, sz = box.max.z - box.min.z;
          // Long pieces (logs, roots) break the surface along their length; compact ones are one circle.
          if (Math.max(sx, sz) > 2.2 * Math.min(sx, sz) + .3) sample(mesh, matrix);
          else add((box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2, Math.max(sx, sz) * .42);
        }
      } else sample(mesh, mesh.matrixWorld);
    }
    return circles;
  }

  function bake(meshes, nodes = []) {
    const all = [...meshes];
    for (const node of nodes) node.traverse((child) => { if (child.isInstancedMesh) all.push(child); });
    const circles = emergent(all);
    const springs = nodes.filter((node) => node.name === 'spring').map((node) => [node.position.x, node.position.z, 2.2 * node.scale.x]);
    for (let j = 0; j < SIZE_Z; j++) {
      const z = back + (j + .5) / SIZE_Z * (front - back);
      for (let i = 0; i < SIZE_X; i++) {
        const x = left + (i + .5) / SIZE_X * (right - left);
        // Downstream along the channel, slower away from its line and in the shallows near the glass.
        const slope = (paludariumChannel(x + .5) - paludariumChannel(x - .5));
        const length = Math.hypot(1, slope), ux = 1 / length, uz = slope / length;
        const along = Math.exp(-(((z - paludariumChannel(x) - 1.2) / 4.5) ** 2));
        let vx = ux * (.35 + .65 * along), vz = uz * (.35 + .65 * along), blocked = false;
        for (const [cx, cz, r] of circles) {
          const dx = x - cx, dz = z - cz, d2 = dx * dx + dz * dz;
          if (d2 > 36 * r * r) continue;
          if (d2 < r * r) { blocked = true; break; }
          // Flow past a cylinder: the stream parts in front of it, speeds up at its sides and rejoins behind.
          const px = dx * ux + dz * uz, pz = -dx * uz + dz * ux, r4 = d2 * d2, k = r * r / r4;
          const fx = -k * (px * px - pz * pz), fz = -k * 2 * px * pz;
          vx += (fx * ux - fz * uz) * (.35 + .65 * along);
          vz += (fx * uz + fz * ux) * (.35 + .65 * along);
        }
        for (const [sx, sz, reach] of springs) {
          const dx = x - sx, dz = z - sz, d = Math.hypot(dx, dz);
          if (d < reach && d > .05) { const push = (1 - d / reach) ** 2 * 1.4; vx += push * dx / d; vz += push * dz / d; }
        }
        if (blocked) vx = vz = 0;
        const speed = Math.hypot(vx, vz), clampTo = Math.min(1, 1.6 / Math.max(speed, 1e-6));
        const index = (j * SIZE_X + i) * 4;
        data[index] = Math.round(127.5 + 127 * THREE.MathUtils.clamp(vx * clampTo / 1.6, -1, 1));
        data[index + 1] = Math.round(127.5 + 127 * THREE.MathUtils.clamp(vz * clampTo / 1.6, -1, 1));
        data[index + 2] = blocked ? 0 : 255;
        data[index + 3] = 255;
      }
    }
    texture.needsUpdate = true;
  }
  return { bake, speed: SPEED };
}

// Streaks carried by the baked field, cross-faded over two phases so that they never stretch out.
export const CREEK_FLOW_GLSL = `
  uniform sampler2D creekFlow; uniform vec4 creekFlowUV;
  float creekHash(vec2 q) { return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453); }
  float creekNoise(vec2 q) {
    vec2 i=floor(q), f=fract(q); f=f*f*(3.-2.*f);
    return mix(mix(creekHash(i),creekHash(i+vec2(1.,0.)),f.x),mix(creekHash(i+vec2(0.,1.)),creekHash(i+1.),f.x),f.y);
  }
  // Returns the streak pattern in .x and the local current speed in .y.
  vec2 creekStreaks(vec2 p, float time) {
    vec4 sampleFlow=texture2D(creekFlow,p*creekFlowUV.xy+creekFlowUV.zw);
    vec2 flow=(sampleFlow.rg*2.-1.)*1.6*${SPEED.toFixed(2)};
    float t=time*.42, a=fract(t), b=fract(t+.5);
    float wa=1.-abs(2.*a-1.), wb=1.-abs(2.*b-1.);
    vec2 stretch=vec2(.9,3.4);
    float sa=creekNoise((p-flow*a*2.4)*stretch)+.5*creekNoise((p-flow*a*2.4)*stretch*2.3+3.1);
    float sb=creekNoise((p-flow*b*2.4+vec2(.37,.71))*stretch)+.5*creekNoise((p-flow*b*2.4)*stretch*2.3+7.7);
    float streak=(sa*wa+sb*wb)/(wa+wb)/1.5;
    return vec2(smoothstep(.62,.92,streak)*sampleFlow.b, length(flow));
  }`;

// Fine motes suspended in the water drift with the same current, so the section through the glass
// shows which way the water runs and how it bends round stones, roots and the dam.
export function creekMotes(scene, resources, uniforms, { left, right, back, front, level, floorAt, quality, random }) {
  const count = quality === 'eco' ? 320 : quality === 'high' ? 960 : 640;
  const base = [], seeds = [];
  for (let i = 0; i < count; i++) {
    const x = left * .55 + random() * (right - left) * .55, z = back + random() * (front - back);
    const floor = floorAt(x, z);
    if (floor > level - .12) { i--; continue; }
    base.push(x, floor + .05 + random() * (level - floor - .12), z);
    seeds.push(random(), random());
  }
  const geometry = resources.keep(new THREE.BufferGeometry());
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(base, 3));
  geometry.setAttribute('moteSeed', new THREE.Float32BufferAttribute(seeds, 2));
  const material = resources.keep(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms,
    vertexShader: `
      uniform sampler2D creekFlow; uniform vec4 creekFlowUV; uniform float habitatTime, habitatWaterLevel;
      attribute vec2 moteSeed; varying float moteAlpha;
      void main() {
        float age=fract(habitatTime*.07+moteSeed.x);
        vec4 sampleFlow=texture2D(creekFlow,position.xz*creekFlowUV.xy+creekFlowUV.zw);
        vec2 flow=(sampleFlow.rg*2.-1.)*1.6*${SPEED.toFixed(2)};
        vec3 p=position;
        p.xz+=flow*age*14.;
        p.y+=.04*sin(habitatTime*.9+moteSeed.y*6.28);
        moteAlpha=sin(3.14159*age)*sampleFlow.b*step(p.y,habitatWaterLevel-.02);
        vec4 view=viewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*view;
        gl_PointSize=clamp(26./-view.z,1.,4.);
      }`,
    fragmentShader: `
      uniform float habitatDay, habitatExposure; varying float moteAlpha;
      void main() {
        vec2 c=gl_PointCoord-.5;
        float round=1.-smoothstep(.2,.5,length(c));
        gl_FragColor=vec4(vec3(.74,.84,.70)*(.25+.75*habitatDay)*habitatExposure,moteAlpha*round*.65);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  const motes = new THREE.Points(geometry, material);
  motes.frustumCulled = false;
  motes.renderOrder = 1;
  scene.add(motes);
  return motes;
}
