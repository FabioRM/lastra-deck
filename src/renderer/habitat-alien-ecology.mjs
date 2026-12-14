// Visits are ordinary locomotion goals. No teleportation, extra random draws or
// independent animation clock. Furniture and plants use world-space anchors.
import * as THREE from '../../node_modules/three/build/three.module.js';

const {clamp,smoothstep}=THREE.MathUtils;
const sites={
  crownback:['eggCluster'], ribbonWorm:['ventStack','impact','fault'],
  iceStilt:['basaltSpire'], amberStilt:['lichenShelf'], shieldGrazer:['antenna','lichenShelf','ribbons'],
  sulphurGrazer:['ventStack'], cinderback:['impact'], saltSpire:['fault'], pollenHopper:['orb'],
  mossHopper:['lichenShelf'], carbonOrb:['ventStack'], amethystOrb:['ionGeode','crystalField'],
  orchidRay:['lichenShelf'], shaleRibbon:['ringWreck','fault'], jadeTrilobe:['lichenShelf'],
  magmaTrilobe:['ventStack'], crystalStalker:['crystalField'], roseStalker:['fan','starfruit'],
  glacierBloom:['ventStack','impact'], lanternOrb:['basaltSpire'], nebulaSail:['basaltSpire','crystalField'],
  prismStrider:['ionGeode','orb','lantern','relay','starfruit'],
};
const lights=new Set(['ionGeode','crystalField','relay','starfruit','orb','lantern','prism']);
const hot=new Set(['ventStack','impact']);
const reactive=new Set(['crownback','mirrorTrilobe','prismStrider','turretWalker','glacierBloom','carbonOrb']);
const feeding=new Set(['shieldGrazer','saltSpire']);
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const sunAngle=day=>.63-1.42*day;

