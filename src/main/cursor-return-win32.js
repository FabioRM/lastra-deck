'use strict';

const {fn}=require('./win32');
const {createPanelPointerReader}=require('./panel-pointer-win32');
const {createCursorReturn}=require('./cursor-return');

// Register only for mouse activity during a candidate gesture. No keyboard
// registration, event contents or coordinates are needed. Never take over an
// existing process registration, including usage-page registrations.
function watchMouse(deck,cancel) {
  const handle=deck.getNativeWindowHandle();
  const size=8+handle.length;
  const register=fn('RegisterRawInputDevices');
  const list=fn('GetRegisteredRawInputDevices');
  const message=0xff; // WM_INPUT
  function state() {
    const capacity=64, count=Buffer.alloc(4);
    count.writeUInt32LE(capacity);
    const rows=Buffer.alloc(size*capacity);
    const n=list(rows,count,size);
    if(n>capacity) return 'unknown';
    for(let i=0;i<n;i++) {
      const row=rows.subarray(i*size,(i+1)*size);
      if(row.readUInt16LE()!==1) continue;
      const usage=row.readUInt16LE(2);
      if(usage===0) return 'busy';
      if(usage===2) return row.equals(device) ? 'ours' : 'busy';
    }
    return 'free';
  }
  const device=Buffer.alloc(size);
  device.writeUInt16LE(1);
  device.writeUInt16LE(2,2);
  device.writeUInt32LE(0x100,4); // RIDEV_INPUTSINK
  handle.copy(device,8);
  if(deck.isWindowMessageHooked(message) || state()!=='free') return;
  let active=true;
  const cleanup=()=>{
    if(!active) return;
    active=false;
    try {
      if(state()==='ours') {
        const remove=Buffer.alloc(size);
        device.copy(remove,0,0,4);
        remove.writeUInt32LE(1,4); // RIDEV_REMOVE requires a null target
        register(remove,1,size);
      }
    } finally {
      if(!deck.isDestroyed()) deck.unhookWindowMessage(message);
    }
  };
  cleanup.owned=()=>active && state()==='ours';
  // Do not remove the Electron hook from inside its native callback.
  deck.hookWindowMessage(message,()=>queueMicrotask(()=>{if(active) cancel();}));
  if(!register(device,1,size)) {cleanup();return;}
  return cleanup;
}

function cursorReturnForDeck({focus,layout}) {
  return createCursorReturn({read:createPanelPointerReader(),focus,layout,watch:watchMouse,
    move:({x,y})=>fn('SetPhysicalCursorPos')(x,y)});
}
module.exports={cursorReturnForDeck,watchMouse};
