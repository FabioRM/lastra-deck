'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {DesktopPin,fitPin}=require('../src/main/desktop-pin');

test('a pinned card fits the primary work area beside either edge and over a borderless app',()=>{
  const area={x:-1200,y:20,width:1200,height:800};
  const source={width:900,height:300};
  assert.deepEqual(fitPin(area,source),{x:-372,y:32,width:360,height:120});
  assert.equal(fitPin(area,source,{x:-1200,width:500,y:0}).x,-692);
  assert.equal(fitPin(area,source,{x:-500,width:500,y:0}).x,-868);
  assert.deepEqual(fitPin(area,source,area),{x:-372,y:20,width:360,height:120});
});

function fixture(t) {
  const tile={instance:'active',id:'home',name:'Home',rect:{x:50,y:10,width:100,height:100}};
  const state={tiles:[tile],images:0,captures:0,permitted:true,bounds:{x:0,y:0,width:500,height:300}};
  const app={id:'1:2',path:'reader.exe'};
  const deck={isDestroyed:()=>false,webContents:{
    executeJavaScript:async()=>state.tiles,getZoomFactor:()=>1.25,
    async capturePage(bounds){
      assert.deepEqual(bounds,{x:63,y:13,width:125,height:125});
      state.captures++;
      state.onCapture?.();
      return {isEmpty:()=>false,resize:()=>({toDataURL:()=> 'data:image/png;base64,abc'})};
    },
  }};
  class Overlay extends EventEmitter {
    constructor(options) {
      super();
      assert.equal(options.focusable,false);
      assert.equal(options.webPreferences.nodeIntegration,false);
      this.webContents={executeJavaScript:async()=>state.images++};
    }
    loadURL(){}
    setIgnoreMouseEvents(value){assert.equal(value,true);}
    setAlwaysOnTop(){}
    setBounds(rect){state.placement=rect;}
    showInactive(){this.visible=true;}
    isVisible(){return this.visible;}
    isDestroyed(){return !!this.dead;}
    destroy(){this.dead=true;this.emit('closed');}
  }
  const pin=new DesktopPin({BrowserWindow:Overlay,deck:()=>state.permitted?deck:null,
    t:s=>s,lockDown:()=>{},report:assert.fail,reader:()=>({pinWindow:()=>({...app,bounds:state.bounds})}),
    screen:{getPrimaryDisplay:()=>({workArea:{x:0,y:0,width:1800,height:900}}),screenToDipRect:(_,r)=>r}});
  t.after(()=>pin.stop());
  return {pin,tile,app,deck,state};
}

test('the same instance follows a window, suppresses duplicate frames and closes on minimize',async t=>{
  const {pin,tile,app,deck,state}=fixture(t);
  await pin.pin(deck,tile,app);
  assert.ok(pin.current.win.isVisible());
  assert.equal(state.placement.x,508);
  state.bounds.x=100;
  clearTimeout(pin.current.timer);
  await pin.frame(pin.current);
  assert.equal(state.placement.x,608);
  assert.equal(state.images,1);
  state.bounds=null;
  clearTimeout(pin.current.timer);
  await pin.frame(pin.current);
  assert.equal(pin.current,null);
});

for (const reason of ['replacement','lock','hidden','resize']) {
  test('a desktop pin discards a pending capture on '+reason,async t=>{
    const {pin,tile,deck,state}=fixture(t);
    state.onCapture=()=>{
      if (reason==='lock') state.permitted=false;
      if (reason==='replacement') state.tiles=[{...tile,instance:'another'}];
      if (reason==='hidden') state.tiles=[];
      if (reason==='resize') state.tiles=[{...tile,rect:{...tile.rect,width:400}}];
    };
    await pin.pin(deck,tile);
    assert.equal(state.captures,1);
    assert.equal(state.images,0);
    assert.equal(pin.current,null);
  });
}
