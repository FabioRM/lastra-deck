import { furnitureContact } from './habitat-offers.mjs';
import * as THREE from '../../node_modules/three/build/three.module.js';

// The plant registry contains real blade vertices and inflorescences, in world space.
// Select just the plants in the visible bed. Never rescan the meshes in the animation loop.
const hosts={
  orchidMantis:['jewel','bromeliad'], leafInsect:['pothos'], cubanSnail:['pothos','begonia'],
  greenKatydid:['birdsNest','pothos'], paperKite:['begonia','jewel'], glasswing:['pothos','begonia','birdsNest'],
  lanternFirefly:['birdsNest'], atlasMoth:['pothos','birdsNest','begonia'],
  flowerChafer:['jewel','begonia'], sunBeetle:['pitcher','bromeliad'],
  milkFrog:['pothos','birdsNest'], redEye:['pothos','begonia'], bumblebeeDart:['birdsNest'], dayGecko:['pothos','begonia','birdsNest'],
};
const flowers=new Set(['orchidMantis','paperKite','flowerChafer','sunBeetle']);
const point=(blade,i,side=0)=>new THREE.Vector3().fromBufferAttribute(blade.vertices,5*i+2+side).applyMatrix4(blade.matrix);
const bladePath=(blade,side=0)=>Array.from({length:9},(_,i)=>point(blade,i+1,side));

