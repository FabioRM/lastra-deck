'use strict';
/* global document, window, requestAnimationFrame */

// Run with the project's Electron executable. All output and preferences for
// the measurement window live in out/, independently of the user's deck.
const { app, BrowserWindow, screen, powerSaveBlocker } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawn } = require('node:child_process');
const { findEdgeDisplay, describeDisplay } = require('../src/main/display');
const root = path.resolve(__dirname, '..');
const stage = process.argv[2];
const output = path.resolve(root, process.env.LASTRA_PANEL_OUTPUT || (['load','follow'].includes(stage)?'out/panel-'+stage+'-'+Date.now():'out/panel-light'));
const settingsFile = process.env.LASTRA_PANEL_SETTINGS;
const profile = settingsFile ? JSON.parse(fs.readFileSync(settingsFile, 'utf8')).settings : {};
if(!['baseline','alien','terrarium','survey','gallery-base','gallery-new','startup','revisit','confirm','surface','effects','contacts','shadow-probe','load','follow'].includes(stage)) {
  throw new Error('Unknown panel measurement stage');
}
const folderUrl = dir => pathToFileURL(dir + path.sep).href;
fs.mkdirSync(output, { recursive:true });
app.setPath('userData', path.join(output, stage==='startup'?'startup-profile':'profile'));
if(stage==='startup') app.commandLine.appendSwitch('disable-gpu-shader-disk-cache');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');

function cases() {
  if(stage==='follow') {
    const [, , , id='terrarium', follow='sidewinder'] = process.argv;
    const row = require('./habitat-load.cjs').loadCases().find(item=>item.id===id && !item.powerSaver);
    if(!row || id==='aquarium' || !Object.hasOwn(row.stock,follow)) throw new Error('Choose a land habitat and a resident');
    return [{ ...row, duration:60000, follow, variant:follow }];
  }
  if(stage==='load') {
    const rows=require('./habitat-load.cjs').loadCases().filter(row=>!process.argv[3] || row.id===process.argv[3]);
    if(!rows.length) throw new Error('Unknown habitat');
    return rows;
  }
  const rows = [];
  const add = (id, phase, quality, textures, lights, repeat) => rows.push({id,phase,quality,textures,lights,repeat});
  const textures = i => i % 2 ? [true,false] : [false,true];
  if(stage==='contacts') {
    for(const [i,id] of ['alien','terrarium','vivarium','paludarium','rainforest','aquarium'].entries()) {
      add(id,i===0?'night':'day','balanced',i%2===1,null,1);
    }
    return rows;
  }
  if(stage==='effects') {
    for(const id of ['alien','terrarium','aquarium','vivarium','paludarium','rainforest']) {
      add(id,['alien','aquarium','vivarium'].includes(id)?'night':id==='terrarium'?'dusk':'day','balanced',id!=='alien',null,1);
    }
    return rows;
  }
  if(stage==='confirm') {
    const [revision,id,phase,quality,enabled,repeat]=process.argv.slice(3);
    add(id,phase,quality,enabled==='on',null,Number(repeat));
    rows[0].revision=revision;
    return rows;
  }
  if(stage==='revisit') {
    // LASTRA_PANEL_VISITS rounds through the six environments, to see whether memory settles after repeated changes.
    for(let visit=1;visit<=Math.max(2,Number(process.env.LASTRA_PANEL_VISITS) || 2);visit++) {
      for(const id of ['alien','terrarium','vivarium','paludarium','rainforest','aquarium']) {
        add(id,id==='terrarium'?'dusk':'night','balanced',false,null,visit);
      }
    }
    return rows;
  }
  if(stage==='surface') {
    for(const enabled of [false,true]) for(const lights of [0,2,4]) {
      add('alien','night','balanced',enabled,lights,1);
      rows.at(-1).passage=true;
    }
    return rows;
  }
  if(stage==='startup') {
    const [,id,texture]=process.argv.slice(3);
    add(id,id==='alien'?'night':'dusk','balanced',texture==='on',null,1);
    return rows;
  }
  if(stage==='gallery-base' || stage==='survey') {
    for(const id of ['alien','terrarium']) for(const enabled of [false,true]) {
      for(const lights of (id==='alien' && stage==='survey'?[0,2,4]:[null])) {
        add(id,id==='alien'?'night':'dusk','balanced',enabled,lights,1);
        rows.at(-1).film=true;
      }
    }
  }
  if(stage.startsWith('gallery-')) {
    for(const id of ['alien','terrarium','vivarium','paludarium','rainforest','aquarium']) {
      for(const enabled of [false,true]) add(id,id==='terrarium'?'dusk':'night','balanced',enabled,null,1);
    }
  } else if (stage === 'survey') {
    for (const id of ['alien','terrarium','vivarium','paludarium','rainforest','aquarium']) {
      for (const quality of ['eco','balanced','high']) for (const phase of ['day','night'])
        for (const enabled of textures(rows.length / 2)) add(id,phase,quality,enabled,null,1);
    }
  } else {
    const ids = stage === 'baseline' ? ['alien','terrarium'] : [stage];
    if (ids.some(id => !['alien','terrarium'].includes(id))) throw new Error('Choose baseline, alien, terrarium or survey');
    for (const id of ids) for (let i=0;i<3;i++) {
      const slots = stage === 'alien' ? [[0,2,4],[4,0,2],[2,4,0]][i] : [null];
      for (const lights of slots) {
        const variants = stage==='terrarium' ? [['full','flat','ridges'],['ridges','full','flat'],['flat','ridges','full']][i] : ['full'];
        for(const variant of variants) for (const enabled of textures(i)) {
          add(id,id==='alien'?'night':'dusk','balanced',enabled,lights,i+1);
          rows.at(-1).variant=variant;
        }
      }
    }
  }
  return rows;
}

