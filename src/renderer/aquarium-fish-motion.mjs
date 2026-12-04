import * as THREE from '../../node_modules/three/build/three.module.js';
import { floorAt } from './aquarium-habitat.mjs';
import { fishContact, fishContactsOverlap, poseFishContact } from './aquarium-fish-contact.mjs';

const TAU = Math.PI * 2;
const UP = new THREE.Vector3(0,1,0);
const LANES = [
  [.87, 4.8], [.76,-10], [.18,-18], [-.82,-13], [-.89,2],
  [-.29,7.0], [.36,-3], [-.53,-15], [.81,-2], [-.03,5.0],
];
const DETOURS = [
  [0,.66], [0,-.49], [.48,0], [-.48,0], [.78,.46], [-.78,.46],
  [1.02,0], [-1.02,0], [1.49,0], [-1.49,0], [2.11,0], [-2.11,0],
  [1.26,-.43], [-1.26,-.43], [0,1.35], [0,-1.35],
  [2.65,.32], [-2.65,.32], [Math.PI,0],
];
// Forward, sideways, vertical and backing-out courses in the desired heading's frame.
const PASSING = [[1,0,0],[1,2,.4],[1,-2,.4],[1,.8,1.84],[1,-.8,1.84],[1,.8,-1.84],[1,-.8,-1.84],
  [1,0,2],[1,0,-2],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1],[-1,0,0]];
const PASS_SECONDS = .53;
const ESCAPE_LEVELS = [.02,-.37,.43,-.84,.92,-1.45,1.45];
const ESCAPE_LENGTHS = [5.3,3.1,1.35,.46];
const LOOK_AHEAD = 1.65;
// The steepest climb or dive a swimming fish holds, in radians (about 34°).
const MAX_PITCH = .6;
const angleBetween = (from,to) => Math.atan2(Math.sin(to-from),Math.cos(to-from));

const BEHAVIOUR = {
  // Shoal spacing, cruising height, acceleration, and surges differ across species.
  clown:     { spacing:1.04, level:.31, turn:3.2, surge:.28, patrol:5 },
  blackClown:{ spacing:1.13, level:.27, turn:2.8, surge:.22, patrol:6 },
  tang:      { spacing:1.77, level:.53, turn:2.5, surge:.27 },
  yellowTang:{ spacing:1.42, level:.40, turn:3.0, surge:.37 },
  anthias:   { spacing:.81, level:.61, turn:3.8, surge:.28, lane:3 },
  cardinal:  { spacing:.98, level:.36, turn:2.5, surge:.17, patrol:6, coast:.37 },
  sardine:   { spacing:.70, level:.74, turn:3.3, surge:.48 },
  rockfish:  { spacing:0, level:.26, turn:1.8, surge:.45, patrol:6, coast:.44 },
  tetra:     { spacing:.73, level:.43, turn:4.1, surge:.32 },
  discus:    { spacing:1.77, level:.47, turn:1.8, surge:.16 },
  cory:      { spacing:.91, level:.14, turn:3.2, surge:.45, bed:.18 },
  regal:     { spacing:1.68, level:.55, turn:2.1, surge:.19 },
  mandarin:  { spacing:0, level:.12, turn:3.6, surge:.36, bed:.37, coast:.46 },
  gramma:    { spacing:0, level:.32, turn:3.9, surge:.42, patrol:4, coast:.40 },
  flame:     { spacing:0, level:.36, turn:3.4, surge:.40, patrol:3 },
  butterfly: { spacing:1.38, level:.43, turn:2.9, surge:.24, patrol:3 },
  moorish:   { spacing:1.8, level:.57, turn:2.0, surge:.17 },
  guppy:     { spacing:1.01, level:.70, turn:3.2, surge:.34 },
  betta:     { spacing:0, level:.66, turn:2.0, surge:.36, patrol:4, coast:.47 },
  rummy:     { spacing:.65, level:.36, turn:4.7, surge:.36 },
  goldfish:  { spacing:1.49, level:.52, turn:2.2, surge:.19 },
  angel:     { spacing:1.52, level:.53, turn:1.9, surge:.16, patrol:3, coast:.38 },
  koi:       { spacing:2.05, level:.67, turn:1.7, surge:.22 },
  ray:       { spacing:2.4, level:.15, turn:1.47, surge:.14, bed:.42 },
};

