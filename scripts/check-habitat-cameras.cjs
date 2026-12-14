'use strict';

// Exercise the actual WebGL path with two cameras. Read only the test scenes,
// never the active deck or the user's saved habitat.
const {app,BrowserWindow}=require('electron');
const {setTimeout:wait}=require('node:timers/promises');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {populations}=require('./habitat-load.cjs');
const {framePeriods}=require('./habitat-review-clock.cjs');
const root=path.resolve(__dirname,'..');
const base=pathToFileURL(root+path.sep).href;
const folder=fs.mkdtempSync(path.join(os.tmpdir(),'lastra-camera-'));
app.setPath('userData',folder);
app.commandLine.appendSwitch('enable-unsafe-swiftshader');
const page=`<!doctype html><meta charset="utf-8"><style>body{margin:0}canvas{width:640px;height:180px}</style>
<script src="${base}src/shared/habitat-fauna.js"></script>
<script src="${base}src/shared/habitat-scenery.js"></script>
<script src="${base}src/shared/aquarium.js"></script>
<body><canvas></canvas><canvas></canvas>
<script type="module">
const {createLandHabitat}=await import('${base}src/renderer/habitat-scene.mjs');
const {normalizeAquarium,activeHabitat}=window.LastraAquariumSettings;
const screens=Array.from(document.querySelectorAll('canvas'));
window.compare=async function(env,stock,rates) {
  const base=normalizeAquarium({environment:env,quality:'eco'});
  const value=normalizeAquarium({...base,habitats:{...base.habitats,[env]:{...base.habitats[env],seed:32356,stock,plantsOnly:false}}});
  const settings={...value,...activeHabitat(value)};
  const scenes=[];
  try {
    for(const canvas of screens) {
      const scene=await createLandHabitat(canvas,settings,()=>true,{stillCamera:scenes.length===0});
      scenes.push(scene);
      scene.configure(settings);
      scene.setLight({day:1,twilight:0,moon:.6});
      await scene.setTextures(false);
    }
    const result=[];
    for(const [rate,steps] of Object.entries(rates)) {
      let samples=0,shift=0;
      for(let i=0;i<8;i++) {
        for(const scene of scenes) scene.draw(steps[i%steps.length]);
        for(const key of Object.keys(stock)) {
          const [a,b]=scenes.map(scene=>scene.locate(key));
          if(!a && !b) continue;
          if(!a || !b || a.x!==b.x || a.z!==b.z || a.gesture!==b.gesture || a.state!==b.state) throw Error(env+' route changed for '+key);
          samples++;
          shift=Math.max(shift,Math.hypot((a.u-b.u)*2560,(a.v-b.v)*720));
        }
        if(i===3) for(const scene of scenes) scene.touchGround(0,0);
      }
      if(!samples || !(shift>0)) throw Error('No camera difference for '+env);
      result.push({rate,samples,shift});
    }
    for(const canvas of screens) if(canvas.getContext('webgl2').getError()) throw Error('WebGL error for '+env);
    return result;
  } finally {for(const scene of scenes) scene.dispose();}
};
</script>`;
app.whenReady().then(async()=>{
  const win=new BrowserWindow({show:false,width:1280,height:180,webPreferences:{offscreen:true,webSecurity:false}});
  const file=path.join(folder,'camera.html');
  fs.writeFileSync(file,page);
  const errors=[];
  win.webContents.on('console-message',({message,level})=>{
    if(level==='error' || /Shader Error|VALIDATE_STATUS|Program Info Log/.test(message)) errors.push(message);
  });
  const read=script=>win.webContents.executeJavaScript(script);
  await win.loadFile(file);
  for(let i=0;i<200 && !(await read('!!window.compare'));i++) await wait(50);
  const rates=Object.fromEntries(['30','60','irregular'].map(rate=>[rate,framePeriods(rate)]));
  for(const {id,stock} of populations().filter(item=>item.id!=='aquarium')) {
    const report=await read('window.compare('+[id,stock,rates].map(v=>JSON.stringify(v)).join(',')+')');
    if(errors.length) throw Error(errors.join('\n'));
    console.log(id,JSON.stringify(report));
  }
  app.exit(0);
}).catch(error=>{console.error(error);app.exit(1);});
