import * as THREE from '../../node_modules/three/build/three.module.js';
import { loadBoulderGeometry } from './aquarium-textures.mjs';

export async function loadHabitatTextures(resources, environment, quality) {
  const loader = new THREE.TextureLoader();
  async function load(file, wrap, flipY = true) {
    const texture = await loader.loadAsync(new URL(file, import.meta.url).href);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = wrap;
    texture.flipY = flipY;
    texture.anisotropy = quality === 'eco' ? 2 : quality === 'high' ? 8 : 4;
    return resources.keep(texture);
  }
  const detail = (name) => load(`./habitat-textures/${name}.webp`, THREE.MirroredRepeatWrapping);
  // Wait for every load before disposal, including when a file fails or the user changes scenery mid-load.
  const assets = {
    ground: detail(environment + '-soil'), rock: detail(environment === 'terrarium' ? 'sandstone' : 'weathered-stone'),
    bark: detail('bark'), leaf: detail('leaf'),
    horizon: load(`./habitat-textures/${environment}-horizon.webp`, THREE.ClampToEdgeWrapping),
    foliage: environment === 'alien' ? null : load(`./habitat-textures/${environment}-foliage.webp`, THREE.ClampToEdgeWrapping),
    boulderGeometry: quality === 'eco' ? null : loadBoulderGeometry(resources),
    boulderMap: quality === 'eco' ? null : load('./aquarium-textures/boulder-albedo.webp', THREE.ClampToEdgeWrapping, false),
  };
  const results = await Promise.allSettled(Object.values(assets));
  return Object.fromEntries(Object.keys(assets).map((name, i) => {
    const result = results[i];
    if (result.status === 'fulfilled') return [name, result.value];
    console.warn('Could not load habitat texture', name, result.reason);
    return [name, null];
  }));
}
