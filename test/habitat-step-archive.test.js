'use strict';
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const test=require('node:test');
const root=path.resolve(__dirname,'..','docs','habitat-studies');

test('offline foot study preserves both 12-frame strips and fixed simulation timing for every land habitat',()=>{
  const html=fs.readFileSync(path.join(root,'steps.html'),'utf8');
  const menu=html.split('<select id="species"')[1].split('</select>')[0];
  const ids=Array.from(menu.matchAll(/<option value="(\w+)"/g),match=>match[1]);
  const habitats=new Set();
  for(const id of ids) {
    const folder=path.join(root,id);
    const info=JSON.parse(fs.readFileSync(path.join(folder,'timing.json'),'utf8'));
    assert.equal(info.focus,id);
    assert.ok(Number.isInteger(info.seed));
    assert.equal(info.camera,'fixed');
    assert.equal(info.textures,false);
    assert.equal(info.rate,'30');
    assert.equal(info.frames.length,12);
    assert.ok(info.frames.some(frame=>frame.state==='walk'));
    for(const [index,frame] of info.frames.entries()) {
      assert.equal(frame.frame,(index+1)*2);
      assert.ok(Number.isFinite(frame.x) && Number.isFinite(frame.z));
    }
    const strips=['before','after'].map(name=>fs.readFileSync(path.join(folder,name+'.webp')));
    assert.ok(!strips[0].equals(strips[1]),id);
    for(const strip of strips) {
      assert.equal(strip.toString('ascii',0,4),'RIFF');
      assert.equal(strip.toString('ascii',8,12),'WEBP');
      assert.equal(strip.readUInt32LE(4)+8,strip.length);
    }
    habitats.add(info.habitat);
  }
  assert.equal(ids.length,5);
  assert.deepEqual([...habitats].sort(),['alien','paludarium','rainforest','terrarium','vivarium']);
});
