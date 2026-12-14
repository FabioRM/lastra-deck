'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { once } = require('node:events');
const { spawn } = require('node:child_process');
const { SimHub, frame } = require('../src/main/simhub');

const sample = { version: 1, session: 'a'.repeat(32), seq: 1, at: 10000, running: true,
  gear: 'N', rpm: 1234.5, fuel: 20.25, delta: null, flags: ['yellow'] };
const bytes = fields => Buffer.from(JSON.stringify({ ...sample, ...fields }));

test('SimHub accepts only bounded fresh read-only samples and excludes extra fields', () => {
  for (const bad of [{ gear: '<img>' }, { flags: ['unknown'] }, { flags: ['blue','blue'] }, { at: 0 },
    { at: 11000 }, { session: 'other' }, { delta: 'speed' }, { rpm: -1 }, { fuel: -1 }]) {
    assert.equal(frame(bytes(bad), 10000), undefined);
  }
  assert.equal(frame(Buffer.alloc(769), 10000), undefined);
  const state = frame(bytes({ command: 'secret' }), 10000);
  assert.equal(state.rpm, 1235);
  assert.equal(state.command, undefined);
});

test('one visible listener resets on hiding and rejects late frames after a restart', async t => {
  let visible = false, now = 10000;
  const source = new SimHub(() => visible, { port: 0, now: () => now });
  t.after(() => source.stop());
  assert.equal(source.read().status, 'unavailable');
  assert.equal(source.socket, null);
  visible = true;
  assert.equal(source.read().status, 'offline');
  await once(source.socket, 'listening');
  source.accept(bytes({ seq: 2 }));
  source.accept(bytes({ gear: '5' }));
  assert.equal(source.read().gear, 'N');
  source.accept(bytes({ seq: 3, running: false }));
  assert.equal(source.read().status, 'waiting');
  source.accept(bytes({ session: 'b'.repeat(32), gear: 'R', at: 10001 }));
  source.accept(bytes({ seq: 4, gear: '2' }));
  assert.equal(source.read().gear, 'R');
  now += 1210;
  assert.equal(source.read().status, 'offline');
  visible = false;
  source.read();
  assert.equal(source.socket, null);
});

if (process.env.LASTRA_SIMHUB_FIXTURE === '1') test('compiled SimHub sender loopback and restart timing', async t => {
  const source = new SimHub(() => true, { port: 0 });
  t.after(() => source.stop());
  source.read();
  await once(source.socket, 'listening');
  const results = [];
  const timer = setInterval(() => results.push({ time: Date.now(), ...source.read() }), 100);
  t.after(() => clearInterval(timer));
  const child = spawn(require('node:path').resolve('out/simhub-fixture.exe'), [String(source.socket.address().port)],
    { windowsHide: true });
  let text = '';
  child.stdout.on('data', chunk => { text += chunk; });
  const [code] = await once(child, 'close');
  assert.equal(code, 0);
  const live = results.filter(r => r.gear === '4');
  const elapsed = live.at(-1).time - live[0].time;
  const rate = (new Set(live.map(r => r.at)).size - 1) * 1000 / elapsed;
  assert.ok(live.length > 10 && live[0].flags.includes('yellow'));
  assert.ok(results.some(r => r.status === 'waiting'));
  const restarted = results.find(r => r.gear === 'N');
  assert.deepEqual(restarted.flags, []);
  console.log({ samples: live.length, elapsed, rate, restartMs: restarted.time - Number(text.trim()) });
});
