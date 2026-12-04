import * as THREE from '../../node_modules/three/build/three.module.js';

// Sources are persistent objects. A slot fades out before it moves to a new
// source, so changing priorities cannot sweep a detached light across the scene.
export function movingHabitatLights(scene, sources, count, {stationary = false, receivers = []} = {}) {
  const slots=Array.from({length:Math.min(count,sources.length)},()=>{
    const light=new THREE.PointLight(0xffffff,0,1,2);
    light.userData.stationaryGlow = stationary;
    light.visible=false;
    scene.add(light);
    return {light,owner:null,next:null,weight:0};
  });
  let untilSelection=0;
  return (dt,glow)=>{
    if(!slots.length) return;
    if(glow<=0) {
      for(const slot of slots) {slot.light.visible=false;slot.weight=0;}
      untilSelection=0;
      return;
    }
    untilSelection-=dt;
    if(untilSelection<=0) {
      untilSelection=.40;
      // Favour larger nearby sources. Retain the current owner if candidates
      // are close in importance and distribute the slots across the panorama.
      const chosen=[];
      for(const slot of slots) {
        let best=null, score=0;
        for(const candidate of sources) {
          if(!candidate.visible() || chosen.includes(candidate)) continue;
          const p=candidate.position;
          let priority=candidate.power/(1+.012*(17-p.z)**2+.0015*p.x*p.x);
          // Prioritize lights that can actually illuminate a nearby resident.
          let proximity=0;
          for(const receiver of receivers) {
            const distance=p.distanceToSquared(receiver);
            if(distance>.12) proximity=Math.max(proximity,1-distance/(candidate.radius*candidate.radius));
          }
          priority*=1+2*proximity;
          if(slot.owner===candidate) priority*=1.35;
          for(const other of chosen) if(other.position.distanceToSquared(p)<16) priority*=.4;
          if(priority>score) {best=candidate;score=priority;}
        }
        slot.next=best;
        if(best) chosen.push(best);
      }
    }
    for(const slot of slots) {
      if(dt===0) {slot.owner=slot.next;slot.weight=slot.owner?1:0;}
      if(slot.next!==slot.owner) {
        slot.weight=Math.max(0,slot.weight-dt*3.5);
        if(slot.weight===0) slot.owner=slot.next;
      } else slot.weight=Math.min(1,slot.weight+dt*2.7);
      const source=slot.owner, light=slot.light;
      light.visible=Boolean(source?.visible());
      if(source) {
        light.position.copy(source.position);
        light.color.copy(source.color);
        light.distance=source.radius;
        const near=Math.max(.12,source.radius*.10);
        if(light.castShadow && light.shadow.camera.near!==near) {
          // Keep the near plane outside the emitting body (whose centre contains the light).
          light.shadow.camera.near=near;
          light.shadow.camera.updateProjectionMatrix();
        }
        light.intensity=slot.weight*glow*source.power*(source.pulse??1);
      }
    }
  };
}
