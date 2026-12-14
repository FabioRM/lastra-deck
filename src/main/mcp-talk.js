'use strict';

const {randomBytes}=require('node:crypto');
const {recordAgentReview}=require('./action-history');
const {SnapshotRequestError}=require('./mcp-snapshot');
const {audioActionInput}=require('./mcp-audio-actions');

const target={type:'string',pattern:'^input-[0-9a-f]{24}$'};
const {request,idempotencyKey}=audioActionInput.properties;
const commands=['request','renew','release','status'];
const talkInput={type:'object',additionalProperties:false,required:['command'],properties:{
  command:{enum:commands},target,idempotencyKey,request,
}};
const talkOutput={type:'object',additionalProperties:false,required:['request','status'],properties:{request,
  status:{enum:['awaiting_confirmation','approved','opening','talking','closing','confirmed','unconfirmed','cancelled','declined','expired','failed']},
}};
function talkParams(args) {
  const keys=args?.command==='request'?['target','idempotencyKey']:['request'];
  if (!args || !commands.includes(args.command) || Object.keys(args).length!==keys.length+1 ||
      keys.some(key=>typeof args[key]!=='string'|| !new RegExp(talkInput.properties[key].pattern).test(args[key]))) {
    throw new SnapshotRequestError('Choose a muted input alias and a request key, or a talk request ID.');
  }
  return args;
}

class AgentTalk {
  constructor({read,alias,approve,history,canReview,talk,now=()=>performance.now()}) {
    Object.assign(this,{read,alias,approve,history,canReview,talk,now});
    this.records=new Map();
  }
  microphone(owner,alias) {
    try {
      return this.read().inputs.find(row=>row.id && this.alias(owner,'input',row.id)===alias && row.muted===true);
    } catch { return undefined; }
  }
  change(client,params,authorized) {
    const owner=client.id;
    if (!authorized()) throw new SnapshotRequestError('Talk grant changed.');
    this.check();
    const response=entry=>({request:entry.request,status:entry.status});
    if (params.command==='request') {
      for (const [id,row] of this.records) if (row!==this.active && this.now()-row.at>900000) this.records.delete(id);
      const previous=[...this.records.values()].find(item=>item.owner===owner && item.key===params.idempotencyKey);
      if (previous) {
        if (previous.target!==params.target) throw new SnapshotRequestError('Use a new request key for this microphone.');
        return response(previous);
      }
      const mic=this.microphone(owner,params.target);
      const surface=this.canReview();
      if (!mic || !surface || this.active || this.approve.isOpen?.() || this.talk.lease || this.talk.toggling || this.records.size>=32) {
        throw new SnapshotRequestError('Select a muted microphone on an available deck.');
      }
      const entry=this.active={owner,key:params.idempotencyKey,target:params.target,id:mic.id,request:randomBytes(12).toString('hex'),
        authorized,surface,controller:new AbortController(),status:'awaiting_confirmation',at:this.now()};
      this.records.set(entry.request,entry);
      this.timer=setInterval(()=>this.check(),100);
      this.timer.unref();
      void this.review(entry,mic.name).catch(()=>this.finish(entry,'failed'));
      return response(entry);
    }
    const entry=this.records.get(params.request);
    if (!entry || entry.owner!==owner) throw new SnapshotRequestError('Talk request unavailable.');
    if (this.active!==entry || params.command==='status') return response(entry);
    if (params.command==='release') this.stop();
    else if (params.command==='renew') {
      if (entry.status==='approved') {
        // Approval alone never opens the mic. Wait for a new client heartbeat.
        if (this.microphone(owner,entry.target)?.id!==entry.id || this.talk.lease || this.talk.toggling) {
          this.stop();
        } else {
          try {
            this.talk.start(entry,entry.request,entry.id);
            entry.at=this.now();
            entry.status='opening';
          } catch { this.finish(entry,'failed'); }
        }
      } else if (['opening','talking'].includes(entry.status)) {
        this.talk.renew(entry,entry.request);
      }
      this.check();
    }
    return response(entry);
  }
  async review(entry,name) {
    const accepted=await this.approve({caller:entry.owner.slice(0,8),kind:'action',signal:entry.controller.signal,
      operation:'Temporarily unmute a Windows microphone',target:String(name||'Microphone').replace(/[\p{Cc}\p{Cf}]/gu,'').slice(0,100),
      details:[{field:'Push-to-talk',value:'Up to 30 seconds. Mute again after one second without renewal.'}]});
    this.check();
    if (this.active!==entry) return;
    if (!accepted) return this.finish(entry,'declined');
    entry.status='approved';
    entry.at=this.now();
  }
  check() {
    const entry=this.active;
    if (!entry || entry.status==='closing') return;
    if (!entry.authorized() || this.canReview()!==entry.surface) return this.stop();
    const elapsed=this.now()-entry.at;
    if (['awaiting_confirmation','approved'].includes(entry.status)) {
      if (elapsed>=(entry.status==='approved'?1000:30000)) this.finish(entry,'expired');
      return;
    }
    const lease=this.talk.lease;
    if (elapsed>=30000 || lease?.owner!==entry || !['opening','talking'].includes(lease.phase)) return this.stop();
    entry.status=lease.phase;
  }
  stop() {
    const entry=this.active;
    if (!entry || entry.status==='closing') return;
    if (['awaiting_confirmation','approved'].includes(entry.status)) return this.finish(entry,'cancelled');
    entry.status='closing';
    void Promise.resolve(this.talk.cancel(entry)).then(()=>{
      let muted=false;
      try { muted=this.microphone(entry.owner,entry.target)?.id===entry.id; } catch {}
      this.finish(entry,muted?'confirmed':'unconfirmed');
    },()=>this.finish(entry,'unconfirmed'));
  }
  finish(entry,status) {
    if (entry!==this.active) return;
    this.active=null;
    clearInterval(this.timer);
    entry.controller.abort();
    entry.status=status;
    entry.at=this.now();
    entry.updatedAt=Date.now();
    recordAgentReview(this.history,entry,'Reviewed Windows push-to-talk',entry.target);
    delete entry.controller;
    delete entry.id;
    delete entry.surface;
    delete entry.authorized;
  }
}
module.exports={AgentTalk,talkInput,talkOutput,talkParams};
