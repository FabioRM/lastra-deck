'use strict';

// Windows x64 Desktop extension. Use only shipped code and redistributable runtime files.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { version, author, homepage } = require('../package.json');

const root = path.resolve(__dirname, '..');
const entry = 'extensions/lastra-mcp/stdio.js';
const manifest = {
  manifest_version: '0.3', name: 'lastra', display_name: 'Lastra', version,
  description: 'Inspect the local deck and prepare profiles. Live Windows operations require a separate Lastra grant.',
  author: { name: author }, homepage, license: 'MIT', compatibility: { platforms: ['win32'] },
  server: { type: 'node', entry_point: entry, mcp_config: {
    command: 'node', args: ['${__dirname}/' + entry], env: { LASTRA_AGENT_CREDENTIAL: '${user_config.credential}' },
  } },
  user_config: { credential: { type: 'string', title: 'Lastra grant',
    description: 'Paste the LASTRA_AGENT_CREDENTIAL value from a separate grant on this Windows PC.',
    sensitive: true, required: true } },
};

function build() {
  if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('Package the bridge on Windows x64.');
  const out = path.join(root, 'out');
  fs.mkdirSync(out, { recursive: true });
  const stage = fs.mkdtempSync(path.join(out, 'mcpb-stage-'));
  const archive = path.join(out, 'lastra-' + version + '-win-x64.mcpb');
  const files = new Set();
  function include(relative) {
    const file = path.resolve(root, relative);
    const name = path.relative(root, file).split(path.sep).join('/');
    if (files.has(name)) return;
    if (!/^(?:src\/|profiles\/|scripts\/powertoys-manifest\.js$|extensions\/|package\.json$)/.test(name) || !/\.(?:json|js)$/.test(name)) {
      throw Error('Unexpected MCP dependency ' + name);
    }
    files.add(name);
    if (!name.endsWith('.js')) return;
    for (const [, ref] of fs.readFileSync(file, 'utf8').matchAll(/\brequire\(\s*['"](\.[^'"]+)['"]\s*\)/g)) {
      include(require.resolve(path.resolve(path.dirname(file), ref)));
    }
  }
  include(entry);
  for (const file of ['extensions/lastra-mcp/layout.html', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'licenses',
    'node_modules/lucide-static/icons', 'node_modules/lucide-static/package.json', 'node_modules/lucide-static/LICENSE',
    'node_modules/yauzl', 'node_modules/pend', 'node_modules/yaml', 'node_modules/koffi/src/koffi/index.cjs',
    'node_modules/koffi/src/koffi/src/static.cjs',
    'node_modules/koffi/package.json', 'node_modules/koffi/index.cjs', 'node_modules/koffi/indirect.cjs',
    'node_modules/koffi/LICENSE.txt', 'node_modules/@koromix/koffi-win32-x64']) files.add(file);
  const tar = path.join(process.env.SystemRoot, 'System32', 'tar.exe');
  fs.writeFileSync(path.join(stage, 'manifest.json'), JSON.stringify(manifest, null, 2));
  execFileSync(tar, ['--format=zip', '-cf', archive, '-C', stage, 'manifest.json', '-C', root, ...files],
    { windowsHide: true });
  const check = fs.mkdtempSync(path.join(os.tmpdir(), 'lastra-mcpb-'));
  try {
    execFileSync(tar, ['-xf', archive, '-C', check], { windowsHide: true });
    const args = JSON.parse(fs.readFileSync(path.join(check, 'manifest.json'), 'utf8')).server.mcp_config.args;
    const script = args[0].replace('${__dirname}', check);
    const requests = [['initialize', { protocolVersion: '2025-06-18' }], ['tools/list', {}],
      ['tools/call', { name: 'profile_exchange', arguments: { source: 'catalog' } }]];
    const input = requests.map(([method, params], id) => JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n').join('');
    const env = { ...process.env, LASTRA_AGENT_CREDENTIAL: '', NODE_PATH: '', NODE_OPTIONS: '' };
    const run = (args, input = '') => execFileSync(process.execPath, args, { cwd: check, windowsHide: true, env, input,
      encoding: 'utf8', timeout: 20000, maxBuffer: 2 * 1024 * 1024 });
    const packets = run([script], input).trim().split(/\r?\n/).map(line => JSON.parse(line));
    if (packets[0]?.result?.serverInfo?.version !== version || !packets[1]?.result?.tools?.length
        || !packets[2]?.result || packets[2].result.isError) throw Error('Packaged stdio smoke test failed.');
    run(['-e', "require('./src/main/mcp-protection').protection(); require('yaml')"]);
    console.log(archive, files.size, 'runtime paths. Discovery, profiles and Windows credential support verified.');
  } finally {
    fs.rmSync(check, { recursive: true, force: true });
    fs.rmSync(stage, { recursive: true, force: true });
  }
}
build();
