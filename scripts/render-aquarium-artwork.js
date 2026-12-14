// Run with Electron to regenerate the aquarium's editor pictures from the models the panel draws:
//
//   npx electron scripts/render-aquarium-artwork.js [species] [decorations] [footprints]
//
// With no names it renders all three atlases into src/editor/aquarium-artwork: species.webp (every
// fish, crustacean, mollusc, other invertebrate and turtle, with its own shape and livery), decorations.webp
// (each decoration seen from the front and above) and footprints.webp (each decoration seen from above
// at the scale of the editor's map). The tiles follow the order of src/editor/aquarium-visuals.js. Nothing
// is shown on screen: the window stays hidden and draws offscreen.
'use strict';
/* global document, window */

const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '..');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'lastra-aquarium-artwork-'));
app.setPath('userData', temporary);

// Runs in the hidden page: paints one atlas and returns it as WebP in base64.
async function paintAtlas(rootUrl, atlas) {
  const [THREE, { aquariumResources, seededRandom }, { fishSpecimen, FISH_IDS }, { makeInhabitants }, { makeRays },
    { makeTurtles }, { makeDecorations }, { floorAt }, { createFoodSimulation }, { aquariumObstacles },
    { DEPTHS, EYE_Z }] = await Promise.all([
    import(rootUrl + 'node_modules/three/build/three.module.js'), import(rootUrl + 'src/renderer/aquarium-materials.mjs'),
    import(rootUrl + 'src/renderer/aquarium-fish.mjs'), import(rootUrl + 'src/renderer/aquarium-inhabitants.mjs'),
    import(rootUrl + 'src/renderer/aquarium-ray.mjs'),
    import(rootUrl + 'src/renderer/aquarium-turtles.mjs'), import(rootUrl + 'src/renderer/aquarium-decorations.mjs'),
    import(rootUrl + 'src/renderer/aquarium-habitat.mjs'), import(rootUrl + 'src/renderer/aquarium-feeding.mjs'),
    import(rootUrl + 'src/renderer/aquarium-obstacles.mjs'), import(rootUrl + 'src/renderer/aquarium-scene.mjs'),
  ]);
  const { normalizeAquarium } = window.LastraAquariumSettings;
  const { columns, rows, tiles } = window.LastraAquariumVisuals.atlasLayout(atlas);
  // Tile sizes of the atlases the editor already uses: its CSS keeps these aspect ratios.
  const [w, h] = { species: [112, 68], decorations: [160, 110], footprints: [144, 144] }[atlas];
  const sheet = document.createElement('canvas');
  sheet.width = columns * w;
  sheet.height = rows * h;
  const ctx = sheet.getContext('2d', { willReadFrequently: true });
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
    throw new Error([gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment)].join('\n'));
  };
  renderer.setSize(2 * w, 2 * h, false);
  renderer.setClearColor(0, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight('#fff4e2', 2.3);
  sun.position.set(3, 6, 6);
  scene.add(new THREE.HemisphereLight('#eefaff', '#6f7c76', 1.75), sun);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .01, 500);
  // The tank's shader inputs by day, with no night glow and a still current.
  const uniforms = { tankTime: { value: 0 }, tankLight: { value: .92 }, tankNight: { value: 0 }, tankFlow: { value: .3 }, tankNeon: { value: 1 },
    tankDisturbance: { value: new THREE.Vector4(0, 0, 0, -10) },
    tankContacts: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, -100, 0, 0)) },
    tankRockMap: { value: null }, tankSandMap: { value: null }, surfaceHeight: { value: 8 } };
  // The decorations' footprint on the editor's map: a tile at size 100 spans 49% of a map that runs across
  // the tank's placeable width (±88% of the width seen at the front glass, with the standard depth).
  const depth = DEPTHS.standard;
  const width = EYE_Z * Math.tan(THREE.MathUtils.degToRad(depth.lens / 2)) * 2560 / 720;
  const footprintSpan = .49 * 2 * .88 * width;

  // One animal on its own, standing at the origin and facing right (+x), as the tank poses it.
  function animal(resources, id) {
    const group = new THREE.Group();
    if (FISH_IDS.includes(id)) {
      group.add(fishSpecimen(resources, uniforms, id, true));
      return group;
    }
    const stage = new THREE.Scene(), random = seededRandom(7);
    if (id === 'ray') {
      makeRays(stage, resources, uniforms, random, 1);
    } else if (id === 'greenTurtle' || id === 'hawksbill') {
      const swim = makeTurtles(stage, resources, uniforms, normalizeAquarium({ quality: 'high', turtleVisits: 'resident', stock: { [id]: 1 } }),
        random, (z) => 9 * (1 - z / 17.5), { waterline: 7.25 });
      swim(0, 1);
    } else {
      const food = createFoodSimulation({ random, floor: () => 0 });
      const animate = makeInhabitants(stage, resources, uniforms, normalizeAquarium({ quality: 'high', stock: { [id]: 1 } }), random, 9, [], food,
        { visibleWidth: (z) => 9 * (1 - z / 17.5) });
      animate(1, 1 / 30, 1);
    }
    const node = stage.children.find((child) => child.isGroup || child.isMesh);
    if (!node) throw new Error('No model for ' + id);
    node.position.set(0, 0, 0);
    node.rotation.set(0, 0, 0);
    node.scale.setScalar(1);
    node.visible = true;
    group.add(node);
    return group;
  }

  function decoration(resources, type) {
    const stage = new THREE.Scene();
    const { nodes } = makeDecorations(stage, resources, uniforms, floorAt, width, [{ type, x: 0, depth: 50, size: 100, rotation: 0 }],
      seededRandom(72289), 'high', aquariumObstacles(), false);
    const node = nodes[0] ?? stage.children[0];
    if (!node) throw new Error('No model for ' + type);
    node.position.set(0, 0, 0);
    return node;
  }

  const view = atlas === 'footprints' ? new THREE.Vector3(0, 1, 0) : atlas === 'species' ? new THREE.Vector3(.32, .34, 1) : new THREE.Vector3(.38, .39, 1);
  try {
    for (const [index, id] of tiles.entries()) {
      const resources = aquariumResources();
      const object = atlas === 'species' ? animal(resources, id) : decoration(resources, id);
      scene.add(object);
      object.updateWorldMatrix(true, true);
      const box = new THREE.Box3().setFromObject(object);
      if (box.isEmpty()) throw new Error('Empty model: ' + id);
      const center = box.getCenter(new THREE.Vector3());
      if (atlas === 'footprints') {
        // Straight down, with the back of the tank at the top of the tile as on the map.
        camera.up.set(0, 0, -1);
        camera.position.set(0, 120, 0);
        camera.lookAt(0, 0, 0);
        camera.top = footprintSpan / 2;
      } else {
        camera.up.set(0, 1, 0);
        camera.position.copy(view).normalize().multiplyScalar(120).add(center);
        camera.lookAt(center);
        camera.updateMatrixWorld();
        let radius = .01;
        for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
          const corner = new THREE.Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse);
          radius = Math.max(radius, Math.abs(corner.x) * h / w, Math.abs(corner.y));
        }
        camera.top = radius * (atlas === 'species' ? 1.12 : 1.06);
      }
      camera.bottom = -camera.top;
      camera.right = camera.top * w / h;
      camera.left = -camera.right;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
      const x = index % columns * w, y = Math.floor(index / columns) * h;
      ctx.drawImage(renderer.domElement, x, y, w, h);
      const pixels = ctx.getImageData(x, y, w, h).data;
      if (!pixels.some((v, i) => i % 4 === 3 && v > 100)) throw new Error('Empty picture: ' + id);
      scene.remove(object);
      object.traverse((node) => { if (node.isInstancedMesh) node.dispose(); });
      resources.dispose();
    }
    return sheet.toDataURL('image/webp', .93).split(',')[1];
  } finally {
    renderer.dispose();
    renderer.forceContextLoss();
  }
}

