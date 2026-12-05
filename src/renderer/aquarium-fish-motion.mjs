import * as THREE from '../../node_modules/three/build/three.module.js';
import { floorAt } from './aquarium-habitat.mjs';
import { fishContact, fishContactsOverlap, poseFishContact } from './aquarium-fish-contact.mjs';

const TAU = Math.PI * 2;
const UP = new THREE.Vector3(0,1,0);
const STILL = new THREE.Vector3();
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
// Predictive avoidance: how far ahead other swimmers are projected, and the course samples around the wish.
const AVOID_HORIZON = 1.6;
const AVOID_YAWS = [0,.2,-.2,.42,-.42,.7,-.7,1.1,-1.1];
const AVOID_PITCHES = [0,.14,-.14,.3,-.3];
// The steepest climb or dive a swimming fish holds, in radians (about 34°).
const MAX_PITCH = .6;
// How quickly a fish can build up or ease off its rate of turn, in radians per second squared.
const TURN_ACCELERATION = 7.5;
// Swimming out of view at the sides: how often a fish heading for a side leaves the view, how often it
// comes back from the opposite side instead of turning around unseen, and how far past the edge it may go.
const EXIT_CHANCE = .4;
// How often per second a fish nearing a side turns back towards the middle, at the very edge.
const EDGE_TURN = 2.4;
const WRAP_CHANCE = .4;
// How strongly a fish going round the scenery avoids doing so along a side of the view.
const EDGE_DETOUR = 1.4;
// How far towards a side of the view, as a share of its half-width, a territorial fish patrols.
const PATROL_REACH = .8;
// Schooling and wander, after the boids school of vibe-aquarium-sim (MIT, Lars Steinhardt): a fish keeps
// personal space from the fish closest to it, lines up with its nearest school-mates, and drifts on
// a slowly wandering heading between waypoints instead of swimming lane to lane.
const PERSONAL_LENGTHS = 1.3;
const MATES_SEEN = 9;
const MATE_ALIGNMENT = .12;
const WANDER_YAW = .42;
const WANDER_PITCH = .1;
// A blocked fish slides past what is in its way along one of these turns (yaw, pitch) instead of stopping.
const SLIDES = [[.32,0],[-.32,0],[0,.2],[0,-.2],[.62,0],[-.62,0],[.32,.18],[-.32,-.18]];
// How firmly a school follower closes the gap to its place, per second.
const FORMATION_GAIN = 1.4;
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
  const { visibleWidth = z=>width*(1-z/17.5), viewCentre = () => 0, waterline = 7.25, obstacles, visitors = [], swimmingContacts } = options;
  // How far across the view a point lies from its middle at that depth. The view need not be centred on
  // the tank, so the sides of the view are measured from its middle.
  const across = (x, z) => x - viewCentre(z);
  const actors = [];
  const target = new THREE.Vector3(), probe = new THREE.Vector3(), step = new THREE.Vector3();
  const steer = new THREE.Vector3(), offset = new THREE.Vector3(), mouth = new THREE.Vector3();
  const axis = new THREE.Vector3(), lateral = new THREE.Vector3();
  const dodge = new THREE.Vector3(), angles = new THREE.Euler(0,0,0,'YZX');
  const translated = new THREE.Vector3(), tangent = new THREE.Vector3(), relative = new THREE.Vector3();
  const steerCandidate = new THREE.Vector3();
  const nearby = [];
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

  // A fish leaving the view, following a leader that does, or still out of view may swim past the sides.
  const roaming = fish => fish.exit || fish.wrapFrom || fish.outside || fish.leader?.exit;
  const beyond = fish => fish.radius*2+3;

  function within(out, fish) {
    out.z = THREE.MathUtils.clamp(out.z,-20.5,8.0);
    const edge = Math.max(.35,visibleWidth(out.z) * .99 - fish.radius*.46) + (roaming(fish) ? beyond(fish) : 0);
    const middle = viewCentre(out.z);
    out.x = THREE.MathUtils.clamp(out.x,middle-edge,middle+edge);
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

  // Whether the body would rest clear of the scenery at a destination, however it gets there.
  function clearPlacement(fish,destination) {
    if (!obstacles) return true;
    const {x,y,z}=fish.contact.bounds;
    translated.subVectors(destination,fish.mesh.position).add(fish.contact.center);
    return obstacles.clear(translated,translated,x,y,z);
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
    const z = fish.home.z + fish.home.size*.93 + Math.sin(angle)*span;
    // A home by a side of the view is patrolled on its side towards the middle, in full sight, not
    // half out of view at the edge.
    const middle = viewCentre(z), reach = visibleWidth(z)*PATROL_REACH;
    const x = THREE.MathUtils.clamp(fish.home.x + Math.cos(angle)*span, middle-reach, middle+reach);
    return within(out.set(x, waterline*(fish.behaviour.level + .14*Math.sin(angle*.61)), z),fish);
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
    // A new goal ends a trip out of view; the fish swims back in.
    if (fish.exit) fish.exit.returning=true;
    chooseGoal(fish);
    if (!options.edgeExits || fish.leader || fish.exit || fish.behaviour.patrol || fish.behaviour.bed!==undefined
      || !fish.mesh.visible || fish.piece) return;
    // Heading for a side, a fish often carries on out of view instead of turning at the edge,
    // leaving roughly straight out at its own depth.
    const goal=fish.goal;
    if (Math.abs(across(goal.x,goal.z))<visibleWidth(goal.z)*.55 || fish.random()>EXIT_CHANCE) return;
    const side=Math.sign(across(goal.x,goal.z));
    fish.exit={side,wrap:fish.random()<WRAP_CHANCE,returning:false,since:time};
    // Not through the narrow front corners, where a school would crowd against the front glass.
    goal.z=Math.min(THREE.MathUtils.lerp(fish.mesh.position.z,goal.z,.25),5);
    goal.x=viewCentre(goal.z)+side*(visibleWidth(goal.z)+fish.radius*2+2.4);
    within(goal,fish);
  }

  function chooseGoal(fish) {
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
      mesh.userData.swimStroke?.setX(phase).setY(0);
      const home=homes[(species.pattern + Math.floor(index/capacity)*3)%homes.length] ?? { x:0,z:-3,size:0 };
      const fish={
        mesh, species, behaviour, phase, index, home, slot:squad.length, leader:squad[0], followers:[],
        contact:fishContact(body.contact,scale), trial:fishContact(body.contact,scale),
        heading:new THREE.Vector3(1,0,0), pace:0,
        avoidance:new THREE.Vector3(), previousCenter:new THREE.Vector3(), velocity:new THREE.Vector3(),
        passing:null, passSide:1, passingRisk:0, turnSpeed:0, formationSpeed:-1, lastPass:new THREE.Vector3(), lastPassAt:-10,
        passCourse:new THREE.Vector3(), passUntil:0,
        goal:new THREE.Vector3(), detour:new THREE.Vector3(), checkpoint:new THREE.Vector3(),
        escapeOrigin:new THREE.Vector3(), escapeGoal:new THREE.Vector3(), escapeUntil:0, planAfter:0, escapeReady:false,
        reroute:0, checkpointAge:0, waiting:0, yielding:0, clearance:Infinity, wall:Infinity, slide:0, sliding:0, touching:-1, ghostUntil:-1, pivoting:0,
        visits:behaviour.patrol ? 2+index%behaviour.patrol : 0,
        lane:((behaviour.lane ?? species.pattern) + Math.floor(index/capacity)*4)%LANES.length,
        depthOffset:(random()-.5)*1.7,
        radius:scale*body.radius+.06, height:scale*body.height+.06, nose:scale*body.nose,
        cruise:(.92+species.speed*1.77)*(.91+random()*.18),
        seek:random()*.22, pause:0, bite:0, piece:null, pursueUntil:0, tasteAfter:0,
        missedPiece:null, missedAt:new THREE.Vector3(), returnFrom:new THREE.Vector3(), returnUntil:0,
        startleFrom:new THREE.Vector3(), startleUntil:0, startleStrength:0,
        random, exit:null, wrapFrom:0, wrapSince:0, outside:false, hiddenSince:-1,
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
    const off = across(position.x,position.z);
    const turningAtEdge = Math.abs(off)>.92*visibleWidth(position.z) && off*fish.heading.x<0 && fish.velocity.lengthSq()<.16;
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
    // A body already inside the scenery cannot sweep clear of it: it heads for open water through it.
    const embedded=!clearContact(fish.contact,fish.contact.center);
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
          if (span<.28 || !(embedded ? clearPlacement(fish,probe) : clearTranslation(fish,probe))) continue;
          if (startsClear ? !free(position,probe,fish) : !free(probe,probe,fish)) continue;
          travel.subVectors(probe,position).clampLength(0,fish.contact.radius+1);
          if (!contactClear(fish,fish.contact,travel)) continue;
          let crowd=0;
          for (const other of actors) {
            if (other!==fish && other.mesh.visible && probe.distanceToSquared(other.mesh.position)<6.25) crowd++;
          }
          const edge=visibleWidth(probe.z);
          const score=probe.distanceTo(escapeOrigin)+.28*span-.87*crowd
            -.55*Math.abs(across(probe.x,probe.z))/edge-.19*Math.abs(probe.y-waterline*.55);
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
    if (fish.leader?.mesh.visible && fish.wrapFrom) {
      // The leader came back in from the other side: carry on out of view to follow it round.
      fish.formationSpeed=fish.cruise*1.15;
      offset.set(fish.wrapFrom,0,fish.heading.z*.4).normalize();
      return within(target.copy(position).addScaledVector(offset,3),fish);
    }
    if (fish.leader?.mesh.visible) {
      formation(target,fish);
      if (!openPosition(target,fish)) lane(target,fish,fish.lane);
      if (time<fish.returnUntil) target.lerp(fish.returnFrom,THREE.MathUtils.smoothstep((fish.returnUntil-time)/.85,0,1));
      within(target,fish);
      // Formation keeping: a follower matches its leader's velocity and closes the gap to its place
      // gently, so it neither overshoots the slot nor has to turn around and circle back to it.
      const leader=fish.leader;
      offset.subVectors(target,position);
      relative.copy(leader.velocity).addScaledVector(offset,FORMATION_GAIN);
      // Line up with the nearest school-mates as well as the leader, so the school turns as a body.
      let mates=0;
      step.set(0,0,0);
      const sight=fish.contact.half[0]*12;
      for (const member of leader.followers) {
        if (member===fish || !member.mesh.visible || mates>=MATES_SEEN) continue;
        if (member.mesh.position.distanceToSquared(position)>sight*sight) continue;
        step.add(member.velocity);
        mates++;
      }
      if (mates) relative.multiplyScalar(1-MATE_ALIGNMENT).addScaledVector(step,MATE_ALIGNMENT/mates);
      const speed=Math.min(relative.length(),fish.cruise*1.75);
      fish.formationSpeed=speed;
      if (speed<.05) relative.copy(leader.heading);
      return within(target.copy(position).addScaledVector(relative.normalize(),1.3+speed*.6),fish);
    }
    fish.formationSpeed=-1;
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

  // Predictive avoidance in three dimensions. Each fish samples directions around the one it wants,
  // a little to either side and a little up or down, predicts the closest approach to every nearby
  // swimmer over the next moments at its present speed, and keeps the most direct clear course.
  // Continuity with its heading and its last choice keeps the path smooth; depth and sideways
  // changes are preferred to climbing, and everyone sharing the work gives reciprocal passes.
  // How far a fish can swim along its heading before the glass, the bed or the surface stops it.
  function boundaryAhead(fish, ahead) {
    const position=fish.mesh.position;
    const open=s=>within(step.copy(position).addScaledVector(fish.heading,s),fish).distanceToSquared(
      lateral.copy(position).addScaledVector(fish.heading,s))<1e-6;
    if (open(ahead)) return Infinity;
    let low=0, high=ahead;
    for (let i=0; i<7; i++) {
      const middle=(low+high)*.5;
      if (open(middle)) low=middle;
      else high=middle;
    }
    return low;
  }

  // On its way to a waypoint a fish meanders on a smooth, slowly drifting heading, a little to the
  // sides and up and down, and settles onto the waypoint as it gets close.
  function wander(fish, course, distance) {
    if (fish.leader || fish.piece || time<fish.startleUntil || fish.behaviour.bed!==undefined) return;
    // Meandering fades near the glass, the bed, the surface or the scenery ahead.
    const reach=THREE.MathUtils.smoothstep(distance,1.2,5.5)*THREE.MathUtils.smoothstep(fish.wall,1.4,3.6);
    if (reach<=0) return;
    const t=time*(.23+fish.behaviour.surge*.3)+fish.phase*3.7;
    const yaw=(Math.sin(t)*.62+Math.sin(t*2.37+1.3)*.38)*WANDER_YAW*reach;
    const pitch=(Math.sin(t*.71+2.1)*.7+Math.sin(t*1.93)*.3)*WANDER_PITCH*reach;
    course.applyAxisAngle(UP,yaw);
    course.y+=pitch;
    course.normalize();
  }

  // Precedence by size: the larger animal holds its course and the smaller one gives way. A fish
  // ignores one much smaller than itself, shares the dodge with one of its own size, and gives way
  // fully to a larger one. School-mates keep their own spacing.
  function deference(fish, other) {
    if ((fish.leader ?? fish)===(other.leader ?? other)) return 1;
    return THREE.MathUtils.smoothstep(other.contact.radius/fish.contact.radius,.72,1.12);
  }

  // How far an oriented body extends from its centre along a unit direction.
  function reach(contact, direction) {
    const {axes,half}=contact;
    return Math.abs(axes[0].dot(direction))*half[0]+Math.abs(axes[1].dot(direction))*half[1]+Math.abs(axes[2].dot(direction))*half[2];
  }

  function yieldToFish(fish, course, delta) {
    const speed=Math.max(fish.pace,fish.cruise*.5);
    const centre=fish.contact.center;
    const horizon=fish.contact.radius*2+speed*AVOID_HORIZON+1.2;
    nearby.length=0;
    for (let i=0; i<actors.length+visitors.length; i++) {
      const other=i<actors.length ? actors[i] : visitors[i-actors.length];
      if (other===fish || !(other.mesh ?? other.node).visible || !other.contact) continue;
      const limit=horizon+other.contact.radius+(other.velocity?.length() ?? 0)*AVOID_HORIZON;
      if (other.contact.center.distanceToSquared(centre)<limit*limit) nearby.push(other);
    }
    // Personal space: a gentle push away from fish already closer than about a body length and a
    // third, so spacing is kept continuously and the predictive pass below rarely has to act.
    const length=fish.contact.half[0]*2;
    steerCandidate.set(0,0,0);
    for (const other of nearby) {
      const yields=deference(fish,other);
      if (yields<=0) continue;
      offset.subVectors(centre,other.contact.center);
      // School-mates hold the formation's own, closer spacing.
      const shoal=(fish.leader ?? fish)===(other.leader ?? other);
      const space=(length+other.contact.half[0]*2)*PERSONAL_LENGTHS*(shoal ? .26 : .5);
      const gap=offset.length();
      // Bodies that do touch, having brushed past each other, part firmly instead of staying merged.
      // A fish on the bed, or one moving along with the other, moves off to one side.
      if (fishContactsOverlap(fish.contact,other.contact)) {
        if (fish.behaviour.bed!==undefined) offset.y=0;
        // Pursued by a body swimming the same way, racing ahead never parts them: step aside.
        const drift=other.velocity;
        if (drift && drift.lengthSq()>.09) {
          const along=offset.dot(drift)/drift.lengthSq();
          if (along>0) offset.addScaledVector(drift,-along);
        }
        if (offset.lengthSq()<.04) {
          const drift=other.velocity ?? fish.heading;
          offset.set(-drift.z,0,drift.x).multiplyScalar(fish.passSide);
          if (offset.lengthSq()<1e-6) offset.set(fish.passSide,0,0);
        }
        steerCandidate.addScaledVector(offset.normalize(),2.2*yields);
        fish.touching=time;
        continue;
      }
      if (gap>=space || gap<1e-4) continue;
      steerCandidate.addScaledVector(offset,(space-gap)/(space*gap)*yields);
    }
    if (steerCandidate.lengthSq()>0) course.addScaledVector(steerCandidate,.9).normalize();
    if (!nearby.length) {
      fish.passing=null;
      fish.passingRisk=THREE.MathUtils.damp(fish.passingRisk,0,5,delta);
      fish.avoidance.lerp(course,1-Math.exp(-(fish.leader ? 11 : 6)*delta));
      course.copy(fish.avoidance).normalize();
      return;
    }
    const baseYaw=Math.atan2(course.z,course.x);
    const basePitch=Math.asin(THREE.MathUtils.clamp(course.y,-1,1));
    let best=-Infinity, bestRisk=0, threat=null;
    for (const yawOffset of AVOID_YAWS) {
      for (const pitchOffset of AVOID_PITCHES) {
        const yaw=baseYaw+yawOffset*fish.passSide;
        const pitch=THREE.MathUtils.clamp(basePitch+pitchOffset,-MAX_PITCH,MAX_PITCH);
        dodge.set(Math.cos(pitch)*Math.cos(yaw),Math.sin(pitch),Math.cos(pitch)*Math.sin(yaw));
        let risk=0, worst=null, worstRisk=0;
        for (const other of nearby) {
          // Relative motion of the two bodies if this fish took the candidate course.
          offset.subVectors(other.contact.center,centre);
          relative.copy(dodge).multiplyScalar(speed).sub(other.velocity ?? STILL);
          const closing=relative.lengthSq();
          const t=closing>1e-6 ? THREE.MathUtils.clamp(offset.dot(relative)/closing,0,AVOID_HORIZON) : 0;
          const shoal=(fish.leader ?? fish)===(other.leader ?? other);
          offset.addScaledVector(relative,-t);
          const gap=offset.length();
          // The room two bodies need depends on how they lie along the line between them: thin fish
          // passing one in front of the other need only their thickness, nose to tail their length.
          // School-mates keep a tight spacing; strangers a wider berth, and a turtle or another large
          // visitor, which cannot swerve as quickly, a wider one still.
          const visitor=!other.mesh;
          if (gap>1e-4) offset.multiplyScalar(1/gap);
          const fitted=reach(fish.contact,offset)+reach(other.contact,offset);
          const round=(fish.contact.half[2]+fish.contact.half[1]+other.contact.half[2]+other.contact.half[1])*.9;
          const safe=shoal ? fish.contact.half[2]+other.contact.half[2]+.32 : visitor ? round+Math.min(fish.contact.half[0],.6)*.5+1.17
            : fitted*.6+round*.4+.5+Math.min(fish.contact.half[0],.6)*.35;
          if (gap>=safe) continue;
          const danger=((safe-gap)/safe)**2*(1.35-t/AVOID_HORIZON)*(shoal ? .35 : visitor ? 1.6 : 1)*deference(fish,other);
          risk+=danger;
          if (danger>worstRisk) { worstRisk=danger; worst=other; }
        }
        const score=dodge.dot(course)*1.25+dodge.dot(fish.heading)*.6+dodge.dot(fish.avoidance)*.45
          -risk*4.2-Math.abs(pitchOffset)*.55-Math.abs(yawOffset)*.06;
        if (score<=best) continue;
        // Only a course that also clears the scenery and stays inside the tank can be taken.
        if (yawOffset!==0 || pitchOffset!==0) {
          within(probe.copy(fish.mesh.position).addScaledVector(dodge,fish.contact.radius+.6),fish);
          if (!free(fish.mesh.position,probe,fish) || probe.distanceTo(fish.mesh.position)<fish.contact.radius+.35) continue;
        }
        best=score;
        bestRisk=risk;
        threat=worst;
        steerCandidate.copy(dodge);
      }
    }
    if (best===-Infinity) steerCandidate.copy(course);
    // Pass the same neighbour on the same side until it is behind.
    if (threat && threat!==fish.passing) {
      offset.subVectors(threat.contact.center,centre);
      fish.passSide=offset.x*course.z-offset.z*course.x>0 ? 1 : -1;
    }
    fish.passing=threat;
    fish.passingRisk=THREE.MathUtils.damp(fish.passingRisk,Math.min(1,bestRisk),6,delta);
    fish.avoidance.lerp(steerCandidate,1-Math.exp(-(fish.leader ? 9 : 5.5)*delta)).normalize();
    course.copy(fish.avoidance);
  }

  function direction(fish, delta) {
    const position=fish.mesh.position;
    const escaping=time<fish.escapeUntil && fish.escapeReady;
    const ahead=fish.contact.radius+1.15+fish.pace*(.85+1/fish.behaviour.turn);
    within(probe.copy(position).addScaledVector(fish.heading,ahead),fish);
    // The glass, the bed and the surface count as obstacles ahead, so a fish brakes before them.
    const boundary=probe.distanceTo(position);
    const scenery=forwardClearance(fish,probe);
    fish.clearance=Math.min(scenery,boundary<ahead-.05 ? boundary : Infinity);
    // A fish also measures how far it can swim before the glass when it meets it at a slant, to
    // ease off and turn in time.
    fish.wall=Math.min(fish.clearance,boundaryAhead(fish,ahead));
    fish.reroute-=delta;
    // A fish that has swum into the scenery rather than stop cannot find a course that sweeps clear of
    // it, so it makes for a point in open water instead. Holding its heading would carry it on through
    // everything until the glass pinned it at a side of the view.
    const inside=!free(position,position,fish);
    const reachable=to=>inside ? free(to,to,fish) : free(position,to,fish);
    const detouring=!escaping && fish.reroute>0 && fish.detour.distanceToSquared(position)>.27 && reachable(fish.detour);
    axis.subVectors(detouring ? fish.detour : target,position);
    const distance=axis.length();
    if (distance<.015) axis.copy(fish.heading);
    else axis.multiplyScalar(1/distance);
    if (!escaping && !detouring) wander(fish,axis,distance);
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
    // Only a way round the scenery keeps off the sides of the view; turning from the bare glass does not.
    const aside=inside || scenery<=ahead*.87 || !free(position,probe,fish) ? EDGE_DETOUR : 0;
    let best=-Infinity;
    // With no opening in sight, a fish caught inside the scenery keeps on its way through it.
    steer.copy(inside ? axis : fish.heading);
    for (const [turn,pitch] of DETOURS) {
      const bearing=angle+turn;
      within(probe.set(position.x+Math.cos(bearing)*Math.cos(pitch)*span,position.y+Math.sin(pitch)*span,
        position.z+Math.sin(bearing)*Math.cos(pitch)*span),fish);
      offset.subVectors(probe,position);
      let length=offset.length();
      if (length<.75) continue;
      if (!reachable(probe)) {
        probe.lerp(position,.61);
        if (!reachable(probe)) continue;
        offset.subVectors(probe,position);
        length=offset.length();
      }
      offset.multiplyScalar(1/length);
      // Favour a clear exit beyond the turn over a short approach to the same wall.
      within(step.copy(probe).addScaledVector(axis,Math.min(1.5,look)),fish);
      const exitBonus=free(probe,step,fish) ? .56 : 0;
      // A way round along a side of the view leads into its far corner, where a fish swimming along
      // the line of sight barely moves on screen and looks stuck there: go round through open water.
      const sideways=Math.abs(across(probe.x,probe.z))/visibleWidth(probe.z);
      const score=exitBonus+offset.dot(axis)*1.22+offset.dot(fish.heading)*.58+probe.distanceTo(position)*.17
        - Math.abs(pitch)*(fish.behaviour.bed !== undefined ? .38 : .13)
        - aside*THREE.MathUtils.smoothstep(sideways,.7,.96);
      if (score<=best) continue;
      best=score;
      fish.detour.copy(probe);
      steer.copy(offset);
    }
    // From inside the scenery the way out is chosen afresh at every step, so none lingers once it is clear.
    fish.reroute=best===-Infinity || inside ? 0 : .88;
    return steer;
  }

  function move(fish, course, length, yaw, pitch, roll) {
    const {mesh}=fish;
    const position=mesh.position;
    within(step.copy(position).addScaledVector(course,length),fish);
    // Where the glass converges, clipping can turn a step into a backward slip along it: turn instead.
    if (length>0 && (step.x-position.x)*course.x+(step.y-position.y)*course.y+(step.z-position.z)*course.z<0) return false;
    // Keep the scenery margin on escape routes too. A body already inside the margin can still back out.
    if (!free(position,step,fish) && free(position,position,fish)) return false;
    angles.set(roll,yaw,pitch);
    poseFishContact(fish.trial,step,angles);
    // Only the scenery is solid. Other swimmers steer a fish aside, but when two still meet they
    // brush past each other instead of stopping.
    if (!clearTranslation(fish,step) || !clearContact(fish.trial,fish.trial.center)) return false;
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
    // The heading turns towards the wish at a limited, species-specific rate, and that rate itself
    // builds up and eases off, so turns start and finish smoothly instead of snapping.
    const angle=heading.angleTo(turn);
    // Followers react faster than a leader so that the school keeps its shape through a turn.
    const maxRate=behaviour.turn*(fish.leader ? .85 : .62)*(1+burst*1.4)+(piece ? .6 : 0);
    const wanted=Math.min(maxRate,angle*3.2);
    fish.turnSpeed=THREE.MathUtils.clamp(wanted,fish.turnSpeed-delta*TURN_ACCELERATION,fish.turnSpeed+delta*TURN_ACCELERATION*(1+burst));
    if (angle>1e-4) {
      axis.crossVectors(heading,turn);
      if (axis.lengthSq()<1e-8) axis.copy(UP).multiplyScalar(fish.index%2 ? -1 : 1);
      heading.applyAxisAngle(axis.normalize(),Math.min(angle,fish.turnSpeed*delta)).normalize();
    }
    tangent.add(heading).normalize();
    const surge=1+behaviour.surge*Math.sin(time*(.8+fish.species.speed*.59)+fish.phase)*.60;
    const escaping=time<fish.escapeUntil && fish.escapeReady;
    let pace=fish.cruise*(.55+day*.45)*surge*(1+1.3*burst);
    if (piece) pace*=1.38;
    // Smart fish settle into a slow hover near home through the night.
    else if (!startled && day<.3 && options.smart?.()) pace*=.6+day*1.33;
    // A follower swims at the speed that keeps it in formation, set by its leader's own speed.
    const keeping=fish.formationSpeed>=0 && !piece && !escaping;
    if (keeping) pace=Math.max(fish.formationSpeed,fish.cruise*.12)*(1+1.3*burst);
    if (!piece && !escaping && fish.followers.length) {
      let lag=0;
      for (const member of fish.followers) {
        if (member.mesh.visible && !member.piece) lag=Math.max(lag,position.distanceToSquared(member.mesh.position));
      }
      pace*=THREE.MathUtils.clamp(1.25-Math.sqrt(lag)*.087,.53,1);
    }
    if (!keeping && (fish.reroute<=0 || fish.pause)) pace *= Math.min(1,distance*(piece ? 2.8 : 1.1));
    if (fish.pause) pace*=.29;
    if (!escaping) {
      // A fish slows right down to turn around and swims on at speed only once it faces its way.
      // Followers keep more speed through a turn so that they stay with the school.
      pace*=.42+.58*Math.max(0,heading.dot(turn));
      const braking=Math.sqrt(fish.cruise*4.4*Math.max(.022,Math.min(fish.clearance,fish.wall)-.10));
      pace=Math.min(pace,Math.max(pace*.42,braking));
    }
    pace*=1-(piece ? .27 : .46)*fish.passingRisk;
    // A swimming fish never quite stops: it keeps steerage way and slides past what is in its way.
    if (!fish.pause && !piece && !escaping) pace=Math.max(pace,fish.cruise*.26*(.55+day*.45));
    // Brushing against another body, a fish swims on briskly until it is clear; one closing on a
    // flake keeps its approach.
    if (time-fish.touching<.25 && !escaping && !piece) pace=Math.max(pace,fish.cruise*.7);
    fish.pace=THREE.MathUtils.damp(fish.pace,pace,pace<fish.pace ? 4.8 : 3.4,delta);

    const yawDelta=angleBetween(yawNow,-Math.atan2(tangent.z,tangent.x));
    fish.lead=THREE.MathUtils.clamp(-angleBetween(yawNow,-Math.atan2(turn.z,turn.x))*.42,-.38,.38);
    const turnStep=yawDelta*(1-Math.exp(-delta*(9+burst*5)));
    const bite=Math.sin(fish.bite*24)*.13*fish.bite/.36;
    // The body points along its path, nose up on a climb and down on a dive.
    const pitch=THREE.MathUtils.damp(pitchNow,THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(tangent.y,-1,1)),-MAX_PITCH,MAX_PITCH)+bite,7,delta);
    // The body banks into a turn in proportion to how fast it is turning.
    const roll=THREE.MathUtils.damp(rollNow,
      THREE.MathUtils.clamp(turnStep/Math.max(delta,1e-4)*.2,-.42,.42)+.044*Math.sin(time*2.5+fish.phase),5,delta);
    const stride=Math.min(distance+.04,fish.pace*delta);
    if (move(fish,tangent,stride,yawNow+turnStep,pitch,roll)) {
      fish.yielding=Math.max(0,fish.yielding-delta*.62);
      fish.sliding=0;
      fish.pivoting=0;
      return;
    }
    // Slide past whatever is in the way rather than stopping in front
    // of it, keeping to the way that worked last time so the slide never zigzags. A feeding fish
    // queues for its bite instead, and a fish still wedged after a second of sliding yields and
    // finds another way round.
    if (!escaping && !piece && stride>1e-4 && fish.sliding<1.1) {
      for (let i=-1; i<SLIDES.length; i++) {
        if (i===fish.slide) continue;
        const [yawOffset,pitchOffset]=SLIDES[i<0 ? fish.slide : i] ?? SLIDES[0];
        dodge.copy(tangent).applyAxisAngle(UP,yawOffset*fish.passSide);
        dodge.y+=pitchOffset;
        dodge.normalize();
        // The glass, the bed or the surface may clip the slide: it must still carry the fish on its way.
        within(probe.copy(position).addScaledVector(dodge,stride),fish);
        offset.subVectors(probe,position);
        if (offset.dot(tangent)<offset.length()*.35) continue;
        if (!move(fish,dodge,stride,yawNow+turnStep,pitch,roll)) continue;
        fish.slide=i<0 ? fish.slide : i;
        fish.sliding+=delta;
        fish.pivoting=0;
        heading.lerp(dodge,1-Math.exp(-delta*3)).normalize();
        fish.yielding=Math.max(0,fish.yielding-delta*.3);
        return;
      }
    }

    // Close up against the scenery a fish turns on the spot towards its way out, which keeps it
    // moving. One that cannot turn, or has been turning for half a second, swims on through
    // whatever holds it and keeps going for a moment until it is clear: it never stops.
    fish.yielding+=delta;
    fish.pivoting+=delta;
    if (piece && fish.yielding>.62) {
      releaseFood(fish,true);
      fish.seek=1+(fish.index%4)*.17;
    }
    if (time>=fish.ghostUntil && fish.pivoting<.3 && move(fish,tangent,0,yawNow+turnStep,pitch,roll)) {
      fish.pace=THREE.MathUtils.damp(fish.pace,fish.pace*.47,6.2,delta);
      choosePass(fish,turn);
      if (escaping && time>=fish.passUntil && fish.yielding>.38) {
        fish.escapeReady=false;
        fish.planAfter=time+.12;
      }
      return;
    }
    if (time>=fish.ghostUntil) fish.ghostUntil=time+.8;
    force(fish,tangent,Math.max(stride,fish.cruise*.3*delta),yawNow+turnStep,pitch,roll);
    fish.pace=Math.max(fish.pace,fish.cruise*.3);
    fish.yielding=0;
  }

  function force(fish, course, length, yaw, pitch, roll) {
    const {mesh}=fish;
    within(step.copy(mesh.position).addScaledVector(course,length),fish);
    if ((step.x-mesh.position.x)*course.x+(step.y-mesh.position.y)*course.y+(step.z-mesh.position.z)*course.z<0) step.copy(mesh.position);
    angles.set(roll,yaw,pitch);
    poseFishContact(fish.trial,step,angles);
    mesh.position.copy(step);
    mesh.rotation.copy(angles);
    const previous=fish.contact;
    fish.contact=fish.trial;
    fish.trial=previous;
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
      if (options.edgeExits) turnFromEdge(fish,delta);
      setTarget(fish,feeding,delta,day);
      beforeMove.copy(fish.mesh.position);
      const yawBefore=fish.mesh.rotation.y;
      advance(fish,delta,day);
      if (options.edgeExits) crossEdge(fish);
      const { mesh, piece }=fish;
      const stroke=mesh.userData.swimStroke;
      if (stroke) {
        const yawRate=angleBetween(yawBefore,mesh.rotation.y)/delta;
        const speed=mesh.position.distanceTo(beforeMove)/delta;
        const accel=Math.abs(speed-(fish.lastSpeed ?? speed))/delta;
        fish.lastSpeed=speed;
        // A fish beats its tail harder to speed up and to drive a turn, even while it slows down for it.
        const effort=Math.max(Math.min(1,speed/fish.cruise*.8+accel/(fish.cruise*3)),Math.min(.8,Math.abs(yawRate)*.3));
        const burst=time<fish.startleUntil ? fish.startleStrength : 0;
        stroke.y=THREE.MathUtils.damp(stroke.y,effort,4+burst*4,delta);
        // The tail beats faster the faster the fish swims, from a slow hover beat to a full stroke.
        const pacing=THREE.MathUtils.clamp(.48+.34*Math.min(1.2,speed/fish.cruise)+.3*stroke.y,.48,1.12);
        stroke.x=(stroke.x+delta*fish.species.speed*(3.9+day*2.2)*pacing*(1+.55*burst))%TAU;
        // The flexible body curves into a turn, head and tail both towards the inside, and
        // straightens again as the turn eases off.
        if (stroke.isVector3 || stroke.isVector4) stroke.z=THREE.MathUtils.damp(stroke.z,
          THREE.MathUtils.clamp(-yawRate*.16,-.42,.42),6,delta);
        // The head swings towards where the fish means to go before the body has turned.
        if (stroke.isVector4) stroke.w=THREE.MathUtils.damp(stroke.w,fish.lead ?? 0,5,delta);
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

  // The nearer a fish swims to a side of the view, the likelier it is to turn back towards the middle,
  // so fish do not collect along the edges. A fish already set on leaving the view carries on.
  function turnFromEdge(fish, delta) {
    if (fish.leader || fish.piece || fish.behaviour.patrol || (fish.exit && !fish.exit.returning) || time<fish.escapeUntil) return;
    const position=fish.mesh.position, width=visibleWidth(position.z);
    const off=across(position.x,position.z), side=Math.sign(off) || 1, near=Math.abs(off)/width;
    if (near<.45 || fish.outside || fish.heading.x*side<.1) return;
    if (fish.random()>=EDGE_TURN*THREE.MathUtils.smoothstep(near,.45,.92)*delta) return;
    for (let attempt=0; attempt<LANES.length; attempt++) {
      chooseGoal(fish);
      if (across(fish.goal.x,fish.goal.z)*side<visibleWidth(fish.goal.z)*.15) return;
    }
    fish.goal.x=viewCentre(fish.goal.z)-side*Math.abs(across(fish.goal.x,fish.goal.z))*.5;
    within(fish.goal,fish);
  }

  // Out of view at a side, a fish turns around unseen or comes back in from the opposite side with the
  // same heading; a school follows its leader round. In view it never jumps.
  function crossEdge(fish) {
    const position=fish.mesh.position, width=visibleWidth(position.z), off=across(position.x,position.z), side=Math.sign(off) || 1;
    fish.outside=Math.abs(off)>Math.max(.35,width*.99-fish.radius*.46)+.01;
    const exit=fish.exit;
    if (exit?.returning && !fish.outside) fish.exit=null;
    else if (exit && !exit.returning && time-exit.since>20) exit.returning=true;
    if (fish.wrapFrom && time-fish.wrapSince>8) fish.wrapFrom=0;
    if (Math.abs(off)-fish.contact.radius-.3<=width) {
      fish.hiddenSince=-1;
      return;
    }
    if (fish.hiddenSince<0) fish.hiddenSince=time;
    else if (time-fish.hiddenSince>(fish.heading.x*side<-.5 ? 3.5 : 1.5)) {
      // Never linger out of view: turn straight back in.
      recall(fish,side);
      return;
    }
    if (fish.heading.x*side<=0) {
      // Already turning back in out of view.
      if (exit && !exit.returning) nextGoal(fish);
      return;
    }
    if (exit && !exit.returning && exit.wrap && wrapAcross(fish)) {
      exit.since=time;
      for (const member of fish.followers) {
        if (!member.mesh.visible) continue;
        member.wrapFrom=side;
        member.wrapSince=time;
      }
      nextGoal(fish);
      return;
    }
    if (fish.wrapFrom===side && wrapAcross(fish)) {
      fish.wrapFrom=0;
      return;
    }
    if (!reverse(fish)) return;
    if (fish.wrapFrom===side) fish.wrapFrom=0;
    if (exit && !exit.returning) {
      exit.since=time;
      nextGoal(fish);
    }
  }

  function recall(fish, side) {
    const {heading}=fish;
    probe.set(-side,0,fish.mesh.position.z>5.5 ? -.7 : heading.z*.4).normalize();
    if (!move(fish,probe,0,-Math.atan2(probe.z,probe.x),0,0)) force(fish,probe,fish.cruise*.05,-Math.atan2(probe.z,probe.x),0,0);
    heading.copy(probe);
    fish.avoidance.copy(probe);
    fish.turnSpeed=0;
    fish.wrapFrom=0;
    fish.pause=0;
    fish.escapeUntil=Math.min(fish.escapeUntil,time);
    fish.hiddenSince=time;
    if (!fish.leader) nextGoal(fish);
  }

  function reverse(fish) {
    const {mesh,heading}=fish;
    probe.set(-heading.x,0,heading.z);
    if (probe.lengthSq()<1e-6) probe.set(-Math.sign(across(mesh.position.x,mesh.position.z)),0,0);
    probe.normalize();
    if (!move(fish,probe,0,-Math.atan2(probe.z,probe.x),0,0)) return false;
    heading.copy(probe);
    fish.avoidance.copy(probe);
    fish.turnSpeed=0;
    fish.passing=null;
    fish.pace*=.7;
    const stroke=mesh.userData.swimStroke;
    if (stroke?.isVector3 || stroke?.isVector4) stroke.z=0;
    if (stroke?.isVector4) stroke.w=0;
    return true;
  }

  function wrapAcross(fish) {
    const {mesh}=fish, position=mesh.position;
    for (const lift of [0,.5,-.5,1,-1]) {
      // Mirrored about the middle of the view, the same distance out of sight on the other side.
      step.set(2*viewCentre(position.z)-position.x,position.y+lift,position.z);
      step.y=THREE.MathUtils.clamp(step.y,floorAt(step.x,step.z)+fish.height,waterline-fish.height*.79);
      poseFishContact(fish.trial,step,mesh.rotation);
      if (!free(step,step,fish) || !clearContact(fish.trial,fish.trial.center)) continue;
      offset.subVectors(step,position);
      position.copy(step);
      const previous=fish.contact;
      fish.contact=fish.trial;
      fish.trial=previous;
      fish.previousCenter.add(offset);
      fish.checkpoint.add(offset);
      beforeMove.add(offset);
      fish.reroute=0;
      fish.passUntil=0;
      fish.passing=null;
      fish.escapeUntil=Math.min(fish.escapeUntil,time);
      return true;
    }
    return false;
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

  // A splash at the surface scares the nearest fish for a moment; a turtle pushing past
  // makes the fish in its way dart aside more gently.
  function startle(x, y, z, radius = 3.4, force = 1) {
    for (const fish of actors) {
      if (!fish.mesh.visible) continue;
      const distance=fish.mesh.position.distanceTo(probe.set(x,y,z));
      if (distance>radius) continue;
      const strength=(1-distance/radius)*force;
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
