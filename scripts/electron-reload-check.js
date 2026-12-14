'use strict';

const {app,BrowserWindow,powerMonitor} = require('electron');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {setTimeout: wait} = require('node:timers/promises');
const directory = process.env.LASTRA_CHECK_DIR;
if (!directory || !fs.existsSync(path.join(directory,'layout.json'))) throw new Error('Run npm run check:electron');
app.setPath('userData',directory);
// The windowed fixture has its own temporary user data. Drive its session states
// deterministically, including the case where resume occurs while still locked.
let fixtureIdleState = 'active';
Object.defineProperty(powerMonitor,'getSystemIdleState',{value:() => fixtureIdleState});
const { stageRestore, restoreOnLaunch } = require('../src/main/configuration-backup');
const watchlist = { version:1, pins:['hardware:cpu'] };
stageRestore(directory, { version:1, files:{'watchlist.json':watchlist} });
const deadline = setTimeout(()=>app.exit(1),60_000);
async function checkFocusAndHabitats(deck) {
  const evaluate = (source) => deck.webContents.executeJavaScript(source);
  const click = (id) => evaluate(`document.getElementById('${id}').click()`);
  const summary=await evaluate(`(async()=>{
    const host=document.createElement('div'),commands=[];
    const row=(domain,name,state,room='Study')=>({domain,name,room,state,available:state!=='unavailable',details:[],controls:[]});
    const rows=[row('light','Desk','on'),row('light','Shelf','unavailable'),row('sensor','Temperature','21 °C'),
      {...row('climate','Hall climate','heat','Hall'),details:['Current 18°','Target 20°']},
      {...row('scene','Work','unknown'),id:'scene.work',revision:'fixture',controls:[{id:'scene',label:'Activate'}]}];
    const mounted=window.LastraHomeAssistant.mount(host,async()=>({status:'ready',rows}),async command=>{
      commands.push(command.action);
      if(command.action==='control' && !command.confirmation) return {challenge:'fixture'};
    });
    try {
      mounted.setVisible(true);
      for(let i=0;i<100 && !host.querySelector('.ha-cards article');i++) await new Promise(resolve=>setTimeout(resolve,20));
      const choose=label=>[...host.querySelectorAll('button')].find(item=>item.textContent===label).click();
      choose('Room overview');
      const cards=[...host.querySelectorAll('.ha-cards article')].map(card=>card.textContent);
      choose('View room');
      const count=commands.length;
      choose('Activate');
      await new Promise(resolve=>setTimeout(resolve,20));
      choose('Confirm');
      await new Promise(resolve=>setTimeout(resolve,20));
      return {cards,count,controls:commands.filter(action=>action==='control').length};
    } finally {mounted.destroy();}
  })()`);
  assert.equal(summary.count,0);
  assert.equal(summary.controls,2);
  assert.equal(summary.cards.length,2);
  assert.match(summary.cards[0],/Lights on 1 \/ 1.*21 °C/);
  assert.match(summary.cards[1],/Current 18°.*Target 20°/);
  console.log('Two room summaries, offline light, temperature and confirmed scene verified.');
  const section = (id) => evaluate(`document.querySelector('.tools-sections [aria-controls="${id}"]').click()`);
  const until = async (source) => {
    const due = Date.now() + 5000;
    while (!await evaluate(source)) {
      if (Date.now() >= due) {
        const state = await evaluate(`({
          hidden:document.getElementById('dashboard-panel').hidden,
          disabled:document.getElementById('pomodoro-primary').disabled,
          active:window.LastraDeckViews?.active?.id, paused:window.LastraDeckViews?.paused,
          tools:document.getElementById('quick-tools-open').getAttribute('aria-expanded'),
          time:document.getElementById('tools-time').hidden,
          clocks:[...document.querySelectorAll('#tools-timers .widget-timer-time')].map(node=>node.textContent),
          ready:document.readyState,visibility:document.visibilityState,
          feedback:document.getElementById('pomodoro-feedback').textContent
        })`);
        throw new Error('Deck check timed out: ' + source + ' ' + JSON.stringify(state));
      }
      await wait(50);
    }
  };
  const focus = "document.getElementById('pomodoro-break').matches(':modal')";
  await until("document.getElementById('pomodoro-primary').disabled === false && !document.getElementById('dashboard-panel').hidden");
  await until("!document.getElementById('dashboard-wave').hidden");
  assert.equal(await evaluate("document.getElementById('dashboard-wave').getAttribute('aria-pressed')"),'false');
  await evaluate(`(() => {
    const host = document.createElement('div');
    host.id = 'package-test-host';
    document.body.append(host);
    window.testPackage = window.LastraWidgets.mount(host,[{type:'world-clock',id:'fixture',
      layout:{column:0,row:0,cols:1,rows:1},isolation:{version:1,scope:'clock'}}]);
    window.testPackage.setVisible(true);
  })()`);
  await until("document.querySelector('#package-test-host iframe[data-ready]')");
  await evaluate("window.testPackage.destroy(); document.getElementById('package-test-host').remove(); delete window.testPackage");
  await click('dashboard-wave');
  assert.equal(await evaluate("document.getElementById('dashboard-wave').getAttribute('aria-pressed')"),'true');
  await click('dashboard-wave');
  const prompt = { token: 'test', prompt: 'Test input', choices: [], mode: 'text' };
  const button = '#macro-choice-options button';
  deck.webContents.send('key:choice', prompt);
  await until("document.querySelector('#macro-choice[open] .macro-keyboard')");
  await evaluate("document.querySelector('.macro-keyboard button').click()");
  assert.equal(await evaluate("document.querySelector('#macro-choice output').value"), '1');
  await evaluate("document.querySelector('.macro-key-tools button:nth-child(3)').click()");
  assert.equal(await evaluate("document.querySelector('#macro-choice output').value"), '');
  deck.webContents.send('key:choice', { ...prompt, mode: 'multiple', choices: [{ id:'1', label:'One' }, { id:'2', label:'Two' }] });
  await until("document.querySelector('#macro-choice-options button[aria-pressed]')");
  await evaluate("document.querySelectorAll('" + button + "').forEach((el,i) => { if(i<2) el.click(); })");
  assert.equal(await evaluate("document.querySelectorAll('#macro-choice-options button[aria-pressed=true]').length"), 2);
  deck.webContents.send('key:choice', null);
  await until("!document.querySelector('#macro-choice[open], #macro-choice-options button')");
  console.log('Touch keyboard, multi-select and prompt cleanup verified.');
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
  await evaluate(`${timerPager}.firstElementChild.click()`);
  const timerReading = "document.querySelector('#tools-timers li:not([hidden]) .widget-timer-time')?.textContent";
  await until(timerReading);
  await section('tools-habitats');
  const pausedReading = await evaluate(timerReading);
  await wait(1200);
  assert.equal(await evaluate(timerReading), pausedReading);
  await section('tools-time');
  await until(`${timerReading} && ${timerReading} !== ${JSON.stringify(pausedReading)}`);
  await until("document.getElementById('tools-pomodoro-primary').disabled === false");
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
  fs.writeFileSync(path.join(directory,'widget-sources.json'),JSON.stringify({
    version:1,sources:[],frames:[{slot:1,file:path.resolve(__dirname,'../assets/icon.png'),idle:true}],commands:[{id:'sample',label:'Sample OSC',kind:'osc',address:'/test',port:9999,args:[1]}],
  }));
  await evaluate(`{
    const frame = window.LastraFrames.frame({type:'media-frame',settings:{slot:1,fit:'fit',interval:30}});
    document.body.append(frame.root);
    window.testFrame = frame;
    frame.setVisible(true);
  }`);
  await until("window.testFrame.root.querySelector('img.frame-fit')?.naturalWidth > 0");
  await evaluate("window.testFrame.setVisible(false)");
  assert.equal(await evaluate("window.testFrame.root.querySelectorAll('img,video').length"),0);
  await evaluate("window.testFrame.root.remove(); delete window.testFrame;");
  await evaluate(`{
    let count = 0;
    const frame = window.LastraFrames.frame({type:'camera-snapshot',settings:{slot:1,fit:'fit'}},{
      readFrame: () => count++ ? {status:'unavailable'} : window.lastra.readFrame('idle'),
    });
    document.body.append(frame.root);
    window.testFrame = frame;
    frame.setVisible(true);
    if (count) throw Error('Camera fetched before touch');
    frame.root.querySelector('button').click();
  }`);
  await until("window.testFrame.root.querySelector('img')?.naturalWidth > 0");
  const previous = await evaluate("window.testFrame.root.querySelector('img').src");
  await evaluate("window.testFrame.root.querySelector('button').click()");
  await until("!window.testFrame.root.querySelector('button').disabled");
  assert.equal(await evaluate("window.testFrame.root.querySelector('img').src"),previous);
  await evaluate("window.testFrame.setVisible(false); window.testFrame.root.remove(); delete window.testFrame;");
  console.log('Local frame, manual camera refresh, retained snapshot and release on hide verified.');
  await evaluate("window.LastraAppViews.open('connectors')");
  await until("document.querySelector('.connector-view .ha-card button')");
  await evaluate("document.querySelector('.connector-view .ha-card button').click()");
  await until("document.querySelector('.connector-view .ha-question button')");
  await evaluate("document.querySelector('.connector-view .ha-question button:last-child').click()");
  await until("!document.querySelector('.connector-view .ha-question button')");
  await click('home-page');
  console.log('Connector catalog, approval and cancellation without sending verified.');
  await evaluate(`{
    const panel = document.createElement('section');
    document.body.append(panel);
    const sports = window.LastraConnectors.mount(panel,async () => ({status:'ready',competitions:[{
      competition:'Cup',club:'Moon',status:'ready',
      games:[{phase:'live',home:'Moon',away:'Sun',homeScore:2,awayScore:1,kickoff:Date.now()}],
      table:[{rank:1,team:'Moon',points:9,played:3}],
    }]}),async () => {});
    const health = document.createElement('section');
    document.body.append(health);
    const network = window.LastraServiceHealth.mount(health,async () => ({status:'ready',traffic:{down:1048576,up:2048},
      checks:[{id:'gateway',name:'Gateway',kind:'ping',status:'up',history:[{ok:true,echo:true,at:1},{ok:false,echo:false,at:2}],
        latest:{detail:'Echo reply',latencyMs:7,at:3}}]}),async () => {});
    window.liveFixtures = {panel,health,sports,network};
    sports.setVisible(true);
    network.setVisible(true);
  }`);
  await until("window.liveFixtures.panel.textContent.includes('2 : 1') && window.liveFixtures.health.textContent.includes('50.0%')");
  assert.equal(await evaluate("window.liveFixtures.health.textContent.includes('1.0 MiB/s')"),true);
  await evaluate("window.liveFixtures.panel.querySelector('.sports-card button:last-child').click()");
  await until("window.liveFixtures.panel.textContent.includes('1. Moon')");
  await evaluate(`{
    const {panel,health,sports,network} = window.liveFixtures;
    sports.destroy(); network.destroy(); panel.remove(); health.remove(); delete window.liveFixtures;
  }`);
  console.log('Live scores, standings switch, traffic and ICMP loss verified with local fixtures.');
  assert.equal(await evaluate(`(() => {
    const focus = window.LastraWidgetFocus;
    const widget = focus.decorate({root:document.createElement('span'),setVisible(){}},{expandable:true},'Fixture');
    widget.root.dataset.widgetId = 'deck-link-fixture';
    document.body.append(widget.root);
    widget.setVisible(true);
    try {
      if (!focus.link('widget','deck-link-fixture') || !document.querySelector('.widget-focus[open]')) return false;
      if (!focus.link('banner','focus') || !document.querySelector('.widget-focus .widget-status-strip[data-external=focus]')) return false;
      focus.link('banner','clear');
      return !document.querySelector('.widget-focus .widget-status-strip[data-external=focus]');
    } finally { focus.restore(); widget.setVisible(false); widget.root.remove(); }
  })()`),true);
  console.log('External widget focus, temporary banner and clear verified without registering an OS protocol.');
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
  assert.equal(new Set(await evaluate('lastraEditor.getAquarium().then(s => [s, ...Object.values(s.habitats)].map(h => h.seed))')).size, 6);
  // Generate new scenery draws a new scene and keeps the environment, lighting and graphics; the
  // editors stay available to adjust it by hand before it is saved.
  const scene = 'lastraEditor.getAquarium().then(s => JSON.stringify([s.preset, s.stock, s.decorations, s.seed]))';
  const generatedFrom = await evaluate(scene);
  await click('habitat-generate');
  assert.equal(await evaluate("document.getElementById('aquarium-discard').hidden"), false);
  assert.equal(await evaluate(select+'.value'), 'aquarium');
  assert.equal(await evaluate(gamma+'.valueAsNumber'), 1.18);
  await click('habitat-tab-animals');
  assert.equal(await evaluate("document.getElementById('habitat-group-animals').hidden"), false);
  await evaluate(`{const input=${form}.elements.namedItem('clown'); input.value=2; input.dispatchEvent(new Event('change',{bubbles:true}));}`);
  await click('aquarium-save');
  const generatedDue = Date.now() + 5000;
  while (await evaluate(scene) === generatedFrom) {
    if (Date.now() >= generatedDue) throw new Error('Generated scenery was not saved');
    await wait(50);
  }
  assert.deepEqual(await evaluate('lastraEditor.getAquarium().then(s => [s.environment, s.gamma, s.shadows, s.ambientOcclusion, s.smartAnimals, s.stock.clown])'),
    ['aquarium', 1.18, 'dynamic', true, true, 2]);
  await evaluate("document.querySelector('[data-desktop-tab=profile]').click()");
  console.log('Aquarium textures, shared gamma, habitat drafts, generated scenery, manual edits, save and discard verified.');
}

