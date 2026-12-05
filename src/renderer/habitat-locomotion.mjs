import { deflectFromCascade } from './paludarium-ecology.mjs';
import * as THREE from '../../node_modules/three/build/three.module.js';
import { createFoodSimulation } from './aquarium-feeding.mjs';
import { aquariumObstacles } from './aquarium-obstacles.mjs';
import { findHabitatSupport, sampleHabitatSupport } from './habitat-supports.mjs';

const { clamp, lerp } = THREE.MathUtils;
const TAU=Math.PI*2, GOLDEN_ANGLE=2.39996323;
const CELL=3.5, TICK=1/30;
const key=(x,z)=>x*65536+z;
const wrap=angle=>Math.atan2(Math.sin(angle),Math.cos(angle));
const approach=(value,target,amount)=>value+clamp(target-value,-amount,amount);
const flights=new Set(['flutter','hover','soar']);
const nightAnimals=new Set(['gecko','snake','viper','rodent','salamander','newt','moth','firefly','scorpion','spider','orb']);
// Forward speed, cadence at cruising speed, flying height, vertical motion.
const gaits={
  walk:[.49,4.6,0,.020],amble:[.24,2.7,0,.012],scurry:[.81,8,0,.020],
  hop:[.51,3.8,0,.35],slither:[.49,4.4,0,.009],creep:[.11,1.9,0,.004],
  flutter:[.84,8.4,2.3,.39],hover:[.69,13.4,2.9,.20],soar:[1.34,4.9,3.55,.37],
  wade:[.30,3.2,0,.014],swim:[.64,4.4,0,.078],
};
const turns=[.38,.74,1.10,1.48,1.88,2.32,2.72];
// Distance between successive contacts of the same foot, in unscaled model units.
const strides = { gecko:.40, agama:.53, lizard:.43, iguana:.53, tortoise:.27,
  rodent:.37, fox:.73, ant:.24, beetle:.28, mantis:.38, stick:.46,
  scorpion:.29, spider:.43, millipede:.19, chameleon:.37, salamander:.39,
  wader:.52, crab:.32, turtle:.32, newt:.37, monkey:.57, tapir:.64, strider:.96, spire:.63, grazer:.42,
  stalker:.49, trilobe:.21 };
// Angular cadence at scene scale. The smallest wings use a reduced visible
// frequency so the stroke remains legible at the panel's 30 Hz Eco cadence.
const wingCadence = { bird:18, parrot:11, toucan:13, hummingbird:48, kingfisher:22,
  dragonfly:39, firefly:30, butterfly:16, moth:26, sail:5.3, orb:2.6, petal:7.8 };
const watchful=new Set(['viper','chameleon','mantis','spider','wader','toad','scorpion','stalker']);
// Small, nervous animals bolt from a touch that lands right beside them; the rest come to look.
const skittish=new Set(['lizard','gecko','agama','salamander','rodent','hare','frog','cricket','bird','kingfisher',
  'hummingbird','butterfly','moth','dragonfly','newt','shrimp','fish','hopper','petal']);

function sceneryIndex(fixed,nodes) {
  const terrain=aquariumObstacles(),matrices=nodes.map(()=>new THREE.Matrix4());
  for(const mesh of fixed) terrain.add(mesh);
  let furniture;
  return {
    refresh() {
      let changed=!furniture;
      for(let i=0;i<nodes.length;i++) {
        const node=nodes[i];
        node.updateWorldMatrix(true,false);
        if(!matrices[i].equals(node.matrixWorld)) changed=true;
        matrices[i].copy(node.matrixWorld);
      }
      if(!changed) return false;
      furniture=aquariumObstacles();
      for(const node of nodes) node.traverse(part=>{if(part.isMesh && part.userData.solidHabitatPart!==false) furniture.add(part);});
      return true;
    },
    furnitureClear(from,to,rx,ry,rz) {return furniture.clear(from,to,rx,ry,rz);},
    clearance(from,to,rx,ry,rz) {
      return Math.min(terrain.clearance(from,to,rx,ry,rz),furniture.clearance(from,to,rx,ry,rz));
    },
    clear(from,to,rx,ry,rz) {
      return terrain.clear(from,to,rx,ry,rz) && furniture.clear(from,to,rx,ry,rz);
    },
  };
}

function populationIndex() {
  const cells=new Map();
  return {
    place(actor) {
      const cell=key(Math.floor(actor.x/CELL),Math.floor(actor.z/CELL));
      if(cell===actor.cell) return;
      cells.get(actor.cell)?.delete(actor);
      let bucket=cells.get(cell);
      if(!bucket) { bucket=new Set(); cells.set(cell,bucket); }
      bucket.add(actor); actor.cell=cell;
    },
    near(x,z,range,actor,into) {
      into.length=0;
      for(let col=Math.floor((x-range)/CELL);col<=Math.floor((x+range)/CELL);col++) {
        for(let row=Math.floor((z-range)/CELL);row<=Math.floor((z+range)/CELL);row++) {
          const bucket=cells.get(key(col,row));
          if(bucket) for(const other of bucket) if(other!==actor) into.push(other);
        }
      }
    },
  };
}

// Measure the actual specimen once. Slender tails and spread wings reserve less space
// on their short axis than an enclosing sphere would in a narrow channel.
export function bodyFootprint(geometry) {
  const {min,max}=geometry.boundingBox, p=geometry.attributes.position;
  const span=(max.x-min.x)/3,parts=[];
  let reach=0;
  for(let k=0;k<3;k++) {
    const lo=min.x+k*span,hi=lo+span;
    let minZ=Infinity,maxZ=-Infinity,minY=Infinity,maxY=-Infinity;
    for(let i=0;i<p.count;i++) {
      const x=p.getX(i),z=p.getZ(i),y=p.getY(i);
      if(k===0) reach=Math.max(reach,x*x+z*z);
      if(x<lo-span*.13 || x>hi+span*.13) continue;
      minZ=Math.min(minZ,z); maxZ=Math.max(maxZ,z); minY=Math.min(minY,y); maxY=Math.max(maxY,y);
    }
    if(minZ<=maxZ) parts.push({x:(lo+hi)*.5,hx:span*.5+.02,hz:Math.max(-minZ,maxZ)+.025,minY,maxY});
  }
  return {x:Math.max(-min.x,max.x),z:Math.max(-min.z,max.z),minY:min.y,maxY:max.y,reach:Math.sqrt(reach),parts};
}

