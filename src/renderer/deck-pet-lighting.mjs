import * as THREE from '../../node_modules/three/build/three.module.js';

// Light for the pet scene: where the sun or moon stands at each phase of the day, a soft shadow map,
// a sky to reflect, and a map of where the scenery crowds the sky for ambient occlusion.
//
// The sky draws its sun and moon on the left, so the light comes from that side all day: high in the
// morning and afternoon, low and warm at dawn and dusk, and a cool moon from above at night. Coming from
// the side rather than from behind the camera, it lays the shadows out on the ground beside each object.
export const SUN_PATHS = Object.freeze({
  day: { position: [-5.6, 5.8, 3.2], color: '#fff1e3' },
  dawn: { position: [-7, 2.5, 2.4], color: '#ffc59e' },
  dusk: { position: [-7, 2.2, 2.1], color: '#ffae83' },
  night: { position: [-4.8, 5.8, 3], color: '#b5c5ff' },
});
const SUN_DISTANCE = 12;

export function sunTarget(phase, habitat) {
  const path = SUN_PATHS[phase] ?? SUN_PATHS.day;
  const color = phase === 'day' && habitat === 'oasis' ? '#ffdbb0' : path.color;
  return { position: new THREE.Vector3(...path.position).normalize().multiplyScalar(SUN_DISTANCE), color: new THREE.Color(color) };
}

// The whole island fits in the shadow camera from any of the sun's positions.
export function configureShadows(renderer, sun, tall) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const shadow = sun.shadow;
  const halfWidth = tall ? 4.1 : 5.6;
  Object.assign(shadow.camera, { left: -halfWidth, right: halfWidth, top: 4.3, bottom: -4.3, near: 1, far: 26 });
  shadow.camera.updateProjectionMatrix();
  shadow.mapSize.set(tall ? 1536 : 2048, 1536);
  shadow.radius = 3.2;
  shadow.bias = -.0006;
  shadow.normalBias = .028;
  shadow.intensity = .9;
}

// A gradient sky with a bright sun and an accent glow behind the island, prefiltered for image-based light.
export function environmentMap(renderer, theme, habitat) {
  const scene = new THREE.Scene();
  const sky = new THREE.Color(theme.sky);
  const ground = new THREE.Color(theme.soil);
  const horizon = new THREE.Color(theme.grass).lerp(sky, .55);
  const dome = new THREE.SphereGeometry(10, 32, 16);
  const colors = [];
  const position = dome.getAttribute('position');
  const tone = new THREE.Color();
  for (let index = 0; index < position.count; index++) {
    const height = position.getY(index) / 10;
    tone.copy(horizon).lerp(height > 0 ? sky : ground, Math.min(1, Math.abs(height) * 1.35));
    colors.push(tone.r, tone.g, tone.b);
  }
  dome.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const shell = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide });
  scene.add(new THREE.Mesh(dome, shell));
  const disc = new THREE.SphereGeometry(1, 16, 8);
  const sunInk = new THREE.MeshBasicMaterial({ color: new THREE.Color(habitat === 'oasis' ? '#ffe2b8' : '#fff4e2').multiplyScalar(7) });
  const sun = new THREE.Mesh(disc, sunInk);
  sun.position.set(...SUN_PATHS.day.position).normalize().multiplyScalar(8.5);
  const accentInk = new THREE.MeshBasicMaterial({ color: new THREE.Color(theme.accent).multiplyScalar(2.4) });
  const accent = new THREE.Mesh(disc, accentInk);
  accent.position.set(3, 4, -5).normalize().multiplyScalar(8.5);
  accent.scale.setScalar(2.2);
  scene.add(sun, accent);
  const generator = new THREE.PMREMGenerator(renderer);
  const target = generator.fromScene(scene, .03);
  generator.dispose();
  for (const item of [dome, disc, shell, sunInk, accentInk]) item.dispose();
  return target;
}

