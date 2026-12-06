import * as THREE from '../../node_modules/three/build/three.module.js';

// Showers in the humid land habitats. The vivarium is misted with a slow cloud of fine droplets, the
// paludarium and the rainforest get rain streaks, and drops ripple the paludarium water. The drops move
// on the GPU; only the ripples are placed from JavaScript.
export const RAIN_HABITATS = Object.freeze({
  vivarium: { kind: 'mist', color: '#e9f6f0', count: { eco: 380, balanced: 650, high: 950 } },
  paludarium: { kind: 'rain', color: '#d2e4ec', count: { eco: 520, balanced: 900, high: 1400 } },
  rainforest: { kind: 'rain', color: '#d5e6dc', count: { eco: 600, balanced: 1050, high: 1600 } },
});

// When showers fall, in seconds of the habitat's own clock: the first after `first`, then one every
// `period`, each a little longer or shorter than `length`.
export const SHOWER_PLANS = Object.freeze({
  occasional: { first: 40, period: 210, length: 38 },
  frequent: { first: 18, period: 105, length: 52 },
});
const RAMP = 6;

const fraction = (value) => value - Math.floor(value);
const smooth = (value, from, to) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

// Strength of the shower from 0 to 1. It eases in and out over a few seconds and breathes in gusts.
export function showerLevel(time, mode) {
  const plan = SHOWER_PLANS[mode];
  if (!plan || !Number.isFinite(time) || time < plan.first) return 0;
  const since = time - plan.first;
  const index = Math.floor(since / plan.period);
  const cycle = since - index * plan.period;
  const length = plan.length * (.8 + .4 * fraction(Math.sin(index * 12.9898 + 4.1) * 43758.5453));
  if (cycle >= length) return 0;
  const envelope = smooth(cycle, 0, RAMP) * (1 - smooth(cycle, length - RAMP, length));
  return envelope * (.84 + .16 * Math.sin(cycle * .7 + index * 1.9));
}

function rainMaterial(color, mist) {
  const uniforms = { rainTime: { value: 0 }, rainLevel: { value: 0 }, rainLight: { value: 1 }, rainColor: { value: new THREE.Color(color) },
    rainScale: { value: 400 } };
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, fog: false,
    vertexShader: /* glsl */`
      uniform float rainTime, rainLevel, rainScale;
      attribute vec4 drop;
      attribute float tip;
      varying float rainFade;
      void main() {
        // drop: x, z, phase, speed. Every drop loops through the same column, so a shower
        // never needs new geometry and stopping only fades it out.
        float span = 10.5;
        float fall = mod(drop.z * 3.1 + rainTime * drop.w + drop.z * span, span);
        float y = span - fall - 1.2;
        vec3 p = vec3(drop.x + ${mist ? '.35 * sin(rainTime * .4 + drop.z * 7.)' : '-.18 * (span - fall)'}, y, position.z);
        ${mist ? '' : 'p.y -= tip * (.26 + .05 * drop.w); p.x += tip * .045;'}
        vec4 view = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * view;
        ${mist ? 'gl_PointSize = rainScale * (.035 + .02 * fract(drop.z * 13.)) / max(.5, -view.z);' : ''}
        // Fade near the ground and in the visible sky band, and with the level of the shower.
        rainFade = rainLevel * smoothstep(-1.2, .2, y) * (1. - smoothstep(7.5, 9.3, y))
          * step(fract(drop.z * 17.3 + drop.x * .13), rainLevel * 1.15);
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 rainColor;
      uniform float rainLight;
      varying float rainFade;
      void main() {
        ${mist ? `vec2 c = gl_PointCoord - .5;
          float alpha = (1. - smoothstep(.12, .5, length(c))) * .5;` : 'float alpha = .42;'}
        gl_FragColor = vec4(rainColor * rainLight, alpha * rainFade);
        #include <colorspace_fragment>
      }`,
  });
  return { material, uniforms };
}

