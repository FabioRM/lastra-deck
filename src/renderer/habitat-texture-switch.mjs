import { aquariumResources } from './aquarium-materials.mjs';

// Keep image lifetime independent of the simulation, including pending loads
// that finish after a rapid switch, a scene change or a lost WebGL context.
export function habitatTextureSwitch(load, apply) {
  let enabled = false, disposed = false, revision = 0, current;
  return {
    async setEnabled(next) {
      if (disposed || enabled === next) return;
      enabled = next;
      const request = ++revision;
      if (!next) {
        apply({});
        current?.dispose();
        current = undefined;
        return;
      }
      const images = aquariumResources();
      try {
        const maps = await load(images);
        if (disposed || revision !== request) return;
        apply(maps);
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
      current?.dispose();
    },
  };
}
