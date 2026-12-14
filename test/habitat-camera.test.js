'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');

test('habitat pan preserves the aim point and navigation width in both side views',async()=>{
  const {habitatCamera}=await import('../src/renderer/habitat-camera.mjs');
  for(const ratio of [2560/720,720/2560]) for(const section of [true,false]) {
    const fixed=habitatCamera(ratio,section),normal=habitatCamera(ratio,section);
    fixed.camera.updateMatrixWorld();
    const spot=fixed.target.clone().setX(1.5).setZ(2);
    const original=spot.clone().project(fixed.camera);
    normal.pan(15);
    normal.camera.updateMatrixWorld();
    assert.ok(normal.camera.position.x>0 && normal.camera.position.x<=.6);
    assert.ok(Math.abs(spot.clone().project(normal.camera).x-original.x)>.001);
    for(const z of [-18,-5,0,6]) assert.equal(fixed.visibleWidth(z),normal.visibleWidth(z));
    const aim=normal.target.clone().project(normal.camera);
    assert.ok(Math.hypot(aim.x,aim.y)<1e-10);
    assert.equal(fixed.camera.position.x,0);
    normal.pan(0);
    normal.camera.updateMatrixWorld();
    assert.ok(spot.clone().project(normal.camera).distanceTo(original)<1e-10);
  }
});
