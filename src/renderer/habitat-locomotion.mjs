import { deflectFromCascade } from './paludarium-ecology.mjs';
import * as THREE from '../../node_modules/three/build/three.module.js';
import { createFoodSimulation } from './aquarium-feeding.mjs';
import { aquariumObstacles } from './aquarium-obstacles.mjs';
import { findHabitatSupport, furnitureSupports, sampleHabitatSupport, usesSupports } from './habitat-supports.mjs';

const { clamp, lerp } = THREE.MathUtils;
const TAU=Math.PI*2, GOLDEN_ANGLE=2.39996323;
const CELL=3.5, TICK=1/30;
const key=(x,z)=>x*65536+z;
const wrap=angle=>Math.atan2(Math.sin(angle),Math.cos(angle));
const approach=(value,target,amount)=>value+clamp(target-value,-amount,amount);
const flights=new Set(['flutter','hover','soar']);
const nightAnimals=new Set(['gecko','snake','viper','rodent','salamander','newt','moth','firefly','scorpion','spider','orb']);
// Sit-and-wait hunters that shoot out a tongue or raptorial legs at an insect passing in front of them.
const CATCHERS=new Set(['frog','toad','chameleon','mantis','gecko','salamander']);
// Desert animals that wait in ambush half buried in the sand.
const BURIERS=new Set(['sandSkink','sandBoa','hornedViper','sidewinder']);
// Lizards that run reared up on their hind legs at a sprint.
const BIPEDS=new Set(['basilisk','zebraTail','collaredLizard']);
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

// The back limit of the animals' floor: deeper in the terrarium and on the alien planet, whose scenery
// runs on behind the usual -10, so their residents have more room.
export function habitatBack(habitat) {
  return habitat==='terrarium' || habitat==='alien' ? -16 : -10;
}

