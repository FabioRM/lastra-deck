// @ts-check
'use strict';

const fs = require('node:fs');
const { connectAgent } = require('../../src/main/mcp-client');
const { offlineLayout } = require('../../src/main/mcp-layout');
const { simulateGesture } = require('../../src/main/mcp-simulate');
const { searchCatalog } = require('../../src/main/mcp-catalog-search');
const { composeMacro } = require('../../src/main/mcp-macros');
const { previewImageContent } = require('../../src/main/mcp-visual-preview');
const { PROMPTS, promptResult } = require('../../src/main/mcp-prompts');
const { readFrames, writeFrame } = require('../../src/main/mcp-link');
const { CATALOG_VERSION, PROTOCOLS, LIVE_OPERATIONS, TOOLS, RESOURCES, RESOURCE_TEMPLATES, REFERENCE,
  paginate } = require('../../src/main/mcp-catalog');

const NAME = 'lastra';
const MODERN = '2026-07-28';
const TASKS = 'io.modelcontextprotocol/tasks';
function taskStatus(data, created, content) {
  const working = ['running', 'cancelling'].includes(data.status);
  const status = working ? 'working' : data.status === 'cancelled' ? 'cancelled' : 'completed';
  const current = data.steps.find(step => step.status === 'running');
  return {
    resultType: created ? 'task' : 'complete', taskId: data.batch, status,
    statusMessage: current?.action?.status ?? data.status,
    createdAt: new Date(data.createdAt).toISOString(), lastUpdatedAt: new Date(data.updatedAt).toISOString(),
    ttlMs: data.ttlMs, pollIntervalMs: 1000,
    ...(!created && status === 'completed' && { result: content(data, data.status === 'failed') }),
  };
}
const LAYOUT_APP = {
  uri:'ui://lastra/layout',name:'Lastra layout',mimeType:'text/html;profile=mcp-app',
  description:'Inspect deck sheets, widget positions and persistent keys without running commands.',
};
const { version: VERSION } = require('../../package.json');

function resourceParameters(uri) {
  if (typeof uri !== 'string' || uri.length > 1024) return null;
  const parsed = new URL(uri);
  if (parsed.protocol !== 'lastra:' || parsed.hostname !== 'v1' || parsed.username || parsed.password || parsed.port || parsed.hash) return null;
  if (parsed.pathname === '/deck/providers' && !parsed.search) return { tool: 'provider_status' };
  if (!['/deck/profile', '/deck/events'].includes(parsed.pathname)) return null;
  const args = Object.create(null);
  for (const [key, value] of parsed.searchParams) {
    if (Object.hasOwn(args, key)) throw new Error('Use one value per resource option.');
    args[key] = key === 'limit' ? Number(value) : key === 'types' ? value.split(',') : value;
  }
  return { tool: parsed.pathname === '/deck/profile' ? 'profile_snapshot' : 'events_since', args };
}

