'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {setImmediate:next}=require('node:timers/promises');
const {Productivity,viewSpec,actionSpec}=require('../src/main/mcp-productivity');

function fixture() {
  const link={name:'Resource',id:'desk',url:'https://example.test/hidden-token'};
  const data={
    projects:{projects:[{name:'Build',id:'desk',revision:'fixed',actions:['repository','terminal']}]},
    notes:{revision:'original',document:{notes:[{id:'one',title:'Draft',body:'private body'}]}},
    notifications:{rows:[{key:'1',name:'Mail',text:'private body',at:10},{key:'2',hidden:true,text:'hidden-token'}]},
    snippets:{snippets:[{id:'one',revision:'1',name:'Saved',kind:'prompt',template:'private body'}]},
    agenda:{event:{join:'hidden-token',title:'private body',startAt:10,endAt:20}},
    timers:{revision:1,timers:[{id:'one',label:'Tea',status:'running',kind:'countdown'}]},
    'browser-tabs':{revision:'hidden-token',tabs:[{id:'one',title:'private body',origin:'https://example.test'}]},
    'web-embeds':{},chatgpt:{},claude:{},
  };
  const state={show:true,granted:true,called:[],reviews:[]};
  const providers=Object.fromEntries(Object.entries(data).map(([source,entry])=>[source,{
    snapshot:()=>({status:'ready',...entry}),
    target:()=>({repository:link.url}),config:()=>({links:[link]}),readLinks:()=>[link],reload(){},entries:[link],
    change(command){state.called.push(command);return {ok:true};},
    request(command,current){assert.ok(current());state.called.push(command);return {ok:true};},
  }]));
  const service=new Productivity({providers,visible:()=>state.show,canReview:()=>true,
    approve:review=>new Promise(resolve=>{state.reviews.push(review);state.answer=resolve;}),
    history:{async run(_meta,execute){return execute();}}});
  const client={id:'owner',profile:'work'};
  const auth=()=>state.granted;
  const read=source=>service.read(viewSpec.parameters({source}),client,auth);
  const change=args=>service.change(actionSpec.parameters(args),client,auth);
  const request=async(source,action)=>{
    const {target}=(await read(source)).items[0];
    const reply=change({command:'request',source,action,target,idempotencyKey:'test-key'});
    await next();
    return ()=>change({command:'status',request:reply.request});
  };
  return {state,read,request,data,link};
}

test('discovery returns only visible destinations and omits local links, joins and private content',async()=>{
  for (const source of viewSpec.inputSchema.properties.source.enum) {
    const {read,state}=fixture();
    const result=await read(source);
    assert.equal(result.items.length,1,source);
    assert.doesNotMatch(JSON.stringify(result),/hidden-token|private body/);
    state.show=false;
    assert.deepEqual((await read(source)).items,[]);
  }
});

test('each destination uses its own registered action after approval',async()=>{
  for (const [source,action,expected] of [
    ['projects','open','repository'],['claude','open','open-link'],['chatgpt','open','open-link'],
    ['web-embeds','open','embed'],['browser-tabs','switch','switch'],['agenda','join','join'],['timers','pause','pause'],
  ]) {
    const {state,request}=fixture();
    const status=await request(source,action);
    assert.equal(status().status,'awaiting_confirmation',source);
    assert.equal(state.called.length,0);
    state.answer(true);
    await next();
    assert.equal(status().status,'accepted');
    assert.equal(state.called[0].action??state.called[0].type,expected);
  }
});

test('a change to a URL, timer or agenda item invalidates its reviewed handle and cannot change the destination',async()=>{
  for (const source of ['chatgpt','web-embeds','timers','agenda']) {
    const {state,request,data,link}=fixture();
    const status=await request(source,source==='timers'?'pause':source==='agenda'?'join':'open');
    link.url='https://example.test/replaced';
    data.timers.revision++;
    data.agenda.event.join='replacement';
    state.answer(true);
    await next();
    assert.equal(status().status,'unconfirmed');
    assert.deepEqual(state.called,[]);
  }
});

test('preview delivery respects privacy, grant changes and leaving the selected view',async()=>{
  for (const source of ['notifications','notes','snippets','agenda']) {
    for (const visible of [true,false]) {
      const {state,request}=fixture();
      const status=await request(source,'output');
      assert.equal(state.reviews[0].details.at(-1).value,'private body');
      state.answer(true);
      await next();
      state.show=visible;
      assert.equal(status().text,visible?'private body':undefined);
      assert.equal(status().text,undefined);
    }
  }
});
