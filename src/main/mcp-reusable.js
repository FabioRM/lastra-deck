'use strict';

const {createHash,randomBytes}=require('node:crypto');
const {recordAgentReview}=require('./action-history');
const {normalizeSnippets}=require('./snippet-library');
const {snippetDraft}=require('../shared/snippets');
const {SnapshotRequestError}=require('./mcp-snapshot');

const string={type:'string'};
const fields={
  template:{type:'string',minLength:1,maxLength:6000},
  kind:{enum:['prompt','text','reply']},
  values:{type:'object',additionalProperties:{type:'string',maxLength:500},maxProperties:8},
};
const input={type:'object',additionalProperties:false,required:['template'],properties:fields};
const output={type:'object',required:['kind','fields','missing','text','digest'],properties:{
  kind:fields.kind,fields:{type:'array',items:string},missing:{type:'array',items:string},text:string,digest:string,
}};
function ensure(ok) {
  if (!ok) throw new SnapshotRequestError('Check the text, variables and preview digest.');
}
function preview(args) {
  ensure(args && typeof args==='object' && Object.keys(args).every(key=>Object.hasOwn(fields,key)));
  const {template,kind='text',values={}}=args;
  let entry;
  try { [entry]=normalizeSnippets({version:1,snippets:[{id:'sample',name:'Sample',text:template,kind}]}); }
  catch { throw new SnapshotRequestError('Supply one valid snippet or prompt template.'); }
  ensure(values && typeof values==='object' && !Array.isArray(values) &&
    Object.keys(values).every(key=>entry.fields.includes(key)));
  const {text,missing}=snippetDraft(template,values);
  ensure(text.length<=6000 && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(text));
  return {kind,fields:entry.fields,missing,text,digest:createHash('sha256').update(kind+'\0'+text).digest('hex')};
}

function reviewSpec(pin) {
  const request={type:'string',pattern:'^[a-f0-9]{24}$'};
  const supplied=pin?{}:{...fields,digest:{type:'string',pattern:'^[a-f0-9]{64}$'}};
  const inputSchema={type:'object',additionalProperties:false,required:['command'],properties:{
    command:{enum:['request','status','cancel']},request,...supplied,
  }};
  const outputSchema={type:'object',additionalProperties:false,required:['status','request'],properties:{
    request,status:{enum:['awaiting_confirmation','declined','cancelled','expired','failed','copied','approved','delivered']},
    ...(pin?{text:string}:{}),
  }};
  function parameters(args) {
    ensure(args && typeof args==='object' && !Array.isArray(args));
    const {command,request,digest,...data}=args;
    if (['status','cancel'].includes(command)) {
      ensure(Object.keys(args).length===2 && typeof request==='string' && /^[a-f0-9]{24}$/.test(request));
      return {command,request};
    }
    ensure(command==='request' && !Object.hasOwn(args,'request'));
    if (pin) { ensure(Object.keys(args).length===1);return {command}; }
    const result=preview(data);
    ensure(!result.missing.length && result.digest===digest);
    return {command,text:result.text};
  }
  return {inputSchema,outputSchema,parameters};
}

class AgentReusable {
  constructor({approve,history,canReview,selected,copy,now=Date.now}) {
    Object.assign(this,{approve,history,canReview,selected,copy,now});
    this.requests=new Map();
  }
  valid(entry) {
    return entry.authorized() && this.canReview()===entry.surface &&
      (!entry.pin || this.selected()?.token===entry.token);
  }
  checkPending() {
    const item=this.pending;
    if (!item) return;
    if (this.now()>=item.deadline) this.finish(item,'expired');
    else if (!this.valid(item)) this.finish(item,'cancelled');
  }
  finish(item,status) {
    if (this.pending!==item) return;
    this.pending=null;
    clearTimeout(item.timer);
    item.controller.abort();
    Object.assign(item,{status,authorized:null,surface:null,token:null});
    recordAgentReview(this.history,{owner:item.owner,status,updatedAt:this.now()},
      item.pin?'Share a selected clipboard pin':'Copy reviewed text','Windows clipboard',['copied','delivered'].includes(status));
  }
  change(pin,params,client,authorized) {
    this.checkPending();
    const unavailable=()=>new SnapshotRequestError('The selected text or review is unavailable.');
    if (!authorized()) throw unavailable();
    const report=item=>({status:item.status,request:item.request});
    if (params.command!=='request') {
      const item=this.requests.get(params.request);
      if (!item || item.owner!==client.id || pin!==item.pin) throw unavailable();
      if (params.command==='cancel') this.finish(item,'cancelled');
      if (item.status==='approved') {
        const selected=this.selected();
        if (!selected || !this.valid(item)) this.finish(item,'cancelled');
        else {
          this.finish(item,'delivered');
          return {...report(item),text:selected.text};
        }
      }
      return report(item);
    }
    const surface=this.canReview();
    if (!surface || this.pending || this.approve.isOpen?.()) throw unavailable();
    const selected=pin?this.selected():null;
    if (pin && !selected) throw unavailable();
    const item={pin,surface,authorized,owner:client.id,request:randomBytes(12).toString('hex'),token:selected?.token,
      status:'awaiting_confirmation',controller:new AbortController(),deadline:this.now()+60000};
    this.pending=item;
    this.requests.set(item.request,item);
    if (this.requests.size>32) this.requests.delete(this.requests.keys().next().value);
    item.timer=setTimeout(()=>this.finish(item,'expired'),60000).unref();
    void this.review(item,pin?selected.text:params.text).catch(()=>this.finish(item,'failed'));
    return report(item);
  }
  async review(item,text) {
    const accepted=await this.approve({kind:'action',signal:item.controller.signal,caller:item.owner.slice(0,8),
      target:'Windows clipboard',operation:item.pin?'Share this selected pin with the agent':'Replace clipboard with reviewed text',
      details:[{field:item.pin?'Send once to the requesting agent':'Copy only, no paste',value:text}]});
    this.checkPending();
    if (this.pending!==item) return;
    if (accepted!==true) return this.finish(item,'declined');
    if (item.pin) item.status='approved';
    else {
      this.copy(text);
      this.finish(item,'copied');
    }
  }
}

module.exports={AgentReusable,input,output,preview,copySpec:reviewSpec(false),pinSpec:reviewSpec(true)};
