import * as THREE from '../../node_modules/three/build/three.module.js';

// The invertebrates and turtles are built as trees of small parts that their poses move every frame. Drawn
// as they are, every part costs a draw call, and another for each shadow it casts. Here the parts that share
// a geometry and a material, within one animal or across all the animals of a species, are drawn as one
// instanced mesh, and the lines that share a material (antennae, a jelly's fringe) as one set of segments.
//
// The parts stay in their trees, so the poses, the habits and the tests keep working on them: each frame
// `commit` copies their places in the tank into the batches. Nothing changes until the first commit, which
// only the tank's own drawing makes, so a tree built for a portrait or a test is drawn part by part as before.
// A part with children of its own, or whose material's shader reads its instances in the animal's own frame
// (`material.userData.batch === false`: a sea star's arms, an urchin's spines, a soft body), keeps its own call.
//
// The batches are drawn on a layer of their own and the parts they replace move to another one. The camera
// and the sun's shadow see the batches. The point lights of the glowing animals see the parts instead: each of
// their shadows is drawn six times, once for each side of a cube, and a part is only drawn in the sides it
// falls in, where a batch spread over the tank would be drawn in all six.
export const FAUNA_BATCH_LAYER = 2, FAUNA_PART_LAYER = 1;

// Shows the batches to the tank's camera (and so to the sun's shadow, which follows it) and the parts to the
// shadows of its point lights.
export function faunaBatchLayers(scene, camera) {
  camera.layers.enable(FAUNA_BATCH_LAYER);
  for (const light of scene.children) if (light.isPointLight) light.shadow.camera.layers.enable(FAUNA_PART_LAYER);
}

const part = new THREE.Matrix4(), mirror = new THREE.Matrix4().makeScale(1, 1, -1);
const tint = new THREE.Color(), white = new THREE.Color(1, 1, 1), point = new THREE.Vector3();