app.whenReady().then(async () => {
  const rootUrl = pathToFileURL(root + path.sep).href;
  const scripts = ['src/shared/habitat-fauna.js', 'src/shared/habitat-scenery.js', 'src/shared/aquarium.js', 'src/editor/aquarium-visuals.js'];
  const page = path.join(temporary, 'artwork.html');
  fs.writeFileSync(page, '<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src file:; img-src file:">' +
    scripts.map((file) => '<script src="' + rootUrl + file + '"></script>').join(''));
  const win = new BrowserWindow({ show: false, webPreferences: { partition: 'aquarium-artwork' } });
  await win.loadFile(page);
  const chosen = process.argv.slice(2).filter((arg) => ['species', 'decorations', 'footprints'].includes(arg));
  for (const atlas of chosen.length ? chosen : ['species', 'decorations', 'footprints']) {
    const data = await win.webContents.executeJavaScript(`(${paintAtlas})(${JSON.stringify(rootUrl)},${JSON.stringify(atlas)})`);
    fs.writeFileSync(path.join(root, 'src/editor/aquarium-artwork', atlas + '.webp'), Buffer.from(data, 'base64'));
    console.log('Rendered ' + atlas);
  }
  app.quit();
}).catch((error) => { console.error(error); app.exit(1); });
