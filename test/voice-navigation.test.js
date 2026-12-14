'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {PassThrough}=require('node:stream');
const {setImmediate:next}=require('node:timers/promises');
const {VoiceNavigation,phrases}=require('../src/main/voice-navigation');

const start={action:'start',language:'en',token:'sample'};
function fixture(t) {
  const events=[];
  const child=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),kill(){events.push('closed');}});
  const host=new VoiceNavigation({platform:'win32',allowed:()=>true,compile:async()=>'helper',ready:token=>events.push(token),
    launch:(exe,args,options)=>{
      assert.equal(exe,'helper');
      assert.deepEqual(args,['en','hold']);
      assert.ok(options.windowsHide);
      events.push('launched');
      return child;
    }});
  t.after(()=>host.stop());
  return {events,child,host};
}

test('speech only recognises a predefined index from an active hold and always closes the child',async t=>{
  const {events,child,host}=fixture(t);
  assert.deepEqual(events,[]);
  const pending=host.request(start);
  await next();
  assert.equal((await host.request({...start,token:'other'})).status,'unavailable');
  const grammar=Buffer.from(child.stdin.read().toString().split('\n')[0],'base64').toString().split('|');
  assert.deepEqual(grammar,Object.values(phrases.en));
  assert.deepEqual(Object.keys(phrases.en),Object.keys(phrases.it));
  child.stdout.write('listening\n0\n');
  assert.deepEqual(await pending,{status:'recognized',intent:'keys',label:'show keys'});
  assert.deepEqual(events,['launched','sample','closed']);
});

test('release while preparing cannot open a microphone later',async t=>{
  const {events,host}=fixture(t);
  const pending=host.request(start);
  host.request({action:'stop',token:start.token});
  await next();
  assert.deepEqual(events,[]);
  assert.equal((await pending).status,'cancelled');
});

test('old tokens cannot stop a later hold, hiding the panel invalidates late results',async t=>{
  const {events,child,host}=fixture(t);
  const pending=host.request(start);
  await next();
  host.request({action:'stop',token:'old'});
  assert.deepEqual(events,['launched']);
  host.allowed=()=>false;
  child.stdout.write('listening\n1\n');
  assert.equal((await pending).status,'cancelled');
  assert.equal((await host.request(start)).status,'unavailable');
});

test('missing recognizers and malformed results never dispatch free text',async t=>{
  for (const [result,status] of [['missing','missing'],['2','unavailable'],['listening\n99','unavailable'],['listening\nnot a command','unavailable']]) {
    const {host,child}=fixture(t);
    const pending=host.request(start);
    await next();
    child.stdout.write(result+'\n');
    assert.deepEqual(await pending,{status});
  }
});
