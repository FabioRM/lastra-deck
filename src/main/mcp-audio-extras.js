'use strict';

const {AgentAudioActions,audioActionInput}=require('./mcp-audio-actions');
const {SnapshotRequestError}=require('./mcp-snapshot');

const {request,idempotencyKey}=audioActionInput.properties;
const flag={type:'boolean'};
const alias=prefix=>({type:'string',pattern:'^'+prefix+'-[a-f0-9]{24}$'});
const choice=values=>({type:'string',enum:values});
const strict=(properties,required=['command'])=>({type:'object',properties,additionalProperties:false,required});

function parameters(prefix,field,before,desired) {
  const target=alias(prefix);
  const input=strict({command:choice(['request','cancel','status']),target,before,[field]:desired,request,idempotencyKey});
  function params(args) {
    if (!args || typeof args!=='object' || Array.isArray(args)) throw new SnapshotRequestError('Invalid audio request.');
    const keys=args.command==='request'?['command','target','before',field,'idempotencyKey']:['command','request'];
    if (Object.keys(args).length!==keys.length || keys.some(name=>{
      const rule=input.properties[name],value=args[name];
      return !Object.hasOwn(args,name) || typeof value!==rule.type || (rule.enum && !rule.enum.includes(value)) ||
        (rule.pattern && !new RegExp(rule.pattern).test(value));
    })) throw new SnapshotRequestError('Check the current audio target, desired state and request key.');
    return args;
  }
  return {input,params};
}

const pin=parameters('app','pinned',flag,flag);
class AgentMixerPins extends AgentAudioActions {
  constructor(options) {super({...options,property:'pinned'});}
  endpoint(rows,owner,target) {
    const row=rows?.find(app=>this.alias(owner,'app',app.id)===target);
    if (!row || (!row.canPin && !row.pinned) || typeof row.name!=='string') return;
    return {device:'app',id:row.id,value:row.pinned===true,context:JSON.stringify([row.online,row.canPin]),
      label:row.name.replace(/[\p{Cc}\p{Cf}]/gu,'').trim().slice(0,100)||'Windows mixer app'};
  }
  reviewDetails(endpoint,desired) {
    return [{field:'Persistent mixer pin',value:{current:endpoint.value?'Pinned':'Unpinned',requested:desired?'Pinned':'Unpinned'}}];
  }
}

const callNames={teams:'Microsoft Teams',zoom:'Zoom',meet:'Google Meet'};
const meeting=parameters('meeting','control',alias('call-rev'),choice(['mute','camera-off']));
const contextOutput=strict({status:choice(['active','unavailable']),application:choice(Object.keys(callNames)),
  target:alias('meeting'),before:alias('call-rev'),muted:flag,camera:flag,
  controls:{type:'array',items:choice(['mute','camera-off'])}},['status']);
class AgentMeeting extends AgentAudioActions {
  constructor({active,...options}) {
    super({...options,property:'control',read:()=>active()?.agentState(),write:async(_device,control,id,_before,endpoint,current)=>{
      const service=active();
      if (!current() || !service || service.agentState()?.id!==id) throw Error('Call changed');
      if (!await service.reduceExposure(endpoint.context,control,current)) throw Error('Meeting control unavailable');
    }});
  }
  describe(snapshot,owner) {
    if (!snapshot) return {status:'unavailable'};
    const {app,id,muted,camera}=snapshot;
    const target=this.alias(owner,'meeting',id);
    const before=this.alias(owner,'call-rev',JSON.stringify([id,muted,camera]));
    return {status:'active',target,before,application:app,muted,...(typeof camera==='boolean'?{camera}:{}),
      controls:[...(muted?[]:['mute']),...(camera===true?['camera-off']:[])]};
  }
  context(owner) { return this.describe(this.fresh(),owner); }
  endpoint(snapshot,owner,target) {
    const data=this.describe(snapshot,owner);
    if (data.status!=='active' || target!==data.target) return;
    return {device:'meeting',id:snapshot.id,label:callNames[snapshot.app],value:data.before,
      context:snapshot.id,muted:snapshot.muted,camera:snapshot.camera,controls:data.controls};
  }
  accepts(endpoint,desired) { return endpoint.controls.includes(desired); }
  confirmed(endpoint,desired) {return desired==='mute'?endpoint.muted===true:endpoint.camera===false;}
  reviewDetails(endpoint,desired) {
    return [{field:'Active call',value:endpoint.label},{field:'Requested action',
      value:desired==='mute'?'Mute meeting microphone':'Turn off meeting camera'}];
  }
}

module.exports={AgentMixerPins,AgentMeeting,pin,meeting,contextOutput};
