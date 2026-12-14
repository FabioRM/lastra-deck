'use strict';

// Display the archived sequences on the panel without touching the live deck.
const {app,screen,BrowserWindow}=require('electron');
const {setTimeout:wait}=require('node:timers/promises');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {findEdgeDisplay}=require('../src/main/display');
const root=path.resolve(__dirname,'..','docs','habitat-studies');
if(app.isPackaged || process.argv.slice(2).length) throw Error('Run with the project Electron executable');
app.setPath('userData',fs.mkdtempSync(path.join(app.getPath('temp'),'lastra-study-')));
setTimeout(()=>{console.error('Panel playback timeout'); app.exit(1);},60000);
app.whenReady().then(async()=>{
  const edge=findEdgeDisplay(screen.getAllDisplays(),null,'win32');
  if(!edge) throw Error('Connect the XENEON EDGE first');
  const win=new BrowserWindow({...edge.bounds,show:false,frame:false,focusable:false,skipTaskbar:true,
    backgroundColor:'#0b1417',webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
  win.setIgnoreMouseEvents(true);
  win.setAlwaysOnTop(true,'screen-saver');
  const read=script=>win.webContents.executeJavaScript(script);
  await win.loadFile(path.join(root,'steps.html'));
  const ids=await read("Array.from(document.querySelector('select').options,o=>o.value)");
  assert.equal(ids.length,5);
  const output=fs.mkdtempSync(path.resolve(__dirname,'..','out','steps-review-'));
  console.log(output);
  for(const id of ids) {
    assert.match(id,/^[a-zA-Z]+$/);
    const info=JSON.parse(fs.readFileSync(path.join(root,id,'timing.json'),'utf8'));
    assert.equal(info.frames.length,12);
    assert.equal(info.focus,id);
    await read(`(() => {
      const field=document.querySelector('#species');
      field.value=${JSON.stringify(id)};
      field.dispatchEvent(new Event('change'));
    })()`);
    for(let i=0;i<60 && await read("document.querySelector('#toggle').disabled");i++) await wait(60);
    assert.equal(await read("document.querySelector('#toggle').disabled"),false);
    assert.ok((await read("document.querySelector('[role=status]').textContent")).includes(String(info.seed)));
    win.showInactive();
    assert.equal(await read('document.documentElement.scrollHeight<=innerHeight'),true,'Controls below the panel edge');
    assert.ok(win.isVisible() && screen.getDisplayMatching(win.getBounds()).id===edge.id);
    await read(`(() => {
      const field=document.querySelector('#step');
      field.value='3';
      field.dispatchEvent(new Event('input'));
      document.querySelector('#speed').value='1';
      document.querySelector('#toggle').click();
    })()`);
    await wait(950);
    const frame=await win.webContents.capturePage();
    assert.ok(!frame.isEmpty());
    fs.writeFileSync(path.join(output,id+'.png'),frame.resize({width:1060}).toPNG());
    const first=await read("document.querySelector('#step').value");
    await read("document.querySelector('#speed').value='0.25'");
    await wait(540);
    assert.notEqual(await read("document.querySelector('#step').value"),first);
    await wait(2700);
    console.log(id,info.seed,frame.getSize());
  }
  app.exit(0);
}).catch(error=>{console.error(error);app.exit(1);});