async function prepare(base, row, stageName, profile) {
  const {normalizeAquarium,activeHabitat} = window.LastraAquariumSettings;
  const value = normalizeAquarium({ ...profile, environment:row.id, quality:row.quality });
  const settings = { ...value,...activeHabitat(value) };
  if(stageName==='load' || stageName==='follow') {
    Object.assign(settings,window.LastraAquariumSettings.habitatRenderSettings({
      ...settings, seed:row.seed, stock:row.stock, smartAnimals:true, plantsOnly:false, turtleVisits:'resident',
      shadows:'dynamic', ambientOcclusion:true,
    },row.powerSaver));
  }
  if(row.passage) {
    settings.stock={lanternOrb:5};
    settings.decorations=settings.decorations.map(item=>{
      if(item.type==='basaltSpire') return {...item,x:40,depth:45,size:150};
      if(item.type==='ionGeode') return {...item,x:20,depth:50,size:80};
      return item;
    });
  }
  if(stageName==='contacts') {
    settings.smartAnimals=true;
    if(row.id==='aquarium') settings.decorations=[{type:'boulders',x:-18,depth:50,rotation:0,size:100}];
  }
  const canvas = document.querySelector('canvas');
  const names={alien:'Pianeta alieno',terrarium:'Terrario',vivarium:'Vivario',paludarium:'Paludario',
    rainforest:'Foresta pluviale',aquarium:'Acquario'};
  const detail={flat:'Senza dorsali',ridges:'Dorsali e materiali di riferimento',full:'Dorsali e nuovi materiali'};
  document.querySelector('output').textContent = [names[row.id],{day:'Giorno',night:'Notte',dusk:'Tramonto'}[row.phase],
    {eco:'Eco',balanced:'Bilanciata',high:'Alta'}[row.quality],'texture '+(row.textures?'ON':'OFF'),
    row.lights===null?'':row.lights+' luci mobili',row.id==='terrarium'?detail[row.variant]:'',
    row.follow || (stageName==='load'?Object.values(settings.stock).reduce((a,b)=>a+b,0)+' animali · '+row.rate+' fps':''),
    row.passage?'Cinque sfere lanterna, guglia di basalto e geode ionico':'',
    ['baseline','gallery-base'].includes(stageName)?'Riferimento dfbe28d':'Copia di lavoro'].filter(Boolean).join(' · ');
  const aquatic = row.id==='aquarium';
  const module = await import(base+'src/renderer/'+(aquatic?'aquarium':'habitat')+'-scene.mjs');
  const scene = await (aquatic ? module.createAquarium : module.createLandHabitat)(canvas,settings,()=>true,
    { editable:stageName==='contacts' || (row.film && row.id==='terrarium') || (stageName==='revisit' && !row.passage),
      ...(row.lights===null?{}:{movingLightCount:row.lights}),ridges:row.variant!=='flat',
      referenceMaterials:['flat','ridges'].includes(row.variant) });
  const switching=performance.now();
  await scene.setTextures(row.textures);
  const textureMs=Math.round(performance.now()-switching);
  scene.setLight({day:row.phase==='day'?1:row.phase==='dusk'?.16:0, twilight:row.phase==='dusk'?.93:0,moon:.5});
  scene.draw(0);
  window.panelScene = scene;
  window.panelSettings = settings;
  const gl=canvas.getContext('webgl2');
  const info=gl.getExtension('WEBGL_debug_renderer_info');
  return {size:[canvas.width,canvas.height],textureMs,backend:info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):null};
}

