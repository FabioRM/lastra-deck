import * as THREE from '../../node_modules/three/build/three.module.js';

// Read the displayed water disc, including editor rotation and size.
// A small bowl remains a drinking spot. A crossing needs room for
// the animal plus a clear stretch of bank on the far side.
export function wallowRoute(node,a,floorAt,visibleWidth) {
  const film=node.getObjectByName('oval/gem');
  if(!film?.isInstancedMesh) return null;
  node.updateWorldMatrix(true,true);
  const matrix=new THREE.Matrix4();
  film.getMatrixAt(0,matrix);
  matrix.premultiply(film.matrixWorld);
  const centre=new THREE.Vector3().setFromMatrixPosition(matrix);
  const radius=new THREE.Vector3().setFromMatrixScale(matrix).x;
  const tapir=a.info.id==='lowlandTapir', iguana=a.info.id==='greenIguana', frog=a.info.id==='harlequinFrog';
  if(radius<(tapir ? a.front : frog ? .6 : 1.25)) return null;
  const yaw=node.rotation.y, dx=Math.cos(yaw), dz=-Math.sin(yaw);
  const shore=radius*1.4+Math.max(a.front,a.halfX)+.55;
  const point=d=>({x:centre.x+d*dx,z:centre.z+d*dz});
  const start=point(-shore), end=point(shore);
  for(const p of [start,end]) if(Math.abs(p.x)>visibleWidth(p.z)*.85 || p.z>5.8 || p.z< -12) return null;
  if(iguana && (!a.onSupport || a.support?.kind!=='wood' || a.base<centre.y+.35 ||
      Math.hypot(a.x-centre.x,a.z-centre.z)>5.5)) return null;
  const mode=tapir?'bathe':frog?'wave':iguana?'dive':'sprint';
  const base=floorAt(start.x,start.z)-a.sole;
  return {node,centre,radius,mode,shore,dx,dz,yaw,start,end,base,age:0,
    x0:a.x,y0:a.base,z0:a.z,wait:iguana ? 3 : .5};
}

export function wallowStep(a,dt,floorAt,onContact) {
  const b=a.bath, {mode,centre,shore,radius,dx,dz}=b;
  b.age+=dt;
  const dive=mode==='dive', bathe=mode==='bathe', wave=mode==='wave';
  const facing=wave && b.called && b.back ? b.yaw+Math.PI : b.yaw;
  const turn=Math.atan2(Math.sin(facing-a.heading),Math.cos(facing-a.heading));
  a.heading+=THREE.MathUtils.clamp(turn,-2.5*dt,2.5*dt);
  a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
  if(b.age<b.wait) { a.rest=b.wait-b.age+.05; return false; }
  const time=b.age-b.wait;
  const speed=bathe ? .82 : wave ? .54 : dive ? 1.12 : 3.8;
  const inTime=shore/speed;
  const hold=bathe ? 4.5 : wave ? 3.4 : 0;
  let d=-shore+Math.min(time,inTime)*speed+Math.max(0,time-inTime-hold)*speed;
  if(wave) {
    const stop=-radius*1.32-a.front;
    const reach=(shore+stop)/speed;
    d=stop-Math.max(0,reach-time,time-reach-hold-1.3)*speed;
    if(time>=reach && !b.called) { b.called=true; a.gesturePending={name:'wave',free:true}; }
    if(time>reach+hold) b.back=true;
  }
  if(dive) d=-radius*.42+Math.max(0,time-1.25)*speed;
  const done=wave ? d<=-shore && b.called : d>=shore;
  d=THREE.MathUtils.clamp(d,-shore,shore);
  a.x=centre.x+dx*d; a.z=centre.z+dz*d;
  a.floor=floorAt(a.x,a.z);
  const ground=a.floor-a.sole;
  // The slope of the rim, then immersion towards the centre of the pool.
  const inside=1-THREE.MathUtils.smoothstep(Math.abs(d),radius*.58,radius*1.09);
  const rim=1-THREE.MathUtils.smoothstep(Math.abs(d),radius*1.05,shore);
  const level=centre.y-a.sole-(bathe ? .72*a.maxY : dive ? .42*a.maxY : 0)*inside;
  a.base=THREE.MathUtils.lerp(ground,level,rim);
  a.pitch=mode==='sprint' ? .42*rim : bathe ? .19*inside : 0;
  if(dive && time<1.25) {
    const u=time/1.25;
    a.x=THREE.MathUtils.lerp(b.x0,a.x,u); a.z=THREE.MathUtils.lerp(b.z0,a.z,u);
    a.base=THREE.MathUtils.lerp(b.y0,a.base,u)+.44*Math.sin(Math.PI*u);
    a.pitch=-.48*Math.sin(Math.PI*u);
    a.floor=floorAt(a.x,a.z);
  }
  b.offGround=inside>0 || (dive && time<1.25);
  const immersed=inside>.4 && (!dive || time>=1.25);
  if(immersed && time>=(b.rippleAt ?? 0)) {
    onContact?.(a.x,centre.y,a.z,a.scale);
    b.rippleAt=time+(bathe ? .8 : dive ? .37 : .11);
    if(bathe && !b.called) { b.called=true; a.gesturePending={name:'tap',free:true}; }
  }
  const travel=Math.hypot(a.x-a.oldX,a.z-a.oldZ);
  a.velocity=travel/dt; a.amplitude=THREE.MathUtils.lerp(a.amplitude,Math.min(1,a.velocity/speed),.22);
  a.beat+=Math.PI*2*travel/Math.max(.15,a.stride*a.scale);
  a.rest=travel<1e-5 ? .2 : 0; a.y=a.base;
  return done;
}