// Occlusion from the scenery, baked once per habitat: every solid footprint fills a grid over the island
// with its height, and a blur spreads it so that the ground darkens near a trunk, a rock or a shelf and the
// lower part of each object darkens where it meets the ground. Values run from 0 (open sky) to 255.
export const OCCLUSION_BOUNDS = Object.freeze({ minX: -4.8, maxX: 4.8, minZ: -2.6, maxZ: 2.6 });

export function occlusionField(boxes, { width = 128, height = 72, bounds = OCCLUSION_BOUNDS, blur = 4 } = {}) {
  const { minX, maxX, minZ, maxZ } = bounds;
  const field = new Float32Array(width * height);
  const cellX = (maxX - minX) / width;
  const cellZ = (maxZ - minZ) / height;
  for (const box of boxes) {
    if (![box.minX, box.maxX, box.minZ, box.maxZ].every(Number.isFinite)) continue;
    const tall = Number.isFinite(box.maxY) ? box.maxY : .6;
    const strength = THREE.MathUtils.clamp(tall / .8, .25, 1);
    const fromX = Math.max(0, Math.floor((box.minX - minX) / cellX));
    const toX = Math.min(width - 1, Math.ceil((box.maxX - minX) / cellX) - 1);
    const fromZ = Math.max(0, Math.floor((box.minZ - minZ) / cellZ));
    const toZ = Math.min(height - 1, Math.ceil((box.maxZ - minZ) / cellZ) - 1);
    for (let row = fromZ; row <= toZ; row++) {
      for (let column = fromX; column <= toX; column++) {
        const index = row * width + column;
        field[index] = Math.max(field[index], strength);
      }
    }
  }
  // Two box passes in each direction approximate a Gaussian spread.
  const scratch = new Float32Array(field.length);
  const pass = (source, target, horizontal) => {
    const length = horizontal ? width : height;
    const lines = horizontal ? height : width;
    for (let line = 0; line < lines; line++) {
      for (let along = 0; along < length; along++) {
        let sum = 0;
        let count = 0;
        for (let offset = -blur; offset <= blur; offset++) {
          const at = along + offset;
          if (at < 0 || at >= length) continue;
          sum += source[horizontal ? line * width + at : at * width + line];
          count++;
        }
        target[horizontal ? line * width + along : along * width + line] = sum / count;
      }
    }
  };
  for (let round = 0; round < 2; round++) {
    pass(field, scratch, true);
    pass(scratch, field, false);
  }
  const data = new Uint8Array(field.length);
  for (let index = 0; index < field.length; index++) data[index] = Math.round(THREE.MathUtils.clamp(field[index], 0, 1) * 255);
  return { data, width, height, bounds };
}

export function occlusionTexture({ data, width, height }) {
  const texture = new THREE.DataTexture(data, width, height, THREE.RedFormat, THREE.UnsignedByteType);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

// Spheres standing in for the pet's body and head and for the critters, as occluders of what lies around them.
export function localSphere(group) {
  const mesh = group?.children.find((child) => child.isMesh);
  if (!mesh) return undefined;
  if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
  const { center, radius } = mesh.geometry.boundingSphere;
  const scale = (Math.abs(mesh.scale.x) + Math.abs(mesh.scale.y) + Math.abs(mesh.scale.z)) / 3;
  return { group, center: center.clone().multiply(mesh.scale).applyQuaternion(mesh.quaternion).add(mesh.position), radius: radius * scale * .9 };
}

const worldCenter = new THREE.Vector3();
const worldScale = new THREE.Vector3();
const worldPosition = new THREE.Vector3();
const worldTurn = new THREE.Quaternion();
export function placeSphere(target, sphere) {
  if (!sphere) {
    target.set(0, 0, 0, 0);
    return target;
  }
  worldCenter.copy(sphere.center);
  sphere.group.localToWorld(worldCenter);
  sphere.group.matrixWorld.decompose(worldPosition, worldTurn, worldScale);
  const scale = (worldScale.x + worldScale.y + worldScale.z) / 3;
  return target.set(worldCenter.x, worldCenter.y, worldCenter.z, sphere.radius * scale);
}
