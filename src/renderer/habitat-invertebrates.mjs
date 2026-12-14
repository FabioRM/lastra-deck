import * as THREE from '../../node_modules/three/build/three.module.js';
import { sampleHabitatSupport } from './habitat-supports.mjs';

// Each butterfly uses a separate foothold. A group can roost along
// one piece of wood without assigning its midpoint to every member.
const visits={
  blueMorpho:['cocoaPods'], owlButterfly:['forestLog','epiphyte'],
  postman:['liana','forestLog'], birdwing:['clayLick','tapirPool'],
};
const slots=[.5,.1,.9];
const safeGap=.68;

export function forestInvertebrates({actors,supports,decorations,visibleWidth,ecology}) {
  const box=new THREE.Box3(), ray=new THREE.Raycaster(), point=new THREE.Vector3();
  const tops=new Map(), fields=new Map();
  ray.ray.direction.set(0,-1,0);
  // Pods and the water in a bowl do not have a walking route. Find
  // their exposed surface once, and discard it after a furniture edit.
  function top(node) {
    if(tops.has(node)) return tops.get(node);
    box.setFromObject(node);
    let best;
    samples: for(const dx of [0,-.22,.22,-.45,.45]) for(const dz of [0,.24,-.24]) {
      ray.ray.origin.set(node.position.x+dx*node.scale.x,box.max.y+.3,node.position.z+dz*node.scale.z);
      const hit=ray.intersectObject(node,true)[0];
      if(hit && (!best || hit.point.y>best.y)) best=hit.point;
      if(best && node.name==='tapirPool') break samples;
    }
    tops.set(node,best);
    return best;
  }
  function free(a,p) {
    return Math.abs(p.x)<visibleWidth(p.z)*.9 && p.z<6.2 && p.z>-14 &&
      !actors.some(b=>a!==b && b.visible && b.support && b.support.center.distanceTo(p)<safeGap);
  }
  function perch(a,clock,day) {
    const id=a.info.id, kinds=visits[id];
    if(!kinds || a.support || clock<(a.forageAt ?? 0) || id==='postman' && day>.48 || id==='owlButterfly' && day>.64) return;
    a.forageAt=clock+4;
    let place,node,parent;
    const roost=id==='postman' && actors.find(b=>b.info.id===id && b.support?.parent)?.support.parent;
    const paths=id==='postman' ? supports.filter(p=>kinds.includes(p.piece) || p.kind==='wood' && !p.furniture && p.length>1.8)
      .sort((a,b)=>Number(b===roost)-Number(a===roost) || Number(b.furniture)-Number(a.furniture)) : supports;
    for(const route of paths) {
      if(route.only || route.taken || (!kinds.includes(route.piece) && !(id==='postman' && route.kind==='wood' && !route.furniture && route.length>1.8))) continue;
      for(const t of slots) {
        sampleHabitatSupport(route,t,point);
        if(!free(a,point)) continue;
        place=point.clone(); parent=route; node=route.node;
        break;
      }
      if(place) break;
    }
    if(!place && (id==='blueMorpho' || id==='birdwing')) {
      for(const piece of decorations) {
        if(!kinds.includes(piece.name)) continue;
        const p=top(piece);
        if(!p || !free(a,p)) continue;
        place=p; node=piece; break;
      }
    }
    if(!place || actors.some(b=>b.visible && !b.onSupport && Math.hypot(b.x-place.x,b.z-place.z,b.base-place.y)<safeGap)) return;
    a.support={center:place,points:Array(9).fill(place),length:.01,plant:true,
      feeding:true,node,furniture:Boolean(node),piece:node?.name,parent};
    a.supportT=.5; a.plantPerch=true; a.returnIn=0;
    a.foragingUntil=clock+10+Math.hypot(a.x-place.x,a.z-place.z)/Math.max(.3,a.gait[0]*a.pace);
    a.planIn=0;
  }
  function light(a) {
    let source, best=18;
    for(const b of actors) {
      if(!b.visible || b.info.id!=='canopyFirefly') continue;
      const d=Math.hypot(b.x-a.x,b.z-a.z);
      if(d<best && d>1) { best=d; source=b; }
    }
    return source;
  }
  function field(nest) {
    if(fields.has(nest)) return fields.get(nest);
    let plant, nearest=Infinity;
    ecology?.plants.nearby(nest.position.x,nest.position.z,7,(p,d2)=>{
      if(!p.species || d2<6 || d2>=nearest || p.z>6 || Math.abs(p.x)>visibleWidth(p.z)*.88) return;
      nearest=d2; plant=p;
    });
    fields.set(nest,plant);
    return plant;
  }
  return {perch,light,field,refresh() { tops.clear(); fields.clear(); }};
}
