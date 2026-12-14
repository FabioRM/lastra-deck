'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createCursorReturn}=require('../src/main/cursor-return');
const {DEFAULT_APPEARANCE,normalizeAppearance}=require('../src/shared/appearance');

function fixture() {
  let at=1000, tick, pending, guard;
  const timers={
    setInterval(fn){tick=fn;},clearInterval(){tick=null;},
    setTimeout(fn,delay){pending={fn,due:at+delay};},clearTimeout(){pending=null;},
  };
  const state={point:{x:-950,y:50},window:9,owned:true,key:'a',moves:[],stops:0};
  const layout=()=>({panel:{x:0,y:0,width:2560,height:720},key:state.key,others:[{x:-1920,y:0,width:1920,height:1080}]});
  const controller=createCursorReturn({now:()=>at,timers,layout,focus:()=>state.window,read:()=>state.point,
    move:point=>state.moves.push(point),watch:(_,cancel)=>{
      if(!state.owned) return;
      guard=cancel;
      const cleanup=()=>{state.stops++;guard=null;};
      cleanup.owned=()=>state.owned;
      return cleanup;
    }});
  function advance(ms) {
    for(let i=0;i<ms;i++) {
      at++;
      if(at%40===0) tick?.();
      if(pending && pending.due<=at) pending.fn();
    }
  }
  state.start=()=>{advance(200);state.point={x:2559,y:719};controller.contact('start',at);};
  state.end=()=>controller.contact('end',at);
  state.interrupt=()=>guard?.();
  state.advance=advance;
  state.controller=controller;
  state.active=()=>Boolean(tick);
  return state;
}

test('return is off by default and has no idle timer when detached',()=>{
  assert.equal(DEFAULT_APPEARANCE.cursorReturn,false);
  assert.equal(normalizeAppearance({cursorReturn:'true'}).cursorReturn,false);
  const f=fixture();
  assert.ok(!f.active());
  f.controller.attach({});
  f.start();
  f.advance(350);
  f.end();
  f.advance(84);
  assert.deepEqual(f.moves,[]);
  f.advance(1);
  assert.deepEqual(f.moves,[{x:-950,y:50}]);
  assert.equal(f.stops,1);
  f.controller.attach(undefined);
  assert.ok(!f.active());
});

test('missing history, unstable origin, panel origin and stale boundaries never move the cursor',()=>{
  for(const kind of ['short','moving','panel','stale','unknown']) {
    const f=fixture();
    f.controller.attach({});
    if(kind==='short') f.controller.contact('start',1000);
    else {
      if(kind==='panel') f.point={x:12,y:15};
      if(kind==='moving') {
        f.advance(100);f.point={x:-1200,y:30};f.advance(75);f.controller.contact('start',1175);
      } else if(kind==='stale') {f.advance(200);f.controller.contact('start',1000);}
      else {if(kind==='unknown') f.window=null;f.start();}
    }
    f.point={x:44,y:50};
    f.end();f.advance(500);
    assert.deepEqual(f.moves,[],kind);
  }
});

test('mouse, cancelled gestures, unowned input, changed layout or focus always win',()=>{
  for(const kind of ['mouse','late mouse','off panel','focus','layout','cancel','lost ownership','blocked','another tap','disable','timeout','unstable','reload']) {
    const f=fixture();
    f.controller.attach({});
    if(kind==='blocked') f.owned=false;
    f.start();
    if(kind==='mouse') f.interrupt();
    if(kind==='cancel') f.controller.contact('cancel',1200);
    if(kind==='off panel') f.point={x:2560,y:0};
    if(kind==='timeout') f.advance(15001);
    f.end();
    if(kind==='focus') f.window=7;
    if(kind==='layout') f.key='b';
    if(kind==='unstable') f.point={x:20,y:80};
    if(kind==='another tap') f.controller.contact('start',1200);
    if(kind==='late mouse') f.interrupt();
    if(kind==='lost ownership') f.owned=false;
    if(kind==='reload') f.controller.cancel();
    if(kind==='disable') f.controller.attach(undefined);
    f.advance(500);
    assert.deepEqual(f.moves,[],kind);
    assert.equal(f.stops,kind==='blocked'?0:1,kind);
  }
});
