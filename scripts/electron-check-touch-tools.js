'use strict';

const assert = require('node:assert/strict');
const {setTimeout:wait} = require('node:timers/promises');

function setup(window,document) {
  const tools = window.LastraTouchTools;
  const host = document.createElement('div');
  Object.assign(host.style,{position:'fixed',inset:'0',zIndex:'90',display:'grid',gridTemplateColumns:'160px 1fr 160px',background:'#222'});
  const make = (name,settings) => tools.renderers[name]({id:name,type:name,settings}).root;
  const pad = make('multi-pad',{});
  const wheel = make('quick-wheel',{start:1});
  const layer = make('touch-layer',{gesture:'hold'});
  host.append(layer,pad,wheel);
  document.body.append(host);
  const values = [];
  const actions = [];
  const key = document.createElement('button');
  key.className = 'key';
  const restore = tools.attach(kind => ['One','Two','Three','Four','Five','Six'].map(label =>
    ({key,label,run:() => actions.push(kind + label)})));
  host.addEventListener('lastra:pad',event => values.push(event.detail));
  window.touchProbe = {values,actions,key,restore,host};
  function point(el,id) {
    const b = el.getBoundingClientRect();
    return {x:Math.floor(b.left+b.width/2),y:Math.floor(b.top+b.height/2),id};
  }
  return {axes:[...pad.querySelectorAll('.touch-axis')].map((el,i) => point(el,i+1)),
    wheel:point(wheel.querySelector('button'),5),layer:point(layer.querySelector('button'),4)};
}

module.exports = async function check(deck) {
  const wc = deck.webContents;
  const read = source => wc.executeJavaScript(source);
  const {axes,wheel,layer} = await read('(' + setup.toString() + ')(window,document)');
  wc.debugger.attach();
  async function touch(type,touchPoints) {
    await wc.debugger.sendCommand('Input.dispatchTouchEvent',{type,touchPoints});
    await wait(60);
  }
  try {
    await touch('touchStart',[layer,...axes]);
    assert.ok(await read('!!window.touchProbe.key.dataset.layer'));
    await read('window.LastraTouchTools.combo(window.touchProbe.key)()');
    await touch('touchMove',[layer,...axes.map((p,i) => ({...p,y:p.y + (i ? 60 : -60),x:i===2?p.x+60:p.x}))]);
    const sample = await read('window.touchProbe.values.at(-1)');
    assert.ok(sample.a > 0.5 && sample.b < 0.5 && sample.x > 0.5 && sample.y < 0.5,JSON.stringify(sample));
    await touch('touchCancel',[]);
    assert.equal(await read('window.touchProbe.values.filter(row => row.phase === "cancel").length'),3);
    assert.equal(await read('window.LastraTouchTools.combo(window.touchProbe.key)'),null);
    await touch('touchStart',[wheel]);
    const target = await read(`(() => {
      const keys = [...document.querySelectorAll('.touch-wheel button')].map(key => key.getBoundingClientRect());
      if (keys.length !== 7 || keys.some(r => r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight)) throw Error('Wheel outside deck');
      return {id:5,x:Math.floor(keys[0].x + keys[0].width/2),y:Math.floor(keys[0].y + keys[0].height/2)};
    })()`);
    await touch('touchMove',[target]);
    await touch('touchEnd',[]);
    assert.deepEqual(await read('window.touchProbe.actions'),['holdOne','tapOne']);
    await touch('touchStart',[wheel]);
    await touch('touchCancel',[]);
    assert.equal(await read("!!document.querySelector('.touch-wheel')"),false);
    const points = await read(`(() => {
      const probe = window.touchProbe;
      probe.calls = [];
      const record = async (...args) => { probe.calls.push(args); return true; };
      const tools = window.LastraTouchTools.renderers;
      const pad = tools.trackpad({id:'test',type:'trackpad',settings:{}},record);
      const key = tools['held-key']({id:'testkey',type:'held-key',settings:{key:'F13'}},record);
      probe.host.replaceChildren(pad.root,key.root);
      probe.host.style.gridTemplateColumns = '3fr 1fr';
      return ['move','left','key'].map((name,i) => {
        const rect = probe.host.querySelector('[data-contact=' + name + ']').getBoundingClientRect();
        return {id:i+1,x:Math.floor(rect.x+rect.width/2),y:Math.floor(rect.y+rect.height/2)};
      });
    })()`);
    await touch('touchStart',points);
    await touch('touchMove',points.map((p,i) => i ? p : {...p,x:p.x+48,y:p.y-20}));
    await touch('touchCancel',[]);
    const calls = await read('window.touchProbe.calls');
    const starts = calls.filter(([phase]) => phase === 'begin');
    assert.deepEqual(starts.map(call => call[4]).sort(),['key','left','move']);
    assert.ok(calls.some(([phase,,x,y]) => phase === 'update' && x > 40 && y < -12));
    for (const [,token] of starts) {
      assert.equal(calls.filter(([phase,t]) => phase === 'end' && t === token).length,1);
    }
    assert.equal(await read("window.lastra.touchControl('begin','unknown','missing','held-key','key')"),false);
    console.log('Simultaneous modifier, faders, XY, wheel, trackpad drag, held key and cancellation verified.');
  } finally {
    wc.debugger.detach();
    await read('window.LastraTouchTools.cancel(); window.LastraTouchTools.attach(window.touchProbe.restore); window.touchProbe.host.remove(); delete window.touchProbe;');
  }
};
