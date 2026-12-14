'use strict';

const fs=require('node:fs');
const {createHash,randomUUID}=require('node:crypto');
const {connect,solid}=require('./openrgb');
const {writeAtomic}=require('./write-atomic');

const hash=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex');
const keys=['cpu','timer','alert','album'];
function check(ok) { if (!ok) throw Error('Check lighting settings and devices.'); }
function target(value) {
  check(value && Array.isArray(value.devices) && value.devices.length && value.devices.length<=12 &&
    value.devices.every(id=>typeof id==='string' && /^[a-f0-9]{20}$/.test(id)) &&
    typeof value.color==='string' && /^#[\da-f]{6}$/i.test(value.color));
  return {devices:[...new Set(value.devices)],color:value.color};
}
function settings(raw) {
  const {port=6742,presets=[],effects={}}=raw;
  check(raw.version===1 && Number.isInteger(port) && port>=1024 && port<=65535 &&
    Array.isArray(presets) && presets.length<=24 && effects && Object.keys(effects).every(key=>keys.includes(key)));
  const rules={};
  for (const [key,item] of Object.entries(effects)) {
    const {enabled=false,seconds=5,temperature=80}=item;
    check(typeof enabled==='boolean' && Number.isInteger(seconds) && seconds>=1 && seconds<=120 &&
      Number.isInteger(temperature) && temperature>=35 && temperature<=110);
    rules[key]={...target(item),enabled,seconds,temperature};
  }
  const names=new Set();
  const scenes=presets.map(item=>{
    const {name,workspace,audio}=item;
    check(typeof name==='string' && name.trim() && name.length<=48 && !names.has(name));
    names.add(name);
    if (workspace!==undefined) check(typeof workspace==='string' && /^[a-z0-9][a-z0-9_-]{0,39}$/.test(workspace));
    if (audio!==undefined) check(['main','work','meeting','streaming','gaming'].includes(audio));
    return {name,...target(item),workspace,audio};
  });
  return {port,presets:scenes,effects:rules};
}

function selected(rule,devices) {
  return rule.devices.map(id=>{
    const matches=devices.filter(item=>item.id===id);
    check(matches.length===1 && matches[0].direct);
    return matches[0];
  });
}

class DeskLighting {
  constructor(file,{allowed,gaming,workspaces,audio,openConfig,transport=connect,now=Date.now}) {
    Object.assign(this,{file,allowed,gaming,workspaces,audio,openConfig,transport,now});
    this.generation=0;
    this.inventory=[];
    this.overrides=[];
    this.queue=Promise.resolve();
  }
  read() {
    if (!fs.existsSync(this.file)) return settings({version:1});
    check(fs.statSync(this.file).size<=65536);
    return settings(JSON.parse(fs.readFileSync(this.file,'utf8').replace(/^\uFEFF/,'')));
  }
  serialize(job) {
    const next=this.queue.then(job,job);
    this.queue=next.catch(()=>{});
    return next;
  }
  snapshot() {
    try {
      const config=this.read();
      const names=rule=>rule.devices.map(id=>(this.port===config.port && this.inventory.find(item=>item.id===id)?.name)||id);
      return {enabled:Boolean(this.armed),port:config.port,revision:hash(config),status:this.error?'failed':this.gaming()?'paused':'ready',
        devices:this.port===config.port?this.inventory:[],active:this.active,
        presets:config.presets.map(rule=>({...rule,devices:names(rule)})),
        effects:Object.entries(config.effects).map(([id,rule])=>({id,...rule,devices:names(rule)}))};
    } catch {return {status:'invalid',enabled:Boolean(this.armed)};}
  }
  async restore() {
    clearTimeout(this.timer);
    this.active=undefined;
    const pending=this.overrides.splice(0);
    if (!pending.length) return;
    try {
      await this.transport(pending[0].port,async client=>{
        for (const item of pending) {
          // write() compares the current device identity, mode and colors before restoring.
          try {await client.write(item.applied,item.before,()=>true);}
          catch {this.error=true;}
        }
      });
    } catch {this.error=true;}
  }
  cancel(disarm=true) {
    this.generation++;
    if (disarm) this.armed=null;
    this.review=null;
    return this.serialize(()=>this.restore());
  }
  observe(key,value=true) {
    const rule=this.armed?.effects[key];
    if (!rule?.enabled) return;
    if (key==='cpu') {
      if (!Number.isFinite(value)) return;
      if (value<rule.temperature-2) this.hot=false;
      if (value<rule.temperature || this.hot) return;
      this.hot=true;
    }
    if (!value || this.gaming() || !this.allowed() || this.busy || this.active || this.scheduled) return;
    const generation=this.generation,config=this.armed;
    const valid=()=>generation===this.generation && this.allowed() && !this.gaming();
    this.scheduled=true;
    void this.serialize(async()=>{
      if (!valid()) return;
      check(hash(this.read())===hash(config));
      await this.transport(config.port,async client=>{
        const devices=selected(rule,await client.list());
        for (const device of devices) {
          const colors=solid(device.colors.length,rule.color);
          const applied=await client.write(device,colors,valid);
          this.overrides.push({port:config.port,before:device.colors,applied});
        }
      });
      if (!valid()) return this.restore();
      this.active=key;
      this.timer=setTimeout(()=>void this.serialize(()=>this.restore()),rule.seconds*1000);
      this.timer.unref();
    }).catch(()=>{this.error=true;void this.cancel();}).finally(()=>{this.scheduled=false;});
  }
  gameChanged() {
    if ((this.scheduled || this.active || this.review) && this.gaming()) void this.cancel(false);
  }
  observeAlbum(sample) {
    if (!this.armed?.effects.album?.enabled || !sample?.artwork || !sample.trackId || sample.trackId===this.track) return;
    this.track=sample.trackId;
    this.observe('album');
  }
  plan(config,name,color) {
    const rule=config.presets.find(item=>item.name===name);
    check(rule);
    const audio=rule.audio?this.audio.snapshot().presets.find(item=>item.id===rule.audio):null;
    const workspace=rule.workspace?this.workspaces.entries().find(entry=>entry.id===rule.workspace):null;
    check((!rule.audio || audio?.token) && (!rule.workspace || workspace));
    if (color!==undefined) check(typeof color==='string' && /^#[a-f0-9]{6}$/i.test(color));
    return {rule:{...rule,color:color??rule.color},audio,workspace};
  }
  async change(command, stillAllowed = () => true) {
    const {action,name,revision}=command;
    if (action==='disable') {await this.cancel();return {ok:true};}
    if (!this.allowed() || this.busy) return {ok:false};
    if (action==='configure') {
      if (!fs.existsSync(this.file)) writeAtomic(this.file,JSON.stringify({version:1,port:6742,presets:[],effects:{}},null,2));
      return this.openConfig(this.file);
    }
    this.busy=true;
    try {
      const config=this.read();
      check(hash(config)===revision);
      const review=this.review;
      this.review=null;
      const generation=this.generation;
      const valid=()=>stillAllowed() && generation===this.generation && this.allowed() && !this.gaming() && hash(this.read())===revision;
      this.error=false;
      await this.serialize(()=>this.restore());
      check(valid());
      if (action==='toggle') {
        check(keys.includes(name) && config.effects[name]);
        this.armed=null;
        const raw=JSON.parse(fs.readFileSync(this.file,'utf8').replace(/^\uFEFF/,''));
        check(hash(settings(raw))===revision);
        raw.effects[name].enabled=!config.effects[name].enabled;
        writeAtomic(this.file,JSON.stringify(raw,null,2)+'\n');
        return {ok:true};
      }
      if (action==='scan' || action==='enable' || action==='review') {
        const devices=await this.transport(config.port,client=>client.list());
        check(valid());
        this.inventory=devices.map(({id,name,direct})=>({id,name,direct}));
        this.port=config.port;
        if (action==='enable') {
          const rules=Object.values(config.effects).filter(rule=>rule.enabled);
          check(rules.length);
          for (const rule of rules) selected(rule,devices);
          this.hot=false;
          this.armed=config;
        }
        if (action==='review') {
          const plan=this.plan(config,name,command.color);
          const chosen=selected(plan.rule,devices);
          const token=randomUUID();
          this.review={token,revision,at:this.now(),plan:hash(plan),chosen:hash(chosen)};
          return {ok:true,token,devices:chosen.map(item=>item.name),workspace:plan.workspace?.name,
            apps:plan.workspace?.apps?.map(app=>app.name),channels:plan.audio?.channels};
        }
        return {ok:true};
      }
      check(action==='apply' && review && review.revision===revision && review.token===command.token &&
        this.now()-review.at>=0 && this.now()-review.at<=15000);
      const plan=this.plan(config,name,command.color);
      check(review.plan===hash(plan));
      await this.transport(config.port,async client=>{
        const devices=selected(plan.rule,await client.list());
        check(hash(devices)===review.chosen);
        for (const device of devices) await client.write(device,solid(device.colors.length,plan.rule.color),valid);
      });
      if (plan.audio) {
        check(valid());
        check((await this.audio.change({action:'apply',preset:plan.audio.id,token:plan.audio.token},valid)).ok);
      }
      if (plan.workspace) {
        check(valid() && hash(this.workspaces.entries().find(entry=>entry.id===plan.rule.workspace))===hash(plan.workspace));
        check((await this.workspaces.apply(plan.workspace.id)).ok);
      }
      return {ok:true};
    } catch {this.error=true;return {ok:false};}
    finally {this.busy=false;}
  }
}

module.exports={DeskLighting,settings};
