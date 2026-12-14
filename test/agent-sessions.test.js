'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {normalize,AgentSessions} = require('../src/main/agent-sessions');
const {inspectThreads,turnState} = require('../src/main/codex-status');
const {runParams} = require('../src/main/mcp-run-activity');

test('local Codex probe initializes, reads only named threads, omits items and ignores server requests',async () => {
  const calls = [];
  let closed;
  const connect = url => {
    assert.equal(url,'ws://127.0.0.1:4500');
    const socket = {
      close() { closed = true; },
      send(data) {
        const {id,method,params} = JSON.parse(data);
        calls.push(method);
        let result;
        if (method === 'initialize') result = {userAgent:'test'};
        else if (method === 'initialized') return;
        else if (method === 'account/rateLimits/read') {
          result={rateLimits:{limitId:'codex',primary:{windowDurationMins:300,usedPercent:54,resetsAt:1810000000},
            secondary:{windowDurationMins:10080,usedPercent:-1},credits:'private'}};
        }
        else if (method === 'thread/read') {
          const status = params.threadId === 'a' ? {type:'active',activeFlags:['waitingOnApproval']} : {type:'idle'};
          result = {thread:{id:params.threadId,status,preview:'private',cwd:'private'}};
        } else if (method === 'thread/turns/list') {
          assert.deepEqual(params,{threadId:'b',limit:1,sortDirection:'desc',itemsView:'notLoaded'});
          result = {data:[{status:'completed'}]};
        } else throw Error('unexpected command');
        queueMicrotask(() => {
          socket.onmessage({data:JSON.stringify({id,method:'item/commandExecution/requestApproval'})});
          socket.onmessage({data:JSON.stringify({id,result})});
        });
      },
    };
    queueMicrotask(() => socket.onopen());
    return socket;
  };
  const states = await inspectThreads(4500,['a','b'],{connect});
  assert.deepEqual({...states},{a:'waiting',b:'completed'});
  assert.deepEqual(calls,['initialize','initialized','thread/read','thread/read','thread/turns/list']);
  const usage=[];
  await inspectThreads(4500,['a'],{connect,onUsage:rows=>usage.push(...rows)});
  assert.deepEqual(usage,[{minutes:300,percent:54,reset:1810000000}]);
  assert.equal(calls.filter(method=>method==='account/rateLimits/read').length,1);
  assert.ok(closed);
  assert.equal(turnState({status:{type:'active',activeFlags:[]}}),'running');
  assert.equal(turnState({status:{type:'notLoaded'}}),'unknown');
  assert.equal(turnState({status:{type:'idle'}},{status:'failed'}),'failed');
  assert.equal(turnState({status:{type:'systemError'}}),'failed');
});

test('server timeout closes its socket and clients cannot supply a link or executable',async () => {
  let closed;
  const results = await inspectThreads(4500,['a'],{connect:() => ({close(){closed=true;}}),timeout:5});
  assert.deepEqual({...results},{});
  assert.ok(closed);
  const base = {command:'publish',run:'task',revision:1,state:'running',summary:'Build',request:'Review',linkId:'my-project'};
  assert.equal(runParams(base).data.linkId,base.linkId);
  for (const linkId of ['https://example.com','C:/test.exe','../x','x?y']) {
    assert.throws(() => runParams({...base,linkId}));
  }
  assert.throws(() => runParams({...base,request:'a'.repeat(141)}));
});

const row = {activity:'work',id:'review',name:'Review',project:'Lastra',url:'https://example.org/review',threadId:'thr_a'};
test('configuration is scoped, bounded and rejects credentials, queries and remote directories',() => {
  const config = changes => normalize({version:1,port:4500,sessions:[{...row,...changes}]});
  for (const url of ['file:///C:/test','http://example.org','https://a:b@example.org','https://example.org/?token=x']) {
    assert.throws(() => config({url}));
  }
  assert.throws(() => config({directory:'//server/data'}));
  assert.throws(() => normalize({version:1,port:80,sessions:[row]}));
  assert.throws(() => normalize({version:1,port:4500,sessions:[row,row]}));
});

test('combined activity links use the saved destination and recheck revision, view and activity',async t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(),'lastra-codex-'));
  t.after(() => fs.rmSync(temp,{recursive:true,force:true}));
  let activity = 'work', visible = true, reads = 0;
  const opened = [];
  const dashboard = new AgentSessions(temp,{
    activity:() => activity,available:() => visible,
    shell:{openExternal:url => opened.push(url)},
    runs:{snapshot:() => ({runs:[{id:'card',revision:2,linkId:'review'}]})},
    claude:() => ({snapshot:() => ({sessions:[{session:'a',state:'approval',project:'Code',terminalAvailable:true,private:'skip'}],links:[]})}),
    probe:async () => {reads++;return {thr_a:'running'};},
  });
  fs.writeFileSync(dashboard.file,JSON.stringify({version:1,port:4500,sessions:[row]}));
  const view = await dashboard.snapshot();
  assert.equal(view.saved[0].state,'running');
  assert.equal(view.saved[0].host,'example.org');
  assert.equal(view.saved[0].url,undefined);
  assert.equal(view.claude[0].private,undefined);
  assert.equal((await dashboard.snapshot(true)).runs,undefined);
  assert.equal(reads,1);
  const command = {action:'session-link',id:'review',runId:'card',revision:2,url:'https://unexpected.org'};
  await assert.rejects(dashboard.change({...command,revision:1}));
  await dashboard.change(command);
  activity = 'gaming';
  assert.equal((await dashboard.snapshot()).saved.length,0);
  await assert.rejects(dashboard.change(command));
  visible = false;
  assert.equal((await dashboard.snapshot()).status,'unavailable');
  assert.deepEqual(opened,[row.url]);
});
