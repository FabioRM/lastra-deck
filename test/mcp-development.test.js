'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {setImmediate:next}=require('node:timers/promises');
const {Development,viewSpec,actionSpec}=require('../src/main/mcp-development');

function fixture() {
  const state={client:{id:'agent1234',profile:'work'},authorized:true,now:0,commands:[],history:[],reviews:[]};
  const data={
    terminal:{profiles:[{id:'one',name:'Console',profile:'PowerShell',directory:'C:\\private'}],
      commands:[{id:'test',name:'Test',revision:'fixed',last:{exitCode:1,logRun:'internal'}}]},
    wsl:{distributions:[{name:'Ubuntu',state:'stopped',version:2}]},
    docker:{context:'default',contextKey:'private',controls:true,containers:[{id:'private',name:'app',state:'running',project:'build',service:'main'}]},
    vscode:{sessions:[{name:'Application',file:'private',tasks:[{id:'private',name:'test',status:'running'}]}]},
    'github-checks':{repositories:[{label:'CI',repository:'private',runs:{rows:[{id:'private',name:'Unit',state:'success'}]}}]},
    kubernetes:{pods:[{name:'server',phase:'Running',uid:'private'}],deployments:[{name:'application',ready:2}]},
    syncthing:{devices:[{id:'private',label:'Desktop',connected:true}],folders:[{label:'Docs',state:'idle'}]},
  };
  const providers=Object.fromEntries(Object.entries(data).map(([source,entry])=>[source,{
    snapshot:()=>({status:'ready',...entry}),
    async change(command,guard) {
      if (command.action==='detail') return {detail:{ports:[{port:8080}],metrics:{cpu:5},id:'private'}};
      if (command.action==='logs') return {logs:{text:'Log line\npassword=private'}};
      if (guard()) state.commands.push(command);
      return {ok:true};
    },
    readExcerpt:()=>('a'.repeat(5000)+'\ntoken=private'),
  }]));
  const service=new Development({providers,now:()=>state.now,canReview:()=>true,
    approve:review=>new Promise(resolve=>{state.reviews.push(review);state.answer=resolve;}),
    history:{async run(meta,execute){state.history.push(meta);return execute();}}});
  const auth=()=>state.authorized;
  const read=(source,target)=>service.read(viewSpec.parameters({source,target}),state.client,auth);
  const change=args=>service.change(actionSpec.parameters(args),state.client,auth);
  const request=(source,target,action,idempotencyKey='example-one')=>change({command:'request',source,target,action,idempotencyKey});
  const status=request=>change({command:'status',request});
  return {state,service,data,read,change,request,status};
}

test('allowlisted development views remove paths, command arguments, provider IDs and raw log handles',async()=>{
  const {read,state}=fixture();
  for (const source of viewSpec.inputSchema.properties.source.enum) {
    const view=await read(source);
    assert.ok(view.items.length,source);
    assert.ok(!JSON.stringify(view).includes('private'),source);
    assert.equal(view.rows,undefined);
  }
  const docker=await read('docker');
  assert.equal(docker.items[0].project,'build');
  assert.throws(()=>viewSpec.parameters({source:'docker',offset:-1}));
  const {target}=docker.items[0];
  const {detail}=await read('docker',target);
  assert.equal(detail.ports[0].port,8080);
  assert.equal(detail.metrics.cpu,5);
  state.client={...state.client,id:'another'};
  await assert.rejects(read('docker',target));
  state.client.project='restricted';
  await assert.rejects(read('wsl'));
  assert.throws(()=>actionSpec.parameters({command:'request',action:'allow-controls'}));
  assert.throws(()=>viewSpec.parameters({source:'terminal',path:'any'}));
});

test('review opens registered Terminal profiles and WSL distributions without retrying a request',async()=>{
  for (const source of ['terminal','wsl']) {
    const {state,read,request,status}=fixture();
    const {target}=(await read(source)).items[0];
    const first=request(source,target,'open');
    await next();
    assert.equal(status(first.request).status,'awaiting_confirmation');
    assert.equal(request(source,target,'open').request,first.request);
    state.answer(true);
    await next();
    assert.equal(status(first.request).status,'accepted');
    assert.equal(state.commands.length,1);
    assert.equal(request(source,target,'open').status,'accepted');
    assert.throws(()=>request(source,target,'stop'));
    assert.equal(state.commands[0].action,source==='wsl'?'terminal':'open-profile');
  }
});

test('Docker controls require current enablement, client, review and unchanged context',async()=>{
  for (const mode of ['revoked','changed','disabled','expired','declined','cancelled','accepted']) {
    const {state,data,read,request,status,change}=fixture();
    const {target}=(await read('docker')).items[0];
    const run=request('docker',target,'restart');
    await next();
    if (mode==='revoked') state.authorized=false;
    if (mode==='changed') data.docker.contextKey='other';
    if (mode==='disabled') data.docker.controls=false;
    if (mode==='expired') state.now=61000;
    if (mode==='cancelled') change({command:'cancel',request:run.request});
    state.answer(mode!=='declined');
    await next();
    state.authorized=true;
    assert.equal(state.commands.length,mode==='accepted'?1:0,mode);
    if (mode==='accepted') {
      assert.equal(state.commands[0].confirmed,true);
      assert.equal(status(run.request).status,'accepted');
    }
    if (mode==='disabled') assert.deepEqual((await read('docker')).items[0].actions,['output']);
  }
});

test('output is bounded, filtered, reviewed verbatim and delivered once to its owner',async()=>{
  for (const source of ['terminal','docker']) {
    const {read,state,request,status}=fixture();
    const {target}=(await read(source)).items.find(item=>item.actions.includes('output'));
    const run=request(source,target,'output');
    await next();
    assert.equal(status(run.request).text,undefined);
    const expected=state.reviews[0].details.at(-1).value;
    assert.ok(expected.length<=4100 && !expected.includes('private'));
    state.answer(true);
    await next();
    state.client.id='other';
    assert.throws(()=>status(run.request));
    state.client.id='agent1234';
    assert.equal(status(run.request).text,expected);
    assert.equal(status(run.request).text,undefined);
    assert.ok(!JSON.stringify(state.history).includes(expected));
  }
});
