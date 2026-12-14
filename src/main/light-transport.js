'use strict';

const dgram = require('node:dgram');
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const tls = require('node:tls');
const { randomInt } = require('node:crypto');

const PRIVATE = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;
const local = ip => net.isIPv4(ip) && PRIVATE.test(ip) && !/\.(0|255)$/.test(ip);
const TIMEOUT = 2200;

function pinnedAgent({ host, fingerprint }, signal, port) {
  const agent = new https.Agent({ keepAlive: false });
  agent.createConnection = (_, ready) => {
    const socket = tls.connect({ host, port, rejectUnauthorized: false, minVersion: 'TLSv1.2', signal });
    const fail = err => { socket.destroy(); ready(err); };
    socket.setTimeout(TIMEOUT, () => socket.destroy(Error('Timeout')));
    socket.once('error', fail);
    socket.once('secureConnect', () => {
      socket.removeListener('error', fail);
      if (signal.aborted || socket.getPeerCertificate().fingerprint256 !== fingerprint) return fail(Error('Bridge changed'));
      ready(null, socket);
    });
  };
  return agent;
}

function request(device, path, method, data, signal, testPort = undefined) {
  const secure = device.kind === 'hue';
  const port = testPort ?? (secure ? 443 : device.kind === 'nanoleaf' ? 16021 : 80);
  const body = data === undefined ? undefined : JSON.stringify(data);
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT)]);
  return new Promise((resolve, reject) => {
    const req = (secure ? https : http).request({ host: device.host, port, path, method,
      signal: deadline, agent: secure ? pinnedAgent(device, deadline, port) : false,
      headers: body && { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
    }, res => {
      const chunks = [];
      let size = 0;
      res.on('error', reject);
      res.on('data', chunk => {
        if ((size += chunk.length) > 131072) res.destroy(Error('Oversize response'));
        else chunks.push(chunk);
      });
      res.on('end', () => {
        if (res.statusCode < 200 || res.statusCode >= 300) return reject(Error('Light unavailable'));
        try { resolve(size ? JSON.parse(Buffer.concat(chunks).toString()) : {}); }
        catch { reject(Error('Invalid light response')); }
      });
    });
    req.on('error', reject);
    req.end(body);
  });
}

function yeelight({ host }, method, params, signal, port = 55443) {
  return new Promise((resolve, reject) => {
    const id = randomInt(1, 2147483647);
    const socket = net.createConnection({ host, port, signal });
    const timer = setTimeout(() => socket.destroy(Error('Timeout')), TIMEOUT);
    socket.once('error', reject);
    socket.once('close', () => { clearTimeout(timer); reject(Error('Light disconnected')); });
    socket.once('connect', () => socket.write(JSON.stringify({ id, method, params }) + '\r\n'));
    let text = '';
    socket.setEncoding('utf8');
    socket.on('data', chunk => {
      text += chunk;
      if (text.length > 16384) return socket.destroy(Error('Oversize response'));
      const lines = text.split('\r\n');
      text = lines.pop();
      for (const line of lines) {
        try {
          const message = JSON.parse(line);
          if (message.id !== id) continue;
          if (!Array.isArray(message.result)) throw Error();
          resolve(message.result);
          return socket.destroy();
        } catch { return socket.destroy(Error('Invalid light response')); }
      }
    });
  });
}

function udp({ host, port, bind = 0, packet, accept, discover = false }, signal) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const socket = dgram.createSocket('udp4');
    const seen = new Map();
    const abort = () => finish(Error('Cancelled'));
    const timer = setTimeout(() => discover ? finish(null, [...seen.values()]) : finish(Error('Timeout')), TIMEOUT);
    let ended = false;
    function finish(error, result = undefined) {
      if (ended) return;
      ended = true;
      signal.removeEventListener('abort', abort);
      clearTimeout(timer);
      try { socket.close(); } catch { /* Bind failed. */ }
      if (error) reject(error);
      else resolve(result);
    }
    signal.addEventListener('abort', abort, { once: true });
    socket.on('error', finish);
    socket.on('message', (message, peer) => {
      if (message.length > 8192 || (!discover && peer.address !== host) || (discover && !local(peer.address))) return;
      try {
        const value = accept?.(message, peer);
        if (!value) return;
        if (!discover) return finish(null, value);
        if (seen.size < 24) seen.set(peer.address, { host: peer.address, ...value });
      } catch { /* Ignore unrelated datagrams. */ }
    });
    socket.bind(bind, () => {
      if (ended) return;
      try {
        if (host === '255.255.255.255') socket.setBroadcast(true);
        if (discover && host.startsWith('2') && host !== '255.255.255.255') socket.setMulticastTTL(1);
        socket.send(packet, port, host, error => { if (error || !accept) finish(error); });
      } catch (error) { finish(error); }
    });
  });
}

