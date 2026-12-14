// Run with Electron (`npm run check:shaders`): draws every habitat, every aquarium preset and every Deck pet
// world and species offscreen, by day and by night, with textures on and off, and fails on any shader that
// does not compile. Node tests cannot see GLSL errors, so run this before a release.
'use strict';

const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'lastra-shaders-'));
app.setPath('userData', temporary);
app.commandLine.appendSwitch('enable-unsafe-swiftshader');

const rootUrl = pathToFileURL(root + path.sep).href;
const page = `<!doctype html><meta charset="utf-8"><body style="margin:0"><canvas id="c" style="width:960px;height:270px"></canvas>
<script src="${rootUrl}src/shared/habitat-fauna.js"></script>
<script src="${rootUrl}src/shared/habitat-scenery.js"></script>
<script src="${rootUrl}src/shared/aquarium.js"></script>
<script type="module">
const report = [];
window.__progress = report;
const draw = async (create, settings, frames, label) => {
  const canvas = document.getElementById('c');
  const scene = await create(canvas, settings, () => true, {});
  for (const night of [false, true]) {
    scene.configure?.({ ...settings, shadows: night ? 'dynamic' : 'static', antialias: night, ambientOcclusion: night });
    scene.setLight(night ? { day: 0, twilight: 0, moon: .8 } : { day: 1, twilight: 0, moon: .6 });
    for (const textures of [true, false]) {
      await scene.setTextures?.(textures);
      for (let frame = 0; frame < frames; frame++) scene.draw(1 / 30, false, frame === 0);
    }
  }
  await scene.setTextures(true);
  for (const antialias of [false, true, false]) {
    scene.configure({ ...settings, antialias, anisotropicFiltering: !antialias });
    scene.draw(0);
    const gl = canvas.getContext('webgl2');
    const error = gl.getError();
    if (error !== gl.NO_ERROR) throw new Error(label + ' WebGL error ' + error);
  }
  scene.dispose?.();
  report.push(label);
};
try {
  const { normalizeAquarium, applyAquariumPreset, activeHabitat, PRESETS } = window.LastraAquariumSettings;
  const { createAquarium } = await import('${rootUrl}src/renderer/aquarium-scene.mjs');
  const { createLandHabitat } = await import('${rootUrl}src/renderer/habitat-scene.mjs');
  const presets = Object.keys(PRESETS ?? {}).length ? Object.keys(PRESETS) : ['reef', 'forest', 'river', 'atoll', 'wreck', 'riverbank', 'pond'];
  for (const preset of presets) {
    const settings = applyAquariumPreset(normalizeAquarium({ environment: 'aquarium', quality: 'balanced' }), preset);
    await draw(createAquarium, settings, 1, 'aquarium ' + preset);
  }
  for (const environment of ['terrarium', 'vivarium', 'paludarium', 'alien', 'rainforest']) {
    let settings = normalizeAquarium({ environment, quality: 'balanced' });
    settings = normalizeAquarium({ ...settings, habitats: { ...settings.habitats, [environment]: { ...settings.habitats[environment], plantsOnly: false } } });
    await draw(createLandHabitat, { ...settings, ...activeHabitat(settings) }, 1, environment);
  }
  const { createPetScene } = await import('${rootUrl}src/renderer/deck-pet-scene.mjs');
  const canvas = document.getElementById('c');
  const pet = createPetScene(canvas);
  pet.resize(960, 270);
  const habitats = ['grove', 'moon', 'tide', 'aurora', 'oasis', 'orbit', 'neon', 'cyber', 'workshop', 'canopy', 'archive'];
  const species = ['fox', 'rabbit', 'cat', 'panda', 'axolotl', 'penguin', 'robodog', 'drone', 'rover'];
  const needs = { fullness: 90, joy: 90, play: 90, energy: 90, hygiene: 90, health: 100 };
  for (const [index, habitat] of habitats.entries()) {
    for (const kind of [species[index % species.length], species[(index + 4) % species.length]]) {
      for (const textures of [true, false]) {
        pet.setWorld({ species: kind, habitat, name: '', motion: true, textures, glow: true, occlusion: true, shadows: true, reflections: true });
        for (const phase of ['day', 'night']) pet.draw(1, true, undefined, false, needs, 'happy', { phase, cloud: .2, wind: .3 });
      }
      report.push('pet ' + habitat + ' ' + kind);
    }
  }
  for (const antialias of [false, true]) {
    const next = pet.setAntialias(antialias);
    pet.resize(960, 270, !antialias);
    pet.draw(2, true, undefined, false, needs, 'happy', { phase: 'day' });
    if (next !== document.getElementById('c') || next.getContext('webgl2').getError()) throw new Error('Deck pet canvas switch failed');
  }
  window.__done = { ok: true, checked: report.length };
} catch (error) {
  window.__done = { error: String(error && error.stack || error) };
}
</script>`;

app.whenReady().then(async () => {
  const file = path.join(temporary, 'check.html');
  fs.writeFileSync(file, page);
  const win = new BrowserWindow({ show: false, width: 960, height: 270, webPreferences: { offscreen: true, webSecurity: false } });
  const errors = [];
  win.webContents.on('console-message', ({ message }) => {
    if (/Shader Error|VALIDATE_STATUS|ERROR: \d+:\d+|Program Info Log/.test(message)) errors.push(message);
  });
  await win.loadFile(file);
  const started = Date.now();
  let state, shown = 0;
  for (;;) {
    state = await win.webContents.executeJavaScript('window.__done ? JSON.stringify(window.__done) : ""');
    const progress = JSON.parse(await win.webContents.executeJavaScript('JSON.stringify(window.__progress ?? [])'));
    for (; shown < progress.length; shown++) console.log('  ' + progress[shown]);
    if (state || Date.now() - started > 600000) break;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  const result = state ? JSON.parse(state) : { error: 'timed out' };
  const done = await win.webContents.executeJavaScript('JSON.stringify(window.__progress ?? [])');
  try { fs.rmSync(temporary, { recursive: true, force: true }); } catch { /* Chromium may still hold the profile */ }
  if (result.error || errors.length) {
    console.error(result.error ?? '');
    for (const message of errors.slice(0, 12)) console.error(message);
    console.error(`Shader check failed after ${JSON.parse(done).length} scenes.`);
    app.exit(1);
    return;
  }
  console.log(`Shaders compile in ${result.checked} scenes.`);
  app.exit(0);
});
