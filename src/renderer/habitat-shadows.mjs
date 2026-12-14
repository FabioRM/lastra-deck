import * as THREE from '../../node_modules/three/build/three.module.js';

// Shadow passes use the visible material's vertex deformation (feet, fins and wind).
// Keep the depth/distance fragment shader so alpha-tested leaves retain their outline.
export function habitatShadows(renderer, scene, sun, resources, quality, movingRoots) {
  const skins = new Map(), moving = [];
  for (const root of movingRoots) root.traverse(node => {
    if (node.isMesh && node.material?.isMeshStandardMaterial) {
      node.receiveShadow = true;
      if (node.material.depthWrite || node.material.userData.castsTranslucentShadow) moving.push(node);
    }
  });
  const pointLights = scene.children.filter(node => node.isPointLight);
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  sun.shadow.mapSize.setScalar(quality === 'high' ? 4096 : quality === 'eco' ? 1024 : 2048);
  for (const light of pointLights) {
    light.shadow.mapSize.setScalar(quality === 'eco' ? 128 : quality === 'high' ? 512 : 256);
    light.shadow.bias = -.001;
    light.shadow.normalBias = .018;
  }
  let mode, age = Infinity;
  function silhouette(mesh) {
    const source = mesh.material;
    if (source.onBeforeCompile === THREE.Material.prototype.onBeforeCompile) return;
    if (!skins.has(source)) {
      const pair = [new THREE.MeshDepthMaterial({depthPacking: THREE.RGBADepthPacking}), new THREE.MeshDistanceMaterial()];
      for (const shadow of pair) {
        resources.keep(shadow);
        // The vertex deformation also depends on the source's compile-time switches.
        // Without HABITAT_VARIANT the coat declares the skeleton's joint a second time.
        shadow.defines = { ...source.defines, ...shadow.defines };
        shadow.defaultAttributeValues = source.defaultAttributeValues;
        shadow.customProgramCacheKey = () => source.customProgramCacheKey();
        shadow.onBeforeCompile = shader => {
          const deformation = {...shader, fragmentShader: ''};
          source.onBeforeCompile(deformation, renderer);
          shader.vertexShader = deformation.vertexShader;
        };
      }
      skins.set(source, pair);
    }
    [mesh.customDepthMaterial, mesh.customDistanceMaterial] = skins.get(source);
  }
  function configure(choice) {
    const next = choice ?? (quality === 'eco' ? 'off' : 'static');
    if (next === mode) return;
    mode = next;
    renderer.shadowMap.enabled = sun.castShadow = mode !== 'off';
    for (const mesh of moving) mesh.castShadow = mode === 'dynamic';
    for (const light of pointLights) light.castShadow = mode === 'dynamic' || (mode === 'static' && light.userData.stationaryGlow);
    if (mode !== 'off') scene.traverse(node => {
      if (node.isMesh && node.castShadow && node.material.isMeshStandardMaterial) silhouette(node);
    });
    renderer.shadowMap.needsUpdate = true;
    age = Infinity;
  }
  const lastPositions = new Map();
  function update(dt) {
    if (mode === 'static') {
      // A hidden glow has no shadow map until it is first lit, and a dragged colony can move.
      for (const light of pointLights) {
        if (!light.castShadow || !light.visible) { lastPositions.delete(light); continue; }
        if (!lastPositions.get(light)?.equals(light.position)) {
          lastPositions.set(light, light.position.clone());
          renderer.shadowMap.needsUpdate = true;
        }
      }
    }
    if (mode !== 'dynamic') return;
    age += dt;
    const interval = quality === 'high' ? 1/60 : quality === 'eco' ? 1/20 : 1/30;
    if (age + 1e-6 >= interval || dt === 0) {
      renderer.shadowMap.needsUpdate = true;
      age = Number.isFinite(age) ? Math.max(0,age-interval) % interval : 0;
    }
  }
  return {configure, update};
}
