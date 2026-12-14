'use strict';

// Exercise the real deck on the XENEON EDGE. Chromium sends events only to this
// WebContents. The only possible text receiver is a private, hidden document.
const { app, BrowserWindow, screen } = require('electron');
const { setTimeout: wait } = require('node:timers/promises');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { findEdgeDisplay } = require('../src/main/display');
const emoji = require('../src/main/deck-emoji');
if (process.platform !== 'win32' || app.isPackaged || process.argv.slice(2).length) throw Error('Run npm run check:emoji-panel');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lastra-emoji-panel-'));
app.setPath('userData', directory);
fs.writeFileSync(path.join(directory, 'profile.json'), JSON.stringify({
  version: 2, name:'Emoji test', locale:'en-GB', grid:{cols:8,rows:3},
  pages:[{id:'home',name:'Emoji test',keys:[{id:'sample',label:'Emoji',category:'app',icon:'timer',action:{type:'sequence',steps:[{type:'delay',ms:80}]}}]}],
}));
fs.writeFileSync(path.join(directory, 'deck-navigation.json'), JSON.stringify({
  version:1,view:'keys',page:'home',locked:true,activity:'main',
}));
let receiver, changed=false;
const original=emoji.insertEmoji;
const results=[];
emoji.insertEmoji=async (id,{usage,guard})=>{
  let reads=0;
  const result=await original(id,{
    usage,guard,
    readTarget:()=>({id:1,focusId:changed ? ++reads : 1}),
    run:async (action,steps,options)=>{
      const message=options.guard();
      if(message) return {ok:false,message};
      assert.equal(action.type,'text');
      await receiver.webContents.insertText(action.text);
      return {ok:true};
    },
  });
  results.push({id,...result});
  return result;
};

async function until(label,read) {
  const end=Date.now()+24000;
  do {
    const value=await read();
    if(value) return value;
    await wait(50);
  } while(Date.now()<end);
  throw Error('Timed out waiting for '+label);
}

async function exercise(display) {
  const deck=await until('panel',()=>BrowserWindow.getAllWindows().find(win=>
    win.isVisible() && !win.webContents.isLoading() && win.webContents.getURL().split('?')[0].endsWith('/renderer/index.html')));
  const wc=deck.webContents;
  function verify() {
    assert.ok(deck.isVisible() && !deck.isMinimized());
    assert.equal(screen.getDisplayMatching(deck.getBounds()).id,display.id);
  }
  verify();
  receiver=new BrowserWindow({show:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
  await receiver.loadURL('data:text/html,<meta charset=utf-8><textarea></textarea>');
  await receiver.webContents.executeJavaScript('document.querySelector("textarea").focus()');
  const read=()=>receiver.webContents.executeJavaScript('document.querySelector("textarea").value');
  const run=script=>wc.executeJavaScript(script);
  await wait(800);
  await run('document.querySelector("#emoji-tab").click()');
  const point=()=>until('visible emoji',()=>run(`(() => {
    const grid=document.getElementById('emoji-grid'), box=grid.getBoundingClientRect();
    for(const key of grid.querySelectorAll('.emoji-key')) {
      const r=key.getBoundingClientRect(), x=r.x+r.width/2, y=r.y+r.height/2;
      if(y>box.top+box.height*.55 && y<box.bottom-30 && document.elementFromPoint(x,y)===key)
        return {x,y,glyph:key.textContent,id:key.dataset.emoji};
    }
  })()`));
  await point();
  await wait(350);
  wc.debugger.attach();
  const touch=async (type,...points)=>{
    verify();
    await wc.debugger.sendCommand('Input.dispatchTouchEvent',{type,touchPoints:points.map(({x,y},i)=>({x,y,id:i+1}))});
    await wait(55);
  };
  const tap=async p=>{ await touch('touchStart',p); await touch('touchEnd'); };
  const first=await point();
  await tap(first);
  await until('first insertion',()=>results.length);
  assert.equal(results[0].id,first.id);
  assert.ok(results[0].ok,results[0].message);
  assert.equal(await read(),first.glyph);
  const scroll=()=>run('document.getElementById("emoji-grid").scrollTop');
  const start=await scroll();
  await touch('touchStart',first);
  for(const dy of [30,65,100,140]) await touch('touchMove',{x:first.x,y:first.y-dy});
  await touch('touchEnd');
  const distance=(await scroll())-start;
  assert.ok(distance>50,'Vertical drag must scroll the grid');
  const second=await point();
  await touch('touchStart',second);
  await touch('touchCancel');
  await touch('touchStart',second);
  await touch('touchStart',second,{x:second.x+48,y:second.y});
  await touch('touchEnd');
  await wait(180);
  assert.equal(results.length,1,'Drag, cancel and additional contact must not insert');
  await tap(second);
  await until('second insertion',()=>results.length===2);
  assert.equal(results[1].id,second.id);
  assert.ok(results[1].ok,results[1].message);
  changed=true;
  await tap(second);
  await until('target guard',()=>results.length===3);
  assert.equal(results[2].ok,false);
  assert.match(results[2].message,/control changed/);
  await wait(200);
  assert.equal(await read(),first.glyph+second.glyph);
  assert.equal(results.length,3);
  const usage=await run('window.lastra.getEmojiCatalog().then(c=>c.frequent)');
  assert.ok(usage.includes(first.id) && usage.includes(second.id));
  changed=false;
  await run('document.querySelector("#emoji-grid .emoji-key[aria-controls]").scrollIntoView({block:"center"})');
  await wait(250);
  const target=selector=>until(selector,()=>run(`(() => {
    const button=document.querySelector('${selector}');
    if(!button) return;
    const r=button.getBoundingClientRect(), x=r.x+r.width/2, y=r.y+r.height/2;
    if(document.elementFromPoint(x,y)===button) return {x,y,id:button.dataset.emoji,glyph:button.textContent};
  })()`));
  const base=await target('#emoji-grid .emoji-key[aria-controls]');
  await touch('touchStart',base);
  const choice=await target('.emoji-tone-choice:nth-child(2)');
  await touch('touchMove',choice);
  await touch('touchEnd');
  await until('tone selection',()=>results.length===4);
  assert.equal(results[3].id,choice.id);
  assert.equal(await read(),first.glyph+second.glyph+choice.glyph);
  await run('document.getElementById("emoji-tab").click()');
  await wait(200);
  await run('document.getElementById("emoji-tab").click()');
  await until('frequent group on reopening',()=>run(`(() => {
    const group=document.querySelector('#emoji-grid > :first-child');
    return group?.id==='emoji-group-frequent' && [...group.querySelectorAll('.emoji-key')].map(key=>key.dataset.emoji);
  })()`).then(ids=>ids && [first.id,second.id,choice.id].every(id=>ids.includes(id))));
  assert.equal(results.length,4);
  verify();
  console.log('EMOJI_PANEL_RESULT',JSON.stringify({size:display.size,distance,inserted:3,blocked:1,contacts:'chromium',receiver:'private'}));
}
const deadline=setTimeout(()=>app.exit(1),65000);
app.whenReady().then(async()=>{
  const display=findEdgeDisplay(screen.getAllDisplays(),null,'win32');
  if(!display) throw Error('Connect the XENEON EDGE first');
  await exercise(display);
  clearTimeout(deadline);
  app.exit(0);
}).catch(error=>{console.error(error);app.exit(1);});
process.argv.push('--measure-deck');
require('../src/main/main');
