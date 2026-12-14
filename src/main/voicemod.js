'use strict';

const {WebSocket}=require('ws');
const {randomUUID}=require('node:crypto');
const supported=id=>typeof id==='string' && /^[a-zA-Z0-9._:-]{1,128}$/.test(id);

// Control API v1 can send actionID=null. Do not retry toggles on lost acknowledgements.
class Voicemod {
  constructor({available,clientKey=process.env.LASTRA_VOICEMOD_CLIENT_KEY,
    connect=()=>new WebSocket('ws://127.0.0.1:59129/v1/',{maxPayload:1024*1024,perMessageDeflate:false,handshakeTimeout:3000})}) {
    Object.assign(this,{available,clientKey,connect});
    this.status=clientKey?'offline':'setup';
    this.voices=new Map();
  }
  send(action,payload={}) {
    if (this.socket?.readyState!==WebSocket.OPEN) return false;
    this.socket.send(JSON.stringify({id:randomUUID(),action,payload}));
    return true;
  }
  start() {
    if (!this.clientKey || this.socket) return;
    this.status='connecting';
    const socket=this.socket=this.connect();
    this.deadline=Date.now()+7000;
    this.guard=setInterval(()=>{
      if (!this.available()) this.stop();
      else if (Date.now()>this.deadline) this.stop('unconfirmed');
      else if (this.held && Date.now()>this.held.until) this.release();
    },200);
    this.guard.unref();
    socket.on('open',()=>{
      if (this.socket!==socket || !this.available()) return socket.terminate();
      this.send('registerClient',{clientKey:this.clientKey});
    });
    socket.on('message',(data,binary)=>{
      if (socket!==this.socket) return;
      if (!this.available()) return this.stop();
      try {
        if (binary) throw Error();
        this.receive(JSON.parse(data.toString('utf8')));
      } catch {this.stop('unconfirmed');}
    });
    const lost=()=>{if (this.socket===socket) this.stop(this.held || this.pending?'unconfirmed':'offline');};
    socket.on('error',lost);
    socket.on('close',lost);
  }
  receive({action,payload,actionType,actionObject:data}) {
    if (!this.authorized) {
      if (action!=='registerClient' || payload?.status?.code!==200) return this.stop('denied');
      this.authorized=true;
      for (const query of ['getVoices','getHearMyselfStatus','getVoiceChangerStatus']) this.send(query);
      return;
    }
    let field;
    if (actionType==='getVoices' && Array.isArray(data?.voices)) {
      this.voices.clear();
      for (const voice of data.voices.slice(0,512)) {
        if (voice?.enabled!==true || !supported(voice.id) || typeof voice.friendlyName!=='string') continue;
        this.voices.set(voice.id,voice.friendlyName.trim().slice(0,80)||voice.id);
      }
      field='voice';
      this.voice=data.currentVoice;
    } else if (actionType==='voiceChangedEvent' && supported(data?.voiceID)) {
      field='voice';
      this.voice=data.voiceID;
    } else if (['toggleHearMyVoice','toggleVoiceChanger'].includes(actionType) && typeof data?.value==='boolean') {
      field=actionType==='toggleHearMyVoice'?'hear':'changer';
      this[field]=data.value;
    } else if (['voiceChangerEnabledEvent','voiceChangerDisabledEvent'].includes(actionType)) {
      field='changer';
      this.changer=actionType==='voiceChangerEnabledEvent';
    } else return;
    this.revision=randomUUID();
    if (field==='voice' && this.held && this.voice!==this.held.id) this.held=null; // operator override
    if (field===this.pending?.field) {
      const expected=this.pending.value;
      this.pending=null;
      if (this[field]!==expected) return this.stop('unconfirmed');
    }
    if (this.voices.has(this.voice) && this.changer!==undefined && this.hear!==undefined && !this.pending) {
      this.status='ready';
      this.deadline=Infinity;
    }
    if (this.held?.released && !this.pending) this.release();
  }
  request(field,value) {
    this.pending={field,value};
    this.deadline=Date.now()+3000;
    if (field==='voice') this.send('loadVoice',{voiceID:value});
    else this.send(field==='hear'?'toggleHearMyVoice':'toggleVoiceChanger');
  }
  release() {
    const held=this.held;
    if (!held) return;
    if (this.pending) {held.released=true;return;}
    this.held=null;
    if (this.voice===held.id && this.voices.has(held.before)) this.request('voice',held.before);
  }
  stop(status='offline') {
    clearInterval(this.guard);
    const socket=this.socket;
    if (this.held && (this.pending || this.voice===this.held.id)) {
      this.send('loadVoice',{voiceID:this.held.before});
      status='unconfirmed';
    }
    this.socket=null;
    if (socket?.readyState===WebSocket.OPEN) socket.close();
    else if (socket?.readyState===WebSocket.CONNECTING) socket.terminate();
    this.pending=this.held=null;
    this.authorized=false;
    this.voice=this.hear=this.changer=this.revision=undefined;
    this.voices.clear();
    this.status=this.clientKey?status:'setup';
  }
  snapshot() {
    if (!this.available()) {this.stop();return {status:'offline'};}
    if (this.status!=='ready') return {status:this.status};
    return {status:'ready',revision:this.revision,voice:this.voice,hear:this.hear,changer:this.changer,
      pending:Boolean(this.pending),held:this.held?.id,
      voices:[...this.voices].map(([id,name])=>({id,name}))};
  }
  change({action,id,revision}) {
    if (action==='disconnect') {this.stop();return {ok:true};}
    if (action==='release') {
      if (this.held?.revision===revision) this.release();
      return {ok:true};
    }
    if (!this.available()) throw Error('Open Voicemod on the deck');
    if (action==='connect') {this.start();return {ok:true};}
    if (this.status!=='ready' || this.revision!==revision || this.pending || this.held) throw Error('Voice settings changed');
    if (action==='hear' || action==='changer') this.request(action,!this[action]);
    else if (['select','press'].includes(action) && this.voices.has(id) && this.voices.has(this.voice)) {
      if (id===this.voice) return {ok:true};
      if (action==='press') this.held={id,before:this.voice,revision,until:Date.now()+15000};
      this.request('voice',id);
    } else throw Error('Voice unavailable');
    return {ok:true};
  }
}

module.exports={Voicemod};
