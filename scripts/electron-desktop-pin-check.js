'use strict';

const { app, BrowserWindow, screen }=require('electron');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const { DesktopPin,visibleTiles }=require('../src/main/desktop-pin');
const folder=fs.mkdtempSync(path.join(os.tmpdir(),'lastra-pin-check-'));
app.setPath('userData',folder);

app.whenReady().then(async()=>{
  const deck=new BrowserWindow({show:false,focusable:false,frame:false,width:360,height:300,
    webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});
  const file=path.join(folder,'deck.html');
  fs.writeFileSync(file,`<!doctype html><meta charset="utf-8">
    <button class="key" data-id="key" style="width:160px;height:80px"><span class="label">Test</span></button>
    <div data-widget-id="meter" style="width:200px;height:100px;background:#128">Meter</div>
    <div data-widget-id="blocked"><input></div><dialog>Hidden</dialog>`);
  const errors=[];
  const pin=new DesktopPin({BrowserWindow,screen,reader:()=>null,t:v=>v,deck:()=>deck,
    lockDown:c=>c.setWindowOpenHandler(()=>({action:'deny'})),report:e=>errors.push(e.message)});
  try {
    await deck.loadFile(file);
    deck.showInactive();
    await deck.webContents.executeJavaScript('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))');
    const list=()=>deck.webContents.executeJavaScript('('+visibleTiles.toString()+')()');
    const tiles=await list();
    assert.deepEqual(tiles.map(r=>r.id),['key','meter']);
    for (const tile of tiles) {
      await pin.pin(deck,tile);
      assert.deepEqual(errors,[]);
      assert.ok(pin.current?.win.isVisible());
      assert.equal(pin.current.win.isFocused(),false);
      assert.ok(pin.current.url.startsWith('data:image/png'));
      assert.ok(await pin.current.win.webContents.executeJavaScript('document.images[0].decode().then(()=>document.images[0].naturalWidth>0)'));
      clearTimeout(pin.current.timer);
      await deck.webContents.executeJavaScript('document.querySelector("dialog").showModal()');
      await pin.frame(pin.current);
      assert.equal(pin.current,null);
      await deck.webContents.executeJavaScript('document.querySelector("dialog").close()');
    }
    console.log('Non-activating desktop key and widget pins rendered and closed on a modal.');
  } finally {
    pin.stop();deck.destroy();
    try { fs.rmSync(folder,{recursive:true,force:true}); } catch { /* Chromium can still own the temporary profile. */ }
  }
}).then(()=>app.exit(0),error=>{console.error(error);app.exit(1);});
