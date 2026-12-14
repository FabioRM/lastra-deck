'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {radialLayout,normalized} = require('../src/renderer/touch-tools');
const {normalizeWidgetInstances} = require('../src/main/widgets');

test('wheel targets stay inside either orientation near every edge and cancel at the centre or outside',() => {
  for (const [width,height] of [[2560,720],[720,2560],[1280,360],[360,1280]]) {
    for (const x of [1,width/2,width-1]) for (const y of [1,height/2,height-1]) {
      for (let count = 1; count <= 6; count++) {
        const {points,pick,cx,cy,size} = radialLayout(width,height,x,y,count);
        assert.equal(pick(cx,cy),-1);
        assert.equal(pick(cx+size,cy),-1);
        for (const [i,p] of points.entries()) {
          assert.equal(pick(p.x,p.y),i);
          assert.ok(p.x-size*0.15>=0 && p.x+size*0.15<=width);
          assert.ok(p.y-size*0.11>=0 && p.y+size*0.11<=height);
        }
      }
    }
  }
});

test('XY normalizes captured contacts at the boundaries and flips the vertical axis',() => {
  const box = {left:50,top:30,width:200,height:100};
  assert.deepEqual(normalized(box,{clientX:-50,clientY:20}),{x:0,y:1});
  assert.deepEqual(normalized(box,{clientX:500,clientY:250}),{x:1,y:0});
  assert.deepEqual(normalized(box,{clientX:100,clientY:80}),{x:0.25,y:0.5});
});

test('modifier and radial shortcuts can only select existing gestures and positions',() => {
  const widget = (type,settings) => normalizeWidgetInstances([{id:'control',type,settings}])[0];
  assert.equal(widget('touch-layer',{gesture:'double'}).settings.gesture,'double');
  assert.equal(widget('quick-wheel',{}).settings.start,1);
  assert.throws(() => widget('touch-layer',{gesture:'confirm'}));
  assert.throws(() => widget('quick-wheel',{start:0}));
  assert.throws(() => widget('multi-pad',{action:'run'}));
});
