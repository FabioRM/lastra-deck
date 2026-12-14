'use strict';

const {execFile} = require('node:child_process');
const {randomUUID,createHash} = require('node:crypto');
const fs = require('node:fs/promises');
const {setTimeout:sleep} = require('node:timers/promises');
const {confirmedBounds} = require('./workspaces');
const path = require('node:path').win32;

const zones = new Map([
  ['full',[0,0,4,4]],['left',[0,0,2,4]],['right',[2,0,4,4]],['center',[1,0,3,4]],
  ['nw',[0,0,2,2]],['ne',[2,0,4,2]],['sw',[0,2,2,4]],['se',[2,2,4,4]],
]);

function zoneRect({x,y,width,height},zone) {
  const edges = zones.get(zone);
  if (!edges || ![x,y,width,height].every(Number.isSafeInteger) || width < 2 || height < 2) {
    throw Error('Invalid screen zone');
  }
  const [left,top,right,bottom] = edges.map((n,i) => Math.round(n * (i % 2 ? height : width) / 4));
  return {x:x+left,y:y+top,width:right-left,height:bottom-top};
}

function runVirtual(file,args) {
  return new Promise((resolve,reject) => {
    execFile(file,args,{windowsHide:true,timeout:5000,maxBuffer:16384},error =>
      error ? reject(Error('Could not verify the virtual desktop')) : resolve(true));
  });
}

async function fingerprint(file) {
  if ((await fs.stat(file)).size > 16 * 1024 * 1024) throw Error('Invalid VirtualDesktop11.exe');
  return createHash('sha256').update(await fs.readFile(file)).digest('hex');
}

class DesktopLayout {
  constructor({displays,session,pick,approve,identify,digest = fingerprint,run = runVirtual}) {
    Object.assign(this,{displays,session,pick,approve,identify,digest,run});
  }

  prepare(row,reader) {
    const screens = this.displays();
    const bounds = reader.bounds(row.id,row.path);
    if (!bounds) throw Error('Refresh the window list');
    this.plan = {token:randomUUID(),row,screens,bounds,session:this.session(),expires:Date.now()+60000};
    return {ok:true,token:this.plan.token,screens:screens.map(({name}) => name)};
  }

  async move({token,display,zone,desktop},row,reader,current) {
    const plan = this.plan;
    this.plan = null;
    const valid = () => plan && plan.token === token && plan.session === this.session() && plan.expires > Date.now() &&
      row.id === plan.row.id && row.path === plan.row.path && row.title === plan.row.title && current() &&
      JSON.stringify(plan.bounds) === JSON.stringify(reader.bounds(row.id,row.path)) &&
      JSON.stringify(plan.screens) === JSON.stringify(this.displays());
    if (!valid()) throw Error('Refresh the window list');
    if (desktop === undefined) {
      const area = Number.isInteger(display) && plan.screens[display]?.area;
      const rect = area && zoneRect(area,zone);
      if (!rect || !reader.place(row.id,row.path,rect)) throw Error('Windows blocked placement');
      for (let attempt=0;attempt<10;attempt++) {
        await sleep(100);
        if (plan.session !== this.session()) break;
        if (confirmedBounds(reader.bounds(row.id,row.path),rect)) return {ok:true};
      }
      throw Error('Windows did not confirm the requested position');
    }
    const handle = /^\d+:([1-9]\d{0,9})$/.exec(row.id)?.[1];
    if (!handle || !Number.isInteger(desktop) || desktop < 1 || desktop > 12) throw Error('Invalid virtual desktop');
    let helper = this.helper;
    if (!helper || helper.session !== plan.session) {
      const file = await this.pick();
      if (!file) return {ok:true,cancelled:true};
      const stamp = this.identify(file);
      if (!stamp || path.basename(file).toLowerCase() !== 'virtualdesktop11.exe') throw Error('Invalid VirtualDesktop11.exe');
      const hash = await this.digest(file);
      if (!valid() || !await this.approve(file,hash)) return {ok:true,cancelled:true};
      helper = {file,stamp,hash,session:plan.session};
    }
    if (this.identify(helper.file) !== helper.stamp || await this.digest(helper.file) !== helper.hash || !valid()) {
      this.helper = null;
      throw Error('Refresh the window list');
    }
    this.helper = helper;
    const target = '/GetDesktop:' + (desktop-1);
    await this.run(helper.file,[target,'/MoveWindowHandle:' + handle,target,'/IsWindowHandleOnDesktop:' + handle]);
    return {ok:true};
  }
}

module.exports = {DesktopLayout,zoneRect};
