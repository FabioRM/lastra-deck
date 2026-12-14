'use strict';

const {createHash} = require('node:crypto');
const {promisify} = require('node:util');
const exec = promisify(require('node:child_process').execFile);
const fs = require('node:fs/promises');
const path = require('node:path');
const https = require('node:https');
const tls = require('node:tls');

const stamp = value => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0,32);
const options = {windowsHide:true,timeout:4000,maxBuffer:2*1024*1024,encoding:'utf8'};

async function tailscale(command) {
  const cli = path.join(process.env.ProgramFiles,'Tailscale','tailscale.exe');
  if (command === 'disconnect') return exec(cli,['down'],options);
  const {stdout} = await exec(cli,['status','--json'],options);
  const {BackendState,Self} = JSON.parse(stdout);
  if (BackendState === 'Stopped') return {state:'offline'};
  if (BackendState !== 'Running' || !Self?.ID) return {state:'unavailable'};
  return {state:'connected',identity:stamp(Self.ID)};
}

function sunshineState(log,started,displays) {
  const minX = Math.min(...displays.map(display=>display.x));
  const minY = Math.min(...displays.map(display=>display.y));
  let current = false, size, capture, clients = 0, last;
  for (const line of log.split(/\r?\n/)) {
    const header = /^\[(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\.\d{3})\]:\s*(.*)$/.exec(line);
    if (header) {
      current = Date.parse(header[1].replace(' ','T')) >= started;
      size = null;
      if (!current) continue;
      if (/^Info:\s*CLIENT CONNECTED\s*$/i.test(header[2])) {
        clients++;
        last = header[1];
      }
      if (/^Info:\s*CLIENT DISCONNECTED\s*$/i.test(header[2])) {
        clients = Math.max(0, clients-1);
        if (!clients) capture = undefined;
        last = header[1];
      }
    }
    if (!current) continue;
    const dimensions = /^\s*Capture size\s*:\s*(\d+)x(\d+)\s*$/.exec(line);
    if (dimensions) size = [Number(dimensions[1]), Number(dimensions[2])];
    const offset = /^\s*Offset\s*:\s*(\d+)x(\d+)\s*$/.exec(line);
    if (offset && size) {
      const [width,height] = size;
      const matches = displays.filter(d=>d.x-minX===Number(offset[1]) && d.y-minY===Number(offset[2]) &&
        d.width===width && d.height===height);
      capture = {width,height,offset:offset[0],label:matches.length===1 ? matches[0].label : undefined};
      size = null;
    }
  }
  if (!clients) return {state:last?'offline':'unknown'};
  const monitor = capture && (capture.label ? capture.label+' · ' : '') + capture.width+'×'+capture.height;
  return {state:'connected',monitor,identity:stamp([started,last,clients,capture])};
}

async function sunshine(displays) {
  const file = path.join(process.env.ProgramFiles,'Sunshine','config','sunshine.log');
  const handle = await fs.open(file,'r');
  try {
    const shell = path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
    const {stdout} = await exec(shell,['-NoProfile','-NonInteractive','-Command',
      'Get-Process -Name sunshine -ErrorAction SilentlyContinue | ForEach-Object { ([DateTimeOffset]$_.StartTime).ToUnixTimeMilliseconds() }'],options);
    const started = Number(stdout.trim());
    if (!Number.isSafeInteger(started) || started<=0) return {state:'unavailable'};
    const {size} = await handle.stat();
    const bytes = Buffer.alloc(Math.min(size,262144));
    const {bytesRead} = await handle.read(bytes,0,bytes.length,size-bytes.length);
    return sunshineState(bytes.toString('utf8',0,bytesRead),started,displays);
  } finally { await handle.close(); }
}

