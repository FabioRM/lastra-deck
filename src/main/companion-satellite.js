'use strict';

const net = require('node:net');
const {randomUUID} = require('node:crypto');
const DEVICE = 'lastra01';

function endpoint(host,port) {
  return typeof host==='string' && net.isIPv4(host) &&
    /^(?:127\.0\.0\.1$|192\.168\.|10\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(host) &&
    Number.isInteger(port) && port>=1024 && port<=65535;
}

function position(key) {
  const match = /^([01])\/([0-3])$/.exec(key);
  if (match) return Number(match[1])*4+Number(match[2]);
  return /^[0-7]$/.test(key) ? Number(key) : -1;
}

function feedback(args) {
  const color = value => /^#[0-9a-f]{6}$/i.test(value) ? value : null;
  const text = args.TEXT && args.TEXT.length<=2048 ? Buffer.from(args.TEXT,'base64').toString('utf8')
    .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,' ').slice(0,96) : '';
  return {text,color:color(args.COLOR),ink:color(args.TEXTCOLOR),pressed:args.PRESSED==='1',
    location:/^\d+\/\d+\/\d+$/.test(args.LOCATION) ? args.LOCATION : ''};
}

class CompanionSatellite {
  constructor({allowed,connect=options=>net.createConnection(options),now=Date.now}) {
    this.allowed=allowed;
    this.connect=connect;
    this.now=now;
    this.state='off';
    this.keys=[];
    this.sequence=0;
  }
  snapshot() {
    if (this.target && !this.allowed()) this.stop();
    if (this.target) this.lease=this.now()+4000;
    return {status:this.state,host:this.target?.host,port:this.target?.port,session:this.session,
      keys:this.keys.slice(),version:this.version,rotaryAmount:this.rotaryAmount};
  }
  write(line) {
    if (!this.socket || this.socket.destroyed || this.socket.writableLength>16384) return false;
    this.socket.write(line+'\n');
    return true;
  }
  close() {
    const socket=this.socket;
    this.socket=undefined;
    this.keys=[];
    this.version='';
    this.session='';
    this.rotaryAmount=false;
    socket?.destroy();
  }
  stop(reason='off') {
    this.close();
    clearInterval(this.interval);
    this.interval=null;
    this.target=null;
    this.state=reason;
  }
  lost() {
    this.close();
    this.state='retry';
    this.retryAt=this.now()+this.backoff;
    this.backoff=Math.min(15000,this.backoff*2);
  }
  tick() {
    if (!this.target || !this.allowed() || this.now()>=this.lease) return this.stop();
    if (this.state==='retry') {
      if (this.now()>=this.retryAt) this.dial();
      return;
    }
    const now=this.now();
    if (now-this.lastPong>=6000) return this.lost();
    if (this.state==='ready' && now-this.lastPing>=2000) {
      this.lastPing=now;
      const ping=String(++this.sequence);
      this.pings.add(ping);
      if (!this.write('PING '+ping)) this.lost();
    }
  }
  dial() {
    this.state='connecting';
    this.lastPong=this.now();
    this.pings=new Set();
    let socket;
    try { socket=this.connect(this.target); } catch { this.lost();return; }
    this.socket=socket;
    socket.setEncoding('utf8');
    socket.setNoDelay(true);
    let buffer='';
    socket.on('data',chunk=>{
      if (socket!==this.socket) return;
      buffer+=chunk;
      let next;
      while ((next=buffer.indexOf('\n'))>=0) {
        if (next>8192) return this.stop('invalid');
        const line=buffer.slice(0,next).replace(/\r$/,'');
        buffer=buffer.slice(next+1);
        this.receive(line);
        if (socket!==this.socket) return;
      }
      if (buffer.length>8192) this.stop('invalid');
    });
    const lost=()=>{ if (socket===this.socket) this.lost(); };
    socket.on('error',lost);
    socket.on('close',lost);
  }
  register() {
    this.state='registering';
    this.write('ADD-DEVICE DEVICEID='+DEVICE+' PRODUCT_NAME="Lastra" KEYS_TOTAL=8 KEYS_PER_ROW=4 BITMAPS=0 COLORS=hex TEXT=1 BRIGHTNESS=0');
  }
  receive(line) {
    if (line.startsWith('PING ')) return this.write('PONG '+line.slice(5));
    if (line.startsWith('PONG ')) {
      if (this.pings.has(line.slice(5))) {
        this.pings.clear();
        this.lastPong=this.now();
      }
      return;
    }
    const [command,result]=line.split(' ',2);
    const args=Object.create(null);
    for (const match of line.matchAll(/ ([A-Za-z_]+)=(?:"([^"]*)"|([^ ]*))/g)) args[match[1]]=match[2]??match[3];
    if (command==='BEGIN' && this.state==='connecting') {
      const match=/^1\.(\d+)\.\d+/.exec(args.ApiVersion);
      if (!match || Number(match[1])<6) return this.stop('incompatible');
      this.version=match[0];
      if (Number(match[1])>=10) this.state='capabilities';
      else this.register();
    } else if (command==='CAPS' && this.state==='capabilities') {
      this.rotaryAmount=args.ROTARY_AMOUNT==='1';
      this.register();
    } else if (command==='ADD-DEVICE' && this.state==='registering') {
      if (result!=='OK' || (args.DEVICEID && args.DEVICEID!==DEVICE)) return this.stop('rejected');
      this.state='ready';
      this.session=randomUUID();
      this.lastPong=this.lastPing=this.now();
      this.backoff=1000;
    } else if (command==='KEY-STATE' && ['ready','registering'].includes(this.state) && args.DEVICEID===DEVICE) {
      const key=position(args.KEY);
      if (key>=0) this.keys[key]={...feedback(args),revision:++this.sequence};
    } else if (result==='ERROR' && ['KEY-ROTATE','KEY-PRESS'].includes(command)) this.stop('rejected');
  }
  change({action,host,port,session,key,revision,amount}) {
    if (action==='disconnect') { this.stop();return {ok:true}; }
    if (!this.allowed()) { this.stop();return {ok:false}; }
    if (action==='connect') {
      if (!endpoint(host,port)) return {ok:false,message:'Choose a local IPv4 address and a port from 1024 to 65535.'};
      this.stop();
      this.target={host,port};
      this.lease=this.now()+4000;
      this.interval=setInterval(()=>this.tick(),500);
      this.interval.unref();
      this.backoff=1000;
      this.dial();
      return {ok:true};
    }
    if (this.state!=='ready' || this.now()>=this.lease || this.now()-this.lastPong>=6000 ||
        session!==this.session || !Number.isInteger(key) || key<0 || key>=8 ||
        !this.keys[key] || revision!==this.keys[key].revision || this.keys[key].pressed) return {ok:false};
    const target=' DEVICEID='+DEVICE+' KEY='+key;
    if (action==='rotate' && Number.isInteger(amount) && Math.abs(amount)>=1 &&
        Math.abs(amount)<=(this.rotaryAmount?4:1)) {
      return {ok:this.write('KEY-ROTATE'+target+' DIRECTION='+amount)};
    }
    if (action!=='tap') return {ok:false};
    // One write, no press held across a page transition and no retry of input.
    return {ok:this.write('KEY-PRESS'+target+' PRESSED=1\nKEY-PRESS'+target+' PRESSED=0')};
  }
}

module.exports={CompanionSatellite,endpoint,position};
