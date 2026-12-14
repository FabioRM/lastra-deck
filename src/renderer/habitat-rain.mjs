import * as THREE from '../../node_modules/three/build/three.module.js';

// Showers in the humid land habitats. The vivarium is misted with a slow cloud of fine droplets, the
// paludarium and the rainforest get rain streaks, and drops ripple the paludarium water. The alien planet
// has its own weather on the same schedule: by day a storm of glittering crystal dust blows across the
// plain and veils the light, by night meteors streak across the sky and flash on the scene. The drops
// and the dust move on the GPU; only the ripples and the few meteors are placed from JavaScript.
export const RAIN_HABITATS = Object.freeze({
  alien: { kind: 'dust', color: '#e6d6ff', count: { eco: 420, balanced: 720, high: 1050 } },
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

function rainMaterial(color, kind, width = 20) {
  const mist = kind === 'mist', dust = kind === 'dust', points = mist || dust;
  const uniforms = { rainTime: { value: 0 }, rainLevel: { value: 0 }, rainLight: { value: 1 }, rainColor: { value: new THREE.Color(color) },
    rainScale: { value: 400 }, dustWidth: { value: width } };
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, fog: false,
    vertexShader: /* glsl */`
      uniform float rainTime, rainLevel, rainScale, dustWidth;
      attribute vec4 drop;
      attribute float tip;
      varying float rainFade;
      void main() {
        // drop: x, z, phase, speed. Every drop loops through the same column, so a shower
        // never needs new geometry and stopping only fades it out.
        float span = 10.5;
        ${dust ? `
        // Crystal dust blows across the plain in a low, rolling band and wraps round the panorama.
        float x = mod(drop.x + rainTime * drop.w + dustWidth, 2. * dustWidth) - dustWidth;
        float y = .15 + fract(drop.z * 7.31) * fract(drop.z * 3.7 + .4) * 4.6 + .35 * sin(rainTime * 1.3 + drop.z * 9.);
        vec3 p = vec3(x, y, position.z + .4 * sin(rainTime * .7 + drop.z * 5.));` : `
        float fall = mod(drop.z * 3.1 + rainTime * drop.w + drop.z * span, span);
        float y = span - fall - 1.2;
        vec3 p = vec3(drop.x + ${mist ? '.35 * sin(rainTime * .4 + drop.z * 7.)' : '-.18 * (span - fall)'}, y, position.z);`}
        ${points ? '' : 'p.y -= tip * (.26 + .05 * drop.w); p.x += tip * .045;'}
        vec4 view = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * view;
        ${points ? `gl_PointSize = rainScale * (${dust ? '.03 + .022' : '.035 + .02'} * fract(drop.z * 13.)) / max(.5, -view.z);` : ''}
        // Fade near the ground and in the visible sky band, and with the level of the shower.
        rainFade = rainLevel * smoothstep(-1.2, .2, y) * (1. - smoothstep(7.5, 9.3, y))
          * step(fract(drop.z * 17.3 + drop.x * .13), rainLevel * 1.15)
          ${dust ? '* (.35 + .65 * pow(.5 + .5 * sin(rainTime * 6.3 + drop.z * 41.), 6.))' : ''};
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 rainColor;
      uniform float rainLight;
      varying float rainFade;
      void main() {
        ${points ? `vec2 c = gl_PointCoord - .5;
          float alpha = (1. - smoothstep(.12, .5, length(c))) * ${dust ? '.75' : '.5'};` : 'float alpha = .42;'}
        gl_FragColor = vec4(rainColor * rainLight, alpha * rainFade);
        #include <colorspace_fragment>
      }`,
  });
  return { material, uniforms };
}

