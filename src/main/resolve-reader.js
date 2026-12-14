'use strict';

const path=require('node:path');
const {spawn}=require('node:child_process');

function reading(value) {
  if (typeof value?.timecode!=='string' || !/^\d\d:[0-5]\d:[0-5]\d[:;]\d{2,3}$/.test(value.timecode) ||
      !['still','changed','unknown'].includes(value.motion)) return null;
  return {timecode:value.timecode,motion:value.motion};
}

class ResolveReader {
  constructor({python=process.env.LASTRA_RESOLVE_PYTHON,start=spawn,now=Date.now}={}) {
    if (typeof python==='string' && /^[a-z]:\\/i.test(python) && /^python(?:3(?:\.\d+)?)?\.exe$/i.test(path.win32.basename(python))) {
      this.python=python;
    }
    this.start=start;
    this.now=now;
  }
  stop() {
    clearTimeout(this.idle);
    const child=this.child;
    this.child=this.latest=this.pending=null;
    child?.kill();
  }
  open() {
    const child=this.child=this.start(this.python,['-I','-B','-u',path.join(__dirname,'resolve-reader.py')],
      {windowsHide:true,stdio:['pipe','pipe','ignore']});
    const fail=()=>{
      if (this.child!==child) return;
      this.retry=this.now()+15000;
      this.stop();
    };
    for (const stream of [child,child.stdin,child.stdout]) stream.once('error',fail);
    child.once('exit',fail);
    let partial='';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data',chunk=>{
      if (this.child!==child) return;
      partial+=chunk;
      if (partial.length>512 || !this.pending) return fail();
      if (!partial.endsWith('\n')) return;
      try {
        this.latest=reading(JSON.parse(partial));
        this.received=this.now();
        this.pending=null;
        partial='';
      } catch { fail(); }
    });
  }
  read() {
    const now=this.now();
    if (!this.python || now<this.retry) return null;
    clearTimeout(this.idle);
    this.idle=setTimeout(()=>this.stop(),4000);
    this.idle.unref();
    if (this.pending && now-this.pending.at>3000) {
      this.stop();
      this.retry=now+15000;
      return null;
    }
    try {
      if (!this.child) this.open();
      if (!this.pending && !(now-this.sent<300)) {
        this.pending={at:now};
        this.sent=now;
        this.child.stdin.write('read\n');
      }
    } catch { this.stop(); this.retry=now+15000; }
    return this.latest && now>=this.received && now-this.received<2000 ? this.latest:null;
  }
}

module.exports={ResolveReader,reading};
