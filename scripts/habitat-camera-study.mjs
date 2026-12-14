// Compare two projections of exactly the same high-density motion. The
// simulator is advanced once per frame, even when the frame period varies.
import * as THREE from '../node_modules/three/build/three.module.js';
import { habitatCamera } from '../src/renderer/habitat-camera.mjs';
import { auditFeet } from './foot-contact-audit.mjs';
import { pathToFileURL } from 'node:url';

const turn=(a,b)=>Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)));
const round=x=>Number(x.toFixed(5));
export function cameraStudy(habitat,rate,seed=32356,seconds=30) {
  const section=habitat==='paludarium';
  const fixed=habitatCamera(2560/720,section), moving=habitatCamera(2560/720,section);
  fixed.camera.updateMatrixWorld();
  const point=new THREE.Vector3(), other=new THREE.Vector3();
  const previous=new Map(), close=new Set();
  const stats={habitat,rate,seed,seconds,frames:0,residents:0,samples:0,
    peakPixels:0,roundTrip:0,starts:0,landings:0,rests:0,nearPasses:0,peakYaw:0,touches:[]};
  const witness={};
  function event(kind,a,time) {
    if(!witness[kind]) witness[kind]={id:a.info.id,time:round(time)};
  }
  function observe(fauna,time) {
    moving.pan(time);
    moving.camera.updateMatrixWorld();
    stats.frames++;
    const actors=fauna.actors;
    stats.residents=actors.length;
    for(let i=0;i<actors.length;i++) {
      const a=actors[i], p=a.renderPosition;
      if(!a.visible || !p) { previous.delete(a); continue; }
      point.copy(p);
      point.y+=((a.minY ?? 0)+(a.maxY ?? 0))/2;
      other.copy(point).project(moving.camera);
      const x=point.x,y=point.y,z=point.z;
      point.project(fixed.camera);
      if(Math.abs(point.x)<=1 && Math.abs(point.y)<=1 && Math.abs(point.z)<=1) {
        stats.samples++;
        stats.peakPixels=Math.max(stats.peakPixels,Math.hypot((point.x-other.x)*1280,(point.y-other.y)*360));
        point.unproject(fixed.camera);
        other.unproject(moving.camera);
        stats.roundTrip=Math.max(stats.roundTrip,point.distanceTo(other),Math.hypot(other.x-x,other.y-y,other.z-z));
      }
      const air=Boolean(a.hops && a.jumpPhase<1);
      const rest=fauna.stateOf(a)==='rest';
      const yaw=a.shownYaw ?? a.heading;
      const last=previous.get(a);
      if(last) {
        if(air && !last.air) {stats.starts++;event('takeoff',a,time);}
        if(!air && last.air && a.hops) {stats.landings++;event('landing',a,time);}
        if(rest && !last.rest) {stats.rests++;event('pause',a,time);}
        const angle=turn(yaw,last.yaw);
        if(angle>stats.peakYaw) {
          stats.peakYaw=angle;
          witness.turn={id:a.info.id,time:round(time)};
        }
      }
      previous.set(a,{air,rest,yaw});
      // Centre proximity only. A brief brush is one encounter, not one
      // encounter for every frame spent near the other animal.
      for(let j=0;j<i;j++) {
        const b=actors[j], key=i*actors.length+j;
        const radius=a.halfZ+b.halfZ+.18;
        if(!b.visible || !b.renderPosition || p.distanceToSquared(b.renderPosition)>radius*radius) {
          close.delete(key);
        } else if(!close.has(key)) {
          close.add(key);
          stats.nearPasses++;
          if(!witness.near) witness.near={ids:[a.info.id,b.info.id],time:round(time)};
        }
      }
    }
    const index=stats.touches.length;
    if(index<2 && time+1e-8>=seconds*(index ? .72 : .28)) {
      const a=actors.find(r=>r.visible && !r.flies && !r.onSupport && !r.swims && r.renderPosition);
      if(!a) return;
      const prior=actors.map(r=>[r.fleeUntil,r.touchX,r.touchZ,r.touchedAt,r.afraid,r.withdrawUntil,r.alertUntil]);
      fauna.attract(a.x+.3,a.z);
      const responses=actors.filter((r,i)=>[r.fleeUntil,r.touchX,r.touchZ,r.touchedAt,r.afraid,r.withdrawUntil,r.alertUntil]
        .some((value,k)=>value!==prior[i][k])).length;
      stats.touches.push({id:a.info.id,time:round(time),responses});
    }
  }
  const feet=auditFeet(habitat,seed,seconds,{rate,smart:true,dense:true,observe});
  const stances=feet.reduce((sum,row)=>sum+row.stances,0);
  const worst=feet.find(row=>row.stances>=30);
  if(!stats.samples || !(stats.peakPixels>0) || !(stats.roundTrip<1e-7) ||
     !Number.isFinite(stats.peakYaw) || !stances || stats.touches.length!==2) throw Error('Incomplete sequence for '+habitat+' '+rate);
  stats.peakPixels=round(stats.peakPixels);
  stats.peakYaw=round(stats.peakYaw);
  return {...stats,stances,worst:worst && {id:worst.id,p95:round(worst.p95)},witness};
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const report=[];
  for(const id of ['terrarium','vivarium','paludarium','alien','rainforest']) {
    for(const rate of ['30','60','irregular']) {
      const row=cameraStudy(id,rate);
      console.error(id,rate,row.starts,row.landings,row.rests,row.nearPasses,row.touches.map(t=>t.responses),row.peakYaw,row.peakPixels);
      report.push(row);
    }
  }
  console.log(JSON.stringify(report,null,2));
}
