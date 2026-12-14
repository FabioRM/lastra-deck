'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeAquarium, activeHabitat } = require('../src/shared/aquarium');

// The panel builds the land habitats with the foliage cutouts and the scanned boulder; the headless audits
// and tests build them without. Both must put every tree, rock, log and plant in the same place, or the
// audits describe a scene that is never drawn. The cutouts may add plants of their own, never move one.
test('the scenery stands in the same places with and without the foliage cutouts and the scanned boulder', async (t) => {
  const THREE = await import('../node_modules/three/build/three.module.js');
  const { aquariumResources } = await import('../src/renderer/aquarium-materials.mjs');
  const { makeHabitatScenery } = await import('../src/renderer/habitat-scenery.mjs');
  const visibleWidth = (z) => (17.5 - z) * Math.tan(Math.PI / 10) * (2560 / 720);
  const scan = new THREE.IcosahedronGeometry(1, 2);
  t.after(() => scan.dispose());
  const matrix = new THREE.Matrix4(), at = new THREE.Vector3();
  const layout = (habitat, seed, textures) => {
    let value = normalizeAquarium({ environment: habitat });
    value = normalizeAquarium({ ...value, habitats: { ...value.habitats, [habitat]: { ...value.habitats[habitat], plantsOnly: false } } });
    const settings = { ...value, ...activeHabitat(value), seed };
    const scene = new THREE.Scene(), resources = aquariumResources();
    const scenery = makeHabitatScenery(scene, resources, { ...settings, textures, plantDensity: settings.plants, rockDensity: settings.rocks }, visibleWidth);
    // A scanned boulder is drawn at its stone's foot with another shape, so solids are compared by their place on the ground.
    const solids = [];
    for (const mesh of scenery.staticObstacles) {
      if (!mesh.isInstancedMesh) continue;
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix);
        at.setFromMatrixPosition(matrix);
        solids.push(`${at.x.toFixed(4)} ${at.z.toFixed(4)}`);
      }
    }
    const plants = [];
    scenery.ecology.plants.nearby(0, 0, 500, (site) => plants.push(`${site.x.toFixed(4)} ${site.y.toFixed(4)} ${site.z.toFixed(4)}`));
    const furniture = scenery.nodes.map((node) => `${node.name} ${node.position.toArray().map((v) => v.toFixed(4)).join(' ')}`);
    scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); });
    resources.dispose();
    return { solids: solids.sort(), plants, furniture };
  };
  for (const habitat of ['terrarium', 'vivarium', 'paludarium', 'alien', 'rainforest']) {
    for (const seed of [24437, 9157]) {
      const bare = layout(habitat, seed, {});
      const drawn = layout(habitat, seed, { useFoliage: habitat !== 'alien', boulderGeometry: scan });
      const name = `${habitat} (seed ${seed})`;
      assert.ok(bare.solids.length > 20 && bare.plants.length > 50, `${name}: ${bare.solids.length} solids and ${bare.plants.length} plants`);
      assert.deepEqual(drawn.solids, bare.solids, `${name}: rocks, logs and trunks stand in other places`);
      const sites = new Set(drawn.plants);
      const moved = bare.plants.filter((site) => !sites.has(site));
      assert.deepEqual(moved, [], `${name}: ${moved.length} of ${bare.plants.length} plants stand elsewhere with the cutouts`);
      assert.deepEqual(drawn.furniture, bare.furniture, `${name}: furniture`);
    }
  }
});

// The paludarium's rear strata swap some stones for the scanned boulder, and the other land habitats the
// first rocks of their foreground; its top and length are fitted to the stone's: the ledges animals walk and
// wait on are the same with and without it, within a few centimetres.
test('the ledges stand where the audits know them with the scanned boulder', async () => {
  const THREE = await import('../node_modules/three/build/three.module.js');
  const { aquariumResources } = await import('../src/renderer/aquarium-materials.mjs');
  const { makeHabitatScenery } = await import('../src/renderer/habitat-scenery.mjs');
  const { habitatSupports } = await import('../src/renderer/habitat-supports.mjs');
  const { loadBoulderGeometry } = await import('../src/renderer/aquarium-textures.mjs');
  const visibleWidth = (z) => Math.max(.7, (17.5 - z) * Math.tan(Math.PI / 10) * (2560 / 720));
  const ledges = async (habitat, seed, drawn) => {
    const value = normalizeAquarium({ environment: habitat });
    const settings = { ...value, ...activeHabitat(value), seed };
    const scene = new THREE.Scene(), resources = aquariumResources();
    const textures = drawn ? { useFoliage: habitat !== 'alien', boulderGeometry: await loadBoulderGeometry(resources) } : {};
    if (drawn) assert.ok(textures.boulderGeometry, 'the scanned boulder loads');
    const scenery = makeHabitatScenery(scene, resources, { ...settings, textures, plantDensity: settings.plants, rockDensity: settings.rocks }, visibleWidth);
    const found = habitatSupports(scenery.staticObstacles, visibleWidth, scenery.floorAt).map(({ kind, center }) => ({ kind, x: center.x, y: center.y, z: center.z }));
    scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); });
    resources.dispose();
    return found;
  };
  // The foreground rocks stand in the same rows whatever the seed; the seed turns them.
  const seeds = { paludarium: [24437, 9157, 1], vivarium: [24437, 9157], alien: [24437, 9157], rainforest: [24437, 9157], terrarium: [24437] };
  for (const [habitat, list] of Object.entries(seeds)) {
    for (const seed of list) {
      const bare = await ledges(habitat, seed, false), drawn = await ledges(habitat, seed, true);
      assert.equal(drawn.length, bare.length, `${habitat} seed ${seed}: ${drawn.length} ledges drawn, ${bare.length} in the audits`);
      for (const ledge of bare) {
        const twin = drawn.find((other) => other.kind === ledge.kind && Math.hypot(other.x - ledge.x, other.z - ledge.z) < .05);
        const where = `${habitat} seed ${seed}: ${ledge.kind} ledge at ${ledge.x.toFixed(2)}, ${ledge.z.toFixed(2)}`;
        assert.ok(twin, `${where} is missing where the panel draws the scanned boulder`);
        assert.ok(Math.abs(twin.y - ledge.y) < .2, `${where} stands at ${twin.y.toFixed(2)} instead of ${ledge.y.toFixed(2)}`);
      }
    }
  }
});