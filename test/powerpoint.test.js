'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {EventEmitter,once} = require('node:events');
const {PassThrough} = require('node:stream');
const fs = require('node:fs');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {tempDir} = require('./helpers/temp-dir');
const {PowerPoint} = require('../src/main/powerpoint');
const {compileDotNetHelper} = require('../src/main/dotnet-helper');
const {createRoutes} = require('../src/renderer/control-modes');

const show = {scope:'show',action:'read'};
const edit = {scope:'editor',action:'read'};
const id = 'a'.repeat(32);
function remote(t) {
  const commands = [];
  const child = new EventEmitter();
  child.stdout = new PassThrough();
  child.stdin = new PassThrough();
  const state = {available:true,office:true,time:100,
    sample:{kind:'show',id,index:2,total:5,elapsed:42,black:false,notes:'Private'}};
  child.stdin.on('data',data=>{
    commands.push(JSON.parse(data.toString()));
    if (!state.stall) child.stdout.write(JSON.stringify(state.sample)+'\n');
  });
  child.kill = ()=>child.stdout.end();
  const ppt = new PowerPoint({platform:'win32',allowed:()=>state.available,now:()=>state.time,
    foreground:()=>({executable:state.office?'powerpnt.exe':'other.exe'}),start:async()=>child});
  t.after(()=>ppt.stop());
  return {state,commands,ppt};
}

test('show controls require a recent matching slide, respect bounds and never cache notes',async t=>{
  const {state,commands,ppt} = remote(t);
  const next = {...show,action:'next',id};
  assert.equal(await ppt.request(next),null);
  assert.equal((await ppt.request(show)).notes,'');
  assert.equal((await ppt.request({...show,notes:true})).notes,'Private');
  assert.ok(!JSON.stringify(ppt.reading).includes('Private'));
  state.time+=3501;
  assert.equal(await ppt.request(next),null);
  state.sample.index=5;
  await ppt.request(show);
  assert.equal(await ppt.request(next),null);
  assert.equal(await ppt.request({...next,action:'previous',id:'stale'}),null);
  state.sample.index=4;
  assert.equal((await ppt.request({...next,action:'previous'})).index,4);
  state.sample.black=true;
  assert.equal((await ppt.request({...next,action:'black'})).black,true);
  assert.equal(await ppt.request(next),null);
  state.available=false;
  assert.equal(await ppt.request(show),null);
  assert.equal(commands.length,5);
});

test('editor zoom requires focus, exact readback and cancels outstanding reads on lock',async t=>{
  const {state,commands,ppt} = remote(t);
  state.sample={kind:'editor',id,zoom:100};
  state.office=false;
  assert.equal(await ppt.request(edit),null);
  assert.equal(commands.length,0);
  state.office=true;
  assert.equal((await ppt.request(edit)).zoom,100);
  const zoom = {...edit,action:'zoom',id,value:112};
  assert.equal(await ppt.request({...zoom,value:401}),null);
  assert.equal(await ppt.request(zoom),null);
  await ppt.request(edit);
  state.sample.zoom=112;
  assert.equal((await ppt.request(zoom)).zoom,112);
  state.stall=true;
  const pending = ppt.request(edit);
  ppt.stop();
  assert.equal(await pending,null);
  assert.equal(ppt.reading,null);
});

test('PowerPoint zoom is scoped to the quick picker and translates dial steps to percentages',async()=>{
  const zoom = {subscribe(){},write:async(id,zoom)=>({kind:'editor',id,zoom,version:2})};
  const make = modePicker=>createRoutes({api:{},providers:{audio:{},zoom},settings:{modePicker}});
  assert.equal(make('off').zoom,undefined);
  const route=make('on').zoom;
  const {endpoint} = route.read({kind:'editor',id,zoom:100,version:1});
  assert.equal(route.reset,endpoint.level);
  assert.equal(route.format(endpoint.level+1,endpoint),'102%');
  assert.equal((await route.write(endpoint,100)).endpoint.actual,220);
  assert.equal(route.read({kind:'show',id}).endpoint,null);
});

// Compile the actual protocol and late-bound Office calls against a stand-in.
// There is no COM activation, window switch or interaction with Office in this test.
test('Windows helper verifies view identity and runs without changing a real presentation',
  {skip:process.platform!=='win32'},async t=>{
    const cache=tempDir(t,'lastra-ppt-');
    const source=path.join(cache,'fixture.cs');
    const original=fs.readFileSync(path.resolve(__dirname,'../src/main/powerpoint.cs'),'utf8');
    const fixture=original.replace('Marshal.GetActiveObject("PowerPoint.Application")','Fixture.App')
      .replace('GetAncestor(hwnd,2)==GetForegroundWindow()','true');
    assert.doesNotMatch(fixture,/GetActiveObject/);
    fs.writeFileSync(source,fixture+`
public class Fixture {
    public static Fixture App = new Fixture();
    public Fixture SlideShowWindows {get{return this;}}
    public Fixture Windows {get{return this;}}
    public Fixture ActiveWindow {get{return this;}}
    public Fixture Presentation {get{return this;}}
    public Fixture Slides {get{return new Fixture { Count=5 };}}
    public Fixture View {get{return this;}}
    public Fixture Slide {get{return this;}}
    public Fixture Item(int i){return this;}
    public int HWND=1,Active=1,Zoom=100,SlideID=21,SlideIndex=2,PresentationElapsedTime=27,State=1;
    public int Count=1;
    public void Next(){ SlideIndex++; SlideID++; }
    public void Previous(){ SlideIndex--; SlideID--; }
}`);
    const exe=await compileDotNetHelper({cache,source,exeName:'Fixture.exe',args:['/r:System.Web.Extensions.dll','/r:Microsoft.CSharp.dll']});
    const ppt=new PowerPoint({platform:'win32',allowed:()=>true,start:async()=>spawn(exe,[],{windowsHide:true})});
    try {
      const first=await ppt.request(show);
      assert.equal(first.index,2);
      const second=await ppt.request({...show,action:'next',id:first.id});
      assert.equal(second.index,3);
      assert.notEqual(second.id,first.id);
      assert.equal((await ppt.request({...show,action:'black',id:second.id})).black,true);
    } finally {
      const closed = ppt.child && once(ppt.child,'close');
      ppt.stop();
      await closed;
    }
  });