export function vivariumInsects({actors,ecology,visibleWidth,floorAt,decorations=[]}) {
  const bed=[];
  ecology?.plants.nearby(0,0,42,p=>{
    if((p.blade || p.bloom) && p.z<5.2 && p.z>-12 && Math.abs(p.x)<visibleWidth(p.z)*.81) bed.push(p);
  });
  const landings=new Map();
  function routes(id) {
    if(landings.has(id)) return landings.get(id);
    const list=[];
    for(const host of bed) {
      if(!hosts[id]?.includes(host.species)) continue;
      const fruit=id==='sunBeetle' && host.fruit;
      const bloom=fruit ? {x:fruit.x,z:fruit.z,top:fruit.y} : flowers.has(id) && host.bloom;
      if(flowers.has(id) ? !bloom : !host.blade) continue;
      const points=bloom ? Array(9).fill(new THREE.Vector3(bloom.x,bloom.top,bloom.z)) : bladePath(host.blade);
      const center=points[4];
      if(center.y<floorAt(center.x,center.z)+(fruit ? .04 : .13)) continue;
      list.push({points,center,host,only:id,kind:'leaf',plant:true,taken:false,ceiling:id==='redEye',
        length:Math.max(.01,points[0].distanceTo(points[8]))});
    }
    landings.set(id,list);
    return list;
  }
  function nearest(a,reach=32) {
    let best;
    for(const p of routes(a.info.id)) {
      const d=Math.hypot(a.x-p.center.x,a.z-p.center.z);
      if(d>=reach || p.taken || p.host===a.lastPlant ||
        actors.some(b=>b!==a && b.visible && (b.support?.host===p.host || b.buzz?.pad?.host===p.host ||
          Math.hypot(b.x-p.center.x,b.z-p.center.z,b.base-p.center.y)<.64))) continue;
      best=p; reach=d;
    }
    return best;
  }
  function land(a,clock,day) {
    if(a.support || clock<(a.leafAt ?? 0)) return;
    const id=a.info.id;
    if(id==='glasswing' ? !(a.wetUntil>clock) : id==='atlasMoth' ? day<.45 :
      id!=='paperKite' && id!=='lanternFirefly') return;
    a.leafAt=clock+5;
    let route=nearest(a,14);
    if((!route || a.lastPlant && !a.lastPlant.isObject3D) && (id==='glasswing' || id==='paperKite')) {
      const bowl=decorations.find(n=>n.name==='springBowl' && n!==a.lastPlant &&
        !actors.some(b=>b!==a && b.support?.host===n));
      const center=bowl && furnitureContact(bowl,'water',a.x,a.z);
      if(center) route={center,points:Array(9).fill(center),kind:'leaf',host:bowl,plant:true,
        feeding:true,piece:bowl.name,length:.01,only:id};
    }
    if(!route) return;
    a.support=route; a.supportT=.5; a.plantPerch=true; a.lastPlant=route.host;
    a.returnIn=0; a.planIn=0;
  }
  function aimAtLight(a,clock) {
    if(clock<(a.lightAt ?? 0)) return;
    a.lightAt=clock+3.5;
    let light, d=Infinity;
    for(const b of actors) if(b.visible && b.info.id==='lanternFirefly') {
      const dist=Math.hypot(a.x-b.x,a.z-b.z);
      if(dist<d && dist>1) { d=dist; light=b; }
    }
    if(!light) return;
    a.goalX=light.x; a.goalZ=light.z; a.goalLevel=light.base+.5;
    a.levelTime=4; a.thinkAt=clock+4; a.intent='light'; a.planIn=0; a.rest=0;
  }
  // An ant column follows the two margins in opposite directions and crosses
  // a narrow gap between the tips. Different lanes keep returning ants apart.
  let trail;
  function makeTrail() {
    const leaves=bed.filter(p=>p.blade && ['pothos','begonia','birdsNest'].includes(p.species));
    let best=Infinity, pair;
    for(const a of leaves) for(const b of leaves) {
      if(a===b) continue;
      const gap=a.blade.mid.distanceTo(b.blade.mid);
      if(gap>1.8 || gap<.45 || Math.abs(a.blade.mid.y-b.blade.mid.y)>.45) continue;
      const d=point(a.blade,9).distanceTo(point(b.blade,9));
      if(d<.08 || d>1.15 || d>=best) continue;
      best=d; pair=[a,b];
    }
    if(!pair) return null;
    const [a,b]=pair.map(p=>p.blade);
    const path=[...bladePath(a,2),...bladePath(b,-2).reverse(),...bladePath(b,2),...bladePath(a,-2).reverse()];
    const curve=new THREE.CatmullRomCurve3(path,true);
    curve.arcLengthDivisions=path.length*10;
    const length=curve.getLength(), lengths=curve.getLengths(), crossings=[];
    for(const i of [8,26]) {
      crossings.push([lengths[i*10],lengths[(i+1)*10]]);
    }
    // Share an arc-length table across the entire column. Interpolation avoids
    // solving the spline three times per ant per tick for position and heading.
    const samples=curve.getSpacedPoints(Math.ceil(length/.018));
    return {samples,length,crossings};
  }
  function start(a) {
    if(a.info.id==='weaverAnt') {
      if(trail===undefined) trail=makeTrail();
      if(!trail || .45*(a.index+1)>trail.length) return;
      a.colony={trail,d:.45*a.index};
      const route=trail.samples[Math.floor(a.colony.d/trail.length*(trail.samples.length-1))];
      return {points:Array(9).fill(route),center:route,kind:'leaf',plant:true,length:.01};
    }
    if(a.info.id==='dayGecko' && a.index===1) return nearest(a);
    // Keep a stem climber and an underside sleeper in a pair of red eyes. A larger group
    // can turn one of its existing leaf reservations over without displacing the snails.
    if((a.info.id==='milkFrog' && a.index===1) || (a.info.id==='redEye' && a.index===2)) {
      const path=nearest(a);
      if(path) path.ceiling=false;
      return path;
    }
    if(!['leafInsect','orchidMantis','cubanSnail','greenKatydid','atlasMoth','redEye','bumblebeeDart'].includes(a.info.id)) return;
    if((a.info.id==='bumblebeeDart' || a.info.id==='redEye') && a.index%2) return;
    return nearest(a);
  }
  const pos=new THREE.Vector3(), tangent=new THREE.Vector3();
  function march(a,dt) {
    const c=a.colony, {samples,length,crossings}=c.trail;
    c.d=(c.d+dt*.32)%length;
    const t=c.d/length*(samples.length-1), i=Math.floor(t);
    pos.lerpVectors(samples[i],samples[i+1],t-i);
    tangent.subVectors(samples[i+1],samples[i]).normalize();
    c.crossing=crossings.some(([lo,hi])=>c.d>=lo && c.d<hi);
    a.x=pos.x; a.z=pos.z; a.base=a.y=pos.y-a.sole;
    const turn=Math.atan2(-tangent.z,tangent.x)-a.heading;
    a.heading+=THREE.MathUtils.clamp(Math.atan2(Math.sin(turn),Math.cos(turn)),-dt*4,dt*4);
    a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
    a.pitch=THREE.MathUtils.lerp(a.pitch,Math.asin(THREE.MathUtils.clamp(tangent.y,-.92,.92)),.19);
    a.velocity=.32; a.amplitude=.82; a.beat+=dt*2*Math.PI*.32/(a.stride*a.scale);
  }
  function silk(a) {
    let leaf, span=3.4;
    for(const host of bed) {
      if(!host.blade) continue;
      const d=a.support.center.distanceTo(host.blade.mid);
      if(d<.4 || d>=span) continue;
      span=d; leaf=host.blade.mid;
    }
    if(!leaf) return;
    const node=a.support.node;
    a.silk={node,from:a.support.center.clone(),to:leaf.clone(),origin:node.matrixWorld.clone()};
    a.supportWait=7;
    a.gesturePending={name:'tap',free:true};
  }
  function browse(a) {
    const carpet=a.info.id==='carpetChameleon';
    const turtle=a.info.id==='redFoot';
    const blue=a.info.id==='blueDart';
    let best,score=Infinity;
    ecology?.plants.nearby(a.x,a.z,15,(p,d2)=>{
      if(carpet ? !['fittonia','begonia'].includes(p.species) : p.species!=='bromeliad') return;
      if(turtle && !p.fruit || p.z>5.6 || Math.abs(p.x)>visibleWidth(p.z)*.86) return;
      if(blue && a.territory && p!==a.territory) return;
      if(d2>=score || !blue && p===a.lastPlant) return;
      score=d2; best=p;
    });
    if(!best) return;
    if(blue) a.territory=best;
    a.lastPlant=best;
    const target=turtle ? (a.index%2 && best.fallenFlower || best.fruit) : best;
    if(turtle) a.bite=target;
    const gap=turtle ? a.front : carpet ? .45 : blue ? .75 : .13;
    const yaw=Math.atan2(a.z-target.z,target.x-a.x);
    return {host:best,x:target.x-gap*Math.cos(yaw),z:target.z+gap*Math.sin(yaw)};
  }
  return {start,march,land,nearest,routes,aimAtLight,silk,browse};
}