// Authenticate the self-signed loopback server by its explicitly saved certificate
// fingerprint before giving the HTTP client a socket, even for the first GET.
function sunshineRequest(account,token,allowed,port=47990) {
  return new Promise((resolve,reject)=>{
    const agent = new https.Agent({keepAlive:false});
    agent.createConnection = (_options,ready) => {
      const socket = tls.connect({host:'127.0.0.1',port,rejectUnauthorized:false,minVersion:'TLSv1.2'});
      const fail = err => { socket.destroy(); ready(err); };
      socket.setTimeout(4000,()=>socket.destroy(new Error('Timeout')));
      socket.once('error',fail);
      socket.once('secureConnect',()=>{
        socket.removeListener('error',fail);
        if (!allowed() || socket.getPeerCertificate().fingerprint256 !== account.fingerprint) return fail(new Error('Host changed'));
        ready(null,socket);
      });
    };
    const credentials = Buffer.from(account.username+':'+account.token).toString('base64');
    const request = https.request({host:'127.0.0.1',port,agent,signal:AbortSignal.timeout(5000),
      path:token?'/api/apps/close':'/api/csrf-token',method:token?'POST':'GET',
      headers:{Authorization:'Basic '+credentials,...(token?{'X-CSRF-Token':token}:{})}},response=>{
      const chunks = [];
      let size = 0;
      response.on('data',chunk=>{
        size += chunk.length;
        if (size>16384) response.destroy(new Error('Response too large'));
        else chunks.push(chunk);
      });
      response.on('error',reject);
      response.on('end',()=>{
        try {
          if (response.statusCode!==200) throw Error();
          resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
        } catch { reject(new Error('Sunshine unavailable')); }
      });
    });
    request.on('error',reject);
    request.end();
  });
}

class RemoteAccess {
  constructor({active,session,confirm,displays,accounts,vpn=tailscale,stream=sunshine,request=sunshineRequest}) {
    Object.assign(this,{active,session,confirm,displays,accounts,vpn,stream,request});
  }
  async read(id) {
    try {
      if (id==='tailscale') return await this.vpn('status');
      const status = await this.stream(this.displays());
      if (status.state!=='connected') return status;
      const [account] = await this.accounts.load().catch(()=>[]);
      return {...status,account};
    } catch { return {state:'unavailable'}; }
  }
  revision(id,row) {
    return stamp([this.session(),id,row.identity,row.account?.id,this.accounts.generation]);
  }
  async snapshot() {
    if (!this.active()) return {status:'hidden'};
    const rows = await Promise.all(['sunshine','tailscale'].map(async id=>{
      const row = await this.read(id);
      const control = row.state==='connected' && (id==='tailscale' || row.account);
      return {id,state:row.state,monitor:row.monitor,revision:control?this.revision(id,row):undefined};
    }));
    return this.active()?{status:'ready',rows}:{status:'hidden'};
  }
  async change({action,id,revision}) {
    const failed = {ok:false,message:'Connection changed or unavailable.'};
    if (this.busy || !this.active() || action!=='disconnect' || !['sunshine','tailscale'].includes(id)) return failed;
    this.busy = true;
    try {
      const before = await this.read(id);
      const current = () => this.active() && before.state==='connected' && this.revision(id,before)===revision;
      if (!current() || (id==='sunshine' && !before.account) || !await this.confirm(id,before.monitor) || !current()) return failed;
      let token;
      if (id==='sunshine') {
        token = (await this.request(before.account.data,null,current)).csrf_token;
        if (typeof token!=='string' || !/^[!-~]{8,256}$/.test(token)) return failed;
      }
      const fresh = await this.read(id);
      if (!current() || fresh.state!=='connected' || this.revision(id,fresh)!==revision) return failed;
      if (id==='tailscale') await this.vpn('disconnect');
      else if ((await this.request(fresh.account.data,token,current)).status!==true) return failed;
      return {ok:true};
    } catch { return failed; }
    finally { this.busy=false; }
  }
}

module.exports={RemoteAccess,sunshineState,sunshineRequest,tailscale};
