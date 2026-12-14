'use strict';

// Windows development probe. Use a disposable profile and a private read-only
// grant. Input goes to the test WebContents only, never to the OS input queue.
const { app, BrowserWindow, screen, powerMonitor } = require('electron');
const { setTimeout: wait } = require('node:timers/promises');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { connect, tool } = require('./mcp-check');
const { panelReport, ROUNDS } = require('./mcp-panel-report.cjs');
const { AgentAccess } = require('../src/main/mcp-access');
const { findEdgeDisplay } = require('../src/main/display');
const measurements = require('../src/main/panel-measurement');

if (process.platform !== 'win32' || app.isPackaged || process.argv.slice(2).length) throw new Error('Run npm run check:mcp-panel');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lastra-mcp-panel-'));
app.setPath('userData', directory);
const version = require('../package.json').version;
fs.writeFileSync(path.join(directory, 'profile.json'), JSON.stringify({
  version: 2, name: 'MCP performance', locale: 'en-GB', grid: { cols: 8, rows: 3 },
  pages: [{ id: 'home', name: 'MCP performance', keys: [{
    id: 'probe', label: 'MCP test · 2 min', category: 'app', icon: 'timer',
    action: { type:'sequence', steps:[{type:'delay',ms:80}] },
  }] }],
}));
fs.writeFileSync(path.join(directory, 'deck-navigation.json'), JSON.stringify({
  version:1, view:'keys', page:'home', locked:true, activity:'main',
}));
let recorder, access, client;
measurements.PanelMeasurements = class extends measurements.PanelMeasurements {
  constructor(options) { super(options); recorder = this; }
};

async function until(read, timeout = 12000) {
  const end = Date.now() + timeout;
  do {
    const found = await read();
    if (found) return found;
    await wait(50);
  } while (Date.now() < end);
  throw new Error('Timed out waiting for the test deck');
}

async function exercise(display) {
  const deck = await until(() => BrowserWindow.getAllWindows().find(win =>
    win.isVisible() && !win.webContents.isLoading() && win.webContents.getURL().split('?')[0].endsWith('/renderer/index.html')));
  console.log('Isolated deck window ready');
  const wc = deck.webContents;
  function verify() {
    if (deck.isDestroyed() || !deck.isVisible() || deck.isMinimized() ||
        screen.getDisplayMatching(deck.getBounds()).id !== display.id ||
        ['unknown','locked'].includes(powerMonitor.getSystemIdleState(1))) throw new Error('Test panel unavailable');
  }
  verify();
  await wc.executeJavaScript(`(async () => {
    const api = window.lastra;
    await api.setDeckView('keys');
    if (!(await api.getProfile()).locked) await api.lockPage();
    await api.selectPage('home');
  })()`);
  await wait(1200);
  const locate = () => wc.executeJavaScript(`(() => {
    const key = document.querySelector('#keys .key[data-id="probe"]');
    if (!key || document.hidden) return;
    const r = key.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    return key.contains(document.elementFromPoint(x,y)) ? {x,y,id:1} : null;
  })()`);
  const point = await until(locate);
  console.log('Probe key visible');
  wc.debugger.attach();
  const touch = (type,touchPoints) => wc.debugger.sendCommand('Input.dispatchTouchEvent',{type,touchPoints});
  const read = async name => {
    const at = performance.now();
    await tool(client, name, {});
    return performance.now() - at;
  };
  const timings = { connection: [], providers: [] };
  await client.request('initialize', { protocolVersion:'2025-06-18', capabilities:{}, clientInfo:{name:'Panel check',version:'1'} });
  client.notify('notifications/initialized');
  await read('connection');
  await read('provider_status');
  await wait(2500);
  for (const phase of ['idle','active']) {
    verify();
    recorder.start(phase);
    const { startedAt, endedAt } = recorder.run.state;
    console.log('Panel comparison', phase, 'on', display.label);
    for (let i=0; i<ROUNDS; i++) {
      await wait(Math.max(0, startedAt + 1000 + i*2000 - Date.now()));
      verify();
      if (i === 2) {
        const sample = recorder.run.summary();
        console.log('Initial sample', sample.input.taps.length, sample.input.taps[0]?.outcome, sample.latency.outcomeMs.count);
        assert.equal(sample.input.taps.length, i);
        assert.equal(sample.latency.outcomeMs.count, i);
      }
      // Never send a contact to a different key if a layout or overlay moved.
      assert.deepEqual(await locate(), point, 'The fixture key moved during measurement');
      const workload = async () => {
        if (phase === 'active') {
          timings.connection.push(await read('connection'));
          timings.providers.push(await read('provider_status'));
        }
      };
      await Promise.all([workload(), (async () => {
        await touch('touchStart',[point]);
        await wait(65);
        await touch('touchEnd',[]);
      })()]);
    }
    await wait(Math.max(0, endedAt - Date.now()));
    await until(() => !recorder.run);
    const row = recorder.runs.get(phase);
    console.log(phase, row.input.taps.length, row.latency.outcomeMs, row.input.taps[0]?.outcome, row.setup.view,
      row.setup.keys, row.resources[0].cpuPercent.count, row.input.untaggedCommands);
    assert.equal(row.input.taps.length, ROUNDS);
  }
  verify();
  const report = panelReport(recorder.snapshot(), timings);
  console.log('MCP_PANEL_RESULT ' + JSON.stringify({ ...report, setup: {...report.setup, lastra:version} }));
}

async function finish(error) {
  clearTimeout(deadline);
  if (error) console.error(error.message);
  try {
    await client?.close();
    access?.setEnabled(false);
    if (access) fs.unlinkSync(access.file);
  } finally { app.exit(error ? 1 : 0); }
}

const deadline = setTimeout(() => finish(new Error('Panel check deadline exceeded')), 165000);
app.whenReady().then(async () => {
  const display = findEdgeDisplay(screen.getAllDisplays(), null, 'win32');
  if (!display) throw new Error('Connect the XENEON EDGE first');
  access = new AgentAccess(path.join(directory,'agent-access.json'));
  access.setEnabled(true);
  const credential = access.grant(['providers'], 'main', {durationMs:180000});
  client = connect({ ...process.env, ELECTRON_RUN_AS_NODE:'1', LASTRA_AGENT_CREDENTIAL:credential });
  await exercise(display);
}).then(() => finish(), finish);
process.argv.push('--measure-deck');
require('../src/main/main');