export function faunaBatches(scene, roots, resources) {
  let batches = null;
  const tops = new Set();

  // The top of the tree a part belongs to, or null if the part is not in the tank or it or a node above it is hidden.
  function topOf(object) {
    for (let node = object; ; node = node.parent) {
      if (!node.parent || !node.visible) return null;
      if (node.parent === scene) return node;
    }
  }

  function batchable(object) {
    if (!(object.isMesh || object.isLine) || object.isSkinnedMesh || object.children.length || !object.visible) return false;
    const { material } = object;
    if (!material || Array.isArray(material) || material.userData.batch === false) return false;
    return object.onBeforeRender === THREE.Object3D.prototype.onBeforeRender;
  }

  function build() {
    batches = [];
    const found = new Map();
    for (const root of roots) {
      if (root.parent !== scene) continue;
      root.updateMatrixWorld(true);
      root.traverse((object) => {
        if (!batchable(object)) return;
        // A mirrored part turns its triangles round, so it is drawn with the other mirrored ones.
        const mirrored = object.matrixWorld.determinant() < 0;
        const key = object.isLine ? `line/${object.material.uuid}/${object.renderOrder}`
          : `mesh/${object.geometry.uuid}/${object.material.uuid}/${object.renderOrder}/${mirrored}`;
        if (!found.has(key)) found.set(key, []);
        found.get(key).push(object);
      });
    }
    const holder = new THREE.Group();
    holder.name = 'fauna batches';
    for (const proxies of found.values()) {
      if (proxies.length < 2) continue;
      const batch = proxies[0].isLine ? lineBatch(proxies) : meshBatch(proxies);
      batch.object.layers.set(FAUNA_BATCH_LAYER);
      holder.add(batch.object);
      batches.push(batch);
      for (const proxy of proxies) proxy.layers.set(FAUNA_PART_LAYER);
    }
    if (batches.length) scene.add(holder);
  }

  function meshBatch(proxies) {
    const first = proxies[0];
    const capacity = proxies.reduce((sum, proxy) => sum + (proxy.isInstancedMesh ? proxy.instanceMatrix.count : 1), 0);
    const mesh = new THREE.InstancedMesh(first.geometry, first.material, capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.renderOrder = first.renderOrder;
    mesh.name = first.name;
    const mirrored = first.matrixWorld.determinant() < 0;
    // A mirrored batch is itself mirrored, so the renderer turns its faces round, and its instances undo it.
    if (mirrored) mesh.scale.set(1, 1, -1);
    const colours = proxies.some((proxy) => proxy.instanceColor);
    if (colours) mesh.setColorAt(0, white);
    const shown = proxies.map(() => false), places = proxies.map(() => null);
    let fresh = true;
    return {
      object: mesh, proxies, places,
      write() {
        let relayout = fresh;
        fresh = false;
        for (let i = 0; i < proxies.length; i++) {
          if (Boolean(places[i]) === shown[i]) continue;
          shown[i] = Boolean(places[i]);
          relayout = true;
        }
        let n = 0;
        for (const [i, proxy] of proxies.entries()) {
          if (!shown[i]) continue;
          const world = proxy.matrixWorld;
          if (proxy.isInstancedMesh) {
            for (let k = 0; k < proxy.count; k++) {
              proxy.getMatrixAt(k, part).premultiply(world);
              if (mirrored) part.premultiply(mirror);
              mesh.setMatrixAt(n, part);
              if (colours && relayout) mesh.setColorAt(n, proxy.instanceColor ? proxy.getColorAt(k, tint) : white);
              n++;
            }
          } else {
            part.copy(world);
            if (mirrored) part.premultiply(mirror);
            mesh.setMatrixAt(n, part);
            if (colours && relayout) mesh.setColorAt(n, white);
            n++;
          }
        }
        mesh.count = n;
        mesh.visible = n > 0;
        mesh.instanceMatrix.needsUpdate = true;
        if (colours && relayout) mesh.instanceColor.needsUpdate = true;
        // Culled and sorted by where its instances are now.
        mesh.boundingSphere = null;
        // The shadows follow the parts' own settings, which the tank's shadow choice changes.
        mesh.castShadow = first.castShadow;
        mesh.receiveShadow = first.receiveShadow;
        mesh.customDepthMaterial = first.customDepthMaterial;
        mesh.customDistanceMaterial = first.customDistanceMaterial;
      },
    };
  }

  function lineBatch(proxies) {
    const first = proxies[0];
    const ends = (proxy) => {
      const count = proxy.geometry.attributes.position.count;
      return proxy.isLineSegments ? count : Math.max(0, count - 1) * 2;
    };
    const capacity = proxies.reduce((sum, proxy) => sum + ends(proxy), 0);
    const geometry = resources.keep(new THREE.BufferGeometry());
    const position = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', position);
    geometry.boundingSphere = new THREE.Sphere();
    const lines = new THREE.LineSegments(geometry, first.material);
    lines.renderOrder = first.renderOrder;
    const places = proxies.map(() => null);
    const put = (n, source, index, world) => {
      point.fromBufferAttribute(source, index).applyMatrix4(world);
      position.setXYZ(n, point.x, point.y, point.z);
      geometry.boundingSphere.center.add(point);
    };
    return {
      object: lines, proxies, places,
      write() {
        const sphere = geometry.boundingSphere;
        sphere.center.set(0, 0, 0);
        let n = 0;
        for (const [i, proxy] of proxies.entries()) {
          if (!places[i]) continue;
          const source = proxy.geometry.attributes.position, world = proxy.matrixWorld;
          if (proxy.isLineSegments) for (let k = 0; k < source.count; k++) put(n++, source, k, world);
          else for (let k = 0; k + 1 < source.count; k++) {
            put(n++, source, k, world);
            put(n++, source, k + 1, world);
          }
        }
        geometry.setDrawRange(0, n);
        lines.visible = n > 0;
        position.needsUpdate = true;
        if (!n) return;
        sphere.center.divideScalar(n);
        let reach = 0;
        for (let k = 0; k < n; k++) reach = Math.max(reach, point.fromBufferAttribute(position, k).distanceToSquared(sphere.center));
        sphere.radius = Math.sqrt(reach);
      },
    };
  }

  return {
    // Copies the places of every hidden part into its batch; the tank calls it once a frame, before drawing.
    commit() {
      if (!batches) build();
      if (!batches.length) return;
      tops.clear();
      for (const batch of batches) {
        for (const [i, proxy] of batch.proxies.entries()) {
          const top = topOf(proxy);
          batch.places[i] = top;
          if (top) tops.add(top);
        }
      }
      for (const top of tops) top.updateMatrixWorld(true);
      for (const batch of batches) batch.write();
    },
    // The batches drawn in place of the parts, for tests and measurements.
    get batches() { return batches?.map((batch) => batch.object) ?? []; },
  };
}
