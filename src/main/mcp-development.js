'use strict';

const {ReviewedViews,specs,check}=require('./mcp-reviewed-views');
const {publicName}=require('./mcp-projects');

const sources=['terminal','wsl','docker','vscode','github-checks','kubernetes','syncthing'];
const actions=['open','start','stop','restart','output'];
const name=value=>publicName(value,true).name??'—';
function summary(source,state) {
  switch (source) {
    case 'vscode':return (state.sessions??[]).slice(0,12).map(row=>({name:name(row.name),trusted:row.trusted,focused:row.focused,
      tasks:row.tasks.slice(0,24).map(task=>({name:name(task.name),status:task.status,elapsed:task.elapsed,exitCode:task.exitCode}))}));
    case 'github-checks':return (state.repositories??[]).slice(0,24).map(row=>({name:name(row.label),stale:row.runs?.stale,
      runs:(row.runs?.rows??[]).slice(0,8).map(run=>({name:name(run.name),state:run.state,updatedAt:run.updatedAt}))}));
    case 'kubernetes':return [
      ...(state.pods??[]).slice(0,32).map(({name:label,phase,ready,restarts})=>({kind:'pod',name:name(label),phase,ready,restarts})),
      ...(state.deployments??[]).slice(0,32).map(({name:label,desired,available,state})=>({kind:'deployment',name:name(label),desired,available,state})),
    ];
    case 'syncthing':return [
      ...(state.folders??[]).map(row=>({kind:'folder',name:name(row.label),state:row.state,remaining:row.remaining,completion:row.completion})),
      ...(state.devices??[]).map(row=>({kind:'device',name:name(row.label),connected:row.connected})),
    ].slice(0,64);
    default:return [];
  }
}

function targets(source,state) {
  if (state.status!=='ready') return [];
  if (source==='terminal') return [
    ...state.profiles.filter(item=>/^[a-z]:\\/i.test(item.directory)).map(item=>({
      identity:['profile',item],display:{kind:'profile',name:name(item.name)},actions:['open'],
      command:{action:'open-profile',id:item.id},review:{profile:item.profile,directory:item.directory},
    })),
    ...state.commands.flatMap(item=>{
      const run=item.active?.log?item.active.id:!item.active?item.last?.logRun:null;
      return run?[{identity:['command',item.id,item.revision,run],display:{kind:'command',name:name(item.name),
        running:item.running,exitCode:item.last?.exitCode,durationMs:item.active?.durationMs??item.last?.durationMs},
      actions:['output'],command:{id:item.id,revision:item.revision,run},review:{command:item.name}}]:[];
    }),
  ];
  if (source==='wsl') return state.distributions.filter(row=>['running','stopped'].includes(row.state)).slice(0,48).map(row=>({
    identity:[row.name,row.version,row.state],display:{name:name(row.name),state:row.state,version:row.version},
    command:{action:'terminal',name:row.name},review:{distribution:row.name,state:row.state},actions:['open'],
  }));
  if (source==='docker') return state.containers.map(item=>({
    identity:[state.contextKey,item.id,item.state,state.controls,item.name,item.project,item.service],
    display:{name:name(item.name),project:name(item.project),service:name(item.service),state:item.state,health:item.health},
    command:{contextKey:state.contextKey,id:item.id},review:{context:state.context,container:item.name,id:item.id,state:item.state},
    actions:['output',...(!state.controls?[]:item.state==='running'?['stop','restart']:['exited','created'].includes(item.state)?['start']:[])],
  }));
  return [];
}

class Development extends ReviewedViews {
  audit='Review development request';
  operation='Approve development action';
  async inspect({source,target},client,authorized) {
    check(authorized() && !client.project);
    const provider=this.providers[source];
    if (!provider) return {source,status:'unsupported',items:[],rows:[]};
    const state=await provider.snapshot();
    check(authorized());
    const rows=targets(source,state).map(row=>({...row,target:this.alias(client,source,row.identity)}));
    const items=rows.length?rows.map(row=>({...row.display,target:row.target,actions:row.actions})):summary(source,state);
    const result={source,status:state.status,items,rows};
    if (source==='docker') {
      result.context=name(state.context);
      result.controls=state.controls===true;
      if (target) {
        const selected=rows.find(item=>item.target===target);
        check(selected);
        const {detail}=await provider.change({...selected.command,action:'detail'});
        check(authorized());
        const {state:status,restartCount,ports,metrics,health}=detail;
        result.detail={target,status,restartCount,ports,metrics,health};
      }
    }
    return result;
  }
  async output(source,row) {
    const provider=this.providers[source];
    return source==='docker'?(await provider.change({...row.command,action:'logs'})).logs.text:
      provider.readExcerpt(row.command);
  }
  apply(source,row,action,current) {
    return this.providers[source].change({...row.command,...(source==='docker'?{action,confirmed:true}:{})},current);
  }
}
module.exports={Development,...specs(sources,actions)};