export function makeHabitatRain(scene, resources, { habitat, quality = 'balanced', visibleWidth, channelZ, waterLevel, random = Math.random }) {
  const spec = RAIN_HABITATS[habitat];
  if (!spec) return null;
  const mist = spec.kind === 'mist', dust = spec.kind === 'dust';
  const count = spec.count[quality] ?? spec.count.balanced;
  const width = visibleWidth(-4) * 1.15;
  const drops = [];
  const tips = [];
  const positions = [];
  for (let index = 0; index < count; index++) {
    const z = -10 + random() * 17;
    const x = (random() * 2 - 1) * visibleWidth(z) * 1.05;
    const phase = random();
    const speed = dust ? 2.6 + random() * 2.2 : mist ? .45 + random() * .35 : 7.5 + random() * 3.5;
    for (const tip of mist || dust ? [0] : [0, 1]) {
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
  const { material, uniforms } = rainMaterial(spec.color, spec.kind, width);
  resources.keep(material);
  const streaks = mist || dust ? new THREE.Points(geometry, material) : new THREE.LineSegments(geometry, material);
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

  // Meteors over the alien plain at night: a few bright heads with fading tails high in the sky, each
  // on its own beat, more often as the shower builds. Their light flashes on the scene below.
  let meteors = null, flash = 0;
  const meteorState = [];
  if (dust) {
    const total = quality === 'eco' ? 5 : quality === 'high' ? 10 : 7;
    const meteorGeometry = resources.keep(new THREE.BufferGeometry());
    // Each meteor is a thin quad: wide and bright at the head, narrowing to nothing along its tail.
    meteorGeometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(total * 12), 3));
    meteorGeometry.setAttribute('meteorGlow', new THREE.Float32BufferAttribute(new Float32Array(total * 4), 1));
    const quads = [];
    for (let index = 0; index < total; index++) { const v = index * 4; quads.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); }
    meteorGeometry.setIndex(quads);
    const meteorMaterial = resources.keep(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute float meteorGlow; varying float glow; void main() { glow = meteorGlow; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying float glow; void main() { gl_FragColor = vec4(vec3(1., .93, .84) * glow, glow); }',
    }));
    meteorMaterial.side = THREE.DoubleSide;
    meteors = new THREE.Mesh(meteorGeometry, meteorMaterial);
    meteors.frustumCulled = false;
    meteors.renderOrder = 1;
    scene.add(meteors);
    const far = -72, span = visibleWidth(far) * .9;
    for (let index = 0; index < total; index++) {
      meteorState.push({ x: (random() * 2 - 1) * span, y: 17 + random() * 7, z: far - random() * 8,
        dx: -(.55 + random() * .3), dy: -(.38 + random() * .22), length: 8 + random() * 8,
        period: 4 + random() * 7, offset: random() * 11, duration: .55 + random() * .5 });
    }
  }
  function updateMeteors(time, level) {
    if (!meteors) return;
    const position = meteors.geometry.attributes.position, glow = meteors.geometry.attributes.meteorGlow;
    flash = 0;
    meteorState.forEach((m, index) => {
      // A busier sky as the shower builds: the beat shortens and fainter meteors are left out.
      const period = m.period * (1.6 - .9 * level);
      const cycle = (time + m.offset) % period;
      const t = cycle / m.duration;
      const shown = level > .05 && t < 1 && (index / meteorState.length) < level * 1.2;
      const bright = shown ? Math.sin(Math.PI * Math.min(1, t)) * level : 0;
      const travel = (m.length * 2.2) * Math.min(1, t);
      const hx = m.x + m.dx * travel, hy = m.y + m.dy * travel;
      const tail = m.length * (.35 + .65 * Math.min(1, t * 1.8));
      const norm = Math.hypot(m.dx, m.dy), px = -m.dy / norm * .16, py = m.dx / norm * .16;
      const v = index * 4;
      position.setXYZ(v, hx + px, hy + py, m.z);
      position.setXYZ(v + 1, hx - px, hy - py, m.z);
      position.setXYZ(v + 2, hx - m.dx * tail + px * .1, hy - m.dy * tail + py * .1, m.z);
      position.setXYZ(v + 3, hx - m.dx * tail - px * .1, hy - m.dy * tail - py * .1, m.z);
      glow.setX(v, bright); glow.setX(v + 1, bright);
      glow.setX(v + 2, 0); glow.setX(v + 3, 0);
      flash = Math.max(flash, bright);
    });
    position.needsUpdate = true;
    glow.needsUpdate = true;
    meteors.visible = flash > 0;
  }

  // `level` is the shower strength and `light` the daylight, both from 0 to 1.
  function update(time, delta, level, light) {
    now = time;
    uniforms.rainTime.value = time;
    // On the alien planet the same schedule brings dust by day and meteors by night.
    const night = dust ? 1 - Math.min(1, light * 1.6) : 0;
    updateMeteors(time, level * night);
    if (dust) level *= 1 - night;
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

  // What the weather does to the scene: dust veils the light and sends animals to cover but wets nothing;
  // rain and mist wet the surfaces too. `flash` is the light of the brightest meteor at this moment.
  function effect(level, light) {
    const night = dust ? 1 - Math.min(1, light * 1.6) : 0;
    const veil = dust ? level * (1 - night) : level;
    return { veil, wet: dust ? 0 : level, flash: dust ? flash : 0 };
  }

  return { update, resize, mist, dust, ring, effect };
}
