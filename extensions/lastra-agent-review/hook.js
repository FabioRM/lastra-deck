'use strict';

// Only an explicit answer on the authenticated Windows pipe can produce a
// decision. Unavailable, unsupported or expired requests yield no stdout.
const { setTimeout: delay }=require('node:timers/promises');
const {connectAgent}=require('../../src/main/mcp-client');
const {permissionParams}=require('../../src/main/agent-permission');
const {choiceParams}=require('../../src/main/mcp-choices');

function proposal(source,event) {
  if (source==='Claude Code' && event?.hook_event_name==='PreToolUse' && event.tool_name==='AskUserQuestion') {
    const questions=event.tool_input?.questions;
    if (!Array.isArray(questions) || questions.length!==1) return;
    const q=questions[0];
    if (!q || q.multiSelect!==false || !Array.isArray(q.options) || q.options.some(row=>row.preview)) return;
    const request=choiceParams({command:'request',question:q.question,target:source+' · '+event.session_id,
      choices:q.options.map(({label,description},i)=>({id:'answer'+i,label,effect:description}))});
    return {operation:'agent_choice',request,reply:id=>{
      const option=request.choices.find(row=>row.id===id);
      if (option) return {hookSpecificOutput:{hookEventName:'PreToolUse',permissionDecision:'allow',
        updatedInput:{...event.tool_input,answers:{[q.question]:q.options[request.choices.indexOf(option)].label}}}};
    }};
  }
  if (event?.hook_event_name!=='PermissionRequest') return;
  const request={command:'request',source,tool:event.tool_name,directory:event.cwd,session:event.session_id,
    input:JSON.stringify(event.tool_input)};
  permissionParams(request);
  return {operation:'agent_permission',request,reply:id=>{
    if (id==='allow' || id==='deny')
      return {hookSpecificOutput:{hookEventName:'PermissionRequest',decision:{behavior:id}}};
  }};
}

async function review(source,event,credential,{connect=connectAgent,now=Date.now,wait=delay}={}) {
  if (!credential) return;
  const until=now()+42000;
  let link;
  try {
    const prompt=proposal(source,event);
    if (!prompt) return;
    link=await connect(credential);
    const call=args=>link.call(prompt.operation,args);
    const receipt=await call(prompt.request);
    const request=receipt?.data?.request;
    if (!receipt?.ok || receipt.data.status!=='awaiting_confirmation' || !/^[a-f0-9]{24}$/.test(request)) return;
    while (now()<until && !link.disconnected) {
      await wait(350);
      const {ok,data}=await call({command:'status',request});
      if (!ok || data?.request!==request || link.disconnected || now()>=until || !(data.expiresAt>now())) break;
      if (data.status==='answered') return prompt.reply(data.choice);
      if (data.status!=='awaiting_confirmation') return;
    }
    if (!link.disconnected) await call({command:'cancel',request});
  } catch { /* Leave the native decision pending. */ }
  finally { link?.close(); }
}

async function main() {
  const source=process.argv[2]==='--codex'?'Codex':process.argv[2]==='--claude'?'Claude Code':null;
  if (!source || process.argv.length!==3) return;
  let input='';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) {
    input+=chunk;
    if (input.length>65536) return;
  }
  const event=JSON.parse(input);
  const credential=event.hook_event_name==='PreToolUse' ? process.env.LASTRA_QUESTION_CREDENTIAL :
    process.env.LASTRA_PERMISSION_CREDENTIAL;
  const result=await review(source,event,credential);
  if (result) process.stdout.write(JSON.stringify(result)+'\n');
}

if (require.main===module) void main().catch(()=>{});
module.exports={review};
