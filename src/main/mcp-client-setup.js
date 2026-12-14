// @ts-check
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { writeAtomic } = require('./write-atomic');
const { ID, LINK_VERSION, parseCredential } = require('./mcp-link');

const CLIENTS = Object.freeze({ desktop: 'Claude Desktop', claude: 'Claude Code', codex: 'Codex' });
const object = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const runFile = promisify(execFile);

function executable(name, env) {
  const search = (env.PATH ?? env.Path ?? '').split(';');
  for (const raw of search) {
    const dir = raw.replace(/^"|"$/g, '');
    if (!/^[a-z]:[\\/]/i.test(dir)) continue;
    const candidate = path.join(dir, name + '.exe');
    try { if (fs.statSync(candidate).isFile()) return candidate; } catch { /* Continue along PATH. */ }
  }
  throw Error('Install ' + name + '.exe on PATH to set up this client.');
}

function jsonSettings(file) {
  let raw = '';
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.size > 8 * 1024 * 1024) throw Error();
    raw = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return { raw: null, config: { mcpServers: {} } };
    throw Error('Cannot read the local MCP client configuration safely.');
  }
  try {
    const config = JSON.parse(raw.replace(/^\uFEFF/, ''));
    if (!object(config) || (config.mcpServers !== undefined && !object(config.mcpServers))) throw Error();
    config.mcpServers ??= {};
    return { raw, config };
  } catch { throw Error('Check the local MCP client JSON configuration.'); }
}

function sameServer(current, expected) {
  return current?.command === expected.command && JSON.stringify(current?.args) === JSON.stringify(expected.args);
}

function desktopChange(file, name, server, remove) {
  const { config, raw } = jsonSettings(file);
  const existing = config.mcpServers[name];
  if (remove) {
    if (existing === undefined) return;
    if (!sameServer(existing, server)) throw Error('The Claude Desktop entry changed.');
    delete config.mcpServers[name];
  } else {
    if (existing !== undefined) throw Error('This Claude Desktop entry already exists.');
    config.mcpServers[name] = server;
  }
  if (jsonSettings(file).raw !== raw) throw Error('The client configuration changed. Try again.');
  writeAtomic(file, JSON.stringify(config, null, 2) + '\n', { mode: 0o600 });
}

function managedCredential(file, id) {
  if (!ID.test(id) || path.basename(file) !== 'agent-access.json') throw Error('Invalid managed Lastra client.');
  const state = JSON.parse(fs.readFileSync(file, 'utf8'));
  const client = state.clients?.find(entry => entry.id === id);
  if (!client || !Object.hasOwn(CLIENTS, client.managed)) throw Error('The Lastra registration was removed.');
  const credential = [LINK_VERSION, state.pipe, client.id, client.wrapped].join('.');
  parseCredential(credential);
  return credential;
}

class ClientSetup {
  constructor({ root, access, appData, env = process.env, home = os.homedir(), resolve = executable, execute = runFile }) {
    this.root = root;
    this.access = access;
    this.env = env;
    this.desktop = path.join(appData, 'Claude', 'claude_desktop_config.json');
    this.claude = path.join(env.CLAUDE_CONFIG_DIR || home, '.claude.json');
    this.resolve = resolve;
    this.execute = execute;
    this.busy = false;
  }

  entry(id) {
    return { name: 'lastra-' + id.slice(0, 12), server: { command: this.resolve('node', this.env),
      args: [path.join(this.root, 'extensions', 'lastra-mcp', 'stdio.js'), '--managed', this.access.file, id] } };
  }

  async change(kind, id, remove) {
    if (!ID.test(id) || !Object.hasOwn(CLIENTS, kind)) throw Error('Unknown Lastra client.');
    const { name, server } = this.entry(id);
    if (kind === 'desktop') {
      if (!fs.existsSync(path.dirname(this.desktop))) throw Error('Open Claude Desktop once before registering Lastra.');
      return desktopChange(this.desktop, name, server, remove);
    }
    const program = this.resolve(kind, this.env);
    const call = (args) => this.execute(program, ['mcp', ...args], { windowsHide: true, shell: false,
      cwd: path.dirname(this.access.file), env: this.env, timeout: 20000, maxBuffer: 256 * 1024, encoding: 'utf8' });
    const claude = kind === 'claude';
    const scope = claude ? ['--scope', 'user'] : [];
    const inspect = async () => {
      if (claude) return jsonSettings(this.claude).config.mcpServers[name];
      const { stdout } = await call(['get', name, '--json']);
      return JSON.parse(String(stdout)).transport;
    };
    try {
      if (remove) {
        const current = await inspect();
        if (claude && current === undefined) return;
        if (!sameServer(current, server)) throw Error();
        await call(['remove', ...scope, name]);
      } else {
        if (claude && await inspect() !== undefined) throw Error();
        await call(['add', ...scope, name, '--', server.command, ...server.args]);
        if (!sameServer(await inspect(), server)) throw Error();
      }
    } catch {
      // CLI errors may contain the user's other server settings.
      throw Error('Could not verify the ' + CLIENTS[kind] + ' registration. Check ' + name + ' in the client.');
    }
  }

  async install(kind, scopes, activity, allowed) {
    if (this.busy || !Object.hasOwn(CLIENTS, kind) || !allowed()) throw Error('Client setup is unavailable.');
    if (this.access.activeClients().some(client => client.managed === kind)) throw Error('Remove the existing client setup first.');
    this.busy = true;
    try {
      const credential = this.access.grant(scopes, activity, { managed: kind });
      const { client: id } = parseCredential(credential);
      try {
        await this.change(kind, id, false);
        if (!allowed() || !this.access.client(id)) throw Error('Access changed during setup.');
      } catch (error) {
        this.access.revoke(id);
        try { await this.change(kind, id, true); } catch { /* Keep modified entries intact. */ }
        throw error;
      }
    } finally { this.busy = false; }
  }

  async remove(client) {
    if (!client?.managed || this.busy) throw Error('Client setup is unavailable.');
    this.busy = true;
    try {
      this.access.revoke(client.id);
      await this.change(client.managed, client.id, true);
    } catch {
      if (this.access.client(client.id)) throw Error('Could not revoke this grant.');
      throw Error('Access revoked. Check the remaining entry in ' + CLIENTS[client.managed] + ' before removing it manually.');
    } finally { this.busy = false; }
  }
}

module.exports = { CLIENTS, ClientSetup, managedCredential, desktopChange };
