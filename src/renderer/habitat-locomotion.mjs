import * as THREE from '../../node_modules/three/build/three.module.js';
import { aquariumObstacles } from './aquarium-obstacles.mjs';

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
      for(const node of nodes) node.traverse(part=>{if(part.isMesh) furniture.add(part);});
      return true;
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

export function habitatLocomotion({actors,random,width,visibleWidth,habitat,channelZ,waterLevel,floorAt,decorations,staticObstacles}) {
  const wet=habitat==='paludarium' && typeof channelZ==='function';
  const scenery=sceneryIndex(staticObstacles,decorations),population=populationIndex();
  const from=new THREE.Vector3(),to=new THREE.Vector3(),where=new THREE.Vector2();
  const neighbors=[],spawnNeighbors=[];
  let largest=0,clock=0,remainder=0,calling=0;
  scenery.refresh();

  function lane(actor,x,z) {
    if(!wet || actor.flies) return clamp(z,-10,6.8);
    const channel=channelZ(x),distance=z-channel;
    if(actor.swims) return channel+clamp(distance,-2.36,2.36);
    if(actor.info.movement==='wade') return channel+actor.bank*clamp(distance*actor.bank,3.05,3.65);
    return channel+actor.bank*clamp(distance*actor.bank,4.45,7.40);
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
    if(a.flies) return floor+level;
    if(a.swims) {
      const high=waterLevel-a.maxY-.045,low=floor-a.minY+.043;
      return lerp(low,Math.max(low,high),level);
    }
    return floor+.012;
  }
  function verticalMotion(a) {
    if(a.flies) return a.gait[3]*Math.sin(clock*.61+a.phase)+.045*Math.sin(a.beat);
    if(a.swims) return .034*Math.sin(a.beat*.52);
    const wave=(1-Math.cos(a.beat))*.5;
    return a.gait[3]*(a.info.movement==='hop'?wave*wave:wave)*a.amplitude;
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
    const c=Math.cos(heading),s=Math.sin(heading);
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
    const c=Math.cos(h),s=Math.sin(h),bc=b.cos,bs=b.sin;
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
    const originalX=a.x,originalZ=a.z,originalBank=a.bank,originalHeading=a.heading;
    for(let i=0;i<=1400;i++) {
      const angle=a.phase+i*GOLDEN_ANGLE, r=Math.sqrt(i)*1.12;
      let candidateX=originalX+Math.cos(angle)*r,candidateZ=originalZ+Math.sin(angle)*r;
      if(i>48) {
        // Uniform samples *inside* the available habitat. Merely clamping a large
        // outward spiral packs swimmers on the two banks of the same narrow channel.
        const u=(i*.618034+a.phase/TAU)%1,v=(i*.754878+a.depth)%1;
        candidateZ=lerp(-10,6.8,v);
        candidateX=(u*2-1)*visibleWidth(candidateZ)*.94;
        a.bank=(i%2===0 ? 1 : -1)*originalBank;
        if(wet && !a.flies) {
          const center=channelZ(candidateX);
          if(a.swims) {
            candidateZ=center+(v*2-1)*2.34;
            a.level=[.08,.90,a.homeLevel][i%3];
          } else if(a.info.movement==='wade') candidateZ=center+a.bank*(3.05+.6*v);
          else candidateZ=center+a.bank*(4.46+2.9*v);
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
    a.bank=originalBank; a.heading=originalHeading; a.visible=false;
    a.retryIn=2.7+a.phase*.56; return false;
  }
  function destination(a) {
    const span=a.flies?5.8:3.6,roam=a.flies?width*.55:Math.min(width*.44,7.7);
    let spare=null;
    for(let i=0;i<12;i++) {
      const p=inBounds(a,a.homeX+(random()*2-1)*roam,a.homeZ+(random()-.5)*span);
      const x=p.x,z=p.y,base=baseHeight(a,floorAt(x,z));
      const heading=Math.atan2(a.z-z,x-a.x);
      if(!obstacleFree(a,x,z,base,x,z,base,heading) || Math.hypot(x-a.x,z-a.z)<.65) continue;
      if(obstacleFree(a,a.x,a.z,a.base,x,z,base,heading)) { a.goalX=x; a.goalZ=z; return; }
      if(!spare) spare={x,z};
    }
    a.goalX=spare?.x??a.x; a.goalZ=spare?.z??a.z;
  }
  function locate(a,angle,distance) {
    const x=a.x+Math.cos(angle)*distance,z=lane(a,x,a.z-Math.sin(angle)*distance);
    return where.set(x,z);
  }
  function permits(a,angle,distance,margin,level=a.level,lead=.34,precise=false,facing=angle) {
    const p=locate(a,angle,distance),x=p.x,z=p.y;
    if(Math.abs(x)>visibleWidth(z)*.95) return false;
    const travelled=Math.hypot(x-a.x,z-a.z);
    if(distance>.28 && travelled<distance*.47) return false;
    const base=baseHeight(a,floorAt(x,z),level);
    if(!obstacleFree(a,a.x,a.z,baseHeight(a,a.floor,level),x,z,base,facing,precise)) return false;
    for(const b of neighbors) {
      if(intersects(a,x,z,base,facing,b,margin) || intersects(a,x,z,base,facing,b,margin,lead)) return false;
    }
    return true;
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
  function selectCourse(a,direct,distance) {
    const look=Math.min(distance,.68+a.radius*.65+a.velocity*.46);
    if(permits(a,direct,look,.16)) { a.side=0; return direct; }
    if(chooseLevel(a,direct,look)) { a.side=0; return direct; }
    // Both residents keep the same passing side in a head-on encounter. Tiny
    // alternate signs caused by wrapping +π to -π must not reverse that decision.
    const bearing=wrap(a.heading-direct);
    const preferred=a.side || (Math.abs(bearing)<.42 ? 1 : Math.sign(bearing));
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
  function prev(a,snap=false) {
    a.olderX=snap?a.x:a.oldX; a.olderY=snap?a.y:a.oldY; a.olderZ=snap?a.z:a.oldZ;
    a.oldX=a.x; a.oldZ=a.z; a.oldY=a.y; a.oldYaw=a.heading; a.oldPitch=a.pitch;
    a.oldRoll=a.roll; a.oldBeat=a.beat; a.oldAmplitude=a.amplitude; a.oldFloor=a.floor;
  }
  function start(a,shape) {
    a.gait=gaits[a.info.movement]; a.flies=flights.has(a.info.movement); a.swims=a.info.movement==='swim';
    a.nightActive=nightAnimals.has(a.info.form);
    a.halfX=Math.max(shape.x,.31)*a.scale+.025; a.halfZ=Math.max(shape.z,.31)*a.scale+.025;
    a.turnClearance=shape.reach*a.scale+.04;
    a.minY=Math.min(shape.minY,.09)*a.scale; a.maxY=Math.max(shape.maxY,.40)*a.scale;
    a.parts=shape.parts.map(p=>({x:p.x*a.scale,hx:p.hx*a.scale,hz:p.hz*a.scale,minY:p.minY*a.scale,maxY:p.maxY*a.scale}));
    a.radius=Math.hypot(a.halfX,a.halfZ);
    a.bob=a.flies?a.gait[3]+.075:a.swims?.055:a.info.movement==='hop'?.35:.04;
    a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
    largest=Math.max(largest,a.radius);
    a.beat=random()*TAU; a.phase=random()*TAU; a.altitude=.67+.75*random();
    a.pace=.84+.34*random(); a.depth=a.info.form==='catfish'||a.info.form==='shrimp'?.12:.16+random()*.31;
    a.homeLevel=a.flies?a.gait[2]*a.altitude:a.depth; a.level=a.goalLevel=a.homeLevel; a.levelTime=0;
    a.velocity=0; a.turnRate=0; a.pitch=0; a.roll=0; a.amplitude=a.flies?.57:0;
    a.rest=0; a.side=0; a.stuck=0; a.escapeTime=0; a.maneuver=0; a.reversing=false;
    a.planIn=0; a.course=a.heading; a.hasCourse=true;
    clearSpawn(a);
    a.floor=floorAt(a.x,a.z); a.base=baseHeight(a,a.floor); a.y=a.base+verticalMotion(a);
    a.homeX=a.x; a.homeZ=a.z; a.touchX=null; destination(a); prev(a,true);
    actors.push(a);
  }
  function step(a,day) {
    if(!a.visible) {
      a.retryIn-=TICK;
      if(a.retryIn>0 || !clearSpawn(a)) return;
      a.homeX=a.x; a.homeZ=a.z; a.floor=floorAt(a.x,a.z); a.y=a.base+verticalMotion(a); destination(a); prev(a,true);
    }
    prev(a);
    const dt=TICK, summoned=calling>0 && a.touchX!==null;
    const destX=summoned?a.touchX:a.goalX,destZ=summoned?a.touchZ:a.goalZ;
    let dx=destX-a.x,dz=destZ-a.z,distance=Math.hypot(dx,dz);
    if(!summoned && distance<.28 && a.rest<=0) {
      a.rest=a.flies?.24+random()*.54:.45+random()*2.2;
      destination(a); a.side=0; a.planIn=0;
      dx=a.goalX-a.x; dz=a.goalZ-a.z; distance=Math.hypot(dx,dz);
    }
    a.rest=Math.max(0,a.rest-dt); a.planIn-=dt;
    if(a.levelTime>0) a.levelTime-=dt;
    else a.goalLevel=a.homeLevel;
    if(a.escapeTime<=0 && a.velocity<.025) { a.maneuver=0; a.reversing=false; }
    const moving=a.rest<=0 && distance>.13, escaping=a.maneuver!==0;
    if(escaping) a.escapeTime=Math.max(0,a.escapeTime-dt);
    population.near(a.x,a.z,a.radius+largest+2.6,a,neighbors);
    if(moving && !escaping && a.planIn<=0) {
      const direct=Math.atan2(-dz,dx),next=selectCourse(a,direct,distance);
      a.hasCourse=next!==null;
      if(a.hasCourse) a.course=next;
      a.planIn=.14+.038*Math.cos(a.phase);
    }
    const activity=lerp(.63,1,a.nightActive?1-day:day);
    const cruise=a.gait[0]*a.pace*activity*(summoned?1.32:1);
    const angle=moving && a.hasCourse && !escaping ? wrap(a.course-a.heading) : 0;
    const idealTurn=clamp(3.2*angle,-2.35,2.35);
    a.turnRate=approach(a.turnRate,idealTurn,(a.flies?5.5:6.4)*dt);
    const yaw=a.heading+a.turnRate*dt;
    const turnBrake=clamp((Math.cos(angle)+.07)/.89,0,1);
    let target=moving && a.hasCourse ? Math.min(cruise,Math.max(0,distance-.12)*1.7)*turnBrake : 0;
    const travelYaw=a.reversing?yaw+Math.PI:yaw;
    if(escaping) target=Math.min(.55,cruise*.80,a.escapeTime*1.1);
    if(target>0 && a.velocity>.09 && !permits(a,travelYaw,.16+a.velocity*.37+a.velocity*a.velocity/(2.4+cruise),.095,a.level,.34,true,yaw)) target=0;
    const speed=approach(a.velocity,target,dt*(target>a.velocity?.66+cruise*.83:1.04+cruise*1.40));
    const p=locate(a,travelYaw,speed*dt),nx=p.x,nz=p.y;
    // Following a diagonal riverbank must not amplify a step or shift a resident to a far edge.
    const length=Math.hypot(nx-a.x,nz-a.z),fraction=length>speed*dt && length>0 ? speed*dt/length : 1;
    const x=lerp(a.x,nx,fraction),z=lerp(a.z,nz,fraction),floor=floorAt(x,z);
    const level=approach(a.level,a.goalLevel,dt*(a.flies?.75:.43));
    const base=baseHeight(a,floor,level);
    let allowed=Math.abs(x)<=visibleWidth(z)*.951 && obstacleFree(a,a.x,a.z,a.base,x,z,base,yaw);
    let acceptedYaw=yaw;
    if(allowed) for(const b of neighbors) if(intersects(a,x,z,base,yaw,b,.018)) {
      // The tail can be unable to swing past a neighbor even when our next footfall
      // has space. Keep coasting out of the bottleneck and postpone that part of the turn.
      allowed=!neighbors.some(other=>intersects(a,x,z,base,a.heading,other,.018));
      acceptedYaw=a.heading; a.turnRate=0; break;
    }
    if(allowed) {
      a.x=x; a.z=z; a.base=base; a.floor=floor; a.heading=acceptedYaw; a.level=level;
      a.cos=Math.cos(acceptedYaw); a.sin=Math.sin(acceptedYaw);
      a.velocity=length*fraction/dt; population.place(a);
    } else {
      a.velocity=0; a.turnRate=0; a.planIn=Math.min(a.planIn,.05);
    }
    a.stuck=moving && a.velocity<.045 ? a.stuck+dt : Math.max(0,a.stuck-dt*.7);
    if(!escaping && a.stuck>1.65) {
      a.stuck=0; a.rest=.24; a.planIn=0; a.side=0;
      const step=.40+a.radius*.37;
      if(permits(a,a.heading,step,.05,a.level,.25,true,a.heading)) a.maneuver=1;
      else if(permits(a,a.heading+Math.PI,step,.05,a.level,.25,true,a.heading)) a.maneuver=-1;
      if(a.maneuver) { a.escapeTime=1.56; a.reversing=a.maneuver<0; a.rest=0; }
      else if(summoned && distance<1+a.radius) { a.touchX=a.x; a.touchZ=a.z; }
      else { a.touchX=null; destination(a); }
    }
    // Translate accepted travel into footfalls, tail waves and hops. Wings continue
    // to beat while hovering; planted feet stop when a passage is occupied.
    const effort=clamp(a.velocity/(a.gait[0]*a.pace),0,1.5);
    const amplitude=a.flies?.56+.43*Math.min(1,effort):Math.min(1,effort);
    a.amplitude=lerp(a.amplitude,amplitude,1-Math.exp(-dt*5.8));
    a.beat+=dt*a.gait[1]*(a.flies?.61+.42*effort:.036+effort);
    let pitch=0,roll=0;
    if(a.flies) {
      roll=clamp(a.turnRate*effort*.13,-.30,.30);
    } else if(a.swims) {
      roll=clamp(a.turnRate*effort*.05,-.13,.13);
    } else {
      const ahead=floorAt(a.x+.37*a.cos,a.z-.37*a.sin);
      pitch=clamp(Math.atan2(ahead-a.floor,.37),-.48,.48);
    }
    a.y=a.base+verticalMotion(a);
    a.pitch=lerp(a.pitch,pitch,1-Math.exp(-dt*6.2));
    a.roll=lerp(a.roll,roll,1-Math.exp(-dt*4.8));
  }
  function attract(x,z) {
    if(!actors.length || !Number.isFinite(x)||!Number.isFinite(z)) return false;
    calling=6.5;
    const visitors=actors.filter(a=>a.visible && Math.hypot(a.x-x,a.z-z)<Math.min(12,width*.87+2));
    visitors.sort((a,b)=>Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z));
    for(const a of actors) a.touchX=null;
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
    if(scenery.refresh()) for(const a of actors) {
      if(!a.visible || !obstacleFree(a,a.x,a.z,a.base,a.x,a.z,a.base,a.heading)) {
        clearSpawn(a); a.floor=floorAt(a.x,a.z); a.base=baseHeight(a,a.floor);
        a.y=a.base+verticalMotion(a); a.velocity=0; a.turnRate=0; a.planIn=0; prev(a,true);
      }
    }
    remainder+=Math.max(0,delta);
    while(remainder>=TICK-1e-10) {
      clock+=TICK; remainder-=TICK;
      for(const a of actors) step(a,day);
      calling=Math.max(0,calling-TICK);
    }
    return clamp(remainder/TICK,0,1);
  }
  return {start,update,attract,isAttracted:()=>calling>0};
}
