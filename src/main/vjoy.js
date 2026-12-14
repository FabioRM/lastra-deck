'use strict';

const AXES = { X:0x30, Y:0x31, Z:0x32, RX:0x33, RY:0x34, RZ:0x35 };

function settings(env) {
  const { LASTRA_VJOY_DLL:file, LASTRA_VJOY_GAME:game, LASTRA_VJOY_MAPPING:map }=env;
  const [device,button,axis,dead,...extra]=String(map).split(',');
  if (!/^[a-z]:[\\/].*[\\/]vJoyInterface\.dll$/i.test(file) || !/^[a-z0-9 _.-]+\.exe$/i.test(game)
      || !/^(?:[1-9]|1[0-6])$/.test(device) || !/^[1-9]\d{0,2}$/.test(button) || +button>128
      || !Object.hasOwn(AXES,axis) || !/^(?:\d|[12]\d|30)$/.test(dead) || extra.length) return null;
  return {file,game:game.toLowerCase(),device:+device,button:+button,axis,dead:+dead};
}

function calibrate(value,min,max,dead) {
  if (!Number.isFinite(value) || Math.abs(value)>1) throw Error('Invalid axis');
  const scaled=Math.sign(value)*Math.max(0,Math.abs(value)-dead/100)/(1-dead/100);
  return Math.round(min+(scaled+1)*(max-min)/2);
}

function connect({file,device,button,axis,dead}) {
  const dll=require('koffi').load(file);
  const enabled=dll.func('int vJoyEnabled(void)');
  const match=dll.func('int DriverMatch(_Out_ uint16_t *dll, _Out_ uint16_t *driver)');
  const status=dll.func('int GetVJDStatus(unsigned int id)');
  const count=dll.func('int GetVJDButtonNumber(unsigned int id)');
  const exists=dll.func('int GetVJDAxisExist(unsigned int id, unsigned int axis)');
  const acquire=dll.func('int AcquireVJD(unsigned int id)');
  const release=dll.func('void RelinquishVJD(unsigned int id)');
  const minimum=dll.func('int GetVJDAxisMin(unsigned int id, unsigned int axis, _Out_ int32_t *value)');
  const maximum=dll.func('int GetVJDAxisMax(unsigned int id, unsigned int axis, _Out_ int32_t *value)');
  const setAxis=dll.func('int SetAxis(int32_t value, unsigned int id, unsigned int axis)');
  const setButton=dll.func('int SetBtn(int value, unsigned int id, uint8_t button)');
  const code=AXES[axis],min=[0],max=[0],version=[0],driver=[0];
  if (!enabled() || !match(version,driver) || status(device)!==1 || count(device)<button ||
      !exists(device,code) || !minimum(device,code,min) || !maximum(device,code,max)
      || max[0]<=min[0] || !acquire(device)) throw Error('vJoy unavailable');
  let closed=false;
  function close() {
    if (closed) return;
    closed=true;
    try { setButton(0,device,button); }
    finally {
      try { setAxis(calibrate(0,min[0],max[0],dead),device,code); }
      finally { release(device); }
    }
  }
  function update(value,pressed) {
    if (closed || typeof pressed!=='boolean' || status(device)!==0 ||
        !setAxis(calibrate(value,min[0],max[0],dead),device,code) || !setButton(+pressed,device,button)) {
      close();
      throw Error('vJoy disconnected');
    }
  }
  try { update(0,false); } catch (error) { close(); throw error; }
  return { update,close,range:[min[0],max[0]],version:version[0] };
}

module.exports={ settings,calibrate,connect };
