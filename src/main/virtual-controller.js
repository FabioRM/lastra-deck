'use strict';

const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {settings}=require('./vjoy');

class VirtualController {
  constructor({fork,active,config=process.platform==='win32' && process.arch==='x64' ? settings(process.env) : null}) {
    Object.assign(this,{fork,active,config});
  }
  snapshot() {
    if(!this.config) return {status:'setup'};
    const {game,device,axis,button,dead}=this.config;
    return {game,device,axis,button,dead,status:!this.active(game)?'inactive':this.session?'connected':'ready'};
  }
  stop() {
    const current=this.session;
    if(!current) return;
    this.session=null;
    clearTimeout(current.deadline);
    clearInterval(current.watch);
    current.finish?.({ok:false});
    try {
      current.child.postMessage({stop:true});
      const limit=setTimeout(()=>current.child.kill(),750).unref();
      current.child.once('exit',()=>clearTimeout(limit));
    } catch { current.child.kill(); }
  }
  change({action,token,axis,pressed}) {
    if(action==='stop') {
      if(!token || token===this.session?.token) this.stop();
      return {ok:true};
    }
    if(!this.config || !this.active(this.config.game)) { this.stop(); return {ok:false}; }
    if(action==='connect' && !this.session) {
      const child=this.fork(path.join(__dirname,'vjoy-worker.js'),[],{serviceName:'Lastra vJoy'});
      const current=this.session={child,token:randomUUID(),ready:false};
      const release=()=>{ if(this.session===current) this.stop(); };
      current.watch=setInterval(()=>{if(!this.active(this.config.game)) release();},100).unref();
      current.deadline=setTimeout(release,3000).unref();
      child.once('exit',release);
      child.once('error',release);
      return new Promise(resolve=>{
        current.finish=resolve;
        child.on('message',message=>{
          if(this.session!==current) return;
          if(!this.active(this.config.game)) return release();
          if(message.ready && !current.ready) {
            clearTimeout(current.deadline);
            current.ready=true;
            current.deadline=setTimeout(release,450).unref();
            resolve({ok:true,token:current.token,range:message.range,version:message.version});
          } else if(message.ack && current.waiting) {
            current.waiting=false;
            current.finish({ok:true});
          }
        });
        try { child.postMessage({config:this.config}); } catch { release(); }
      });
    }
    const current=this.session;
    if(!current?.ready || token!==current.token || action!=='input' || current.waiting ||
      typeof pressed!=='boolean' || !Number.isFinite(axis) || Math.abs(axis)>1) return {ok:false};
    clearTimeout(current.deadline);
    current.deadline=setTimeout(()=>{if(current===this.session) this.stop();},450).unref();
    return new Promise(resolve=>{
      current.finish=resolve;
      current.waiting=true;
      try { current.child.postMessage({axis,pressed,at:Date.now()}); } catch { this.stop(); }
    });
  }
}

module.exports={VirtualController};
