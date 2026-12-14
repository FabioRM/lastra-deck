// @ts-check
'use strict';

const net = require('node:net');
const dgram = require('node:dgram');
const { randomBytes } = require('node:crypto');
const { readResponseText } = require('./response-text');

const local = '127.0.0.1';
const clean = value => String(value).replace(/[\p{Cc}\p{Cf}]/gu,' ').trim().slice(0,240);
const printable = value => typeof value === 'string' && /^[\x20-\x7e]{1,120}$/.test(value);

function commandSpec(raw) {
  const { kind, id, label, port, topic, payload, url, address, args = [] } = raw ?? {};
  if (typeof id !== 'string' || !/^[a-z0-9_-]{1,32}$/.test(id) || typeof label !== 'string' || !clean(label) || label.length > 64) {
    throw Error('Give each command an ID and a short label.');
  }
  const base = { kind, id, label:clean(label) };
  if (kind === 'http') {
    let endpoint;
    try { endpoint = new URL(url); } catch { throw Error('Check the HTTP address.'); }
    if (typeof url !== 'string' || url.length > 1024 || endpoint.username || endpoint.password || endpoint.hash || endpoint.search ||
        !(endpoint.protocol === 'https:' || (endpoint.protocol === 'http:' && endpoint.hostname === local)) ||
        typeof payload !== 'string' || Buffer.byteLength(payload) > 4096) throw Error('Use HTTPS or local HTTP and a short JSON body.');
    try { JSON.parse(payload); } catch { throw Error('Check the JSON body.'); }
    return { ...base, url:endpoint.href, payload, destination:'POST ' + endpoint.origin + endpoint.pathname };
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Check the local port.');
  if (kind === 'mqtt' && printable(topic) && !/[+#]/.test(topic) && typeof payload === 'string' && Buffer.byteLength(payload) <= 1024) {
    return { ...base, port, topic, payload, destination:local + ':' + port + ' ' + topic };
  }
  if (kind === 'osc' && printable(address) && /^\/[\w/-]+$/.test(address) && Array.isArray(args) && args.length <= 8 &&
      args.every(value => printable(value) || (Number.isFinite(value) && Math.abs(value) <= 2147483647))) {
    return { ...base, port, address, args, destination:local + ':' + port + ' ' + address };
  }
  throw Error('Check MQTT topic and payload or OSC address and arguments.');
}

// A single, non-retained MQTT 3.1.1 QoS 1 publish to a local broker.
// No subscriptions, redirects, persistent session, retransmission or reconnect.
function mqtt({ port, topic, payload }, signal) {
  function field(text) {
    const bytes = Buffer.from(text);
    return Buffer.concat([Buffer.from([bytes.length >> 8, bytes.length & 255]), bytes]);
  }
  function frame(header, parts) {
    const body = Buffer.concat(parts);
    const length = body.length;
    return Buffer.concat([Buffer.from(length < 128 ? [header,length] : [header,128 | (length & 127),length >> 7]),body]);
  }
  signal.throwIfAborted();
  return new Promise((resolve,reject) => {
    const socket = net.createConnection({host:local, port, signal});
    let connected = false;
    let pending = Buffer.alloc(0);
    const fail = () => { socket.destroy(); reject(Error('MQTT acknowledgement unavailable')); };
    socket.once('error',fail);
    socket.once('close',fail);
    socket.once('connect',() => socket.write(frame(16,[field('MQTT'),Buffer.from([4,2,0,10]),
      field('lastra' + randomBytes(8).toString('hex'))])));
    socket.on('data',bytes => {
      if (pending.length + bytes.length > 4) return fail();
      pending = Buffer.concat([pending,bytes]);
      if (pending.length < 4) return;
      if (!connected) {
        if (!pending.equals(Buffer.from([32,2,0,0]))) return fail();
        connected = true;
        pending = Buffer.alloc(0);
        socket.write(frame(50,[field(topic),Buffer.from([0,1]),Buffer.from(payload)]));
      } else {
        if (!pending.equals(Buffer.from([64,2,0,1]))) return fail();
        socket.end(Buffer.from([224,0]),() => socket.destroy());
        resolve('MQTT PUBACK');
      }
    });
  });
}

function oscString(text) {
  const buffer = Buffer.alloc((text.length + 4) & ~3);
  buffer.write(text,'ascii');
  return buffer;
}

function oscPacket({address,args}) {
  let types = ',';
  const params = args.map(value => {
    if (typeof value === 'string') { types += 's'; return oscString(value); }
    const bytes = Buffer.alloc(4);
    if (Number.isInteger(value)) { types += 'i'; bytes.writeInt32BE(value); }
    else { types += 'f'; bytes.writeFloatBE(value); }
    return bytes;
  });
  return Buffer.concat([oscString(address),oscString(types),...params]);
}

function oscReply(packet) {
  if (packet.length > 2048 || packet.length % 4) throw Error('Invalid OSC message');
  let offset = 0;
  function string() {
    const end = packet.indexOf(0,offset);
    if (end < 0 || end - offset > 120) throw Error('Invalid OSC string');
    const text = packet.toString('ascii',offset,end);
    offset = (end + 4) & ~3;
    return text;
  }
  const address = string(), types = string();
  if (!address.startsWith('/') || !/^,[ifs]{0,8}$/.test(types)) throw Error('Unsupported OSC reply');
  const args = [...types.slice(1)].map(type => {
    if (type === 's') return string();
    const value = type === 'i' ? packet.readInt32BE(offset) : packet.readFloatBE(offset);
    offset += 4;
    return value;
  });
  if (offset !== packet.length) throw Error('Invalid OSC size');
  return clean([address,...args].join(' '));
}

function osc(command, signal) {
  const packet = oscPacket(command);
  signal.throwIfAborted();
  return new Promise((resolve,reject) => {
    const socket = dgram.createSocket('udp4');
    let timer, done = false;
    function finish(value) {
      if (done) return;
      done = true;
      signal.removeEventListener('abort',cancel);
      clearTimeout(timer);
      socket.close();
      if (value) resolve(value);
      else reject(Error('OSC response unavailable'));
    }
    const cancel = () => finish(null);
    socket.on('error',cancel);
    socket.once('message', bytes => {
      try { finish(oscReply(bytes)); } catch { cancel(); }
    });
    socket.connect(command.port,local,() => {
      if (!done) socket.send(packet,error => {
        if (error) cancel();
        else if (!done) timer = setTimeout(() => finish('OSC sent · no reply'),1200);
      });
    });
    signal.addEventListener('abort',cancel,{once:true});
  });
}

async function sendCommand(command, signal, fetcher = globalThis.fetch) {
  if (command.kind === 'mqtt') return mqtt(command,signal);
  if (command.kind === 'osc') return osc(command,signal);
  if (command.kind !== 'http') throw Error('Unknown command');
  const response = await fetcher(command.url,{ method:'POST', headers:{ 'Content-Type':'application/json' },
    body:command.payload, credentials:'omit', redirect:'error', signal });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    return 'HTTP ' + response.status;
  }
  return clean('HTTP ' + response.status + ' ' + await readResponseText(response,16384));
}

module.exports = { commandSpec, sendCommand, oscPacket, oscReply };
