'use strict';

const {codexUsage}=require('../shared/plan-usage');

function turnState(thread,last) {
  const status = thread?.status;
  if (status?.type === 'systemError') return 'failed';
  if (status?.type === 'active') {
    return status.activeFlags?.some?.(s => s === 'waitingOnApproval' || s === 'waitingOnUserInput') ? 'waiting' : 'running';
  }
  if (last?.status === 'completed') return 'completed';
  if (['failed','interrupted'].includes(last?.status)) return 'failed';
  return status?.type === 'idle' ? 'idle' : 'unknown';
}

// A bounded read-only probe. No thread/resume, subscriptions, prompts or approval replies.
function inspectThreads(port,ids,{connect = url => new WebSocket(url),timeout = 2500,onUsage} = {}) {
  if (!Number.isInteger(port) || port < 1024 || port > 65535 || !ids.length || ids.length > 8) return Promise.resolve({});
  return new Promise(resolve => {
    const socket = connect('ws://127.0.0.1:' + port);
    const results = Object.create(null);
    const pending = new Map();
    let done = false;
    let seq = 0;
    const timer = setTimeout(finish,timeout);
    function finish() {
      if (done) return;
      done = true;
      clearTimeout(timer);
      pending.clear();
      try { socket.close(); } catch { /* transport already closed */ }
      resolve(results);
    }
    function send(message) {
      socket.send(JSON.stringify(message));
    }
    function ask(method,params,handle) {
      const id = ++seq;
      pending.set(id,handle);
      send({id,method,params});
    }
    socket.onerror = socket.onclose = finish;
    socket.onopen = () => {
      if (done) return;
      try {
        ask('initialize',{clientInfo:{name:'lastra_deck',title:'Lastra Deck',version:'1.0.0'}},ok => {
          if (!ok) return;
          send({method:'initialized',params:{}});
          if (onUsage) ask('account/rateLimits/read',{},data=>onUsage(codexUsage(data)));
          for (const threadId of ids) {
            ask('thread/read',{threadId},data => {
              const thread = data?.thread;
              if (thread?.id !== threadId) return;
              results[threadId] = turnState(thread);
              if (['idle','notLoaded'].includes(thread.status?.type)) {
                ask('thread/turns/list',{threadId,limit:1,sortDirection:'desc',itemsView:'notLoaded'},turns => {
                  results[threadId] = turnState(thread,turns?.data?.[0]);
                });
              }
            });
          }
        });
      } catch { finish(); }
    };
    socket.onmessage = event => {
      if (done) return;
      try {
        if (typeof event.data !== 'string' || event.data.length > 262144) return finish();
        const message = JSON.parse(event.data);
        if (message.method || !pending.has(message.id)) return;
        const handle = pending.get(message.id);
        pending.delete(message.id);
        handle(message.error ? null : message.result);
        if (!pending.size) finish();
      } catch { finish(); }
    };
  });
}
module.exports = {turnState,inspectThreads};