function createSession({ credential, connect = connectAgent, send }) {
  let protocol;
  let legacy;
  let legacyApp = false;
  const tasks = new Map();
  let layoutApp=false;
  let link;
  const subscriptions = new Map();
  const error = (id, code, message) => send({ jsonrpc: '2.0', id, error: { code, message } });
  // A result that cannot be framed (for example one over the size limit) becomes a JSON-RPC error
  // for that request, so one oversized answer never ends the whole session.
  const respond = (id, result) => {
    try { return send({ jsonrpc: '2.0', id, result }); }
    catch (problem) { return error(id, -32603, problem.message); }
  };

  /**
   * @param {unknown} value
   * @param {boolean} [isError]
   * @returns {{ content: Array<Record<string, any>>, isError?: boolean, structuredContent?: unknown }}
   */
  function content(value, isError = false) {
    return { content: [{ type: 'text', text: JSON.stringify(value) }],
      ...(isError ? { isError } : protocol === PROTOCOLS[0] ? { structuredContent: value } : {}) };
  }

  async function liveRead(name, args) {
    if (!link || link.disconnected) {
      subscriptions.clear();
      link = await connect(credential, { onNotice(subscription) {
        const uri = subscriptions.get(subscription);
        if (uri) send({ jsonrpc: '2.0', method: 'notifications/resources/updated', params: { uri } });
      } });
    }
    return link.call(name, args);
  }

  async function capabilities() {
    let available = [];
    const source = 'Local Windows connection';
    let connection = { source, status: 'unavailable', reason: 'There is no agent credential.' };
    if (credential) {
      try {
        const result = await liveRead('connection');
        if (!result.ok) throw new Error(result.message);
        available = Array.isArray(result.data?.available) ? result.data.available : ['connection'];
        connection = { source, status: 'connected', reason: 'Lastra authenticated the client.' };
      } catch (problem) {
        connection = { source, status: 'unavailable', reason: problem.message };
      }
    }
    // Schemas are published once by tools/list; repeating them here pushed the reply past the frame limit.
    return { version: CATALOG_VERSION, connection, tools: TOOLS.map(({ inputSchema, outputSchema, ...entry }) => {
      const operation = Object.hasOwn(LIVE_OPERATIONS, entry.name) ? LIVE_OPERATIONS[entry.name] : null;
      const status = operation ? (available.includes(entry.name) ? 'connected' : 'unavailable')
        : entry.name === 'capabilities' ? 'connected' : 'simulated';
      return {
        ...entry, effect: operation?.effect ?? 'Read', status,
        permission: operation?.allScopes ? [operation.scope, ...operation.allScopes].filter(Boolean).join(' and ')
          : operation?.scope ?? operation?.anyScopes?.join(' or ') ?? (operation ? 'agent credential' : 'none'),
        prerequisite: operation ? 'Running Windows instance with an active client grant' : 'Local stdio server',
        reason: status === 'unavailable' ? (connection.status === 'connected' ? 'The scope or activity is unavailable.' : connection.reason)
          : entry.name === 'snippet_preview' ? 'Renders supplied text offline.'
          : entry.name === 'profile_exchange' ? 'Converts supplied contents and bundled templates offline.'
          : entry.name === 'widget_package' ? 'Uses bundled schemas and fixtures without installing or publishing.'
          : entry.name === 'search_catalog' ? 'Uses the bundled offline catalogs.'
            : entry.name === 'compose_macro' ? 'Validates the supplied macro without running it.'
              : entry.name === 'simulate_gesture' ? 'Uses fixture input, foreground windows, and provider events.'
                : status === 'simulated' ? 'Uses the supplied profile and sample positions.' : 'Ready.',
        platforms: operation ? ['Windows'] : ['local Node.js'],
      };
    }) };
  }

  async function tool(name, args) {
    const entry = TOOLS.find((item) => item.name === name);
    if (!entry) return content({ message: 'Unknown Lastra tool.' }, true);
    if (args === null || typeof args !== 'object' || Array.isArray(args)
        || Object.keys(args).some((key) => !Object.hasOwn(entry.inputSchema.properties, key))) {
      return content({ message: 'Use the parameters described by the tool schema.' }, true);
    }
    if (name === 'capabilities') return content(await capabilities());
    if (name === 'simulate_gesture') {
      try { return content(await simulateGesture(args)); }
      catch (problem) { return content({ message: problem.message }, true); }
    }
    if (name === 'search_catalog') {
      try { return content(searchCatalog(args)); }
      catch (problem) { return content({ message: problem.message }, true); }
    }
    if (name === 'snippet_preview') {
      try { return content(require('../../src/main/mcp-reusable').preview(args)); }
      catch (problem) { return content({message:problem.message}, true); }
    }
    if (name === 'profile_exchange') {
      try { return content(await require('../../src/main/mcp-exchange').exchangeProfile(args)); }
      catch (problem) { return content({message:problem.message}, true); }
    }
    if (name === 'widget_package') {
      try { return content(require('../../src/main/mcp-widget-package').author(args)); }
      catch (problem) { return content({message:problem.message}, true); }
    }
    if (name === 'compose_macro') {
      try { return content(composeMacro(args)); }
      catch (problem) { return content({ message: problem.message }, true); }
    }
    if (name === 'preview_profile' || name === 'validate_profile') {
      try {
        if ((args.page !== undefined && typeof args.page !== 'string') || (args.portrait !== undefined && typeof args.portrait !== 'boolean')) {
          throw new Error('Choose a page ID and a landscape or portrait layout.');
        }
        const layout = offlineLayout(args.profile, args);
        return content(name === 'preview_profile' ? layout : { valid: true });
      } catch (problem) {
        return content({ valid: false, message: problem.message }, true);
      }
    }
    try {
      const result = await liveRead(name, args);
      if (!result.ok) return content({ message: result.message }, true);
      if (name !== 'preview_draft') return content(result.data);
      const { summary, image } = previewImageContent(result.data);
      const packet = content(summary);
      packet.content.push(image);
      return packet;
    } catch (problem) {
      return content({ status: 'unavailable', message: problem.message }, true);
    }
  }

  return {
    close() { link?.close(); },
    async receive(request) {
      const { jsonrpc, id, method, params } = request;
      if (jsonrpc !== '2.0' || typeof method !== 'string') return error(null, -32600, 'Invalid request.');
      if (id === undefined) return;
      if (typeof id !== 'string' && !Number.isSafeInteger(id)) return error(null, -32600, 'Invalid request ID.');
      const version = params?._meta?.['io.modelcontextprotocol/protocolVersion'];
      const modern = version === MODERN;
      if (version !== undefined && !modern) return send({ jsonrpc: '2.0', id,
        error: { code: -32022, message: 'Unsupported protocol version', data: { supported: [MODERN], requested: version } } });
      const reply = (key, result) => respond(key, modern ? { resultType: 'complete', ...result } : result);
      const extensions = params?._meta?.['io.modelcontextprotocol/clientCapabilities']?.extensions;
      protocol = modern ? PROTOCOLS[0] : legacy;
      const appTypes = extensions?.['io.modelcontextprotocol/ui']?.mimeTypes;
      layoutApp = modern ? Array.isArray(appTypes) && appTypes.includes(LAYOUT_APP.mimeType) : legacyApp;
      if (modern && method === 'server/discover') return reply(id, {
        supportedVersions: [MODERN], capabilities: { tools: {}, resources: {}, prompts: {}, extensions: { [TASKS]: {} } },
        _meta: { 'io.modelcontextprotocol/serverInfo': { name: NAME, version: VERSION } },
      });
      if (!modern && method === 'initialize') {
        const requested = params?.protocolVersion;
        const types=params?.capabilities?.extensions?.['io.modelcontextprotocol/ui']?.mimeTypes;
        layoutApp=Array.isArray(types) && types.includes(LAYOUT_APP.mimeType);
        protocol = PROTOCOLS.includes(requested) ? requested : PROTOCOLS[0];
        legacy = protocol;
        legacyApp = layoutApp;
        return reply(id, { protocolVersion: protocol,
          capabilities: { tools: {}, resources: { subscribe: true }, prompts: {} }, serverInfo: { name: NAME, version: VERSION } });
      }
      if (method === 'ping') return reply(id, {});
      if (!protocol) return error(id, -32002, 'Initialize the Lastra server first.');
      if (modern && method.startsWith('tasks/')) {
        const batch = params?.taskId;
        if (!(tasks.get(batch) > Date.now())) return error(id, -32602, 'Unknown Lastra task.');
        if (method === 'tasks/update') return error(id, -32602, 'Only the deck can review a saved gesture.');
        if (!['tasks/get', 'tasks/cancel'].includes(method)) return error(id, -32601, 'Method unavailable.');
        try {
          const cancel = method === 'tasks/cancel';
          const result = await liveRead('batch', { command: cancel ? 'cancel' : 'status', batch });
          if (!result.ok) return error(id, -32602, 'Lastra task unavailable.');
          return reply(id, cancel ? {} : taskStatus(result.data, false, content));
        } catch { return error(id, -32603, 'Lastra task unavailable.'); }
      }
      const collections = {
        'tools/list': ['tools', TOOLS.map(({ example, ...entry }) => {
          if (protocol !== PROTOCOLS[0]) delete entry.outputSchema;
          if (layoutApp && ['profile_layout','preview_profile'].includes(entry.name)) {
            return {...entry,_meta:{ui:{resourceUri:LAYOUT_APP.uri}}};
          }
          return entry;
        })],
        'resources/list': ['resources', layoutApp?[...RESOURCES,LAYOUT_APP]:RESOURCES],
        'prompts/list': ['prompts', PROMPTS],
      };
      if (Object.hasOwn(collections, method)) {
        try { return reply(id, paginate(...collections[method], params?.cursor)); }
        catch (problem) { return error(id, -32602, problem.message); }
      }
      if (method === 'tools/call' && typeof params?.name === 'string') {
        const result = await tool(params.name, params.arguments ?? {});
        const capability = extensions?.[TASKS];
        if (modern && capability && typeof capability === 'object' && !Array.isArray(capability)
            && params.name === 'batch' && params.arguments?.command === 'run' && !result.isError) {
          const data = /** @type {any} */ (result.structuredContent);
          if (data?.status === 'running') {
            for (const [key, expires] of tasks) if (expires <= Date.now()) tasks.delete(key);
            tasks.set(data.batch, data.createdAt + data.ttlMs);
            return reply(id, taskStatus(data, true, content));
          }
        }
        return reply(id, result);
      }
      if (method === 'resources/templates/list') {
        try { return reply(id, paginate('resourceTemplates', RESOURCE_TEMPLATES, params?.cursor)); }
        catch (problem) { return error(id, -32602, problem.message); }
      }
      if (method === 'resources/subscribe' || method === 'resources/unsubscribe') {
        let resource;
        try { resource = resourceParameters(params?.uri); }
        catch { return error(id, -32602, 'Invalid Lastra resource URI.'); }
        if (resource?.tool !== 'events_since') return error(id, -32002, 'This resource has no subscriptions.');
        const existing = [...subscriptions].find(([, uri]) => uri === params.uri)?.[0];
        try {
          if (method === 'resources/subscribe' && (!existing || link?.disconnected)) {
            const result = await liveRead('event_subscribe', resource.args);
            if (!result.ok) return error(id, -32002, result.message);
            subscriptions.set(result.data.subscription, params.uri);
          } else if (method === 'resources/unsubscribe' && existing) {
            subscriptions.delete(existing);
            if (link && !link.disconnected) await liveRead('event_unsubscribe', { subscription: existing });
          }
          return reply(id, {});
        } catch {
          return error(id, -32002, 'The local Lastra connection is unavailable.');
        }
      }
      if (method === 'resources/read') {
        if (layoutApp && params?.uri===LAYOUT_APP.uri) {
          const text=fs.readFileSync(require('node:path').join(__dirname,'layout.html'),'utf8');
          return reply(id,{contents:[{uri:LAYOUT_APP.uri,mimeType:LAYOUT_APP.mimeType,text,
            _meta:{ui:{csp:{connectDomains:[],resourceDomains:[]}}}}]});
        }
        const resource = RESOURCES.find(({ uri }) => uri === params?.uri);
        let value;
        if (resource?.uri === 'lastra://v1/capabilities') value = await capabilities();
        else if (resource?.uri === 'lastra://v1/profile/example') value = TOOLS.find(({ name }) => name === 'preview_profile').example.profile;
        else if (resource?.uri === 'lastra://v1/reference') value = { version: CATALOG_VERSION, paths: REFERENCE };
        else {
          let live;
          try { live = resourceParameters(params?.uri); }
          catch { return error(id, -32602, 'Invalid Lastra resource URI.'); }
          if (!live) return error(id, -32002, 'Resource unavailable.');
          const result = await tool(live.tool, live.args ?? {});
          if (result.isError) return error(id, -32002, 'The Lastra resource or its grant is unavailable.');
          value = JSON.parse(result.content[0].text);
        }
        return reply(id, { contents: [{ uri: params.uri, mimeType: 'application/json', text: JSON.stringify(value) }] });
      }
      if (method === 'prompts/get') {
        try {
          const result = promptResult(params?.name, params?.arguments);
          return result ? reply(id, result) : error(id, -32602, 'Prompt unavailable.');
        } catch (problem) { return error(id, -32602, problem.message); }
      }
      return error(id, -32601, 'Method unavailable.');
    },
  };
}

