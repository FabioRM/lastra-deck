import * as THREE from '../../node_modules/three/build/three.module.js';

// Little clouds stirred up from the bed (a corydoras rooting, a ray settling, a sea cucumber
// ploughing) or squirted into the water (an octopus's ink). Each grows, drifts with the current
// and fades within a second or two; the light of the tank tints them.
const SLOTS = 28;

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

  // `y` defaults to just above the bed; ink passes its own height and colour.
  function puff(x, z, size = 1, colour, y) {
    const slot = slots[next];
    next = (next + 1) % SLOTS;
    Object.assign(slot, { age: 0, life: colour ? 2.4 : 1.3 + size * .3, size, x, z, y: y ?? floorAt(x, z) + .12 * size,
      drift: (Math.random() - .5) * .3 });
    slot.colour.set(colour ?? base);
    slot.dark = Boolean(colour);
  }

  function update(delta, light = 1) {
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

  return { puff, update };
}
