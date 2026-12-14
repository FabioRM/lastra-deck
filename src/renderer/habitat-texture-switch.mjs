import { aquariumResources } from './aquarium-materials.mjs';

export function configureSampling(settings, bloom, textures, renderer) {
  bloom.setAntialias(settings.antialias === true && !settings.powerSaver);
  textures.setFiltering(settings.anisotropicFiltering !== false && !settings.powerSaver, renderer.capabilities);
}

// Keep image lifetime independent of the simulation, including pending loads
// that finish after a rapid switch, a scene change or a lost WebGL context.
export function habitatTextureSwitch(load, apply) {
  let activeMaps, maxAnisotropy = 1;
  function filter(maps) {
    for (const texture of Object.values(maps)) {
      if (!texture?.isTexture || !texture.userData.habitatAnisotropy) continue;
      const level = Math.min(maxAnisotropy, texture.userData.habitatAnisotropy);
      if (texture.anisotropy === level) continue;
      texture.anisotropy = level;
      texture.needsUpdate = true;
    }
  }
  let enabled = false, disposed = false, revision = 0, current;
  return {
    setFiltering(enabled, capabilities) {
      if (disposed) return;
      const limit = enabled ? Math.max(1, capabilities.getMaxAnisotropy() || 1) : 1;
      if (maxAnisotropy === limit) return;
      maxAnisotropy = limit;
      if (activeMaps) filter(activeMaps);
    },
    async setEnabled(next) {
      if (disposed || enabled === next) return;
      enabled = next;
      const request = ++revision;
      if (!next) {
        apply({});
        current?.dispose();
        activeMaps = current = undefined;
        return;
      }
      const images = aquariumResources();
      try {
        const maps = await load(images);
        if (disposed || revision !== request) return;
        filter(maps);
        apply(maps);
        activeMaps = maps;
        current = images;
      } catch (error) {
        if (disposed || revision !== request) return;
        enabled = false;
        apply({});
        throw error;
      } finally {
        if (current !== images) images.dispose();
      }
    },
    dispose() {
      disposed = true;
      activeMaps = undefined;
      current?.dispose();
    },
  };
}
