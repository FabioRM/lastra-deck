'use strict';

// Compare matching four-frame studies on the actual panel without touching
// the active deck, changing the display mode or taking keyboard focus.
const {app,screen,BrowserWindow,nativeImage}=require('electron');
const {setTimeout:wait}=require('node:timers/promises');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {findEdgeDisplay}=require('../src/main/display');
const root=path.resolve(__dirname,'..','out');
const args=process.argv.slice(2).filter(arg=>arg!=='--');
const play=args[2]==='--play';
if(play) args.pop();
if(app.isPackaged || args.length!==2) throw Error('Provide two capture folder names under out');
app.setPath('userData',fs.mkdtempSync(path.join(app.getPath('temp'),'lastra-study-')));

function study(name) {
  if(!/^[a-z0-9][a-z0-9_-]*$/i.test(name)) throw Error('Expected a capture directory name');
  const folder=path.join(root,name);
  const {samples,...setup}=JSON.parse(fs.readFileSync(path.join(folder,'timing.json'),'utf8'));
  assert.ok(setup.focus && samples.length===4 && samples.every(s=>s.subject),'Use four frames with the subject in view');
  const image=nativeImage.createFromPath(path.join(folder,'sheet.png'));
  assert.deepEqual(image.getSize(),{width:1920,height:270});
  return {setup,timing:samples.map(({frame,time})=>[frame,time]),url:image.toDataURL()};
}

app.whenReady().then(async()=>{
  const edge=findEdgeDisplay(screen.getAllDisplays(),null,'win32');
  if(!edge) throw Error('Connect the XENEON EDGE first');
  const [before,after]=args.map(study);
  assert.deepEqual(before.setup,after.setup,'Different capture settings');
  assert.deepEqual(before.timing,after.timing,'Different capture times');
  const win=new BrowserWindow({...edge.bounds,show:false,frame:false,focusable:false,skipTaskbar:true,
    backgroundColor:'#0e161c',webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
  win.setIgnoreMouseEvents(true);
  win.setAlwaysOnTop(true,'screen-saver');
  const page=`<meta charset=utf-8><style>body{margin:0;background:#0e161c;color:white;font:600 3vh system-ui}
  main{height:100vh;display:grid;align-content:center;justify-items:center;gap:1vh}
  img{width:min(97vw,267vh)}span{color:#81d4ca;margin-right:2em}</style>
  <main><div><span>Prima</span><b></b></div><img src="${before.url}">
  <div><span>Dopo</span><b></b></div><img src="${after.url}"></main>`;
  await win.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(page));
  const {focus,seed,camera,rate}=before.setup;
  const caption=[focus,camera,rate,seed].join(' · ');
  await win.webContents.executeJavaScript(`document.querySelectorAll("b").forEach(el=>el.textContent=${JSON.stringify(caption)});
    Promise.all(Array.from(document.images,img=>img.decode())).then(()=>true)`);
  win.showInactive();
  await wait(600);
  assert.ok(win.isVisible() && screen.getDisplayMatching(win.getBounds()).id===edge.id);
  const frame=await win.webContents.capturePage();
  assert.ok(!frame.isEmpty());
  const output=fs.mkdtempSync(path.join(root,'comparison-'));
  fs.writeFileSync(path.join(output,'panel.png'),frame.toPNG(),{flag:'wx'});
  console.log(output);
  console.log('Panel comparison',caption,frame.getSize());
  if(play) {
    // Loop the same four samples side by side, retaining the actual spacings
    // of irregular frames. End on a slower pass to inspect foot contact.
    const times=before.timing.map(([,time])=>Math.round(time*1000));
    const intervals=times.map((time,i)=>i===0 ? times[1]-time : time-times[i-1]);
    assert.ok(intervals.every(dt=>Number.isSafeInteger(dt) && dt>0 && dt<=500));
    await win.webContents.executeJavaScript(`(async()=>{
      const images=Array.from(document.images);
      const canvas=document.createElement('canvas');
      canvas.width=980; canvas.height=270;
      const ctx=canvas.getContext('2d');
      const label=document.createElement('div');
      canvas.style.width='min(96vw,310vh)';
      document.querySelector('main').replaceChildren(label,canvas);
      const times=${JSON.stringify(times.map(t=>t-times[0]))};
      const duration=times[3]+${intervals[3]};
      for (const speed of [1,.25]) {
        label.textContent='Prima                                 Dopo     ·     '+speed+'×';
        label.style.whiteSpace='pre';
        const start=performance.now();
        do {
          const time=((performance.now()-start)*speed)%duration;
          const i=times.findLastIndex(t=>t<=time);
          images.forEach((img,j)=>ctx.drawImage(img,i*480,0,480,270,j*500,0,480,270));
          await new Promise(resolve=>requestAnimationFrame(resolve));
        } while(performance.now()-start<Math.max(1800,duration/speed));
      }
    })()`);
  } else await wait(5000);
  app.exit(0);
}).catch(error=>{console.error(error);app.exit(1);});
