'use strict';

// Resource server only. Trust is established on the PC before launch.
// No browser cookie, pairing secret or stdio credential is accepted here.
const { createPublicKey, verify } = require('node:crypto');
const version = '2025-11-25';
const scope = 'lastra:paired:read';
const uri = 'lastra://v1/paired/page';
const metadata = '/.well-known/oauth-protected-resource/mcp';

function loadTrust(raw) {
  if (!raw || typeof raw !== 'string' || raw.length > 8192) return null;
  try {
    const { issuer, clientId, subject, deviceId, jwk } = JSON.parse(raw);
    const url = new URL(issuer);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
        ![issuer, clientId, subject, deviceId, jwk.kid].every(s => typeof s === 'string' && s.trim() && s.length <= 512) ||
        jwk.kty !== 'RSA' || jwk.d || jwk.alg && jwk.alg !== 'RS256' || jwk.use && jwk.use !== 'sig') return null;
    const key = createPublicKey({ format: 'jwk', key: { kty: 'RSA', n: jwk.n, e: jwk.e } });
    if (key.asymmetricKeyDetails.modulusLength < 2048 || key.asymmetricKeyDetails.modulusLength > 4096) return null;
    return { issuer, clientId, subject, deviceId, key, kid: jwk.kid };
  } catch { return null; }
}

function authenticated(trust, bearer, resource, now) {
  const match = /^Bearer ([\w-]+)\.([\w-]+)\.([\w-]+)$/i.exec(bearer);
  if (!match || bearer.length > 8192) return false;
  try {
    const [, head, body, signature] = match;
    const decode = segment => JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'));
    const header = decode(head);
    if (header.alg !== 'RS256' || header.kid !== trust.kid || header.typ !== 'at+jwt' || header.crit ||
        !verify('RSA-SHA256', Buffer.from(head + '.' + body), trust.key, Buffer.from(signature, 'base64url'))) return false;
    const token = decode(body);
    if (token.iss !== trust.issuer || token.aud !== resource || token.sub !== trust.subject || token.client_id !== trust.clientId ||
        typeof token.jti !== 'string' || !token.jti || !Number.isSafeInteger(token.exp) || !Number.isSafeInteger(token.iat) ||
        token.exp <= now || token.iat > now || token.exp - token.iat > 300 ||
        token.nbf !== undefined && (!Number.isSafeInteger(token.nbf) || token.nbf > now)) return false;
    return token.scope === scope ? 'read' : 'scope';
  } catch { return false; }
}

function rpc(message, view) {
  const { id, method, params } = message ?? {};
  const error = (code, message) => ({ jsonrpc: '2.0', id: null, error: { code, message } });
  if (message?.jsonrpc !== '2.0' || typeof method !== 'string' ||
      params !== undefined && (!params || typeof params !== 'object' || Array.isArray(params))) return error(-32600, 'Invalid request');
  if (id === undefined && method.startsWith('notifications/')) return null;
  if (!Number.isSafeInteger(id) && typeof id !== 'string') return error(-32600, 'Invalid request');
  const ok = result => ({ jsonrpc: '2.0', id, result });
  if (method === 'initialize') return ok({ protocolVersion: version, capabilities: { resources: {} },
    serverInfo: { name: 'lastra-paired', version: '1.0.0' } });
  if (method === 'ping') return ok({});
  if (method === 'resources/list') return ok({ resources: [{ uri, name: 'Shared page', mimeType: 'application/json' }] });
  if (method === 'resources/templates/list') return ok({ resourceTemplates: [] });
  if (method === 'resources/read') {
    if (params?.uri !== uri) return { ...error(-32002, 'Resource not found'), id };
    // Never return the companion revision, control nonces, transfers or other pages.
    const { selected, columns, buttons } = view;
    return ok({ contents: [{ uri, mimeType: 'application/json', text: JSON.stringify({ selected, columns, buttons }) }] });
  }
  return { ...error(-32601, 'Method not found'), id };
}

async function pairedMcp(host, req, res) {
  const send = (status, body) => {
    if (body) res.setHeader('Content-Type', 'application/json');
    res.writeHead(status);
    res.end(body && JSON.stringify(body));
  };
  const { trust, origin } = host;
  const resource = origin + '/mcp';
  if (!trust) return send(404);
  const headers = req.headers;
  if (headers.origin !== undefined && headers.origin !== origin ||
      headers['sec-fetch-site'] && headers['sec-fetch-site'] !== 'same-origin') return send(403);
  if (req.url === metadata && req.method === 'GET') return send(200, {
    resource, authorization_servers: [trust.issuer], scopes_supported: [scope], bearer_methods_supported: ['header'],
  });
  if (req.url !== '/mcp') return send(404);
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return send(405); }
  const authorize = () => authenticated(trust, headers.authorization, resource, host.now() / 1000);
  const auth = authorize();
  if (auth !== 'read') {
    res.setHeader('WWW-Authenticate', 'Bearer resource_metadata="' + origin + metadata + '", scope="' + scope + '"' +
      (auth ? ', error="insufficient_scope"' : ''));
    return send(auth ? 403 : 401);
  }
  const stream = host.streams.get(trust.deviceId);
  const session = host.generation;
  const snapshot = () => {
    const device = host.devices.find(row => row.id === trust.deviceId);
    if (session !== host.generation || !stream || stream.destroyed || stream.writableEnded ||
        stream !== host.streams.get(trust.deviceId) || !device?.grants.includes('mcp')) return;
    return host.content(device)?.view;
  };
  if (!snapshot()) return send(403);
  if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(headers['content-type'] ?? '')) return send(415);
  if (headers['mcp-protocol-version'] !== undefined && headers['mcp-protocol-version'] !== version) return send(400);
  const accept = (headers.accept ?? '').split(',').map(s => s.trim().split(';')[0]);
  if (!accept.includes('application/json') || !accept.includes('text/event-stream')) return send(406);
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 16384) return send(413);
    chunks.push(chunk);
  }
  let message;
  try { message = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { return send(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
  if (message?.method !== 'initialize' && !headers['mcp-protocol-version']) return send(400);
  const view = snapshot();
  if (!view || authorize() !== 'read' || req.socket.destroyed) return send(403);
  const response = rpc(message, view);
  return response ? send(response.id === null ? 400 : 200, response) : send(202);
}

module.exports = { loadTrust, metadata, pairedMcp };