export function makeHabitatRain(scene, resources, { habitat, quality = 'balanced', visibleWidth, channelZ, waterLevel, random = Math.random }) {
  const spec = RAIN_HABITATS[habitat];
  if (!spec) return null;
  const mist = spec.kind === 'mist';
  const count = spec.count[quality] ?? spec.count.balanced;
  const drops = [];
  const tips = [];
  const positions = [];
  for (let index = 0; index < count; index++) {
    const z = -10 + random() * 17;
    const x = (random() * 2 - 1) * visibleWidth(z) * 1.05;
    const phase = random();
    const speed = mist ? .45 + random() * .35 : 7.5 + random() * 3.5;
    for (const tip of mist ? [0] : [0, 1]) {
      drops.push(x, phase, phase, speed);
      tips.push(tip);
      positions.push(0, 0, z);
    }
  }
  const geometry = resources.keep(new THREE.BufferGeometry());
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('drop', new THREE.Float32BufferAttribute(drops, 4));
  geometry.setAttribute('tip', new THREE.Float32BufferAttribute(tips, 1));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 4, -2), 40);
  const { material, uniforms } = rainMaterial(spec.color, mist);
  resources.keep(material);
  const streaks = mist ? new THREE.Points(geometry, material) : new THREE.LineSegments(geometry, material);
  streaks.frustumCulled = false;
  streaks.renderOrder = 3;
  scene.add(streaks);

  // Rings spreading where drops hit the paludarium water.
  let rings = null;
  const ringState = [];
  if (habitat === 'paludarium' && typeof channelZ === 'function') {
    const ringGeometry = resources.keep(new THREE.RingGeometry(.86, 1, 24).rotateX(-Math.PI / 2));
    const ringMaterial = resources.keep(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, fog: false }));
    const total = quality === 'eco' ? 14 : quality === 'high' ? 36 : 24;
    rings = new THREE.InstancedMesh(ringGeometry, ringMaterial, total);
    rings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    rings.frustumCulled = false;
    rings.renderOrder = 2;
    for (let index = 0; index < total; index++) {
      ringState.push({ x: 0, z: 0, at: -Infinity });
      rings.setColorAt(index, new THREE.Color(0, 0, 0));
    }
    scene.add(rings);
  }
  const pose = new THREE.Object3D();
  const tint = new THREE.Color();
  let nextRing = 0;
  let owed = 0;
  let now = 0;

  // A ring where an animal breaks the water: a swimmer surfacing, a wader's step, a frog's dive.
  function ring(x, z, size = .25) {
    if (!rings) return;
    const slot = ringState[nextRing];
    nextRing = (nextRing + 1) % ringState.length;
    Object.assign(slot, { x, z, at: now, size });
  }

  // `level` is the shower strength and `light` the daylight, both from 0 to 1.
  function update(time, delta, level, light) {
    now = time;
    uniforms.rainTime.value = time;
    uniforms.rainLevel.value = level;
    uniforms.rainLight.value = .35 + .65 * light;
    streaks.visible = level > .005;
    if (!rings) return;
    owed += Math.max(0, delta) * level * (quality === 'eco' ? 7 : 12);
    while (owed >= 1) {
      owed -= 1;
      const slot = ringState[nextRing];
      nextRing = (nextRing + 1) % ringState.length;
      const x = (random() * 2 - 1) * visibleWidth(0) * .92;
      Object.assign(slot, { x, z: channelZ(x) + (random() * 2 - 1) * 2.1, at: time, size: .16 + random() * .14 });
    }
    ringState.forEach((slot, index) => {
      const age = time - slot.at;
      const visible = age >= 0 && age < .9;
      const radius = visible ? .03 + (slot.size ?? .2) * age / .9 : 0;
      pose.position.set(slot.x, waterLevel + .012, slot.z);
      pose.scale.setScalar(Math.max(.0001, radius));
      pose.updateMatrix();
      rings.setMatrixAt(index, pose.matrix);
      rings.setColorAt(index, tint.setScalar(visible ? .32 * (1 - age / .9) * (.35 + .65 * light) : 0));
    });
    rings.instanceMatrix.needsUpdate = true;
    rings.instanceColor.needsUpdate = true;
  }

  function resize(pixelsHigh) { uniforms.rainScale.value = pixelsHigh; }

  return { update, resize, mist, ring };
}
