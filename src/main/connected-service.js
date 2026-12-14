'use strict';

const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {writeAtomic}=require('./write-atomic');
const {configuration,request,slack,outlook,jellyfin,control,cards,listCalendars,kinds}=require('./connected-data');

const {twitchCards,youtubeCards,createMarker}=require('./live-broadcast');
const readers={slack,microsoft365:outlook,jellyfin};
const clean=name=>typeof name==='string' && /^[^\x00-\x1f\u007f\u202a-\u202e\u2066-\u2069]{1,36}$/.test(name.trim());

class ConnectedService {
  constructor(kind,folder,{storage,allowed,openExternal,now=Date.now,fetcher=globalThis.fetch,Socket=globalThis.WebSocket,player,preview}) {
    if (!kinds.includes(kind)) throw Error('Unsupported provider.');
    Object.assign(this,{kind,storage,allowed,openExternal,now,fetcher,Socket,player,preview});
    this.nextChatRead=0;
    this.file=path.join(folder,'connection-'+kind+'.dat');
    this.generation=0;
    this.serial=Promise.resolve();
    this.clear();
  }

  clear() {
    this.generation++;
    this.controller?.abort();
    this.calendarController?.abort();
    this.challenge=null;
    this.targets=null;
    this.result=null;
    this.selected=null;
    clearTimeout(this.timer);
  }

  async load() {
    let encrypted;
    try {
      if ((await fs.stat(this.file)).size>196608) throw Error();
      encrypted=await fs.readFile(this.file);
    } catch (error) {
      if (error.code==='ENOENT') return [];
      throw error;
    }
    const {result}=await this.storage.decryptStringAsync(encrypted);
    const parsed=JSON.parse(result);
    if (parsed.version!==1 || !Array.isArray(parsed.accounts) || parsed.accounts.length>4) throw Error();
    return parsed.accounts.map(({id,name,data})=>{
      if (!clean(name) || typeof id!=='string') throw Error();
      return {id,name,data:configuration(this.kind,data)};
    });
  }

  edit(command) {
    const generation=this.generation;
    const run=async()=>{
      if (!this.allowed() || generation!==this.generation) throw Error();
      const accounts=await this.load();
      if (generation!==this.generation || !this.allowed()) throw Error();
      if (command.action==='list') return accounts.map(({id,name})=>({id,name}));
      if (command.action==='calendars' && this.kind==='microsoft365') {
        const data=configuration(this.kind,command);
        const controller=this.calendarController=new AbortController();
        const choices=await listCalendars(route=>request(this.fetcher,this.kind,data,route,controller.signal));
        if (generation!==this.generation || !this.allowed()) throw Error();
        return choices;
      }
      if (command.action==='remove') {
        const index=accounts.findIndex(row=>row.id===command.id);
        if (index<0) throw Error();
        accounts.splice(index,1);
      } else if (command.action==='add' && accounts.length<(this.kind==='sunshine'?1:4) && clean(command.name)) {
        const name=command.name.trim();
        if (accounts.some(row=>row.name===name)) throw Error();
        const data=configuration(this.kind,command);
        accounts.push({id:randomUUID(),name,data});
      } else throw Error();
      if (!await this.storage.isAsyncEncryptionAvailable() || (process.platform==='linux' && this.storage.getSelectedStorageBackend?.()==='basic_text')) throw Error();
      const encrypted=await this.storage.encryptStringAsync(JSON.stringify({version:1,accounts}));
      if (generation!==this.generation || !this.allowed()) throw Error();
      writeAtomic(this.file,encrypted);
      this.clear();
      return accounts.map(({id,name})=>({id,name}));
    };
    this.serial=this.serial.then(run,run);
    return this.serial;
  }

  async snapshot() {
    if (!this.allowed()) return {status:'blocked'};
    if (this.result && this.now()-this.result.at>=90000) this.clear();
    const generation=this.generation;
    try {
      const accounts=await this.load();
      if (!this.allowed() || generation!==this.generation) return {status:'blocked'};
      return {status:accounts.length?'ready':'setup',accounts:accounts.map(({id,name})=>({id,name})),
        selected:this.selected,...this.result};
    } catch {return {status:'unavailable'};}
  }

  async change(command,authorized=()=>true) {
    if (command.action==='clear') {this.clear();return {ok:true};}
    const failed={ok:false,message:'Connection unavailable. Check the account and permissions.'};
    if (this.busy || !this.allowed()) return failed;
    const generation=this.generation;
    const valid=()=>generation===this.generation && this.allowed() && authorized();
    this.busy=true;
    try {
      const accounts=await this.load();
      const account=accounts.find(row=>row.id===command.account);
      if (!account || !valid()) return failed;
      this.controller?.abort();
      const controller=this.controller=new AbortController();
      const get=(route,method)=>{
        if (!valid()) throw Error();
        return request(this.fetcher,this.kind,account.data,route,controller.signal,method);
      };
      if (command.action==='read') {
        this.targets=this.result=this.selected=null;
        clearTimeout(this.timer);
        const batch=cards();
        const throttle=ms=>{
          if (ms===undefined && this.now()<this.nextChatRead) return false;
          this.nextChatRead=this.now()+Math.max(5000,Number(ms)||5000);
          return true;
        };
        const summary=this.kind==='twitch'?await twitchCards(this.fetcher,account.data,controller.signal,batch.add,this.Socket):
          this.kind==='youtube-live'?await youtubeCards(this.fetcher,account.data,controller.signal,batch.add,throttle):
          await readers[this.kind](account.data,get,batch.add,this.now());
        if (!valid()) return failed;
        this.result={...summary,items:batch.items,at:this.now()};
        this.targets=batch.targets;
        this.selected=account.id;
        this.timer=setTimeout(()=>this.clear(),90000);
        this.timer.unref();
        return {ok:true};
      }
      if (account.id!==this.selected || !this.result || this.now()-this.result.at>=90000) return failed;
      if (command.action==='preview' && this.result.broadcast) {
        const image=await this.preview();
        return image?.ok && valid()?{ok:true,image:image.image}:failed;
      }
      const item=this.targets?.get(command.item);
      if (!item) return failed;
      if (command.action==='player' && item.player) return await this.player(item.player);
      if (command.action==='marker' && item.marker) {
        if (!command.confirm) {
          this.challenge={item,at:this.now(),token:randomUUID()};
          return {ok:true,confirm:this.challenge.token};
        }
        const challenge=this.challenge;
        this.challenge=null;
        if (!challenge || challenge.item!==item || command.confirm!==challenge.token ||
            this.now()<challenge.at || this.now()-challenge.at>10000) return failed;
        this.targets.delete(command.item);
        await createMarker(this.fetcher,account.data,controller.signal,item.marker,valid);
        return {ok:true};
      }
      if (command.action==='open') {
        await this.openExternal(item.url);
        return {ok:true};
      }
      if (command.action==='control' && this.kind==='jellyfin' && item.target) {
        this.targets.delete(command.item);
        await control(account.data,get,item.target);
        if (valid()) this.clear();
        return {ok:true};
      }
      return failed;
    } catch {return failed;}
    finally {this.busy=false;}
  }
}

module.exports={ConnectedService};
