'use strict';

// electron scripts/check-habitat-gallery.cjs [habitat]
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { populations } = require('./habitat-load.cjs');
const root = path.resolve(__dirname, '..');
fs.mkdirSync(path.join(root,'out'),{recursive:true});
const output = fs.mkdtempSync(path.join(root,'out/gallery-'));
const base = pathToFileURL(root + path.sep).href;
app.setPath('userData',path.join(output,'profile'));
app.commandLine.appendSwitch('force-device-scale-factor','1');

app.whenReady().then(async () => {
  const targets = populations().filter(row => !process.argv[2] || row.id === process.argv[2]);
  if (!targets.length) throw new Error('Unknown habitat');
  console.log(output);
  const html = path.join(output,'gallery.html');
  fs.writeFileSync(html,'<!doctype html><meta charset=utf-8><style>body{margin:0}canvas{display:block;width:2560px;height:720px}</style><canvas></canvas>'+
    ['habitat-fauna','habitat-scenery','aquarium'].map(name=>'<script src="'+base+'src/shared/'+name+'.js"></script>').join(''));
  const win = new BrowserWindow({ show:false, width:2560, height:720, frame:false,
    webPreferences:{ offscreen:true, backgroundThrottling:false } });
  const page = win.webContents, errors = [];
  page.on('console-message',event=>{ if(event.level==='error') errors.push(event.message.slice(0,2000)); });
  const save = (name,url) => fs.writeFileSync(path.join(output,name),Buffer.from(url.split(',')[1],'base64'));
  const report = [];
  for (const { id, stock } of targets) for (const quality of ['eco','high']) {
    const key = id+'-'+quality;
    await win.loadFile(html);
    const run = name => page.executeJavaScript('import('+JSON.stringify(base+'scripts/habitat-gallery.mjs')+
      ').then(m=>m.'+name+'(...'+JSON.stringify([id,stock,quality])+'))');
    const { sheet, ...summary } = await run('silhouettes');
    save(key+'-silhouettes.png',sheet);
    const { images,size } = await run('gallery');
    if(errors.length) throw new Error(errors.join('\n'));
    if(new Set(Object.values(images)).size!==4) throw new Error('Indistinguishable frames for '+key);
    for (const [phase,frame] of Object.entries(images)) save(key+'-'+phase+'.jpg',frame);
    report.push({id,quality,size,...summary});
    console.log(key,size,summary.count,summary.comparisons,summary.closest[0]);
    fs.writeFileSync(path.join(output,'results.json'),JSON.stringify(report,null,2));
  }
  app.quit();
}).catch(error=>{console.error(error);app.exit(1);});
