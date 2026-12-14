'use strict';

// Only the main process chooses a destination, from its own physical pixel
// samples. The isolated preload reports the first and last trusted contacts.
function createCursorReturn({read,focus,layout,watch,move,now=Date.now,timers=globalThis}) {
  let deck, poll, pending, timeout, stop;
  const samples=[];
  const on=(point,box)=>point && point.x>=box.x && point.x<box.x+box.width &&
    point.y>=box.y && point.y<box.y+box.height;
  const near=(a,b)=>a && b && Math.hypot(a.x-b.x,a.y-b.y)<=3;
  function cancel() {
    pending=undefined;
    samples.length=0;
    timers.clearTimeout(timeout);
    timeout=undefined;
    const cleanup=stop;
    stop=undefined;
    cleanup?.();
  }
  function sample() {
    try {
      const row={at:now(),point:read(),window:focus()};
      if(pending) {
        const {panel,home,window,release}=pending;
        if(!row.point || row.window!==window || (!on(row.point,panel) && !near(row.point,home)) ||
            (release && !near(row.point,release))) cancel();
      } else {
        samples.push(row);
        if(samples.length>9) samples.shift();
      }
    } catch { cancel(); }
  }
  function attach(next) {
    if(deck===next) return;
    cancel();
    timers.clearInterval(poll);
    deck=next;
    if(deck) poll=timers.setInterval(sample,40);
  }
  function finish() {
    try {
      if(!pending || !pending.release || now()-pending.end>200) return;
      const current=layout(deck);
      const {key,panel,window,home,release}=pending;
      if(current?.key!==key || !current.others.some(box=>on(home,box)) ||
         focus()!==window || !stop?.owned()) return;
      const position=read();
      if(on(position,panel) && near(position,release)) move(home);
    } finally { cancel(); }
  }
  function contact(kind,at) {
    try {
      if(!deck || !Number.isFinite(at) || at>now()+10 || now()-at>125) return cancel();
      if(kind==='start' && !pending) {
        const current=layout(deck);
        if(!current) return cancel();
        const before=samples.filter(row=>row.at>=at-200 && row.at<=at-35);
        const base=before.at(-1);
        if(before.length<3 || at-base.at>95 || base.window==null || !base.point ||
          !current.others.some(box=>on(base.point,box)) || on(base.point,current.panel) ||
          before.some(row=>row.window!==base.window || !near(row.point,base.point))) return cancel();
        const valid=row=>row.window===base.window && (near(row.point,base.point) || on(row.point,current.panel));
        if(!samples.filter(row=>row.at>base.at).every(valid) || !valid({point:read(),window:focus()})) return cancel();
        pending={key:current.key,panel:current.panel,home:base.point,window:base.window,start:at};
        stop=watch(deck,cancel);
        if(!stop) return cancel();
        timeout=timers.setTimeout(cancel,15000);
      } else if(kind==='end' && pending && !pending.release && at>=pending.start) {
        const point=read();
        if(!on(point,pending.panel) || focus()!==pending.window) return cancel();
        pending.release=point;
        pending.end=now();
        timers.clearTimeout(timeout);
        timeout=timers.setTimeout(()=>{try{finish();}catch{cancel();}},85);
      } else cancel();
    } catch { cancel(); }
  }
  return {attach,cancel,contact};
}
module.exports={createCursorReturn};