export function alienEcology({actors,ecology,decorations,supports,visibleWidth,inBounds,feedingEdge,floorAt,plantPerch}) {
  const plants=[];
  ecology?.plants.nearby(0,0,50,p=>{
    if(!p.species || Math.abs(p.x)>visibleWidth(p.z)*.89 || p.z>6 || p.z< -15) return;
    plants.push(p);
    if(p.species==='orb') {
      const perch=plantPerch(p);
      perch.piece='orb'; perch.kind='beacon';
      supports.push(perch);
    }
  });
  function preference(a,path) {
    if(a.info.id==='copperBloom' && (path.piece==='signalRelic' || path.piece==='ringWreck')) return -120;
    if(path.piece==='orb' && a.info.form==='orb') return -35;
    return path.kind==='beacon' ? -4 : 0;
  }
  function destination(a,clock,day) {
    const id=a.info.id, choices=sites[id];
    if(!choices || a.onSupport || a.afraid || a.rest || clock<(a.nextSite ?? 0)) return false;
    a.nextSite=clock+4;
    let best,score=32;
    const consider=(p,name,node)=>{
      if(!choices.includes(name)) return;
      if(name==='eggCluster' && actors.some(b=>b!==a && b.visible &&
        (b.visit?.site?.node===node && b.visit.until>clock || b.site?.node===node && b.restFor==='habitat' && b.rest>0))) return;
      const preferShelf=id==='shieldGrazer' && name==='lichenShelf' && a.index%2===0 && !a.lastSite;
      const d=dist(a,p)+(name===a.lastSite ? 12 : preferShelf ? -24 : 0);
      if(d<score) { best={p,name,node}; score=d; }
    };
    for(const node of decorations) consider(node.position,node.name,node);
    for(const p of plants) consider(p,p.species);
    if(!best) return false;
    const {p,name,node}=best;
    let angle=Math.atan2(a.z-p.z,a.x-p.x);
    if(id==='crystalStalker') angle=-Math.PI*.5;
    if(id==='iceStilt') angle=Math.PI*.5+sunAngle(day);
    if(id==='prismStrider') angle=Math.PI*.5;
    const radius=node?.scale.x ?? .6;
    let point;
    if(a.flies || !node) {
      const reach=a.flies ? (id==='amethystOrb' ? radius+1.6 : .45) : a.front+.16;
      point=inBounds(a,p.x+reach*Math.cos(angle),p.z+reach*Math.sin(angle));
    } else point=feedingEdge(a,node,angle);
    if(!point) return false;
    const x=point.x,z=point.y;
    a.goalX=x; a.goalZ=z;
    a.thinkAt=clock+6+2*Math.hypot(a.x-x,a.z-z)/a.gait[0];
    a.nextSite=clock+14+a.phase;
    a.lastSite=name;
    a.intent='habitat';
    a.visit={x,z,intent:a.intent,until:a.thinkAt,site:best};
    if(a.flies) {
      a.levelTime=5;
      a.goalLevel=p.y+radius*1.6+.8;
      if(id==='amethystOrb') a.circuitSite={node,radius:radius+1.6,angle,until:clock+25};
    }
    return true;
  }
  function arrive(a,clock) {
    const site=a.visit.site, id=a.info.id;
    a.site=site;
    a.rest=id==='mossHopper' ? 2.4 : 3.8;
    if(site.name==='eggCluster') {
      a.rest=7+a.phase*.35;
      a.flashUntil=clock+1.05;
      a.guardTarget=null;
      a.alienSenseAt=clock;
    }
    if(feeding.has(id)) {
      a.gesturePending={name:'tap',free:true};
      a.mouthfulUntil=clock+.9;
    }
    if(id==='amberStilt') a.gesturePending={name:'sway',free:true};
    if(id==='shaleRibbon') {
      // Continue across the open ring or along the long axis of the shelf.
      const {node,p,name}=site, across=name==='ringWreck';
      const yaw=node.rotation.y, dx=across?Math.sin(yaw):Math.cos(yaw), dz=across?Math.cos(yaw):-Math.sin(yaw);
      const side=(a.x-p.x)*dx+(a.z-p.z)*dz>0 ? -1 : 1;
      const goal=inBounds(a,p.x+dx*side*node.scale.x*1.6,p.z+dz*side*node.scale.x*1.6);
      a.crossing={x:goal.x,z:goal.y,until:clock+9};
      a.rest=.22;
    }
  }
  function fly(a,clock,day) {
    const id=a.info.id;
    if(id==='sunSail' && day<.55) {
      a.goalLevel=floorAt(a.x,a.z)+1.2+day*2; a.levelTime=.5;
    }
    if(id==='nebulaSail' && day<.45) {
      a.goalLevel=Math.max(a.homeLevel,4.4); a.levelTime=.5;
    }
    if(id==='orchidRay' && a.visit?.site) {
      const node=a.visit.site.node;
      a.goalLevel=node.position.y+node.scale.y*1.36+.6+.30*Math.sin(clock*1.5+a.phase);
      a.levelTime=.5;
    }
    const orbit=a.circuitSite;
    if(!orbit || clock>orbit.until) return;
    const p=orbit.node.position;
    if(dist(a,p)<orbit.radius+1) orbit.entered=true;
    if(!orbit.entered) return;
    a.visit=null;
    const angle=Math.atan2(a.z-p.z,a.x-p.x);
    const goal=inBounds(a,p.x+orbit.radius*Math.cos(angle+.85),p.z+orbit.radius*Math.sin(angle+.85));
    a.goalX=goal.x; a.goalZ=goal.y; a.thinkAt=clock+1;
    a.goalLevel=p.y+orbit.node.scale.y*1.3+1; a.levelTime=.5;
    a.intent='orbit';
  }
  // Sample nearby light, heat and companions at 5 Hz. The response itself
  // is integrated at the fixed simulation rate so turns and fades are smooth.
  function sense(a,id,clock) {
    if(id==='crownback') {
      const eggs=a.site?.name==='eggCluster' && a.restFor==='habitat' && a.rest>0 ? a.site.node : null;
      let nearest=eggs ? 2.8+eggs.scale.x : 0, target=null;
      if(eggs) for(const b of actors) {
        if(!b.visible || b===a || b.info.id===id || Math.abs(b.y-a.y)>2) continue;
        const distance=dist(b,eggs.position);
        if(distance<nearest) { target=b; nearest=distance; }
      }
      if(target && !a.guardTarget) a.flashUntil=clock+1.05;
      a.guardTarget=target;
    }
    let source,nearest=id==='turretWalker'?12:4.5;
    function inspect(p) {
      const d=dist(a,p);
      if(d<nearest) { source=p; nearest=d; }
    }
    if(id==='prismStrider' || id==='carbonOrb' || id==='glacierBloom' || id==='turretWalker') {
      for(const node of decorations) {
        if(id==='turretWalker'?node.name==='relay':(id==='prismStrider'?lights:hot).has(node.name)) inspect(node.position);
      }
      if(id==='prismStrider') for(const p of plants) if(lights.has(p.species)) inspect(p);
    }
    if(id!=='carbonOrb' && id!=='glacierBloom') for(const b of actors) {
      if(b===a || !b.visible) continue;
      if(id==='turretWalker' || id==='crownback' && b.info.id===id ||
        b.info.form==='orb' && (id==='prismStrider' || id==='mirrorTrilobe' && b.y>a.y+.25)) inspect(b);
    }
    if(id==='crownback' && source && !a.nearSource) a.flashUntil=clock+1.05;
    a.nearSource=source;
    a.proximity=source ? 1-smoothstep(nearest,1.3,4.5) : 0;
    a.alienSenseAt=clock+.2;
  }
  function step(a,dt,clock,day) {
    if(!a.visible) return;
    const id=a.info.id, c=a.carriage;
    if(a.guardTarget && (!a.rest || a.restFor!=='habitat' || !a.guardTarget.visible)) a.guardTarget=null;
    if(reactive.has(id) && clock>=(a.alienSenseAt ?? 0)) sense(a,id,clock);
    const active=a.restFor==='habitat' && a.rest>0, t=clock+a.phase;
    const power=active ? Math.min(1,a.rest*3) : 0;
    const proximity=a.proximity ?? 0;
    let signal=0;
    switch(id) {
      case 'duskStrider': signal=1-smoothstep(day,.14,.74); break;
      case 'amberStilt': c[0]+=.16*power*Math.sin(t*7); c[2]+=.19*power; break;
      case 'shieldGrazer': case 'saltSpire': c[2]-=power*(.35+.14*Math.sin(t*5)); break;
      case 'crownback': signal=clamp(((a.flashUntil ?? 0)-clock)*1.8,0,1); break;
      case 'cinderback': signal=(1-day)*(.62+.38*Math.sin(t*1.55)); break;
      case 'turretWalker': {
        const p=a.nearSource;
        const yaw=p ? Math.atan2(a.z-p.z,p.x-a.x)-a.heading : 0;
        const turn=yaw-(a.signal ?? 0);
        a.signal=(a.signal ?? 0)+clamp(Math.atan2(Math.sin(turn),Math.cos(turn)),-dt*3,dt*3);
        return;
      }
      case 'dawnSpire': signal=smoothstep(day,.04,.68); c[3]-=.32*signal*Math.sin(sunAngle(day)+a.heading); break;
      case 'needleWalker': case 'coralRibbon': signal=clamp(((a.alertUntil ?? 0)-clock)*1.6,0,1); break;
      case 'mossHopper': c[1]-=.13*power; break;
      case 'nebulaSail': case 'nightStalker': signal=1-day; break;
      case 'sunSail': signal=day*Math.cos(sunAngle(day)+a.heading)*(1-a.fold); break;
      case 'iceKite': {
        const front=.84*clock-a.x*.34-a.z*.21;
        signal=smoothstep(Math.sin(front*.53)+.32*Math.sin(front*.87+.7),.03,.94)*(.76*a.sin+.31*a.cos);
        break;
      }
      case 'glacierBloom': case 'carbonOrb': case 'mirrorTrilobe': signal=proximity; break;
      case 'pearlOrb': signal=clamp(a.turnRate*a.velocity,-1,1); break;
      case 'ribbonWorm': a.finPhase=((a.finPhase ?? 0)+dt*(3+12*clamp(a.pitch*5,0,1)))%(Math.PI*2); a.signal=a.finPhase; return;
      default: return;
    }
    const rate=id==='iceKite'||id==='pearlOrb' ? 2 : id==='duskStrider'?1.5:9;
    a.signal=(a.signal ?? 0)+(signal-(a.signal ?? 0))*(1-Math.exp(-dt*rate));
  }
  return {destination,arrive,preference,step,fly};
}