// Hold the pose fixed while checking the brightness of midtones on screen.
async function checkControls(page, outputKey) {
  const settle='new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))';
  const levels=[];
  for(const gamma of [.75,1,1.35]) {
    await page.executeJavaScript(`window.panelScene.configure({...window.panelSettings,gamma:${gamma}});window.panelScene.draw(0)`);
    await page.executeJavaScript(settle);
    const capture=await page.capturePage();
    fs.writeFileSync(path.join(output,'gamma-'+outputKey+'-'+gamma+'.jpg'),capture.resize({width:1280}).toJPEG(90));
    const pixels=capture.resize({width:320}).toBitmap();
    let midtones=0;
    for(let i=0;i<pixels.length;i+=4) midtones+=(pixels[i]+pixels[i+1]+pixels[i+2])/3;
    levels.push(+(midtones/(pixels.length/4)).toFixed(2));
  }
  if(!(levels[0]<levels[1] && levels[1]<levels[2])) throw new Error('Gamma did not change surface brightness: '+levels);
  const switching=[];
  const memoryMiB=()=>Math.round(app.getAppMetrics().reduce((sum,p)=>sum+p.memory.workingSetSize/1024,0));
  const beforeMiB=memoryMiB();
  let peakSwitchMiB=beforeMiB;
  for(const enabled of [true,false,true,false]) {
    const start=Date.now();
    const sample=setInterval(()=>{peakSwitchMiB=Math.max(peakSwitchMiB,memoryMiB());},40);
    try {
      await page.executeJavaScript(`window.panelScene.setTextures(${enabled}).then(()=>window.panelScene.draw(0))`);
      await page.executeJavaScript(settle);
    } finally {clearInterval(sample);}
    switching.push(Date.now()-start);
    peakSwitchMiB=Math.max(peakSwitchMiB,memoryMiB());
  }
  return {key:outputKey,levels,switching,beforeMiB,peakSwitchMiB};
}

