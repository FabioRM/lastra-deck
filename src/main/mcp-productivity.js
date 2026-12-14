'use strict';

const {ReviewedViews,specs,check}=require('./mcp-reviewed-views');
const {publicName}=require('./mcp-projects');
const sources=['projects','chatgpt','claude','web-embeds','browser-tabs','agenda','timers','notes','snippets','notifications'];
const actions=['open','switch','join','output','pause','resume','restart'];
const label=value=>publicName(value,true).name??'—';

function rowsFor(source,state,provider) {
  switch (source) {
    case 'projects':return state.projects.flatMap(project=>project.actions.filter(action=>action!=='terminal').map(action=>{
      const command={action,id:project.id,revision:project.revision};
      const current=provider.target(command);
      const target=action==='documentation'?current.docsLink??current.docsFile:current[action];
      return {display:{name:label(project.name),kind:action},identity:[command,target],
        review:{project:project.name,action,target},command,actions:['open']};
    }));
    case 'chatgpt':
    case 'claude':return state.links.map(link=>({display:{name:label(link.name)},identity:link,
      review:{name:link.name,url:link.url},command:{action:'open-link',id:link.id},actions:['open']}));
    case 'web-embeds':return state.entries.map(entry=>({display:{name:label(entry.name),kind:entry.kind},
      identity:entry,review:{name:entry.name,url:entry.url},command:{action:'embed',id:entry.id},actions:['open']}));
    case 'browser-tabs':return state.tabs.map(tab=>({display:{name:label(tab.origin),active:tab.active,pinned:tab.pinned},
      identity:[state.revision,tab.id,tab.origin],review:{title:tab.title,origin:tab.origin},
      command:{id:tab.id,revision:state.revision},actions:['switch','open']}));
    case 'agenda': {
      const event=state.event;
      return event?[{display:{kind:'event',startAt:event.startAt,endAt:event.endAt,active:event.active},
        identity:event,review:{event:event.title,start:new Date(event.startAt).toISOString()},
        command:{type:'join',token:event.join},text:event.title,actions:event.join?['join','output']:['output']}]:[];
    }
    case 'timers':return state.timers.map(timer=>({display:{name:label(timer.label),kind:timer.kind,status:timer.status},
      identity:[state.revision,timer],review:{timer:timer.label,kind:timer.kind,status:timer.status,durationMs:timer.durationMs},
      command:{id:timer.id},actions:[...(timer.status==='running'?['pause']:timer.status==='paused'?['resume']:[]),'restart']}));
    case 'notes':return state.document.notes.filter(item=>item.body).map((note,i)=>({
      display:{kind:'note',number:i+1},identity:[state.revision,note.id],review:{note:note.title},text:note.body,actions:['output']}));
    case 'snippets':return state.snippets.map((item,i)=>({display:{kind:item.kind,number:i+1},
      identity:[item.id,item.revision,item.name],review:{snippet:item.name},text:item.template,actions:['output']}));
    case 'notifications':return state.rows.filter(item=>!item.hidden && item.text).map((item,i)=>({
      display:{kind:'notification',number:i+1,at:item.at},identity:[item.key,item.text,item.at],
      review:{app:item.name},text:item.text,actions:['output']}));
    default:return [];
  }
}

class Productivity extends ReviewedViews {
  audit='Review productivity request';
  operation='Approve productivity action';
  constructor(options) {super(options);this.visible=options.visible;}
  async inspect({source},client,authorized) {
    check(authorized() && !client.project && sources.includes(source));
    const empty=status=>({source,status,items:[],rows:[]});
    const provider=this.providers[source];
    if (!provider) return empty('unsupported');
    if (!this.visible(source)) return empty('hidden');
    let state;
    if (source==='claude') state={status:'ready',links:provider.config().links};
    else if (source==='chatgpt') state={status:'ready',links:provider.readLinks()};
    else if (source==='web-embeds') {
      provider.reload();
      state={status:provider.error?'invalid':'ready',entries:provider.entries};
    } else {
      state=await provider.snapshot();
      if (source==='timers') state={...state,status:state.warning?'unavailable':'ready'};
      if (source==='snippets') state={...state,status:state.message?'invalid':'ready'};
    }
    check(authorized() && this.visible(source));
    if (state.status!=='ready') return empty(state.status??'unavailable');
    const rows=rowsFor(source,state,provider).map(row=>({...row,target:this.alias(client,source,row.identity)}));
    return {source,status:'ready',items:rows.map(row=>({...row.display,target:row.target,actions:row.actions})),rows};
  }
  checkPending() {
    super.checkPending();
    if (this.pending && !this.visible(this.pending.source)) this.finish(this.pending,'cancelled');
  }
  output(_source,row) {return row.text;}
  apply(source,row,action,current) {
    check(current());
    const provider=this.providers[source];
    if (source==='agenda') return provider.request(row.command,current);
    if (source==='timers') {
      provider.change({...row.command,type:action});
      return {ok:true};
    }
    if (source==='browser-tabs') return provider.change({...row.command,action},current);
    return provider.change(row.command,current);
  }
}
module.exports={Productivity,...specs(sources,actions)};
