'use strict';

// Exercise the real isolated preload and RAWINPUT registration. Neither the
// physical cursor reader nor the cursor setter is used in this test.
const {app,screen,BrowserWindow,ipcMain}=require('electron');
const {setTimeout:wait}=require('node:timers/promises');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {findEdgeDisplay}=require('../src/main/display');
const {createCursorReturn}=require('../src/main/cursor-return');
const driver=require('../src/main/cursor-return-win32');
if(process.platform!=='win32' || app.isPackaged || process.argv.slice(2).length) throw Error('Run npm run check:cursor-panel');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lastra-cursor-'));
app.setPath('userData',dir);
fs.writeFileSync(path.join(dir,'deck-appearance.json'),JSON.stringify({version:1,cursorReturn:true}));
fs.writeFileSync(path.join(dir,'profile.json'),JSON.stringify({version:2,name:'Cursor check',locale:'en-GB',grid:{cols:8,rows:3},
  pages:[{id:'home',name:'Cursor check',keys:[{id:'sample',label:'Cursor',category:'app',icon:'timer',action:{type:'sequence',steps:[{type:'delay',ms:80}]}}]}]}));
const calls=[],events=[];
let point,home,panel,registrationCount=0,controller,mouseActivity;
driver.cursorReturnForDeck=({layout})=>{
  controller=createCursorReturn({layout,focus:()=>42,read:()=>point,move:p=>calls.push(p),
    watch:(win,cancel)=>{
      // Keep background desktop activity out of the scripted gesture. Simulate
      // mouse input in a separate case while exercising real hook ownership.
      mouseActivity=cancel;
      const cleanup=driver.watchMouse(win,()=>{});
      if(cleanup?.owned()) registrationCount++;
      return cleanup;
    }});
  return controller;
};
ipcMain.on('deck:touch-boundary',(_event,kind)=>events.push(kind));
const deadline=setTimeout(()=>{console.error('Panel timeout');app.exit(1);},55000);
app.whenReady().then(async()=>{
  const edge=findEdgeDisplay(screen.getAllDisplays(),null,'win32');
  const other=screen.getAllDisplays().find(d=>d.id!==edge?.id);
  if(!edge || !other) throw Error('Requires the XENEON EDGE and a second monitor');
  const centre=d=>{
    const b=screen.dipToScreenRect(null,d.bounds);
    return {x:b.x+Math.floor(b.width/2),y:b.y+Math.floor(b.height/2)};
  };
  home=point=centre(other);
  panel=centre(edge);
  let win;
  while(!win || !controller) {
    await wait(100);
    win=BrowserWindow.getAllWindows().find(w=>w.isVisible() && !w.webContents.isLoading() &&
      w.webContents.getURL().split('?')[0].endsWith('/renderer/index.html'));
  }
  assert.equal(screen.getDisplayMatching(win.getBounds()).id,edge.id);
  const wc=win.webContents;
  await wait(1000);
  wc.debugger.attach();
  const finger={x:500,y:315,id:1},second={x:800,y:315,id:2};
  async function send(type,...touchPoints) {
    await wc.debugger.sendCommand('Input.dispatchTouchEvent',{type,touchPoints});
    await wait(90);
  }
  async function begin(){
    point=home;
    await wait(350);
    point=panel;
    await send('touchStart',finger);
  }
  await begin();
  await send('touchStart',finger,second);
  await wait(150);
  assert.equal(calls.length,0);
  await send('touchEnd');
  await wait(200);
  assert.deepEqual(events,['start','end']);
  assert.deepEqual(calls,[home]);
  assert.equal(win.isWindowMessageHooked(0xff),false);
  await begin();
  await send('touchCancel');
  await wait(150);
  assert.equal(win.isWindowMessageHooked(0xff),false);
  assert.ok(events.includes('cancel'));
  await begin();
  point=home;
  await send('touchEnd');
  await wait(150);
  await begin();
  mouseActivity();
  await send('touchEnd');
  await wait(150);
  assert.equal(registrationCount,4);
  assert.deepEqual(calls,[home]);
  assert.equal(win.isWindowMessageHooked(0xff),false);
  console.log('Cursor panel passed',events,registrationCount,'registrations,',calls.length,'simulated return');
  controller.attach(undefined);
  clearTimeout(deadline);
  app.exit(0);
}).catch(error=>{console.error(error.message,events,registrationCount,calls.length);app.exit(1);});
require('../src/main/main');
