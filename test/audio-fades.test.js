'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { AudioFades } = require('../src/main/audio-fades');
const { mediaExecutable } = require('../src/main/audio-sessions-win32');
const { simulateGesture } = require('../src/main/mcp-simulate');
const { validateProfile } = require('../src/main/profile');
const appId = 'c'.repeat(64);
const action = {type:'audio',device:'output',fade:{level:50,durationMs:300}};
const profile = (spec) => ({grid:{cols:1,rows:1},keys:[{id:'fade',action:spec}]});

function fixture() {
  const item = {id:'speakers',level:20};
  let time = 0;
  const levels = [];
  const audio = {
    read:() => ({output:item}),
    change(device,level,id) {
      assert.equal(device,'output');
      assert.equal(id,item.id);
      levels.push(level);
      item.level = level;
    },
    listAppControls:() => [{id:appId,canPin:true,level:item.level,binding:{identity:item.id,revision:'rev'+item.level}}],
    setAppLevel(id,level,revision,current) {
      assert.equal(id,appId);
      assert.equal(revision,'rev'+item.level);
      assert.ok(current());
      levels.push(level);
      item.level = level;
    },
  };
  const fades = new AudioFades(audio,() => time);
  function run(spec = action,tick = () => {}) {
    return fades.run(spec, () => {}, async ms => { time += ms; tick(time); });
  }
  return {item,levels,audio,fades,run};
}

test('endpoint fades and app fades read back each level on the original device and session set',async () => {
  for (const fade of [action.fade,{...action.fade,appId}]) {
    const {levels,run,fades} = fixture();
    assert.equal(await run({...action,fade}),'Volume 50%');
    assert.deepEqual(levels,[30,40,50]);
    assert.equal(fades.active.size,0);
  }
  const {audio,run} = fixture();
  audio.change = () => {};
  await assert.rejects(run(),/did not confirm/);
});

test('manual changes, cancellation and device switches prevent subsequent writes',async () => {
  for (const reason of ['manual','switch','cancel','app']) {
    const {item,levels,run,fades} = fixture();
    await assert.rejects(run(reason === 'app' ? {...action,fade:{...action.fade,appId}} : action,time => {
      if (time !== 200) return;
      if (reason === 'manual') item.level = 21;
      else if (reason === 'cancel') fades.cancel('output','speakers');
      else item.id = 'other';
    }),/changed/);
    assert.deepEqual(levels,[30]);
    assert.equal(fades.active.size,0);
  }
});

test('fade simulation accounts for time, disconnection and invalid targets without toggling mute',async () => {
  const task = {profile:profile(action),key:'fade'};
  const result = await simulateGesture(task);
  assert.equal(result.status,'success',result.message);
  assert.deepEqual(result.effects,[{atMs:300,type:'audio',device:'output',level:50}]);
  const offline = await simulateGesture({...task,timeline:[{atMs:100,disconnected:['audio']}]});
  assert.equal(offline.status,'failed');
  assert.deepEqual(offline.effects,[]);
  for (const invalid of [{level:101},{durationMs:0},{appId:'wrong'}]) {
    assert.throws(() => validateProfile(profile({...action,fade:{...action.fade,...invalid}})));
  }
});

test('player matches executable identities and refuses unrelated or ambiguous source labels',() => {
  assert.equal(mediaExecutable('C:\\Program Files\\VideoLAN\\VLC.exe'),'vlc.exe');
  assert.equal(mediaExecutable('SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify'),'spotify.exe');
  assert.equal(mediaExecutable('Not Spotify'),null);
  assert.equal(mediaExecutable('unrecognized.app!chrome'),null);
  assert.equal(mediaExecutable(''),null);
});

test('waveform stays opt-in, stops on hide, pause or gaming and ignores late replies',async () => {
  let intersect, toggle, appearance, resolve;
  const calls = [], timers = new Set(), bars = [];
  const window = {addEventListener() {}};
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/renderer/player-wave'),'utf8'),{
    window,document:{hidden:false},getComputedStyle:() => ({color:'white'}),
    IntersectionObserver:class {constructor(fn) {intersect = value => fn([{isIntersecting:value}]);} observe() {}},
    setTimeout(fn) { timers.add(fn); return fn; }, clearTimeout(fn) { timers.delete(fn); },
  });
  const button = {setAttribute() {},querySelector:() => ({}),addEventListener(type,fn) {toggle = fn;}};
  const canvas = {getContext:() => ({clearRect() {},fillRect(...args) {bars.push(args);}})};
  const show = window.LastraPlayerWave.mount(button,canvas,{
    getPlayerPeak(id) {calls.push(id); return new Promise(done => {resolve = done;});},
    onDeckAppearance(fn) {appearance = fn;},
  },value => value);
  const state = {status:'ready',playback:'playing',sessionId:'one'};
  show(state);
  intersect(true);
  assert.deepEqual(calls,[]);
  toggle();
  intersect(false);
  resolve(1);
  await new Promise(done => setImmediate(done));
  assert.equal(bars.length,0);
  intersect(true);
  resolve(0.5);
  await new Promise(done => setImmediate(done));
  assert.equal(bars.length,1);
  assert.equal(timers.size,1);
  show({...state,playback:'paused'});
  assert.equal(timers.size,0);
  appearance({gamePowerActive:true});
  show(state);
  assert.deepEqual(calls,['one','one']);
});