async function checkEditorLayout(editor, deck) {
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
  const saver = "document.querySelector('#appearance-controls input[name=powerSaver]')";
  assert.equal(await evaluate(saver + '.checked'), false);
  const deckEval = source => deck.webContents.executeJavaScript(source);
  const sky = "document.getElementById('feeds-weather').hasAttribute('data-motion')";
  await deckEval('LastraFeeds.setOpen(true)');
  assert.equal(await deckEval(sky), true);
  for (const enabled of [true, false]) {
    await evaluate(saver + '.click()');
    const deadline = Date.now() + 3000;
    while (await evaluate("document.getElementById('appearance-controls').inert")) {
      if (Date.now() > deadline) throw new Error('Power saver change timed out');
      await wait(25);
    }
    assert.equal(await evaluate("lastraEditor.getAppearance().then(value => value.powerSaver)"), enabled);
    deck.webContents.send('deck:window-visibility', false);
    assert.equal(await deckEval(sky), !enabled);
    deck.webContents.send('deck:window-visibility', true);
    assert.equal(await deckEval(sky), true);
  }
  await deckEval('LastraFeeds.setOpen(false)');
  editor.setContentSize(...initialSize);
  await evaluate("document.querySelector('[data-desktop-tab=profile]').click()");
  console.log('Profile navigation, settings sections and About verified at 820, 1024 and 1440 px.');
}

