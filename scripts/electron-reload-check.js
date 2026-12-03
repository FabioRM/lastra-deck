'use strict';

const {app,BrowserWindow,powerMonitor} = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {setTimeout: wait} = require('node:timers/promises');
const directory = process.env.LASTRA_CHECK_DIR;
if (!directory || !fs.existsSync(path.join(directory,'layout.json'))) throw new Error('Run npm run check:electron');
app.setPath('userData',directory);
const { stageRestore } = require('../src/main/configuration-backup');
const watchlist = { version:1, pins:['hardware:cpu'] };
stageRestore(directory, { version:1, files:{'watchlist.json':watchlist} });
const deadline = setTimeout(()=>app.exit(1),60_000);
async function checkFocusAndHabitats(deck) {
  const evaluate = (source) => deck.webContents.executeJavaScript(source);
  const click = (id) => evaluate(`document.getElementById('${id}').click()`);
  const section = (id) => evaluate(`document.querySelector('.tools-sections [aria-controls="${id}"]').click()`);
  const until = async (source) => {
    const due = Date.now() + 5000;
    while (!await evaluate(source)) {
      if (Date.now() >= due) throw new Error('Deck check timed out: ' + source);
      await wait(50);
    }
  };
  const focus = "document.getElementById('pomodoro-break').matches(':modal')";
  await until("document.getElementById('pomodoro-primary').disabled === false && !document.getElementById('dashboard-panel').hidden");
  await click('pomodoro-primary');
  await until(focus);
  await click('pomodoro-focus-stop');
  await until('!' + focus);
  assert.equal(await evaluate("lastra.readDashboardPomodoro().then(r => r.state.status)"), 'idle');
  await click('home-page');
  await until("!document.getElementById('quick-tools-open').hidden");
  await click('quick-tools-open');
  await until("document.getElementById('tools-pomodoro-primary')?.disabled === false");
  await section('tools-habitats');
  for (const [field, value] of [['environment', 'paludarium'], ['species', 'penguin'], ['habitat', 'aurora']]) {
    const select = `document.getElementById('tools-${field}')`;
    await until(`!${select}.disabled`);
    await evaluate(`{ const select = ${select}; select.value = '${value}'; select.dispatchEvent(new Event('change', {bubbles:true})); }`);
    await until(`!${select}.disabled && ${select}.value === '${value}'`);
  }
  await section('tools-time');
  for (let n = 1; n <= 3; n++) {
    assert.equal(await evaluate(`lastra.changeTimers({type:'start', label:'Timer ${n}', durationMs:60000}).then(r => r.ok)`), true);
  }
  const timerPager = "document.querySelector('#tools-timers .tools-pager')";
  await until(`!${timerPager}.hidden`);
  assert.equal(await evaluate("document.querySelectorAll('#tools-timers li:not([hidden])').length"), 2);
  await evaluate(`${timerPager}.lastElementChild.click()`);
  assert.equal(await evaluate("document.querySelectorAll('#tools-timers li:not([hidden])').length"), 1);
  await click('tools-pomodoro-primary');
  await until(focus);
  assert.equal(await evaluate("document.querySelectorAll('#pomodoro-break button').length"), 5);
  assert.equal(await evaluate("document.elementFromPoint(10, 10).closest('dialog')?.id"), 'pomodoro-break');
  assert.equal(await evaluate("lastra.setToolHabitat('species', 'fox').then(r => r.unavailable)"), true);
  assert.equal(await evaluate("lastra.revealDesktop()"), false);
  await click('pomodoro-focus-play');
  await until("!document.getElementById('pomodoro-break-paused').hidden");
  await click('pomodoro-focus-play');
  await until("document.getElementById('pomodoro-break-paused').hidden");
  await click('pomodoro-break-close');
  await until('!' + focus);
  assert.equal(await evaluate("lastra.readDashboardPomodoro().then(r => r.state.status)"), 'running');
  await until("document.getElementById('tools-pomodoro-primary').dataset.action === 'pause'");
  await click('tools-pomodoro-reset');
  await until("document.getElementById('tools-pomodoro-primary').dataset.action === 'start'");
  await section('tools-habitats');
  await click('tools-show-world');
  await until("!document.getElementById('aquarium-panel').hidden");
  await click('home-page');
  await until("!document.getElementById('quick-tools-open').hidden");
  await click('quick-tools-open');
  await click('tools-expand-pet');
  await until("document.getElementById('pet-habitat').matches('[data-expanded][data-habitat=aurora]')");
  await click('pet-expand');
  await click('pet-tab');
  console.log('Tools habitat choices, both focus entry points, exclusive controls, pause, exit and stop verified.');
}
async function check() {
  let deck,editor;
  for (;;) {
    const windows = BrowserWindow.getAllWindows();
    deck = windows.find(w=>w.webContents.getURL().includes('/renderer/index.html'));
    editor = windows.find(w=>w.webContents.getURL().includes('/editor/index.html'));
    if (deck && !deck.webContents.isLoading() && editor &&
        await editor.webContents.executeJavaScript("Boolean(document.querySelector('#profile-fields input[type=text]'))")) break;
    await wait(100);
  }
  const field = "document.querySelector('#profile-fields input[type=text]')";
  await checkFocusAndHabitats(deck);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(directory,'watchlist.json'),'utf8')), watchlist);
  await editor.webContents.executeJavaScript(`{const input=${field}; input.value='Unsaved draft'; input.dispatchEvent(new Event('input',{bubbles:true}));}`);
  assert.equal(await editor.webContents.executeJavaScript("document.querySelector('#save-state').dataset.state"),'dirty');
  const loaded = new Promise(resolve=>deck.webContents.once('did-finish-load',resolve));
  app.emit('second-instance',{},['lastra','--reload']);
  await loaded;
  assert.equal(await editor.webContents.executeJavaScript(field+'.value'),'Unsaved draft');
  assert.equal(await editor.webContents.executeJavaScript("document.querySelector('#save-state').dataset.state"),'dirty');
  assert.equal(JSON.parse(fs.readFileSync(path.join(directory,'layout.json'),'utf8')).name,'Layout');
  console.log('Deck reloaded, editor draft retained.');
  powerMonitor.emit('suspend');
  assert.equal(await deck.webContents.executeJavaScript('lastra.getProfile().then(view=>view.sessionBlocked)'),true);
  powerMonitor.emit('resume');
  if (powerMonitor.getSystemIdleState(1) !== 'locked') {
    assert.equal(await deck.webContents.executeJavaScript('lastra.getProfile().then(view=>view.sessionBlocked)'),false);
  }
  console.log('Suspend and resume events applied to the deck.');
  clearTimeout(deadline);
  editor.destroy();
  app.quit();
}
app.whenReady().then(()=>setImmediate(()=>check().catch(error=>{console.error(error);app.exit(1);})));
require('../src/main/main');
