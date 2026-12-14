'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {setImmediate}=require('node:timers/promises');
const {review}=require('../extensions/lastra-agent-review/hook');
const {permissionParams}=require('../src/main/agent-permission');
const {AgentChoices,choiceParams}=require('../src/main/mcp-choices');
const {ActionHistory}=require('../src/main/action-history');

const event={hook_event_name:'PermissionRequest',session_id:'fixture-1',tool_name:'Bash',
  cwd:'C:\\fixture',tool_input:{command:'echo mock',description:'Display sample text'}};

function fixture(decision) {
  let prompt,answer,connected=true,allowed=true,now=100;
  const history=new ActionHistory();
  const service=new AgentChoices({history,now:()=>now,canReview:()=>true,
    approve:details=>new Promise(resolve=>{prompt=details;answer=resolve;})});
  const operations=[];
  const options={now:()=>now,connect:async()=>({
    get disconnected(){return !connected;},close(){connected=false;},
    async call(operation,args){
      operations.push(operation);
      const params=operation==='agent_permission'?permissionParams(args):choiceParams(args);
      const data=service.change(params,{id:'a'.repeat(32)},()=>allowed&&connected);
      return {ok:true,data};
    },
  }),wait:async()=>{
    if (decision==='lost') connected=false;
    if (decision==='revoke') allowed=false;
    if (decision==='timeout') now+=50000;
    service.checkPending();
    answer(decision ? {choice:decision} : false);
    await setImmediate();
  }};
  return {options,history,operations,prompt:()=>prompt};
}

for (const source of ['Claude Code','Codex']) {
  for (const decision of ['allow','deny','revoke','timeout','lost','unrecognized',false]) {
    test(source+' returns only the single reviewed decision for '+decision,async()=>{
      const f=fixture(decision);
      const response=await review(source,event,'fixture',f.options);
      if (['allow','deny'].includes(decision)) assert.deepEqual(response,{hookSpecificOutput:{
        hookEventName:'PermissionRequest',decision:{behavior:decision}}});
      else assert.equal(response,undefined);
      assert.deepEqual(JSON.parse(f.prompt().permission),{session:event.session_id,directory:event.cwd,tool:'Bash',input:event.tool_input});
      assert.ok(f.operations.every(operation=>operation==='agent_permission'));
      assert.ok(!JSON.stringify(f.history).includes('echo mock'));
    });
  }
}

test('complete edit, write and patch payloads are shown as inert text and never persisted in history',async()=>{
  for (const [source,tool_name,tool_input] of [
    ['Claude Code','Edit',{file_path:'example.md',old_string:'before',new_string:'after\nline two'}],
    ['Claude Code','Write',{file_path:'example.md',content:'<svg>sample</svg>'}],
    ['Codex','apply_patch',{command:'*** Begin Patch\n*** Add File: example.md\n+hello\n*** End Patch'}],
  ]) {
    const f=fixture('deny');
    await review(source,{...event,tool_name,tool_input},'fixture',f.options);
    assert.deepEqual(JSON.parse(f.prompt().permission).input,tool_input);
    assert.ok(!JSON.stringify(f.history).includes('example.md'));
  }
});

test('unsupported or incomplete operations fall back before a connection is opened',async()=>{
  for (const extra of [{tool_name:'Unknown'},{tool_input:{}},{hook_event_name:'PreToolUse'},
    {tool_input:{command:'x'.repeat(12000)}},{tool_input:{command:'left\u202eright'}},
    {tool_input:{command:'echo',nested:{}}},{cwd:''},{session_id:'\n'}]) {
    const f=fixture('allow');
    assert.equal(await review('Codex',{...event,...extra},'fixture',f.options),undefined);
    assert.deepEqual(f.operations,[]);
  }
});

test('the Claude question adapter maps one named answer and rejects multiselect',async()=>{
  const question={question:'Choose a size',multiSelect:false,options:[
    {label:'Small',description:'Short summary'},{label:'Large',description:'Full summary'}]};
  const input={...event,hook_event_name:'PreToolUse',tool_name:'AskUserQuestion',tool_input:{questions:[question]}};
  const f=fixture('answer1');
  const result=await review('Claude Code',input,'fixture',f.options);
  assert.deepEqual(result.hookSpecificOutput.updatedInput,{...input.tool_input,answers:{'Choose a size':'Large'}});
  assert.ok(f.operations.every(method=>method==='agent_choice'));
  question.multiSelect=true;
  assert.equal(await review('Claude Code',input,'fixture',fixture('answer1').options),undefined);
  assert.equal(await review('Codex',input,'fixture',fixture('answer1').options),undefined);
});