export function makeFishMotion(width, landmarks, food, options = {}) {
  const { visibleWidth = z=>width*(1-z/17.5), waterline = 7.25, obstacles, visitors = [], swimmingContacts } = options;
  const actors = [];
  const target = new THREE.Vector3(), probe = new THREE.Vector3(), step = new THREE.Vector3();
  const steer = new THREE.Vector3(), offset = new THREE.Vector3(), mouth = new THREE.Vector3();
  const axis = new THREE.Vector3(), lateral = new THREE.Vector3();
  const avoidance = new THREE.Vector3(), dodge = new THREE.Vector3(), angles = new THREE.Euler(0,0,0,'YZX');
  const translated = new THREE.Vector3(), tangent = new THREE.Vector3(), relative = new THREE.Vector3();
  const approach = new THREE.Vector3();
  const travel = new THREE.Vector3();
  const facing = new THREE.Vector3();
  const beforeMove = new THREE.Vector3();
  const claims = new Set();
  let time = 0, daylight = 1;
  const preferred = new THREE.Vector3();

  function isAvailable(piece) {
    if (claims.has(piece)) return false;
    let nearby=0;
    for (const reserved of claims) {
      if (reserved.eaten) continue;
      const dx=piece.x-reserved.x, dy=piece.y-reserved.y, dz=piece.z-reserved.z;
      if (dx*dx+dy*dy+dz*dz<5.76 && ++nearby>=4) return false;
    }
    return true;
  }

  function within(out, fish) {
    out.z = THREE.MathUtils.clamp(out.z,-20.5,8.0);
    const edge = Math.max(.35,visibleWidth(out.z) * .99 - fish.radius*.46);
    out.x = THREE.MathUtils.clamp(out.x,-edge,edge);
    out.y = THREE.MathUtils.clamp(out.y,floorAt(out.x,out.z)+fish.height,waterline-fish.height*.79);
    return out;
  }

  function free(from, to, fish) {
    return !obstacles || obstacles.clear(from,to,fish.radius,fish.height);
  }

  function clearContact(contact, destination) {
    const {x,y,z}=contact.bounds;
    return !obstacles || obstacles.clear(contact.center,destination,x,y,z);
  }

  function clearTranslation(fish,destination) {
    translated.subVectors(destination,fish.mesh.position).add(fish.contact.center);
    return clearContact(fish.contact,translated);
  }

  function forwardClearance(fish,destination) {
    if (!obstacles) return Infinity;
    const {x,y,z}=fish.contact.bounds;
    translated.subVectors(destination,fish.mesh.position).add(fish.contact.center);
    return obstacles.clearance(fish.contact.center,translated,x,y,z);
  }

  function lane(out, fish, index) {
    const [side,z] = LANES[index % LANES.length];
    const height = fish.behaviour.bed !== undefined ? floorAt(side*visibleWidth(z),z)+fish.height+fish.behaviour.bed
      : waterline*(fish.behaviour.level + .20*Math.sin(index*2.28+fish.phase));
    return within(out.set(side*visibleWidth(z),height,z + fish.depthOffset),fish);
  }

  function positionNearHome(out, fish, visit) {
    const angle = fish.phase + visit*2.11;
    const span = fish.home.size + 1.8;
    return within(out.set(fish.home.x + Math.cos(angle)*span,
      waterline*(fish.behaviour.level + .14*Math.sin(angle*.61)),
      fish.home.z + fish.home.size*.93 + Math.sin(angle)*span),fish);
  }

  function openPosition(position, fish) {
    if (free(position,position,fish)) return true;
    const start = position.y;
    for (let height=start+.42; height<waterline; height+=.57) {
      within(position.setY(height),fish);
      if (free(position,position,fish)) return true;
    }
    position.y=start;
    return false;
  }

  function nextGoal(fish) {
    const deciding=options.smart?.() && fish.mesh.visible;
    let score=-Infinity;
    for (let attempt=0; attempt<LANES.length; attempt++) {
      const period = fish.behaviour.patrol;
      if (period && fish.visits++ % period >= 2) positionNearHome(fish.goal,fish,fish.visits);
      else lane(fish.goal,fish,fish.lane++);
      if (!openPosition(fish.goal,fish)) continue;
      if (!deciding) return;
      const goal=fish.goal;
      let value=0;
      for(const other of actors) {
        if(other===fish || !other.mesh.visible) continue;
        value-=2.2/(.4+goal.distanceToSquared(other.mesh.position));
      }
      const clearCourse=free(fish.mesh.position,goal,fish);
      value+=clearCourse?1:0;
      if(fish.home.size && (daylight<.4 || fish.behaviour.patrol)) {
        value-=.12*Math.hypot(goal.x-fish.home.x,goal.z-fish.home.z);
      }
      value+=Math.min(1,goal.distanceTo(fish.mesh.position)/4);
      if(value>score) {score=value;preferred.copy(goal);}
      if(attempt>=4) break;
    }
    fish.goal.copy(score>-Infinity ? preferred : fish.mesh.position);
  }

  function contactClear(fish, contact, displacement) {
    for (const other of actors) {
      if (other!==fish && other.mesh.visible && fishContactsOverlap(contact,other.contact,displacement)) return false;
    }
    for (const other of visitors) {
      if (other.node.visible && fishContactsOverlap(contact,other.contact,displacement)) return false;
    }
    return true;
  }

  function spawnPosition(fish, position) {
    if (!openPosition(position,fish)) return false;
    poseFishContact(fish.contact,position,fish.mesh.rotation);
    return clearContact(fish.contact,fish.contact.center) && contactClear(fish,fish.contact);
  }

  function spawn(fish) {
    const position=fish.mesh.position;
    if (fish.leader) {
      formation(position,fish);
      fish.heading.copy(fish.leader.heading);
    } else if (fish.behaviour.patrol && fish.home.size > 0) {
      positionNearHome(position,fish,fish.index);
    } else lane(position,fish,fish.lane++);
    nextGoal(fish);
    if (!fish.leader) fish.heading.subVectors(fish.goal,position).normalize();
    fish.mesh.rotation.set(0,-Math.atan2(fish.heading.z,fish.heading.x),0,'YZX');
    placeNearby(fish);
  }

  function placeNearby(fish) {
    const position=fish.mesh.position;
    const origin=position.clone();
    let placed=spawnPosition(fish,position);
    for (let i=0; !placed && i<48; i++) {
      const band=.6+fish.contact.half[2]+Math.floor(i/8)*.62;
      const bearing=fish.phase+i*2.39996;
      const lift=(i%5-2)*.43;
      within(position.set(origin.x+Math.cos(bearing)*band,origin.y+lift,origin.z+Math.sin(bearing)*band),fish);
      placed=spawnPosition(fish,position);
    }
    for (let i=0; !placed && i<LANES.length; i++) {
      lane(position,fish,fish.lane++);
      placed=spawnPosition(fish,position);
    }
    // Search the full water volume when a narrow or heavily stocked tank fills the preferred lanes.
    const start=fish.phase/TAU;
    for (let i=0; !placed && i<144; i++) {
      const depth=(start+i*.618033989)%1;
      const side=(start*.41+i*.414213562)%1;
      const level=(start*.65+i*.732050808)%1;
      const z=7.8-depth*28;
      within(position.set((side*2-1)*visibleWidth(z)*.96,waterline*(.17+level*.80),z),fish);
      placed=spawnPosition(fish,position);
    }
    fish.mesh.visible=placed;
    fish.retryAt=time+2.7+fish.phase*.3;
    fish.checkpoint.copy(position);
  }

  function formation(out, fish) {
    const leader=fish.leader;
    const behind=Math.floor((fish.slot+1)/2);
    const side=fish.slot%2 ? -1 : 1;
    const spacing=fish.behaviour.spacing;
    // Stagger successive pairs across the water column, including the back of a large school.
    const tier=fish.behaviour.bed === undefined ? ((behind-1)%3-1)*.52 : 0;
    lateral.set(-leader.heading.z,0,leader.heading.x).normalize();
    return within(out.copy(leader.mesh.position)
      .addScaledVector(leader.heading,-spacing*(behind*.92+.20))
      .addScaledVector(lateral,side*spacing*(.70+(behind%3)*.22) + Math.sin(time*.86+fish.phase)*.23)
      .addScaledVector(UP,spacing*(tier+.48*Math.sin(fish.slot*2.39)+.13*Math.sin(time+fish.phase))),fish);
  }

  function add(id, species, meshes, random, body) {
    const behaviour=BEHAVIOUR[id];
    const banks=landmarks.filter(bank=>bank.plane==='front');
    const homes=banks.length ? [...banks,...landmarks.filter(bank=>bank.plane!=='front')] : landmarks;
    const count=meshes.length;
    // Territorial species roam singly or in pairs; pelagic fish can keep larger shoals.
    const capacity=behaviour.spacing ? (behaviour.patrol ? 2 : ['tang','koi','goldfish'].includes(id) ? 3 : count) : 1;
    const squad=[];
    for (const [index,mesh] of meshes.entries()) {
      if (index%capacity===0) squad.length=0;
      const scale=mesh.scale.x;
      const phase=random()*TAU;
      mesh.userData.swimStroke?.set(phase,0);
      const home=homes[(species.pattern + Math.floor(index/capacity)*3)%homes.length] ?? { x:0,z:-3,size:0 };
      const fish={
        mesh, species, behaviour, phase, index, home, slot:squad.length, leader:squad[0], followers:[],
        contact:fishContact(body.contact,scale), trial:fishContact(body.contact,scale),
        heading:new THREE.Vector3(1,0,0), pace:0,
        avoidance:new THREE.Vector3(), previousCenter:new THREE.Vector3(), velocity:new THREE.Vector3(),
        passing:null, passSide:1, passLift:1, passClimb:false, passingRisk:0, lastPass:new THREE.Vector3(), lastPassAt:-10,
        passCourse:new THREE.Vector3(), passUntil:0,
        goal:new THREE.Vector3(), detour:new THREE.Vector3(), checkpoint:new THREE.Vector3(),
        escapeOrigin:new THREE.Vector3(), escapeGoal:new THREE.Vector3(), escapeUntil:0, planAfter:0, escapeReady:false,
        reroute:0, checkpointAge:0, waiting:0, yielding:0, clearance:Infinity,
        visits:behaviour.patrol ? 2+index%behaviour.patrol : 0,
        lane:((behaviour.lane ?? species.pattern) + Math.floor(index/capacity)*4)%LANES.length,
        depthOffset:(random()-.5)*1.7,
        radius:scale*body.radius+.06, height:scale*body.height+.06, nose:scale*body.nose,
        cruise:(.92+species.speed*1.77)*(.91+random()*.18),
        seek:random()*.22, pause:0, bite:0, piece:null, pursueUntil:0, tasteAfter:0,
        missedPiece:null, missedAt:new THREE.Vector3(), returnFrom:new THREE.Vector3(), returnUntil:0,
        startleFrom:new THREE.Vector3(), startleUntil:0, startleStrength:0,
      };
      spawn(fish);
      if (fish.leader) fish.leader.followers.push(fish);
      actors.push(fish);
      swimmingContacts?.set(mesh,fish);
      squad.push(fish);
    }
  }

  function releaseFood(fish, missed = false) {
    if (!fish.piece) return;
    if (missed) {
      fish.missedPiece=fish.piece;
      fish.missedAt.copy(fish.piece);
    }
    if (fish.leader) {
      fish.returnFrom.copy(fish.mesh.position).addScaledVector(fish.heading,fish.nose+.45);
      fish.returnUntil=time+.85;
    }
    claims.delete(fish.piece);
    fish.piece=null;
  }

  function watchProgress(fish, delta) {
    const position=fish.mesh.position;
    const neighbourhood=1.07+fish.contact.half[0]*.39;
    if (fish.checkpoint.distanceToSquared(position)>neighbourhood*neighbourhood) {
      fish.checkpointAge=0;
      fish.waiting=0;
      fish.checkpoint.copy(position);
      return;
    }
    // Let a bite, a passing neighbour or a turn at the glass finish. A stationary
    // crowd can only postpone recovery once at this checkpoint.
    fish.checkpointAge+=delta;
    if (fish.checkpointAge < 2.9+fish.phase*.07) return;
    const turningAtEdge = Math.abs(position.x)>.92*visibleWidth(position.z) && position.x*fish.heading.x<0 && fish.velocity.lengthSq()<.16;
    const queued = fish.piece && fish.passingRisk>.25 && fish.velocity.lengthSq()<.25;
    if (fish.waiting<1 && (fish.pause>0 || turningAtEdge || queued)) {
      fish.waiting+=delta;
      return;
    }
    if (fish.waiting>0 && fish.waiting<1) {
      // When the neighbour moves away, allow one acceleration from rest.
      fish.waiting=1;
      fish.checkpointAge-=1.25;
      return;
    }
    if (time>=fish.escapeUntil) fish.escapeOrigin.copy(fish.checkpoint);
    fish.escapeUntil=time+4.4+fish.phase*.11;
    fish.escapeReady=false;
    fish.planAfter=0;
    fish.reroute=0;
    fish.pause=0;
    releaseFood(fish,true);
    fish.seek=4.7+fish.phase*.11;
    if (!fish.leader) nextGoal(fish);
    fish.checkpoint.copy(position);
    fish.checkpointAge=0;
  }

  function planEscape(fish) {
    const {mesh,escapeOrigin,escapeGoal}=fish;
    const position=mesh.position;
    const startsClear=free(position,position,fish);
    let best=-Infinity;
    // Try full courses first and use a nearer opening only when the surroundings are tight.
    for (const length of ESCAPE_LENGTHS) {
      for (let bearing=0; bearing<10; bearing++) {
        const angle=fish.phase*.31+bearing*TAU/10+time*.49;
        for (const pitch of ESCAPE_LEVELS) {
          const horizontal=Math.cos(pitch)*length;
          within(probe.set(position.x+Math.cos(angle)*horizontal,position.y+Math.sin(pitch)*length,
            position.z+Math.sin(angle)*horizontal),fish);
          const span=position.distanceTo(probe);
          if (span<.28 || !clearTranslation(fish,probe) || (startsClear && !free(position,probe,fish))) continue;
          travel.subVectors(probe,position).clampLength(0,fish.contact.radius+1);
          if (!contactClear(fish,fish.contact,travel)) continue;
          let crowd=0;
          for (const other of actors) {
            if (other!==fish && other.mesh.visible && probe.distanceToSquared(other.mesh.position)<6.25) crowd++;
          }
          const edge=visibleWidth(probe.z);
          const score=probe.distanceTo(escapeOrigin)+.28*span-.87*crowd
            -.55*Math.abs(probe.x)/edge-.19*Math.abs(probe.y-waterline*.55);
          if (score<=best) continue;
          best=score;
          escapeGoal.copy(probe);
        }
      }
      if (best>-Infinity) break;
    }
    fish.escapeReady=best>-Infinity;
    fish.planAfter=time+.29;
    fish.yielding=0;
  }

  function setTarget(fish, feeding, delta, day) {
    const position=fish.mesh.position;
    fish.pause=Math.max(0,fish.pause-delta);
    fish.bite=Math.max(0,fish.bite-delta);
    fish.seek-=delta;
    if (time<fish.escapeUntil) {
      if (time>=fish.planAfter && (!fish.escapeReady || position.distanceToSquared(fish.escapeGoal)<.07)) planEscape(fish);
      if (fish.escapeReady) return target.copy(fish.escapeGoal);
    }
    if (time<fish.startleUntil) {
      // Dart away from the splash, slightly downwards, then let curiosity bring the fish back.
      offset.subVectors(position,fish.startleFrom);
      offset.y=offset.y*.45-.32;
      if (offset.lengthSq()<1e-4) offset.set(fish.heading.x || 1,-.3,fish.heading.z);
      target.copy(position).addScaledVector(offset.normalize(),2.4+fish.startleStrength*1.7);
      return within(target,fish);
    }
    fish.startleStrength=0;
    const bottom=fish.behaviour.bed !== undefined;
    if (fish.piece && (!feeding || fish.piece.eaten || fish.piece.age>21 || time>fish.pursueUntil
      || (!bottom && fish.piece.y-fish.piece.bed<.62))) releaseFood(fish,true);
    if (feeding && time>=fish.escapeUntil && fish.seek<=0 && !fish.pause && !fish.piece) {
      fish.seek=.26+(fish.index%4)*.047;
      if (fish.missedPiece && (fish.missedPiece.eaten || fish.missedAt.distanceToSquared(fish.missedPiece)>1)) {
        fish.missedPiece=null;
      }
      fish.piece=food.find(position,bottom ? 'bed' : 'swimmer',
        (10+width*.55)*(.74+day*.26),fish.index+fish.species.pattern,
        piece=>{
          if (piece===fish.missedPiece || !isAvailable(piece) || (obstacles && !obstacles.clear(piece,piece,.05,.05))) return false;
          // Leave distant flakes to an idle swimmer that can reach them much sooner.
          const nearer=position.distanceToSquared(piece)*.36;
          return nearer<4 || !actors.some(other=>other!==fish && other.mesh.visible && !other.piece
            && other.seek<=.4 && other.escapeUntil<=time && (other.behaviour.bed!==undefined)===bottom
            && other.missedPiece!==piece && other.mesh.position.distanceToSquared(piece)<nearer);
        });
      if (fish.piece) {
        claims.add(fish.piece);
        const {x,y,z}=fish.piece;
        fish.pursueUntil=time+2.8+Math.hypot(x-position.x,y-position.y,z-position.z)/fish.cruise;
      }
    }
    if (fish.piece) {
      const {x,y,z}=fish.piece;
      target.set(x,y,z);
      // The body stops just behind the bite instead of trying to swim through it.
      offset.subVectors(target,position);
      const distance=offset.length();
      if (distance>fish.nose+.12) target.addScaledVector(offset,-fish.nose*.68/distance);
      return within(target,fish);
    }
    if (fish.leader?.mesh.visible) {
      formation(target,fish);
      if (!openPosition(target,fish)) lane(target,fish,fish.lane);
      if (time<fish.returnUntil) target.lerp(fish.returnFrom,THREE.MathUtils.smoothstep((fish.returnUntil-time)/.85,0,1));
      return within(target,fish);
    }
    // A bottom dweller follows the substrate. A waypoint raised above a rock
    // can be reached in the horizontal plane without reaching its stored height.
    // Height counts for less than distance: a fish reaching a waypoint's column on an incline
    // moves on instead of circling beneath or above it.
    // Height counts for less than distance: a fish reaching a waypoint's column on an incline
    // moves on instead of circling beneath or above it.
    const arrival=(fish.goal.x-position.x)**2+(fish.goal.z-position.z)**2+(bottom ? 0 : ((fish.goal.y-position.y)*.4)**2);
    if (arrival<1.56) {
      if (fish.behaviour.coast) fish.pause=fish.behaviour.coast*(1+Math.sin(time+fish.phase)*.44);
      nextGoal(fish);
    }
    target.copy(fish.goal);
    target.y+=Math.sin(time*(.72+fish.species.speed*.32)+fish.phase)*.25;
    if (fish.behaviour.bed !== undefined) {
      const fraction=THREE.MathUtils.clamp(1.6/Math.max(.001,position.distanceTo(target)),0,1);
      const x=THREE.MathUtils.lerp(position.x,target.x,fraction), z=THREE.MathUtils.lerp(position.z,target.z,fraction);
      target.set(x,Math.max(floorAt(x,z)+fish.height+fish.behaviour.bed,Math.min(fish.goal.y,position.y+.45)),z);
    }
    return within(target,fish);
  }

  function passRisk(fish, other, speed) {
    const {contact,velocity}=other;
    const center=other.previousCenter ?? contact.center;
    offset.subVectors(center,fish.previousCenter);
    const reach=fish.contact.radius+contact.radius;
    const ahead=offset.dot(approach);
    if (ahead < -reach*.48) return 0;
    const horizon=reach+(speed+velocity.length())*LOOK_AHEAD+.85;
    if (offset.lengthSq()>horizon*horizon) return 0;
    relative.copy(velocity).addScaledVector(approach,-speed);
    const closing=-offset.dot(relative);
    // Parallel members of the same shoal need just enough room to hold formation.
    const shoal=(fish.leader ?? fish)===(other.leader ?? other) && fish.heading.dot(other.heading)>.55;
    const encounter=THREE.MathUtils.clamp(closing/Math.max(.001,relative.lengthSq()),0,LOOK_AHEAD);
    const silhouette=shoal || fish.piece ? 0 : silhouetteRisk(fish.contact,contact);
    if (closing<=0 && (shoal || ahead>reach*.66)) return silhouette;
    offset.addScaledVector(relative,encounter);
    const spacing=fish.contact.half[2]+contact.half[2]+(shoal ? .22 : .77);
    const height=fish.contact.bounds.y+contact.bounds.y+(shoal ? .14 : .63);
    const separation=Math.hypot(offset.dot(lateral)/spacing,offset.y/height,offset.dot(approach)/(reach+.50));
    const collision=Math.max(0,1-separation)*(1-encounter*.24)*(shoal ? .62 : 1);
    return Math.max(collision,silhouette);
  }

  function silhouetteRisk(contact, other) {
    // Fish in clearly separate depth layers simply pass in front of or behind each other.
    // Only near-identical layers ease apart in depth so the bodies do not merge in the front view.
    if (Math.abs(offset.z)>1.25+Math.abs(relative.z)*LOOK_AHEAD*.5) return 0;
    const distance=17.5-contact.center.z;
    const side=(contact.center.x-.22)/distance, level=(contact.center.y-waterline*.56)/distance;
    const dx=offset.x+offset.z*side, dy=offset.y+offset.z*level;
    const vx=relative.x+relative.z*side, vy=relative.y+relative.z*level;
    const closing=-(dx*vx+dy*vy);
    const encounter=THREE.MathUtils.clamp(closing/Math.max(.001,vx*vx+vy*vy),0,LOOK_AHEAD);
    const width=contact.bounds.x+other.bounds.x+.19;
    const height=contact.bounds.y+other.bounds.y+.27;
    const separation=Math.hypot((dx+vx*encounter)/width,(dy+vy*encounter)/height,(offset.z+relative.z*encounter)/1.25);
    return Math.max(0,1-separation)*.55*(1-encounter*.21);
  }

  function passingRoom(fish,course,speed,side,lift) {
    const position=fish.mesh.position;
    dodge.copy(course).addScaledVector(lateral,side*.85);
    dodge.y+=lift*(fish.behaviour.bed===undefined ? .85 : .27);
    dodge.normalize();
    within(probe.copy(position).addScaledVector(dodge,fish.contact.radius+speed),fish);
    return Math.min(forwardClearance(fish,probe),probe.distanceTo(position));
  }

  function yieldToFish(fish, course, delta) {
    approach.copy(fish.heading).lerp(course,.28).normalize();
    lateral.set(-approach.z,0,approach.x).normalize();
    const speed=Math.max(fish.pace,fish.cruise*.44);
    let threat=null, priority=.045, risk=0;
    for (let i=0; i<actors.length+visitors.length; i++) {
      const other=i<actors.length ? actors[i] : visitors[i-actors.length];
      if (other===fish || !(other.mesh ?? other.node).visible) continue;
      const candidate=passRisk(fish,other,speed);
      const score=candidate*(other===fish.passing ? 1.28 : 1);
      if (score<=priority) continue;
      threat=other;
      risk=candidate;
      priority=score;
    }
    avoidance.set(0,0,0);
    if (threat) {
      const {center}=threat.contact;
      const position=fish.mesh.position;
      if (fish.passing!==threat) {
        offset.subVectors(threat.previousCenter ?? center,fish.previousCenter);
        const across=offset.dot(lateral);
        // Keep the chosen side until the pass clears so a near head-on course cannot oscillate.
        fish.passSide=across>.28 ? -1 : 1;
        const otherId=(threat.mesh ?? threat.node).id;
        const viewHeight=offset.y+offset.z*(fish.previousCenter.y-waterline*.56)/(17.5-fish.previousCenter.z);
        fish.passLift=Math.abs(viewHeight)>.14 ? -Math.sign(viewHeight) : fish.mesh.id<otherId ? 1 : -1;
        const roomUp=waterline-position.y-fish.height*.79;
        const roomDown=position.y-floorAt(position.x,position.z)-fish.height;
        if (fish.passLift>0 ? roomUp<.54 : roomDown<.54) fish.passLift*=-1;
        // Choose the open flank before banking. Check the glass, bed and reef
        // once per encounter, then hold the side so the pair does not oscillate.
        const side=fish.passSide, lift=fish.passLift, reach=fish.contact.radius+speed;
        // Prefer easing sideways, which in the tank means shifting depth; climb or dive
        // only when both flanks are closed by the glass, the reef or another fish.
        let room=passingRoom(fish,course,speed,side,0);
        if (room<reach*.85) {
          const other=passingRoom(fish,course,speed,-side,0);
          if (other>room+.12) { fish.passSide=-side; room=other; }
        }
        fish.passClimb=room<reach*.7;
        if (fish.passClimb) {
          for (const nextLift of [lift,-lift]) {
            if (passingRoom(fish,course,speed,fish.passSide,nextLift)>room+.12) { fish.passLift=nextLift; break; }
          }
        }
      }
      avoidance.copy(lateral).multiplyScalar(fish.passSide*risk*1.62);
      const climb=fish.passClimb ? (fish.behaviour.bed===undefined ? 1.35 : .45) : .22;
      avoidance.y=fish.passLift*risk*climb;
    }
    fish.passing=threat;
    fish.passingRisk=THREE.MathUtils.damp(fish.passingRisk,risk,7,delta);
    fish.avoidance.lerp(avoidance,1-Math.exp(-(threat ? 6.5 : 3.5)*delta));
    course.add(fish.avoidance).normalize();
  }

  function direction(fish, delta) {
    const position=fish.mesh.position;
    const escaping=time<fish.escapeUntil && fish.escapeReady;
    const ahead=fish.contact.radius+1.15+fish.pace*(.85+1/fish.behaviour.turn);
    within(probe.copy(position).addScaledVector(fish.heading,ahead),fish);
    fish.clearance=forwardClearance(fish,probe);
    fish.reroute-=delta;
    const detouring=!escaping && fish.reroute>0 && fish.detour.distanceToSquared(position)>.27 && free(position,fish.detour,fish);
    axis.subVectors(detouring ? fish.detour : target,position);
    const distance=axis.length();
    if (distance<.015) axis.copy(fish.heading);
    else axis.multiplyScalar(1/distance);
    steer.copy(axis);
    yieldToFish(fish,axis,delta);
    const look=Math.min(distance,ahead);
    within(probe.copy(position).addScaledVector(axis,look),fish);
    if (escaping || detouring) return free(position,probe,fish) ? steer.copy(axis) : steer;
    if (fish.clearance>ahead*.87 && free(position,probe,fish)) {
      fish.reroute=0;
      return steer.copy(axis);
    }

    const angle=Math.atan2(axis.z,axis.x);
    const span=Math.max(3.05,ahead);
    let best=-Infinity;
    steer.copy(fish.heading);
    for (const [turn,pitch] of DETOURS) {
      const bearing=angle+turn;
      within(probe.set(position.x+Math.cos(bearing)*Math.cos(pitch)*span,position.y+Math.sin(pitch)*span,
        position.z+Math.sin(bearing)*Math.cos(pitch)*span),fish);
      offset.subVectors(probe,position);
      let length=offset.length();
      if (length<.75) continue;
      if (!free(position,probe,fish)) {
        probe.lerp(position,.61);
        if (!free(position,probe,fish)) continue;
        offset.subVectors(probe,position);
        length=offset.length();
      }
      offset.multiplyScalar(1/length);
      // Favour a clear exit beyond the turn over a short approach to the same wall.
      within(step.copy(probe).addScaledVector(axis,Math.min(1.5,look)),fish);
      const exitBonus=free(probe,step,fish) ? .56 : 0;
      const score=exitBonus+offset.dot(axis)*1.22+offset.dot(fish.heading)*.58+probe.distanceTo(position)*.17
        - Math.abs(pitch)*(fish.behaviour.bed !== undefined ? .38 : .13);
      if (score<=best) continue;
      best=score;
      fish.detour.copy(probe);
      steer.copy(offset);
    }
    fish.reroute=best===-Infinity ? 0 : .88;
    return steer;
  }

  function move(fish, course, length, yaw, pitch, roll) {
    const {mesh}=fish;
    const position=mesh.position;
    within(step.copy(position).addScaledVector(course,length),fish);
    // Keep the scenery margin on escape routes too. A body already inside the margin can still back out.
    if (!free(position,step,fish) && free(position,position,fish)) return false;
    angles.set(roll,yaw,pitch);
    poseFishContact(fish.trial,step,angles);
    if (!clearTranslation(fish,step) || !clearContact(fish.trial,fish.trial.center)) return false;
    if (!contactClear(fish,fish.trial)) return false;
    position.copy(step);
    mesh.rotation.copy(angles);
    const previous=fish.contact;
    fish.contact=fish.trial;
    fish.trial=previous;
    return true;
  }

  // A fish cannot rise or sink like a lift. A course steeper than its climbing angle becomes a climb
  // or dive on an incline along its present heading, so height is gained while swimming forward.
  function inclined(course, fish) {
    const level=Math.hypot(course.x,course.z), limit=Math.tan(MAX_PITCH);
    if (Math.abs(course.y)<=level*limit) return course;
    let x=course.x, z=course.z;
    if (level<.25) {
      x=fish.heading.x || Math.cos(fish.mesh.rotation.y);
      z=fish.heading.z || -Math.sin(fish.mesh.rotation.y);
    }
    const flat=Math.hypot(x,z) || 1;
    return course.set(x/flat*Math.cos(MAX_PITCH),Math.sign(course.y)*Math.sin(MAX_PITCH),z/flat*Math.cos(MAX_PITCH));
  }

  // Check room ahead before committing to a pass. Equal scores keep the preferred passing side.
  function choosePass(fish, preferred) {
    const { position, rotation } = fish.mesh;
    facing.set(1,0,0).applyEuler(rotation);
    lateral.set(-preferred.z,0,preferred.x).normalize().multiplyScalar(fish.passSide);
    const span = Math.max(.37, fish.contact.half[0] * .85);
    const startsClear = free(position, position, fish);
    let best = -Infinity;
    for (const [forward, across, up] of PASSING) {
      dodge.copy(preferred).multiplyScalar(forward).addScaledVector(lateral, across).addScaledVector(UP, up).normalize();
      within(probe.copy(position).addScaledVector(dodge, span), fish);
      if (probe.distanceToSquared(position) < span*span*.36 ||
          (startsClear && !free(position, probe, fish)) || !clearTranslation(fish, probe)) continue;
      travel.subVectors(probe,position);
      if (!contactClear(fish,fish.contact,travel)) continue;
      dodge.subVectors(probe, position).normalize();
      // A sideways step (a change of depth in the tank) reads as natural; a vertical hop does not.
      // Holding the previous pass direction avoids alternating up and down in a tight corner,
      // and room towards the open tank wins over pressing on along the glass.
      const recent = time - fish.lastPassAt < 1.4 ? dodge.dot(fish.lastPass) * .75 : 0;
      within(step.copy(probe).addScaledVector(dodge, span * 1.6), fish);
      const open = Math.min(1, step.distanceTo(probe) / (span * 1.6)) * .45;
      const score = dodge.dot(preferred) + dodge.dot(facing) * .86 - Math.abs(dodge.y) * .9 + recent + open;
      if (score <= best) continue;
      best = score;
      fish.passCourse.copy(dodge);
    }
    if (best > -Infinity) {
      fish.passUntil = time + PASS_SECONDS;
      fish.lastPass.copy(fish.passCourse);
      fish.lastPassAt = time;
    }
  }

  function swimPass(fish, delta) {
    const course = inclined(fish.passCourse, fish), rotation = fish.mesh.rotation;
    const turn = angleBetween(rotation.y, -Math.atan2(course.z,course.x));
    const yaw = rotation.y + turn * (1 - Math.exp(-delta * fish.behaviour.turn));
    const pitch = THREE.MathUtils.damp(rotation.z, Math.asin(THREE.MathUtils.clamp(course.y,-1,1)), 6, delta);
    facing.set(1,0,0).applyEuler(rotation);
    const travel = delta * fish.cruise * (facing.dot(course) < 0 ? .16 : .60);
    if (move(fish, course, travel, yaw, pitch, rotation.x) ||
        move(fish, course, travel, rotation.y, rotation.z, rotation.x)) {
      fish.heading.lerp(course, 1 - Math.exp(-delta * 5)).normalize();
    } else {
      move(fish,course,0,yaw,pitch,rotation.x);
      fish.passUntil=0;
    }
  }

  function advance(fish, delta, day) {
    const { mesh, behaviour, piece }=fish;
    const position=mesh.position;
    const distance=position.distanceTo(target);
    if (time<fish.passUntil) {
      swimPass(fish,delta);
      return;
    }
    const turn=direction(fish,delta);
    if (!(time<fish.escapeUntil && fish.escapeReady)) inclined(turn,fish);
    const {x:rollNow,y:yawNow,z:pitchNow}=mesh.rotation;
    const heading=fish.heading;
    if (time<fish.escapeUntil && fish.escapeReady && facing.set(1,0,0).applyEuler(mesh.rotation).dot(turn)<0) {
      const angle=angleBetween(yawNow,-Math.atan2(turn.z,turn.x));
      const yaw=yawNow+angle*(1-Math.exp(-delta*behaviour.turn));
      if (move(fish,turn,0,yaw,pitchNow,rollNow)) {
        heading.set(1,0,0).applyEuler(mesh.rotation);
        fish.pace=THREE.MathUtils.damp(fish.pace,0,5,delta);
        return;
      }
    }
    tangent.copy(heading);
    const startled=time<fish.startleUntil;
    const burst=startled ? fish.startleStrength*Math.min(1,(fish.startleUntil-time)*1.6+.25) : 0;
    const response=1-Math.exp(-delta*(behaviour.turn*(1+burst*.9) + (piece ? 1.6 : 0)));
    if (heading.dot(turn)<-.94) heading.applyAxisAngle(UP,delta*(fish.index%2 ? -1 : 1)*behaviour.turn);
    heading.lerp(turn,response).normalize();
    tangent.add(heading).normalize();
    const surge=1+behaviour.surge*Math.sin(time*(.8+fish.species.speed*.59)+fish.phase)*.60;
    const escaping=time<fish.escapeUntil && fish.escapeReady;
    let pace=fish.cruise*(.55+day*.45)*surge*(1+1.3*burst);
    if (piece) pace*=1.38;
    // Smart fish settle into a slow hover near home through the night.
    else if (!startled && day<.3 && options.smart?.()) pace*=.6+day*1.33;
    if (fish.leader && !piece && !escaping) pace *= THREE.MathUtils.clamp(.76 + distance*.39,.26,1.73);
    if (!piece && !escaping && fish.followers.length) {
      let lag=0;
      for (const member of fish.followers) {
        if (member.mesh.visible && !member.piece) lag=Math.max(lag,position.distanceToSquared(member.mesh.position));
      }
      pace*=THREE.MathUtils.clamp(1.25-Math.sqrt(lag)*.087,.53,1);
    }
    if (fish.reroute<=0 || fish.pause) pace *= Math.min(1,distance*(piece ? 2.8 : 1.1));
    if (fish.pause) pace*=.29;
    if (!escaping) {
      pace*=.64+.36*Math.max(0,heading.dot(turn));
      const braking=Math.sqrt(fish.cruise*4.4*Math.max(.022,fish.clearance-.10));
      pace=Math.min(pace,Math.max(pace*.42,braking));
    }
    pace*=1-(piece ? .27 : .46)*fish.passingRisk;
    fish.pace=THREE.MathUtils.damp(fish.pace,pace,pace<fish.pace ? 4.8 : 3.4,delta);

    const yawDelta=angleBetween(yawNow,-Math.atan2(tangent.z,tangent.x));
    const turnStep=yawDelta*(1-Math.exp(-delta*(behaviour.turn+4+burst*5)));
    const bite=Math.sin(fish.bite*24)*.13*fish.bite/.36;
    // The body points along its path, nose up on a climb and down on a dive.
    const pitch=THREE.MathUtils.damp(pitchNow,THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(tangent.y,-1,1)),-MAX_PITCH,MAX_PITCH)+bite,7,delta);
    const roll=THREE.MathUtils.damp(rollNow,
      THREE.MathUtils.clamp(yawDelta*.63,-.32,.32)+.044*Math.sin(time*2.5+fish.phase),7,delta);
    const stride=Math.min(distance+.04,fish.pace*delta);
    if (move(fish,tangent,stride,yawNow+turnStep,pitch,roll)) {
      fish.yielding=Math.max(0,fish.yielding-delta*.62);
      return;
    }

    // Yield at close quarters, keeping the current orientation if a turn would overlap.
    fish.yielding+=delta;
    if (piece && fish.yielding>.62) {
      releaseFood(fish,true);
      fish.seek=1+(fish.index%4)*.17;
    }
    fish.pace=THREE.MathUtils.damp(fish.pace,fish.pace*.47,6.2,delta);
    choosePass(fish,turn);
    if (escaping && time>=fish.passUntil && fish.yielding>.38) {
      fish.escapeReady=false;
      fish.planAfter=time+.12;
    }
    // At close quarters the body may have room to pivot before it can swim forward.
    move(fish,tangent,0,yawNow+turnStep,pitch,roll);
  }

  function tick(delta, day) {
    time+=delta;
    daylight=day;
    const feeding=food.active();
    for (const fish of actors) {
      fish.previousCenter.copy(fish.contact.center);
    }
    for (const fish of actors) {
      if (!fish.mesh.visible) {
        if (time>=fish.retryAt) spawn(fish);
        if (!fish.mesh.visible) continue;
      }
      watchProgress(fish,delta);
      setTarget(fish,feeding,delta,day);
      beforeMove.copy(fish.mesh.position);
      const yawBefore=fish.mesh.rotation.y;
      advance(fish,delta,day);
      const { mesh, piece }=fish;
      const stroke=mesh.userData.swimStroke;
      if (stroke) {
        const effort=Math.min(1,mesh.position.distanceTo(beforeMove)/(fish.cruise*delta));
        const burst=time<fish.startleUntil ? fish.startleStrength : 0;
        stroke.y=THREE.MathUtils.damp(stroke.y,effort,4+burst*4,delta);
        stroke.x=(stroke.x+delta*fish.species.speed*(3.9+day*2.2)*(.48+.64*stroke.y)*(1+.55*burst))%TAU;
        // The whole body curves into a turn: head and tail both lead towards the inside.
        if (stroke.isVector3) stroke.z=THREE.MathUtils.damp(stroke.z,
          THREE.MathUtils.clamp(-angleBetween(yawBefore,mesh.rotation.y)/delta*.085,-.3,.3),7,delta);
      }
      if (piece || (food.particles?.length && !fish.pause && time>=fish.tasteAfter && time>=fish.escapeUntil)) {
        const {nose}=fish;
        mouth.set(nose,0,0).applyEuler(mesh.rotation).add(mesh.position);
        const reach=.38+mesh.scale.x*.19;
        const accessible=p=>!obstacles || obstacles.clear(mouth,p,.02,.02);
        let ate=piece && accessible(piece) && (food.consume(piece,mouth,reach) || food.consume(piece,mesh.position,.31));
        if (!ate && food.particles?.length && !fish.pause && time>=fish.tasteAfter && time>=fish.escapeUntil) {
          fish.tasteAfter=time+.2;
          // A drifting, unclaimed flake can pass the mouth on the way to a reserved one.
          const nearby=food.find(mouth,fish.behaviour.bed!==undefined ? 'bed' : 'swimmer',reach,0,
            p=>!claims.has(p) && accessible(p));
          if (nearby) ate=food.consume(nearby,mouth,reach);
        }
        if (ate) {
          fish.bite=.36;
          fish.pause=.24+(fish.index%4)*.042;
          fish.seek=.74+(fish.index%4)*.16;
          releaseFood(fish);
        }
      }
    }
    const velocityResponse=1-Math.exp(-8*delta);
    for (const fish of actors) {
      if (fish.mesh.visible) fish.velocity.lerp(offset.subVectors(fish.contact.center,fish.previousCenter)
        .multiplyScalar(1/delta),velocityResponse);
    }
  }

  let revision=obstacles?.revision;
  function draw(delta, day) {
    if(revision!==obstacles?.revision) {
      revision=obstacles.revision;
      for(const fish of actors) {
        if(fish.mesh.visible && clearContact(fish.contact,fish.contact.center)) continue;
        releaseFood(fish);
        placeNearby(fish);
        fish.velocity.set(0,0,0);
        fish.checkpointAge=0; fish.reroute=0;
      }
    }
    const seconds=Math.min(delta,.12);
    if (seconds<=0) return;
    const steps=Math.ceil(seconds/(1/30));
    for (let i=0; i<steps; i++) tick(seconds/steps,day);
  }

  // A splash at the surface scares the nearest fish for a moment.
  function startle(x, y, z, radius = 3.4) {
    for (const fish of actors) {
      if (!fish.mesh.visible) continue;
      const distance=fish.mesh.position.distanceTo(probe.set(x,y,z));
      if (distance>radius) continue;
      const strength=1-distance/radius;
      fish.startleFrom.copy(probe);
      fish.startleUntil=time+.5+strength*.9;
      fish.startleStrength=Math.max(fish.startleStrength,.35+.65*strength);
      if (fish.piece) releaseFood(fish,true);
      fish.seek=Math.max(fish.seek,fish.startleUntil-time+.3+(fish.index%4)*.14);
      fish.pause=0;
    }
  }

  return { add, draw, startle };
}
