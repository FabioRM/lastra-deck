'use strict';

const {createHmac,randomBytes}=require('node:crypto');
const {recordAgentReview}=require('./action-history');
const {SnapshotRequestError}=require('./mcp-snapshot');
function specs(sources,actions) {
  const id={type:'string',pattern:'^[0-9a-f]{24}$'};
  const source={enum:sources};
  const viewSpec={
    inputSchema:{type:'object',additionalProperties:false,required:['source'],properties:{source,target:id,offset:{type:'integer',minimum:0,maximum:1000}}},
    outputSchema:{type:'object',required:['source','status'],properties:{source,status:{type:'string'},items:{type:'array',items:{type:'object'}}}},
    parameters(args) {
      check(args && sources.includes(args.source) && Object.keys(args).every(key=>['source','target','offset'].includes(key)) &&
        (args.offset===undefined || Number.isInteger(args.offset) && args.offset>=0 && args.offset<=1000) &&
        (args.target===undefined || (args.source==='docker' && validId(args.target))));
      return args;
    },
  };
  const validId=value=>typeof value==='string' && /^[0-9a-f]{24}$/.test(value);
  const actionSpec={
    inputSchema:{type:'object',additionalProperties:false,required:['command'],properties:{
      command:{enum:['request','status','cancel']},request:id,source,target:id,action:{enum:actions},
      idempotencyKey:{type:'string',pattern:'^[a-zA-Z0-9_-]{8,64}$'},
    }},
    outputSchema:{type:'object',required:['request','status'],properties:{request:id,status:{type:'string'},text:{type:'string'}}},
    parameters(args) {
      check(args && typeof args==='object');
      if (args.command==='request') check(sources.includes(args.source) && validId(args.target) && actions.includes(args.action) &&
        Object.keys(args).length===5 && typeof args.idempotencyKey==='string' && /^[a-zA-Z0-9_-]{8,64}$/.test(args.idempotencyKey));
      else check(['status','cancel'].includes(args.command) && validId(args.request) && Object.keys(args).length===2);
      return args;
    },
  };
  return {viewSpec,actionSpec};
}
function check(ok) { if (!ok) throw new SnapshotRequestError('Check the target, client grant and current activity.'); }

function excerpt(value) {
  check(typeof value==='string' && value.length);
  return value.slice(-4096).replace(/\x1b\[[0-9;]*m/g,'').replace(/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ')
    .replace(/\b(?:bearer\s+\S+|(?:gh[pousr]_|github_pat_|sk-)[a-z0-9_-]+)/gi,'[redacted]')
    .replace(/\b(password|secret|token|key|authorization|cookie)\s*[:=]\s*[^\r\n]*/gi,'$1=[redacted]').slice(-4096);
}

class ReviewedViews {
  constructor({providers,approve,history,canReview,now=Date.now}) {
    Object.assign(this,{providers,approve,history,canReview,now});
    this.secret=randomBytes(32);
    this.requests=new Map();
  }
  alias(client,source,identity) {
    return createHmac('sha256',this.secret).update(JSON.stringify([client.id,client.profile,source,identity])).digest('hex').slice(0,24);
  }
  async read(args,client,authorized) {
    const {rows,...result}=await this.inspect(args,client,authorized);
    const offset=args.offset??0;
    const items=result.items.slice(offset,24+offset);
    return {...result,items,...(offset+items.length<result.items.length?{nextOffset:offset+items.length}:{})};
  }
  checkPending() {
    const item=this.pending;
    if (!item) return;
    if (this.now()>=item.deadline) this.finish(item,'expired');
    else if (!item.authorized() || this.canReview()!==item.surface) this.finish(item,'cancelled');
  }
  finish(item,status) {
    if (this.pending!==item) return;
    this.pending=null;
    clearTimeout(item.timer);
    item.controller.abort();
    Object.assign(item,{status,authorized:null,surface:null,text:null});
    recordAgentReview(this.history,{owner:item.owner,status,updatedAt:this.now()},this.audit,item.source,
      ['accepted','confirmed','delivered'].includes(status));
  }
  change(args,client,authorized) {
    this.checkPending();
    check(authorized() && !client.project);
    const report=item=>({request:item.request,status:item.status});
    if (args.command!=='request') {
      const item=this.requests.get(args.request);
      check(item && item.owner===client.id);
      if (args.command==='cancel' && item.status!=='applying') this.finish(item,'cancelled');
      if (item.status==='approved') {
        const text=item.text;
        this.finish(item,'delivered');
        return {...report(item),text};
      }
      return report(item);
    }
    for (const item of this.requests.values()) if (item.owner===client.id && item.key===args.idempotencyKey) {
      check(item.source===args.source && item.target===args.target && item.action===args.action && item.positionMs===args.positionMs);
      return report(item);
    }
    const surface=this.canReview();
    check(surface && !this.pending && !this.approve.isOpen?.());
    const item={owner:client.id,key:args.idempotencyKey,request:randomBytes(12).toString('hex'),
      target:args.target,source:args.source,action:args.action,positionMs:args.positionMs,authorized,surface,deadline:this.now()+60000,
      controller:new AbortController(),status:'checking'};
    this.requests.set(item.request,item);
    if (this.requests.size>128) this.requests.delete(this.requests.keys().next().value);
    this.pending=item;
    item.timer=setTimeout(()=>this.finish(item,'expired'),60000).unref();
    void this.execute(item,client).catch(()=>this.finish(item,'unconfirmed'));
    return report(item);
  }
  async execute(item,client) {
    const current=()=>{ this.checkPending(); return this.pending===item; };
    const {source,target,action,authorized}=item;

    const resolve=async()=>{
      const {rows}=await this.inspect({source},client,authorized);
      const row=rows.find(entry=>entry.target===target);
      check(current() && row?.actions.includes(action));
      if (action==='seek') check(item.positionMs<row.duration);
      return row;
    };
    const row=await resolve();
    const details=[{field:'Reviewed target',value:row.review}];
    if (action==='seek') details.push({field:'Position in milliseconds',value:item.positionMs});
    if (action==='output') {
      const value=await this.output(source,row);
      if (!current()) return;
      item.text=excerpt(value);
      details.push({field:'Share these lines once with this agent',value:item.text});
    }
    if (!current()) return;
    item.status='awaiting_confirmation';
    const ok=await this.approve({kind:'action',signal:item.controller.signal,caller:item.owner.slice(0,8),target:source,
      operation:action==='output'?'Send this output to the agent':this.operation,details:[{field:'Action',value:action},...details]});
    if (!current()) return;
    if (ok!==true) return this.finish(item,'declined');
    const fresh=await resolve();
    if (!current()) return;
    if (action==='output') { item.status='approved';return; }
    item.status='applying';
    const result=await this.apply(source,fresh,action,current,item);
    if (current()) this.finish(item,result?.confirmed?'confirmed':result?.ok?'accepted':'unconfirmed');
  }
}

module.exports={ReviewedViews,specs,check};
