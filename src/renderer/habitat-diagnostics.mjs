import * as THREE from '../../node_modules/three/build/three.module.js';

// A development layer for the land habitats (Ctrl+Shift+D in the `npm run dev` window): each animal's
// track over the last few seconds, coloured by what it was doing, and a thin line to where it is going.
// It tells a declared rest from a stall, and shows where animals pass through scenery and why.
export const DIAGNOSTIC_COLOURS = {
  walk: '#5ad17a', rest: '#e8c04a', support: '#4aa8e8', pass: '#ff4a3a', escape: '#c45ae8',
  flee: '#ff9a3a', climb: '#4ae8d0', crouch: '#f4cc52', hidden: '#777777',
};
const TRAIL = 24, SAMPLE = .2;

export function habitatDiagnostics(scene, fauna, floorAt) {
  const actors = fauna.actors;
  const trails = actors.map(() => []);
  const segments = actors.length * TRAIL;
  const positions = new Float32Array(segments * 6), colours = new Float32Array(segments * 6);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3).setUsage(THREE.DynamicDrawUsage));
  const material = new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: .9 });
  const lines = new THREE.LineSegments(geometry, material);
  lines.renderOrder = 999; lines.frustumCulled = false; lines.visible = false;
  scene.add(lines);
  const palette = Object.fromEntries(Object.entries(DIAGNOSTIC_COLOURS).map(([key, hex]) => [key, new THREE.Color(hex)]));
  const goal = new THREE.Color('#ffffff');
  let enabled = false, next = 0;

  function update(time) {
    if (!enabled) return;
    if (time >= next) {
      next = time + SAMPLE;
      actors.forEach((a, i) => {
        const trail = trails[i];
        trail.push({ x: a.renderPosition?.x ?? a.x, y: (a.renderPosition?.y ?? a.y) + .05, z: a.renderPosition?.z ?? a.z, state: fauna.stateOf(a) });
        if (trail.length > TRAIL) trail.shift();
      });
    }
    let n = 0;
    const put = (p, q, colour, fade = 1) => {
      positions.set([p.x, p.y, p.z, q.x, q.y, q.z], n * 6);
      colours.set([colour.r * fade, colour.g * fade, colour.b * fade, colour.r * fade, colour.g * fade, colour.b * fade], n * 6);
      n++;
    };
    actors.forEach((a, i) => {
      const trail = trails[i];
      for (let k = 1; k < trail.length; k++) put(trail[k - 1], trail[k], palette[trail[k].state] ?? palette.walk, .35 + .65 * k / trail.length);
      if (a.visible && Number.isFinite(a.goalX) && trail.length) {
        const here = trail[trail.length - 1];
        put(here, { x: a.goalX, y: floorAt(a.goalX, a.goalZ) + .05, z: a.goalZ }, goal, .45);
      }
    });
    geometry.setDrawRange(0, n * 2);
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.color.needsUpdate = true;
  }

  return {
    get enabled() { return enabled; },
    set(on) {
      enabled = Boolean(on);
      lines.visible = enabled;
      if (!enabled) for (const trail of trails) trail.length = 0;
    },
    update,
    dispose() { scene.remove(lines); geometry.dispose(); material.dispose(); },
  };
}