function lifxPacket(type, serial, body = Buffer.alloc(0)) {
  const frame = Buffer.alloc(36 + body.length);
  frame.writeUInt16LE(frame.length);
  frame.writeUInt16LE(type === 2 ? 0x3400 : 0x1400, 2);
  frame.writeUInt32LE(randomInt(2, 0x100000000), 4);
  if (serial) Buffer.from(serial, 'hex').copy(frame, 8);
  frame[22] = [102, 117].includes(type) ? 2 : 0;
  frame[23] = randomInt(256);
  frame.writeUInt16LE(type, 32);
  body.copy(frame, 36);
  return frame;
}

function lifx({ host, serial }, type, data, signal, port = 56700) {
  const packet = lifxPacket(type, serial, data);
  return udp({ host, port, packet, accept(reply) {
    if (reply.length < 36 || reply.readUInt16LE() !== reply.length || reply[23] !== packet[23]
        || !reply.subarray(4, 16).equals(packet.subarray(4, 16))) return;
    if (reply.readUInt16LE(32) !== (type === 101 ? 107 : 45)) return;
    return reply.subarray(36);
  } }, signal);
}

const goveePacket = (cmd, data) => Buffer.from(JSON.stringify({ msg: { cmd, data } }));
function govee({ host }, cmd, data, signal) {
  const read = cmd === 'devStatus';
  return udp({ host, port: 4003, bind: read ? 4002 : 0, packet: goveePacket(cmd, data),
    accept: read ? bytes => {
      const { msg } = JSON.parse(bytes.toString());
      if (msg.cmd === cmd) return msg.data;
    } : undefined }, signal);
}

function discovery(kind) {
  const base = { discover: true, host: '239.255.255.250' };
  if (kind === 'govee') return { ...base, port: 4001, bind: 4002, packet: goveePacket('scan', { account_topic: 'reserve' }),
    accept: bytes => JSON.parse(bytes.toString()).msg.cmd === 'scan' && {} };
  if (kind === 'yeelight') return { ...base, port: 1982,
    packet: Buffer.from('M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1982\r\nMAN: "ssdp:discover"\r\nST: wifi_bulb\r\n\r\n'),
    accept: bytes => /location:\s*yeelight:\/\//i.test(bytes.toString()) && {} };
  if (kind === 'lifx') {
    const packet = lifxPacket(2);
    return { ...base, host: '255.255.255.255', port: 56700, packet,
      accept: bytes => bytes.length >= 41 && bytes.readUInt16LE(32) === 3 && bytes.readUInt32LE(4) === packet.readUInt32LE(4)
        && { serial: bytes.subarray(8, 14).toString('hex') } };
  }
  const service = { wled: '_wled', nanoleaf: '_nanoleafapi', hue: '_hue' }[kind];
  if (!service) throw Error('Unsupported discovery');
  const label = Buffer.from(service);
  const name = Buffer.concat([Buffer.from([label.length]), label, Buffer.from('\x04_tcp\x05local\x00')]);
  const packet = Buffer.concat([Buffer.from('000000000001000000000000', 'hex'), name, Buffer.from('000c0001', 'hex')]);
  return { ...base, host: '224.0.0.251', port: 5353, packet,
    accept: bytes => bytes.length > 12 && (bytes[2] & 128) && bytes.includes(label) && {} };
}

module.exports = { local, request, yeelight, lifx, govee, lifxPacket, discovery,
  search: (kind, signal) => udp(discovery(kind), signal) };
