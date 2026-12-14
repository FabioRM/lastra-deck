'use strict';

const assert = require('node:assert/strict');
const {test} = require('node:test');
const {validateProfile,toView} = require('../src/main/profile');
const {copy,contrast} = require('../src/shared/key-styles');

const {deckSurface,projectEditingPage}=require('../src/shared/editing-keys');

test('tablet, portrait and native surfaces preserve page bindings and use the short edge',()=>{
  const keys=Array.from({length:24},(_,i)=>({id:String(i)}));
  for (const [width,height] of [[2560,720],[720,2560],[1024,768],[768,1024],[1280,800],[800,1280],[1920,1080]]) {
    const surface=deckSurface(width,height);
    assert.ok(Math.abs(width/height-surface.width/surface.height)<0.002);
    assert.equal(surface.portrait,height>width);
    assert.equal(surface.tablet,Math.max(width,height)/Math.min(width,height)<=2);
    const projected=projectEditingPage({cols:8,rows:3},keys,[],surface.portrait);
    const ids=projected.sheets.flatMap(sheet=>sheet.keys.filter(({index})=>index!==null).map(({index})=>keys[index].id));
    assert.deepEqual(ids,keys.map(key=>key.id));
  }
});

const style = {start:'#103050',end:'#205040',position:'top',size:'normal',attention:'blink'};
const profile = {
  keys:[{id:'one',label:'One',icon:'play',surfaceStyle:style,action:{type:'media',key:'playpause'}}],
  keyStyles:[{name:'Dark',style}],
};

test('key styles preserve presentation, share no action data and validate saved presets and images',()=>{
  const ready=validateProfile(profile);
  assert.deepEqual(ready.keyStyles,profile.keyStyles);
  assert.deepEqual(toView(ready).slots[0].surfaceStyle,style);
  assert.equal(toView(ready).keyStyles,undefined);
  for (const change of [{start:'red'},{end:'black'},{attention:'flash'},{size:22},{position:'left'},
    {backdrop:'file:///image.png'},{backdrop:'data:image/png;base64,AAAA'},{action:{}}]) {
    const invalid={...style,...change};
    assert.throws(()=>validateProfile({...profile,keyStyles:[{name:'x',style:invalid}]}));
    assert.throws(()=>validateProfile({...profile,keys:[{...profile.keys[0],surfaceStyle:invalid}]}));
  }
  assert.throws(()=>validateProfile({...profile,keyStyles:[...profile.keyStyles,{name:' dark ',style}]}));
});

test('each gradient gets an accessible foreground or solid label backing',()=>{
  assert.equal(contrast(style).ink,'#ffffff');
  assert.equal(contrast({start:'#ffffff'}).ink,'#000000');
  assert.equal(contrast({start:'#ffffff',end:'#000000'}).plate,true);
  assert.equal(contrast({...style,backdrop:'image'}).plate,true);
  for (const start of ['#ffccdd','#55ff33','#0000cc','#777777']) {
    assert.ok(contrast({...style,start}).ratio>=4.5);
  }
});

test('style copies skip empty cells and leave linked behaviour and each placement independent',()=>{
  const keys=[{id:'a',controlId:'c'},null,{id:'b',controlId:'c'}];
  copy(keys,style);
  keys[0].surfaceStyle.start='#ababab';
  assert.equal(keys[2].surfaceStyle.start,style.start);
  assert.equal(keys[0].controlId,'c');
  copy(keys,null);
  assert.deepEqual(keys,[{id:'a',controlId:'c'},null,{id:'b',controlId:'c'}]);
});