function serve(credential) {
  const server = createSession({ credential, send: (packet) => writeFrame(process.stdout, packet) });
  let pending = Promise.resolve();
  let count = 0;
  let closed = false;
  const stop = () => { closed = true; server.close(); process.stdin.pause(); };
  process.stdout.on('error', stop);
  process.stdin.on('error', stop);
  process.stdin.once('end', () => { void pending.finally(stop); });
  readFrames(process.stdin, (request) => {
    if (closed) return;
    if (count >= 16) {
      if (typeof request.id === 'string' || Number.isSafeInteger(request.id)) {
        writeFrame(process.stdout, { jsonrpc: '2.0', id: request.id, error: { code: -32000, message: 'Too many outstanding requests.' } });
      }
      return;
    }
    count++;
    pending = pending.then(() => closed ? undefined : server.receive(request)).catch((problem) => {
      process.stderr.write(`Lastra MCP session stopped: ${problem?.message ?? problem}\n`);
      stop();
    }).finally(() => { count--; });
  }, () => {
    writeFrame(process.stdout, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Invalid MCP message.' } });
    stop();
  });
  process.stdin.resume();
}

/**
 * @param {string[]} args
 * @param {string | undefined} credential
 */
async function run(args, credential) {
  if (args[0] === '--managed' && args.length === 3) {
    return serve(require('../../src/main/mcp-client-setup').managedCredential(args[1], args[2]));
  }
  const [mode,file] = args;
  if (['--list','--call','--watch'].includes(mode)) {
    const { localCli } = require('../../src/main/local-cli');
    const controller = new AbortController();
    const stop = () => controller.abort();
    process.once('SIGINT',stop);
    process.once('SIGTERM',stop);
    const output = value => new Promise((resolve,reject) => {
      process.stdout.write(JSON.stringify(value) + '\n',error => error ? reject(error) : resolve(true));
    });
    try {
      if (!await localCli(args,credential,output,{signal:controller.signal})) process.exitCode = 1;
    } finally {
      process.off('SIGINT',stop);
      process.off('SIGTERM',stop);
    }
    return;
  }
  if (!mode) return serve(credential);
  if (mode === '--check') {
    const link = await connectAgent(credential);
    try { writeFrame(process.stdout, await link.call('connection')); } finally { link.close(); }
    return;
  }
  if (!['--validate', '--preview'].includes(mode) || !file) throw new Error('Use --list, --call, --watch, --check, --validate PROFILE or --preview PROFILE.');
  const raw = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  const layout = offlineLayout(raw);
  writeFrame(process.stdout, mode === '--preview' ? layout : { valid: true });
}

if (require.main === module) {
  run(process.argv.slice(2), process.env.LASTRA_AGENT_CREDENTIAL).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { createSession };