async function sample(quality, duration=60000, rate, follow) {
  const canvas = document.querySelector('canvas'), gl = canvas.getContext('webgl2');
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const frames=[], cpu=[], gpu=[], pending=[];
  let draws=0, previous, due=0, geometry;
  const start = performance.now(), cutoff = start+3000, end = cutoff+duration;
  const tracks = follow ? Array.from({length:window.panelSettings.stock[follow]},()=>({ pauses:[], missing:0 })) : [];
  function observe(now, dt) {
    tracks.forEach((track,index)=>{
      const position = window.panelScene.locate(follow,index);
      if(!position || position.u<0 || position.u>1 || position.v<0 || position.v>1) {
        track.missing+=dt;
        track.last=track.pause=null;
        return;
      }
      const at=Math.round(now-cutoff);
      const last=track.last;
      if(last && Math.hypot((position.u-last.u)*2560,(position.v-last.v)*720)<dt*.004) {
        if(!track.pause) {
          track.pause={from:last.at,to:at,state:position.state,gesture:position.gesture};
          track.pauses.push(track.pause);
        }
        track.pause.to=at;
      } else track.pause=null;
      track.last={...position,at};
    });
  }
  const period = 1000/(rate ?? (quality==='eco'?30:60));
  await new Promise((resolve,reject) => {
    function tick(now) {
      try {
        if(gl.isContextLost()) throw new Error('WebGL context lost during measurement');
        if (now+1>=due) {
          const dt = previous===undefined ? 0 : now-previous;
          const measure = now>=cutoff && previous>=cutoff;
          if (pending.length && gl.getQueryParameter(pending[0],gl.QUERY_RESULT_AVAILABLE)) {
            if(gl.getParameter(timer.GPU_DISJOINT_EXT)) {
              for(const query of pending) gl.deleteQuery(query);
              pending.length=0;
            } else {
              const query=pending.shift();
              gpu.push(gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6);
              gl.deleteQuery(query);
            }
          }
          const query = measure && timer && draws%15===0 && pending.length<4 ? gl.createQuery() : null;
          if(query) gl.beginQuery(timer.TIME_ELAPSED_EXT,query);
          const metrics=window.panelScene.draw(Math.min(.085,dt/1000),true);
          if(query) {gl.endQuery(timer.TIME_ELAPSED_EXT);pending.push(query);}
          if(measure) {frames.push(dt);cpu.push(metrics.simulationMs);geometry=metrics.geometry;}
          if(follow && now>=cutoff) observe(now,dt);
          previous=now;due=Math.max(now-period*.50,due || now)+period;draws++;
        }
        if(now<end) requestAnimationFrame(tick); else resolve();
      } catch(error) {reject(error);}
    }
    requestAnimationFrame(tick);
  });
  for(const query of pending) gl.deleteQuery(query);
  function percentile(values,p) {
    if(!values.length) return null;
    values.sort((a,b)=>a-b);
    return +values[Math.ceil(values.length*p)-1].toFixed(2);
  }
  const elapsed = frames.reduce((sum,ms)=>sum+ms,0);
  return {frames:frames.length,p50:percentile(frames,.50),p95:percentile(frames,.95),maxFrameMs:percentile(frames,1),
    ...(follow ? { tracks:tracks.map(({pauses,missing})=>({pauses,missingMs:Math.round(missing)})) } : {}),
    simulationMsPerSecond:elapsed?Math.round(cpu.reduce((sum,ms)=>sum+ms,0)*1000/elapsed):null,
    gpuSamples:gpu.length, fps:elapsed?+(1000*frames.length/elapsed).toFixed(2):null,
    over50:frames.filter(ms=>ms>50).length,cpuP95:percentile(cpu,.95),gpuP95:percentile(gpu,.95),geometry};
}

// Physical comparison at identical simulation instants. In this seeded scene
// a lantern passes the camera-facing side of the basalt spire at 40.5 s.
async function recordPassage(page,row) {
  const folder=path.join(output,'surface-'+(row.textures?'on':'off')+'-'+row.lights);
  fs.mkdirSync(folder,{recursive:true});
  const advance=(frames,steps)=>page.executeJavaScript(`new Promise(resolve=>{
    let remaining=${frames};
    function tick() {
      for(let i=0;i<${steps} && remaining>0;i++,remaining--) window.panelScene.draw(1/60);
      if(remaining>0) requestAnimationFrame(tick);
      else requestAnimationFrame(()=>requestAnimationFrame(resolve));
    }
    requestAnimationFrame(tick);
  })`);
  let previous=0;
  for(const instant of [34,40.5,50]) {
    await advance((instant-previous)*60,previous?1:4);
    previous=instant;
    await new Promise(resolve=>setTimeout(resolve,750));
    const picture=await page.capturePage({x:1280,y:130,width:1100,height:500});
    fs.writeFileSync(path.join(folder,instant+'.jpg'),picture.toJPEG(92));
  }
}

