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
async function checkTextureEditor(editor) {
  const evaluate = source => editor.webContents.executeJavaScript(source);
  const form = "document.getElementById('aquarium-preferences')";
  const toggle = form + ".elements.namedItem('texturesEnabled')";
  const select = form + ".elements.namedItem('environment')";
  const choose = id => evaluate(`{ const select = ${select}; select.value='${id}'; select.dispatchEvent(new Event('change', {bubbles:true})); }`);
  const click = id => evaluate(`document.getElementById('${id}').click()`);
  await evaluate("document.querySelector('[data-desktop-tab=settings]').click(); document.querySelector('[data-settings-section=aquarium-settings]').click()");
  await choose('aquarium');
  assert.equal(await evaluate(toggle + '.checked'), true);
  const gamma=form+".elements.namedItem('gamma')";
  const setGamma = value => evaluate(`{ const slider=${gamma}; slider.value=${value}; slider.dispatchEvent(new Event('input',{bubbles:true})); }`);
  const setEffects=async()=>evaluate(`{
    const controls=${form}.elements;
    controls.namedItem('shadows').value='dynamic';
    controls.namedItem('shadows').dispatchEvent(new Event('input',{bubbles:true}));
    controls.namedItem('ambientOcclusion').click();
    controls.namedItem('smartAnimals').click();
  }`);
  await setEffects();
  await setGamma(1.23);
  const foodOptions = "document.querySelector('[data-feeding-options]').hidden";
  await choose('paludarium');
  assert.equal(await evaluate(foodOptions), false);
  assert.equal(await evaluate("document.getElementById('aquarium-preview-feeding').textContent"), 'Feed the paludarium');
  await click('aquarium-preview-feeding');
  const botanical=form+".elements.namedItem('plantsOnly')";
  await evaluate(botanical+'.click()');
  assert.equal(await evaluate("document.getElementById('aquarium-preview-feeding').hidden"),true);
  assert.equal(await evaluate("document.querySelector('[data-botanical-options]').hidden"),false);
  await evaluate(`{const input=${form}.elements.namedItem('botanicalPlants'); input.value=394; input.dispatchEvent(new Event('change',{bubbles:true}));}`);
  await choose('terrarium');
  assert.equal(await evaluate(botanical+'.checked'),true);
  await choose('paludarium');
  assert.equal(await evaluate(form+".elements.namedItem('botanicalPlants').valueAsNumber"),394);
  await evaluate(botanical+'.click()');
  assert.equal(await evaluate(form+".elements.namedItem('amano').valueAsNumber"),4);
  await choose('rainforest');
  assert.equal(await evaluate(foodOptions), true);
  assert.equal(await evaluate(gamma+'.valueAsNumber'),1.23);
  await click('aquarium-gamma-reset');
  assert.equal(await evaluate(gamma+'.valueAsNumber'),1);
  await choose('aquarium');
  await evaluate(toggle + '.click()');
  await choose('rainforest');
  assert.equal(await evaluate(toggle + '.checked'), true);
  await choose('aquarium');
  assert.equal(await evaluate(toggle + '.checked'), false);
  await setGamma(1.35);
  await click('aquarium-discard');
  await choose('aquarium');
  assert.equal(await evaluate(toggle + '.checked'), true);
  assert.equal(await evaluate(gamma+'.valueAsNumber'),1);
  assert.equal(await evaluate(form+".elements.namedItem('ambientOcclusion').checked"),false);
  assert.equal(await evaluate(form+".elements.namedItem('smartAnimals').checked"),false);
  await setEffects();
  await setGamma(1.18);
  await evaluate(toggle + '.click()');
  await click('habitat-regenerate-all');
  await click('habitat-tab-scenery');
  await evaluate("document.getElementById('habitat-tab-scenery').dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true}))");
  assert.equal(await evaluate("document.activeElement.id"), 'habitat-tab-lighting');
  assert.equal(await evaluate("document.getElementById('habitat-group-lighting').hidden"), false);
  await click('habitat-library-toggle');
  assert.equal(await evaluate("document.getElementById('habitat-configurations').matches(':popover-open')"), true);
  await evaluate("document.getElementById('habitat-name').value='Shadow trial'; document.getElementById('habitat-configurations').hidePopover()");
  await click('aquarium-save');
  const due = Date.now() + 5000;
  while (await evaluate('lastraEditor.getAquarium().then(settings => settings.texturesEnabled)')) {
    if (Date.now() >= due) throw new Error('Aquarium texture choice did not persist');
    await wait(50);
  }
  assert.equal(await evaluate('lastraEditor.getAquarium().then(s => s.habitats.rainforest.texturesEnabled)'),true);
  assert.equal(await evaluate('lastraEditor.getAquarium().then(s => s.gamma)'),1.18);
  assert.deepEqual(await evaluate('lastraEditor.getAquarium().then(s => [s.shadows,s.ambientOcclusion,s.smartAnimals])'),
    ['dynamic',true,true]);
  const [entry] = await evaluate('lastraEditor.getHabitatConfigurations()');
  assert.equal(entry.name, 'Shadow trial');
  assert.equal(new Set([entry.settings, ...Object.values(entry.settings.habitats)].map(h => h.seed)).size, 6);
  await choose('alien');
  await evaluate("document.getElementById('habitat-load').value='Shadow trial'; document.getElementById('habitat-load').dispatchEvent(new Event('change'))");
  assert.equal(await evaluate(select+'.value'), 'aquarium');
  await evaluate("window.confirm=()=>false; document.getElementById('habitat-delete').click()");
  assert.equal((await evaluate('lastraEditor.getHabitatConfigurations()')).length,1);
  await evaluate("window.confirm=()=>true; document.getElementById('habitat-delete').click(); delete window.confirm");
  const deleteDeadline=Date.now()+5000;
  while (!await evaluate("document.getElementById('habitat-load').options.length===1 && document.getElementById('habitat-delete').disabled")) {
    if (Date.now()>=deleteDeadline) throw new Error('Deleting the selected configuration did not update the library');
    await wait(50);
  }
  assert.equal((await evaluate('lastraEditor.getHabitatConfigurations()')).length,0);
  assert.equal(await evaluate('lastraEditor.getAquarium().then(s=>s.environment)'),'aquarium');
  await evaluate("document.querySelector('[data-desktop-tab=profile]').click()");
  console.log('Aquarium textures, shared gamma, habitat drafts, save, discard and deletion verified.');
}

