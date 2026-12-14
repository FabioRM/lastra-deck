'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { AgentAccess } = require('../src/main/mcp-access');
const { ClientSetup, managedCredential } = require('../src/main/mcp-client-setup');
const { parseCredential } = require('../src/main/mcp-link');
const { tempDir } = require('./helpers/temp-dir');

function setup(t, overrides = {}) {
  const home = tempDir(t, 'lastra client ');
  const file = path.join(home, 'agent-access.json');
  const access = new AgentAccess(file, { protect: () => ({ protect: value => Buffer.from(value) }) });
  access.setEnabled(true);
  fs.mkdirSync(path.join(home, 'Claude'));
  const setup = new ClientSetup({ root: path.resolve(__dirname, '..'), access, appData: home, home, env: {},
    resolve: name => name + '.exe', ...overrides });
  return { setup, home, access, file };
}

test('managed Claude Desktop registration avoids secrets and preserves other entries across restart', async t => {
  const { setup: installer, file, access } = setup(t);
  const original = { theme: 'dark', mcpServers: { other: { command: 'untouched' } } };
  fs.writeFileSync(installer.desktop, JSON.stringify(original));
  await installer.install('desktop', ['layout'], 'work', () => true);
  const [owner] = new AgentAccess(file).activeClients();
  assert.equal(owner.managed, 'desktop');
  const line = fs.readFileSync(installer.desktop, 'utf8');
  assert.equal(line.includes(owner.wrapped), false);
  assert.equal(JSON.parse(line).mcpServers[installer.entry(owner.id).name].args.at(-1), owner.id);
  assert.equal(parseCredential(managedCredential(file, owner.id)).client, owner.id);
  await assert.rejects(installer.install('desktop', ['layout'], 'work', () => true), /existing/);
  await installer.remove(owner);
  assert.deepEqual(JSON.parse(fs.readFileSync(installer.desktop, 'utf8')), original);
  assert.equal(access.activeClients().length, 0);
  assert.throws(() => managedCredential(file, owner.id), /removed/);
});

test('refuse invalid settings and keep a replaced server while revoking its grant', async t => {
  const { setup: installer, access } = setup(t);
  fs.writeFileSync(installer.desktop, 'broken');
  const add = () => installer.install('desktop', ['layout'], 'work', () => true);
  await assert.rejects(add(), /JSON/);
  assert.equal(fs.readFileSync(installer.desktop, 'utf8'), 'broken');
  assert.deepEqual(access.activeClients(), []);
  fs.writeFileSync(installer.desktop, '{}');
  await add();
  const [owner] = access.activeClients();
  const changed = JSON.stringify({ mcpServers: { [installer.entry(owner.id).name]: { command: 'another' } } });
  fs.writeFileSync(installer.desktop, changed);
  await assert.rejects(installer.remove(owner), /revoked/);
  assert.equal(fs.readFileSync(installer.desktop, 'utf8'), changed);
  assert.deepEqual(access.activeClients(), []);
});

test('Codex registration rechecks access after CLI writes, rolls back and never uses a shell', async t => {
  const calls = [];
  let server;
  let allowed = true;
  const { setup: installer, access } = setup(t, { execute: async (exe, args, options) => {
    assert.equal(options.shell, false);
    assert.equal(options.windowsHide, true);
    assert.equal(exe, 'codex.exe');
    calls.push(args[1]);
    if (args[1] === 'add') {
      allowed = false;
      server = { command: args[4], args: args.slice(5) };
    }
    return { stdout: JSON.stringify({ transport: server }) };
  } });
  await assert.rejects(installer.install('codex', ['layout'], 'work', () => allowed), /changed/);
  assert.deepEqual(calls, ['add', 'get', 'get', 'remove']);
  assert.deepEqual(access.activeClients(), []);
});

if (process.platform === 'win32' && process.env.LASTRA_CLIENT_FIXTURE === '1') {
  for (const kind of ['codex', 'claude']) test('isolated installed CLI round trip ' + kind, async t => {
    const { setup: installer, access, home } = setup(t, { resolve: undefined });
    const isolated = new ClientSetup({ root: installer.root, access, appData: home, home, env: {
      SystemRoot: process.env.SystemRoot, Path: process.env.Path, COMSPEC: process.env.COMSPEC,
      TEMP: home, TMP: home, APPDATA: home, LOCALAPPDATA: home, USERPROFILE: home, HOME: home,
      CODEX_HOME: home, CLAUDE_CONFIG_DIR: home, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    } });
    await isolated.install(kind, ['layout'], 'work', () => true);
    const [client] = access.activeClients();
    const settings = kind === 'codex' ? path.join(home, 'config.toml') : isolated.claude;
    const name = isolated.entry(client.id).name;
    assert.ok(fs.readFileSync(settings, 'utf8').includes(name));
    await isolated.remove(client);
    assert.ok(!fs.existsSync(settings) || !fs.readFileSync(settings, 'utf8').includes(name));
    assert.deepEqual(access.activeClients(), []);
  });
}
