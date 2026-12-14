// Orb webs of the golden silk spider (Nephila) in the rainforest: a wheel of golden silk hung between
// two tall pieces of furniture (the kapok buttress, the liana arch, the fig roots, the monkey ladder, a
// tree fern, a banana), facing the viewer, with frame threads to both anchors. The spider sits head
// down at the hub; a touch close by makes it pump the web, which shivers.
import * as THREE from '../../node_modules/three/build/three.module.js';
import { offering } from './habitat-offers.mjs';

export const WEB_SPINNERS = new Set(['goldenOrb']);
const ANCHORS = offering('webAnchor');

// The best place for a web: two anchors 1.6 to 4.5 m apart, not too far back, the wheel between them at
// about two thirds of the lower one's height. Anchors are tall furniture and tall plants ({x, z, height}).
// `taken` lists the hubs of the webs already hung.
export function findWebSite(decorations, { visibleWidth, floorAt, taken = [], near = null, plants = [] } = {}) {
  const anchors = [
    ...decorations.filter((node) => ANCHORS.has(node.name) && node.visible !== false)
      .map((node) => ({ x: node.position.x, z: node.position.z, height: anchorHeight(node) })),
    ...plants.filter((plant) => plant.height >= 1.6),
  ];
  let best = null, bestScore = Infinity;
  for (let i = 0; i < anchors.length; i++) {
    for (let j = i + 1; j < anchors.length; j++) {
      const a = anchors[i], b = anchors[j];
      const span = Math.hypot(a.x - b.x, a.z - b.z);
      if (span < 1.6 || span > 4.5) continue;
      const x = (a.x + b.x) / 2, z = (a.z + b.z) / 2;
      if (z < -9 || Math.abs(x) > visibleWidth(z) * .85) continue;
      if (taken.some((hub) => Math.hypot(hub.x - x, hub.z - z) < 2.5)) continue;
      const lower = Math.min(a.height, b.height);
      const radius = Math.min(1.1, span * .32, lower * .42);
      if (radius < .45) continue;
      const floor = floorAt(x, z), y = floor + Math.max(radius + .35, lower * .62);
      // Nearer the front reads better; near the spider is shorter for it.
      const score = -z * .3 + (near ? Math.hypot(near.x - x, near.z - z) * .15 : 0) + Math.abs(span - 2.6) * .2;
      if (score < bestScore) {
        bestScore = score;
        best = { x, y, z, radius, floor, anchors: [{ x: a.x, y: floorAt(a.x, a.z) + lower * .9, z: a.z }, { x: b.x, y: floorAt(b.x, b.z) + lower * .9, z: b.z }] };
      }
    }
  }
  return best;
}

function anchorHeight(node) {
  return Math.max(1.4, 2.4 * (node.scale?.y ?? 1));
}

// Threads of one web in world space: radials, the capture spiral, the frame to the anchors.
export const WEB_RADIALS = 22;
export const spokeAngle = (i, radials = WEB_RADIALS) => i / radials * Math.PI * 2 + .07;

export function webThreads(site, radials = WEB_RADIALS) {
  const points = [];
  const at = (angle, r) => [site.x + Math.cos(angle) * r, site.y + Math.sin(angle) * r * 1.08, site.z];
  for (let i = 0; i < radials; i++) {
    const angle = spokeAngle(i, radials);
    points.push(...at(angle, .05), ...at(angle, site.radius));
  }
  // The capture spiral, a little lower-heavy as Nephila builds it, with the hub left open.
  const turns = 15, steps = turns * radials;
  for (let k = 0; k < steps; k++) {
    const r0 = site.radius * (.24 + .72 * k / steps), r1 = site.radius * (.24 + .72 * (k + 1) / steps);
    const a0 = k / radials * Math.PI * 2 + .07, a1 = (k + 1) / radials * Math.PI * 2 + .07;
    const sag0 = Math.sin(a0) < 0 ? 1.08 : .92, sag1 = Math.sin(a1) < 0 ? 1.08 : .92;
    points.push(...at(a0, r0 * sag0), ...at(a1, r1 * sag1));
  }
  // Frame threads from the rim to each anchor, and one down to the ground.
  for (const anchor of site.anchors) {
    const angle = Math.atan2(anchor.y - site.y, anchor.x - site.x);
    points.push(...at(angle, site.radius), anchor.x, anchor.y, anchor.z);
  }
  points.push(...at(-Math.PI / 2, site.radius), site.x, site.floor, site.z);
  return new Float32Array(points);
}

export function makeHabitatWebs(scene, resources) {
  const material = resources.keep(new THREE.LineBasicMaterial({ color: '#e9d48a', transparent: true, opacity: .5, depthWrite: false }));
  const group = new THREE.Group();
  group.name = 'Spider webs';
  scene.add(group);
  resources.keep({ dispose() { for (const child of group.children) child.geometry.dispose(); } });
  let version = -1;
  function set(sites, nextVersion) {
    if (nextVersion === version) return;
    version = nextVersion;
    for (const child of [...group.children]) { group.remove(child); child.geometry.dispose(); }
    for (const site of sites) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(webThreads(site), 3));
      const lines = new THREE.LineSegments(geometry, material);
      lines.userData.site = site;
      lines.frustumCulled = false;
      group.add(lines);
    }
  }
  // The silk catches the light by day and glints faintly at night; a pumped web shivers.
  function update(time, day, shakes) {
    material.opacity = .22 + .3 * day;
    group.children.forEach((lines, index) => {
      const shake = shakes[index] ?? 0;
      lines.position.z = shake * .05 * Math.sin(time * 31 + index);
      lines.position.y = shake * .02 * Math.sin(time * 23 + index);
    });
  }
  return { set, update, group };
}
