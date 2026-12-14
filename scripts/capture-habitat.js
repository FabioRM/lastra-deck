// Run with Electron to study one subject frame by frame, before and after a change, with the same
// seed, population, light and a still camera:
//
//   npx electron scripts/capture-habitat.js -- --habitat=terrarium [--stock={"jerboa":2}] [--seed=1234]
//     [--camera=fixed|normal] [--rate=30|60|irregular] [--from=12] [--frames=16] [--every=0.1] [--focus=jerboa] [--zoom=2] [--touch] [--night] [--textures=0] [--clear-floor] [--user]
//     [--furniture=[{"type":"monkeyLadder","x":0,"depth":45,"size":125,"rotation":30}]] [--quality=eco] [--out=out/capture]
//
// It draws the habitat offscreen at 2560 × 720 like the XENEON EDGE, runs it to --from seconds, then
// saves --frames PNG frames --every seconds apart (a small step gives slow motion) and a contact sheet;
// with --focus the sheet shows, at full size, the part of each frame around the first animal of that species,
// magnified --zoom times, and --touch touches the ground right beside it before the first frame, to see its answer.
// --user starts from the profile saved in %APPDATA%\Lastra, so the scene is the one on the panel.
'use strict';

const { app, BrowserWindow } = require('electron');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const args = Object.fromEntries(process.argv.slice(2).filter((arg) => arg.startsWith('--')).map((arg) => {
  const [key, ...value] = arg.slice(2).split('=');
  return [key, value.length ? value.join('=') : 'true'];
}));
const habitat = args.habitat ?? 'terrarium';
const out = path.resolve(root, args.out ?? path.join('out', 'capture', `${habitat}-${Date.now()}`));
const schedule = require('./habitat-review-clock.cjs').captureSchedule({
  rate: args.rate, camera: args.camera, frames: Number(args.frames ?? 16),
  from: Number(args.from ?? 12), every: Number(args.every ?? .1),
});
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'lastra-capture-'));
app.setPath('userData', temporary);
app.commandLine.appendSwitch('enable-unsafe-swiftshader');

let saved = {};
if (args.user) {
  const file = path.join(process.env.APPDATA ?? path.join(os.homedir(), '.config'), 'Lastra', 'aquarium.json');
  try { saved = JSON.parse(fs.readFileSync(file, 'utf8')).settings ?? {}; } catch { saved = {}; }
}
const options = {
  habitat, saved, stock: args.stock ? JSON.parse(args.stock) : null, seed: args.seed ? Number(args.seed) : null,
  schedule,
  clearFloor: Boolean(args['clear-floor']), night: Boolean(args.night), textures: args.textures !== '0', focus: args.focus ?? null, touch: Boolean(args.touch),
  zoom: Math.max(1, Number(args.zoom ?? 1)), furniture: args.furniture ? JSON.parse(args.furniture) : null, quality: args.quality ?? null,
};
const rootUrl = pathToFileURL(root + path.sep).href;
const page = `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#000">
<canvas id="c" style="width:2560px;height:720px;display:block"></canvas>
<script src="${rootUrl}src/shared/habitat-fauna.js"></script>
<script src="${rootUrl}src/shared/habitat-scenery.js"></script>
<script src="${rootUrl}src/shared/aquarium.js"></script>
<script type="module">
const options = ${JSON.stringify(options)};
window.__frames = []; window.__spots = [];
try {
  const { normalizeAquarium, activeHabitat } = window.LastraAquariumSettings;
  const env = options.habitat;
  let settings = normalizeAquarium({ ...options.saved, environment: env, ...(options.quality ? { quality: options.quality } : {}) });
  const habitats = { ...settings.habitats, [env]: { ...settings.habitats[env], plantsOnly: false,
    ...(options.stock ? { stock: options.stock } : {}), ...(options.seed !== null ? { seed: options.seed } : {}),
    ...(options.furniture ? { decorations: options.furniture } : {}),
    ...(options.clearFloor ? { plants: 0, rocks: 0 } : {}),
    texturesEnabled: options.textures } };
  settings = normalizeAquarium({ ...settings, habitats });
  settings = { ...settings, ...activeHabitat(settings) };
  const canvas = document.getElementById('c');
  const { createLandHabitat } = await import('${rootUrl}src/renderer/habitat-scene.mjs');
  const scene = await createLandHabitat(canvas, settings, () => true, { stillCamera: options.schedule.camera === 'fixed' });
  scene.configure(settings);
  scene.setLight(options.night ? { day: 0, twilight: 0, moon: .8 } : { day: 1, twilight: 0, moon: .6 });
  await scene.setTextures?.(options.textures);
  const { steps, start, samples } = options.schedule;
  let tick = 0;
  function advance(end) {
    while (tick < end) scene.draw(steps[tick++ % steps.length], false);
  }
  advance(start.frame);
  if (!tick) scene.draw(0, false);
  const subject = options.focus && options.touch ? scene.locate?.(options.focus) : null;
  if (subject) scene.touchGround(subject.x + .3, subject.z);
  if (options.touch && !subject) throw new Error('Touch requires a visible --focus subject');
  for (const sample of samples) {
    advance(sample.frame);
    window.__frames.push(canvas.toDataURL('image/png'));
    window.__spots.push(options.focus ? scene.locate?.(options.focus) ?? null : null);
  }
  if (options.focus && !window.__spots.some(Boolean)) throw new Error('Focus subject is absent from every frame');
  window.__done = { ok: true, seed: settings.seed, stock: settings.stock, quality: settings.quality, decorations: settings.decorations, spots: window.__spots };
} catch (error) {
  window.__done = { error: String(error && error.stack || error) };
}
</script>`;

