'use strict';

// Test-only host for the reviewed, bundled HTML example. No plugin paths from
// the command line, settings, network or imported widget packages.
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {once}=require('node:events');
const {setTimeout:wait}=require('node:timers/promises');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const ID='org.lastra.break';
const folder=path.resolve(__dirname,'../test/fixtures/openaction');

function discover() {
  const subdir=fs.readdirSync(folder,{withFileTypes:true}).find(item=>item.isDirectory() && item.name===ID+'.sdPlugin');
  assert.ok(subdir,'Missing OpenAction example');
  const root=path.join(folder,subdir.name);
  const files=['manifest.json','plugin.html','inspector.html','client.js','pause.svg'].map(name=>path.join(root,name));
  for (const file of files) assert.ok(fs.lstatSync(file).isFile() && fs.statSync(file).size<=16384);
  const manifest=JSON.parse(fs.readFileSync(files[0],'utf8'));
  const [action]=manifest.Actions;
  assert.equal(manifest.Version,'1.0.0');
  assert.equal(manifest.CodePath,'plugin.html');
  assert.equal(manifest.Actions.length,1);
  assert.equal(action.UUID,ID+'.card');
  assert.equal(action.PropertyInspectorPath,'inspector.html');
  assert.deepEqual(action.Controllers,['Keypad']);
  assert.ok(action.States.length===2 && action.States.every(state=>state.Image==='pause'));
  return {files,action:action.UUID};
}

function accept(role,context,message) {
  if (!message || message.context!==context) throw Error('Wrong action context');
  const {event,payload}=message;
  if (role==='inspector' && event==='setSettings' && typeof payload?.label==='string' &&
    /^[^\p{Cc}]{1,24}$/u.test(payload.label) && Object.keys(payload).length===1) return {label:payload.label};
  if (role==='plugin' && event==='setState' && [0,1].includes(payload?.state)) return {state:payload.state};
  if (role==='plugin' && event==='setTitle' && typeof payload?.title==='string' && payload.title.length<=48) {
    return {title:payload.title};
  }
  throw Error('Unsupported OpenAction event');
}

async function pilot() {
  const {BrowserWindow,session}=require('electron');
  const {WebSocketServer}=require('ws');
  const {files,action}=discover();
  const host=new WebSocketServer({host:'127.0.0.1',port:0,maxPayload:4096,perMessageDeflate:false});
  await once(host,'listening');
  const {port}=host.address();
  const context=randomUUID();
  const clients=new Map();
  const windows=[];
  const tokens=new Map([['registerPlugin',randomUUID()],['registerPropertyInspector',randomUUID()]]);
  const settings={label:'Break'};
  const display={};
  let updates=0,problem;
  const send=(role,event)=>clients.get(role).send(JSON.stringify({event,context,action,device:'fixture',
    payload:{settings,coordinates:{column:0,row:0},controller:'Keypad',state:display.state??0}}));
  const until=async predicate=>{
    for (let i=0;i<150;i++) {
      if (problem) throw problem;
      if (await predicate()) return;
      await wait(20);
    }
    throw Error('OpenAction client did not respond');
  };
  host.on('connection',socket=>{
    let role;
    const timeout=setTimeout(()=>socket.terminate(),1500);
    socket.on('error',()=>socket.terminate());
    socket.on('close',()=>clearTimeout(timeout));
    socket.on('message',(bytes,binary)=>{
      try {
        if (binary) throw Error('Expected JSON');
        const message=JSON.parse(bytes.toString('utf8'));
        if (!role) {
          if (!tokens.has(message.event) || message.uuid!==tokens.get(message.event)) return socket.terminate();
          tokens.delete(message.event);
          clearTimeout(timeout);
          role=message.event==='registerPlugin'?'plugin':'inspector';
          clients.set(role,socket);
          return;
        }
        const update=accept(role,role==='plugin'?context:inspectorId,message);
        if (role==='inspector') {
          Object.assign(settings,update);
          send('plugin','didReceiveSettings');
        } else {
          Object.assign(display,update);
          updates++;
        }
      } catch (error) {
        if (role) problem=error;
        socket.terminate();
      }
    });
  });
  const inspectorId=tokens.get('registerPropertyInspector');
  async function launch(file,event) {
    const isolated=session.fromPartition('openaction-'+randomUUID());
    isolated.setPermissionRequestHandler((_contents,_permission,answer)=>answer(false));
    isolated.setPermissionCheckHandler(()=>false);
    const allowed=new Set([file,files[3]].map(name=>pathToFileURL(name).href));
    allowed.add('ws://127.0.0.1:'+port+'/');
    isolated.webRequest.onBeforeRequest((request,answer)=>answer({cancel:!allowed.has(request.url)}));
    const win=new BrowserWindow({show:false,webPreferences:{session:isolated,sandbox:true,contextIsolation:true,
      nodeIntegration:false,backgroundThrottling:false}});
    windows.push(win);
    const contents=win.webContents;
    contents.setWindowOpenHandler(()=>({action:'deny'}));
    contents.on('will-navigate',e=>e.preventDefault());
    await win.loadFile(file);
    assert.ok(await contents.executeJavaScript("typeof require==='undefined' && !window.lastra"));
    const args=JSON.stringify([port,tokens.get(event),event,JSON.stringify({application:{name:'Lastra pilot',version:'1.0.0'}})]);
    await contents.executeJavaScript('window.connectOpenActionSocket(...'+args+')');
    await until(()=>!tokens.has(event));
    return contents;
  }
  try {
    await launch(files[1],'registerPlugin');
    const inspector=await launch(files[2],'registerPropertyInspector');
    send('plugin','willAppear');
    await until(()=>display.title==='Focus');
    send('inspector','didReceiveSettings');
    await until(()=>inspector.executeJavaScript("!document.getElementById('save').disabled"));
    await inspector.executeJavaScript("document.getElementById('label').value='Coffee';document.getElementById('save').click()");
    await until(()=>settings.label==='Coffee');
    send('plugin','keyDown');
    await until(()=>display.state===1 && display.title==='Coffee …');
    send('plugin','keyUp');
    await until(()=>display.title==='Coffee');
    const before=updates;
    send('plugin','willDisappear');
    send('plugin','keyDown');
    send('plugin','willAppear');
    await until(()=>display.title==='Focus');
    assert.equal(updates,before+1);
    console.log('OpenAction manifest, isolated WebSockets, inspector, press, release and teardown verified.');
  } finally {
    for (const win of windows) if (!win.isDestroyed()) win.destroy();
    for (const connection of host.clients) connection.terminate();
    await new Promise(resolve=>host.close(resolve));
  }
}

module.exports={discover,accept,pilot};