export function habitatLocomotion({actors,random,width,visibleWidth,habitat,channelZ,waterLevel,floorAt,decorations,staticObstacles,onContact,foodRandom,ecology,supports=[],smart=()=>false}) {
  const wet=habitat==='paludarium' && typeof channelZ==='function';
  const scenery=sceneryIndex(staticObstacles,decorations),population=populationIndex();
  const from=new THREE.Vector3(),to=new THREE.Vector3(),where=new THREE.Vector2();
  const neighbors=[],spawnNeighbors=[],sensed=[];
  let daylight=1;
  const socialForms=new Set(['bird','parrot','fish','ant','grazer','orb','petal']);
  const supportPoint=new THREE.Vector3(),tangent=new THREE.Vector3();
  let largest=0,clock=0,remainder=0,calling=0,rain=0;
  scenery.refresh();
  const food=wet && foodRandom ? createFoodSimulation({random:foodRandom,floor:floorAt,flow:.20,obstacles:scenery}) : null;
  const mouth=new THREE.Vector3();

  function lane(actor,x,z) {
    if(!wet || actor.flies) return clamp(z,-10,6.8);
    const channel=channelZ(x),distance=z-channel;
    if(actor.amphibious) return channel+clamp(distance,-4.75,4.75);
    if(actor.swims) return channel+clamp(distance,-2.36,2.36);
    if(actor.info.movement==='wade') return channel+clamp(distance,-3.95,-3.55);
    let bank=channel+clamp(distance,-7.40,-4.45);
    // Relief can leave a low pocket even on the inland side of the channel.
    for(let i=0;i<8 && floorAt(x,bank)<waterLevel+.065;i++) bank-=.32;
    return bank;
  }
  function inBounds(actor,x,z) {
    // Bank depth and the edges of the camera frustum depend on one another.
    // Resolve both during placement so the first simulation frame never snaps sideways.
    for(let i=0;i<3;i++) {
      z=lane(actor,x,z);
      const limit=visibleWidth(z)*.94;
      x=clamp(x,-limit,limit);
    }
    return where.set(x,lane(actor,x,z));
  }
  function baseHeight(a,floor,level=a.level) {
    if(a.flies) return Math.max(floor+.38,level);
    if(a.swims) {
      const high=waterLevel-a.maxY-.045,low=floor-a.sole+(a.amphibious?.009:.043);
      return lerp(low,Math.max(low,high),level);
    }
    return floor-a.sole+.008;
  }
  function verticalMotion(a) {
    if(a.hops) return 4*a.jumpHeight*a.jumpPhase*(1-a.jumpPhase);
    if(a.flies) {
      if(a.info.form==='orb') return .075*Math.sin(a.beat-.85);
      if(a.info.movement==='hover') return .018*Math.sin(clock*1.41+a.phase);
      return .047*Math.sin(clock*.83+a.phase)+.028*a.wingPower*Math.sin(a.beat-.7);
    }
    if(a.swims) return .015*Math.sin(a.beat)*a.amplitude*(a.immersion ?? 1);
    const wave=(1-Math.cos(a.beat*2))*.5;
    return a.gait[3]*(a.info.movement==='hop'?(1-Math.cos(a.beat))*.5:wave*.36)*a.amplitude;
  }
  function obstacleFree(a,x,z,y,nx,nz,ny,heading=a.heading,precise=true) {
    const mid=(a.maxY+a.minY)*.5;
    from.set(x,y+mid,z); to.set(nx,ny+mid,nz);
    // Reserve room to pivot at a rock corner, including the tail. Using a different
    // axis-aligned box for every intermediate yaw can trap an animal midway through a turn.
    if(scenery.clear(from,to,a.turnClearance,(a.maxY-a.minY)*.5+a.bob,a.turnClearance)) return true;
    if(!precise) return false;
    from.set(x,y+.22*a.scale,z); to.set(nx,ny+.22*a.scale,nz);
    if(!scenery.clear(from,to,a.scale*.21,a.scale*.13+a.bob,a.scale*.21)) return false;
    const bodyYaw=heading+a.facingOffset, c=Math.cos(bodyYaw),s=Math.sin(bodyYaw);
    for(const part of a.parts) {
      const midY=(part.minY+part.maxY)*.5,rx=Math.abs(c)*part.hx+Math.abs(s)*part.hz,rz=Math.abs(s)*part.hx+Math.abs(c)*part.hz;
      from.set(x+c*part.x,y+midY,z-s*part.x); to.set(nx+c*part.x,ny+midY,nz-s*part.x);
      if(!scenery.clear(from,to,rx,(part.maxY-part.minY)*.5+a.bob,rz)) return false;
    }
    return true;
  }
  function sharesHeight(a,y,b) {
    return y+a.maxY+a.bob>b.base+b.minY-b.bob && y+a.minY-a.bob<b.base+b.maxY+b.bob;
  }
  // Four separating axes for the birds' wings and the long bodies of crawling or swimming
  // residents. The circle check cheaply excludes most neighboring cells before the SAT.
  function intersects(a,x,z,y,h,b,margin,lead=0) {
    if(!b.visible) return false;
    const advance=b.velocity*lead*(b.reversing?-1:1);
    const dx=b.x+b.cos*advance-x,dz=b.z-b.sin*advance-z,reach=a.radius+b.radius+margin;
    if(dx*dx+dz*dz>=reach*reach || !sharesHeight(a,y,b)) return false;
    const c=Math.cos(h+a.facingOffset),s=Math.sin(h+a.facingOffset);
    const bc=Math.cos(b.heading+b.facingOffset),bs=Math.sin(b.heading+b.facingOffset);
    const parallel=Math.abs(c*bc+s*bs),crossed=Math.abs(c*bs-s*bc);
    const overlaps=Math.abs(dx*c-dz*s)<a.halfX+b.halfX*parallel+b.halfZ*crossed+margin &&
      Math.abs(dx*s+dz*c)<a.halfZ+b.halfX*crossed+b.halfZ*parallel+margin &&
      Math.abs(dx*bc-dz*bs)<b.halfX+a.halfX*parallel+a.halfZ*crossed+margin &&
      Math.abs(dx*bs+dz*bc)<b.halfZ+a.halfX*crossed+a.halfZ*parallel+margin;
    if(!overlaps || !(a.swims && b.swims)) return overlaps;
    // The thin tail end of a newt is not as tall as its head, and the pectoral fins
    // of a fish are wider than its caudal peduncle. Allow real gaps between these parts.
    const guard=.31*(a.scale+b.scale)+margin;
    if(dx*dx+dz*dz<guard*guard && Math.abs(y+.22*a.scale-b.base-.22*b.scale)<.19*(a.scale+b.scale)) return true;
    for(const pa of a.parts) for(const pb of b.parts) {
      if(y+pa.minY-a.bob>b.base+pb.maxY+b.bob || y+pa.maxY+a.bob<b.base+pb.minY-b.bob) continue;
      const px=dx+bc*pb.x-c*pa.x,pz=dz-bs*pb.x+s*pa.x;
      if(Math.abs(px*c-pz*s)<pa.hx+pb.hx*parallel+pb.hz*crossed+margin &&
        Math.abs(px*s+pz*c)<pa.hz+pb.hx*crossed+pb.hz*parallel+margin &&
        Math.abs(px*bc-pz*bs)<pb.hx+pa.hx*parallel+pa.hz*crossed+margin &&
        Math.abs(px*bs+pz*bc)<pb.hz+pa.hx*crossed+pa.hz*parallel+margin) return true;
    }
    return false;
  }
  function clearSpawn(a) {
    const originalX=a.x,originalZ=a.z,originalHeading=a.heading;
    for(let i=0;i<=1400;i++) {
      const angle=a.phase+i*GOLDEN_ANGLE, r=Math.sqrt(i)*1.12;
      let candidateX=originalX+Math.cos(angle)*r,candidateZ=originalZ+Math.sin(angle)*r;
      if(i>48) {
        // Uniform samples *inside* the available habitat. Merely clamping a large
        // outward spiral packs swimmers on the two banks of the same narrow channel.
        const u=(i*.618034+a.phase/TAU)%1,v=(i*.754878+a.depth)%1;
        candidateZ=lerp(-10,6.8,v);
        candidateX=(u*2-1)*visibleWidth(candidateZ)*.94;
        if(wet && !a.flies) {
          const center=channelZ(candidateX);
          if(a.swims) {
            candidateZ=center+(v*2-1)*2.34;
            a.level=[.08,.90,a.homeLevel][i%3];
          } else if(a.info.movement==='wade') candidateZ=center-(3.55+.4*v);
          else candidateZ=center-(4.46+2.9*v);
          a.heading=Math.atan2(channelZ(candidateX-.1)-channelZ(candidateX+.1),.2)+(i%2)*Math.PI;
        } else a.heading=originalHeading+i*GOLDEN_ANGLE;
      }
      const p=inBounds(a,candidateX,candidateZ);
      const x=p.x,z=p.y,base=baseHeight(a,floorAt(x,z));
      if(!obstacleFree(a,x,z,base,x,z,base,a.heading,i>48)) continue;
      population.near(x,z,a.radius+largest+.2,a,spawnNeighbors);
      if(spawnNeighbors.some(b=>intersects(a,x,z,base,a.heading,b,i>180?.035:.12))) continue;
      a.x=x; a.z=z; a.base=base; a.visible=true; a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
      population.place(a); return true;
    }
    // A completely obstructed enclosure can be reopened in the placement editor.
    a.heading=originalHeading; a.visible=false;
    a.retryIn=2.7+a.phase*.56; return false;
  }
  // Decide at individual intervals. Reuse the collision index for perception; a
  // crowded foreground must not make every animal scan the whole population per frame.
  function chooseInterest(a) {
    population.near(a.x,a.z,7,a,sensed);
    let refuge=null, nearest=36;
    const inspect=p=>{
      const distance=(a.x-p.x)**2+(a.z-p.z)**2;
      if(distance<nearest) {refuge=p;nearest=distance;}
    };
    for(const node of decorations) inspect(node.position);
    for(const path of supports) inspect(path.center);
    let active=a.nightActive ? 1-daylight : daylight;
    // In a shower most animals look for cover near the furniture, while amphibians come out.
    if(rain>.2) active=a.info.group==='amphibians' ? Math.max(active,.6+.4*rain) : Math.min(active,.9-.75*rain);
    let best=-Infinity;
    for(let i=0;i<14;i++) {
      const angle=a.heading+i*GOLDEN_ANGLE+a.phase*.23;
      const radius=(a.flies?5.8:3.3)*(.32+.68*((i*5%14)/13));
      const p=inBounds(a,a.x+Math.cos(angle)*radius,a.z-Math.sin(angle)*radius);
      const x=p.x,z=p.y,travel=Math.hypot(x-a.x,z-a.z);
      if(travel<(a.info.group==='fish'?1.65:.55)) continue;
      const base=baseHeight(a,floorAt(x,z)), heading=Math.atan2(a.z-z,x-a.x);
      if(!obstacleFree(a,a.x,a.z,a.base,x,z,base,heading)) continue;
      let interest='explore',score=travel*.16+.32*Math.cos(heading-a.heading);
      if(a.info.group==='fish') score+=1.2*Math.cos(heading-a.heading);
      score-=.14*Math.hypot(x-a.homeX,z-a.homeZ);
      if(a.lastX!==undefined) score-=1.4/(.35+Math.hypot(x-a.lastX,z-a.lastZ));
      if(refuge && active<.58) {
        score-=.48*Math.abs(Math.hypot(x-refuge.x,z-refuge.z)-1.4-a.radius);
        interest='shelter';
      } else if(a.info.group==='reptiles' && daylight>.65) {
        score+=.75*clamp(floorAt(x,z)-a.floor,-1,1);
        interest='bask';
      }
      for(const b of sensed) {
        if(!b.visible || Math.abs(b.base-base)>2.7) continue;
        const gap=Math.hypot(x-b.x,z-b.z)-a.radius-b.radius;
        if(gap<.15) {score=-Infinity;break;}
        score-=.9/(gap+.25);
        if(socialForms.has(a.info.form) && b.info.id===a.info.id && gap<4) {
          score+=.9*Math.exp(-((gap-1.6)**2)); interest='group';
        } else if(b.scale>a.scale*1.65 && gap<3) {
          score-=1.5*(3-gap); interest='give-space';
        }
      }
      if(score>best) {best=score;a.goalX=x;a.goalZ=z;a.intent=interest;}
    }
    a.thinkAt=clock+4.8+a.phase*.47;
    if(best===-Infinity) return false;
    a.lastX=a.x;a.lastZ=a.z;
    return true;
  }
  // Reactions have a short commitment so a passing animal cannot flip the
  // chosen heading every tick. Cover can break visual contact.
  const hunters=new Set(['fox','stalker','mantis','viper','snake','spider']);
  function reactToResident(a) {
    a.noticeAt=clock+.48+a.depth*.41;
    population.near(a.x,a.z,5.8,a,sensed);
    let partner, response, best=Infinity;
    for(const b of sensed) {
      if(!b.visible || Math.abs(a.base-b.base)>1.4) continue;
      const gap=Math.hypot(a.x-b.x,a.z-b.z)-a.radius-b.radius;
      let intent, priority;
      if(hunters.has(b.info.form) && b.scale>a.scale*1.12 && gap<3.6) {
        intent='retreat'; priority=0;
      } else if(hunters.has(a.info.form) && a.scale>b.scale*1.12 && gap>1.3 && gap<4.4) {
        intent='track'; priority=10;
      } else if(socialForms.has(a.info.form) && a.info.id===b.info.id && b.velocity>.12 && gap>1 && gap<3.8) {
        intent='follow'; priority=20;
      } else continue;
      const score=priority+gap;
      if(score>=best) continue;
      from.set(a.x,a.base+(a.minY+a.maxY)*.5,a.z);
      to.set(b.x,b.base+(b.minY+b.maxY)*.5,b.z);
      if(!scenery.clear(from,to,.025,.025,.025)) continue;
      partner=b; response=intent; best=score;
    }
    if(!partner) return false;
    const dx=a.x-partner.x,dz=a.z-partner.z;
    const retreat=response==='retreat';
    const spacing=retreat ? 3.4+a.radius : a.radius+partner.radius+(response==='track'?1.1:.7);
    const cx=retreat?a.x:partner.x, cz=retreat?a.z:partner.z;
    const lead=response==='follow' ? Math.min(.95,partner.velocity*.7) : 0;
    const direction=Math.atan2(dz,dx);
    for(const turn of [0,.62,-.62,1.12,-1.12]) {
      const p=inBounds(a,cx+Math.cos(direction+turn)*spacing+partner.cos*lead,
        cz+Math.sin(direction+turn)*spacing-partner.sin*lead);
      const base=baseHeight(a,floorAt(p.x,p.y)),yaw=Math.atan2(a.z-p.y,p.x-a.x);
      if(Math.hypot(p.x-a.x,p.y-a.z)<.4 || !obstacleFree(a,a.x,a.z,a.base,p.x,p.y,base,yaw)) continue;
      a.goalX=p.x; a.goalZ=p.y; a.intent=response;
      a.noticeAt=clock+(retreat?1.7:1.15); a.thinkAt=a.noticeAt+.3;
      a.planIn=0; a.rest=0;
      return true;
    }
    return false;
  }
  function visitPlant(a) {
    if(!ecology || clock<a.nextVisit || a.onSupport) return false;
    a.nextVisit=clock+4.5+random()*3.5;
    const grazer=a.info.form==='shrimp' || a.info.form==='catfish';
    const hover=a.flies && a.info.group==='insects';
    let site,score=Infinity,gx,gz;
    ecology.plants.nearby(a.x,a.z,5.7,(p,d2)=>{
      if(p===a.lastPlant || d2<.46 || d2>score+1.6) return;
      if(a.swims && !a.amphibious && p.y>waterLevel-.22 || !a.swims && !a.flies && p.top<waterLevel) return;
      if(hover && p.top<waterLevel+.2) return;
      const yaw=Math.atan2(a.z-p.z,p.x-a.x);
      // Approach the edge of the clump, leaving room for the body to turn.
      const offset=grazer?.23:.58+a.halfZ*.35;
      const dest=inBounds(a,p.x-offset*Math.cos(yaw),p.z+offset*Math.sin(yaw));
      const x=dest.x,z=dest.y;
      if(Math.hypot(x-p.x,z-p.z)>offset+.45) return;
      const base=baseHeight(a,floorAt(x,z));
      if(!a.flies && (base>p.top+.85 || p.y>base+a.maxY+.70)) return;
      const cost=d2-.84*Math.cos(yaw-a.heading);
      if(cost>=score || !obstacleFree(a,a.x,a.z,a.base,x,z,base,yaw)) return;
      site=p; score=cost; gx=x; gz=z;
    });
    if(!site) return false;
    a.lastPlant=site;
    a.goalX=gx; a.goalZ=gz; a.thinkAt=clock+3.1;
    a.intent=grazer?'graze':hover?'inspect foliage':'seek cover';
    if(grazer || hover) {
      a.goalLevel=grazer?.035:Math.max(floorAt(gx,gz)+.5,site.top+.31);
      a.levelTime=3.1;
    }
    return true;
  }
  function destination(a) {
    if(visitPlant(a)) return;
    if(ecology) a.intent='explore';
    if(smart() && chooseInterest(a)) return;
    if (a.info.group === 'fish') {
      // Carry momentum into the next waypoint. Widen the search only at a bank or obstacle.
      const bend = (random() - .5) * .85;
      const reach = 2.8 + random() * 2.8;
      for (const offset of [0, .48, -.48, .95, -.95, 1.65, -1.65, 2.45, -2.45]) {
        const yaw = a.heading + bend + offset;
        const p = inBounds(a, a.x + Math.cos(yaw) * reach, a.z - Math.sin(yaw) * reach);
        const x = p.x, z = p.y;
        if (Math.hypot(x - a.x, z - a.z) < 1.7 ||
            !obstacleFree(a, a.x, a.z, a.base, x, z, baseHeight(a, floorAt(x,z)), yaw)) continue;
        a.goalX = x; a.goalZ = z; a.thinkAt = clock + 2.4 + random() * 1.6;
        return;
      }
    }
    const span=a.flies?5.8:3.6,roam=a.flies?width*.55:Math.min(width*.44,7.7);
    const visitBank=a.amphibious && random()<.42;
    let spare=null;
    for(let i=0;i<12;i++) {
      const aimX=a.homeX+(random()*2-1)*roam;
      const aimZ=a.amphibious ? channelZ(aimX)+(visitBank ? -3.9-random()*.72 : (random()*2-1)*1.9)
        : a.homeZ+(random()-.5)*span;
      const p=inBounds(a,aimX,aimZ);
      const x=p.x,z=p.y,base=baseHeight(a,floorAt(x,z));
      const heading=Math.atan2(a.z-z,x-a.x);
      if(!obstacleFree(a,x,z,base,x,z,base,heading) || Math.hypot(x-a.x,z-a.z)<.65) continue;
      if(obstacleFree(a,a.x,a.z,a.base,x,z,base,heading)) { a.goalX=x; a.goalZ=z; return; }
      if(!spare) spare={x,z};
    }
    // A home-range sample may repeatedly land inside a large rock. First try
    // short reachable steps around the current position, including along a bank.
    for(let i=0;i<12;i++) {
      const yaw=a.heading+i*GOLDEN_ANGLE;
      const p=inBounds(a,a.x+Math.cos(yaw)*1.5,a.z-Math.sin(yaw)*1.5);
      const base=baseHeight(a,floorAt(p.x,p.y));
      if(Math.hypot(p.x-a.x,p.y-a.z)>.4 && obstacleFree(a,a.x,a.z,a.base,p.x,p.y,base,yaw)) {
        a.goalX=p.x; a.goalZ=p.y; return;
      }
    }
    a.goalX=spare?.x??a.x; a.goalZ=spare?.z??a.z;
  }
  function locate(a,angle,distance) {
    const x=a.x+Math.cos(angle)*distance,z=lane(a,x,a.z-Math.sin(angle)*distance);
    return where.set(x,z);
  }
  // Larger animals take precedence: an animal steers round residents of its own size or larger,
  // and a smaller one never makes a larger one change course. Animals of a size share the dodge.
  function defers(a,b) {
    return b.radius>=a.radius*.85;
  }
  // An animal that has brushed into one of its own size or larger moves off it: the direction
  // away from the bodies it overlaps, or null when it overlaps none.
  const apart=new THREE.Vector2();
  function overlapped(a) {
    apart.set(0,0);
    for(const b of neighbors) {
      if(!b.visible || !defers(a,b) || !sharesHeight(a,a.base,b)) continue;
      const dx=a.x-b.x,dz=a.z-b.z,d=Math.hypot(dx,dz),reach=(a.radius+b.radius)*.55;
      if(d>=reach) continue;
      if(d<1e-4) apart.x+=Math.cos(a.phase); else { apart.x+=dx/d*(reach-d)/reach; apart.y+=dz/d*(reach-d)/reach; }
    }
    return apart.lengthSq()>1e-6 ? apart : null;
  }
  function permits(a,angle,distance,margin,level=a.level,lead=.34,precise=false,facing=angle) {
    const p=locate(a,angle,distance),x=p.x,z=p.y;
    if(Math.abs(x)>visibleWidth(z)*.95) return false;
    const travelled=Math.hypot(x-a.x,z-a.z);
    if(distance>.28 && travelled<distance*.47) return false;
    const base=baseHeight(a,floorAt(x,z),level);
    if(!obstacleFree(a,a.x,a.z,baseHeight(a,a.floor,level),x,z,base,facing,precise)) return false;
    for(const b of neighbors) {
      if(!defers(a,b)) continue;
      if(intersects(a,x,z,base,facing,b,margin) || intersects(a,x,z,base,facing,b,margin,lead)) return false;
    }
    return true;
  }
  // Other animals never hold a step up: when two still meet they brush past each other. Scenery
  // is solid, except that an animal held up by it swims, flies or walks on through for a moment
  // rather than stand still. Water and the edges of the habitat always hold.
  function allowedPlace(a,x,z) {
    if(wet && !a.flies && !a.swims && !a.hops && a.info.movement!=='wade' && floorAt(x,z)<=waterLevel) return false;
    return Math.abs(x)<=visibleWidth(z)*.951;
  }
  function canAdvance(a,x,z,base,yaw) {
    if(!allowedPlace(a,x,z)) return false;
    return clock<a.ghostUntil || obstacleFree(a,a.x,a.z,a.base,x,z,base,yaw);
  }
  function chooseLevel(a,direct,look) {
    if(!a.flies && !a.swims) return false;
    // Choose an unobstructed depth under a bank or a flight path over a log. The
    // vertical move itself is swept every step, alongside the horizontal movement.
    const levels=a.swims ? [.08,.87] : [a.homeLevel+.78,a.homeLevel+1.6,Math.max(1.05,a.homeLevel-.68)];
    for(const level of levels) {
      if(Math.abs(level-a.level)<.09) continue;
      const base=baseHeight(a,a.floor,level);
      if(!obstacleFree(a,a.x,a.z,a.base,a.x,a.z,base) || !permits(a,direct,look,.16,level)) continue;
      a.goalLevel=level; a.levelTime=3.0; return true;
    }
    return false;
  }
  // The same route check as permits() without other residents: true when only an animal is in the way.
  function sceneryClear(a,angle,distance,level=a.level) {
    const p=locate(a,angle,distance),x=p.x,z=p.y;
    if(Math.abs(x)>visibleWidth(z)*.95) return false;
    return obstacleFree(a,a.x,a.z,baseHeight(a,a.floor,level),x,z,baseHeight(a,floorAt(x,z),level),angle);
  }
  function selectCourse(a,direct,distance) {
    const look=Math.min(distance,.68+a.radius*.65+a.velocity*.46);
    if(permits(a,direct,look,.16)) { a.side=0; return direct; }
    // Both residents keep the same passing side in a head-on encounter. Tiny
    // alternate signs caused by wrapping +π to -π must not reverse that decision.
    const bearing=wrap(a.heading-direct);
    const preferred=a.side || (Math.abs(bearing)<.42 ? 1 : Math.sign(bearing));
    // A flier or swimmer meeting another animal veers gently to one side; it climbs over a log
    // or rock (or dives under a bank), and changes height to pass an animal only when there is no room aside.
    if((a.flies || a.swims) && sceneryClear(a,direct,look)) {
      for(const side of [preferred,-preferred]) {
        for(const turn of turns.slice(0,3)) {
          const angle=direct+turn*side;
          if(permits(a,angle,look,.1)) { a.side=side; return angle; }
        }
      }
    }
    if(chooseLevel(a,direct,look)) { a.side=0; return direct; }
    for(let pass=0;pass<2;pass++) {
      const side=pass ? -preferred : preferred;
      for(const turn of turns) {
        const angle=direct+turn*side;
        if(permits(a,angle,look,.075)) { a.side=side; return angle; }
      }
    }
    for(let i=0;i<=turns.length*2;i++) {
      const angle=i===0?direct:direct+(i%2?preferred:-preferred)*turns[(i-1)>>1];
      if(permits(a,angle,look*.78,.035,a.level,.24,true)) return angle;
    }
    return null;
  }
  // Measure displacement from a stable point. Braking, pivoting, or shuffling
  // back and forth can report speed for many ticks without leaving a corner.
  function recoverCourse(a) {
    const stride=clamp(a.radius*.85,.45,1.35);
    const side=Math.sin(a.phase)>=0 ? 1 : -1;
    if(a.flies && a.support && a.returnIn<=0) {
      a.returnIn=8+a.phase; a.goalLevel=a.homeLevel; a.levelTime=3;
    }
    let best=0, bestAngle, bestX, bestZ, bestSpan;
    for(const offset of [0,Math.PI,.48,-.48,2.66,-2.66,.97,-.97,1.57,-1.57]) {
      const angle=a.heading+side*offset;
      // Follow the actual terrain profile. An endpoint across a dip can be
      // clear even when the first step of that same route hits a rock.
      for(let i=1;i<=8;i++) {
        const span=stride*i/6;
        if(!permits(a,angle,span,.021,a.level,0,true,a.heading)) break;
        const p=locate(a,angle,span), distance=Math.hypot(p.x-a.x,p.y-a.z);
        if(distance<span*.65) break;
        const score=distance*(.8+.2*Math.abs(Math.cos(offset)));
        if(score>best) {
          best=score; bestAngle=angle; bestX=p.x; bestZ=p.y; bestSpan=span;
        }
      }
    }
    if(best>.06) {
      a.goalX=bestX; a.goalZ=bestZ; a.touchX=null;
      a.escapeYaw=bestAngle; a.reversing=Math.cos(bestAngle-a.heading)<0;
      a.maneuver=1; a.escapeTime=clamp(bestSpan/Math.max(.09,a.gait[0]*.63),1.1,4.0);
      a.planIn=0; a.rest=0; a.turnRate=0; a.side=0;
      return;
    }
    a.planIn=0; a.touchX=null;
    destination(a);
  }
  function prev(a,snap=false) {
    a.olderX=snap?a.x:a.oldX; a.olderY=snap?a.y:a.oldY; a.olderZ=snap?a.z:a.oldZ;
    a.oldX=a.x; a.oldZ=a.z; a.oldY=a.y; a.oldYaw=a.heading; a.oldPitch=a.pitch;
    a.oldRoll=a.roll; a.oldBeat=a.beat; a.oldAmplitude=a.amplitude; a.oldFloor=a.floor; a.oldBase=a.base;
    a.oldWingPower=a.wingPower;
    a.oldFold=a.fold;
  }
  function start(a,shape) {
    a.gait=gaits[a.info.movement]; a.flies=flights.has(a.info.movement); a.swims=a.info.movement==='swim';
    a.amphibious=wet && ['newt','turtle'].includes(a.info.form);
    a.sidewinding=a.info.id==='sidewinder' || a.info.id==='hornedViper';
    a.facingOffset=a.sidewinding ? .84 : a.info.form==='crab' ? Math.PI/2 : 0;
    a.immersion=a.swims ? 1 : 0;
    a.stride = strides[a.info.form] ?? .48;
    a.hops=a.info.movement==='hop' || ['jerboa','kangarooRat'].includes(a.info.id);
    if(a.hops) {
      const short=a.info.form==='toad', long=a.info.form==='hare' || a.info.id==='jerboa';
      a.flightTime=(short ? .31 : long ? .49 : .38)*Math.sqrt(a.scale);
      a.jumpHeight=(short ? .105 : long ? .30 : .21)*a.scale;
      a.jumpPhase=1; a.jumpWait=0; a.launchSpeed=0;
    }
    a.nightActive=nightAnimals.has(a.info.form);
    a.halfX=Math.max(shape.x,.31)*a.scale+.025; a.halfZ=Math.max(shape.z,.31)*a.scale+.025;
    a.turnClearance=shape.reach*a.scale+.04;
    a.minY=Math.min(shape.minY,.09)*a.scale; a.maxY=Math.max(shape.maxY,.40)*a.scale;
    a.sole=shape.minY*a.scale;
    a.nextContact=0;
    a.parts=shape.parts.map(p=>({x:p.x*a.scale,hx:p.hx*a.scale,hz:p.hz*a.scale,minY:p.minY*a.scale,maxY:p.maxY*a.scale}));
    a.radius=Math.hypot(a.halfX,a.halfZ);
    a.bob=a.flies?a.gait[3]+.075:a.swims?.055:a.hops?a.jumpHeight:a.sidewinding?.27*a.scale:.04;
    a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
    largest=Math.max(largest,a.radius);
    a.beat=random()*TAU; a.phase=random()*TAU; a.altitude=.67+.75*random();
    if(a.hops) a.beat=TAU;
    a.pace=.84+.34*random(); a.depth=a.info.form==='shrimp'?.025+random()*.018:a.info.form==='catfish'?.12:.16+random()*.31;
    if(['ricefish','killifish'].includes(a.info.id)) a.depth=.72+.23*a.depth;
    a.homeLevel=a.flies?a.gait[2]*a.altitude:a.depth; a.level=a.goalLevel=a.homeLevel; a.levelTime=0;
    a.velocity=0; a.turnRate=0; a.pitch=0; a.roll=0; a.fleeUntil=0; a.amplitude=a.flies?.57:0;
    a.wingPower=1; a.wingRate=(wingCadence[a.info.form] ?? a.gait[1])*a.pace/Math.sqrt(a.scale);
    a.bout=3+a.phase*1.3;
    a.supportBlocked=0;
    a.nextVisit=0; a.senseAt=0;
    a.thinkAt=0; a.noticeAt=.45+a.phase*.13; a.intent='explore';
    a.rest=0; a.side=0; a.stuck=0; a.escapeTime=0; a.maneuver=0; a.reversing=false; a.ghostUntil=-Infinity;
    a.planIn=0; a.course=a.heading; a.hasCourse=true;
    a.fold=0;
    a.support=findHabitatSupport(a,supports,habitat,p=>{
      if(a.flies && (p.z< -10 || p.z>6.8 || Math.abs(p.x)>visibleWidth(p.z)*.94)) return false;
      population.near(p.x,p.z,a.radius+largest+.4,a,spawnNeighbors);
      return !spawnNeighbors.some(b=>intersects(a,p.x,p.z,p.y-a.sole,a.heading,b,.16));
    },waterLevel);
    if(a.support) {
      const {center,points}=a.support;
      a.supportT=.5; a.supportDirection=1; a.supportWait=1.2+a.phase*.48;
      a.x=center.x; a.z=center.z;
      a.heading=Math.atan2(points[0].z-points[8].z,points[8].x-points[0].x);
      a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
      a.onSupport=true; a.visible=true; a.fold=a.flies?1:0; population.place(a);
    } else clearSpawn(a);
    a.floor=floorAt(a.x,a.z); a.base=baseHeight(a,a.floor); a.y=a.base+verticalMotion(a);
    if(a.onSupport) a.y=a.base=a.support.center.y-a.sole;
    a.checkX=a.x; a.checkZ=a.z; a.checkBase=a.base;
    a.homeX=a.x; a.homeZ=a.z; a.touchX=null; destination(a); prev(a,true);
    actors.push(a);
  }

  function supportRoom(a,x,z,base) {
    // The branch under the feet is a support and furniture still occupies space. Other residents
    // on the same branch never hold an animal up: they brush past each other.
    const mid=(a.maxY+a.minY)*.5;
    from.set(a.x,a.base+mid,a.z); to.set(x,base+mid,z);
    return scenery.furnitureClear(from,to,a.halfZ,(a.maxY-a.minY)*.5,a.halfZ);
  }
  function rockHop(a) {
    const route=a.support, dt=TICK;
    if(!a.rockHop) {
      a.velocity=0; a.amplitude=approach(a.amplitude,0,dt*4);
      if(a.supportWait>0) return;
      let target=route, t=clamp(a.supportT+a.supportDirection*.74*a.scale/route.length,.12,.88);
      if(a.rockAim && !a.rockAim.target.taken) {
        ({target,t}=a.rockAim);
      } else if(Math.abs(t-a.supportT)*route.length<.23) {
        a.supportDirection*=-1;
        t=clamp(a.supportT+a.supportDirection*.74*a.scale/route.length,.12,.88);
        // From the edge, try a short leap to another free, emergent ledge.
        let nearest=1.65*a.scale;
        for(const candidate of supports) {
          if(candidate===route || candidate.kind!=='rock' || candidate.taken ||
            candidate.points.some(p=>p.y<waterLevel+.06)) continue;
          const p=candidate.center, distance=Math.hypot(p.x-a.x,p.z-a.z), rise=p.y-a.base-a.sole;
          if(distance<.35 || distance>nearest || rise>.45*a.scale || rise<-.68*a.scale) continue;
          const peak=Math.max(a.base,p.y-a.sole)+a.jumpHeight*1.6;
          from.set(a.x,peak+a.maxY*.5,a.z); to.set(p.x,peak+a.maxY*.5,p.z);
          if(!scenery.clear(from,to,a.halfZ*.75,a.maxY*.42,a.halfZ*.75) ||
            !supportRoom(a,p.x,p.z,p.y-a.sole,a.heading)) continue;
          target=candidate; nearest=distance; t=.5;
        }
      }
      const p=sampleHabitatSupport(target,t,supportPoint);
      const turn=wrap(Math.atan2(a.z-p.z,p.x-a.x)-a.heading);
      a.heading+=clamp(turn,-dt*4.8,dt*4.8); a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
      a.rockAim=target!==route ? {target,t} : null;
      if(Math.abs(turn)>.24) return;
      a.rockAim=null;
      if(!supportRoom(a,p.x,p.z,p.y-a.sole,a.heading)) {
        a.supportDirection*=-1; a.supportWait=.38; return;
      }
      target.taken=true;
      a.rockHop={target,t,fromT:a.supportT,x:a.x,y:a.base,z:a.z};
      a.jumpPhase=0;
    }
    const hop=a.rockHop, old=a.jumpPhase;
    a.jumpPhase=Math.min(1,old+dt/a.flightTime);
    const u=a.jumpPhase, same=hop.target===route;
    const p=sampleHabitatSupport(hop.target,same?lerp(hop.fromT,hop.t,u):hop.t,supportPoint);
    const x=same?p.x:lerp(hop.x,p.x,u), z=same?p.z:lerp(hop.z,p.z,u);
    a.velocity=Math.hypot(x-a.x,z-a.z)/dt;
    a.x=x; a.z=z; a.base=same?p.y-a.sole:lerp(hop.y,p.y-a.sole,u);
    a.y=a.base+verticalMotion(a)*(same?1:1.6);
    a.beat+=TAU*(u-old); a.amplitude=Math.sin(Math.PI*u);
    a.pitch=.19*Math.sin(TAU*u); population.place(a);
    if(u===1) {
      if(!same) route.taken=false;
      a.support=hop.target; a.supportT=hop.t; a.rockHop=null;
      a.supportWait=.36+.74*random(); onContact?.(a.x,a.base,a.z);
    }
  }
  function watchPrey(a,route,dt) {
    if(clock>=a.senseAt) {
      a.senseAt=clock+.64+.25*a.depth;
      const prey=a.hops?'insects':'fish';
      population.near(a.x,a.z,4.2,a,sensed);
      let nearest=4.2**2;
      a.watching=null;
      for(const other of sensed) {
        if(!other.visible || other.info.group!==prey) continue;
        const d2=(other.x-a.x)**2+(other.z-a.z)**2+(other.y-a.y)**2*.56;
        if(d2>=nearest) continue;
        from.set(a.x,a.base+a.maxY*.76,a.z);
        to.set(other.x,other.base+other.maxY*.53,other.z);
        if(!scenery.clear(from,to,.025,.025,.025)) continue;
        nearest=d2; a.watching=other;
      }
      if(a.hops && a.watching) {
        const start=route.points[0],end=route.points[8];
        const along=(a.watching.x-a.x)*(end.x-start.x)+(a.watching.z-a.z)*(end.z-start.z);
        if(Math.abs(along)>.18) a.supportDirection=Math.sign(along);
      }
    }
    if(a.watching?.visible && a.supportWait>0) {
      const heading=Math.atan2(a.z-a.watching.z,a.watching.x-a.x);
      a.heading+=clamp(wrap(heading-a.heading),-dt*1.9,dt*1.9);
      a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
    }
  }
  function supportedStep(a,summoned) {
    const route=a.support, dt=TICK;
    const at=sampleHabitatSupport(route,a.supportT,supportPoint);
    a.supportWait=Math.max(0,a.supportWait-dt);
    if(ecology && !summoned && !a.departing && !a.rockHop && (a.hops || a.info.form==='kingfisher')) watchPrey(a,route,dt);
    if(smart() && clock>=a.thinkAt) {
      population.near(a.x,a.z,3.8,a,sensed);
      const intruder=sensed.find(b=>b.visible && b.scale>a.scale*1.35 && Math.abs(a.base-b.base)<2 &&
        Math.hypot(a.x-b.x,a.z-b.z)<a.radius+b.radius+1.3);
      if(intruder) {
        if(a.flies) a.departing=true;
        else {
          const end=route.points[8],start=route.points[0];
          const along=(intruder.x-a.x)*(end.x-start.x)+(intruder.z-a.z)*(end.z-start.z);
          a.supportDirection=along>0?-1:1;
        }
        a.supportWait=0;
      }
      a.thinkAt=clock+1.1+a.depth;
    }
    if(a.hops) { rockHop(a); return; }
    if(a.flies) {
      // Land vertically over a real perch and open the wings before lifting off.
      if(summoned || (a.supportWait===0 && a.fold>.995)) a.departing=true;
      const ground=at.y-a.sole, top=ground+a.scale*1.4;
      const fold=a.departing ? 0 : 1-THREE.MathUtils.smoothstep(a.base-ground,.02,a.scale*.48);
      a.fold=approach(a.fold,fold,dt*1.8);
      const x=approach(a.x,at.x,dt*.35),z=approach(a.z,at.z,dt*.35);
      const height=a.departing && a.fold<.70 ? top : ground;
      const base=approach(a.base,height,dt*(a.departing?1.18:.78));
      if(supportRoom(a,x,z,base,a.heading)) {
        a.x=x; a.z=z; a.base=base; population.place(a);
      } else if(!a.departing) a.departing=true;
      a.y=a.base; a.beat+=dt*a.wingRate*(1-a.fold); a.wingPower=1-a.fold;
      if(a.departing && a.base>=top-.005) {
        a.onSupport=a.departing=false; a.returnIn=8+a.phase*1.7;
        a.level=a.goalLevel=a.base; a.planIn=0; destination(a);
      }
      return;
    }
    const next=sampleHabitatSupport(route,a.supportT+a.supportDirection*.025,tangent);
    const heading=Math.atan2(at.z-next.z,next.x-at.x),turn=wrap(heading-a.heading);
    const yaw=a.heading+clamp(turn,-dt*1.8,dt*1.8);
    const cruise=a.gait[0]*a.pace*(summoned?1.15:.76);
    let speed=approach(a.velocity,a.supportWait || Math.abs(turn)>.85 ? 0 : cruise,dt*.95);
    const progress=clamp(a.supportT+a.supportDirection*speed*dt/route.length,.08,.92);
    const p=sampleHabitatSupport(route,progress,supportPoint);
    if(!supportRoom(a,p.x,p.z,p.y-a.sole,yaw)) {
      // Furniture across the branch: turn back along it at once rather than wait in front of it.
      speed=0;
      if(!a.supportWait) a.supportDirection*=-1;
    } else {
      a.supportBlocked=0;
      a.supportT=progress; a.x=p.x; a.z=p.z; a.base=p.y-a.sole;
      a.heading=yaw; a.cos=Math.cos(yaw); a.sin=Math.sin(yaw);
      const slope=Math.atan2(next.y-p.y,Math.max(.001,Math.hypot(next.x-p.x,next.z-p.z)));
      a.pitch=lerp(a.pitch,clamp(slope,-.80,.80)*Math.cos(turn),.18);
      population.place(a);
    }
    if((a.supportDirection>0 && a.supportT>=.92) || (a.supportDirection<0 && a.supportT<=.08)) {
      a.supportWait=1.2+a.phase*.30; a.supportDirection*=-1;
    }
    a.velocity=speed; a.amplitude=lerp(a.amplitude,Math.min(1,speed/cruise),.18);
    a.beat+=TAU*speed*dt/(a.stride*a.scale); a.y=a.base;
  }
  function forage(a) {
    if(!food?.particles.length || !a.swims || a.amphibious) return null;
    mouth.set(a.x+a.cos*.38*a.scale,a.y+.15*a.scale,a.z-a.sin*.38*a.scale);
    if(!a.meal || a.meal.eaten || a.meal.age>21) {
      a.meal=null;
      if(clock<(a.seekMealAt ?? 0)) return null;
      a.seekMealAt=clock+.28;
      a.meal=food.find(mouth,'any',5.2,a.index,p=>Math.abs(p.z-channelZ(p.x))<2.6);
    }
    const meal=a.meal;
    if(!meal) return null;
    if(food.consume(meal,mouth,.43*a.scale)) { a.meal=null; return null; }
    const low=a.floor-a.sole+.043, high=waterLevel-a.maxY-.045;
    a.goalLevel=clamp((meal.y-.15*a.scale-low)/Math.max(.05,high-low),0,1);
    a.levelTime=.5; a.rest=0;
    return meal;
  }
  function step(a,day) {
    if(!a.visible) {
      a.retryIn-=TICK;
      if(a.retryIn>0 || !clearSpawn(a)) return;
      a.homeX=a.x; a.homeZ=a.z; a.floor=floorAt(a.x,a.z); a.y=a.base+verticalMotion(a); destination(a); prev(a,true);
    }
    prev(a);
    const meal=forage(a);
    const dt=TICK, summoned=Boolean(meal) || (calling>0 && a.touchX!==null);
    if(a.onSupport) { supportedStep(a,summoned); return; }
    if(a.flies && a.support) a.returnIn-=dt;
    const perch=a.flies && !summoned && a.support && a.returnIn<=0 ? a.support.center : null;
    if(perch) {
      a.goalLevel=perch.y-a.sole+a.scale*1.40; a.levelTime=.5;
      if(Math.hypot(a.x-perch.x,a.z-perch.z)<.17 && Math.abs(a.base-a.goalLevel)<.22) {
        a.onSupport=true; a.supportWait=3+a.phase*.69; a.velocity=0; a.departing=false;
        return;
      }
    }
    if(smart() && !summoned && !perch && !a.maneuver) {
      if(clock>=a.noticeAt) reactToResident(a);
      if(clock>=a.thinkAt && !a.rest) { destination(a); a.planIn=0; }
    }
    const destX=meal?.x ?? (summoned?a.touchX:perch?perch.x:a.goalX);
    const destZ=meal?.z ?? (summoned?a.touchZ:perch?perch.z:a.goalZ);
    let dx=destX-a.x,dz=destZ-a.z,distance=Math.hypot(dx,dz);
    const cruising = a.info.group === 'fish' && !summoned;
    if(!a.maneuver && !summoned && !perch && a.intent==='graze' && distance<.38) {
      // A short picking bout animates the mouthparts on the plant; then the animal moves on.
      a.grazingUntil=clock+.65+.56*a.depth;
      a.rest=a.grazingUntil-clock;
      destination(a); a.planIn=0;
      dx=a.goalX-a.x; dz=a.goalZ-a.z; distance=Math.hypot(dx,dz);
    } else if(!a.maneuver && !summoned && !perch && distance<(cruising ? 1.25 : .28) && a.rest<=0) {
      a.rest=cruising || a.info.movement==='soar' ? 0 : a.flies?.24+random()*.54:.45+random()*2.2;
      destination(a); a.side=0; a.planIn=0;
      dx=a.goalX-a.x; dz=a.goalZ-a.z; distance=Math.hypot(dx,dz);
    }
    a.rest=Math.max(0,a.rest-dt); a.planIn-=dt;
    if(!a.maneuver && !summoned && !a.flies && !a.swims && !a.hops && a.rest===0) {
      a.bout-=dt;
      if(a.bout<=0) {
        a.rest=(watchful.has(a.info.form)?2.4:.38)+random()*(watchful.has(a.info.form)?3.4:1.45);
        a.bout=3.0+random()*8.5;
      }
    }
    if(a.levelTime>0) a.levelTime-=dt;
    else a.goalLevel=a.homeLevel;
    if(a.maneuver && (a.escapeTime<=0 || distance<.10)) {
      a.maneuver=0; a.reversing=false; a.planIn=0;
      destination(a);
    }
    const moving=a.rest<=0 && distance>.13, escaping=a.maneuver!==0;
    if(escaping) a.escapeTime=Math.max(0,a.escapeTime-dt);
    population.near(a.x,a.z,a.radius+largest+2.6,a,neighbors);
    const away=!a.onSupport && !a.hops ? overlapped(a) : null;
    if(away && a.rest>0 && !summoned) {
      // Resting on top of another animal: get up and move off it.
      a.rest=0; a.goalX=a.x+away.x*2; a.goalZ=a.z+away.y*2;
      dx=a.goalX-a.x; dz=a.goalZ-a.z; distance=Math.hypot(dx,dz);
    }
    if((moving || away) && !escaping && (a.planIn<=0 || away)) {
      // Bend the course off any animal it has brushed into.
      const bearing=away ? Math.atan2(-(dz/Math.max(distance,1e-4)+away.y*2),dx/Math.max(distance,1e-4)+away.x*2) : Math.atan2(-dz,dx);
      const direct=ecology && a.swims && !summoned ? deflectFromCascade(a,bearing,ecology.cascade,.32+.68*a.level) : bearing;
      // Passing through, an animal heads straight for its destination.
      const next=clock<a.ghostUntil ? direct : selectCourse(a,direct,distance);
      a.hasCourse=true;
      if(next!==null) a.course=next;
      else if(clock>=a.ghostUntil) { a.course=direct; a.ghostUntil=clock+1; }
      a.planIn=.14+.038*Math.cos(a.phase);
    }
    const activity=lerp(.63,1,a.nightActive?1-day:day), fleeing=summoned && clock<a.fleeUntil;
    const cruise=a.gait[0]*a.pace*activity*(summoned?(fleeing?2.5:1.32):smart() && a.intent==='retreat' && clock<a.noticeAt?1.40:1)*(a.amphibious ? .46+.54*a.immersion : 1);
    const angle=moving && a.hasCourse && !escaping ? wrap(a.course-a.heading) : 0;
    const turnLimit=(a.info.form==='tortoise' ? 1.12 : 2.35)*(fleeing?1.9:1);
    const turnResponse=a.info.form==='orb' || a.info.form==='grazer' ? 1.65 : 3.2;
    const idealTurn=clamp(turnResponse*angle,-turnLimit,turnLimit);
    a.turnRate=approach(a.turnRate,idealTurn,(a.flies?5.5:6.4)*(fleeing?2.2:1)*dt);
    const yaw=a.hops && a.jumpPhase<1 ? a.heading : a.heading+a.turnRate*dt;
    // Walkers slow right down to turn; fliers bank through the turn and keep some airspeed.
    const turnBrake=a.flies && a.info.movement!=='hover' ? clamp(.42+.58*Math.cos(angle),.38,1) : clamp((Math.cos(angle)+.07)/.89,0,1);
    let target=moving && a.hasCourse ? (cruising ? cruise*(.38+.62*turnBrake) : Math.min(cruise,Math.max(0,distance-.12)*1.7)*turnBrake) : 0;
    if(a.info.form==='orb') target*=.70+.64*Math.max(0,Math.cos(a.beat-.48));
    let travelYaw=escaping?a.escapeYaw:yaw;
    if(escaping) target=Math.min(.55,cruise*.85,Math.max(.05,distance)*1.7);
    if(!escaping && target>0 && a.velocity>.09 && clock>=a.ghostUntil && !permits(a,travelYaw,.16+a.velocity*.37+a.velocity*a.velocity/(2.4+cruise),.095,a.level,.34,true,yaw)) {
      // Ease off for what lies ahead and turn, but never come to a standstill.
      target=Math.min(target,cruise*(a.flies && a.hasCourse && permits(a,a.course,.16+a.velocity*.3,.075) ? .5 : .28));
    }
    let speed=approach(a.velocity,target,dt*(target>a.velocity?.66+cruise*.83:1.04+cruise*1.40)*(fleeing?3:1));
    if(a.hops) {
      a.jumpWait=Math.max(0,a.jumpWait-dt);
      if(a.jumpPhase===1 && !a.jumpWait && target>.08 && Math.abs(angle)<.78) {
        const launch=Math.min(target*1.75, distance/a.flightTime);
        // A hopper held up jumps on regardless, passing over or through what stood in its way.
        if(clock<a.ghostUntil || permits(a,travelYaw,launch*a.flightTime,escaping?.021:.04,a.level,escaping?0:.20,true,yaw)) {
          a.launchYaw=travelYaw;
          a.launchSpeed=launch; a.jumpPhase=0;
        }
      }
      const oldPhase=a.jumpPhase;
      if(oldPhase<1) travelYaw=a.launchYaw;
      a.jumpPhase=Math.min(1,oldPhase+dt/a.flightTime);
      speed=a.launchSpeed*(a.jumpPhase-oldPhase)*a.flightTime/dt;
      a.beat+=TAU*(a.jumpPhase-oldPhase);
      if(oldPhase<1 && a.jumpPhase===1) a.jumpWait=(a.info.form==='toad'?.52:.16)+.28*a.depth;
    }
    const p=locate(a,travelYaw,speed*dt),nx=p.x,nz=p.y;
    // Following a diagonal riverbank must not amplify a step or shift a resident to a far edge.
    const length=Math.hypot(nx-a.x,nz-a.z),fraction=length>speed*dt && length>0 ? speed*dt/length : 1;
    let x=lerp(a.x,nx,fraction),z=lerp(a.z,nz,fraction),floor=floorAt(x,z);
    // Birds and swimmers gain or lose height on an incline while moving forward; only hovering
    // insects, hummingbirds and the alien orbs can rise or sink almost straight in place.
    const hovering=a.info.movement==='hover';
    const climb=a.flies ? (hovering ? .62 : Math.max(.16,speed*.62)) : Math.max(.1,speed*.5);
    const nextLevel=approach(a.level,a.goalLevel,dt*Math.min(a.flies?.75:.43,climb));
    let level=nextLevel;
    let base=baseHeight(a,floor,level), acceptedYaw=yaw;
    let allowed=canAdvance(a,x,z,base,yaw);
    // A passing resident can block a climb or a pivot while the horizontal corridor
    // remains open. Accept the safe components separately before declaring a stall.
    if(!allowed && level!==a.level) {
      level=a.level; base=baseHeight(a,floor,level);
      allowed=canAdvance(a,x,z,base,yaw);
    }
    if(!allowed && yaw!==a.heading) {
      acceptedYaw=a.heading;
      allowed=canAdvance(a,x,z,base,acceptedYaw);
      if(allowed) a.turnRate=0;
    }
    if(!allowed && a.flies && nextLevel!==a.level && canAdvance(a,a.x,a.z,baseHeight(a,a.floor,nextLevel),a.heading)) {
      x=a.x; z=a.z; floor=a.floor; level=nextLevel; base=baseHeight(a,floor,level);
      acceptedYaw=a.heading; allowed=true;
    }
    if(!allowed && yaw!==a.heading) {
      x=a.x; z=a.z; floor=a.floor; level=a.level; base=a.base; acceptedYaw=yaw;
      allowed=canAdvance(a,x,z,base,yaw);
    }
    if(!allowed && clock>=a.ghostUntil && Math.hypot(p.x-a.x,p.y-a.z)>1e-5) {
      // Held up by the scenery: take the step anyway and keep going for a moment until clear.
      x=lerp(a.x,nx,fraction); z=lerp(a.z,nz,fraction); floor=floorAt(x,z);
      level=nextLevel; base=baseHeight(a,floor,level); acceptedYaw=yaw;
      if(allowedPlace(a,x,z)) { allowed=true; a.ghostUntil=clock+.8; }
      else { destination(a); a.planIn=0; }
    }
    if(allowed) {
      a.velocity=Math.hypot(x-a.x,z-a.z)/dt;
      a.x=x; a.z=z; a.base=base; a.floor=floor; a.heading=acceptedYaw; a.level=level;
      a.cos=Math.cos(acceptedYaw); a.sin=Math.sin(acceptedYaw);
      population.place(a);
    } else {
      a.velocity=0; a.turnRate=0; a.planIn=Math.min(a.planIn,.05);
    }
    if(a.amphibious) a.immersion=THREE.MathUtils.smoothstep(waterLevel-a.floor,.04,a.maxY-a.minY+.12);
    if(ecology && onContact && clock>=a.senseAt) {
      a.senseAt=clock+.40+.17*a.depth;
      if(a.velocity>.11 && a.swims && Math.abs(waterLevel-a.base-a.maxY)<.25)
        onContact(a.x,waterLevel,a.z);
      let nearest=null,best=Infinity;
      ecology.plants.nearby(a.x,a.z,.86,(site,d2)=>{
        if(d2<best && a.base<=site.top+.21 && a.base+a.maxY>=site.y-.12) { nearest=site; best=d2; }
      });
      if(nearest && (a.velocity>.09 || a.grazingUntil>clock))
        onContact(a.x,Math.min(a.base+.08,nearest.top),a.z);
    }
    if(onContact && !ecology && !a.flies && (!a.swims || a.amphibious) && clock>=a.nextContact) {
      const landed=a.hops && a.jumpPhase===1 && a.jumpWait>0 && a.velocity>0;
      if(landed || (!a.hops && a.velocity>.12)) {
        onContact(a.x,a.base,a.z);
        a.nextContact=clock+(a.hops?.28:1.55+a.phase*.31);
      }
    }
    const progress=Math.hypot(a.x-a.checkX,a.z-a.checkZ,a.base-a.checkBase);
    if(progress>clamp(a.gait[0]*.44,.09,.38)) {
      a.checkX=a.x; a.checkZ=a.z; a.checkBase=a.base; a.stuck=0;
    } else if((moving || perch) && !escaping) a.stuck+=dt;
    if(!escaping && a.stuck>1.2) {
      a.stuck=0;
      if(clock>=a.ghostUntil) a.ghostUntil=clock+1.2;
      else recoverCourse(a);
    }
    // Translate accepted travel into footfalls, tail waves and hops. Wings continue
    // to beat while hovering; planted feet stop when a passage is occupied.
    const effort=clamp(a.velocity/(a.gait[0]*a.pace),0,1.5);
    const picking=!summoned && a.grazingUntil>clock;
    const amplitude=picking?.36:a.flies?.56+.43*Math.min(1,effort):Math.min(1,effort);
    a.amplitude=lerp(a.amplitude,amplitude,1-Math.exp(-dt*5.8));
    const travel=a.velocity*dt/a.scale*(a.reversing?-1:1);
    if(a.flies) {
      const glide=a.info.movement==='soar' && effort>.62 && Math.abs(a.turnRate)<.66;
      const pulse=.5+.5*Math.sin(clock*(a.info.form==='sail'?.76:1.48)+a.phase);
      const power=glide ? THREE.MathUtils.smoothstep(pulse,.24,.68) : 1;
      a.wingPower=lerp(a.wingPower,power,1-Math.exp(-dt*5.2));
      a.beat+=dt*a.wingRate*(.65+.35*a.wingPower);
    } else if (strides[a.info.form] && !a.hops) {
      // Take small steps around the outside of a pivot even with the body nearly stationary.
      const pivot=Math.abs(a.heading-a.oldYaw)*a.halfZ/a.scale;
      const stepPhase=TAU*(travel+Math.sign(travel || 1)*pivot)/a.stride;
      a.beat+=a.amphibious ? lerp(stepPhase,dt*a.gait[1]*(.036+effort),a.immersion) : stepPhase;
    } else if (a.info.movement==='slither') a.beat+=travel*4.35;
    else if(!a.hops) a.beat+=dt*a.gait[1]*(.036+effort);
    if(picking) a.beat+=dt*4.2;
    let pitch=0,roll=0;
    if(a.flies) {
      roll=clamp(a.turnRate*effort*(a.info.movement==='hover'?.065:.22),-.44,.44);
      // The body follows the flight path: nose up through a climb, down through a descent.
      const steepest=a.info.movement==='hover' ? .24 : .52;
      pitch=clamp(Math.atan2(a.base-a.oldBase,Math.max(.03,a.velocity*dt)),-steepest,steepest);
    } else if(a.swims) {
      roll=clamp(a.turnRate*effort*.05,-.13,.13);
      pitch=clamp(Math.atan2(a.base-a.oldBase,Math.max(.018,a.velocity*dt)),-.42,.42);
    } else {
      const ahead=floorAt(a.x+.37*a.cos,a.z-.37*a.sin);
      pitch=clamp(Math.atan2(ahead-a.floor,.37),-.48,.48);
      const across=floorAt(a.x+.33*a.sin,a.z+.33*a.cos);
      roll=clamp(-Math.atan2(across-a.floor,.33),-.35,.35);
      if(a.hops) pitch+=.19*Math.sin(TAU*a.jumpPhase);
    }
    if(picking) pitch-=.14+.035*Math.sin(a.beat);
    a.y=a.base+verticalMotion(a);
    a.pitch=lerp(a.pitch,pitch,1-Math.exp(-dt*6.2));
    a.roll=lerp(a.roll,roll,1-Math.exp(-dt*4.8));
  }
  function fleeSpot(a,x,z) {
    const away=Math.atan2(a.x-x,a.z-z), reach=(a.flies?4.4:a.hops?3.4:2.7)+a.radius;
    for(let j=0;j<12;j++) {
      const theta=away+(j%2?1:-1)*Math.ceil(j/2)*.41;
      const p=inBounds(a,a.x+Math.sin(theta)*reach,a.z+Math.cos(theta)*reach);
      const base=baseHeight(a,floorAt(p.x,p.y)),yaw=Math.atan2(a.z-p.y,p.x-a.x);
      if(!obstacleFree(a,p.x,p.y,base,p.x,p.y,base,yaw)) continue;
      population.near(p.x,p.y,a.radius+largest+.2,a,spawnNeighbors);
      if(spawnNeighbors.some(b=>intersects(a,p.x,p.y,base,yaw,b,.07))) continue;
      return p;
    }
    return null;
  }
  function attract(x,z) {
    if(!actors.length || !Number.isFinite(x)||!Number.isFinite(z)) return false;
    // Only a touch out of the blue startles; animals already answering a call stay calm.
    const surprise=calling<=0;
    calling=6.5;
    for(const a of actors) {
      a.touchX=null;
      if(!surprise || !a.visible || !skittish.has(a.info.form) || Math.hypot(a.x-x,a.z-z)>1.6+a.radius*1.8) continue;
      const p=fleeSpot(a,x,z);
      if(!p) continue;
      a.touchX=p.x; a.touchZ=p.y; a.fleeUntil=clock+1.6; a.rest=0; a.planIn=0;
      if(a.flies) { a.goalLevel=a.homeLevel+1.1; a.levelTime=2.4; }
    }
    // Ambush hunters hold their ground and only the curious approach.
    const visitors=actors.filter(a=>a.visible && a.touchX===null && !watchful.has(a.info.form)
      && Math.hypot(a.x-x,a.z-z)<Math.min(12,width*.87+2));
    visitors.sort((a,b)=>Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z));
    const spacing=visitors.reduce((sum,a)=>sum+Math.max(a.halfZ,a.radius*.53),0)/Math.max(1,visitors.length)*1.45;
    visitors.forEach((a,i)=>{
      const angle=visitors.length===1 ? a.phase : i*GOLDEN_ANGLE+.31;
      const radius=visitors.length===1?.82:Math.sqrt(i+.24)*spacing;
      const slotX=x+Math.sin(angle)*radius,slotZ=z+Math.cos(angle)*radius;
      for(let j=0;j<20;j++) {
        const d=Math.sqrt(j)*.51,theta=angle+j*GOLDEN_ANGLE,p=inBounds(a,slotX+Math.cos(theta)*d,slotZ+Math.sin(theta)*d);
        const base=baseHeight(a,floorAt(p.x,p.y)),yaw=Math.atan2(a.z-p.y,p.x-a.x);
        if(!obstacleFree(a,p.x,p.y,base,p.x,p.y,base,yaw)) continue;
        population.near(p.x,p.y,a.radius+largest+.2,a,spawnNeighbors);
        if(spawnNeighbors.some(b=>intersects(a,p.x,p.y,base,yaw,b,.07))) continue;
        a.touchX=p.x; a.touchZ=p.y; break;
      }
      a.rest=0; a.planIn=0;
    });
    return true;
  }
  function update(delta,day) {
    daylight=day;
    if(scenery.refresh()) for(const a of actors) {
      if(a.onSupport && !supportRoom(a,a.x,a.z,a.base,a.heading)) {
        a.onSupport=false; a.returnIn=8;
        if(a.hops) {
          if(a.rockHop) a.rockHop.target.taken=false;
          a.rockHop=a.rockAim=null; a.support.taken=false; a.support=null; a.jumpPhase=1;
        }
      }
      if(!a.onSupport && (!a.visible || !obstacleFree(a,a.x,a.z,a.base,a.x,a.z,a.base,a.heading))) {
        clearSpawn(a); a.floor=floorAt(a.x,a.z); a.base=baseHeight(a,a.floor);
        a.y=a.base+verticalMotion(a); a.velocity=0; a.turnRate=0; a.planIn=0; prev(a,true);
      }
    }
    remainder+=Math.max(0,delta);
    while(remainder>=TICK-1e-10) {
      clock+=TICK; remainder-=TICK;
      food?.step(TICK);
      for(const a of actors) step(a,day);
      calling=Math.max(0,calling-TICK);
    }
    return clamp(remainder/TICK,0,1);
  }
  function setWeather(level) { rain=clamp(level,0,1); }
  return {start,update,attract,food,setWeather,isAttracted:()=>calling>0 || Boolean(food?.active())};
}
