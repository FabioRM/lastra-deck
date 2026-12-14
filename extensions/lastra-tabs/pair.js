/* global chrome, site, tabBridge, document */
'use strict';

const form = document.querySelector('form');
const statusText = document.getElementById('status');
const stop = document.getElementById('stop');
const code = document.getElementById('code');
const sites = document.getElementById('sites');

async function loadSites() {
  const tabs = await chrome.tabs.query({windowType:'normal'});
  const choices = [...new Set(tabs.map(site).filter(Boolean))].sort();
  for (const origin of choices) {
    const row = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.value = origin;
    row.append(box,origin);
    sites.append(row);
  }
  if (!choices.length) statusText.textContent = 'Open an HTTPS page and refresh this tab.';
}
void loadSites();

async function sign(secret,message) {
  const bytes = new TextEncoder();
  const key = await crypto.subtle.importKey('raw',bytes.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const hash = await crypto.subtle.sign('HMAC',key,bytes.encode(message));
  return [...new Uint8Array(hash)].map(n => n.toString(16).padStart(2,'0')).join('');
}

form.onsubmit = event => {
  event.preventDefault();
  const allowed = new Set([...sites.querySelectorAll('input:checked')].map(box => box.value));
  const parts = /^(\d{4,5})-([0-9a-f]{16})$/i.exec(code.value.trim());
  if (!allowed.size || !parts || Number(parts[1]) > 65535) {
    statusText.textContent = 'Select at least one site and enter the code shown on the deck.';
    return;
  }
  const socket = new WebSocket('ws://127.0.0.1:' + parts[1] + '/tabs');
  const nonce = crypto.randomUUID();
  let authorised = false;
  const alive = () => authorised && socket.readyState === WebSocket.OPEN;
  const bridge = tabBridge(chrome,allowed,alive);
  form.hidden = true;
  stop.hidden = false;
  code.value = '';
  statusText.textContent = 'Connecting…';
  stop.onclick = () => socket.close();
  socket.onclose = () => {
    statusText.textContent = 'Disconnected. Reload this page to pair again.';
    stop.hidden = true;
  };
  socket.onopen = () => socket.send(JSON.stringify({nonce}));
  let queue = Promise.resolve();
  socket.onmessage = event => {
    queue = queue.then(async () => {
      if (typeof event.data !== 'string' || event.data.length > 1024) throw Error();
      const message = JSON.parse(event.data);
      if (!authorised) {
        const secret = parts[2].toLowerCase();
        if (message.proof !== await sign(secret,'deck/' + nonce)) throw Error();
        socket.send(JSON.stringify({proof:await sign(secret,'tabs/' + nonce)}));
        authorised = true;
        statusText.textContent = 'Connected to Lastra. Close this tab to stop sharing.';
        return;
      }
      const {request,action} = message;
      if (!alive() || typeof request !== 'string') throw Error();
      let ok;
      try { ok = action === 'read' || await bridge.apply(message); } catch { ok = false; }
      const state = await bridge.scan();
      if (alive()) socket.send(JSON.stringify({request,ok,...state}));
    }).catch(() => socket.close());
  };
};
