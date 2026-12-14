// @ts-check
'use strict';

const { connectAgent } = require('./mcp-client');
const { LIVE_OPERATIONS, TOOLS } = require('./mcp-catalog');
const { eventParams } = require('./mcp-events');

function payload(raw) {
  if (raw === undefined) return {};
  if (typeof raw !== 'string' || Buffer.byteLength(raw) > 160 * 1024) throw Error('Use a JSON object up to 160 KiB.');
  let value;
  try { value = JSON.parse(raw); } catch { throw Error('Invalid JSON object.'); }
  if (!value || Array.isArray(value) || typeof value !== 'object') throw Error('Use a JSON object.');
  return value;
}

async function localCli(args, credential, write, {connect = connectAgent, signal = new AbortController().signal} = {}) {
  const [mode,operation,raw] = args;
  if (mode === '--list' && args.length === 1) {
    await write({ok:true,operations:TOOLS.filter(tool => Object.hasOwn(LIVE_OPERATIONS,tool.name))
      .map(({name,description,inputSchema,annotations}) => ({name,description,inputSchema,annotations}))});
    return true;
  }
  if (mode === '--call' && operation && args.length <= 3 && Object.hasOwn(LIVE_OPERATIONS,operation) && !LIVE_OPERATIONS[operation].internal) {
    const params = payload(raw);
    const link = await connect(credential);
    try {
      const result = await link.call(operation,params);
      await write(result);
      return result.ok;
    } finally { link.close(); }
  }
  if (mode !== '--watch' || args.length > 2) throw Error('Use --list, --call OPERATION [JSON] or --watch [JSON].');
  const params = eventParams(payload(operation));
  let pending = false, closed = false, wake;
  const notify = () => { pending = true; wake?.(); };
  const link = await connect(credential,{onNotice:notify,onClose:() => { closed = true; notify(); }});
  signal.addEventListener('abort',notify,{once:true});
  try {
    const result = await link.call('event_subscribe',params);
    if (!result.ok) { await write(result); return false; }
    let after = params.after ?? result.data.cursor;
    await write({ok:true,watching:true,cursor:after});
    if (params.after) pending = true;
    while (!signal.aborted && !closed) {
      if (!pending) await new Promise(resolve => {wake = resolve;});
      wake = undefined;
      if (signal.aborted || closed) break;
      pending = false;
      const batch = await link.call('events_since',{...params,after});
      await write(batch);
      if (!batch.ok) return false;
      after = batch.data.cursor;
      if (batch.data.more) pending = true;
    }
    if (!signal.aborted && closed) throw Error('The local Lastra event stream closed.');
    return true;
  } finally {
    signal.removeEventListener('abort',notify);
    link.close();
  }
}

module.exports = { localCli };
