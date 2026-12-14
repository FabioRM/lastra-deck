'use strict';

const assert = require('node:assert/strict');
const { setTimeout: wait } = require('node:timers/promises');
const { app, BrowserWindow, screen } = require('electron');
const { SensorPoller } = require('../src/main/sensors');

app.setPath('userData', process.env.LASTRA_CHECK_DIR);
const deadline = setTimeout(() => app.exit(1), 45_000);
let polling = false;
for (const method of ['start', 'stop']) {
  const original = SensorPoller.prototype[method];
  SensorPoller.prototype[method] = function (...args) {
    const result = original.apply(this, args);
    polling = Boolean(this.timer);
    return result;
  };
}

async function until(check, description) {
  const end = Date.now() + 10_000;
  while (!await check()) {
    if (Date.now() > end) throw new Error(description);
    await wait(50);
  }
}

const findWindow = page => BrowserWindow.getAllWindows().find(w => w.webContents.getURL().includes('/' + page + '/index.html'));

app.whenReady().then(() => {
  const primary = screen.getPrimaryDisplay();
  const panel = screen.getAllDisplays().find(d => /xeneon edge/i.test(d.label)) ??
    { ...primary, id: -10, label: 'XENEON EDGE', bounds: { ...primary.bounds, width: 800, height: 225 } };
  const desktop = { ...primary, label: 'Desktop', size: { width: 1920, height: 1080 }, scaleFactor: 1 };
  let attached = false;
  screen.getAllDisplays = () => attached ? [desktop, panel] : [desktop];

  async function check() {
    await until(() => findWindow('editor')?.isVisible(), 'Offline editor did not open');
    assert.equal(findWindow('renderer'), undefined);
    assert.equal(polling, false);
    const editor = findWindow('editor');
    const evaluate = source => editor.webContents.executeJavaScript(source);
    await evaluate("document.querySelector('[data-settings-section=aquarium-settings]').click()");
    const preview = "document.getElementById('aquarium-preview')";
    await until(() => evaluate("!document.getElementById('aquarium-preferences').inert && !" + preview + ".hidden"), 'Missing local preview');
    const gamma = "document.getElementById('aquarium-preferences').elements.namedItem('gamma')";
    const setGamma = value => evaluate(`{ const slider=${gamma}; slider.value=${value}; slider.dispatchEvent(new Event('input',{bubbles:true})); }`);
    const savedGamma = await evaluate(gamma + '.valueAsNumber');
    const draftGamma = savedGamma === 1.21 ? 1.27 : 1.21, nextGamma = savedGamma === 1.14 ? 1.07 : 1.14;
    await setGamma(draftGamma);
    attached = true;
    screen.emit('display-added', {}, panel);
    await until(() => findWindow('renderer')?.isVisible() && polling, 'Connecting did not start the deck and sensors');
    await until(() => evaluate(preview + '.hidden'), 'Local preview still visible with the panel attached');
    assert.equal(await evaluate(gamma + '.valueAsNumber'), draftGamma);
    assert.equal(await evaluate("document.getElementById('aquarium-discard').hidden"), false);
    await until(() => {
      const contents = findWindow('renderer')?.webContents;
      return contents && !contents.isLoading() && contents.executeJavaScript('Boolean(window.LastraWidgets && document.readyState === "complete")');
    }, 'The deck did not finish loading after the simulated connection');
    attached = false;
    screen.emit('display-removed', {}, panel);
    await until(() => !findWindow('renderer') && !polling, 'Unplugging did not release deck and sensors');
    assert.equal(await evaluate(preview + '.hidden'), false);
    assert.equal(await evaluate(gamma + '.valueAsNumber'), draftGamma);
    await evaluate("document.getElementById('aquarium-discard').click()");
    assert.equal(await evaluate(gamma + '.valueAsNumber'), savedGamma);
    await setGamma(nextGamma);
    await evaluate("document.getElementById('aquarium-save').click()");
    await until(() => evaluate(`lastraEditor.getAquarium().then(settings => settings.gamma === ${nextGamma})`), 'One-click save failed');
    console.log('Offline startup, panel hotplug, local preview, draft retention and one-click save verified.');
    clearTimeout(deadline);
    editor.destroy();
    app.quit();
  }
  setImmediate(() => check().catch(error => { console.error(error); app.exit(1); }));
});
require('../src/main/main');
