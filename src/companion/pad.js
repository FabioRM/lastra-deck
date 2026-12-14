'use strict';

{
  const byId = id => document.getElementById(id);
  const it = navigator.language.startsWith('it');
  const t = (en,italian) => it ? italian : en;
  const pair = byId('pair'), status = byId('status'), keys = byId('keys'), pages = byId('pages');
  const code = byId('code'), connect = byId('connect');
  let stream, watchdog, retry, generation = 0, pending = false;
  if (it) {
    document.documentElement.lang = 'it';
    pair.querySelector('h1').textContent = 'Collega a Lastra';
    pair.querySelector('label').textContent = 'Codice';
    byId('hint').textContent = 'Inserisci il codice temporaneo mostrato sul PC.';
    connect.textContent = 'Collega';
  }
  const transfer = byId('transfer'), file = byId('file'), exchange = byId('exchange');
  let fileToken;
  function showFile(item) {
    transfer.hidden = !item;
    if (fileToken !== item?.token) file.value = '';
    fileToken = item?.token;
    exchange.onclick = null;
    if (!item) {
      byId('file-label').textContent = '';
      return;
    }
    const download = item.state === 'download';
    exchange.hidden = !download && item.state !== 'waiting';
    file.hidden = item.state !== 'waiting';
    exchange.textContent = download ? t('Download','Scarica') : t('Send to PC','Invia al PC');
    byId('file-label').textContent = download ? item.name + ' · ' + Math.ceil(item.size / 1024) + ' KiB' :
      item.state === 'received' ? t('Ready to save on the PC','Pronto per il salvataggio sul PC') :
      item.state === 'uploading' ? '…' : t('Choose a file up to 16 MiB','Scegli un file fino a 16 MiB');
    exchange.onclick = async () => {
      const ticket = generation;
      exchange.disabled = true;
      status.textContent = '…';
      try {
        if (download) {
          const response = await send('/download',{token:item.token});
          if (!response.ok) throw Error();
          const blob = await response.blob();
          if (ticket !== generation || blob.size !== item.size) throw Error();
          const link = document.createElement('a');
          link.href = URL.createObjectURL(blob);
          link.download = item.name;
          link.click();
          setTimeout(() => URL.revokeObjectURL(link.href),30000);
        } else {
          const selected = file.files[0];
          if (!selected?.size || selected.size > 16 * 1024 * 1024) throw Error();
          const response = await fetch('/upload',{method:'POST',cache:'no-store',credentials:'same-origin',
            headers:{'Content-Type':'application/octet-stream','X-Lastra-Transfer':item.token,
              'X-Lastra-Name':encodeURIComponent(selected.name)},body:selected,signal:AbortSignal.timeout(30000)});
          if (!response.ok) throw Error();
        }
        if (ticket === generation) {
          status.textContent = t('Transferred','Trasferito');
          file.value = '';
          exchange.hidden = true;
        }
      } catch {
        if (ticket === generation) status.textContent = t('Check the file type, size and transfer on the PC.',
          'Controlla tipo, dimensioni e trasferimento sul PC.');
      } finally { exchange.disabled = false; }
    };
  }
  function blank() {
    showFile();
    generation++;
    stream?.close();
    clearTimeout(watchdog);
    clearTimeout(retry);
    keys.replaceChildren();
    pages.replaceChildren();
    byId('name').textContent = code.value = status.textContent = '';
    pair.hidden = true;
    pending = false;
  }
  function pause() {
    blank();
    status.textContent = t('Paused or disconnected','In pausa o disconnesso');
    if (!document.hidden) retry = setTimeout(start,5000);
  }
  async function send(url,body) {
    return fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
      signal:AbortSignal.timeout(url === '/download' ? 30000 : 6000),cache:'no-store',credentials:'same-origin'});
  }
  async function act(command) {
    if (pending) return;
    pending = true;
    const ticket = generation;
    try {
      status.textContent = '…';
      const response = await send('/control',command);
      if (ticket !== generation) return;
      if ([401,423].includes(response.status)) return pause();
      if (command.action === 'page' && response.ok) return void start();
      status.textContent = response.ok ? t('Sent','Inviato') : t('Unavailable or changed','Non disponibile o modificato');
    } catch { if (ticket === generation) pause(); }
    finally { if (ticket === generation) pending = false; }
  }
  function draw(view) {
    showFile(view.transfer);
    byId('name').textContent = view.name;
    document.body.dataset.dim = view.dim;
    keys.dataset.cols = view.columns;
    const buttons = view.buttons.map((label,index) => {
      const key = document.createElement('button');
      key.textContent = label;
      key.onclick = () => void act({action:'press',index,revision:view.revision,nonce:Array.from(
        crypto.getRandomValues(new Uint8Array(16)),byte => byte.toString(16).padStart(2,'0')).join('')});
      return key;
    });
    keys.replaceChildren(...buttons);
    pages.replaceChildren(...view.pages.map(page => {
      const tab = document.createElement('button');
      tab.textContent = page.name;
      if (page.id === view.selected) tab.setAttribute('aria-current','page');
      tab.onclick = () => void act({action:'page',page:page.id,revision:view.revision});
      return tab;
    }));
    status.textContent = buttons.length ? '' : t('No compatible keys here.','Nessun tasto compatibile.');
  }
  async function start() {
    blank();
    if (document.hidden) return;
    const ticket = generation;
    try {
      const response = await send('/view',{});
      if (ticket !== generation) return;
      if (response.status === 401) { pair.hidden = false; return; }
      if (!response.ok) return pause();
      const view = await response.json();
      let previous = JSON.stringify(view);
      if (ticket !== generation) return;
      draw(view);
      stream = new EventSource('/events');
      const watch = () => { clearTimeout(watchdog); watchdog = setTimeout(pause,6000); };
      watch();
      stream.onerror = () => { if (ticket === generation) pause(); };
      stream.onmessage = event => {
        if (ticket !== generation) return;
        watch();
        if (event.data === 'clear') return pause();
        if (event.data !== 'alive' && event.data !== previous) {
          previous = event.data;
          draw(JSON.parse(event.data));
        }
      };
    } catch { if (ticket === generation) pause(); }
  }
  connect.onclick = async () => {
    if (!/^[0-9]{10}$/.test(code.value)) { code.focus(); return; }
    connect.disabled = true;
    const ticket = generation;
    try {
      const response = await send('/pair',{code:code.value});
      if (ticket !== generation) return;
      if (response.ok) void start();
      else status.textContent = t('Check the code or request a new one.','Controlla il codice o richiedine uno nuovo.');
    } catch { if (ticket === generation) pause(); }
    finally { code.value = ''; connect.disabled = false; }
  };
  document.addEventListener('visibilitychange',() => document.hidden ? blank() : void start());
  window.addEventListener('pagehide',blank);
  window.addEventListener('pageshow',() => void start());
}
