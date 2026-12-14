'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {writeAtomic} = require('./write-atomic');
const {collectFrames,presentMonPath} = require('./stats-windows');

const LIMIT = 1000000;
const metrics = ['fps','low','cpu','gpu'];
const peak = (old,value) => Number.isFinite(value) && value >= -40 && value < 200 ? Math.max(value,old ?? -40) : old;
const round = value => Math.round(value * 10) / 10;

// Quantize the histogram to tenths of a millisecond. Keep the actual time
// totals for each bucket so long sessions do not retain all their frame times.
function summarize(session) {
  let left = Math.ceil(session.count / 100), slow = 0;
  for (const [,bucket] of [...session.histogram].sort((a,b)=>b[0]-a[0])) {
    if (!left) break;
    const take = Math.min(left,bucket.count);
    slow += take * bucket.total / bucket.count;
    left -= take;
  }
  return {fps:session.total ? round(session.count * 1000 / session.total) : null,
    low:slow ? round(Math.ceil(session.count / 100) * 1000 / slow) : null};
}

function history(file) {
  try {
    if (fs.statSync(file).size > 512000) return [];
    const {version,sessions} = JSON.parse(fs.readFileSync(file,'utf8'));
    if (version !== 1 || !Array.isArray(sessions)) return [];
    return sessions.slice(0,240).filter(row => row && typeof row.app === 'string' &&
      /^[^\\/:*?"<>|\p{Cc}]{1,120}\.exe$/iu.test(row.app) &&
      Number.isSafeInteger(row.end) && row.end > 0 && row.end < 8640000000000000 &&
      Number.isSafeInteger(row.seconds) && row.seconds >= 0 &&
      metrics.every(id => row[id] === null || Number.isFinite(row[id])))
      .map(({app,end,seconds,fps,low,cpu,gpu})=>({app,end,seconds,fps,low,cpu,gpu}));
  } catch { return []; }
}

class GameSessions {
  constructor(directory, {rules,now=Date.now,read=collectFrames,executable=presentMonPath(),log=()=>{}}) {
    this.file=path.join(directory,'game-sessions.json');
    this.csvDir=path.join(directory,'Frame times');
    this.rules=rules.filter(rule=>rule.kind==='game' && rule.recapMinutes!==undefined);
    this.now=now;
    this.read=read;
    this.executable=executable;
    this.log=log;
    this.rows=this.rules.length ? history(this.file) : [];
    this.hasCsv=Boolean(this.rules.length && fs.existsSync(this.csvDir));
    this.error=false;
  }

  // Stats and game tracking can share a single three-second PresentMon sample.
  sample(exe,pid,{signal}={}) {
    if (signal?.aborted) return null;
    if (this.pending) return this.pending.pid===pid ? this.pending.job : null;
    const job=Promise.resolve().then(()=>this.read(exe,pid)).finally(()=>{ this.pending=null; });
    this.pending={pid,job};
    return job;
  }

  observe(windows,temperatures) {
    if (!this.rules.length) return;
    const at=this.now();
    const found=this.rules.map(rule=>{
      const ids=new Set(windows.filter(row=>row.executable===rule.app.toLowerCase()).map(row=>row.pid));
      return ids.size===1 ? {rule,pid:[...ids][0]} : null;
    }).filter(row=>Number.isSafeInteger(row?.pid) && row.pid>0);
    const match=found.find(item=>this.active?.pid===item.pid && this.active?.rule===item.rule) ?? found[0];
    if (this.active && (match?.pid!==this.active.pid || match?.rule!==this.active.rule)) this.stop();
    if (!match) return;
    const session=this.active ??= {...match,start:at,count:0,total:0,histogram:new Map(),cpu:null,gpu:null};
    if (temperatures && at-temperatures.hardwareAt >= 0 && at-temperatures.hardwareAt < 15000) {
      session.cpu=peak(session.cpu,temperatures.cpuTemp);
      session.gpu=peak(session.gpu,temperatures.gpuTemp);
    }
    if (!this.executable || session.waiting || this.pending && this.pending.pid!==session.pid) return;
    session.waiting=true;
    const csv=session.csv;
    return this.sample(this.executable,session.pid).then(async sample=>{
      if (this.active!==session) return;
      const times=sample?.times?.filter(ms=>Number.isFinite(ms) && ms>0 && ms<=60000) ?? [];
      session.unavailable=!times.length;
      for (const ms of times) {
        const bin=Math.min(100000,Math.round(ms*10));
        const bucket=session.histogram.get(bin) ?? {count:0,total:0};
        bucket.count++;
        bucket.total+=ms;
        session.histogram.set(bin,bucket);
        session.total+=ms;
        session.count++;
      }
      if (!csv || csv!==session.csv || !times.length) return;
      const batch=times.slice(0,LIMIT-csv.count);
      const lines=batch.map(ms=>at+','+(++csv.count)+','+ms+'\r\n').join('');
      try {
        await fs.promises.appendFile(csv.file,lines);
        if (csv.count===LIMIT && session.csv===csv) session.csv=null;
      } catch {
        if (session.csv===csv) session.csv=null;
        this.error=true;
      }
    }).catch(()=>{session.unavailable=true;}).finally(()=>{session.waiting=false;});
  }

  recording(start) {
    const session=this.active;
    if (!session || !this.executable || Boolean(session.csv)===start) return false;
    if (!start) { session.csv=null; return true; }
    try {
      fs.mkdirSync(this.csvDir,{recursive:true});
      const file=path.join(this.csvDir,'Lastra-'+this.now()+'-'+randomUUID()+'.csv');
      fs.writeFileSync(file,'SampleStartUnixMs,Frame,MsBetweenPresents\r\n',{flag:'wx'});
      session.csv={file,count:0};
      this.hasCsv=true;
      this.error=false;
      return true;
    } catch { this.error=true; return false; }
  }

  stop() {
    const session=this.active;
    if (!session) return;
    this.active=null;
    const end=this.now();
    const seconds=Math.floor((end-session.start)/1000);
    if (seconds<session.rule.recapMinutes*60) return;
    const app=session.rule.app.toLowerCase();
    const row={app,end,seconds,cpu:session.cpu,gpu:session.gpu,...summarize(session)};
    let same=0;
    this.rows=[row,...this.rows.filter(item=>item.app!==app || ++same<10)].slice(0,240);
    try { writeAtomic(this.file,JSON.stringify({version:1,sessions:this.rows})+'\n'); }
    catch { this.error=true; this.log('Game history could not be saved.'); }
  }

  clearHistory() {
    if (!this.rules.length) return false;
    try {
      writeAtomic(this.file,JSON.stringify({version:1,sessions:[]})+'\n');
      this.rows=[];
      this.error=false;
      return true;
    } catch { this.error=true; return false; }
  }

  snapshot() {
    if (!this.rules.length) return null;
    const rows=this.rows.filter(row=>this.rules.some(rule=>rule.app.toLowerCase()===row.app));
    return {hasCsv:this.hasCsv,running:this.active?.rule.app,configured:Boolean(this.executable),unavailable:Boolean(this.active?.unavailable),
      recording:Boolean(this.active?.csv),error:this.error,rows};
  }
}

module.exports={GameSessions,summarize};