export function habitatLocomotion({actors,random,width,visibleWidth,habitat,channelZ,waterLevel,floorAt,decorations,staticObstacles,onContact,foodRandom,ecology,supports=[],smart=()=>false}) {
  const wet=habitat==='paludarium' && typeof channelZ==='function';
  // How far back the animals may go. The terrarium and the alien planet have a deep floor.
  const back=habitatBack(habitat);
  const scenery=sceneryIndex(staticObstacles,decorations),population=populationIndex();
  const from=new THREE.Vector3(),to=new THREE.Vector3(),where=new THREE.Vector2();
  const neighbors=[],spawnNeighbors=[],sensed=[];
  let daylight=1;
  const socialForms=new Set(['bird','parrot','fish','ant','grazer','orb','petal']);
  const supportPoint=new THREE.Vector3(),tangent=new THREE.Vector3();
  let largest=0,clock=0,remainder=0,calling=0,rain=0,refreshAt=0;
  scenery.refresh();
  const food=wet && foodRandom ? createFoodSimulation({random:foodRandom,floor:floorAt,flow:.20,obstacles:scenery}) : null;
  const mouth=new THREE.Vector3();

  // The first point going up the bank from z where the floor stands at least `level` high, found to the
  // centimetre so that the edge of a lane runs smoothly along the shore instead of in steps.
  function shoreline(x,z,level,step=.32,steps=12) {
    if(floorAt(x,z)>=level) return z;
    let wet=z, dry=null;
    for(let i=1;i<=steps;i++) { const at=z-step*i; if(floorAt(x,at)>=level) { dry=at; break; } wet=at; }
    if(dry===null) return z-step*steps;
    for(let i=0;i<6;i++) { const mid=(wet+dry)*.5; if(floorAt(x,mid)>=level) dry=mid; else wet=mid; }
    return dry;
  }
  function lane(actor,x,z) {
    if(!wet || actor.flies) return clamp(z,back,6.8);
    const channel=channelZ(x),distance=z-channel;
    if(actor.amphibious) return channel+clamp(distance,-4.75,4.75);
    if(actor.swims) return channel+clamp(distance,-2.36,2.36);
    // Waders and crabs keep to the shore, a strip wide enough for two to pass each other, and never
    // further out than water they can stand in: a crab stays on the wet margin, a heron wades knee-deep.
    // They may also go up onto the bank, as land crabs and herons do.
    if(actor.info.movement==='wade') return shoreline(x,channel+clamp(distance,-7.4,-3.2),waterLevel-(actor.wadeDepth ?? .08),.25,12);
    // Relief can leave a low pocket even on the inland side of the channel.
    return shoreline(x,channel+clamp(distance,-7.40,-4.45),waterLevel+.065,.32,8);
  }
  function inBounds(actor,x,z) {
    // Bank depth and the edges of the camera frustum depend on one another.
    // Resolve both during placement so the first simulation frame never snaps sideways.
    // Destinations keep a little way off the front and back of the habitat, so animals do not end up
    // turning against those limits.
    if(!wet || actor.flies) z=clamp(z,back+.6,6.2);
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
    if(a.hops) return 4*a.jumpHeight*(a.flightScale>1 ? 2.8 : 1)*a.jumpPhase*(1-a.jumpPhase);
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
    if(!overlaps || a.flies || b.flies) return overlaps;
    // The thin tail end of a newt or a lizard is not as wide or tall as its head, and the pectoral fins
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
  // Looking for room to appear tries up to 1400 places; a retry tries a slice of them and the next
  // retry carries on from there, so an animal waiting for room never costs a whole search per attempt.
  function clearSpawn(a,budget=1401) {
    const originalX=a.x,originalZ=a.z,originalHeading=a.heading;
    const first=budget>=1401 ? 0 : (a.spawnCursor ?? 0);
    a.spawnCursor=(first+budget)%1401;
    for(let n=0;n<budget;n++) {
      const i=(first+n)%1401;
      const angle=a.phase+i*GOLDEN_ANGLE, r=Math.sqrt(i)*1.12;
      let candidateX=originalX+Math.cos(angle)*r,candidateZ=originalZ+Math.sin(angle)*r;
      if(i>48) {
        // Uniform samples *inside* the available habitat. Merely clamping a large
        // outward spiral packs swimmers on the two banks of the same narrow channel.
        const u=(i*.618034+a.phase/TAU)%1,v=(i*.754878+a.depth)%1;
        candidateZ=lerp(back,6.8,v);
        candidateX=(u*2-1)*visibleWidth(candidateZ)*.94;
        if(wet && !a.flies) {
          const center=channelZ(candidateX);
          if(a.swims) {
            candidateZ=center+(v*2-1)*2.34;
            a.level=[.08,.90,a.homeLevel][i%3];
          } else if(a.info.movement==='wade') candidateZ=center-(3.55+.4*v);
          else candidateZ=center-(4.46+2.9*v);
          // Along the channel, or for a long-legged wader also aslant, which may fit between the stones.
          a.heading=Math.atan2(channelZ(candidateX-.1)-channelZ(candidateX+.1),.2)+(i%2)*Math.PI
            +(a.info.movement==='wade' ? [0,0,.7,-.7][(i>>1)%4] : 0);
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
    // Tortoises crop grass, prickly pear and living stones.
    const cropper=a.info.form==='tortoise';
    // Insects and hummingbirds hover at the flowers; a hummingbird never lands.
    const hover=a.flies && (a.info.group==='insects' || a.info.form==='hummingbird');
    let site,score=Infinity,gx,gz;
    ecology.plants.nearby(a.x,a.z,5.7,(p,d2)=>{
      if(p===a.lastPlant || d2<.46 || d2>score+1.6) return;
      if(a.swims && !a.amphibious && p.y>waterLevel-.22 || !a.swims && !a.flies && p.top<waterLevel) return;
      if(hover && p.top<waterLevel+.2) return;
      const yaw=Math.atan2(a.z-p.z,p.x-a.x);
      // Approach the edge of the clump, leaving room for the body to turn.
      const offset=grazer?.23:cropper?.34+a.halfX*.5:.58+a.halfZ*.35;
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
    // A butterfly or a moth often settles on the plant and fans its wings there.
    if(hover && (a.info.form==='butterfly' || a.info.form==='moth') && random()<.6) {
      if(!a.plantPerch) { a.homeSupport=a.support; a.homeSupportT=a.supportT; }
      a.support=plantPerch(site); a.supportT=.5; a.plantPerch=true; a.returnIn=0;
    }
    a.goalX=gx; a.goalZ=gz; a.thinkAt=clock+3.1;
    a.intent=grazer || cropper?'graze':hover?'inspect foliage':'seek cover';
    if(grazer || hover) {
      a.goalLevel=grazer?.035:Math.max(floorAt(gx,gz)+.5,site.top+.31);
      a.levelTime=3.1;
    }
    return true;
  }
  // A perch on top of a plant, shaped like a support so that the landing and the take-off are the usual ones.
  function plantPerch(site) {
    const top=new THREE.Vector3(site.x,site.top,site.z);
    return { center:top, points:Array.from({length:9},()=>top), length:.01, plant:true, taken:false };
  }
  // Two of a kind close together greet or court each other with their display: push-ups, a call,
  // a crest, fanned wings, a preen. The other answers when it is at rest.
  function court(a) {
    // Derived from the phase, so the habitat's dice are left as they were.
    a.courtAt=clock+22+(a.phase*13.7+clock)%14;
    population.near(a.x,a.z,2.8,a,sensed);
    const mate=sensed.find(b=>b.visible && b.info.id===a.info.id && Math.abs(b.base-a.base)<.8);
    if(!mate) return;
    a.socialPending=true; mate.socialPending=true;
    mate.courtAt=Math.max(mate.courtAt ?? 0,clock+12);
  }
  // Ants run to and fro along one line between their nest and the field, so a trail forms.
  const NESTS=new Set(['sandNest','termite','burrow']);
  function antTrail(a) {
    let nest=null, nearest=Infinity;
    for(const node of decorations) {
      if(!NESTS.has(node.name)) continue;
      const d=Math.hypot(node.position.x-a.x,node.position.z-a.z);
      if(d<nearest) { nearest=d; nest=node; }
    }
    if(!nest || nearest>14) return false;
    a.antOut=!a.antOut;
    const {x,z}=nest.position;
    const angle=Math.atan2(z,x)+Math.PI+.4;
    const reach=a.antOut ? 2.8+random()*1.4 : .35;
    const p=inBounds(a,x+Math.cos(angle)*reach+(random()-.5)*.3,z+Math.sin(angle)*reach+(random()-.5)*.3);
    const base=baseHeight(a,floorAt(p.x,p.y)), yaw=Math.atan2(a.z-p.y,p.x-a.x);
    if(Math.hypot(p.x-a.x,p.y-a.z)<.5 || !obstacleFree(a,a.x,a.z,a.base,p.x,p.y,base,yaw)) return false;
    a.goalX=p.x; a.goalZ=p.y; a.intent='trail'; a.thinkAt=clock+6;
    return true;
  }
  // At night the alien fliers are drawn to whatever glows: lantern pods, starlight bulbs, geodes, crystals.
  const ALIEN_LIGHTS=new Set(['lantern','starfruit','ionGeode','crystalField','prism','orb']);
  function seekLight(a) {
    if(habitat!=='alien' || !a.flies || daylight>.3 || clock<(a.nextLight ?? a.phase*6)) return false;
    a.nextLight=clock+10+random()*10;
    let best=null, nearest=Infinity;
    for(const node of decorations) {
      if(!ALIEN_LIGHTS.has(node.name)) continue;
      const d=Math.hypot(node.position.x-a.x,node.position.z-a.z);
      if(d<nearest && d<16) { nearest=d; best=node; }
    }
    if(!best) return false;
    const angle=random()*TAU, reach=.6+(best.scale?.x ?? 1)*.5;
    const p=inBounds(a,best.position.x+Math.cos(angle)*reach,best.position.z+Math.sin(angle)*reach);
    a.goalX=p.x; a.goalZ=p.y; a.intent='light';
    a.goalLevel=floorAt(p.x,p.y)+1.1+(best.scale?.y ?? 1)*.8; a.levelTime=3;
    return true;
  }
  // A strike at an insect passing in front of a resting hunter. The insect always gets away.
  function huntInsect(a) {
    a.huntAt=clock+.45;
    population.near(a.x,a.z,1.6,a,sensed);
    for(const b of sensed) {
      if(!b.visible || !b.flies || b.info.group!=='insects' || b.scale>a.scale*1.3) continue;
      const dx=b.x-a.x, dz=b.z-a.z, distance=Math.hypot(dx,dz);
      if(distance>1.4 || distance<.05 || (dx*a.cos-dz*a.sin)/distance<.5 || Math.abs(b.base-a.base)>1.2) continue;
      a.strikePending=true;
      a.huntAt=clock+6+random()*5;
      const p=inBounds(b,b.x+dx/distance*2.4,b.z+dz/distance*2.4);
      b.goalX=p.x; b.goalZ=p.y; b.rest=0; b.planIn=0; b.thinkAt=clock+2; b.intent='escape';
      if(b.onSupport) b.departing=true;
      return true;
    }
    return false;
  }
  // Furniture with a use: water to drink from, dens to hide in by day (or from the rain).
  const WATER=new Set(['clayBowl','springBowl','tapirPool','spring','clayLick']);
  const DENS=new Set(['burrow','cork','limestoneCave','cocoHide','mudHollow','clayPot','eelTrap','termite','tangle','cocoaPods']);
  // Warm stone to bask beside in the sun: the basking slab, the butte and the cairn.
  const BASKING=new Set(['sunShelf','mesa','roadstone']);
  function visitFurniture(a) {
    if(clock<(a.nextFurniture ?? a.phase*9) || a.swims || a.onSupport) return false;
    a.nextFurniture=clock+18+random()*24;
    const dayAnimal=!a.nightActive, sleepy=dayAnimal ? daylight<.3 : daylight>.6;
    const wantsDen=!a.flies && (sleepy || (rain>.3 && a.info.group!=='amphibians')) && random()<.7;
    const basker=a.info.group==='reptiles' && !a.nightActive && daylight>.6;
    const kind=wantsDen ? DENS : basker && random()<.5 ? BASKING : random()<.55 ? WATER : null;
    if(!kind) return false;
    let best=null, nearest=Infinity;
    for(const node of decorations) {
      if(!kind.has(node.name)) continue;
      const d=Math.hypot(node.position.x-a.x,node.position.z-a.z);
      if(d<nearest && d<14) { nearest=d; best=node; }
    }
    if(!best) return false;
    // A tarantula waits at the mouth of its burrow rather than inside it.
    const mouth=kind===DENS && a.info.form==='spider';
    const reach=(best.scale?.x ?? 1)*(kind===DENS && !mouth ? .1 : kind===BASKING ? .9 : .75)+a.radius*.6;
    const angle=Math.atan2(a.z-best.position.z,a.x-best.position.x);
    const p=inBounds(a,best.position.x+Math.cos(angle)*reach,best.position.z+Math.sin(angle)*reach);
    a.goalX=p.x; a.goalZ=p.y; a.intent=kind===DENS ? (mouth ? 'shelter' : 'den') : kind===BASKING ? 'bask' : 'drink'; a.den=kind===DENS && !mouth ? best : null;
    return true;
  }
  // Climbers and rock-sitters come down from their branch or rock now and then, wander about, and later
  // climb a free one nearby, instead of pacing the same support for ever.
  // How far a support's end lies from the edge of the rock or wood it runs along: the first point,
  // going outwards from the end, where the animal's whole body is clear of the scenery. null if none.
  function edgeDistance(a,x,z,dx,dz) {
    const yaw=Math.atan2(-dz,dx);
    for(let d=.1;d<=2.6;d+=.1) {
      const px=x+dx*d, pz=z+dz*d;
      if(Math.abs(px)>visibleWidth(pz)*.94) return null;
      // Over water the animal is still on the rock; the place it steps down to must be one it may stand.
      const p=inBounds(a,px,pz);
      if(Math.hypot(p.x-px,p.y-pz)>.05 || !allowedPlace(a,px,pz)) continue;
      const base=baseHeight(a,floorAt(px,pz));
      if(obstacleFree(a,px,pz,base,px,pz,base,yaw,true)) return d;
    }
    return null;
  }
  // The end of a support and the nearest way off it to the ground: straight on, aslant or to the side.
  function supportEnd(a,path,atFirst) {
    const end=sampleHabitatSupport(path,atFirst ? .08 : .92,new THREE.Vector3());
    const inner=sampleHabitatSupport(path,atFirst ? .2 : .8,supportPoint);
    const out=Math.atan2(end.z-inner.z,end.x-inner.x);
    let best=null;
    for(const turn of [0,.78,-.78,1.57,-1.57]) {
      const dx=Math.cos(out+turn), dz=Math.sin(out+turn), edge=edgeDistance(a,end.x,end.z,dx,dz);
      if(edge!==null && (!best || edge<best.edge-.05)) best={end,dx,dz,edge};
    }
    return best ?? {end,edge:null};
  }
  // Climbers and rock-sitters come down from their branch or rock now and then, wander about, and later
  // climb a free one nearby, instead of pacing the same support for ever. Coming down, an animal walks on
  // at the height of the support to its edge and steps down there; climbing, it walks up to that edge
  // on the ground and steps up, so it never walks through the rock or wood.
  function leaveSupport(a) {
    const {dx,dz,edge}=supportEnd(a,a.support,a.supportDirection<0);
    if(edge===null) { a.leaveSupportAt=clock+6; return false; }
    const exit=inBounds(a,a.x+dx*(edge+.15),a.z+dz*(edge+.15)).clone();
    const ground=baseHeight(a,floorAt(a.x,a.z));
    a.climbOffset=(a.climbOffset ?? 0)+a.base-ground;
    a.climbHold=edge;
    a.base=ground; a.floor=floorAt(a.x,a.z);
    a.support.taken=false; a.support=null; a.onSupport=false; a.flipPending=false; a.supportWait=0;
    const beyond=inBounds(a,exit.x+dx*.9,exit.y+dz*.9);
    a.goalX=beyond.x; a.goalZ=beyond.y; a.intent='explore'; a.rest=0; a.planIn=0; a.thinkAt=clock+3;
    a.course=Math.atan2(-dz,dx); a.hasCourse=true;
    a.ghostUntil=clock+(edge+.4)/Math.max(.12,a.gait[0]*a.pace*.55); a.ghostReason='descend';
    a.climbAt=clock+18+a.phase*4;
    return true;
  }
  function seekSupport(a) {
    if(!a.climber || a.onSupport || a.climbTarget || clock<(a.climbAt ?? Infinity)) return false;
    a.climbAt=clock+9+a.phase*2;
    const path=findHabitatSupport(a,supports,habitat,p=>Math.hypot(p.x-a.x,p.z-a.z)<7,waterLevel);
    if(!path) return false;
    // Climb on at the nearer end, stepping up from the ground at the edge beyond it.
    const first=path.points[0], last=path.points[8];
    const atFirst=Math.hypot(first.x-a.x,first.z-a.z)<=Math.hypot(last.x-a.x,last.z-a.z);
    const {end,dx,dz,edge}=supportEnd(a,path,atFirst);
    if(edge===null) { path.taken=false; return false; }
    const outer=inBounds(a,end.x+dx*(edge+.15),end.z+dz*(edge+.15));
    a.climbTarget={path,t:atFirst ? .08 : .92,direction:atFirst ? 1 : -1,until:clock+16,
      x:end.x,y:end.y,z:end.z,outerX:outer.x,outerZ:outer.y,edge:edge+.15,stage:1};
    a.goalX=outer.x; a.goalZ=outer.y; a.intent='climb'; a.thinkAt=clock+16;
    return true;
  }
  // From the end of a rock or branch to the end of another free one close by: it walks or steps across,
  // so climbers on a rock field or a tangle of branches move from one to the next.
  function bridgeTo(a) {
    const here=sampleHabitatSupport(a.support,a.supportT,supportPoint).clone();
    let best=null, nearest=1.5;
    for(const path of supports) {
      if(path===a.support || path.taken || path.kind!==a.support.kind || path.length<Math.max(.8,a.halfX*1.55)) continue;
      for(const t of [.08,.92]) {
        const end=sampleHabitatSupport(path,t,tangent), d=Math.hypot(end.x-here.x,end.z-here.z);
        if(d<nearest && d>.12 && Math.abs(end.y-here.y)<.7) { nearest=d; best={path,t,x:end.x,y:end.y,z:end.z}; }
      }
    }
    if(!best) return false;
    a.support.taken=false; best.path.taken=true;
    a.bridge={x:here.x,y:here.y,z:here.z,to:best,distance:nearest,done:0};
    a.flipPending=false; a.supportWait=0;
    return true;
  }
  function crossBridge(a,dt) {
    const bridge=a.bridge, to=bridge.to, pace=a.gait[0]*a.pace*.6;
    bridge.done=Math.min(bridge.distance,bridge.done+pace*dt);
    const f=bridge.done/bridge.distance;
    const yaw=Math.atan2(bridge.z-to.z,to.x-bridge.x), turn=wrap(yaw-a.heading);
    a.heading+=clamp(turn,-dt*3,dt*3); a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
    a.x=lerp(bridge.x,to.x,f); a.z=lerp(bridge.z,to.z,f);
    // A little step up and over between the two.
    a.base=lerp(bridge.y,to.y,f)-a.sole+.12*a.scale*Math.sin(Math.PI*f);
    a.y=a.base; a.velocity=pace; a.amplitude=lerp(a.amplitude,1,.18);
    a.beat+=TAU*pace*dt/(a.stride*a.scale);
    population.place(a);
    if(f>=1) {
      a.support=to.path; a.supportT=to.t; a.supportDirection=to.t<.5 ? 1 : -1; a.bridge=null;
      a.supportWait=.3+a.phase*.1;
    }
  }
  function dropClimb(a) {
    if(a.climbTarget) a.climbTarget.path.taken=false;
    a.climbTarget=null;
  }
  function mountSupport(a) {
    const {path,t,direction}=a.climbTarget;
    a.climbTarget=null;
    const at=sampleHabitatSupport(path,t,supportPoint);
    // It climbs up from the ground: the body rises to the support as it starts along it.
    a.climbOffset=(a.climbOffset ?? 0)+a.base+(a.climbLift ?? 0)-(at.y-a.sole);
    a.climbLift=0;
    a.support=path; a.onSupport=true; a.supportT=t; a.supportDirection=direction;
    a.supportWait=.5+a.phase*.15; a.flipPending=false; a.velocity=0;
    a.x=at.x; a.z=at.z; a.base=at.y-a.sole;
    a.leaveSupportAt=clock+16+a.phase*6;
    population.place(a);
  }
  function destination(a) {
    // On its way to climb a support, it keeps that aim for a while even when it has to replan.
    if(a.climbTarget) {
      const target=a.climbTarget;
      if(clock<=target.until) {
        a.goalX=target.stage===1 ? target.outerX : target.x; a.goalZ=target.stage===1 ? target.outerZ : target.z;
        a.intent='climb'; return;
      }
      dropClimb(a);
    }
    if(seekSupport(a)) return;
    if(a.info.form==='ant' && antTrail(a)) return;
    if(seekLight(a)) return;
    if(visitPlant(a)) return;
    if(ecology) a.intent='explore';
    if(visitFurniture(a)) return;
    // Cover, basking and company are chosen with or without Smart behaviour; Smart adds reactions and replanning.
    if(chooseInterest(a)) return;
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
      // Walkers first look for somewhere ahead, so they curve on rather than stop to turn round.
      if(i<8 && !a.flies && Math.abs(wrap(heading-a.heading))>2.0) continue;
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
    if(spare) { a.goalX=spare.x; a.goalZ=spare.z; return; }
    // Boxed in on every side: head somewhere anyway and pass through what is in the way, rather than
    // take the current spot as a goal and rest there again and again.
    for(const turn of [0,Math.PI,1.3,-1.3]) {
      const yaw=a.heading+turn+(random()-.5)*.6;
      const p=inBounds(a,a.x+Math.cos(yaw)*2.2,a.z-Math.sin(yaw)*2.2);
      if(Math.hypot(p.x-a.x,p.y-a.z)<.8) continue;
      a.goalX=p.x; a.goalZ=p.y; a.ghostUntil=Math.max(a.ghostUntil,clock+1.4); a.ghostReason='boxed';
      return;
    }
    a.goalX=a.x; a.goalZ=a.z;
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
      if(!b.visible || b.flies!==a.flies || !defers(a,b) || !intersects(a,a.x,a.z,a.base,a.heading,b,0)) continue;
      const dx=a.x-b.x,dz=a.z-b.z,d=Math.hypot(dx,dz);
      if(d<1e-4) { apart.x+=Math.cos(a.phase); apart.y+=Math.sin(a.phase); }
      else { apart.x+=dx/d; apart.y+=dz/d; }
    }
    return apart.lengthSq()>1e-6 ? apart.normalize() : null;
  }
  // Seen coming: a resident of its size or larger whose course will cross this one's within a second and
  // a half. The smaller one, or both between equals, steps aside early, before they touch; the larger
  // holds its course. Returns the way to step and how pressing it is, or null.
  const evasion=new THREE.Vector3();
  function oncoming(a,moving) {
    const vx=moving ? a.cos*a.velocity : 0, vz=moving ? -a.sin*a.velocity : 0;
    let urgency=0;
    for(const b of neighbors) {
      if(!b.visible || b.flies!==a.flies || b.onSupport || !defers(a,b) || !sharesHeight(a,a.base,b)) continue;
      const bvx=b.cos*b.velocity, bvz=-b.sin*b.velocity;
      const dx=a.x-b.x, dz=a.z-b.z, wx=vx-bvx, wz=vz-bvz, w2=wx*wx+wz*wz;
      if(w2<.0025) continue;
      const t=clamp(-(dx*wx+dz*wz)/w2,0,1.6);
      const cx=dx+wx*t, cz=dz+wz*t, d=Math.hypot(cx,cz);
      const reach=.5*(a.halfX+a.halfZ+b.halfX+b.halfZ)+.1;
      if(d>=reach) continue;
      const u=(1-t/1.6)*(.35+.65*(1-d/reach));
      if(u<=urgency) continue;
      urgency=u;
      // Away from where the two would meet; head-on, each keeps to its own right.
      if(d>.02*reach) evasion.set(cx/d,cz/d,u);
      else { const w=Math.sqrt(w2); evasion.set(wz/w,-wx/w,u); }
    }
    return urgency>0 ? evasion : null;
  }
  // The same check as permits() for the other residents only, used while passing through scenery.
  function animalsClear(a,angle,distance) {
    const p=locate(a,angle,distance),x=p.x,z=p.y,base=baseHeight(a,floorAt(x,z));
    for(const b of neighbors) if(defers(a,b) && (intersects(a,x,z,base,angle,b,.06) || intersects(a,x,z,base,angle,b,.06,.34))) return false;
    return true;
  }
  // How far ahead an animal checks its way: from its own walking pace, not from its speed of the moment,
  // or it would slow down, find the way clear, speed up, find it blocked and slow down again.
  function lookAhead(a,distance) {
    return Math.min(distance,.68+a.radius*.65+a.gait[0]*a.pace*.46);
  }
  // A dodge lasts a moment: the animal keeps to the side it chose instead of swinging back and forth.
  function dodge(a,side,angle) {
    a.side=side; a.sideUntil=clock+.8;
    return angle;
  }
  function animalCourse(a,direct,distance) {
    const look=lookAhead(a,distance);
    for(const turn of [0,.38,-.38,.74,-.74,1.1,-1.1]) if(animalsClear(a,direct+turn,look)) return direct+turn;
    return direct;
  }
  function permits(a,angle,distance,margin,level=a.level,lead=.34,precise=a.elongated,facing=angle) {
    const p=locate(a,angle,distance),x=p.x,z=p.y;
    if(Math.abs(x)>visibleWidth(z)*.95) return false;
    // Water an animal may not enter is no way out either.
    if(!allowedPlace(a,x,z)) return false;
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
    if(wet && !a.flies && !a.swims && !(a.hops && a.info.group==='amphibians') && a.info.movement!=='wade' && floorAt(x,z)<=waterLevel) return false;
    // A wader goes no deeper than it can stand, unless the step takes it towards the shore.
    if(wet && a.wadeDepth!==undefined && !a.flies) {
      const depth=waterLevel-floorAt(x,z);
      if(depth>a.wadeDepth && depth>waterLevel-floorAt(a.x,a.z)+1e-6) return false;
    }
    if(!a.flies && !a.swims) for(const pool of waterPools()) {
      if(pool.wallow && a.info.form==='tapir') continue;
      const d=Math.hypot(x-pool.x,z-pool.z);
      if(d<pool.r && d<Math.hypot(a.x-pool.x,a.z-pool.z)-1e-6) return false;
    }
    // The side of the view holds, but an animal right at it may always move along or back in from it:
    // a step is refused only if it would take it further out than it already is.
    return Math.abs(x)/visibleWidth(z)<=Math.max(.951,Math.abs(a.x)/visibleWidth(a.z)-1e-6);
  }
  // The water in the bowls, basins, springs and wallows among the furniture, refreshed when it moves.
  let pools=null;
  const poolBox=new THREE.Box3(), poolSize=new THREE.Vector3(), poolCentre=new THREE.Vector3();
  function waterPools() {
    if(pools) return pools;
    pools=[];
    for(const node of decorations) {
      if(!WATER.has(node.name)) continue;
      poolBox.setFromObject(node); poolBox.getSize(poolSize); poolBox.getCenter(poolCentre);
      pools.push({x:poolCentre.x,z:poolCentre.z,r:Math.min(poolSize.x,poolSize.z)*.36,wallow:node.name==='tapirPool'});
    }
    return pools;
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
  // A larger animal keeps its precedence over smaller ones, but goes round one ahead of it when a slight
  // turn will do, rather than walk through it. It never slows down or waits for a smaller one.
  function courteous(a,angle,distance) {
    const p=locate(a,angle,distance),x=p.x,z=p.y,base=baseHeight(a,floorAt(x,z));
    for(const b of neighbors) {
      if(!b.visible || b.flies!==a.flies || defers(a,b)) continue;
      if(intersects(a,x,z,base,angle,b,.04) || intersects(a,x,z,base,angle,b,.04,.34)) return false;
    }
    return true;
  }
  function selectCourse(a,direct,distance) {
    const look=lookAhead(a,distance);
    // Back to the direct line only once it is clear with room to spare, so the course does not alternate
    // between straight and aside at every replanning.
    const dodging=a.side && clock<(a.sideUntil ?? 0);
    if(permits(a,direct,look,.16) && (!dodging || permits(a,direct,look*1.3,.26))) {
      if(!courteous(a,direct,look)) {
        const preferred=a.side || (wrap(a.heading-direct)<0 ? -1 : 1);
        for(const turn of [.38,-.38,.74,-.74]) {
          const angle=direct+turn*preferred;
          if(permits(a,angle,look,.16) && courteous(a,angle,look)) return dodge(a,Math.sign(turn*preferred),angle);
        }
      }
      a.side=0; return direct;
    }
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
          if(permits(a,angle,look,.1)) return dodge(a,side,angle);
        }
      }
    }
    if(chooseLevel(a,direct,look)) { a.side=0; return direct; }
    for(let pass=0;pass<2;pass++) {
      const side=pass ? -preferred : preferred;
      for(const turn of turns) {
        const angle=direct+turn*side;
        if(permits(a,angle,look,.075)) return dodge(a,side,angle);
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
    for(const offset of [0,.48,-.48,.97,-.97,1.57,-1.57,2.66,-2.66,Math.PI]) {
      const angle=a.heading+side*offset;
      // Follow the actual terrain profile. An endpoint across a dip can be
      // clear even when the first step of that same route hits a rock.
      for(let i=1;i<=8;i++) {
        const span=stride*i/6;
        if(!permits(a,angle,span,.021,a.level,0,true,a.heading)) break;
        const p=locate(a,angle,span), distance=Math.hypot(p.x-a.x,p.y-a.z);
        if(distance<span*.65) break;
        // Ways out ahead are preferred: the animal walks out forwards rather than backing away.
        const score=distance*(.55+.45*Math.max(0,Math.cos(offset)));
        if(score>best) {
          best=score; bestAngle=angle; bestX=p.x; bestZ=p.y; bestSpan=span;
        }
      }
    }
    if(best>.06) {
      a.goalX=bestX; a.goalZ=bestZ; a.touchX=null;
      a.escapeYaw=bestAngle; a.reversing=false;
      a.maneuver=1; a.escapeTime=clamp(bestSpan/Math.max(.09,a.gait[0]*.63),1.1,4.0);
      a.planIn=0; a.rest=0; a.side=0;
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
    // How deep a wader may stand: a crab only on the wet margin, a heron or egret up to its knees.
    if(a.info.movement==='wade') a.wadeDepth=a.info.form==='crab' ? (a.maxY-a.minY)*.3 : a.maxY*.3;
    a.nextContact=0;
    a.parts=shape.parts.map(p=>({x:p.x*a.scale,hx:p.hx*a.scale,hz:p.hz*a.scale,minY:p.minY*a.scale,maxY:p.maxY*a.scale}));
    a.radius=Math.hypot(a.halfX,a.halfZ);
    // A snake, an iguana or a long-tailed lizard plans its way with its real outline: the circle round
    // its whole length would close gaps its body passes through easily.
    a.elongated=!a.flies && a.halfX>1.8*a.halfZ;
    a.bob=a.flies?a.gait[3]+.075:a.swims?.055:a.hops?a.jumpHeight:a.sidewinding?.27*a.scale:.04;
    a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
    largest=Math.max(largest,a.radius);
    a.beat=random()*TAU; a.phase=random()*TAU; a.altitude=.67+.75*random();
    if(a.hops) a.beat=TAU;
    a.pace=.84+.34*random(); a.depth=a.info.form==='shrimp'?.025+random()*.018:a.info.form==='catfish'?.12:.16+random()*.31;
    if(['ricefish','killifish'].includes(a.info.id)) a.depth=.72+.23*a.depth;
    a.homeLevel=a.flies?a.gait[2]*a.altitude:a.depth; a.level=a.goalLevel=a.homeLevel; a.levelTime=0;
    a.velocity=0; a.turnRate=0; a.pitch=0; a.roll=0; a.fleeUntil=0; a.amplitude=a.flies?.57:0; a.appear=1;
    a.wingPower=1; a.wingRate=(wingCadence[a.info.form] ?? a.gait[1])*a.pace/Math.sqrt(a.scale);
    a.bout=3+a.phase*1.3;
    a.supportBlocked=0;
    a.nextVisit=0; a.senseAt=0;
    a.thinkAt=0; a.noticeAt=.45+a.phase*.13; a.intent='explore';
    a.rest=0; a.side=0; a.stuck=0; a.escapeTime=0; a.maneuver=0; a.reversing=false; a.ghostUntil=-Infinity;
    a.planIn=0; a.course=a.heading; a.hasCourse=true;
    // A ground bird keeps its wings folded between its short flights.
    a.fold=a.hops && a.info.group==='birds' ? 1 : 0;
    a.support=findHabitatSupport(a,supports,habitat,p=>{
      if(a.flies && (p.z<back || p.z>6.8 || Math.abs(p.x)>visibleWidth(p.z)*.94)) return false;
      population.near(p.x,p.z,a.radius+largest+.4,a,spawnNeighbors);
      return !spawnNeighbors.some(b=>intersects(a,p.x,p.z,p.y-a.sole,a.heading,b,.16));
    },waterLevel);
    a.climber=!a.flies && !a.hops && usesSupports(a,habitat);
    a.climbAt=10+a.phase*5;
    if(a.support) {
      const {center,points}=a.support;
      a.leaveSupportAt=18+a.phase*6;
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
      // Blocked both ways by someone on the rock, the hopper jumps on anyway after a couple of tries
      // and passes over them, rather than turning back and forth for ever.
      if(!supportRoom(a,p.x,p.z,p.y-a.sole,a.heading) && (a.hopBlocked=(a.hopBlocked ?? 0)+1)<3) {
        a.supportDirection*=-1; a.supportWait=.38; return;
      }
      a.hopBlocked=0;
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
          // Already at the end that lies away from the intruder: there is nowhere further to go, so it
          // carries on as it was instead of turning back and forth at the end of the branch.
          const away=along>0?-1:1;
          if(!(away<0 && a.supportT<.16) && !(away>0 && a.supportT>.84)) a.supportDirection=away;
        }
        a.supportWait=0;
      }
      a.thinkAt=clock+1.1+a.depth;
    }
    if(a.hops) { rockHop(a); return; }
    if(a.flies) {
      // Land vertically over a real perch and open the wings before lifting off.
      // The kingfisher, having watched a fish for a while, dives for it.
      if(!summoned && !a.departing && a.info.form==='kingfisher' && a.watching?.visible && a.supportWait<.5
        && clock>=(a.diveAt ?? 10+a.phase*6)) {
        a.diveAt=clock+14+(a.phase*9.1+clock)%10;
        a.dive={ x:a.watching.x, z:a.watching.z };
        a.departing=true;
      }
      // A day bird settled at night stays asleep on its perch until morning.
      if(!summoned && !a.departing && !a.nightActive && !a.plantPerch && daylight<.3 && a.supportWait===0) a.supportWait=4+a.phase;
      if(summoned || (a.supportWait===0 && a.fold>.995)) a.departing=true;
      const ground=at.y-a.sole, top=ground+a.scale*1.4;
      const fold=a.departing ? 0 : 1-THREE.MathUtils.smoothstep(a.base-ground,.02,a.scale*.48);
      a.fold=approach(a.fold,fold,dt*1.8);
      // Leaving, it pushes off forwards and climbs away instead of rising straight up.
      let x, z;
      if(a.departing) {
        const push=a.gait[0]*a.pace*.6*(1-a.fold);
        x=a.x+a.cos*push*dt; z=a.z-a.sin*push*dt; a.velocity=push;
      } else { x=approach(a.x,at.x,dt*.35); z=approach(a.z,at.z,dt*.35); }
      const height=a.departing && a.fold<.70 ? top : ground;
      const base=approach(a.base,height,dt*(a.departing?1.18:.78));
      // Leaving, a flier lifts off through whoever has come to sit beside it instead of hovering for ever.
      if(a.departing || supportRoom(a,x,z,base,a.heading)) {
        a.x=x; a.z=z; a.base=base; population.place(a);
      } else a.departing=true;
      // The flight's bob fades as the wings fold, so it does not jump at the touchdown.
      a.y=a.base+(1-a.fold)*verticalMotion(a); a.beat+=dt*a.wingRate*(1-a.fold); a.wingPower=1-a.fold;
      // Settled on the perch, the body levels out instead of keeping the attitude of its descent.
      a.pitch=lerp(a.pitch,0,1-Math.exp(-dt*4)); a.roll=lerp(a.roll,0,1-Math.exp(-dt*4));
      if(a.departing && a.base>=top-.005) {
        a.onSupport=a.departing=false; a.returnIn=8+a.phase*1.7;
        if(a.plantPerch) { a.support=a.homeSupport ?? null; a.supportT=a.homeSupportT ?? .5; a.plantPerch=false; }
        if(a.dive) {
          a.goalX=a.dive.x; a.goalZ=a.dive.z; a.goalLevel=waterLevel-.04; a.levelTime=2.6;
          a.intent='dive'; a.returnIn=2.8; a.dive=null;
        }
        a.level=a.goalLevel=a.base; a.planIn=0; destination(a);
      }
      return;
    }
    if(a.bridge) { crossBridge(a,dt); return; }
    // Having stayed a while, it comes down at the end of the branch or rock instead of turning back, or
    // crosses to another one close by; now and then it crosses over anyway.
    const atEnd=(a.supportDirection>0 && a.supportT>=.9) || (a.supportDirection<0 && a.supportT<=.1);
    if(a.climber && atEnd && !summoned) {
      if(clock>=(a.leaveSupportAt ?? Infinity)) {
        if(leaveSupport(a)) return;
        if(bridgeTo(a)) { a.leaveSupportAt=clock+12+a.phase*4; return; }
      } else if(clock>=(a.bridgeAt ?? 8+a.phase*5)) {
        a.bridgeAt=clock+9+a.phase*4;
        if(bridgeTo(a)) return;
      }
    }
    // At the end of a branch the animal comes to rest before it turns back, instead of sliding backwards.
    if(a.flipPending && a.velocity<.02) { a.supportDirection*=-1; a.flipPending=false; }
    const next=sampleHabitatSupport(route,a.supportT+a.supportDirection*.025,tangent);
    const heading=Math.atan2(at.z-next.z,next.x-at.x),turn=wrap(heading-a.heading);
    const yaw=a.heading+clamp(turn,-dt*1.8,dt*1.8);
    const cruise=a.gait[0]*a.pace*(summoned?1.15:.76);
    let speed=approach(a.velocity,a.supportWait || a.flipPending ? 0 : Math.abs(turn)>.85 ? cruise*.25 : cruise,dt*.95);
    const progress=clamp(a.supportT+a.supportDirection*speed*dt/route.length,.08,.92);
    const p=sampleHabitatSupport(route,progress,supportPoint);
    if(clock>=(a.supportGhostUntil ?? 0) && !supportRoom(a,p.x,p.z,p.y-a.sole,yaw)) {
      // Furniture across the branch: turn back along it at once rather than wait in front of it.
      speed=0;
      if(!a.supportWait) {
        a.supportBlocked=(a.supportBlocked ?? 0)+1;
        // Held on both sides: come down, or failing that go on the way it was, past the furniture.
        if(a.supportBlocked>=3) {
          a.supportBlocked=0;
          if(a.climber && leaveSupport(a)) return;
          a.supportGhostUntil=clock+1.6;
        } else a.supportDirection*=-1;
      }
    } else {
      a.supportBlocked=0;
      a.supportT=progress; a.x=p.x; a.z=p.z; a.base=p.y-a.sole;
      a.heading=yaw; a.cos=Math.cos(yaw); a.sin=Math.sin(yaw);
      const slope=Math.atan2(next.y-p.y,Math.max(.001,Math.hypot(next.x-p.x,next.z-p.z)));
      a.pitch=lerp(a.pitch,clamp(slope,-.80,.80)*Math.cos(turn),.18);
      population.place(a);
    }
    if((a.supportDirection>0 && a.supportT>=.92) || (a.supportDirection<0 && a.supportT<=.08)) {
      if(!a.flipPending) { a.supportWait=1.2+a.phase*.30; a.flipPending=true; }
    }
    a.velocity=speed; a.amplitude=lerp(a.amplitude,Math.min(1,speed/cruise),.18);
    a.beat+=TAU*speed*dt/(a.stride*a.scale); a.y=a.base;
    if(a.climbOffset) { a.climbOffset=approach(a.climbOffset,0,dt*.8); a.y+=a.climbOffset; }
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
      if(a.retryIn>0 || !clearSpawn(a,260)) return;
      // Room at last: it grows into view instead of popping up.
      a.appear=0;
      a.homeX=a.x; a.homeZ=a.z; a.floor=floorAt(a.x,a.z); a.y=a.base+verticalMotion(a); destination(a); prev(a,true);
    }
    prev(a);
    if(a.appear<1) a.appear=Math.min(1,a.appear+TICK/.6);
    const meal=forage(a);
    const dt=TICK, summoned=Boolean(meal) || (calling>0 && a.touchX!==null);
    // Sitting still on the ground, a leaf or a branch, a hunter watches for insects.
    if(!summoned && (a.rest>.6 || (a.onSupport && a.supportWait>.6)) && clock>=(a.courtAt ?? 8+a.phase*12)) court(a);
    if(CATCHERS.has(a.info.form) && clock>=(a.huntAt ?? 0) && !summoned
      && (a.rest>.3 || (a.onSupport && (a.supportWait>.3 || a.jumpWait>.3)))) huntInsect(a);
    if(a.onSupport) { supportedStep(a,summoned); return; }
    // At night a day bird heads back to its perch soon and sleeps there.
    if(a.flies && a.support) a.returnIn-=dt*(!a.nightActive && daylight<.3 ? 4 : 1);
    const perch=a.flies && !summoned && a.support && a.returnIn<=0 ? a.support.center : null;
    if(perch) {
      // It glides down towards the perch as it comes in, rather than hovering over it and sinking
      // straight down like a helicopter: only the last few centimetres are a settling drop.
      const off=Math.hypot(a.x-perch.x,a.z-perch.z);
      a.goalLevel=perch.y-a.sole+a.scale*clamp(.22+off*.5,.22,1.40); a.levelTime=.5;
      if(off<.24 && Math.abs(a.base-a.goalLevel)<.2) {
        a.onSupport=true; a.supportWait=(a.info.id==='atlasMoth' ? 14 : 3)+a.phase*.69; a.velocity=0; a.departing=false;
        return;
      }
    }
    if(smart() && !summoned && !perch && !a.maneuver) {
      if(clock>=a.noticeAt) reactToResident(a);
      if(clock>=a.thinkAt && !a.rest) { destination(a); a.planIn=0; }
    }
    const soaring=a.info.movement==='soar';
    // Once there, a bird called by a touch circles the spot: it cannot hover in place.
    const circling=summoned && !meal && soaring && clock>=a.fleeUntil && a.touchX!==null && Math.hypot(a.x-a.touchX,a.z-a.touchZ)<1.8;
    const orbit=clock*.9+a.phase;
    const destX=meal?.x ?? (circling?a.touchX+Math.cos(orbit)*1.15:summoned?a.touchX:perch?perch.x:a.goalX);
    const destZ=meal?.z ?? (circling?a.touchZ+Math.sin(orbit)*1.15:summoned?a.touchZ:perch?perch.z:a.goalZ);
    let dx=destX-a.x,dz=destZ-a.z,distance=Math.hypot(dx,dz);
    const cruising = (a.info.group === 'fish' || soaring && !perch) && !summoned || circling;
    // At the bottom of its dive the kingfisher breaks the water, then climbs back towards its perch.
    if(a.intent==='dive' && distance<.6 && a.base<waterLevel+.3) {
      onContact?.(a.x,waterLevel,a.z);
      a.intent='explore'; a.levelTime=0; a.returnIn=Math.min(a.returnIn,.4);
    }
    if(!a.maneuver && !summoned && !perch && a.intent==='graze' && distance<.38) {
      // A short picking bout animates the mouthparts on the plant; then the animal moves on.
      a.grazingUntil=clock+.65+.56*a.depth;
      a.rest=a.grazingUntil-clock;
      destination(a); a.planIn=0;
      dx=a.goalX-a.x; dz=a.goalZ-a.z; distance=Math.hypot(dx,dz);
    } else if(a.climbTarget && (a.intent!=='climb' || clock>a.climbTarget.until)) {
      dropClimb(a);
    } else if(a.climbTarget?.stage===1 && !a.maneuver && !summoned && distance<.2) {
      // At the edge: from here it steps up and walks along the top to the end of the support.
      a.climbTarget.stage=2; a.goalX=a.climbTarget.x; a.goalZ=a.climbTarget.z; a.planIn=0;
      dx=a.goalX-a.x; dz=a.goalZ-a.z; distance=Math.hypot(dx,dz);
      // However slow it walks, it has time to get to the end of the support.
      a.climbTarget.span=distance; a.climbTarget.until=clock+4+distance/Math.max(.08,a.gait[0]*a.pace*.5);
      a.thinkAt=a.climbTarget.until;
    } else if(a.climbTarget?.stage===2 && !a.maneuver && !summoned && distance<.12) {
      mountSupport(a);
      return;
    } else if(!a.maneuver && !summoned && !perch && !a.climbTarget && distance<(cruising ? 1.25 : .28) && a.rest<=0) {
      // A short pause on arrival: the long ones are kept for rests with a reason (den, basking, drinking).
      a.rest=cruising || soaring || a.info.movement==='flutter' ? 0 : a.flies?.24+random()*.54:.35+random()*1.3;
      // Arriving somewhere it chose for a reason, the animal stays longer: asleep in cover or a den, basking, drinking.
      if(!cruising && !soaring) {
        if(a.intent==='den') a.rest=6+random()*6;
        else if(a.intent==='shelter') a.rest=3+random()*4;
        else if(a.intent==='bask') a.rest=2.5+random()*2.5;
        else if(a.intent==='drink') { a.rest=2+random()*1.5; a.grazingUntil=clock+a.rest; }
        // Derived from the clock and the phase, so the habitat's dice are left as they were.
        else if(habitat==='terrarium' && BURIERS.has(a.info.id) && (clock*.37+a.phase)%1<.5) a.rest=6+(a.phase*7.3+clock)%4;
      }
      destination(a); a.side=0; a.planIn=0;
      dx=a.goalX-a.x; dz=a.goalZ-a.z; distance=Math.hypot(dx,dz);
    }
    a.rest=Math.max(0,a.rest-dt); a.planIn-=dt;
    if(!a.maneuver && !summoned && !a.flies && !a.swims && !a.hops && a.rest===0) {
      a.bout-=dt;
      if(a.bout<=0) {
        a.rest=(watchful.has(a.info.form)?1.5:.3)+random()*(watchful.has(a.info.form)?2.4:1.1);
        a.bout=4.0+random()*9;
      }
    }
    if(a.levelTime>0) a.levelTime-=dt;
    else if(Math.abs(a.goalLevel-a.homeLevel)<.05 || sceneryClear(a,a.heading,.9+a.radius,a.homeLevel)) a.goalLevel=a.homeLevel;
    else a.levelTime=.5;
    if(a.maneuver && (a.escapeTime<=0 || distance<.10)) {
      a.maneuver=0; a.reversing=false; a.planIn=0;
      destination(a);
    }
    let moving=a.rest<=0 && distance>(a.climbTarget ? .02 : .13);
    // Into the den: the last stretch passes inside the furniture, which hides the animal while it rests.
    if(a.intent==='den' && a.den && distance<1.4) { a.ghostUntil=Math.max(a.ghostUntil,clock+.4); a.ghostReason='den'; }
    if(a.intent==='climb' && a.climbTarget?.stage===2) { a.ghostUntil=Math.max(a.ghostUntil,clock+.4); a.ghostReason='climb'; }
    const escaping=a.maneuver!==0;
    if(escaping) a.escapeTime=Math.max(0,a.escapeTime-dt);
    population.near(a.x,a.z,a.radius+largest+2.6,a,neighbors);
    const away=!a.onSupport && !a.hops ? overlapped(a) : null;
    let threat=null;
    if(!a.onSupport && !summoned && clock>=(a.yieldAt ?? 0)) {
      a.yieldAt=clock+.18+.06*a.depth;
      threat=oncoming(a,moving && a.rest<=0);
      if(threat) { a.evadeX=threat.x; a.evadeZ=threat.y; a.evadeU=threat.z; a.evadeUntil=clock+.45; }
    } else if(clock<(a.evadeUntil ?? 0)) threat=evasion.set(a.evadeX,a.evadeZ,a.evadeU);
    if(threat && !away && (a.rest>0 || !moving) && !summoned && !a.maneuver) {
      // Sitting in the path of a larger animal: get up and step out of its way.
      const out=Math.atan2(threat.y,threat.x), reach=.75+a.radius*.8;
      for(const turn of [0,.5,-.5,1,-1]) {
        const p=inBounds(a,a.x+Math.cos(out+turn)*reach,a.z+Math.sin(out+turn)*reach);
        const base=baseHeight(a,floorAt(p.x,p.y)), yaw=Math.atan2(a.z-p.y,p.x-a.x);
        if(Math.hypot(p.x-a.x,p.y-a.z)<.45 || !obstacleFree(a,a.x,a.z,a.base,p.x,p.y,base,yaw)) continue;
        a.goalX=p.x; a.goalZ=p.y; a.rest=0; a.intent='give-way'; a.thinkAt=Math.max(a.thinkAt,clock+1.4); a.planIn=0;
        dx=a.goalX-a.x; dz=a.goalZ-a.z; distance=Math.hypot(dx,dz); moving=distance>.13;
        break;
      }
    }
    if(away && (a.rest>0 || !moving) && !summoned) {
      // Resting on top of another animal: get up and walk clear of it, far enough to count as moving.
      // Walk off along the way out; where the edge of the habitat cuts that short, turn aside or go elsewhere.
      const length=Math.max(.05,Math.hypot(away.x,away.y)), out=Math.atan2(away.y,away.x);
      let gx=a.x, gz=a.z;
      for(const turn of [0,.8,-.8,1.6,-1.6,2.6,-2.6]) {
        const reach=Math.max(.9,(a.radius+.6)/length*length);
        const clear=inBounds(a,a.x+Math.cos(out+turn)*reach,a.z+Math.sin(out+turn)*reach);
        gx=clear.x; gz=clear.y;
        if(Math.hypot(gx-a.x,gz-a.z)>.6) break;
      }
      a.rest=0;
      if(Math.hypot(gx-a.x,gz-a.z)>.6) { a.goalX=gx; a.goalZ=gz; }
      else destination(a);
      dx=a.goalX-a.x; dz=a.goalZ-a.z; distance=Math.hypot(dx,dz);
      moving=distance>.13;
    }
    if((moving || away) && !escaping && (a.planIn<=0 || away)) {
      // Bend the course off any animal it has brushed into, and out of the way of one coming.
      let gx=dx/Math.max(distance,1e-4), gz=dz/Math.max(distance,1e-4);
      if(away) { gx+=away.x*2; gz+=away.y*2; }
      if(threat) { gx=gx*(1-threat.z)+threat.x*1.7*threat.z; gz=gz*(1-threat.z)+threat.y*1.7*threat.z; }
      const bearing=Math.atan2(-gz,gx);
      const direct=ecology && a.swims && !summoned ? deflectFromCascade(a,bearing,ecology.cascade,.32+.68*a.level) : bearing;
      // Passing through scenery, an animal heads for its destination and still steers round other residents.
      const next=clock<a.ghostUntil ? animalCourse(a,direct,distance) : selectCourse(a,direct,distance);
      a.hasCourse=true;
      if(next!==null) a.course=next;
      // Only other residents in the way: they never hold a step up, so go on without passing through rock.
      else if(sceneryClear(a,direct,lookAhead(a,distance))) a.course=direct;
      else if(clock>=a.ghostUntil) {
        // Rock across the way: pick a way round or out of it, and pass through only when there is none.
        if(!a.flies && !a.swims && clock>=(a.recoverAt ?? 0)) { a.recoverAt=clock+1.5; recoverCourse(a); }
        if(!a.maneuver) { a.course=direct; a.ghostUntil=clock+1; a.ghostReason='nocourse'; }
      }
      a.planIn=.14+.038*Math.cos(a.phase);
    }
    const activity=lerp(.63,1,a.nightActive?1-day:day), fleeing=summoned && clock<a.fleeUntil;
    const cruise=a.gait[0]*a.pace*activity*(summoned?(fleeing?2.5:1.32):smart() && a.intent==='retreat' && clock<a.noticeAt?1.40:1)*(a.amphibious ? .46+.54*a.immersion : 1);
    // Towards the end of a pause on the ground it turns to where it will go next, so it sets off facing
    // its way instead of stopping, turning and starting again.
    const restTurn=!moving && a.rest>0 && a.rest<.9 && !a.flies && !a.swims && !a.hops && distance>.5;
    const angle=escaping ? wrap(a.escapeYaw-a.heading) : moving && a.hasCourse ? wrap(a.course-a.heading)
      : restTurn ? .5*clamp(wrap(Math.atan2(-dz,dx)-a.heading),-1,1) : 0;
    // A snake cannot pivot on the spot: it turns along an arc no tighter than about a third of its length,
    // so its body can follow the curve; it keeps going while it turns instead of slowing right down.
    const slithers=a.info.movement==='slither';
    // With a rock or another animal close ahead it coils round sharply.
    const pressed=clock<(a.brakeUntil ?? 0) || clock<a.ghostUntil || a.stuck>.3;
    const turnLimit=(slithers ? Math.max(pressed ? 1.1 : .12,a.velocity/(.7*a.halfX)) : a.info.form==='tortoise' ? 1.5 : 2.35)*(fleeing?1.9:1);
    const turnResponse=a.info.form==='orb' || a.info.form==='grazer' ? 1.65 : 3.2;
    const idealTurn=clamp(turnResponse*angle,-turnLimit,turnLimit);
    a.turnRate=approach(a.turnRate,idealTurn,(a.flies?5.5:6.4)*(fleeing?2.2:1)*dt);
    // Hoppers keep turning gently in the air, so a turn is spread over the hops.
    const yaw=a.hops && a.jumpPhase<1 ? a.heading+a.turnRate*dt*.6 : a.heading+a.turnRate*dt;
    // Walkers slow right down to turn; fliers bank through the turn and keep some airspeed.
    const turnBrake=a.flies && a.info.movement!=='hover' ? clamp(.42+.58*Math.cos(angle),.38,1)
      : slithers ? clamp(.62+.38*Math.cos(angle),.62,1) : clamp((Math.cos(angle)+.07)/.89,.2,1);
    let target=moving && a.hasCourse ? (cruising ? cruise*(.38+.62*turnBrake) : Math.min(cruise,Math.max(0,distance-(a.climbTarget ? .03 : .12))*1.7)*turnBrake) : 0;
    if(a.info.form==='orb') target*=.70+.64*Math.max(0,Math.cos(a.beat-.48));
    // While escaping, the body turns towards the way out and only then walks it at full pace.
    let travelYaw=escaping && Math.abs(angle)>.9 ? a.escapeYaw : yaw;
    if(escaping) target=Math.min(.55,cruise*.85,Math.max(.05,distance)*1.7)*(.3+.7*Math.max(0,Math.cos(angle)));
    const brakeReach=.16+a.velocity*.37+a.velocity*a.velocity/(2.4+cruise);
    if(!escaping && target>0 && a.velocity>.09 && clock>=a.ghostUntil && !permits(a,travelYaw,brakeReach,.095,a.level,.34,true,yaw)) {
      // Ease off for what lies ahead and turn, but never come to a standstill: the nearer it is, the
      // slower. The braking holds for a moment, so the pace does not pulse as the obstacle drops in and
      // out of the check.
      const least=a.flies && a.hasCourse && permits(a,a.course,.16+a.velocity*.3,.075) ? .5 : .28;
      let room=0;
      for(const share of [.66,.33]) if(permits(a,travelYaw,brakeReach*share,.095,a.level,.34,true,yaw)) { room=share; break; }
      a.brakeTo=least+(1-least)*room*.8;
      a.brakeUntil=clock+.45;
    }
    if(!escaping && target>0 && clock<(a.brakeUntil ?? 0)) target=Math.min(target,cruise*a.brakeTo);
    let speed=approach(a.velocity,target,dt*(target>a.velocity?.66+cruise*.83:1.04+cruise*1.40)*(fleeing?3:1));
    if(a.hops) {
      a.jumpWait=Math.max(0,a.jumpWait-dt);
      if(a.jumpPhase===1 && !a.jumpWait && target>.02) {
        // Facing well away from its way, a hopper turns in a short hop to that side instead of on the spot.
        const misaligned=Math.abs(angle)>=.78;
        const aim=misaligned ? a.heading+Math.sign(angle)*.75 : travelYaw;
        const launch=Math.min(target*1.75, distance/a.flightTime)*(misaligned ? .5 : 1);
        // A hopper held up jumps on regardless, passing over or through what stood in its way.
        let launchYaw=null;
        for(const offset of [0,.42,-.42,.8,-.8]) {
          const candidate=aim+offset;
          if(clock<a.ghostUntil || permits(a,candidate,launch*a.flightTime,escaping?.021:.04,a.level,escaping?0:.20,true,yaw+offset)) {
            launchYaw=candidate; break;
          }
        }
        // Nothing clear at full length: a shorter hop to either side, and failing that a hop on through.
        let length=launch;
        for(const offset of [0,.6,-.6,1.2,-1.2,1.7,-1.7]) {
          if(launchYaw!==null) break;
          const candidate=aim+offset;
          if(permits(a,candidate,launch*.5*a.flightTime,.03,a.level,.12,true,yaw+offset)) { launchYaw=candidate; length=launch*.5; }
        }
        // Hopping on through: along the course to the goal, which always lies inside the habitat, never into its edge.
        if(launchYaw===null) {
          launchYaw=a.hasCourse ? a.course : aim;
          const reach=locate(a,launchYaw,length*a.flightTime);
          if(Math.hypot(reach.x-a.x,reach.y-a.z)<length*a.flightTime*.5) { destination(a); a.planIn=0; launchYaw=Math.atan2(a.z-a.goalZ,a.goalX-a.x); }
          a.ghostUntil=Math.max(a.ghostUntil,clock+a.flightTime+.25); a.ghostReason='hop';
        }
        a.launchYaw=launchYaw;
        a.launchSpeed=length; a.jumpPhase=0;
        // A ground bird hops about and every few hops takes a short, low flight with its wings open.
        a.flightScale=1;
        if(a.info.group==='birds' && (a.hopsOnFoot=(a.hopsOnFoot ?? 0)+1)>=4+Math.floor(a.phase)%3) {
          const far=locate(a,launchYaw,length*a.flightTime*2.6);
          if(allowedPlace(a,far.x,far.y)) { a.flightScale=2.6; a.hopsOnFoot=0; a.ghostUntil=Math.max(a.ghostUntil,clock+a.flightTime*2.6); a.ghostReason='flight'; }
        }
      }
      const oldPhase=a.jumpPhase;
      if(oldPhase<1) travelYaw=a.launchYaw;
      const airborne=a.flightTime*(a.flightScale ?? 1);
      a.jumpPhase=Math.min(1,oldPhase+dt/airborne);
      speed=a.launchSpeed*(a.jumpPhase-oldPhase)*airborne/dt;
      a.beat+=TAU*(a.jumpPhase-oldPhase)*((a.flightScale ?? 1)>1 ? 7 : 1);
      // The wings open for the short flight and fold again on landing.
      if(a.info.group==='birds') a.fold=approach(a.fold,(a.flightScale ?? 1)>1 && a.jumpPhase<.92 ? 0 : 1,dt*6);
      if(oldPhase<1 && a.jumpPhase===1) a.jumpWait=(a.info.form==='toad'?.52:.16)+.28*a.depth;
    }
    // Caught just outside the side of the view (the view narrows towards the front): drift back in at once.
    if(!a.swims && Math.abs(a.x)>visibleWidth(a.z)*.951) {
      a.x-=Math.sign(a.x)*Math.min(Math.abs(a.x)-visibleWidth(a.z)*.945,Math.max(.03,a.gait[0]*.6)*dt);
      population.place(a);
    }
    // Pressed against the front or back of the habitat, it eases off that limit, where steering cannot work.
    if((!wet || a.flies) && !a.onSupport && (a.z>6.55 || a.z<back+.25)) {
      const target=a.z>6.55 ? 6.45 : back+.35;
      a.z+=clamp(target-a.z,-Math.max(.03,a.gait[0]*.5)*dt,Math.max(.03,a.gait[0]*.5)*dt);
      population.place(a);
    }
    let p=locate(a,travelYaw,speed*dt);
    // Facing out of its lane or the habitat's edge, an animal follows the edge towards its goal while it
    // turns, instead of treading on the spot against the boundary.
    if(speed>.015 && a.hasCourse && !a.hops && Math.hypot(p.x-a.x,p.y-a.z)<speed*dt*.5) {
      travelYaw=a.course;
      p=locate(a,travelYaw,speed*dt);
      // Its course points out of the lane too, say into deep water at the shore: walk along the lane.
      if(wet && !a.flies && Math.hypot(p.x-a.x,p.y-a.z)<speed*dt*.5) {
        const along=Math.sign(Math.cos(travelYaw)) || Math.sign(a.goalX-a.x) || 1, sx=a.x+along*speed*dt;
        p=where.set(sx,lane(a,sx,a.z));
        // It turns to walk along the edge instead of sliding sideways while facing out.
        travelYaw=Math.atan2(a.z-p.y,p.x-a.x); a.course=travelYaw;
      }
    }
    const nx=p.x,nz=p.y;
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
    // Tried before turning on the spot: at the side of the view an animal moves back in rather than spin in place.
    if(!allowed && a.hasCourse && !allowedPlace(a,nx,nz)) {
      // At the side of the view: step along its course back into the habitat while the body turns.
      // The step keeps at least a share of cruising pace, so a slow turn never leaves it treading on the spot.
      const back=locate(a,a.course,Math.max(speed,a.gait[0]*.45)*dt);
      const bx=back.x, bz=back.y, bFloor=floorAt(bx,bz), bBase=baseHeight(a,bFloor,a.level);
      if(canAdvance(a,bx,bz,bBase,yaw)) {
        x=bx; z=bz; floor=bFloor; level=a.level; base=bBase; acceptedYaw=yaw; allowed=true;
      } else {
        // Still against the side: step straight back into view, which is always open. At the water's
        // edge, step up the bank instead, where the water is shallower.
        const pace=Math.max(speed,a.gait[0]*.3)*dt, atSide=Math.abs(a.x)>visibleWidth(a.z)*.9;
        const ix=atSide || !wet ? a.x-Math.sign(a.x)*pace : a.x, iz=atSide || !wet ? a.z : a.z-pace;
        const iFloor=floorAt(ix,iz), iBase=baseHeight(a,iFloor,a.level);
        if(allowedPlace(a,ix,iz)) { x=ix; z=iz; floor=iFloor; level=a.level; base=iBase; acceptedYaw=yaw; allowed=true; a.ghostUntil=Math.max(a.ghostUntil,clock+.3); a.ghostReason='edge'; }
      }
      if(allowed && (clock>=a.edgeReplan || a.edgeReplan===undefined)) {
        a.edgeReplan=clock+1;
        // Head for somewhere well inside the view.
        const p2=inBounds(a,a.x*.55,a.z+(random()-.5)*3);
        a.goalX=p2.x; a.goalZ=p2.y; a.planIn=0; a.intent='explore'; a.noticeAt=clock+2; a.thinkAt=clock+2;
      }
    }
    // A passing resident can block a climb or a pivot while the horizontal corridor
    // remains open. Accept the safe components separately before declaring a stall.
    if(!allowed && level!==a.level) {
      level=a.level; base=baseHeight(a,floor,level);
      allowed=canAdvance(a,x,z,base,yaw);
    }
    if(!allowed && yaw!==a.heading) {
      acceptedYaw=a.heading;
      allowed=canAdvance(a,x,z,base,acceptedYaw);
      if(allowed) a.turnRate*=.5;
    }
    if(!allowed && a.flies && nextLevel!==a.level && canAdvance(a,a.x,a.z,baseHeight(a,a.floor,nextLevel),a.heading)) {
      x=a.x; z=a.z; floor=a.floor; level=nextLevel; base=baseHeight(a,floor,level);
      acceptedYaw=a.heading; allowed=true;
    }
    // Turning on the spot counts only as a real turn: a rotation of next to nothing would leave the
    // animal standing still while it believes it is turning.
    if(!allowed && Math.abs(wrap(yaw-a.heading))>.004) {
      x=a.x; z=a.z; floor=a.floor; level=a.level; base=a.base; acceptedYaw=yaw;
      allowed=canAdvance(a,x,z,base,yaw);
    }
    if(!allowed && clock>=a.ghostUntil && speed>.01 && !a.hops && !a.flies && !a.swims) {
      // Against a rock: slide along its face, towards the side of the course, before passing through it.
      const side=Math.sign(wrap(a.course-travelYaw)) || 1;
      for(const offset of [.45,-.45,.9,-.9,1.3,-1.3]) {
        const slide=locate(a,travelYaw+offset*side,speed*dt*Math.max(.45,Math.cos(offset)));
        const sx=slide.x, sz=slide.y, sFloor=floorAt(sx,sz), sBase=baseHeight(a,sFloor,a.level);
        if(!allowedPlace(a,sx,sz) || !obstacleFree(a,a.x,a.z,a.base,sx,sz,sBase,a.heading)) continue;
        x=sx; z=sz; floor=sFloor; level=a.level; base=sBase; acceptedYaw=a.heading; allowed=true;
        a.turnRate=approach(a.turnRate,clamp(offset*side*2,-2,2),dt*4);
        break;
      }
    }
    if(!allowed && clock>=a.ghostUntil && !escaping && !a.hops && !a.flies && !a.swims && clock>=(a.recoverAt ?? 0)) {
      // Cornered by rock: walk out the way that is open rather than through the rock.
      a.recoverAt=clock+1.5;
      recoverCourse(a);
      if(a.maneuver) {
        const out=locate(a,a.escapeYaw,Math.max(speed,a.gait[0]*.3)*dt), ox=out.x, oz=out.y, oFloor=floorAt(ox,oz), oBase=baseHeight(a,oFloor,a.level);
        if(allowedPlace(a,ox,oz) && obstacleFree(a,a.x,a.z,a.base,ox,oz,oBase,a.heading)) {
          x=ox; z=oz; floor=oFloor; level=a.level; base=oBase; acceptedYaw=yaw; allowed=true;
        }
      }
    }
    if(!allowed && clock>=a.ghostUntil && Math.hypot(p.x-a.x,p.y-a.z)>1e-5) {
      // Held up by the scenery: take the step anyway and keep going for a moment until clear.
      x=lerp(a.x,nx,fraction); z=lerp(a.z,nz,fraction); floor=floorAt(x,z);
      level=nextLevel; base=baseHeight(a,floor,level); acceptedYaw=yaw;
      if(allowedPlace(a,x,z)) { allowed=true; a.ghostUntil=clock+.8; a.ghostReason='blocked'; }
      else { destination(a); a.planIn=0; }
    }
    // Touching a resident of its size or larger, it drifts gently sideways off it as it goes, so two
    // walking side by side or one behind the other part instead of staying merged.
    let drift=0;
    if(away && !a.hops && !a.flies && clock>=a.ghostUntil) {
      // Sideways or onwards only: drifting back against its own step would cancel it and hold it still.
      const tx=Math.cos(travelYaw), tz=-Math.sin(travelYaw), back=Math.min(0,away.x*tx+away.y*tz);
      away.x-=back*tx; away.y-=back*tz;
      const reach=dt*clamp(cruise*.45,.06,.3), ox=x+away.x*reach, oz=z+away.y*reach, oFloor=floorAt(ox,oz), oBase=baseHeight(a,oFloor,level);
      if(allowedPlace(a,ox,oz) && obstacleFree(a,a.x,a.z,a.base,ox,oz,oBase,acceptedYaw)) {
        drift=reach; x=ox; z=oz; floor=oFloor; base=oBase; allowed=true;
      }
    }
    // Fliers and swimmers follow the ground below them with a lag, so a bump, a ledge or a stone under a
    // low bird or a fish near the bottom does not jerk it up and down, whichever way the step was found.
    if(allowed && (a.flies || a.swims)) {
      a.groundSeen=a.groundSeen===undefined ? floor : a.groundSeen+(floor-a.groundSeen)*(1-Math.exp(-dt*2.5));
      if(a.flies) base=Math.max(Math.max(a.groundSeen+.38,floor+.14),level);
      else {
        const high=waterLevel-a.maxY-.045, low=Math.max(a.groundSeen-a.sole+(a.amphibious?.009:.043),floor-a.sole-.04);
        base=lerp(low,Math.max(low,high),level);
      }
      // However the ground falls away, the body sinks no faster than it can swim or glide down.
      base=Math.max(base,a.base-dt*1.6);
    }
    if(allowed) {
      // The sideways drift is not pace: it must not feed back into the walking speed.
      a.velocity=Math.hypot(x-a.x-(drift?away.x*drift:0),z-a.z-(drift?away.y*drift:0))/dt;
      a.x=x; a.z=z; a.base=base; a.floor=floor; a.heading=acceptedYaw; a.level=level;
      a.cos=Math.cos(acceptedYaw); a.sin=Math.sin(acceptedYaw);
      population.place(a);
    } else {
      // Only water or the edge of the habitat can hold an animal: it turns for somewhere else at once.
      a.velocity*=.4; a.turnRate*=.5; a.planIn=0;
      if(!allowedPlace(a,nx,nz) && !summoned && !perch) destination(a);
    }
    // Wedged between rocks so that its body cannot pivot towards its course: rather than creep on the
    // spot, it walks out along a way that is open for the body as it lies, and turns once clear.
    if(!a.flies && !a.swims && !a.hops && !escaping && moving && Math.abs(angle)>.35 && a.heading===acceptedYaw && yaw!==acceptedYaw)
      a.pivotBlocked=(a.pivotBlocked ?? 0)+dt;
    else a.pivotBlocked=0;
    if(a.pivotBlocked>.6 && clock>=(a.recoverAt ?? 0)) { a.recoverAt=clock+1.5; a.pivotBlocked=0; recoverCourse(a); }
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
    if(progress>clamp(cruise*.44,.035,.38)) {
      a.checkX=a.x; a.checkZ=a.z; a.checkBase=a.base; a.stuck=0;
    } else if(perch || moving && !escaping && (target>cruise*.3 || Math.abs(angle)<.6)) a.stuck+=dt;
    if(!escaping && a.stuck>1.2) {
      a.stuck=0;
      if(a.flies || a.swims) {
        if(clock>=a.ghostUntil) { a.ghostUntil=clock+1.2; a.ghostReason='stuck'; }
        else recoverCourse(a);
      } else {
        recoverCourse(a);
        if(!a.maneuver && clock>=a.ghostUntil) { a.ghostUntil=clock+1.2; a.ghostReason='stuck'; }
      }
    }
    // Translate accepted travel into footfalls, tail waves and hops. Wings continue
    // to beat while hovering; planted feet stop when a passage is occupied.
    const effort=clamp(a.velocity/(a.gait[0]*a.pace),0,1.5);
    const picking=!summoned && a.grazingUntil>clock;
    const amplitude=picking?.36:a.flies?.56+.43*Math.min(1,effort):Math.min(1,effort);
    a.amplitude=lerp(a.amplitude,amplitude,1-Math.exp(-dt*5.8));
    const travel=a.velocity*dt/a.scale*(a.reversing?-1:1);
    if(a.flies) {
      const glide=a.info.movement==='soar' && a.info.form!=='parrot' && effort>.62 && Math.abs(a.turnRate)<.66;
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
      // The basilisk, the zebra-tailed and the collared lizard rear up onto their hind legs at a sprint.
      if(BIPEDS.has(a.info.id)) pitch+=.34*clamp((effort-.6)/.4,0,1);
    }
    if(picking) pitch-=.14+.035*Math.sin(a.beat);
    a.y=a.base+verticalMotion(a);
    // Coming down, it keeps the support's height until it reaches the edge, then steps down.
    if(a.climbHold>0) a.climbHold=Math.max(0,a.climbHold-Math.hypot(a.x-a.oldX,a.z-a.oldZ));
    else if(a.climbOffset) a.climbOffset=approach(a.climbOffset,0,dt*1.6);
    if(a.climbOffset) a.y+=a.climbOffset;
    // Climbing, it steps up at the edge and walks along the top to the end of the support.
    a.climbLift=0;
    if(a.climbTarget?.stage===2 && a.intent==='climb') {
      const target=a.climbTarget, left=Math.hypot(target.x-a.x,target.z-a.z);
      a.climbLift=Math.max(0,target.y-a.sole-a.base)*clamp(((target.span ?? target.edge)-left)/.25,0,1);
      a.y+=a.climbLift;
    }
    // Lying on its back, the beetle's body turns over about its length and rests on its shell.
    if(clock<(a.deadUntil ?? 0)) roll=Math.PI*.96;
    a.pitch=lerp(a.pitch,pitch,1-Math.exp(-dt*6.2));
    a.roll=lerp(a.roll,roll,1-Math.exp(-dt*4.8));
    if(a.deadUntil) a.y+=(a.maxY-a.minY)*.85*clamp(Math.abs(a.roll)/Math.PI,0,1);
    // In ambush the skink, the sand boa and the desert vipers sink into the sand until only the head
    // and the back show, and come up again as they set off.
    if(BURIERS.has(a.info.id) && habitat==='terrarium') {
      a.buried=approach(a.buried ?? 0,a.rest>1.5 && a.velocity<.03 ? 1 : 0,dt*(a.rest>1.5 ? .5 : 2));
      a.y-=a.buried*(a.maxY-a.minY)*.55;
    }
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
  // The nearest spot within a few metres where the animal fits, or null.
  function freeSpotNear(a) {
    for(let ring=1;ring<=6;ring++) {
      const reach=ring*.45;
      for(let k=0;k<8+ring*2;k++) {
        const angle=a.phase+k*TAU/(8+ring*2), p=inBounds(a,a.x+Math.cos(angle)*reach,a.z-Math.sin(angle)*reach);
        const base=baseHeight(a,floorAt(p.x,p.y));
        if(!allowedPlace(a,p.x,p.y) || !obstacleFree(a,p.x,p.y,base,p.x,p.y,base,a.heading)) continue;
        return p.clone();
      }
    }
    return null;
  }
  function attract(x,z) {
    if(!actors.length || !Number.isFinite(x)||!Number.isFinite(z)) return false;
    // Only a touch out of the blue startles; animals already answering a call stay calm.
    const surprise=calling<=0;
    calling=6.5;
    for(const a of actors) {
      if(clock<a.fleeUntil && a.touchX!==null) continue;
      a.touchX=null;
      // The blue death-feigning beetle drops onto its back and lies still for a moment.
      if(surprise && a.visible && a.info.id==='blueBeetle' && Math.hypot(a.x-x,a.z-z)<2.2) {
        a.deadUntil=clock+3.5; a.rest=3.6; a.planIn=0; a.velocity=0;
        continue;
      }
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
    // While furniture is dragged in the editor its index is rebuilt a few times a second, not every frame.
    const moved=clock>=refreshAt && scenery.refresh();
    if(moved) {
      pools=null; refreshAt=clock+.25;
      // The furniture's perches and branches move with it: whoever sat on one steps or flies off,
      // and the supports are found again where the furniture now stands.
      for(const a of actors) {
        if(a.climbTarget?.path.furniture) dropClimb(a);
        if(a.bridge?.to.path.furniture) a.bridge=null;
        if(!a.onSupport || !a.support?.furniture) continue;
        a.support.taken=false;
        if(a.flies) { a.departing=true; continue; }
        if(a.hops) { if(a.rockHop) a.rockHop.target.taken=false; a.rockHop=a.rockAim=null; a.jumpPhase=1; }
        const ground=baseHeight(a,floorAt(a.x,a.z));
        a.climbOffset=(a.climbOffset ?? 0)+a.base-ground; a.climbHold=0; a.base=ground;
        a.onSupport=false; a.support=null; a.planIn=0;
      }
      for(let i=supports.length-1;i>=0;i--) if(supports[i].furniture) supports.splice(i,1);
      for(const path of furnitureSupports(decorations,visibleWidth,floorAt)) supports.push(path);
    }
    if(moved) for(const a of actors) {
      if(a.onSupport && !supportRoom(a,a.x,a.z,a.base,a.heading)) {
        a.onSupport=false; a.returnIn=8;
        if(a.hops) {
          if(a.rockHop) a.rockHop.target.taken=false;
          a.rockHop=a.rockAim=null; a.support.taken=false; a.support=null; a.jumpPhase=1;
        }
        // Pushed off its support, it steps down to the ground instead of dropping in one frame.
        if(!a.flies) {
          if(a.support) { a.support.taken=false; a.support=null; }
          const ground=baseHeight(a,floorAt(a.x,a.z));
          a.climbOffset=(a.climbOffset ?? 0)+a.base-ground; a.climbHold=0; a.base=ground;
        }
      }
      if(!a.onSupport && (!a.visible || !obstacleFree(a,a.x,a.z,a.base,a.x,a.z,a.base,a.heading))) {
        // Furniture set down on top of an animal: it walks out of it to the nearest free spot, and is
        // only moved elsewhere when there is none nearby.
        const out=a.visible ? freeSpotNear(a) : null;
        if(out) {
          a.goalX=out.x; a.goalZ=out.y; a.rest=0; a.planIn=0; a.intent='explore'; a.thinkAt=clock+2; a.touchX=null;
          a.ghostUntil=clock+.6+Math.hypot(out.x-a.x,out.y-a.z)/Math.max(.12,a.gait[0]*a.pace*.6); a.ghostReason='moved';
          continue;
        }
        const wasVisible=a.visible;
        clearSpawn(a); a.floor=floorAt(a.x,a.z); a.base=baseHeight(a,a.floor);
        a.y=a.base+verticalMotion(a); a.velocity=0; a.turnRate=0; a.planIn=0; prev(a,true);
        if(a.visible && !wasVisible) a.appear=0;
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
  // For the motion audit and the diagnostics: whether an animal stands inside the scenery or another resident.
  function probe(a,margin=-.02) {
    if(!a.visible) return {scenery:false,animal:null};
    const inside=!a.onSupport && !obstacleFree(a,a.x,a.z,a.base,a.x,a.z,a.base,a.heading,true);
    population.near(a.x,a.z,a.radius+largest+.2,a,spawnNeighbors);
    const animal=spawnNeighbors.find(b=>b.visible && intersects(a,a.x,a.z,a.base,a.heading,b,margin)) ?? null;
    return {scenery:inside,animal,ghost:clock<a.ghostUntil ? a.ghostReason : null};
  }
  // What an animal is doing, for the diagnostics layer and the motion audit: a declared rest is not a stall.
  function stateOf(a) {
    if(!a.visible) return 'hidden';
    if(a.bridge || a.climbTarget?.stage===2) return 'climb';
    if(a.onSupport) return 'support';
    if(clock<a.ghostUntil) return 'pass';
    if(a.maneuver) return 'escape';
    if(clock<a.fleeUntil) return 'flee';
    if(a.rest>0 || a.velocity<.03) return 'rest';
    return 'walk';
  }
  return {start,update,attract,food,setWeather,probe,stateOf,isAttracted:()=>calling>0 || Boolean(food?.active())};
}
