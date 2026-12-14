'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');

function walker() {
  return {visible:true,info:{movement:'walk'},velocity:.5,scale:.7,stride:.6,
    footIndex:1,renderPosition:{x:1,z:2},shownYaw:Math.PI-.02,shownBeat:0,shownSteps:[.1,.7],
    footOffsets:new Float32Array(12)};
}

// Reconstruct a sole away from both the root and the centre line. The sole
// rotates about the hip before receiving the stride and residual offsets.
function sole(a) {
  const phase=a.shownBeat/(2*Math.PI),[dx,dz,turn]=a.footOffsets.subarray(6);
  const x=.2,z=.33,yaw=a.shownYaw,angle=yaw-phase*a.shownSteps[0]-turn;
  const along=a.stride*(.31-phase)*a.shownSteps[1]+dx;
  return [a.renderPosition.x+a.scale*(Math.cos(angle)*x+Math.sin(angle)*z+Math.cos(yaw)*along+Math.sin(yaw)*dz),
    a.renderPosition.z+a.scale*(-Math.sin(angle)*x+Math.cos(angle)*z-Math.sin(yaw)*along+Math.cos(yaw)*dz)];
}

test('ground contact survives braking, lateral motion and heading wrap',async()=>{
  const {plantFeet}=await import('../src/renderer/habitat-footing.mjs');
  const a=walker();
  plantFeet(a);
  const start=sole(a);
  a.shownBeat=.36*Math.PI;
  a.shownYaw=-Math.PI+.09;
  a.shownSteps=[.16,.5];
  a.renderPosition.x-=.04;
  a.renderPosition.z+=.02;
  plantFeet(a);
  const end=sole(a);
  assert.ok(Math.hypot(end[0]-start[0],end[1]-start[1])<1e-6);
  assert.ok(a.footOffsets.slice(0,6).every(n=>n===0));
});

test('a deflection is limited and releases in swing even across skipped frames',async()=>{
  const {plantFeet}=await import('../src/renderer/habitat-footing.mjs');
  const a=walker();
  plantFeet(a);
  a.renderPosition.x+=4;
  a.shownBeat=.55*2*Math.PI;
  a.shownYaw=.4;
  plantFeet(a);
  const data=a.footOffsets.subarray(6);
  const distance=()=>Math.hypot(data[0],data[1]);
  assert.ok(Math.abs(distance()-.24*a.stride)<1e-6);
  assert.ok(Math.abs(data[2])<.361);
  a.shownBeat=.81*2*Math.PI;
  plantFeet(a);
  assert.ok(Math.abs(distance()-.12*a.stride)<1e-6);
  a.shownBeat=2.3*2*Math.PI;
  plantFeet(a);
  assert.equal(distance(),0);
  assert.equal(data[2],0);
});

test('the walking harlequin takes small steps around the outside of a retreating turn',async()=>{
  const {auditFeet}=await import('../scripts/foot-contact-audit.mjs');
  const rows=auditFeet('rainforest',32356,3,{rate:'30',dense:true,smart:true});
  const frog=rows.find(row=>row.id==='harlequinFrog');
  assert.ok(frog && frog.stances>=12,'measure both animals through the initial turn');
  assert.ok(frog.p95<.1,'planted feet stay within a tenth of a stride in the turn');
});

test('leaving the ground invalidates both anchors before the next step',async()=>{
  const {plantFeet}=await import('../src/renderer/habitat-footing.mjs');
  for(const reason of [{visible:false},{onSupport:true},{web:true},{stemClimb:{}},{buzz:true},
    {velocity:0},{amphibious:true,paddle:.4},{facingOffset:Math.PI/2}]) {
    const a=walker();
    plantFeet(a);
    a.renderPosition.z-=.1;
    plantFeet(a);
    assert.ok(a.footOffsets.some(n=>n!==0));
    Object.assign(a,reason);
    plantFeet(a);
    assert.ok(a.footOffsets.every(n=>n===0));
    assert.equal(a.soles,null);
  }
});
