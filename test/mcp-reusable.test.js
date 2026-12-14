'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {setImmediate:next}=require('node:timers/promises');
const {createSession}=require('../extensions/lastra-mcp/stdio');
const {AgentReusable,preview,pinSpec,copySpec}=require('../src/main/mcp-reusable');
const {ClipboardPins}=require('../src/main/clipboard-pins');
const {AgentDrafts}=require('../src/main/mcp-drafts');

const sample={kind:'prompt',template:'Review {{file}} for {{goal}}.',values:{file:'menu.js',goal:'clarity'}};
test('offline prompt preview returns the exact text to review and refuses incomplete or changed copies',async()=>{
  const results=[];
  const session=createSession({send:response=>results.push(response),connect:()=>assert.fail('offline only')});
  const receive=(method,params)=>session.receive({jsonrpc:'2.0',id:results.length,method,params});
  await receive('initialize',{protocolVersion:'2025-06-18'});
  await receive('tools/call',{name:'snippet_preview',arguments:sample});
  const output=JSON.parse(results.at(-1).result.content[0].text);
  assert.deepEqual(output,preview(sample));
  assert.equal(output.text,'Review menu.js for clarity.');
  const missing=preview({...sample,values:{}});
  assert.deepEqual(missing.missing,['file','goal']);
  assert.throws(()=>copySpec.parameters({...sample,values:{},command:'request',digest:missing.digest}));
  assert.throws(()=>copySpec.parameters({...sample,command:'request',digest:'x'}));
  assert.throws(()=>preview({template:'a',values:{extra:'x'}}));
  assert.throws(()=>pinSpec.parameters({command:'request',id:'other'}));
  assert.throws(()=>preview({template:'a\u202eb'}));
});

test('named style edits use the same validated profile schema and preserve previous revisions on failure',()=>{
  const drafts=new AgentDrafts();
  const action={type:'media',key:'playpause'};
  const {id}=drafts.create('owner','work',{keys:[{id:'one',action}]},'old');
  const op=style=>({op:'profile-settings',settings:{keyStyles:[{name:'Attention',style}]}});
  const style={position:'top',size:'large',start:'#4a1123',attention:'pulse'};
  const result=drafts.edit('owner','work',id,1,[op(style)]);
  assert.equal(result.revision,2);
  assert.throws(()=>drafts.edit('owner','work',id,2,[op({...style,backdrop:'file:///private.png'})]));
  const change=settings=>({op:'style-key',surface:'home',slot:0,settings});
  assert.throws(()=>drafts.edit('owner','work',id,2,[change({action})]));
  assert.throws(()=>drafts.edit('owner','work',id,2,[change({image:'C:/picture.png'})]));
  assert.equal(drafts.snapshot('owner','work',id).revision,2);
  drafts.edit('owner','work',id,2,[change({preset:'Attention',icon:'play',color:'#112233'})]);
  const key=drafts.resolve('owner','work',id).profile.pages[0].keys[0];
  assert.deepEqual(key.action,action);
  assert.deepEqual(key.surfaceStyle,style);
  assert.equal(key.icon,'play');
});

function fixture() {
  const state={now:1,owner:'agent',enabled:true,surface:{},copies:[],history:[],
    preview:{token:'first',text:'Sensitive pin text'}};
  const service=new AgentReusable({now:()=>state.now,selected:()=>state.preview,copy:text=>state.copies.push(text),
    canReview:()=>state.surface,approve:proposal=>new Promise(resolve=>{state.proposal=proposal;state.resolve=resolve;}),
    history:{async run(meta,execute){state.history.push(meta);return execute();}}});
  function run(pin,command='request',request) {
    const params=command==='request'?{command,...(pin?{}:{...sample,digest:preview(sample).digest})}:{command,request};
    return service.change(pin,(pin?pinSpec:copySpec).parameters(params),{id:state.owner},()=>state.enabled);
  }
  return {state,service,run};
}

test('copy is reviewed verbatim, runs once and never returns or records text',async()=>{
  const {state,run}=fixture();
  const {request}=run(false);
  assert.equal(state.proposal.details[0].value,preview(sample).text);
  assert.throws(()=>run(true,'status',request));
  assert.deepEqual(state.copies,[]);
  state.resolve(true);
  await next();
  for (let i=0;i<2;i++) assert.deepEqual(run(false,'status',request),{status:'copied',request});
  assert.deepEqual(state.copies,[preview(sample).text]);
  assert.ok(!JSON.stringify(state.history).includes('menu.js'));
});

test('a saved preview can be released only once to the requester after a local approval',async()=>{
  const {state,run}=fixture();
  const {request}=run(true);
  assert.equal(run(true,'status',request).text,undefined);
  state.resolve(true);
  await next();
  state.owner='another';
  assert.throws(()=>run(true,'status',request));
  state.owner='agent';
  assert.deepEqual(run(true,'status',request),{request,status:'delivered',text:state.preview.text});
  assert.equal(run(true,'status',request).text,undefined);
  assert.ok(!JSON.stringify(state.history).includes(state.preview.text));
  assert.deepEqual(state.copies,[]);
});

test('dismissed, stale, revoked, switched and expired reviews never release data',async()=>{
  for (const patch of [{preview:null},{preview:{token:'other'}},{surface:{}},{now:61000},{enabled:false}]) {
    const {state,service,run}=fixture();
    const {request}=run(true);
    state.resolve(true);
    await next();
    Object.assign(state,patch);
    service.checkPending();
    state.enabled=true;
    const result=run(true,'status',request);
    assert.ok(['cancelled','expired'].includes(result.status));
    assert.equal(result.text,undefined);
  }
  const {state,run}=fixture();
  const {request}=run(false);
  run(false,'cancel',request);
  state.resolve(true);
  await next();
  assert.deepEqual(state.copies,[]);
});

test('the clipboard reader rejects captured text and only shares a saved preview while its guard holds',async()=>{
  let blocked=false;
  const pins=new ClipboardPins('unused',{readText:()=>'example',currentGuard:()=>()=>blocked?'changed':undefined});
  await pins.ready;
  const capture=pins.capture();
  assert.equal(pins.selectedPin(),null);
  const {id}=await pins.pin({label:'Example',token:capture.review.token});
  assert.equal(pins.selectedPin(),null);
  await pins.preview(id);
  assert.equal(pins.selectedPin().text,'example');
  blocked=true;
  assert.equal(pins.selectedPin(),null);
  pins.clearReview();
});