app.whenReady().then(async () => {
  const file = path.join(temporary, 'capture.html');
  fs.writeFileSync(file, page);
  const win = new BrowserWindow({ show: false, width: 2560, height: 720, useContentSize: true, enableLargerThanScreen: true,
    webPreferences: { offscreen: true, webSecurity: false, backgroundThrottling: false } });
  win.setContentSize(2560, 720);
  // Shader compile errors and other page errors go to the terminal.
  let shaderError = false;
  win.webContents.on('console-message', (event) => {
    if (/Shader Error|VALIDATE_STATUS|Program Info Log|ERROR: \d+:\d+/.test(event.message)) shaderError = true;
    if (event.level === 'error') console.error(event.message);
  });
  await win.loadFile(file);
  let state;
  for (const started = Date.now(); Date.now() - started < 600000;) {
    state = await win.webContents.executeJavaScript('window.__done ? JSON.stringify(window.__done) : ""');
    if (state) break;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  const result = state ? JSON.parse(state) : { error: 'timed out' };
  if (shaderError) result.error = 'Shader failed during capture';
  if (result.error) {
    console.error(result.error);
    app.exit(1);
    return;
  }
  const frames = JSON.parse(await win.webContents.executeJavaScript('JSON.stringify(window.__frames)'));
  fs.mkdirSync(out, { recursive: true });
  const { camera, rate, start, samples } = schedule;
  const { focus, night, textures, touch, zoom } = options;
  // Only the scene facts needed to compare frames, never the saved profile.
  fs.writeFileSync(path.join(out, 'timing.json'), JSON.stringify({
    habitat, camera, rate, seed: result.seed, stock: result.stock, focus, night, textures, touch, zoom, start,
    ...(options.clearFloor ? {clearFloor:true} : {}),
    quality: result.quality, scenery: createHash('sha256').update(JSON.stringify(result.decorations ?? [])).digest('hex'),
    samples: samples.map((sample, i) => ({ ...sample, subject: result.spots[i] })),
  }, null, 2));
  frames.forEach((data, index) => {
    fs.writeFileSync(path.join(out, `frame-${String(index).padStart(3, '0')}.png`), Buffer.from(data.split(',')[1], 'base64'));
  });
  // A contact sheet: the frames side by side, four to a row, at a quarter of their size.
  const sheet = await win.webContents.executeJavaScript(`(async () => {
    const frames = window.__frames, spots = window.__spots, columns = 4, zoom = ${options.zoom};
    const times = ${JSON.stringify(samples.map(s => s.time.toFixed(3) + ' s'))};
    const focused = spots.some(Boolean), w = focused ? 480 : 640, h = focused ? 270 : 180;
    const canvas = document.createElement('canvas');
    canvas.width = w * columns; canvas.height = h * Math.ceil(frames.length / columns);
    const context = canvas.getContext('2d');
    let last = { u: .5, v: .5 };
    for (let i = 0; i < frames.length; i++) {
      const image = new Image(); image.src = frames[i]; await image.decode();
      const x = (i % columns) * w, y = Math.floor(i / columns) * h;
      if (focused) {
        const spot = spots[i] ?? last; last = spot;
        // The renderer may draw at less than 2560 × 720 (the quality setting), so crop in the image's own pixels.
        const iw = image.naturalWidth, ih = image.naturalHeight;
        const cw = w / zoom, ch = h / zoom;
        const sx = Math.min(iw - cw, Math.max(0, spot.u * iw - cw / 2)), sy = Math.min(ih - ch, Math.max(0, spot.v * ih - ch / 2));
        context.drawImage(image, sx, sy, cw, ch, x, y, w, h);
      } else context.drawImage(image, x, y, w, h);
      const label = [times[i], spots[i]?.state, spots[i]?.gesture, focused && !spots[i] && 'out of view'].filter(Boolean).join(' ');
      context.font = '16px sans-serif';
      context.fillStyle = 'rgba(0,0,0,.7)';
      context.fillRect(x, y, context.measureText(label).width + 16, 26);
      context.fillStyle = '#fff';
      context.fillText(label, x + 8, y + 19);
    }
    return canvas.toDataURL('image/png');
  })()`);
  fs.writeFileSync(path.join(out, 'sheet.png'), Buffer.from(sheet.split(',')[1], 'base64'));
  try { fs.rmSync(temporary, { recursive: true, force: true }); } catch { /* Chromium may still hold the profile */ }
  console.log(`${frames.length} frames and a contact sheet in ${out}`);
  app.exit(0);
});
