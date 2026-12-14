'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {PassThrough}=require('node:stream');
const {ResolveReader,reading}=require('../src/main/resolve-reader');

test('only opt-in absolute Windows Python paths launch the read-only reader',()=>{
  let launched=false;
  for (const python of ['', 'python.exe','C:\\apps\\different.exe','\\\\server\\share\\python.exe']) {
    const reader=new ResolveReader({python,start(){launched=true;}});
    assert.equal(reader.read(),null);
    reader.stop();
  }
  assert.equal(launched,false);
  for (const timecode of ['text','01:60:09:10','01:40:90;00','11:04:36:0']) assert.equal(reading({timecode,motion:'still'}),null);
});

test('one child serves bounded reads, discards unneeded metadata and stops on timeout or exit',t=>{
  let now=0;
  const children=[];
  const reader=new ResolveReader({python:'C:\\Python314\\python.exe',now:()=>now,start(_file,args,options){
    assert.ok(args.includes('-I') && options.windowsHide);
    const child=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),kill(){this.killed=true;}});
    children.push(child);
    return child;
  }});
  t.after(()=>reader.stop());
  assert.equal(reader.read(),null);
  const [child]=children;
  assert.equal(child.stdin.read().toString(),'read\n');
  child.stdout.write('{"motion":"still","timecode":"01:02:03;');
  assert.equal(reader.read(),null);
  child.stdout.write('04","name":"private"}\r\n');
  assert.deepEqual(reader.read(),{motion:'still',timecode:'01:02:03;04'});
  assert.equal(child.stdin.read(),null);
  now=400;
  reader.read();
  assert.equal(child.stdin.read().toString(),'read\n');
  now=2400;
  assert.equal(reader.read(),null);
  now=3700;
  assert.equal(reader.read(),null);
  assert.equal(child.killed,true);
  child.stdout.write('{"motion":"changed","timecode":"01:02:03;05"}\n');
  now=20000;
  assert.equal(reader.read(),null);
  assert.equal(children.length,2);
  children[1].stdout.write('X'.repeat(513));
  assert.equal(children[1].killed,true);
});