async function checkEditorLayout(editor) {
  const evaluate = source => editor.webContents.executeJavaScript(source);
  const initialSize = editor.getContentSize();
  for (const width of [820, 1024, 1440]) {
    editor.setContentSize(width, 702);
    await wait(100);
    const problems = await evaluate(`(async () => {
      const byId = id => document.getElementById(id);
      const issues = [];
      function fits(element) {
        if (element.scrollWidth > element.clientWidth + 1) issues.push(element.id || element.className);
      }
      document.querySelector('[data-desktop-tab=profile]').click();
      const picker = byId('compact-page-choice');
      if (picker.checkVisibility() !== (innerWidth <= 1060)) issues.push('Page picker breakpoint');
      const original = picker.value;
      for (const value of ['bar:', original]) {
        picker.value = value;
        picker.dispatchEvent(new Event('change'));
        if (byId('pages').querySelector('[aria-pressed=true]')?.dataset.pageId !== value) issues.push('Selected page');
      }
      for (const target of [byId('workspace'), byId('inspector'), document.querySelector('.layout')]) fits(target);
      document.querySelector('[data-desktop-tab=settings]').click();
      for (const control of document.querySelectorAll('[data-settings-section]')) {
        control.click();
        const section = byId(control.dataset.settingsSection);
        if (section.id === 'feeds-settings-panel') {
          const end = performance.now() + 4000;
          while (byId('feeds-fields').disabled && performance.now() < end) await new Promise(resolve => setTimeout(resolve, 25));
        }
        fits(byId('desktop-settings-content'));
        fits(section);
        for (const tab of section.querySelectorAll('.settings-tabs button')) {
          tab.click();
          const pane = byId(tab.getAttribute('aria-controls'));
          if (pane.hidden || pane.parentElement.querySelectorAll(':scope > [data-settings-pane]:not([hidden])').length !== 1) issues.push(tab.id);
          fits(pane);
        }
      }
      document.querySelector('[data-desktop-tab=about]').click();
      fits(byId('about-settings'));
      return issues;
    })()`);
    assert.deepEqual(problems, [], 'Editor layout at ' + width + ' px');
  }
  await evaluate("document.querySelector('[data-desktop-tab=settings]').click(); document.querySelector('[data-settings-section=appearance-settings]').click()");
  await evaluate("document.getElementById('clock-settings-heading').dispatchEvent(new Event('settings:reveal',{bubbles:true}))");
  assert.equal(await evaluate("document.getElementById('clock-settings-heading').checkVisibility()"), true);
  editor.setContentSize(...initialSize);
  await evaluate("document.querySelector('[data-desktop-tab=profile]').click()");
  console.log('Profile navigation, settings sections and About verified at 820, 1024 and 1440 px.');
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
  await checkTextureEditor(editor);
  await checkEditorLayout(editor);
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
