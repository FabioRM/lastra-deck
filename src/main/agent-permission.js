'use strict';

const { SnapshotRequestError } = require('./mcp-snapshot');
const { choiceParams } = require('./mcp-choices');
const tools = { Codex: ['Bash','apply_patch'], 'Claude Code': ['Bash','Write','Edit'] };
const fields = {
  source:{enum:Object.keys(tools)}, tool:{enum:['Bash','apply_patch','Write','Edit']},
  directory:{type:'string',minLength:1,maxLength:512}, session:{type:'string',minLength:1,maxLength:128},
  input:{type:'string',minLength:1,maxLength:12000},
};
const permissionInput={
  type:'object',additionalProperties:false,required:['command'],
  properties:{command:{enum:['request','status','cancel']},request:{type:'string',pattern:'^[a-f0-9]{24}$'},...fields},
  if:{properties:{command:{const:'request'}}},then:{required:Object.keys(fields),not:{required:['request']}},
  else:{required:['request'],maxProperties:2},
};

function permissionParams(value) {
  if (value?.command!=='request') return choiceParams(value);
  const invalid=()=>new SnapshotRequestError('Review the original request in the terminal.');
  const {source,tool,directory,session,input}=value;
  if (Object.keys(value).length!==6 || typeof source!=='string' || !Object.hasOwn(tools,source) ||
      !tools[source].includes(tool) || typeof session!=='string' || !/^[a-zA-Z0-9._:-]{1,128}$/.test(session) ||
      typeof directory!=='string' || !directory.trim() || directory.length>512 ||
      /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(directory) || typeof input!=='string' || input.length>12000) throw invalid();
  let payload;
  try { payload=JSON.parse(input); } catch { throw invalid(); }
  if (!payload || Array.isArray(payload) || typeof payload!=='object' || JSON.stringify(payload)!==input ||
      Object.values(payload).some(item=>item!==null && !['boolean','number','string'].includes(typeof item)) ||
      /[\p{Cf}\p{Zl}\p{Zp}]/u.test(input)) throw invalid();
  if (tool==='Edit' || tool==='Write') {
    if (typeof payload.file_path!=='string' || !payload.file_path.trim() ||
        (tool==='Write' ? typeof payload.content!=='string' :
          typeof payload.old_string!=='string' || typeof payload.new_string!=='string')) throw invalid();
  } else if (typeof payload.command!=='string' || !payload.command.trim()) throw invalid();
  return {command:'request', target:source+' · '+tool, question:'Review this one request from the local client.',
    permission:JSON.stringify({session,directory,tool,input:payload},null,2),
    choices:[{id:'deny',label:'Deny',effect:'Refuse this request once.'},
      {id:'allow',label:'Allow once',effect:'The terminal may execute the displayed request. Hold to approve.'}]};
}

module.exports={permissionInput,permissionParams};
