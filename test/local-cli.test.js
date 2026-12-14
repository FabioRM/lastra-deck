'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { localCli } = require('../src/main/local-cli');
const { ScriptStates, parameters } = require('../src/main/script-states');
const { validateProfile, toView } = require('../src/main/profile');
const { activityScope } = require('../src/main/mcp-access');

test('offline CLI lists public operations and forwards only valid JSON objects to the shared service', async () => {
  const output = [];
  const write = data => output.push(data);
  let closed = 0;
  const connect = async credential => {
    assert.equal(credential, 'fixture');
    return { close: () => closed++, call: async (name, args) => ({ ok: false, name, args }) };
  };
  await localCli(['--list'], null, write, { connect });
  const names = output.pop().operations.map(op => op.name);
  for (const name of ['connection', 'registered_action', 'script_state', 'events_since']) assert.ok(names.includes(name));
  assert.ok(!names.includes('event_subscribe'));
  for (const args of [['--call','event_subscribe'],['--call','constructor'],['--call','connection','[]'],
    ['--call','connection','{'],['--watch','{"types":["bad"]}']]) await assert.rejects(localCli(args, null, write, { connect }));
  assert.equal(await localCli(['--call','registered_action','{"id":"test"}'], 'fixture', write, { connect }), false);
  assert.deepEqual(output, [{ ok: false, name: 'registered_action', args: { id: 'test' } }]);
  assert.equal(closed, 1);
});

test('watch drains early notifications, follows paginated cursors and closes on cancellation or disconnect', async () => {
  const controller = new AbortController();
  const calls = [];
  let closed = false;
  const connect = async (_, { onNotice }) => ({
    close: () => { closed = true; },
    call: async (operation, params) => {
      calls.push([operation,params.after]);
      if (operation === 'event_subscribe') onNotice();
      return { ok: true, data: { cursor: String(calls.length), more: calls.length === 2 } };
    },
  });
  const output = [];
  await localCli(['--watch'], '', value => {
    output.push(value);
    if (output.length === 3) controller.abort();
  }, { connect, signal: controller.signal });
  assert.equal(closed, true);
  assert.deepEqual(calls, [['event_subscribe',undefined],['events_since','1'],['events_since','2']]);
  await assert.rejects(localCli(['--watch'], '', () => {}, {
    connect: async (_, { onClose }) => ({ close() {}, call() { onClose(); return {ok:true,data:{cursor:'1'}}; } }),
  }), /stream closed/);
});

const face = { name:'build', label:'Done', icon:'check', color:'#119988', staleSeconds:15 };
function profile(scriptFace = face) {
  return validateProfile({
    controlBindings:[{ id:'build-key', label:'Job', action:{ type:'audio', device:'output' }, scriptFace }],
    pages:[{id:'home',keys:[{id:'main',controlId:'build-key'}]}],
    bar:{keys:[{id:'mini',controlId:'build-key'}]},
  });
}

test('script faces reach every placement, with validated local presentation and boolean-only updates', () => {
  assert.ok(activityScope('script-states'));
  const view = toView(profile(),{icon: name => 'resolved-' + name});
  assert.deepEqual(view.slots[0].scriptFace,{...face,icon:'resolved-check'});
  assert.deepEqual(view.slots[0].scriptFace,view.bar.keys[0].scriptFace);
  for (const invalid of [{name:'A'}, {label:' '}, {color:'black'}, {icon:'../file'}, {url:'a'}, {staleSeconds:4}]) {
    assert.throws(() => profile({...face,...invalid}), /invalid script face/);
  }
  for (const invalid of [{name:'build',active:0},{name:'build',active:true,label:'spoof'},{name:'',active:false}]) {
    assert.throws(() => parameters(invalid));
  }
});

test('state changes require declaration, current activity and live grant, refresh silently, expire and clear on profile switch', () => {
  let deck = profile(), time = 0, allowed = true;
  const published = [];
  const states = new ScriptStates({profile:()=>deck,activity:()=>'work',now:()=>time,
    allowed: id => id === 'me' && allowed,publish: value => published.push(value)});
  const client = {id:'me',profile:'work'};
  const data = {name:'build',active:true};
  const change = () => states.change(data,client,()=>true);
  assert.throws(() => states.change({...data,name:'undeclared'},client,()=>true));
  assert.throws(() => states.change(data,{...client,profile:'home'},()=>true));
  assert.throws(() => states.change(data,client,()=>false));
  change();
  time = 10000;
  change();
  time = 15000;
  assert.deepEqual(states.sync(),[data]);
  assert.equal(published.length,1);
  time = 25000;
  assert.deepEqual(states.sync(),[]);
  states.change({...data,active:false},client,()=>true);
  assert.equal(states.snapshot()[0].active,false);
  allowed = false;
  assert.deepEqual(states.sync(),[]);
  allowed = true;
  change();
  deck = profile();
  assert.deepEqual(states.sync(),[]);
  change();
  states.clear();
  assert.deepEqual(published.at(-1),[]);
});
