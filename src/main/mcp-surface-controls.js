'use strict';

const {createHash}=require('node:crypto');
const {AgentActions,AgentActionError,actionParams,actionInput,actionReviewDetails}=require('./mcp-actions');
const {describeLayoutView}=require('./mcp-layout');

function digest(fields) {return createHash('sha256').update(JSON.stringify(fields)).digest('hex').slice(0,32);}
function params(value) {
  const request=actionParams(value);
  if (request.command==='run' && (request.gesture!=='tap' || !/^[a-f0-9]{32}$/.test(request.id))) {
    throw new AgentActionError('Choose a displayed control and its tap gesture.');
  }
  return request;
}
const input={...actionInput,properties:{...actionInput.properties,gesture:{enum:['tap']},id:{type:'string',pattern:'^[a-f0-9]{32}$'}}};

function registered(state) {
  const items=[];
  if (!state) return items;
  const {view,page,revision,sheet,size,activity,app}=state;
  function add(kind,source,control,label,action) {
    const id=digest([activity,view,page,kind,source,control,action]);
    items.push({id,source,control,label,kind,action,
      signature:digest([id,revision,sheet,size,state.largeKeys,state.windowMode,state.session])});
  }
  if (view==='apps' && app && !app.custom) {
    for (const command of app.commands) {
      const action=command.action;
      if (!['launch','open','media'].includes(action?.type) || action.targetApps?.length) continue;
      add('app',app.id,command.id,command.label,action);
    }
  }
  if (view==='keys' && !state.layout.generatedPage && !state.layout.targetUnavailable) {
    const projected=describeLayoutView(state.layout,page,size[1]>size[0],state.largeKeys);
    const visible=new Set(projected.sheets[sheet]?.widgets.map(widget=>widget.id));
    for (const widget of state.layout.widgets) {
      if (!visible.has(widget.id) || widget.type!=='timers' || widget.visibility || widget.stackId || widget.isolation) continue;
      const minutes=widget.settings?.quickMinutes;
      if (Number.isInteger(minutes) && minutes>=1 && minutes<=180) {
        add('widget',widget.id,'countdown',minutes+' min',{type:'start',label:minutes+' min',durationMs:minutes*60000});
      }
      add('widget',widget.id,'stopwatch','Stopwatch',{type:'start',kind:'stopwatch',label:'Stopwatch'});
    }
  }
  return items;
}

class SurfaceControls {
  constructor({context,execute,approve,history}) {
    this.context=context;
    this.execute=execute;
    this.runner=new AgentActions({prepare:request=>this.prepare(request),approve,history});
  }
  read() {
    const state=this.context();
    if (!state) return {status:'unavailable',items:[]};
    return {status:'ready',page:state.page,revision:state.revision,view:state.view,sheet:state.sheet,
      items:registered(state).map(({id,source,control,label,kind})=>({id,source,control,label,kind,gesture:'tap'}))};
  }
  prepare({id,page,revision,gesture}) {
    const state=this.context();
    const item=registered(state).find(row=>row.id===id);
    if (!item || state.page!==page || state.revision!==revision || gesture!=='tap') throw new AgentActionError('Refresh the active controls.');
    const {owner,profile}=state;
    const isCurrent=()=>{
      const next=this.context();
      return !!next && owner===next.owner && profile===next.profile &&
        registered(next).some(row=>row.signature===item.signature);
    };
    return {
      activity:state.activity,auditTarget:item.kind+'/'+item.control,
      target:[item.source,item.label].join(' · '),operation:'Run displayed control',
      details:item.kind==='app'?actionReviewDetails(item.action):[{field:'Start a timer',value:item.action}],
      isCurrent,execute:(allowed,progress)=>this.execute(item,state,allowed,progress),
    };
  }
}
module.exports={SurfaceControls,registered,params,input};
