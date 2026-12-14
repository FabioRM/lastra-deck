'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {tempDir} = require('./helpers/temp-dir');
const {GameSessions} = require('../src/main/game-sessions');
const {parseRules} = require('../src/main/context-rules');
const {parseFrames} = require('../src/main/stats-windows');

const app={kind:'game',app:'Racing.exe',recapMinutes:1};
const windowList=[{pid:31,executable:'racing.exe'}];

function setup(t,read) {
  const directory=tempDir(t,'game-recap-');
  let at=100000;
  const options={rules:[app],now:()=>at,read,executable:'fixture'};
  const create=()=>new GameSessions(directory,options);
  return {game:create(),create,advance:ms=>{at+=ms;}};
}

test('game history requires a configured minimum and ignores ambiguous or short sessions',async t=>{
  for (const recapMinutes of [0,0.5,'1',241]) assert.throws(()=>parseRules({version:1,contexts:[{...app,recapMinutes}]}));
  const {game,advance}=setup(t,()=>null);
  const none=new GameSessions(tempDir(t,'no-tracking-'),{rules:[{...app,recapMinutes:undefined}]});
  assert.equal(none.snapshot(),null);
  await game.observe([...windowList,{...windowList[0],pid:44}]);
  assert.equal(game.snapshot().running,undefined);
  await game.observe(windowList);
  advance(59000);
  game.observe([]);
  assert.deepEqual(game.snapshot().rows,[]);
});

test('frame samples preserve the dominant chain, report weighted FPS and one percent low, and persist fresh peaks per game',async t=>{
  const sample=parseFrames('Application,ProcessID,SwapChainAddress,MsBetweenPresents\na,31,x,10\na,31,x,20\na,31,y,30',31,true);
  assert.deepEqual(sample.times,[10,20]);
  const {game,advance,create}=setup(t,()=>sample);
  await game.observe(windowList,{hardwareAt:99000,cpuTemp:62,gpuTemp:65});
  advance(62000);
  await game.observe(windowList,{hardwareAt:99000,cpuTemp:90,gpuTemp:85});
  await game.observe(windowList,{hardwareAt:162000,cpuTemp:68,gpuTemp:54});
  game.observe([]);
  const restored=create().snapshot();
  assert.deepEqual(restored.rows,[{app:'racing.exe',seconds:62,end:162000,cpu:68,gpu:65,fps:66.7,low:50}]);
  for(let i=0;i<11;i++) {
    await game.observe(windowList);
    advance(61000);
    game.stop();
  }
  assert.equal(create().snapshot().rows.length,10);
  assert.equal(game.clearHistory(),true);
  assert.deepEqual(create().snapshot().rows,[]);
});

test('game CSV is explicitly started, appends frame times, stops with the game and drops late batches',async t=>{
  let resolve;
  const {game,advance}=setup(t,()=>new Promise(done=>{resolve=done;}));
  assert.equal(game.recording(true),false);
  const first=game.observe(windowList);
  const shared=game.sample('fixture',31);
  await Promise.resolve();
  resolve({times:[10,20]});
  await Promise.all([first,shared]);
  assert.equal(game.recording(true),true);
  const second=game.observe(windowList);
  await Promise.resolve();
  resolve({times:[10,15]});
  await second;
  const file=path.join(game.csvDir,fs.readdirSync(game.csvDir)[0]);
  const csv=fs.readFileSync(file,'utf8');
  assert.match(csv,/100000,1,10\r\n100000,2,15/);
  const late=game.observe(windowList);
  advance(62000);
  game.observe([]);
  assert.equal(game.snapshot().recording,false);
  await Promise.resolve();
  resolve({times:[200]});
  await late;
  assert.equal(fs.readFileSync(file,'utf8'),csv);
});