async function checkPageBuilder(editor) {
  const evaluate = source => editor.webContents.executeJavaScript(source).catch(error => {
    throw Error('Builder check failed at ' + source, {cause:error});
  });
  const click = id => evaluate("document.getElementById('" + id + "').click()");
  const until = async expression => {
    const end = performance.now() + 5000;
    while (!await evaluate(expression)) {
      if (performance.now() > end) throw Error('Builder check timed out at ' + expression + ' ' + await evaluate("document.getElementById('builder-message').textContent"));
      await wait(50);
    }
  };
  const reviewed = "!document.getElementById('builder-apply').disabled";
  const closed = "!document.getElementById('page-builder').open";
  const before = await evaluate('JSON.stringify(draft)');
  const dialogs = require('electron').dialog;
  const {showOpenDialog,showSaveDialog} = dialogs;
  const portablePath = path.join(directory,'sample.lastrashare');
  dialogs.showOpenDialog = async()=>({canceled:false,filePaths:[portablePath]});
  dialogs.showSaveDialog = async()=>({canceled:false,filePath:portablePath});
  const applyExchange = () => evaluate("document.querySelector('[data-exchange-confirm]').click()");
  try {
    await click('export-exchange');
    await until("document.querySelector('[data-exchange-details] input[type=checkbox]')");
    await evaluate(`document.querySelector('[data-exchange-details] input[type=checkbox]').click();
      document.querySelectorAll('[data-exchange-details] input[type=password]').forEach(node=>node.value='portable test passphrase')`);
    await applyExchange();
    await until("document.querySelector('[data-exchange-confirm]').hidden");
    assert.equal(JSON.parse(fs.readFileSync(portablePath,'utf8')).format,'lastra.portable.v1');
    await evaluate("document.querySelector('[data-exchange-cancel]').click()");
    await wait(60);
    await click('import-exchange');
    await until("document.querySelector('[data-exchange-details] input[type=password]')");
    await evaluate("document.querySelector('[data-exchange-details] input[type=password]').value='portable test passphrase'");
    await applyExchange();
    await until("document.querySelector('[data-exchange-details] h3')");
    await evaluate("document.querySelector('[data-exchange-cancel]').click()");
    await wait(60);
    await click('share-theme');
    await applyExchange();
    await until("!document.getElementById('profile-exchange').open");
    await wait(60);
    await click('import-exchange');
    await until("document.querySelector('[data-exchange-details] details[open]')");
    await applyExchange();
    await until("!document.getElementById('profile-exchange').open");
    assert.equal(await evaluate('JSON.stringify(draft)'),before);
    console.log('Encrypted exchange, cancel, theme export and import without profile changes verified.');
  } finally { Object.assign(dialogs,{showOpenDialog,showSaveDialog}); }
  async function racing() {
    await click('profile-templates-open');
    await until("document.querySelector('#template-choices [data-id=sim-racing]')");
    await evaluate("document.querySelector('#template-choices [data-id=sim-racing]').click()");
    await evaluate("{const p=document.getElementById('template-page');p.value='acc-pit';p.dispatchEvent(new Event('change'));}");
  }
  await racing();
  await click('template-app-preview');
  await until("!document.getElementById('template-app-install').hidden");
  assert.match(await evaluate("document.getElementById('template-app-review').textContent"),/Alt\+L/);
  await click('template-app-install');
  await until("document.getElementById('template-app-review').textContent.includes('driving-acc-pit-v2')");
  assert.equal(await evaluate('JSON.stringify(draft)'),before);
  await click('template-one');
  await until("!document.getElementById('profile-templates').open");
  assert.equal(await evaluate('currentPage().templateOrigin.source'),'acc-pit');
  await racing();
  assert.equal(await evaluate("document.getElementById('template-copy').options.length"),2);
  await click('template-close');
  await click('undo');
  assert.equal(await evaluate('JSON.stringify(draft)'),before);
  console.log('Versioned driving pack, isolated Apps install, copy comparison and undo verified.');
  await until("!busy && !document.getElementById('page-builder-open').disabled");
  await click('page-builder-open');
  await until("document.getElementById('page-builder').open");
  await evaluate("document.getElementById('builder-description').value = 'meteo CPU RAM timer musica'");
  await click('builder-prepare');
  await until(reviewed);
  assert.equal(await evaluate('JSON.stringify(draft)'), before);
  await click('builder-apply');
  await until(closed);
  assert.equal(await evaluate('draft.pages.at(-1).widgets.some(w=>w.type==="weather")'),true);
  await click('undo');
  assert.equal(await evaluate('JSON.stringify(draft)'),before);
  await until("!busy && !document.getElementById('page-builder-open').disabled");
  await click('page-builder-open');
  await until("document.getElementById('page-builder').open");
  await evaluate("{const mode=document.getElementById('builder-mode');mode.value='record';mode.dispatchEvent(new Event('change'));}");
  await click('builder-record');
  await evaluate("document.getElementById('page-builder').dispatchEvent(new Event('close'))");
  await until("Boolean(document.querySelector('#builder-choices button'))");
  await evaluate("document.querySelector('#builder-choices button').click()");
  await click('builder-delay');
  await click('builder-record');
  await click('builder-prepare');
  await until(reviewed);
  await click('builder-apply');
  await until(closed);
  assert.deepEqual(await evaluate('currentPage().keys.find(k=>k?.action?.type==="sequence").action.steps.map(s=>s.type)'),['hotkey','delay']);
  await click('undo');
  assert.equal(await evaluate('JSON.stringify(draft)'),before);
  console.log('Page description, record-only taps, preview, approval and undo verified.');
  const sample = require('../extensions/lastra-widgets/sample/manifest.json');
  await click('page-builder-open');
  await evaluate(`(() => {
    const mode = document.getElementById('builder-mode');
    mode.value = 'package';
    mode.dispatchEvent(new Event('change'));
    const transfer = new DataTransfer();
    transfer.items.add(new File([JSON.stringify(${JSON.stringify(sample)})],'sample.lastrawidget'));
    const file = document.getElementById('builder-file');
    file.files = transfer.files;
    file.dispatchEvent(new Event('change'));
  })()`);
  await until("document.querySelectorAll('#builder-options select').length === 2");
  assert.ok(await evaluate("document.getElementById('builder-warnings').children.length >= 5"));
  await evaluate("{const input=document.querySelector('#builder-options select');input.selectedIndex=0;input.dispatchEvent(new Event('change'));}");
  await click('builder-prepare');
  await until(reviewed);
  await click('builder-apply');
  await until(closed);
  assert.equal(await evaluate('currentPage().widgets[0].settings.format'),'12');
  assert.equal(await evaluate('currentPage().widgets[0].isolation.scope'),'clock');
  assert.equal(await evaluate('currentPage().keys.find(Boolean).action.key'),'playpause');
  await click('undo');
  assert.equal(await evaluate('JSON.stringify(draft)'),before);
  console.log('Widget package permission review, settings, preview and undo verified.');
  await click('community-open');
  await until("document.getElementById('community-list').options.length>300");
  await evaluate(`(() => {
    const field=document.getElementById('community-search');
    field.value='Adobe Photoshop';
    field.dispatchEvent(new Event('input'));
  })()`);
  await until("!document.getElementById('community-add').disabled");
  await click('community-add');
  assert.equal(await evaluate("currentPage().keys.find(Boolean).action.type"),'hotkey');
  await click('undo');
  assert.equal(await evaluate('JSON.stringify(draft)'),before);
  await click('community-open');
  await until("!document.getElementById('community-files').disabled");
  await evaluate(`(() => {
    const transfer=new DataTransfer();
    transfer.items.add(new File([JSON.stringify(${JSON.stringify(sample)})],'clock.lastrawidget'));
    const field=document.getElementById('community-files');
    field.files=transfer.files;
    field.dispatchEvent(new Event('change'));
  })()`);
  await until("document.querySelector('#community-list option')?.textContent.includes('clock.lastrawidget')");
  await evaluate(`(() => {
    const field=document.getElementById('community-list');
    field.selectedIndex=0;
    field.dispatchEvent(new Event('change'));
  })()`);
  await until("!document.getElementById('community-add').disabled");
  assert.ok(await evaluate("document.getElementById('community-review').textContent.includes('Unsigned')"));
  await click('community-add');
  await until("!document.getElementById('community').open");
  assert.equal(await evaluate('currentPage().widgets[0].isolation.scope'),'clock');
  await click('undo');
  assert.equal(await evaluate('JSON.stringify(draft)'),before);
  console.log('Community search, guarded shortcut pack, local widget review and draft undo verified.');
  await evaluate(`(() => {
    const transfer=new DataTransfer();
    transfer.items.add(new File(['Hot Key,Owner\\nCtrl+Alt+E,example'],'hotkeys.csv'));
    const field=document.querySelector('#shortcut-observations input');
    field.files=transfer.files;
    field.dispatchEvent(new Event('change'));
  })()`);
  await until("document.querySelector('#shortcut-observations span').textContent.includes(' · 1 · ')");
  await evaluate("document.querySelector('#shortcut-observations button').click()");
  await until("document.querySelector('#shortcut-observations span').textContent.includes(' · 0 · ')");
  console.log('Session-only keyboard observations imported and cleared.');
  await evaluate('showShortcutPacks()');
  for(const [pack,filename,body,expected] of [
    ['codex-cli','keymap.toml','[tui.keymap.global]\nopen_agents = "alt-a"','same'],
  ]) {
    await evaluate(`(() => {
      packChoice.value=${JSON.stringify(pack)};
      packChoice.dispatchEvent(new Event('change'));
      document.getElementById('compare-shortcuts').click();
      const transfer=new DataTransfer();
      transfer.items.add(new File([${JSON.stringify(body)}],${JSON.stringify(filename)}));
      const field=document.querySelector('#shortcut-comparison input[type=file]');
      field.files=transfer.files;
      field.dispatchEvent(new Event('change'));
    })()`);
    await until(`!!document.querySelector('#shortcut-comparison li[data-result=${expected}] button')`);
    assert.equal(await evaluate("document.querySelector('[data-terminal-help]').hidden"),false);
    await evaluate("document.getElementById('shortcut-comparison').close()");
    await until("!document.querySelector('#shortcut-comparison li')");
  }
  console.log('Codex terminal overrides reviewed without changing the draft.');
  await evaluate(`(() => {
    packChoice.value='intellij-windows-reference';
    packChoice.dispatchEvent(new Event('change'));
    document.getElementById('compare-shortcuts').click();
    const transfer = new DataTransfer();
    transfer.items.add(new File(['Command,Context,Shortcut\\nGo to Next Toolbar Menu,Code floating toolbar,Tab\\n<em>local</em>,Other,X'],'fixture.csv'));
    const field = document.querySelector('#shortcut-comparison input[type=file]');
    field.files = transfer.files;
    field.dispatchEvent(new Event('change'));
  })()`);
  await until("!!document.querySelector('#shortcut-comparison li[data-result=same]')");
  assert.equal(await evaluate("document.querySelector('#shortcut-comparison li[data-result=unknown] strong').textContent"),'<em>local</em>');
  assert.equal(await evaluate("!!document.querySelector('#shortcut-comparison em')"),false);
  await evaluate("document.querySelector('#shortcut-comparison li[data-result=same] button').click()");
  await until("!document.querySelector('#shortcut-comparison li')");
  assert.equal(await evaluate("document.getElementById('shortcut-detail').hidden"),false);
  await click('close-shortcut-packs');
  assert.equal(await evaluate('JSON.stringify(draft)'),before);
  console.log('Local shortcut comparison, catalog jump and clearing without changing the draft verified.');
  if (process.platform === 'win32') {
    const steam = path.join(directory,'Steam fixture');
    const apps = path.join(steam,'steamapps');
    fs.mkdirSync(path.join(apps,'common','Test Game'),{recursive:true});
    fs.writeFileSync(path.join(apps,'appmanifest_4589.acf'),'"AppState"\n{\n"appid" "4589"\n"name" "Test Game"\n"StateFlags" "4"\n"installdir" "Test Game"\n}');
    const cache = path.join(steam,'appcache','librarycache');
    fs.mkdirSync(cache,{recursive:true});
    fs.copyFileSync(path.join(__dirname,'../assets/tray.png'),path.join(cache,'4589_header.jpg'));
    const original = process.env.LASTRA_STEAM_DIR;
    process.env.LASTRA_STEAM_DIR = steam;
    try {
      await click('page-builder-open');
      await evaluate("{const mode=document.getElementById('builder-mode');mode.value='steam';mode.dispatchEvent(new Event('change'));}");
      await until("!!document.querySelector('#builder-choices input')");
      await evaluate("document.querySelector('#builder-choices input').click()");
      await click('builder-prepare');
      await until(reviewed);
      await click('builder-apply');
      await until(closed);
      assert.equal(await evaluate('currentPage().keys[0].action.target'),'steam://run/4589');
      assert.ok(await evaluate("currentPage().keys[0].image.startsWith('data:image/png;base64,')"));
      const samplePage = await evaluate('JSON.stringify(draft)');
      await evaluate("document.getElementById('live-preview').open=true");
      await click('preview-edit-layout');
      await click('preview-live-readings');
      const tile = "document.querySelector('.preview-layout-tile')";
      const press = (part,key) => evaluate(tile+".querySelector('.preview-layout-"+part+"').dispatchEvent(new KeyboardEvent('keydown',{key:'"+key+"',bubbles:true}))");
      await until(tile+"?.dataset.column==='0'");
      await press('move','ArrowLeft');
      assert.equal(await evaluate('JSON.stringify(draft)'),samplePage);
      await press('move','ArrowRight');
      await until(tile+"?.dataset.column==='1'");
      assert.equal(await evaluate('currentPage().keys[1].action.target'),'steam://run/4589');
      await press('resize','ArrowRight');
      await until(tile+"?.dataset.cols==='2'");
      assert.equal(await evaluate('currentPage().keys[1].span.cols'),2);
      assert.ok(await evaluate("document.getElementById('preview-layout-status').textContent.includes('2 × 1')"));
      await evaluate("{const mode=document.getElementById('preview-source');mode.value='active';mode.dispatchEvent(new Event('change'));}");
      await until("document.getElementById('preview-edit-layout').disabled && document.getElementById('preview-layout-overlay').hidden");
      await evaluate("document.getElementById('live-preview').open=false");
      await click('undo');
      await click('undo');
      assert.equal(await evaluate('JSON.stringify(draft)'),samplePage);
      console.log('Wide draft clone rejected overflow, moved, resized, disabled editing on live deck and undid both edits.');
      await click('undo');
      assert.equal(await evaluate('JSON.stringify(draft)'),before);
      console.log('Steam fixture, cached cover, page generation and undo verified.');
    } finally {
      if (original === undefined) delete process.env.LASTRA_STEAM_DIR;
      else process.env.LASTRA_STEAM_DIR = original;
    }
  }
  await evaluate("activateSlot(0)");
  await until("Boolean(document.getElementById('key-style-select'))");
  await evaluate("{const mode=document.getElementById('key-style-select');mode.value='custom';mode.dispatchEvent(new Event('change'));}");
  await until("Boolean(document.querySelector('.key-style-sample[data-key-style-position]'))");
  await evaluate("document.getElementById('key-style-name').value='Sample'");
  await click('key-style-save');
  assert.equal(await evaluate("draft.keyStyles.at(-1).name"),'Sample');
  await click('undo');
  await click('undo');
  assert.equal(await evaluate('JSON.stringify(draft)'),before);
  console.log('Custom key preview, reusable style and undo verified.');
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
  // Keep foreground-based page changes from dismissing Quick tools while the timer view is hidden.
  const toolsLocked=await deck.webContents.executeJavaScript('lastra.getProfile().then(profile=>profile.locked)');
  if (!toolsLocked) await deck.webContents.executeJavaScript('lastra.lockPage()');
  try { await checkFocusAndHabitats(deck); }
  finally { if (!toolsLocked) await deck.webContents.executeJavaScript('lastra.lockPage()'); }
  await deck.webContents.executeJavaScript(`(async () => {
    const get = id=>document.getElementById('ppt-'+id);
    const until = async fn=>{
      for (let i=0;i<80 && !fn();i++) await new Promise(resolve=>setTimeout(resolve,30));
      if (!fn()) throw Error('PowerPoint UI timed out at '+fn);
    };
    window.LastraPowerPoint.open();
    await until(()=>get('position').textContent==='1 / 2');
    if (!get('previous').disabled || get('clock').textContent!=='1:12' || !get('text').hidden)
      throw Error('Unexpected PowerPoint initial state');
    get('next').click();
    await until(()=>get('next').disabled && get('position').textContent==='2 / 2');
    get('notes').click();
    await until(()=>get('text').textContent==='Test speaker notes');
    get('black').click();
    await until(()=>get('black').getAttribute('aria-pressed')==='true');
    get('close').click();
    await until(()=>get('text').hidden && !get('notes').checked);
  })()`);
  await require('./electron-check-touch-tools')(deck);
  await checkTextureEditor(editor);
  await checkEditorLayout(editor, deck);
  await editor.webContents.executeJavaScript(`(async () => {
    const byId = id => document.getElementById(id);
    const form = byId('surface-form');
    const ready = async () => {
      for (let i=0; i<100 && (form.inert || !form.querySelector('select')); i++)
        await new Promise(resolve => setTimeout(resolve,25));
      if (!form.querySelector('select')) throw Error('Surface form unavailable ' + byId('surface-status').textContent);
    };
    if (!byId('monitoring-source').disabled || byId('monitoring-batteries').checked ||
        byId('monitoring-source').value!=='off') throw Error('External sensor providers should be off in the test window');
    byId('companion-open').click();
    await ready();
    if (![...form.querySelectorAll('option')].some(item => item.value === '127.0.0.1') || form.querySelector('code'))
      throw Error('Companion should start offline');
    byId('surface-close').click();
    byId('schedule-open').click();
    await ready();
    const flags = () => [...form.querySelectorAll('input[type=checkbox]')];
    if (flags().length !== 2 || flags().some(flag => flag.checked)) throw Error('Night mode requires opt-in');
    for (const enabled of [true,false]) {
      flags()[0].click();
      form.querySelector('button').click();
      await ready();
      const saved = await window.lastraEditor.nightSchedule();
      if (!saved.ok || saved.state.enabled !== enabled || saved.state.hardware) throw Error('Night settings not saved');
    }
    byId('surface-close').click();
  })()`);
  await editor.webContents.executeJavaScript(`(async () => {
    const get = id=>document.getElementById(id);
    async function until(fn) {
      for (let i=0;i<120 && !fn();i++) await new Promise(resolve=>setTimeout(resolve,25));
      if (!fn()) throw Error('Onboarding failed at '+fn+' '+get('welcome-status').textContent);
    }
    const original = JSON.stringify(draft);
    get('welcome-setup').click();
    await until(()=>get('welcome').open);
    const selects = get('welcome-body').querySelectorAll('select');
    if (!selects[0].disabled || selects[0].options.length < 2) throw Error('Expected display inventory');
    selects[1].value='meetings';
    get('welcome-buttons').querySelector('button').click();
    await until(()=>get('profile-templates').open && get('template-name').textContent.includes('Meetings'));
    get('template-close').click();
    if (JSON.stringify(draft)!==original) throw Error('Starter changed draft');
    get('welcome-tour').click();
    for (let index=1;index<=4;index++) {
      if (get('welcome-status').textContent!==index+' / 4') throw Error('Tour step missing');
      get('welcome-buttons').lastElementChild.click();
    }
    if (get('welcome').open) throw Error('Tour failed to finish');
    get('welcome-notes').click();
    await until(()=>get('welcome').open && get('welcome-body').querySelector('strong'));
    get('welcome-close').click();
    get('settings-surfaces').click();
    await until(()=>get('surfaces').open && get('surfaces-status').textContent && !get('surfaces-status').textContent.includes('wait'));
    if (get('surfaces-devices-list').children.length || get('surfaces-status').textContent.includes('mapping file')) throw Error('Unexpected MIDI setup');
    get('surfaces-close').click();
    get('settings-accounts').click();
    for (const kind of ['slack','microsoft365','jellyfin','youtube-live','twitch']) {
      const selector=get('connections-kind');
      selector.value=kind;
      selector.dispatchEvent(new Event('change'));
      await until(()=>!selector.disabled && get('connections-form').querySelector('input[type=password]'));
      if (get('connections-status').textContent) throw Error('Account list failed');
      const fields=get('connections-form');
      if (fields.querySelector('input[type=password]').value || fields.querySelector(':checked')) throw Error('Unsafe account defaults');
      fields.querySelector('input[type=password]').value='example-disabled';
    }
    get('connections-close').click();
    await until(()=>!get('connections-form').children.length);
    get('settings-integrations').click();
    await until(()=>document.querySelectorAll('[data-setup-choices] button').length===7);
    document.querySelectorAll('[data-setup-choices] button')[4].click();
    if (document.querySelectorAll('.integration-checks input').length!==2) throw Error('Project setup fields unavailable');
    document.querySelector('[data-setup-close]').click();
    document.querySelector('[data-desktop-tab=profile]').click();
  })()`);
  const picker = require('electron').dialog;
  const openFolder = picker.showOpenDialog;
  const folder = path.join(directory,'sample-files');
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder,'storage-example.txt'),'Fixture');
  picker.showOpenDialog = async()=>({canceled:false,filePaths:[folder]});
  try {
    await editor.webContents.executeJavaScript(`(async () => {
      const byId=id=>document.getElementById('storage-'+id);
      byId('open').click();
      byId('options').firstElementChild.click();
      for (let i=0;i<100 && !byId('body').querySelector('svg rect');i++) await new Promise(resolve=>setTimeout(resolve,25));
      if (!byId('body').querySelector('svg rect') || !byId('body').textContent.includes('storage-example.txt'))
        throw Error('Storage map missing '+byId('status').textContent);
      byId('close').click();
    })()`);
  } finally { picker.showOpenDialog = openFolder; }
  await checkPageBuilder(editor);
  const oldSize = deck.getContentSize();
  // The earlier swipe and foreground-app checks can leave another page selected.
  // Pin the fixture page for both measurements so foreground changes cannot replace it.
  const hadLock = await deck.webContents.executeJavaScript(`(async () => {
    const api = window.lastra;
    await api.setDeckView('keys');
    const {locked} = await api.getProfile();
    if (!locked) await api.lockPage();
    await api.selectPage('home');
    return locked;
  })()`);
  for (const [width,height] of [[1024,768],[768,1024]]) {
    deck.setContentSize(width,height);
    const deadline=performance.now()+5000;
    let stable=0, measured;
    while (stable<2 && performance.now()<deadline) {
      measured=await deck.webContents.executeJavaScript(`(() => {
        const stage=document.getElementById('stage');
        const key=document.querySelector('#keys .key[data-id="wide"]');
        const area=stage.getBoundingClientRect();
        const bounds=key?.getBoundingClientRect();
        const fits=stage.hasAttribute('data-tablet') && Math.abs(area.width-innerWidth)<2 &&
          Math.abs(area.height-innerHeight)<2 && bounds?.width>50 && bounds.left>=0 && bounds.right<=innerWidth &&
          bounds.top>=0 && bounds.bottom<=innerHeight;
        return {fits,innerWidth,innerHeight,stage:area.toJSON(),key:bounds?.toJSON()};
      })()`);
      // Windows can round the requested content size by one CSS pixel at fractional scale.
      const resized=Math.abs(measured.innerWidth-width)<=1 && Math.abs(measured.innerHeight-height)<=1;
      stable=measured.fits && resized ? stable+1 : 0;
      if (stable<2) await wait(50);
    }
    assert.equal(stable,2,'Tablet projection at '+width+'x'+height+' '+JSON.stringify(measured));
  }
  deck.setContentSize(...oldSize);
  await require('./electron-check-rehearsal')(deck);
  if (!hadLock) await deck.webContents.executeJavaScript("window.lastra.lockPage()");
  console.log('The same wide key fits landscape and portrait tablet layouts.');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(directory,'watchlist.json'),'utf8')), watchlist);
  await editor.webContents.executeJavaScript(`{const input=${field}; input.value='Unsaved draft'; input.dispatchEvent(new Event('input',{bubbles:true}));}`);
  assert.equal(await editor.webContents.executeJavaScript("document.querySelector('#save-state').dataset.state"),'dirty');
  const loaded = new Promise(resolve=>deck.webContents.once('did-finish-load',resolve));
  // Exercise the real lock handoff. Keep the primary's event loop free to handle the request.
  const reload = promisify(execFile)(process.execPath, ['.', '--reload', '--user-data-dir=' + directory],
    { cwd: path.resolve(__dirname, '..'), timeout: 15_000, windowsHide: true });
  const [, result] = await Promise.all([loaded, reload]);
  assert.doesNotMatch(result.stderr, /GPU Cache Creation failed|Unable to create cache/i);
  assert.equal(await editor.webContents.executeJavaScript(field+'.value'),'Unsaved draft');
  assert.equal(await editor.webContents.executeJavaScript("document.querySelector('#save-state').dataset.state"),'dirty');
  assert.equal(JSON.parse(fs.readFileSync(path.join(directory,'layout.json'),'utf8')).name,'Layout');
  console.log('Deck reloaded, editor draft retained.');
  powerMonitor.emit('suspend');
  assert.equal(await deck.webContents.executeJavaScript('lastra.getProfile().then(view=>view.sessionBlocked)'),true);
  fixtureIdleState = 'locked';
  powerMonitor.emit('resume');
  assert.equal(await deck.webContents.executeJavaScript('lastra.getProfile().then(view=>view.sessionBlocked)'),true);
  assert.equal(await deck.webContents.executeJavaScript('lastra.readDashboardPomodoro().then(result=>result.ok)'),false);
  fixtureIdleState = 'active';
  powerMonitor.emit('unlock-screen');
  assert.equal(await deck.webContents.executeJavaScript('lastra.getProfile().then(view=>view.sessionBlocked)'),false);
  assert.equal(await deck.webContents.executeJavaScript('lastra.readDashboardPomodoro().then(result=>result.ok)'),true);
  console.log('Suspend, locked resume, blocked input and simulated unlock verified on the test deck.');
  const cancelDir = fs.mkdtempSync(path.join(directory,'cancel-'));
  stageRestore(cancelDir,{version:2,files:{'watchlist.json':watchlist,'profile-work.json':{keys:[]}}});
  const restoring = restoreOnLaunch(cancelDir,reason=>assert.fail(reason),{
    BrowserWindow,root:path.resolve(__dirname,'..'),italian:true,
  });
  const panel = BrowserWindow.getAllWindows().find(item=>item!==deck && item!==editor &&
    item.getTitle()==='Ripristino di Lastra');
  assert.ok(panel);
  const due=Date.now()+5000;
  while (!fs.existsSync(path.join(cancelDir,'watchlist.json')) && Date.now()<due) await wait(20);
  assert.equal(await panel.webContents.executeJavaScript('document.querySelector("progress").max'),2);
  await panel.webContents.executeJavaScript("document.querySelector('button').click()").catch(error=>{
    if (!panel.isDestroyed()) throw error;
  });
  await restoring;
  assert.deepEqual(fs.readdirSync(cancelDir),[]);
  console.log('Startup restore and progress-window cancellation with rollback verified in isolated folders.');
  clearTimeout(deadline);
  editor.destroy();
  app.quit();
}
app.whenReady().then(()=>setImmediate(()=>check().catch(error=>{console.error(error);app.exit(1);})));
// The isolated deck must never attach to an Office session on the host.
require('../src/main/powerpoint').PowerPoint.prototype.request = (() => {
  let index=1,black=false;
  return async command=>{
    if (command.scope!=='show') return null;
    if (command.action==='next') index++;
    if (command.action==='black') black=!black;
    return {kind:'show',index,total:2,black,elapsed:72,notes:command.notes?'Test speaker notes':''};
  };
})();
require('../src/main/main');