async function coldStarts() {
  const file=path.join(output,'cold-starts.jsonl');
  const previous=fs.existsSync(file)?fs.readFileSync(file,'utf8').trim().split('\n').filter(Boolean).map(s=>JSON.parse(s).key):[];
  for(const id of ['alien','terrarium']) for(const revision of ['base','work']) for(const textures of ['off','on']) {
    if(previous.includes([revision,id,textures].join('-'))) continue;
    await new Promise((resolve,reject)=>{
      const child=spawn(process.execPath,[__filename,'startup',revision,id,textures],{windowsHide:true,stdio:'inherit',
        env:{...process.env,LASTRA_PANEL_START_MS:String(Date.now())}});
      child.once('error',reject);
      child.once('exit',code=>code===0?resolve():reject(new Error('Cold start failed: '+[revision,id,textures].join('/'))));
    });
  }
}

app.whenReady().then(async()=>{
  powerSaveBlocker.start('prevent-display-sleep');
  const panel=findEdgeDisplay(screen.getAllDisplays());
  if(!panel) throw new Error('XENEON EDGE scollegato');
  screen.on('display-removed',(_event,display)=>{
    if(display.id===panel.id) {console.error('XENEON EDGE scollegato durante la prova');app.exit(1);}
  });
  if(stage==='survey') await coldStarts();
  const reference=stage==='baseline' || stage==='gallery-base' || (['startup','confirm'].includes(stage) && process.argv[3]==='base');
  const base=folderUrl(reference?path.join(output,'base'):root);
  const html=path.join(output,'measurement.html');
  fs.writeFileSync(html,'<!doctype html><meta charset=utf-8><style>*{box-sizing:border-box}body{margin:0;background:#111}canvas{width:100vw;height:100vh;display:block}output{position:absolute;bottom:8px;left:8px;color:white;background:#181818d8;padding:5px 10px;font:14px system-ui}</style><canvas></canvas><output></output>'+
    '<script type="importmap">'+JSON.stringify({imports:{[base+'node_modules/']:folderUrl(path.join(root,'node_modules'))}})+'</script>'+
    ['habitat-fauna','habitat-scenery','aquarium'].map(name=>'<script src="'+base+'src/shared/'+name+'.js"></script>').join(''));
  const win=new BrowserWindow({...panel.bounds,frame:false,show:false,focusable:false,skipTaskbar:true,
    title:'Lastra · Prova ambienti',webPreferences:{backgroundThrottling:false,
      ...(stage==='startup'?{partition:'cold-start'}:{})}});
  win.setBounds(panel.bounds);
  win.setAlwaysOnTop(true,'screen-saver');win.showInactive();
  if(!win.isVisible() || screen.getDisplayMatching(win.getBounds()).id!==panel.id) throw new Error('Finestra fuori dal pannello');
  const display=describeDisplay(panel);
  const page=win.webContents;
  const keepVisible=setInterval(()=>win.moveTop(),1000);
  page.on('render-process-gone',(_event,details)=>{console.error(details);app.exit(1);});
  const errors=[];
  page.on('console-message',event=>{if(event.level==='error')errors.push(event.message.slice(0,3600));});
  const report=path.join(output,stage+'.jsonl');
  if(stage==='shadow-probe') {
    await win.loadFile(html);
    const result=await page.executeJavaScript(`import(${JSON.stringify(base+'scripts/habitat-shadow-probe.mjs')}).then(module=>module.measureAnimalShadows(document.querySelector('canvas')))`);
    if(errors.length) throw new Error(errors.join('\n'));
    fs.writeFileSync(report,JSON.stringify({display,result})+'\n');
    console.log(JSON.stringify(result));
    clearInterval(keepVisible);
    app.quit();
    return;
  }
  const previous=fs.existsSync(report)?fs.readFileSync(report,'utf8').trim().split('\n').filter(Boolean).map(s=>JSON.parse(s).key):[];
  for(const row of cases()) {
    const key=[row.id,row.phase,row.quality,row.textures?'on':'off',row.lights??'auto',row.repeat,
      ...(row.variant && row.variant!=='full'?[row.variant]:[]),...(row.revision?[row.revision]:[])].join('-');
    if(!row.film && previous.includes(key)) continue;
    console.log(display,stage,key);
    const watchdog=setTimeout(()=>{console.error('Timeout',stage,key);app.exit(1);},stage==='follow'?210000:120000);
    const memory=[];
    await win.loadFile(html);
    const start=Date.now();
    const args=[base,row,reference?'baseline':stage,profile].map(value=>JSON.stringify(value)).join(',');
    const {size,textureMs,backend}=await page.executeJavaScript('('+prepare+')('+args+')');
    const startupMs=Date.now()-start;
    if(row.passage) {
      await recordPassage(page,row);
      if(errors.length) throw new Error(errors.join('\n'));
      await page.executeJavaScript('window.panelScene.dispose()');
      clearTimeout(watchdog);
      continue;
    }
    if(stage==='contacts') {
      const probe=await page.executeJavaScript(`(async()=>{
        const scene=window.panelScene, settings=window.panelSettings;
        const item=settings.decorations[0],canvas=document.querySelector('canvas');
        if(!item) throw new Error('Missing test decoration');
        scene.previewDecoration(0,{...item,x:item.x>0?item.x-24:item.x+24,rotation:item.rotation+32});
        scene.draw(0);
        const box=canvas.getBoundingClientRect();
        const fed=scene.feed(box.left+box.width*.52,box.top+box.height*.68);
        return {fed,object:item.type};
      })()`);
      const result=await page.executeJavaScript('('+sample+')('+JSON.stringify(row.quality)+',8000)');
      await page.executeJavaScript('window.panelScene.previewDecoration(0,window.panelSettings.decorations[0]);window.panelScene.draw(0)');
      if(!probe.fed || errors.length || !result.frames) throw new Error(errors.join('\n') || 'Contact probe failed');
      if(!win.isVisible() || screen.getDisplayMatching(win.getBounds()).id!==panel.id) throw new Error('Display changed');
      fs.writeFileSync(path.join(output,row.id+'.jpg'),(await page.capturePage()).toJPEG(90));
      fs.appendFileSync(report,JSON.stringify({key,...row,...probe,size,display,backend,...result})+'\n');
      await page.executeJavaScript('window.panelScene.dispose()');
      clearTimeout(watchdog);
      continue;
    }
    if(stage==='effects') {
      const results=[];
      for(const [shadows,ambientOcclusion] of [['off',false],['static',false],['dynamic',false],['dynamic',true],['off',true],['off',false]]) {
        const mode={shadows,ambientOcclusion,smartAnimals:true};
        await page.executeJavaScript(`window.panelScene.configure({...window.panelSettings,...${JSON.stringify(mode)}});
          window.panelScene.draw(0);new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
        const capture=await page.capturePage();
        const pixels=capture.resize({width:640}).toBitmap();
        const delta=results.length ? pixels.reduce((sum,v,i)=>sum+Math.abs(v-results[0].pixels[i]),0)/pixels.length : 0;
        results.push({shadows,ambientOcclusion,delta,pixels});
        fs.writeFileSync(path.join(output,[row.id,shadows,ambientOcclusion?'ao':'plain'].join('-')+'.jpg'),capture.toJPEG(94));
        if(errors.length) throw new Error(errors.join('\n'));
      }
      const samples=[];
      for(const enabled of [false,true]) {
        const mode={shadows:enabled?'dynamic':'off',ambientOcclusion:enabled,smartAnimals:true};
        await page.executeJavaScript(`window.panelScene.configure({...window.panelSettings,...${JSON.stringify(mode)}})`);
        const result=await page.executeJavaScript('('+sample+')('+JSON.stringify(row.quality)+',8000)');
        samples.push({enabled,...result});
      }
      if(errors.length) throw new Error(errors.join('\n'));
      fs.appendFileSync(report,JSON.stringify({key,...row,display,size,backend,samples,variants:results.map(({shadows,ambientOcclusion,delta})=>({shadows,ambientOcclusion,delta}))})+'\n');
      await page.executeJavaScript('window.panelScene.dispose()');
      clearTimeout(watchdog);
      continue;
    }
    if(stage==='startup') {
      await page.executeJavaScript('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))');
      if(errors.length) throw new Error(errors.join('\n'));
      const key=process.argv.slice(3,6).join('-');
      const toDisplayMs=Date.now()-Number(process.env.LASTRA_PANEL_START_MS);
      fs.appendFileSync(path.join(output,'cold-starts.jsonl'),JSON.stringify({key,toDisplayMs,startupMs,textureMs,size,backend})+'\n');
      clearTimeout(watchdog);
      break;
    }
    if(stage==='revisit') {
      const snap=async()=>{
        await page.executeJavaScript('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))');
        return (await page.capturePage()).resize({width:320}).toBitmap();
      };
      const before=await snap();
      const imagesOff=await page.executeJavaScript(`performance.getEntriesByType('resource').filter(entry=>
        /\\.(webp|png|jpe?g)(?:$|[?#])/i.test(entry.name)).length`);
      if(imagesOff) throw new Error('Richieste di immagini con texture spente: '+imagesOff);
      const controls=await checkControls(page,key);
      await page.executeJavaScript('window.panelScene.configure(window.panelSettings);window.panelScene.draw(0)');
      const restored=await snap();
      const averageChange=(a,b)=>a.reduce((sum,v,i)=>sum+Math.abs(v-b[i]),0)/a.length;
      if(row.repeat===1) {
        const phase=JSON.stringify({day:row.phase==='dusk'?.16:0,twilight:row.phase==='dusk'?.93:0,moon:.5});
        await page.executeJavaScript(`window.panelScene.setLight(${phase},{...window.panelSettings,glowIntensity:0});window.panelScene.draw(0)`);
        controls.glowDifference=averageChange(restored,await snap());
        fs.writeFileSync(path.join(output,'glow-zero-'+row.id+'.jpg'),(await page.capturePage()).resize({width:1280}).toJPEG(90));
        await page.executeJavaScript(`window.panelScene.setLight(${phase},window.panelSettings);window.panelScene.draw(0)`);
        controls.glowRestoreDifference=averageChange(restored,await snap());
      }
      if(row.repeat===1 && row.id==='alien') {
        const geode=await page.executeJavaScript(`window.panelSettings.decorations.findIndex(item=>item.type==='ionGeode')`);
        await page.executeJavaScript(`window.panelScene.previewDecoration(${geode},{...window.panelSettings.decorations[${geode}],x:-31});window.panelScene.draw(0)`);
        const moved=await snap();
        controls.geodeMoveDifference=averageChange(restored,moved);
        fs.writeFileSync(path.join(output,'geode-spostato.jpg'),(await page.capturePage()).toJPEG(90));
        await page.executeJavaScript(`window.panelScene.previewDecoration(${geode},window.panelSettings.decorations[${geode}]);window.panelScene.draw(0)`);
        controls.geodeRestoreDifference=averageChange(restored,await snap());
        fs.writeFileSync(path.join(output,'geode-originale.jpg'),(await page.capturePage()).toJPEG(90));
        if(controls.geodeMoveDifference===0) throw new Error('Lo spostamento del geode non è visibile');
      }
      const reference=path.join(output,'pose-'+row.id+'.bgra');
      if(row.repeat===1) fs.writeFileSync(reference,before);
      const earlier=fs.readFileSync(reference);
      if(errors.length) throw new Error(errors.join('\n'));
      fs.appendFileSync(report,JSON.stringify({...row,...controls,size,backend,startupMs,imagesOff,
        restoreDifference:averageChange(before,restored),revisitDifference:averageChange(before,earlier)})+'\n');
      await page.executeJavaScript('window.panelScene.dispose()');
      clearTimeout(watchdog);
      continue;
    }
    if(row.film) {
      const directory=path.join(output,'film-'+stage+'-'+key);
      fs.mkdirSync(directory,{recursive:true});
      for(let index=0;index<40;index++) {
        const yaw=.18*Math.sin(index*Math.PI*2/40);
        await page.executeJavaScript(`new Promise(resolve=>{
          window.panelScene.setCamera?.({yaw:${yaw},pitch:0,zoom:1});
          let frames=0;
          function draw() {
            window.panelScene.draw(1/60);
            if(++frames<6) requestAnimationFrame(draw);
            else requestAnimationFrame(()=>requestAnimationFrame(resolve));
          }
          requestAnimationFrame(draw);
        })`);
        const frame=await page.capturePage();
        fs.writeFileSync(path.join(directory,String(index).padStart(2,'0')+'.jpg'),frame.resize({width:1280}).toJPEG(90));
      }
      if(errors.length) throw new Error(errors.join('\n'));
      await page.executeJavaScript('window.panelScene.dispose()');
      clearTimeout(watchdog);
      continue;
    }
    if(stage.startsWith('gallery-')) {
      for(const instant of [0,2,4]) {
        await page.executeJavaScript(`new Promise(resolve=>{
          let remaining=${instant===0?0:120};
          function draw() {
            window.panelScene.draw(remaining?1/60:0);
            if(remaining-->0) requestAnimationFrame(draw);
            else requestAnimationFrame(()=>requestAnimationFrame(resolve));
          }
          requestAnimationFrame(draw);
        })`);
        await new Promise(resolve=>setTimeout(resolve,150));
        fs.writeFileSync(path.join(output,stage+'-'+key+'-'+instant+'.jpg'),(await page.capturePage()).toJPEG(90));
      }
      if(errors.length) throw new Error(errors.join('\n'));
      await page.executeJavaScript('window.panelScene.dispose()');
      clearTimeout(watchdog);
      continue;
    }
    if(row.repeat===1) {
      // Allow the GPU compositor to present the new canvas before capturing.
      // The first presented frame comes before the warm-up and timed segment.
      await page.executeJavaScript('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))');
      fs.writeFileSync(path.join(output,stage+'-'+key+'.jpg'),(await page.capturePage()).toJPEG(88));
    }
    const cpuSamples=[];
    const interval=setInterval(()=>{
      const metrics=app.getAppMetrics();
      memory.push(metrics.reduce((s,p)=>s+p.memory.workingSetSize/1024,0));
      if(stage==='load') cpuSamples.push({at:performance.now(),
        processes:new Map(metrics.map(p=>[p.pid,p.cpu.cumulativeCPUUsage]))});
    },2000);
    let result;
    const sampleArgs = [JSON.stringify(row.quality)];
    if(stage==='load' || stage==='follow') sampleArgs.push(row.duration,row.rate);
    if(row.follow) sampleArgs.push(JSON.stringify(row.follow));
    try {result=await page.executeJavaScript('('+sample+')('+sampleArgs.join(',')+')');}
    finally {clearInterval(interval);}
    if(stage==='load') {
      // Discard the first poll during warm-up. Count CPU seconds for the entire test app,
      // including its GPU process, only if the set of processes remains comparable.
      const first=cpuSamples[1], last=cpuSamples.at(-1);
      result.cpuMsPerSecond=null;
      if(first && last.at>first.at && first.processes.size===last.processes.size) {
        const delta=[...last.processes].reduce((sum,[pid,seconds])=>sum+(seconds-first.processes.get(pid)),0);
        if(Number.isFinite(delta) && delta>=0) result.cpuMsPerSecond=Math.round(1e6*delta/(last.at-first.at));
      }
    }
    if(errors.length || !result.frames) throw new Error(errors.join('\n') || 'No frames');
    if(!win.isVisible() || screen.getDisplayMatching(win.getBounds()).id!==panel.id) {
      throw new Error('Il campione non è rimasto sullo XENEON EDGE');
    }
    const peakMiB=Math.round(Math.max(...memory));
    if(stage==='survey' && !row.textures && row.quality==='balanced') {
      const controls=await checkControls(page,key);
      fs.appendFileSync(path.join(output,'controls.jsonl'),JSON.stringify(controls)+'\n');
    }
    fs.appendFileSync(report,JSON.stringify({key,...row,display,size,startupMs,textureMs,backend,peakMiB,...result})+'\n');
    await page.executeJavaScript('window.panelScene.dispose()');
    clearTimeout(watchdog);
  }
  clearInterval(keepVisible);win.destroy();app.quit();
}).catch(error=>{console.error(error);app.exit(1);});
