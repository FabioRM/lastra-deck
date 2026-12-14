'use strict';

// Convert the two matched RGB sheets into compact, locally playable strips.
// Run with Electron and pass a pair of capture directory names under out/.
const { app, BrowserWindow }=require('electron');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..','out');
const args=process.argv.slice(2).filter(a=>a!=='--');
if (app.isPackaged || args.length!==2 || args.some(a=>!/^[a-z0-9][a-z0-9_-]*$/i.test(a))) throw Error('Provide two study folders');
app.setPath('userData',fs.mkdtempSync(path.join(app.getPath('temp'),'lastra-steps-')));

function read(name) {
  const dir=path.join(root,name);
  const {samples,...setup}=JSON.parse(fs.readFileSync(path.join(dir,'timing.json'),'utf8'));
  assert.ok(/^[A-Za-z0-9]+$/.test(setup.focus) && setup.stock[setup.focus]===1);
  assert.equal(setup.rate,'30');
  assert.equal(samples.length,12);
  for(const [i,s] of samples.entries()) {
    assert.ok(s.subject && s.frame===2*(i+1) && Math.abs(s.time-s.frame/30)<1e-8);
  }
  return {dir,setup,samples};
}

setTimeout(()=>{console.error('Timed out encoding the study');app.exit(1);},60000);
app.whenReady().then(async()=>{
  const [before,after]=args.map(read);
  assert.deepEqual(before.setup,after.setup,'Different capture settings');
  // A pose-only change must leave the entire route and gesture schedule alone.
  assert.deepEqual(before.samples,after.samples,'The routes differ');
  assert.equal(Object.values(before.setup.stock).reduce((a,b)=>a+b,0),1);
  const output=path.join(root,'footage',before.setup.focus);
  fs.mkdirSync(output,{recursive:true});
  const win=new BrowserWindow({show:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
  await win.loadURL('data:text/html;charset=utf-8,<meta charset=utf-8>');
  const strip=async (dir)=>{
    const sheet=fs.readFileSync(path.join(dir,'sheet.png')).toString('base64');
    return win.webContents.executeJavaScript(`(async()=>{
      const img=new Image();
      img.src='data:image/png;base64,${sheet}';
      await img.decode();
      if(img.naturalWidth!==1920 || img.naturalHeight!==810) throw Error('Unexpected capture layout');
      const canvas=document.createElement('canvas');
      canvas.width=1920; canvas.height=810;
      const ctx=canvas.getContext('2d');
      ctx.drawImage(img,0,0);
      return canvas.toDataURL('image/webp',.94);
    })()`);
  };
  const [left,right]=await Promise.all([strip(before.dir),strip(after.dir)]);
  assert.ok(left!==right,'No visible change between studies');
  for(const [file,data] of [['before',left],['after',right]]) {
    assert.ok(data.startsWith('data:image/webp;base64,'));
    fs.writeFileSync(path.join(output,file+'.webp'),Buffer.from(data.split(',')[1],'base64'));
  }
  const {habitat,focus,seed,quality,zoom,rate,camera,textures,scenery,touch,night}=before.setup;
  const clearFloor=Boolean(before.setup.clearFloor);
  const frames=before.samples.map(({frame,subject:{state,gesture,x,z}})=>({frame,state,gesture,x,z}));
  fs.writeFileSync(path.join(output,'timing.json'),JSON.stringify({habitat,focus,seed,quality,zoom,rate,camera,textures,scenery,touch,night,clearFloor,frames},null,2)+'\n');
  console.log('Matched study',output);
  app.exit(0);
}).catch(error=>{console.error(error.message);app.exit(1);});
