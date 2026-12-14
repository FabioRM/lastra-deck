'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname,'..');
const temporaryRoot = fs.realpathSync(os.tmpdir());
const directory = fs.mkdtempSync(path.join(temporaryRoot,'lastra-electron-check-'));
const profile = path.join(directory,'layout.json');
const rehearsal = require('../profiles/rehearsal.json').pages[0].keys[0];
const key = {id:'wide',label:'Swipe',span:{cols:2},action:{type:'hotkey',keys:'ctrl+a'}};
fs.writeFileSync(profile,JSON.stringify({name:'Layout',pages:[
  {id:'home',name:'Home',keys:[key]}, {id:'second',name:'Second',keys:[rehearsal]}]}));

try {
  let executable = require('electron');
  if (process.platform === 'linux') {
    const launcher = path.join(directory,'lastra');
    fs.copyFileSync(path.join(__dirname,'lastra-linux.sh'),launcher);
    fs.chmodSync(launcher,0o755);
    fs.symlinkSync(executable,path.join(directory,'lastra-electron'));
    executable=launcher;
  }
  function run(args) {
    const result = spawnSync(executable,[...args,'--user-data-dir='+directory],{
      cwd:root,env:{...process.env,LASTRA_CHECK_DIR:directory},stdio:'inherit',timeout:90_000});
    if (result.error) throw result.error;
    assert.equal(result.status,0,'Electron process failed');
  }
  for (const portrait of [false,true]) {
    const image = path.join(directory,portrait?'portrait.png':'landscape.png');
    run(['.','--preview='+image,'--verify-deck-swipe','--verify-telemetry-temperatures','--profile='+profile,...(portrait?['--preview-portrait']:[])]);
    const png=fs.readFileSync(image);
    assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],portrait?[720,2560]:[2560,720]);
  }
  run([path.join(__dirname,'electron-integrations-check.js')]);
  run([path.join(__dirname,'electron-desktop-pin-check.js')]);
  run([path.join(__dirname,'electron-agent-review-check.js'),directory]);
  if (process.platform === 'win32') run([path.join(__dirname,'electron-companion-check.js')]);
  run([path.join(__dirname,'electron-reload-check.js'),'--windowed','--editor','--profile='+profile]);
  run([path.join(__dirname,'electron-display-check.js'),'--settings','--profile='+profile]);
} finally {
  assert.equal(path.dirname(fs.realpathSync(directory)), temporaryRoot, 'Unexpected temporary directory');
  fs.rmSync(directory,{recursive:true,force:true,maxRetries:5,retryDelay:150});
}
