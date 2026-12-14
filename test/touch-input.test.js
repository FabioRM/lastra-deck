'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {TouchInput} = require('../src/main/touch-input');
const {heldCode} = require('../src/main/actions/input-win32');
const {normalizeWidgetInstances} = require('../src/main/widgets');

const widget = (type,settings) => normalizeWidgetInstances([{id:'control',type,settings}])[0];
const pad = widget('trackpad',{speed:200});
const key = widget('held-key',{key:'F13'});

function fixture() {
  const calls = [];
  const clock = {now:0,available:true,fail:false};
  const input = {
    press(code) {
      calls.push('+' + code);
      return () => {
        if (clock.fail) throw Error('locked');
        calls.push('-' + code);
      };
    },
    move:p => calls.push(p),
    scroll:s => calls.push(s),
  };
  const host = new TouchInput({input,now:() => clock.now,available:() => clock.available,
    display:() => ({id:1,x:-100,y:100,width:200,height:200})});
  return {clock,calls,host};
}

test('held keys use a fixed Windows allowlist with no chords, modifiers or system keys',() => {
  for (const [name,n] of [['A',65],['Z',90],['Space',32],['ArrowUp',38],['F13',124],['F24',135]]) {
    assert.equal(heldCode(widget('held-key',{key:name}).settings.key),n);
  }
  for (const name of ['F12','Ctrl','Win','Alt+F4','left','__proto__']) {
    assert.throws(() => widget('held-key',{key:name}));
  }
  assert.equal(heldCode('constructor'),undefined);
  assert.throws(() => widget('trackpad',{speed:1000}));
});

test('two contacts drag and scroll on a bounded primary display and ignore unrelated releases',() => {
  const {host,calls} = fixture();
  host.begin(1,'button',pad,'left');
  host.begin(1,'finger',pad,'move');
  host.update(1,'finger',20,30);
  host.update(1,'finger',-500,400);
  host.end(2,'button');
  assert.deepEqual(calls,[{x:0,y:200},'+left',{x:0,y:200},{x:40,y:260},{x:-100,y:299}]);
  host.end(1,'button');
  host.begin(1,'s',pad,'scroll');
  host.update(1,'s',0,30);
  host.update(1,'s',0,34);
  assert.deepEqual(calls.slice(-4),['-left',{x:-100,y:299},{x:-100,y:299},-2]);
  assert.throws(() => host.update(1,'finger',NaN,0));
  host.cancel();
  assert.equal(host.timer,null);
});

test('stale or duplicate contacts cannot own keys, and an interrupted release retries after unlock',() => {
  const {host,calls,clock} = fixture();
  host.begin(1,'a',key,'key');
  assert.throws(() => host.begin(2,'a',key,'key'));
  assert.throws(() => host.begin(2,'b',key,'key'));
  assert.throws(() => host.update(2,'a'));
  clock.now = 999;
  host.update(1,'a');
  clock.now = 1999;
  clock.fail = true;
  host.check();
  assert.throws(() => host.begin(1,'c',key,'key'));
  assert.throws(() => host.update(1,'a'));
  clock.fail = false;
  host.check();
  assert.deepEqual(calls,['+F13','-F13']);
  assert.equal(host.timer,null);
});

test('focus loss releases only keyboard, lock releases everything, and even live contacts have a limit',() => {
  const {host,calls,clock} = fixture();
  host.begin(1,'a',key,'key');
  host.begin(1,'b',pad,'right');
  host.cancel(true);
  assert.equal(calls.at(-1),'-F13');
  clock.available = false;
  host.check();
  assert.equal(calls.at(-1),'-right');
  assert.throws(() => host.begin(1,'c',key,'key'));
  clock.available = true;
  host.begin(1,'c',key,'key');
  for (clock.now=500;clock.now<30000;clock.now+=500) host.update(1,'c');
  assert.throws(() => host.update(1,'c'));
  assert.equal(calls.at(-1),'-F13');
  assert.equal(host.timer,null);
});
