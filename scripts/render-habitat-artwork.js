// Run with Electron to regenerate the Settings thumbnails from the same models used on the panel.
'use strict';
/* global document, window */

const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '..');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'lastra-artwork-'));
app.setPath('userData', temporary);

async function paintSheet(rootUrl, environment) {
  const [THREE, { aquariumResources }, { makeHabitatAnimalGeometry }, { makeScenerySpecimen },
    { shadeAnimalSurface }, { loadHabitatTextures }] = await Promise.all([
    import(rootUrl+'node_modules/three/build/three.module.js'), import(rootUrl+'src/renderer/aquarium-materials.mjs'),
    import(rootUrl+'src/renderer/habitat-animal-geometry.mjs'), import(rootUrl+'src/renderer/habitat-scenery.mjs'),
    import(rootUrl+'src/renderer/habitat-animal-surface.mjs'), import(rootUrl+'src/renderer/habitat-textures.mjs'),
  ]);
  const tiles = window.LastraAquariumVisuals.habitatTiles(environment);
  const w = 128, h = 80;
  const sheet = document.createElement('canvas');
  sheet.width = 8*w;
  sheet.height = Math.ceil(tiles.length/8)*h;
  const ctx = sheet.getContext('2d', { willReadFrequently: true });
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
    throw new Error([gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment)].join('\n'));
  };
  renderer.setSize(2*w, 2*h, false);
  renderer.setClearColor(0, 0);
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight('#fff0d5', 2.2);
  sun.position.set(3, 5, 6);
  scene.add(new THREE.HemisphereLight('#f0fbff', '#a29987', 1.8), sun);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .01, 500);
  const animalMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide });
  animalMaterial.onBeforeCompile = (shader) => shadeAnimalSurface(shader);
  const sharedResources = aquariumResources();
  try {
    const textures = await loadHabitatTextures(sharedResources, environment, 'balanced');
    for (const [name, asset] of Object.entries(textures)) {
      if (name === 'foliage' && environment === 'alien') continue;
      if (!asset) throw new Error('Missing artwork material: ' + environment + '/' + name);
    }
    for (const [index, { atlas, id }] of tiles.entries()) {
      const resources = aquariumResources();
      const species = window.LastraHabitatFauna.SPECIES[environment][id];
      const object = atlas === 'species' ? new THREE.Mesh(makeHabitatAnimalGeometry(resources, species), animalMaterial)
        : makeScenerySpecimen(resources, { environment, textures, type: atlas === 'plants' ? 'plant' : 'decoration', id });
      scene.add(object);
      const box = new THREE.Box3().setFromObject(object);
      if (box.isEmpty()) throw new Error('Empty model: ' + environment + '/' + id);
      const center = box.getCenter(new THREE.Vector3());
      const direction = atlas === 'footprints' ? new THREE.Vector3(0, 1, .001) : new THREE.Vector3(.38, .39, 1);
      camera.position.copy(direction.normalize().multiplyScalar(120)).add(center);
      camera.lookAt(center);
      camera.updateMatrixWorld();
      let radius = .01;
      for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
        const corner = new THREE.Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse);
        radius = Math.max(radius, Math.abs(corner.x) * h/w, Math.abs(corner.y));
      }
      camera.top = radius * 1.05;
      camera.bottom = -camera.top;
      camera.right = camera.top*w/h;
      camera.left = -camera.right;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
      const x = index%8*w, y = Math.floor(index/8)*h;
      ctx.drawImage(renderer.domElement, x, y, w, h);
      const pixels = ctx.getImageData(x, y, w, h).data;
      if (!pixels.some((v, i) => i%4 === 3 && v > 100)) throw new Error('Empty thumbnail: ' + environment + '/' + id);
      scene.remove(object);
      object.traverse((node) => { if (node.isInstancedMesh) node.dispose(); });
      resources.dispose();
    }
    return sheet.toDataURL('image/webp', .93).split(',')[1];
  } finally {
    sharedResources.dispose();
    animalMaterial.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
}

app.whenReady().then(async () => {
  const rootUrl = pathToFileURL(root + path.sep).href;
  const scripts = ['src/shared/habitat-fauna.js', 'src/shared/habitat-scenery.js', 'src/editor/aquarium-visuals.js'];
  const page = path.join(temporary, 'artwork.html');
  fs.writeFileSync(page, '<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src file:; img-src file:">' +
    scripts.map((file) => '<script src="' + rootUrl + file + '"></script>').join(''));
  const win = new BrowserWindow({ show: false, webPreferences: { partition: 'artwork' } });
  await win.loadFile(page);
  for (const environment of Object.keys(require('../src/shared/habitat-scenery'))) {
    const data = await win.webContents.executeJavaScript(`(${paintSheet})(${JSON.stringify(rootUrl)},${JSON.stringify(environment)})`);
    fs.writeFileSync(path.join(root, 'src/editor/aquarium-artwork', environment+'.webp'), Buffer.from(data, 'base64'));
    console.log('Rendered ' + environment);
  }
  app.quit();
}).catch((error) => { console.error(error); app.exit(1); });
