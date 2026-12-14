'use strict';

const {app, BrowserWindow, safeStorage} = require('electron');
const {setTimeout:wait} = require('node:timers/promises');
const {X509Certificate} = require('node:crypto');
const assert = require('node:assert/strict');
const {Companion} = require('../src/main/companion');

async function check() {
  const calls = [];
  const state = {profile:{pages:[]},activity:'work',allowed:true,dim:55};
  const host = new Companion(process.env.LASTRA_CHECK_DIR,{port:0,storage:safeStorage,
    context:()=>state,run:async action=>{calls.push(action); return {ok:true};}});
  const win = new BrowserWindow({show:false,width:360,height:720,
    webPreferences:{partition:'companion-test',sandbox:true,backgroundThrottling:false}});
  const evaluate = source => win.webContents.executeJavaScript(source);
  const until = async expression => {
    const end = Date.now()+8000;
    while (!await evaluate(expression)) {
      if (Date.now()>end) throw Error(expression+' timed out '+ await evaluate('document.body.innerText'));
      await wait(50);
    }
  };
  try {
    await host.start('127.0.0.1');
    const {origin,fingerprint,code} = await host.edit({action:'invite',name:'Test',columns:4,grants:['volume','files']});
    win.webContents.session.setCertificateVerifyProc(({hostname,certificate},done)=>{
      done(hostname==='127.0.0.1' && new X509Certificate(certificate.data).fingerprint256 === fingerprint ? 0 : -2);
    });
    await win.loadURL(origin);
    await until("!document.getElementById('pair').hidden");
    await evaluate("document.getElementById('code').value="+JSON.stringify(code)+";document.getElementById('connect').click()");
    await until("document.getElementById('keys').children.length===3");
    await evaluate("document.querySelector('#keys button').click()");
    await until("document.getElementById('status').textContent.length>1");
    assert.deepEqual(calls,[{type:'media',key:'voldown'}]);
    assert.equal(await evaluate('document.body.dataset.dim'),'55');
    assert.equal(await evaluate('document.cookie'),'');
    assert.ok(host.streams.size);
    await host.edit({action:'receive-file',id:host.devices[0].id});
    await until("!document.getElementById('transfer').hidden && !document.getElementById('file').hidden");
    await evaluate(`{
      const data = new DataTransfer();
      data.items.add(new File(['fixture'], 'Caffè.txt', {type:'text/plain'}));
      document.getElementById('file').files = data.files;
      document.getElementById('exchange').click();
    }`);
    await until("document.getElementById('exchange').hidden");
    assert.equal(host.files.slot.name,'Caffè.txt');
    assert.equal(host.files.slot.bytes.toString(),'fixture');
    state.allowed=false;
    host.hide();
    assert.equal(host.files.slot,null);
    await until("!document.getElementById('keys').children.length");
    state.allowed=true;
    await until("document.getElementById('keys').children.length===3");
    await host.edit({action:'revoke',id:host.devices[0].id});
    await until("!document.getElementById('keys').children.length");
    host.stop();
    await host.start('127.0.0.1');
    assert.equal(host.fingerprint,fingerprint);
    console.log('Companion pairing, touch command, file upload, session lock, reconnection and revocation verified in Chromium.');
  } finally { host.stop(); win.destroy(); }
}

if (!process.env.LASTRA_CHECK_DIR) throw Error('Run npm run check:electron');
app.whenReady().then(check).then(()=>app.exit(0),error=>{console.error(error);app.exit(1);});