// A loose sleeve of silk from the bark to the nearest broad leaf. Its strands
// grow from the spinner's side. A moved or removed tower releases the sleeve.
export function makeSilkSleeves(scene,resources,actors) {
  const sleeves=[];
  for(const a of actors) {
    if(!a.silk) continue;
    const {from,to,node,origin}=a.silk;
    const axis=to.clone().sub(from).normalize();
    const across=new THREE.Vector3(-axis.z,0,axis.x).normalize();
    const up=new THREE.Vector3().crossVectors(axis,across);
    const vertices=[],segments=36, strands=14;
    function strand(i,j) {
      const u=i/segments, angle=j*2*Math.PI/strands+u*(j%2 ? -7 : 7);
      const radius=.12+.08*Math.abs(2*u-1);
      const p=from.clone().lerp(to,u).addScaledVector(across,radius*Math.cos(angle)).addScaledVector(up,radius*Math.sin(angle));
      vertices.push(p.x,p.y-.11*Math.sin(Math.PI*u),p.z);
    }
    for(let i=0;i<segments;i++) for(let j=0;j<strands;j++) { strand(i,j); strand(i+1,j); }
    const geometry=resources.keep(new THREE.BufferGeometry());
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    const material=resources.keep(new THREE.LineBasicMaterial({color:0xeee9cf,transparent:true,opacity:.32,depthWrite:false}));
    const sleeve=new THREE.LineSegments(geometry,material);
    scene.add(sleeve);
    sleeves.push(time=>{
      if(!sleeve.visible) return;
      if(!node.parent || !node.matrixWorld.equals(origin)) { sleeve.visible=false; a.silk=null; return; }
      if(geometry.drawRange.count!==vertices.length/3) {
        geometry.setDrawRange(0,2*strands*Math.floor(segments*THREE.MathUtils.smoothstep(time,0,6)));
      }
    });
  }
  return time=>{ for(const update of sleeves) update(time); };
}
