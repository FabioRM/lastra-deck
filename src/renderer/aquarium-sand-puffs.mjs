import * as THREE from '../../node_modules/three/build/three.module.js';

// Little clouds stirred up from the bed (a corydoras rooting, a ray settling, a sea cucumber
// ploughing) or squirted into the water (an octopus's ink). Each grows, drifts with the current
// and fades within a second or two; the light of the tank tints them.
const SLOTS = 28;
// Marks left on the sand: paired prints behind crabs and shrimps that walk, a soft furrow behind snails.
const MARKS = 72;
const MARK_LIFE = 9;
const SNAPS = 4;
const SNAP_LIFE = 1.1;

function markMaterial(color) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: { markColor: { value: new THREE.Color(color) } },
    vertexShader: /* glsl */`
      varying vec2 markUv;
      varying vec2 markState;
      void main() {
        markUv = uv;
        markState = vec2(instanceColor.r, instanceColor.g);
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 markColor;
      varying vec2 markUv;
      varying vec2 markState;
      void main() {
        vec2 p = markUv - .5;
        // Two small dots side by side for feet; a soft trough for a snail; a little coil of sifted sand
        // behind a sea cucumber.
        float mask = markState.y < .25
          ? max(1. - smoothstep(.06, .14, length(p - vec2(0., .22))), 1. - smoothstep(.06, .14, length(p + vec2(0., .22))))
          : markState.y < .75
            ? (1. - smoothstep(.2, .45, abs(fract(length(p) * 9. - atan(p.y, p.x) / 6.2832) - .5))) * (1. - smoothstep(.3, .46, length(p)))
            : (1. - smoothstep(.18, .48, abs(p.y))) * (1. - smoothstep(.3, .5, abs(p.x)));
        if (mask * markState.x < .004) discard;
        gl_FragColor = vec4(markColor, mask * markState.x * .42);
        #include <colorspace_fragment>
      }`,
  });
}

function cloudTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ink = canvas.getContext('2d');
  const gradient = ink.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255,255,255,.9)');
  gradient.addColorStop(.45, 'rgba(255,255,255,.45)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ink.fillStyle = gradient;
  ink.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// A thin bright rim around a clear middle: a bubble seen in water.
function ringTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ink = canvas.getContext('2d');
  const gradient = ink.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255,255,255,.12)');
  gradient.addColorStop(.62, 'rgba(255,255,255,.2)');
  gradient.addColorStop(.82, 'rgba(255,255,255,.95)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ink.fillStyle = gradient;
  ink.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function makeSandPuffs(scene, resources, floorAt, { sand = '#d8c7a1', current = .74 } = {}) {
  const map = typeof document === 'undefined' ? null : resources.keep(cloudTexture());
  const slots = Array.from({ length: SLOTS }, () => {
    const material = resources.keep(new THREE.SpriteMaterial({ map, color: sand, transparent: true, depthWrite: false, opacity: 0 }));
    const sprite = new THREE.Sprite(material);
    sprite.visible = false;
    sprite.renderOrder = 12;
    scene.add(sprite);
    return { sprite, age: Infinity, life: 1, size: 1, x: 0, y: 0, z: 0, colour: new THREE.Color(sand), drift: 0 };
  });
  const base = new THREE.Color(sand);
  let next = 0;
  const marks = new THREE.InstancedMesh(resources.keep(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)),
    resources.keep(markMaterial(new THREE.Color(sand).multiplyScalar(.45))), MARKS);
  marks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  marks.frustumCulled = false;
  marks.renderOrder = 2;
  const pose = new THREE.Object3D(), fade = new THREE.Color();
  const markSlots = Array.from({ length: MARKS }, (_, index) => {
    pose.scale.setScalar(0);
    pose.updateMatrix();
    marks.setMatrixAt(index, pose.matrix);
    marks.setColorAt(index, fade.setRGB(0, 0, 0));
    return { age: Infinity, kind: 0 };
  });
  scene.add(marks);
  let nextMark = 0;
  // The crack of a pistol shrimp's claw: a bubble that swells and collapses, a flash of light as it
  // does, and a few small bubbles that rise from where it burst.
  const ring = typeof document === 'undefined' ? null : resources.keep(ringTexture());
  const snaps = Array.from({ length: SNAPS }, () => {
    const bubble = new THREE.Sprite(resources.keep(new THREE.SpriteMaterial({ map: ring, color: '#eafcff', transparent: true,
      depthWrite: false, opacity: 0 })));
    const flash = new THREE.Sprite(resources.keep(new THREE.SpriteMaterial({ map, color: '#d8f4ff', transparent: true,
      depthWrite: false, opacity: 0, blending: THREE.AdditiveBlending })));
    for (const sprite of [bubble, flash]) {
      sprite.visible = false;
      sprite.renderOrder = 13;
      scene.add(sprite);
    }
    return { bubble, flash, age: Infinity, size: 1, x: 0, y: 0, z: 0 };
  });
  let nextSnap = 0;

  // A print or a furrow segment at a point on the bed, turned the way the animal goes.
  function mark(x, z, yaw, kind = 'print', size = 1) {
    const index = nextMark;
    nextMark = (nextMark + 1) % MARKS;
    pose.position.set(x, floorAt(x, z) + .012, z);
    pose.rotation.set(0, -yaw, 0);
    const furrow = kind === 'furrow', cast = kind === 'cast';
    pose.scale.set((furrow ? .26 : cast ? .22 : .16) * size, 1, (furrow ? .16 : cast ? .22 : .2) * size);
    pose.updateMatrix();
    marks.setMatrixAt(index, pose.matrix);
    marks.instanceMatrix.needsUpdate = true;
    Object.assign(markSlots[index], { age: 0, kind: furrow ? 1 : cast ? .5 : 0 });
  }

  // `y` defaults to just above the bed; ink passes its own height and colour.
  function puff(x, z, size = 1, colour, y) {
    const slot = slots[next];
    next = (next + 1) % SLOTS;
    Object.assign(slot, { age: 0, life: colour ? 2.4 : 1.3 + size * .3, size, x, z, y: y ?? floorAt(x, z) + .12 * size,
      drift: (Math.random() - .5) * .3 });
    slot.colour.set(colour ?? base);
    slot.dark = Boolean(colour);
  }

  function snap(x, y, z, size = 1) {
    const slot = snaps[nextSnap];
    nextSnap = (nextSnap + 1) % SNAPS;
    Object.assign(slot, { age: 0, size, x, y, z });
  }

  function updateSnaps(delta) {
    for (const slot of snaps) {
      const { bubble, flash } = slot;
      if (slot.age > SNAP_LIFE) {
        bubble.visible = flash.visible = false;
        continue;
      }
      slot.age += delta;
      const age = slot.age, size = slot.size;
      // The bubble swells for a tenth of a second and collapses; what is left rises as small bubbles.
      const swell = age < .1 ? THREE.MathUtils.smoothstep(age, 0, .1) : Math.max(.18, 1 - (age - .1) / .05);
      const rise = Math.max(0, age - .15);
      bubble.visible = age < SNAP_LIFE;
      bubble.scale.setScalar(.26 * size * swell);
      bubble.position.set(slot.x + current * .2 * rise, slot.y + rise * .55 * size, slot.z);
      bubble.material.opacity = age < .15 ? .85 : .6 * (1 - rise / (SNAP_LIFE - .15));
      // The flash comes as the bubble collapses and is gone within a tenth of a second.
      const glow = Math.max(0, 1 - Math.abs(age - .12) / .05);
      flash.visible = glow > 0;
      flash.scale.setScalar(.7 * size * (.6 + .4 * glow));
      flash.position.set(slot.x, slot.y, slot.z);
      flash.material.opacity = glow;
    }
  }

  function update(delta, light = 1) {
    updateSnaps(delta);
    markSlots.forEach((slot, index) => {
      if (slot.age > MARK_LIFE + 1) return;
      slot.age += delta;
      const strength = slot.age < MARK_LIFE ? 1 - THREE.MathUtils.smoothstep(slot.age, MARK_LIFE * .5, MARK_LIFE) : 0;
      marks.setColorAt(index, fade.setRGB(strength, slot.kind, 0));
    });
    marks.instanceColor.needsUpdate = true;
    for (const slot of slots) {
      if (slot.age >= slot.life) {
        slot.sprite.visible = false;
        continue;
      }
      slot.age += delta;
      const t = Math.min(1, slot.age / slot.life);
      const { sprite } = slot;
      sprite.visible = t < 1;
      const spread = slot.size * (.35 + Math.sqrt(t) * (slot.dark ? 1.3 : .9));
      sprite.scale.set(spread * 1.4, spread, 1);
      sprite.position.set(slot.x + current * .35 * slot.age + slot.drift * t, slot.y + t * (slot.dark ? .25 : .4) * slot.size, slot.z);
      sprite.material.opacity = (slot.dark ? .8 : .42) * (1 - t) * Math.min(1, slot.age * 8);
      sprite.material.color.copy(slot.colour).multiplyScalar(slot.dark ? 1 : .25 + .75 * light);
    }
  }

  return { puff, mark, snap, update };
}
