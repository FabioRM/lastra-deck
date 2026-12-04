'use strict';

const { spawn } = require('node:child_process');
const { watch } = require('node:fs');
const path = require('node:path');
const { linuxSession } = require('../src/main/desktop-linux');

const args = process.argv.slice(2);
const xwayland = process.platform === 'linux' && process.env.DISPLAY && ['gnome', 'kde'].includes(linuxSession());
// Chromium selects Ozone before loading the Electron main script.
const switches = xwayland ? ['--ozone-platform=x11'] : [];
const appArgs = xwayland ? args.filter((arg) => !arg.startsWith('--ozone-platform=')) : args;
const child = spawn(require('electron'), [...switches, '.', ...appArgs], { stdio: 'inherit' });
if (args.includes('--live')) {
  let reload;
  const watchers = ['renderer', 'editor', 'shared'].map((directory) =>
    watch(path.join(__dirname, '../src', directory), { recursive: true }, (_event, file) => {
      if (!file || !/\.(?:m?js|html|css|webp)$/i.test(file)) return;
      clearTimeout(reload);
      reload = setTimeout(() => {
        const request = spawn(require('electron'), [...switches, '.', '--reload'], { stdio: 'ignore' });
        request.on('error', (error) => console.error(error.message));
      }, 750);
    }));
  child.once('exit', () => { clearTimeout(reload); watchers.forEach((watcher) => watcher.close()); });
}
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => child.kill(signal));
child.on('error', (error) => { console.error(error.message); process.exitCode = 1; });
child.on('exit', (code, signal) => { process.exitCode = code ?? (signal === 'SIGINT' ? 130 : 1); });
