'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { UsageHistory, busyAudio } = require('../src/main/usage-history');
const { tempDir } = require('./helpers/temp-dir');

function fixture(t) {
  let now = new Date(2026, 11, 14, 23, 59, 59, 500).getTime();
  const file = path.join(tempDir(t,'lastra-use-'),'usage-history.json');
  const current = () => now;
  const usage = new UsageHistory(file,current);
  const games = new Set(['race.exe']);
  const feed = (ms,executable='Editor.exe',idle=0,quiet=false) => {
    now += ms;
    return usage.observe({ executable, title:'not in the file', path:'private folder', pid:123 },
      games,idle,() => quiet);
  };
  return { file, usage, current, feed, read:period => usage.command({type:'read',period}).rows };
}

test('app time is local, opt-in and splits midnight, games, locks and long gaps', t => {
  const {usage,feed,file,read,current} = fixture(t);
  feed(0);
  assert.equal(usage.interested,false);
  assert.equal(fs.existsSync(file),false);
  usage.command({type:'track',enabled:true});
  feed(0,'C:\\private folder\\Editor.exe');
  feed(1000,'Race.exe');
  feed(3000);
  usage.pause();
  feed(1000);
  usage.pause(false);
  feed(1000);
  feed(8000);
  assert.deepEqual(read(1),[{name:'race.exe',game:true,ms:3000},{name:'editor.exe',game:false,ms:500}]);
  assert.equal(read(7)[1].ms,1000);
  assert.doesNotMatch(fs.readFileSync(file,'utf8'),/private|title|pid|not in the file/i);
  assert.deepEqual(new UsageHistory(file,current).command({type:'read'}).rows,read(1));
  usage.command({type:'track',enabled:false});
  feed(1000);
  assert.equal(read(7)[1].ms,1000);
  usage.command({type:'clear'});
  assert.deepEqual(new UsageHistory(file,current).command({type:'read',period:30}).rows,[]);
  assert.throws(()=>read(999));
});

test('break reminders count active minutes only and discard suppressed prompts without recording names', t => {
  const {usage,feed,file} = fixture(t);
  usage.command({type:'remind',key:'eyes',enabled:true});
  const run = (app,idle=0,quiet=false) => {
    const prompts = [];
    for(let i=0;i<241;i++) {
      const result = feed(5000,app,idle,quiet);
      if(result) prompts.push(result);
    }
    return prompts;
  };
  feed(1000);
  assert.deepEqual(run('editor.exe',120),[]);
  assert.deepEqual(run('ms-teams.exe'),[]);
  assert.deepEqual(run('race.exe'),[]);
  assert.deepEqual(run('editor.exe',0,true),[]);
  assert.deepEqual(run('editor.exe'),['eyes']);
  assert.doesNotMatch(fs.readFileSync(file,'utf8'),/\.exe/i);
  feed(86400000);
  assert.equal(usage.activeMs,0);
  usage.command({type:'remind',key:'eyes',enabled:false});
  assert.equal(usage.interested,false);
  assert.throws(()=>usage.command({type:'remind',key:'garbage',enabled:true}));
});

test('background meeting clients and browser audio suppress break prompts', () => {
  assert.equal(busyAudio([{active:true,id:'exe:c:\\apps\\zoom.exe'}]),true);
  assert.equal(busyAudio([{active:true,id:'exe:c:\\apps\\chrome.exe'}]),true);
  assert.equal(busyAudio([{active:false,name:'Teams'}]),false);
  assert.equal(busyAudio([{active:true,name:'Player'}]),false);
});
