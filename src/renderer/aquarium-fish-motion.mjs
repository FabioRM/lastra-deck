import * as THREE from '../../node_modules/three/build/three.module.js';
import { floorAt } from './aquarium-habitat.mjs';
import { fishContact, fishContactsOverlap, poseFishContact } from './aquarium-fish-contact.mjs';

import { advanceSubsteps, limitedTurn, easedSpeed, declaredRest, chooseAhead } from './motion-contract.mjs';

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
  // A discus leans its tall disc into a turn more than most.
  discus:    { spacing:1.77, level:.47, turn:1.8, surge:.16, lean:2.2 },
  cory:      { spacing:.91, level:.14, turn:3.2, surge:.45, bed:.18 },
  regal:     { spacing:1.68, level:.55, turn:2.1, surge:.19 },
  // A mandarin hops along the bed in small darts driven by its pectoral fins, about one a second.
  mandarin:  { spacing:0, level:.12, turn:3.6, surge:.36, bed:.37, coast:.46, dart:1.15 },
  // A shrimp goby keeps low over the bed, close to the burrow it shares with a pistol shrimp.
  goby:      { spacing:0, level:.1, turn:3.4, surge:.3, bed:.06, coast:.5 },
  gramma:    { spacing:0, level:.32, turn:3.9, surge:.42, patrol:4, coast:.40 },
  flame:     { spacing:0, level:.36, turn:3.4, surge:.40, patrol:3 },
  butterfly: { spacing:1.38, level:.43, turn:2.9, surge:.24, patrol:3 },
  // Moorish idols keep in pairs.
  moorish:   { spacing:1.8, level:.57, turn:2.0, surge:.17, pair:true },
  guppy:     { spacing:1.01, level:.70, turn:3.2, surge:.34 },
  betta:     { spacing:0, level:.66, turn:2.0, surge:.36, patrol:4, coast:.47 },
  // Rummy noses school in mid water and turn as one body.
  rummy:     { spacing:.65, level:.5, turn:4.7, surge:.36, sync:1 },
  goldfish:  { spacing:1.49, level:.52, turn:2.2, surge:.19 },
  angel:     { spacing:1.52, level:.53, turn:1.9, surge:.16, patrol:3, coast:.38 },
  koi:       { spacing:2.05, level:.67, turn:1.7, surge:.22 },
  ray:       { spacing:2.4, level:.15, turn:1.47, surge:.14, bed:.42 },
};

// Who does what beyond swimming about: grazers nibble at rocks and corals, some fish rise to the surface,
// shy ones shelter at night, the scorpionfish lies in wait. Each stay is declared and lasts a few seconds.
const GRAZERS = new Set(['tang','yellowTang','regal','flame','angel','butterfly','goldfish','koi','moorish']);
const SURFACERS = new Set(['koi','betta','cory','goldfish','guppy']);
const SHY = new Set(['cardinal','gramma','mandarin','flame','rockfish','discus']);
const PREDATORS = new Set(['rockfish']);
const STAYS = { graze:1.9, clean:2.6, surface:.9, rest:4.2, shelter:5, anemone:12, sleep:16, bury:6.5, burrow:16,
  plankton:6.5, shade:8, urchin:5.5, perch:6.5, overhang:5.5,
  // Stays along a way (a vault, the inside of the wreck, the stems of a plant bed) end with the way.
  vault:40, crevice:40, stems:40,
  // A beak poked into a crevice, a betta displaying to another male, a guppy dancing for a female.
  probe:3.4, display:2.8, court:3.2 };
// Where a clownfish comes to its anemone from before sinking in among the tentacles: how high over its
// place there, and how far in front of it, towards the view, the nearest first.
const APPROACHES = [[1.3,0],[1.3,.8],[1.4,1.6],[1.9,.6],[1.9,0],[2.4,1.4],[2.6,0],[1.2,2.4],[3,.8]];
// The places a clownfish tries in its anemone's crown, across (towards its own side) and in depth
// from the middle, back and to the side first. Its mate keeps 0.7 away, so a pair sits on a diagonal,
// one a little behind the other.
const NESTS = [[.32,-.35],[.32,0],[.3,.3],[.4,.45],[.5,.15],[.15,.5],[.55,.6],[.5,-.2]];
// Surgeonfish graze together, whatever their species: a school's followers take places along the
// same rock as their leader, and another surgeonfish nearby joins them there.
const SURGEONS = new Set(['tang','yellowTang']);
// The stays a whole school shares: each follower leaves the formation for a place of its own around the
// leader's, then closes up again when the leader moves on.
const SQUAD_STAYS = new Set(['graze','plankton','urchin','crevice','stems','overhang','probe']);
// The big swimmers a shoal of sardines opens around like a fountain, closing again behind them.
const FOUNTAIN_SHOALS = new Set(['sardine']);
// Fish that spend much of the day at their haunts (a coral head, the roots, a rock to graze) and look
// for them on the way between waypoints, not only on arriving at one. Clownfish spend theirs in their anemone,
// a shrimp goby at the mouth of its burrow.
const HAUNTERS = new Set(['anthias','tetra','tang','yellowTang','cardinal','rockfish','regal','gramma','flame','angel','clown','blackClown','goby']);
// Species with haunts of their own kind: an urchin, the kelp bed, an overhang, a vault, the wreck, plant stems.
const OWN_HAUNTS = new Set(['cardinal','rockfish','regal','gramma','flame','angel']);

export function makeFishMotion(width, landmarks, food, options = {}) {
  const { visibleWidth = z=>width*(1-z/17.5), viewCentre = () => 0, waterline = 7.25, obstacles, visitors = [], swimmingContacts,
    cleaners = [], anemones = [], shelters = [], puff, surface: touchSurface, current = 0, burrows = [] } = options;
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
  let time = 0, daylight = 1, lastDay, morningUntil = -1;
  const preferred = new THREE.Vector3();
  const interestPoint = new THREE.Vector3();
  const above = new THREE.Vector3(), bigCourse = new THREE.Vector3(), bigOffset = new THREE.Vector3(), opening = new THREE.Vector3();
  const shelterFrom = new THREE.Vector3(), probeFrom = new THREE.Vector3(), probeTo = new THREE.Vector3();
  const local = new THREE.Vector3();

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
    // Resting on the bed, a fish lies as low as its fins reach, not where a swimming one keeps clear;
    // getting up, that floor rises under it over a moment instead of lifting it at once.
    const lowest = fish.lowest ?? fish.height;
    out.y = THREE.MathUtils.clamp(out.y,floorAt(out.x,out.z)+lowest,waterline-fish.height*.79);
    return out;
  }

  // The current carries every swimmer a little downstream, small fish more than large ones, where the
  // water is clear; a fish holding station against it shows it only as a slight sideways drift.
  function drift(fish, delta) {
    if (!current) return;
    // Never into another fish: close to one it holds its place against the current.
    const here=fish.mesh.position;
    for (const other of actors) {
      if (other!==fish && other.mesh.visible && here.distanceToSquared(other.mesh.position)<(fish.radius+other.radius+.4)**2) return;
    }
    const push=current*delta*.025/(1+fish.radius*.8);
    step.copy(here); step.x+=push;
    within(step,fish);
    if (free(fish.mesh.position,step,fish)) fish.mesh.position.copy(step);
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
      : waterline*(fish.behaviour.level + .20*Math.sin(index*2.28+fish.phase) + (time<morningUntil ? .1 : 0));
    return within(out.set(side*visibleWidth(z),height,z + fish.depthOffset),fish);
  }

  function positionNearHome(out, fish, visit) {
    // Clownfish keep to the open water in front of their anemone and at their own height: rocks and
    // coral often stand behind and beside it, and a point among them, lifted clear, would take the fish
    // up to the surface and off behind the rocks, from where it cannot find its way back in. Of the
    // next few points round the anemone it takes the first that is clear where it is.
    const tries = fish.anemone ? 6 : 1;
    for (let next=0; next<=tries; next++) {
      const angle = fish.phase + (visit+next%tries)*2.11;
      const span = fish.home.size + 1.8;
      const z = fish.anemone ? fish.home.z + .6 + (.5+.5*Math.sin(angle))*span
        : fish.home.z + fish.home.size*.93 + Math.sin(angle)*span;
      // A home by a side of the view is patrolled on its side towards the middle, in full sight, not
      // half out of view at the edge.
      const middle = viewCentre(z), reach = visibleWidth(z)*PATROL_REACH;
      const x = THREE.MathUtils.clamp(fish.home.x + Math.cos(angle)*span, middle-reach, middle+reach);
      within(out.set(x, waterline*(fish.behaviour.level + .14*Math.sin(angle*.61)), z),fish);
      if (next===tries || free(out,out,fish)) break;
    }
    return out;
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
    if (interest(fish)) return;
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

  function nearestTo(list, position) {
    let best, distance=Infinity;
    for (const entry of list) {
      const point=entry.position ?? entry;
      const value=point.distanceToSquared(position);
      if (value<distance) { distance=value; best=point; }
    }
    return best;
  }

  // How many pairs of clownfish, of either species, have taken an anemone so far.
  let anemoneClaims=0;
  // Points in order of how well they are seen: the nearest the middle of the view first.
  function inSight(points) {
    const aside=point=>Math.abs(across(point.x,point.z))/visibleWidth(point.z);
    return [...points].sort((a,b)=>aside(a)-aside(b));
  }

  // Just above whatever lies under a point: the top of a rock or a coral, or the bed.
  function surfaceBelow(x, z, fish) {
    const floor=floorAt(x,z)+fish.height+.3;
    for (let y=Math.min(waterline-1,floor+3.6); y>floor; y-=.2) {
      if (!free(interestPoint.set(x,y-.2,z),interestPoint,fish)) return y+.15;
    }
    return floor;
  }

  // A free spot low down and tucked in close against the scenery round a point (roots, a rock, coral),
  // on its side away from the light, where it casts its shade: the nearest free place along a few
  // bearings towards the back and the right.
  function tuckedNear(out, fish, spot, seed) {
    for (let i=0; i<5; i++) {
      const angle=-.25-1.3*((seed+i*.618034)%1);
      for (let r=spot.size*.45; r<spot.size+2.6; r+=.3) {
        const x=spot.x+Math.cos(angle)*r, z=spot.z+Math.sin(angle)*r*.8;
        within(out.set(x,floorAt(x,z)+fish.height+.55+.45*((seed*3+i*.37)%1),z),fish);
        if (Math.abs(out.x-x)<.01 && free(out,out,fish)) return true;
      }
    }
    return false;
  }

  // Whether scenery stands over a point within a short reach: a ledge, driftwood, the vault of an arch.
  function covered(point, fish, reach) {
    if (!obstacles) return false;
    for (let lift=fish.height+.08; lift<reach; lift+=.26) {
      if (!obstacles.clear(above.set(point.x,point.y+lift,point.z),above,.06,.06)) return true;
    }
    return false;
  }

  // A free spot under the scenery near a point.
  function coverNear(out, fish, x0, z0, span, seed) {
    for (let i=0; i<16; i++) {
      const angle=seed*5.1+i*2.39996, r=span*(.2+.8*((i*.618034+seed)%1));
      const x=x0+Math.cos(angle)*r, z=z0+Math.sin(angle)*r*.8+span*.15;
      const floor=floorAt(x,z)+fish.height+.05;
      for (let y=floor; y<Math.min(waterline-1.2,floor+3.4); y+=.3) {
        within(out.set(x,y,z),fish);
        if (Math.abs(out.x-x)<.01 && roofed(out,fish)) return true;
      }
    }
    return false;
  }

  // The decorations of a kind nearest a point first.
  function decorationsNear(position, kinds) {
    return shelters.filter(node=>kinds.includes(node.userData?.decoration))
      .sort((a,b)=>a.position.distanceToSquared(position)-b.position.distanceToSquared(position));
  }

  // A free spot right under the vault of an arch, which is too narrow a place to come upon by chance.
  function underArch(out, fish, arch, seed) {
    arch.updateMatrixWorld();
    // From the middle of the span outwards, on the side the seed picks first.
    const side=seed<.5 ? 1 : -1;
    for (let i=0; i<7; i++) {
      const x=side*(i%2 ? -1 : 1)*Math.ceil(i/2)*.35;
      for (let y=2.2; y>.5; y-=.2) {
        within(arch.localToWorld(out.set(x,y,-.18)),fish);
        if (roofed(out,fish)) return true;
      }
    }
    return false;
  }

  // Whether a fish holding side on to the view has room at a point under an overhang. A large fish may
  // fit there with its body, though not with the margin a swimming fish keeps for the beat of its tail
  // and a turn of its whole body: then it holds there from a free spot nearby, towards the view, which
  // it swims to first (shelterFrom).
  function roofed(point, fish) {
    if (!obstacles) return false;
    const [length,height,thick]=fish.contact.half;
    if (free(point,point,fish)) {
      if (!covered(point,fish,2.2)) return false;
      shelterFrom.copy(point);
      return true;
    }
    if (!obstacles.clear(point,point,length,height,thick+.1)) return false;
    for (let lift=height+.08, open=true; lift<height+1.9 && open; lift+=.26) {
      open=obstacles.clear(above.set(point.x,point.y+lift,point.z),above,.06,.06);
      if (open) continue;
      for (let out=.3; out<4.2; out+=.3) {
        within(shelterFrom.set(point.x,point.y,point.z+out),fish);
        if (free(shelterFrom,shelterFrom,fish)) return true;
      }
    }
    return false;
  }

  // Shelter under an overhang: the vault of an arch, the wreck's side, ruins or driftwood, a ledge of
  // rock or a plate of coral, the nearest first.
  function roofNear(out, fish, seed) {
    const position=fish.mesh.position;
    for (const node of decorationsNear(position,['arch','wreck','ruins','driftwood']).slice(0,2)) {
      if (node.userData.decoration==='arch' ? underArch(out,fish,node,seed)
        : coverNear(out,fish,node.position.x,node.position.z,2.6*node.scale.x,seed)) return true;
    }
    const spot=nearLandmark(fish,seed);
    return Boolean(spot) && coverNear(out,fish,spot.x,spot.z,spot.size+1.2,seed);
  }

  // A crevice in the side of a rock or coral head for a butterflyfish's beak: along a level line from
  // one side towards the middle of the rock, the first scenery met. The fish comes to a free spot short
  // of it, then holds with its nose at the rock, side on to the view, and pokes in.
  function crevice(out, fish, spot, seed) {
    if (!obstacles || !spot) return null;
    const [length]=fish.contact.half;
    for (const side of seed<.5 ? [1,-1] : [-1,1]) {
      for (const lift of [.6,1,1.4]) {
        const z=spot.z+spot.size*.25, y=floorAt(spot.x,z)+fish.height+lift;
        probeFrom.set(spot.x+side*(spot.size+3.5),y,z);
        probeTo.set(spot.x,y,z);
        const reach=obstacles.clearance(probeFrom,probeTo,.05,.05);
        if (!Number.isFinite(reach) || reach<.5) continue;
        const face=new THREE.Vector3(-side,0,0);
        const inner=probeFrom.clone().addScaledVector(face,reach-length-fish.contact.shift-.1);
        within(out.copy(inner).addScaledVector(face,-(fish.radius-length+.3)),fish);
        if (!free(out,out,fish)) continue;
        return { inner, face, tilt:-.12, bites:2.4, hover:.06, poke:.12, reach:1.2, keep:true };
      }
    }
    return null;
  }

  // The nearest urchin in sight, among the animals that share the tank.
  function nearestUrchin(position) {
    let best=null, nearest=14*14;
    for (const other of visitors) {
      if (other.id!=='urchin' || !other.node.visible) continue;
      const distance=other.node.position.distanceToSquared(position);
      if (distance<nearest) { nearest=distance; best=other; }
    }
    return best;
  }

  // How far below its middle a body's box reaches past the fish's real underside: the box is as deep
  // below as the dorsal fin is tall above, so under the belly it holds a margin the body does not fill.
  const underside=fish=>Math.max(0,fish.contact.half[1]-fish.keel-.03);

  // Whether a clownfish's body, from its real underside up, is clear of the scenery at a point: nestled in
  // its anemone it sinks among the tentacles, where its box alone would rest on the anemone's foot.
  function nestledClear(fish, centre, bounds, slack) {
    if (!obstacles) return true;
    above.copy(centre).setY(centre.y+slack*.5);
    return obstacles.clear(above,above,bounds.x,Math.max(.05,bounds.y-slack*.5),bounds.z);
  }

  // A place for a clownfish among the tentacles of its anemone, on one side of the crown so a pair keeps
  // apart (clear of the place its mate took, if any), and a free spot over it that the fish swims to
  // first (out). An anemone often grows against a rock, which leaves room only in part of its crown:
  // of a few places on the fish's side, the one where it sinks in deepest. The fish holds side on to
  // the view, rubbing to and fro; the place leaves room for that and for its gentle rise and fall.
  function nestle(out, fish, anemone, side, mate) {
    const [length,height,thick]=fish.contact.half, slack=underside(fish);
    const room=local.set(length+Math.abs(fish.contact.shift)+.24,height+.04,thick+.13);
    const inner=new THREE.Vector3(anemone.x+side*NESTS[0][0],anemone.y+.75,anemone.z+NESTS[0][1]);
    let lowest=obstacles ? Infinity : inner.y;
    for (const [dx,dz] of obstacles ? NESTS : []) {
      const x=anemone.x+side*dx, z=anemone.z+dz;
      if (mate && Math.hypot(x-mate.x,z-mate.z)<.7) continue;
      for (let y=anemone.y+.3; y<Math.min(lowest,anemone.y+2.4); y+=.04) {
        within(probe.set(x,y,z),fish);
        if (Math.abs(probe.x-x)>.01 || Math.abs(probe.z-z)>.01) break;
        if (!nestledClear(fish,probe,room,slack)) continue;
        if (probe.y<lowest) { lowest=probe.y; inner.copy(probe); }
        break;
      }
    }
    if (lowest===Infinity) return null;
    inner.y+=.08;
    within(inner,fish);
    // Over the crown or a little in front of it, high enough to come to on a gentle slope, as a fish
    // swimming steeply down on a point by the bed overshoots it. Rocks and coral often stand behind and
    // beside an anemone, and a fish steering round them to a point hemmed in among them only swims off on
    // a detour: the point is open to the water in front and to one side. From there the fish sinks in.
    let open=false;
    for (let i=0; i<APPROACHES.length && !open; i++) {
      const [lift,ahead]=APPROACHES[i];
      within(out.set(inner.x,inner.y+lift,inner.z+ahead),fish);
      open=free(out,out,fish) && free(out,probe.copy(out).setZ(out.z+3),fish)
        && (free(out,probe.copy(out).setX(out.x+3),fish) || free(out,probe.copy(out).setX(out.x-3),fish))
        && (!obstacles || obstacles.clear(out,inner,room.x,room.y*.5,room.z));
    }
    if (!open) return null;
    // A way in through the open water in front, for a fish that has no clear way straight to the point:
    // the fish's own way round the scenery would take it off on a detour behind the rocks.
    let door=null;
    for (const ahead of [2.6,1.8,3.4]) {
      within(probe.set(out.x,out.y+.3,out.z+ahead),fish);
      if (free(probe,probe,fish) && free(probe,out,fish)) { door=probe.clone(); break; }
    }
    // Nestled, the body is checked from its real underside up, and only within the crown.
    const through=(point, pose) => Math.hypot(point.x-anemone.x,point.z-anemone.z)<1
      && nestledClear(fish,pose.center,pose.bounds,slack);
    return { inner, through, door, face:'along', hover:.16, rub:.18, rise:true, settle:true, reach:2.2, keep:true, anemone, side };
  }

  // Whether a fish held side on along a direction, its nose up by a tilt, is clear of the scenery with its
  // real outline rather than its box: the middle of the body from its belly to the top of its back, and
  // from nose to tail a band about half as tall, in a box for each half so the tilt lifts the nose and
  // lowers the tail. The box a fish swims with is as tall at the nose and tail as at the back, and as deep
  // under the belly as the dorsal fin is tall, which leaves a tall fish no room under a vault.
  function outlineClear(fish, centre, along, tilt, margin = 0) {
    if (!obstacles) return true;
    const [length,height,thick]=fish.contact.half, sin=Math.sin(tilt), cos=Math.cos(tilt);
    const sx=Math.abs(along.x), sz=Math.abs(along.z), depth=thick+margin;
    const rise=.15*length*sin;
    above.set(centre.x,centre.y+(height-fish.keel)*.5+rise,centre.z);
    if (!obstacles.clear(above,above,sx*(.3*length+margin)+sz*depth,(height+fish.keel)*.5+rise+margin,sz*(.3*length+margin)+sx*depth)) return false;
    for (const end of [1,-1]) {
      const reach=length*.5*cos+.45*height*sin+.04+margin;
      above.copy(centre).addScaledVector(along,end*length*.5*cos);
      above.y+=end*length*.5*sin;
      if (!obstacles.clear(above,above,sx*reach+sz*depth,.45*height*cos+length*.5*sin+margin,sz*reach+sx*depth)) return false;
    }
    return true;
  }

  // Low under the vault of an arch, side on along its span, nose up to browse its underside: a regal
  // angelfish is too tall a fish for the room a swimming body keeps, but its real outline fits there. It
  // comes to a free point in front of the arch and glides in, and out again as the stay ends; near the
  // arch it is checked with its outline.
  function underVault(out, fish, seed) {
    const [arch]=decorationsNear(fish.mesh.position,['arch']);
    if (!arch || !obstacles || arch.position.distanceTo(fish.mesh.position)>16) return null;
    arch.updateMatrixWorld();
    const tilt=.2, side=seed<.5 ? 1 : -1;
    const span=new THREE.Vector3(1,0,0).transformDirection(arch.matrixWorld).setY(0).normalize();
    const facing=new THREE.Vector3(0,0,1).transformDirection(arch.matrixWorld).setY(0).normalize();
    // In front is the side towards the view.
    if (facing.z<0) facing.negate();
    const face=span.clone().multiplyScalar(side);
    // Places under the vault, the lowest first, each with stone close over the fish's back.
    const places=[];
    for (const along of [0,.3,-.3,.6,-.6]) {
      arch.localToWorld(probe.set(0,0,-.18)).addScaledVector(span,along);
      const {x,z}=probe, floor=floorAt(x,z)+fish.keel+.05;
      for (let y=floor; y<floor+2; y+=.05) {
        if (!outlineClear(fish,probe.set(x,y,z),face,tilt,.06)) continue;
        above.set(x,y+fish.contact.half[1]+.1,z);
        if (!obstacles.clear(above,probeFrom.copy(above).setY(above.y+1.6),.06,.06)) places.push(new THREE.Vector3(x,y+.05,z));
        break;
      }
    }
    places.sort((a,b)=>a.y-b.y);
    // In front of the arch, as low as a swimming fish comes and open to the water, with a way from there
    // to the place that the fish's outline clears.
    let inner=null;
    for (const place of places) for (const ahead of [2.4,3,3.6,4.2,1.8]) for (const lift of [0,.3,.6]) {
      if (inner) break;
      within(out.copy(place).addScaledVector(facing,ahead).setY(place.y+lift),fish);
      out.y+=lift;
      let open=free(out,out,fish);
      for (let k=1; k<12 && open; k++) open=outlineClear(fish,probeTo.lerpVectors(out,place,k/12),face,tilt,.06);
      if (open) inner=place;
    }
    if (!inner) return null;
    // A fish holding station drifts a little downstream of where it holds (see hoverTarget): it holds a
    // little upstream, so it drifts along the way found clear.
    inner.x+=current*.12;
    out.x+=current*.12;
    // From the point in front all the way in, the fish is checked with its outline.
    const near=new THREE.Vector3(), way=out.distanceTo(inner)+1.5;
    const through=(point, pose) => {
      arch.worldToLocal(near.copy(point));
      if (Math.abs(near.x)*arch.scale.x>3.2 || Math.abs(near.z)*arch.scale.z>way) return false;
      // Along the body as it is turned and tipped.
      const axis=pose.axes[0];
      probeTo.set(axis.x,0,axis.z);
      if (probeTo.lengthSq()<1e-6) probeTo.copy(span);
      return outlineClear(fish,point,probeTo.normalize(),Math.asin(THREE.MathUtils.clamp(axis.y,-1,1)));
    };
    // It drifts in and out along the vault and only a little across it, as far as the margin it was
    // found with, and stays a while: the way in and out takes a few seconds.
    return { kind:'overhang', inner, through, face, tilt, bites:1.1, hover:.2, deep:true, rise:true, settle:true,
      reach:2.2, keep:true, long:1.6 };
  }

  // A clear patch of bed among the kelp by a rock, where the scorpionfish can lie on its fins: kelp grows
  // in front of the rocks on their side towards the middle of the tank.
  function perchNear(out, fish, spot, seed) {
    if (!spot) return false;
    const inward=spot.x>viewCentre(spot.z) ? -1 : 1, {position}=fish.mesh;
    for (let i=0; i<18; i++) {
      // By the rock first; a large fish finds room there less often, then on the bed ahead of it, where
      // the kelp also grows.
      const angle=seed*6.28+i*2.39996, r=1.5+3.5*((seed*7+i*.618034)%1);
      const x=i<8 ? spot.x+inward*(spot.size*.6+.9+2.4*((seed*3+i*.37)%1)) : position.x+fish.heading.x*2+Math.cos(angle)*r;
      const z=i<8 ? spot.z+.3+2.8*((seed*5+i*.61)%1) : position.z+fish.heading.z*2+Math.sin(angle)*r*.7;
      const low=floorAt(x,z)+fish.keel*.92;
      within(out.set(x,floorAt(x,z)+fish.height,z),fish);
      if (Math.abs(out.x-x)>.01 || !free(out,out,fish)) continue;
      // Room for the body down on the bed as well.
      if (!obstacles || obstacles.clear(above.set(x,low,z),above,fish.contact.half[0],Math.max(.05,fish.keel*.6),fish.contact.half[2])) return true;
    }
    return false;
  }

  // Along the vault of an arch, or else between two spots under the same overhang: a royal gramma
  // swims there belly to the roof, upside down.
  function vaultRoute(fish, seed) {
    const [arch]=decorationsNear(fish.mesh.position,['arch']);
    const route=[];
    if (arch) {
      arch.updateMatrixWorld();
      const scale=arch.scale.x, clear=(fish.height+.12)/scale;
      for (let i=0; i<5; i++) {
        const angle=THREE.MathUtils.degToRad(seed<.3 ? 118-i*14 : 62+i*14);
        for (let drop=0; drop<6; drop++) {
          const point=arch.localToWorld(new THREE.Vector3(Math.cos(angle)*(1.91-clear),.39+Math.sin(angle)*(2.07-clear)-drop*.15/scale,-.18));
          within(point,fish);
          if (!free(point,point,fish)) continue;
          route.push(point);
          break;
        }
      }
      if (route.length>=3) return route;
      route.length=0;
    }
    const first=new THREE.Vector3();
    if (!roofNear(first,fish,seed)) return null;
    if (shelterFrom.distanceToSquared(first)>1e-4) route.push(shelterFrom.clone());
    route.push(first.clone());
    // On along the roof, with room for the body held side on.
    const [length,height,thick]=fish.contact.half;
    for (const side of [1,-1]) {
      const next=first.clone().add(above.set(side*1.1,0,.2));
      within(next,fish);
      if (!obstacles || obstacles.clear(first,next,length,height,thick+.1)) {
        route.push(next);
        break;
      }
    }
    return route.length>1 ? route : null;
  }

  // In through the open top of the wreck's hull, along its inside and out again further along: the way
  // a flame angelfish goes in and out of its crevices. Inside the hull the fish passes the timbers.
  function wreckRoute(fish, seed) {
    const [wreck]=decorationsNear(fish.mesh.position,['wreck']);
    if (!wreck) return null;
    wreck.updateMatrixWorld();
    // Clear of the mast, its yard and the bow, either side of the middle.
    const [from,to]=seed<.27 ? [1.15,2.25] : seed<.55 ? [2.25,1.15] : seed<.78 ? [-1.85,-2.7] : [-2.7,-1.85];
    const route=[[from,2.95],[from,1.15],[to,1.15],[to,2.95]].map(([x,y])=>wreck.localToWorld(new THREE.Vector3(x,y,0)));
    for (const door of [route[0],route[3]]) {
      within(door,fish);
      if (!free(door,door,fish)) return null;
    }
    const inside=point=>{
      wreck.worldToLocal(local.copy(point));
      return Math.abs(local.x)<3.3 && local.y>.3 && local.y<3.4 && Math.abs(local.z)<1.5;
    };
    return { route, through:inside };
  }

  // Among the stems of the plants that grow at the back of a rock: a scalare hangs still between them,
  // then glides on to the next.
  function stemsRoute(fish, spot, seed) {
    if (!spot) return null;
    const side=seed<.5 ? 1 : -1, route=[];
    for (let k=0; k<3; k++) {
      const x=spot.x+side*(spot.size*.9+.6+k*.85), z=spot.z-.5-.3*k;
      const point=within(new THREE.Vector3(x,floorAt(x,z)+fish.height+1.1+.35*((k+seed*3)%1),z),fish);
      if (openPosition(point,fish) && (!route.length || free(route[route.length-1],point,fish))) route.push(point);
    }
    return route.length>1 ? route : null;
  }

  // Whether the tank offers a species a haunt of its own at all, so a fish with none does not roll for one.
  function hauntsHere(id) {
    if (!OWN_HAUNTS.has(id)) return false;
    if (id==='cardinal') return visitors.some(other=>other.id==='urchin');
    if (id==='flame') return shelters.some(node=>node.userData?.decoration==='wreck');
    if (id==='regal' || id==='gramma') return landmarks.length>0 || shelters.length>0;
    return landmarks.length>0;
  }

  // The haunts of a species of its own: an urchin, a patch of bed among the kelp, an overhang, a vault,
  // the wreck's hull, the plant stems.
  function haunt(fish, roll, night, p) {
    const id=fish.id;
    if (id==='cardinal') {
      // Banggai cardinals hover among an urchin's spines, and shelter there through the night.
      const urchin=nearestUrchin(fish.mesh.position);
      if (!urchin || roll>=(night ? .75 : .45)) return null;
      const lift=new THREE.Vector3(roll<.2 ? -.18 : .18,urchin.height*2+.3+fish.height*.4,.12);
      p.copy(urchin.node.position).add(lift);
      return { kind:'urchin', host:urchin, lift, face:'current', hover:.22, reach:1.2, keep:true, long:night ? 2.2 : 1 };
    }
    if (night) return null;
    if (id==='rockfish' && landmarks.length && roll<.45 && perchNear(p,fish,nearLandmark(fish,roll),roll)) {
      // The scorpionfish lies propped on its fins on the bed, then sets off with a push of its tail.
      return { kind:'perch', face:null, tilt:.1, hover:.2, low:true, kick:1, reach:1.2, keep:true };
    }
    if (id==='regal' && roll>=.32 && roll<.7) {
      // A regal angelfish browses the sponges under an overhang, looking up at them; it comes in from
      // a free spot nearby. Under the vault of an arch first, then under any overhang with room for it.
      // Where none has, it browses low by the flank of a rock, facing the rock side on to the view.
      const vault=underVault(p,fish,(roll-.32)/.38);
      if (vault) return vault;
      if (roofNear(p,fish,roll)) {
        const inner=p.clone();
        p.copy(shelterFrom);
        return { kind:'overhang', inner, face:'along', tilt:.32, bites:1.1, hover:.18, reach:1.2, keep:true };
      }
      const spot=nearLandmark(fish,roll);
      for (const side of roll<.5 ? [1,-1] : [-1,1]) {
        if (!spot) break;
        for (let out=spot.size*.6; out<spot.size*.6+4.5; out+=.3) {
          const x=spot.x+side*out, z=spot.z+spot.size*.25+(out%.9)*.6;
          within(p.set(x,floorAt(x,z)+fish.height+.1,z),fish);
          if (Math.abs(p.x-x)>.01 || !free(p,p,fish)) continue;
          // Held a little closer in than a swimming fish could come.
          const face=new THREE.Vector3(-side,0,0), inner=p.clone().addScaledVector(face,.5);
          return { kind:'overhang', inner, face, tilt:.32, bites:1.1, hover:.18, reach:1.2, keep:true };
        }
      }
      return null;
    }
    if (id==='gramma' && roll<.6) {
      const route=vaultRoute(fish,roll);
      if (route) p.copy(route[0]);
      return route && { kind:'vault', route, face:'route', invert:1, glide:.4, rest:.6, reach:1.2, keep:true };
    }
    if (id==='flame' && roll<.55) {
      const way=wreckRoute(fish,roll);
      if (way) p.copy(way.route[0]);
      return way && { kind:'crevice', ...way, face:'route', glide:.55, rest:.9, reach:1.2, keep:true };
    }
    if (id==='angel' && landmarks.length && roll>=.32 && roll<.72) {
      const route=stemsRoute(fish,nearLandmark(fish,roll),roll);
      if (route) p.copy(route[0]);
      return route && { kind:'stems', route, face:'route', tilt:-.14, glide:.3, rest:1.8, reach:1.2, keep:true };
    }
    return null;
  }

  // One of the three landmarks nearest a fish, so that a stay does not take it right across the tank.
  function nearLandmark(fish, roll, list = landmarks) {
    const near=[null,null,null], distance=[Infinity,Infinity,Infinity], {x,z}=fish.mesh.position;
    for (const spot of list) {
      const d=(spot.x-x)**2+(spot.z-z)**2;
      for (let i=0; i<3; i++) {
        if (d>=distance[i]) continue;
        near.splice(i,0,spot); distance.splice(i,0,d);
        near.length=3; distance.length=3;
        break;
      }
    }
    return near[Math.floor(roll*997)%Math.max(1,near.filter(Boolean).length)];
  }

  // Another surgeonfish, of any species, out of this fish's own school and grazing or on its way to.
  function grazingSurgeon(fish) {
    for (const other of actors) {
      if ((other.leader ?? other)===fish || !other.mesh.visible || !SURGEONS.has(other.id) || other.activity?.kind!=='graze') continue;
      return other;
    }
    return null;
  }

  // Now and then a fish goes somewhere for a reason: its anemone, a rock to graze, the cleaner shrimp,
  // the surface, or by night a shelter or a quiet spot low down near home.
  function interest(fish) {
    if (fish.leader || !fish.mesh.visible || fish.exit || time<fish.interestAfter) return false;
    const night=daylight<.3, id=fish.id, position=fish.mesh.position;
    const bottom=fish.behaviour.bed!==undefined;
    const clown=id==='clown' || id==='blackClown';
    // Nothing to do here: leave the fish's own dice alone.
    if (!(clown && anemones.length) && !(id==='goby' && burrows.length) && !night && !(GRAZERS.has(id) && landmarks.length) && !(cleaners.length && !bottom)
      && !SURFACERS.has(id) && id!=='ray' && !(id==='anthias' && landmarks.length) && !(id==='tetra' && landmarks.length)
      && !hauntsHere(id)) return false;
    const roll=fish.random();
    const p=interestPoint;
    let kind, extra;
    const mate=!night && SURGEONS.has(id) ? grazingSurgeon(fish) : null;
    const own=hauntsHere(id) ? haunt(fish,roll,night,p) : null;
    if (clown && anemones.length && (night || roll<.8)) {
      // Into the tentacles of its own anemone, by day to rub among them and by night to sleep there; its
      // mate, if it is there or on its way, keeps the other side.
      const anemone=fish.anemone ?? nearestTo(anemones,position);
      const partner=actors.find(other=>other!==fish && other.anemone===anemone && other.activity?.inner)?.activity;
      const nest=nestle(p,fish,anemone,partner ? -partner.side : fish.random()<.5 ? 1 : -1,partner?.inner);
      if (nest) {
        kind=night ? 'sleep' : 'anemone';
        extra=nest;
      }
    } else if (id==='goby' && burrows.length && (night || roll<.85)) {
      // Back to the mouth of its burrow, to keep watch there; by night it goes in (see hideAway).
      fish.burrow??=burrows[fish.index%burrows.length];
      extra=watchAt(p,fish);
      kind='burrow';
    } else if (id==='ray' && roll<.35) {
      // The ray settles on the sand and half buries itself.
      p.set(position.x+fish.heading.x*1.6,0,position.z+fish.heading.z*1.6);
      p.y=floorAt(p.x,p.z)+fish.height+fish.behaviour.bed;
      kind='bury';
    } else if (!night && id==='anthias' && landmarks.length && roll<.55) {
      // The anthias shoal hangs over a coral head in the current, picking at the plankton it brings.
      const spot=nearLandmark(fish,roll);
      const x=spot.x+((roll*31)%1-.5)*spot.size, z=spot.z+spot.size*.35+.3;
      p.set(x,surfaceBelow(x,z,fish)+1.1+.6*((roll*7)%1),z);
      kind='plankton';
      extra={ face:'current', tilt:.08, bites:.9, hover:.35, reach:1.3, keep:true };
    } else if (!night && id==='tetra' && landmarks.length && roll<.6) {
      // A neon shoal gathers close in the shade among the roots.
      const spot=nearLandmark(fish,roll);
      if (tuckedNear(p,fish,spot,roll)) {
        kind='shade';
        extra={ hover:.55, reach:1.4, keep:true };
      }
    } else if (own) {
      ({ kind }=own);
      extra=own;
    } else if (night && SHY.has(id) && shelters.length && roll<.6) {
      const shelter=nearestTo(shelters,position);
      p.set(shelter.x+(fish.random()-.5)*.8,0,shelter.z+.95);
      p.y=floorAt(p.x,p.z)+fish.height+(bottom ? fish.behaviour.bed : .35);
      kind='shelter';
    } else if (night && roll<.45) {
      p.set(fish.home.x+(fish.random()-.5)*2.4,0,fish.home.z+fish.home.size+.6);
      p.y=floorAt(p.x,p.z)+fish.height+(bottom ? fish.behaviour.bed : .55);
      kind='rest';
    } else if (!night && GRAZERS.has(id) && landmarks.length && (roll<.32 || (mate && roll<.75))) {
      // Algae grow on the rocks and on sunken wood alike.
      const spot=nearLandmark(fish,fish.random(),grazingSpots()), across=fish.random();
      // Where something grows: the corals and algae on top of the rock, or the seaweed that grows at its
      // foot in front of it, on its side towards the middle of the tank.
      const inward=spot.x>viewCentre(spot.z) ? -1 : 1;
      let x=roll<.5 ? spot.x+(across-.5)*Math.max(.4,spot.size*.9) : spot.x+inward*(.4+1.7*across);
      let z=roll<.5 ? spot.z+spot.size*.3 : spot.z+.3+2.2*((roll*13)%1);
      // A surgeonfish joins another already grazing, a body length or so along the same rock.
      if (mate) {
        const side=mate.mesh.position.x<position.x ? 1 : -1;
        x=mate.activity.point.x+side*(mate.radius+fish.radius)*.9;
        z=mate.activity.point.z+(roll-.5)*.6;
      }
      p.set(x,surfaceBelow(x,z,fish),z);
      kind='graze';
      // A grazer faces along the rock, side on, head down to the algae.
      extra={ face:'along', tilt:-.36, bites:1.3, reach:1.25, keep:true };
      // A butterflyfish pokes its long beak into a crevice in the side of the rock or coral instead.
      const poke=id==='butterfly' ? crevice(p,fish,spot,roll) : null;
      if (poke) {
        kind='probe';
        extra=poke;
      }
    } else if (!night && cleaners.length && !bottom && roll>=.32 && roll<.46) {
      const cleaner=nearestTo(cleaners,position);
      p.set(cleaner.x+.1,cleaner.y+.55+fish.height,cleaner.z+.45);
      kind='clean';
    } else if (!night && SURFACERS.has(id) && roll>=.84) {
      p.set(position.x+fish.heading.x*2.2,waterline-fish.height*.6-.08,position.z);
      kind='surface';
      // A koi at the surface tips its head up and gulps, mouth open to the air.
      if (id==='koi') extra={ face:null, tilt:.42, hover:.15, gulp:true };
    }
    if (!kind) return false;
    within(p,fish);
    if (!free(p,p,fish)) return false;
    fish.goal.copy(p);
    // Time enough to get there across the tank, with room for a detour.
    const trip=position.distanceTo(p)/fish.cruise;
    fish.activity={ kind, point:p.clone(), until:0, expire:time+Math.min(26,Math.max(14,8+trip*1.8)), ...extra };
    fish.interestAfter=time+9+fish.random()*12;
    return true;
  }

  function grazingSpots() {
    const wood=shelters.filter(node=>['driftwood','wreck'].includes(node.userData?.decoration));
    if (!wood.length) return landmarks;
    return [...landmarks,...wood.map(node=>({ x:node.position.x, z:node.position.z, size:node.scale.x*.9 }))];
  }

  // A shrimp goby keeps watch at the mouth of the burrow it shares with a pistol shrimp: it lies propped
  // on its fins on the sand beside the mouth, its tail by the hole and its head out, side on to the view;
  // a pair lies one on each side. `out` gets the place; the rest of the stay is returned.
  function watchAt(out, fish) {
    const {burrow}=fish, side=Math.floor(fish.index/burrows.length)%2 ? -1 : 1;
    const x=burrow.x+side*(.12+fish.contact.half[0]*.55), z=burrow.z+.18;
    out.set(x,floorAt(x,z)+fish.height,z);
    return { face:new THREE.Vector3(side,0,.3).normalize(), hover:.16, low:true, reach:.9, keep:true };
  }

  // Between its watches a shrimp goby potters about low over the sand round its burrow, never far from it.
  function nearBurrow(out, fish) {
    const {burrow}=fish;
    for (let tries=0; tries<6; tries++) {
      const visit=fish.visits++, angle=fish.phase+visit*2.39996, reach=.9+((visit*.618034+fish.phase)%1)*1.3;
      const x=burrow.x+Math.cos(angle)*reach, z=burrow.z+.3+Math.sin(angle)*reach*.7;
      within(out.set(x,floorAt(x,z)+fish.height+fish.behaviour.bed,z),fish);
      if (free(out,out,fish)) return true;
    }
    return false;
  }

  const byBurrow=(fish, reach) => Math.hypot(fish.mesh.position.x-fish.burrow.x,fish.mesh.position.z-fish.burrow.z)<reach;

  // What sends a shrimp goby at its burrow into it: nightfall, or a fish or a turtle much bigger than
  // itself coming close.
  function alarmed(fish) {
    if (!byBurrow(fish,1.3)) return false;
    if (daylight<.3) return true;
    const centre=fish.contact.center;
    for (const other of actors) {
      if (other!==fish && other.mesh.visible && other.contact.radius>fish.contact.radius*1.6
        && other.contact.center.distanceToSquared(centre)<(other.contact.radius+1.2)**2) return true;
    }
    // The turtles: of the visitors, the ones with no invertebrate's profile.
    for (const other of visitors) {
      if (!other.profile && other.contact && (other.node ?? other.mesh)?.visible
        && other.contact.center.distanceToSquared(centre)<(other.contact.radius+1.5)**2) return true;
    }
    return false;
  }

  // The goby darts into its burrow; the shrimp that shares it reads the alarm and backs in after it.
  function hideAway(fish) {
    releaseFood(fish);
    fish.activity=null;
    fish.startleUntil=0;
    // From the pose it is drawn in (see showPose), leaning and all, which then eases out on the way.
    fish.pathPitch=fish.pathPitch*fish.steep+fish.gape*.42;
    fish.pathRoll-=fish.bankShown*(1+(fish.behaviour.lean ?? 1));
    fish.mesh.rotation.z=fish.pathPitch;
    fish.mesh.rotation.x=fish.pathRoll;
    fish.den={ phase:'dart', until:0 };
    fish.burrow.alarm=(fish.burrow.alarm ?? 0)+1;
  }

  // Into the burrow and out again: a dart to the mouth, head first down into the sand, a few seconds out of
  // sight (all night by night, and for as long as what scared it is about), then head first out again
  // and back to its watch. The fish is hidden only once all of it is in the sand, so nothing pops.
  function denStep(fish, delta) {
    const den=fish.den, {mesh}=fish, position=mesh.position, rotation=mesh.rotation;
    if (den.phase==='wait') {
      // A goby starts in the sand of its burrow, which its shrimp digs where it first comes out; in a tank
      // with no pistol shrimp it soon turns up like any other fish.
      if (!burrows.length) {
        if (time>1) {
          fish.den=null;
          spawn(fish);
        }
        return;
      }
      fish.burrow=burrows[fish.index%burrows.length];
      position.set(fish.burrow.x,floorAt(fish.burrow.x,fish.burrow.z)-fish.contact.half[0]*2,fish.burrow.z);
      Object.assign(den,{ phase:'hidden', until:time+.5+fish.phase*.3 });
    }
    const {burrow}=fish, floor=floorAt(burrow.x,burrow.z), length=fish.contact.half[0]*2, top=floor+fish.keel;
    let effort=0;
    if (den.phase==='dart') {
      offset.set(burrow.x-position.x,0,burrow.z-position.z);
      const left=offset.length(), stride=Math.min(left,fish.cruise*2.2*delta);
      if (left>1e-4) {
        position.addScaledVector(offset,stride/left);
        fish.heading.copy(offset).normalize();
        rotation.y=easeYaw(fish,rotation.y,-Math.atan2(offset.z,offset.x),delta,12);
      }
      position.y+=THREE.MathUtils.clamp(top-position.y,-2*delta,2*delta);
      rotation.z=THREE.MathUtils.damp(rotation.z,0,8,delta);
      rotation.x=THREE.MathUtils.damp(rotation.x,0,8,delta);
      effort=1;
      if (left-stride<.05 && Math.abs(position.y-top)<.08) den.phase='in';
    } else if (den.phase==='in') {
      // Nose down into the mouth, the body sliding in after it.
      rotation.z=Math.max(-1.35,rotation.z-5*delta);
      position.x+=(burrow.x-position.x)*Math.min(1,delta*12);
      position.z+=(burrow.z-position.z)*Math.min(1,delta*12);
      position.y-=1.4*delta*Math.min(1,.2-rotation.z/.6);
      effort=.8;
      if (position.y<floor-length*.75) {
        den.phase='hidden';
        den.until=time+3.5+(fish.phase*2.7+time*.37)%3;
        mesh.visible=false;
      }
    } else if (den.phase==='hidden') {
      if (time>=den.until && alarmed(fish)) den.until=time+.5;
      else if (time>=den.until) {
        // Out again head first, facing the way it will keep watch.
        den.phase='out';
        mesh.visible=true;
        const {face}=watchAt(probe,fish);
        rotation.set(0,-Math.atan2(face.z,face.x),1.35,'YZX');
        fish.heading.copy(face);
      }
    } else {
      position.y=Math.min(top,position.y+.75*delta);
      // Levelling out as the body comes clear of the sand.
      rotation.z=1.35*THREE.MathUtils.smoothstep(THREE.MathUtils.clamp((top-position.y)/(length*.75+fish.keel),0,1),0,.85);
      effort=.5;
      if (position.y>=top) {
        fish.den=null;
        const point=new THREE.Vector3(), watch=watchAt(point,fish);
        within(point,fish);
        fish.goal.copy(point);
        fish.activity={ kind:'burrow', point, until:0, expire:time+6, ...watch };
        fish.interestAfter=Math.max(fish.interestAfter,time+9);
      }
    }
    poseFishContact(fish.contact,position,rotation);
    // Out of the burrow it lies on its fins at the mouth, as low as in its watch, and rises from there.
    fish.lowest=Math.min(fish.height,fish.keel);
    fish.pathPitch=rotation.z;
    fish.pathRoll=rotation.x;
    fish.steep=1;
    fish.bank=fish.bankShown=0;
    fish.pace=effort*fish.cruise;
    fish.turnSpeed=0;
    fish.checkpoint.copy(position);
    fish.checkpointAge=0;
    const stroke=mesh.userData.swimStroke;
    if (stroke) {
      stroke.y=THREE.MathUtils.damp(stroke.y,effort,6,delta);
      stroke.x=(stroke.x+delta*fish.species.speed*6*(.5+effort))%TAU;
      if (stroke.isVector3 || stroke.isVector4) stroke.z=THREE.MathUtils.damp(stroke.z,0,6,delta);
      if (stroke.isVector4) stroke.w=THREE.MathUtils.damp(stroke.w,0,5,delta);
    }
  }

  // The scorpionfish's prey: a smaller fish close by and ahead of it.
  function preyFor(fish) {
    let best=null, closest=2.8*2.8;
    const position=fish.mesh.position;
    for (const other of actors) {
      if (other===fish || !other.mesh.visible || other.radius>fish.radius*.85) continue;
      offset.subVectors(other.mesh.position,position);
      const distance=offset.lengthSq();
      if (distance>=closest || offset.normalize().dot(fish.heading)<.2) continue;
      closest=distance;
      best=other;
    }
    return best;
  }

  // A pair of moorish idols swims along the wreck, now along one flank and now along the other, from
  // end to end, mostly on the side towards the view.
  function alongWreck(out, fish) {
    const wreck=shelters.find(node=>node.userData?.decoration==='wreck');
    if (!wreck || fish.wreckLeg++%5===4) return false;
    wreck.updateMatrixWorld();
    const leg=fish.wreckLeg, x=((leg%4)/3*2-1)*3.1, y=1.3+.55*Math.sin(leg*1.7+fish.phase);
    wreck.localToWorld(local.set(x,y,2.5));
    wreck.localToWorld(out.set(x,y,-2.5));
    // Every third length is swum along the far flank.
    if ((local.z>out.z)!==((leg>>2)%3===2)) out.copy(local);
    return openPosition(within(out,fish),fish);
  }

  function chooseGoal(fish) {
    if (fish.behaviour.pair && alongWreck(fish.goal,fish)) return;
    if (fish.burrow && nearBurrow(fish.goal,fish)) return;
    const deciding=options.smart?.() && fish.mesh.visible;
    let score=-Infinity;
    for (let attempt=0; attempt<LANES.length; attempt++) {
      const period = fish.behaviour.patrol;
      // A clownfish with an anemone keeps round it.
      if (period && (fish.visits++ % period >= 2 || fish.anemone)) positionNearHome(fish.goal,fish,fish.visits);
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
    // With nowhere better to go, keep swimming ahead rather than taking the current spot as a goal and pausing there.
    if (score>-Infinity) fish.goal.copy(preferred);
    else within(fish.goal.copy(fish.mesh.position).addScaledVector(fish.heading,2.4),fish);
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
    // A school opens out and closes up as a body: its leader sets how far apart its members swim.
    const spacing=fish.behaviour.spacing*leader.spread;
    // A tightly synchronised school keeps its places without the usual weaving, and its places swing
    // round with the school as a body instead of jumping to the far side when its leader turns.
    const sync=fish.behaviour.sync ?? 0, weave=1-.75*sync, way=sync ? leader.schoolHeading : leader.heading;
    // Stagger successive pairs across the water column, including the back of a large school.
    const tier=fish.behaviour.bed === undefined ? ((behind-1)%3-1)*.52 : 0;
    lateral.set(-way.z,0,way.x).normalize();
    return within(out.copy(leader.mesh.position)
      .addScaledVector(way,-spacing*(behind*.92+.20))
      .addScaledVector(lateral,side*spacing*(.70+(behind%3)*.22) + Math.sin(time*.86+fish.phase)*.23*weave)
      .addScaledVector(UP,spacing*(tier+.48*Math.sin(fish.slot*2.39)*weave+.13*Math.sin(time+fish.phase)*weave)),fish);
  }

  function add(id, species, meshes, random, body) {
    const behaviour=BEHAVIOUR[id];
    const banks=landmarks.filter(bank=>bank.plane==='front');
    const homes=banks.length ? [...banks,...landmarks.filter(bank=>bank.plane!=='front')] : landmarks;
    const count=meshes.length;
    // Territorial species roam singly or in pairs; pelagic fish can keep larger shoals.
    // A pair of clownfish with an anemone does not swim in formation: each keeps round the anemone on
    // its own, as a follower chasing its place behind a leader nestled among the rocks would lose its way.
    const nesting=(id==='clown' || id==='blackClown') && anemones.length;
    const capacity=behaviour.spacing && !nesting ? (behaviour.patrol || behaviour.pair ? 2 : ['tang','koi','goldfish'].includes(id) ? 3 : count) : 1;
    const squad=[];
    for (const [index,mesh] of meshes.entries()) {
      if (index%capacity===0) squad.length=0;
      const scale=mesh.scale.x;
      const phase=random()*TAU;
      mesh.userData.swimStroke?.setX(phase).setY(0);
      let home=homes[(species.pattern + Math.floor(index/capacity)*3)%homes.length] ?? { x:0,z:-3,size:0 };
      // A territorial fish may take an amphora, a wreck, an arch or some ruins as its home.
      if (behaviour.patrol && shelters.length && index%2===0) {
        const node=shelters[(species.pattern+index)%shelters.length];
        home={ get x() { return node.position.x; }, get z() { return node.position.z; }, size:.7 };
      }
      // A pair of clownfish shares an anemone and never strays far from it. The pairs take the anemones
      // in full view first, the nearest the middle of the view, one pair to each while there are enough.
      let anemone;
      if ((id==='clown' || id==='blackClown') && anemones.length) {
        if (index%2===0) anemoneClaims++;
        anemone=inSight(anemones)[(anemoneClaims-1)%anemones.length];
        home={ get x() { return anemone.x; }, get z() { return anemone.z; }, size:.45 };
      }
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
        // Derived from the phase, so the shared dice are left as they were.
        id, activity:null, interestAfter:4+phase*1.3, lunge:null, lungeAfter:8+phase*1.6, anemone,
        // How far apart the fish's school swims, as a share of its usual spacing, and the push that
        // opens a shoal around a big swimmer.
        spread:1, fountain:new THREE.Vector3(), wreckLeg:index, schoolHeading:new THREE.Vector3(1,0,0), wish:new THREE.Vector3(1,0,0),
        // Holding station during a stay: the current rate of turn towards the way the fish faces.
        holdTurn:0, holdStuck:0, lookAfter:6+phase*.5, pathPitch:0, steep:1, pathRoll:0, bank:0, bankShown:0, gape:0, socialAfter:10+phase*2,
        // How far the lowest fin reaches below the body's middle, for a fish resting on the bed; how far
        // it is rolled over (1 upside down, under a vault); and a burst of pace setting off from a rest.
        keel:Math.max(.08,(mesh.geometry?.boundingBox ? -mesh.geometry.boundingBox.min.y : body.contact.half[1]*.8)*scale),
        invert:0, kick:0,
      };
      spawn(fish);
      // A shrimp goby starts out of sight in the burrow it shares with a pistol shrimp (see denStep).
      if (id==='goby' && options.burrows) {
        fish.den={ phase:'wait' };
        mesh.visible=false;
      }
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
    // A declared stay is not being stuck.
    if (fish.activity?.until && time<fish.activity.until) {
      fish.checkpointAge=0;
      fish.checkpoint.copy(position);
      return;
    }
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
    // A short wait only: the fish keeps its way on and replans soon.
    if (fish.waiting<.5 && (fish.pause>0 || turningAtEdge || queued)) {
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

  // Arrived at the place of a stay: it starts, for a declared time. A school leader's followers take
  // places of their own around it; a follower's share of the stay ends with its leader's.
  function beginStay(fish, stay) {
    const position=fish.mesh.position;
    const squad=SQUAD_STAYS.has(stay.kind) && fish.followers.some(member=>member.mesh.visible);
    stay.until=time+STAYS[stay.kind]*(.8+fish.random()*.4)*(squad && !stay.route ? 2.3 : 1)*(stay.long ?? 1);
    stay.start=time;
    // A stay along a way starts at its first point and follows it to its end.
    if (stay.route) {
      stay.leg=0;
      stay.cursor=stay.route[0].clone();
      stay.restUntil=time+(stay.rest ?? 0);
    }
    // A follower stays as long as its leader does, the school breaking up one by one.
    if (stay.squad?.activity?.until) stay.until=Math.max(time+1.2,stay.squad.activity.until+fish.slot*.13);
    stay.heading=new THREE.Vector3(fish.heading.x,0,fish.heading.z);
    if (stay.heading.lengthSq()<1e-4) stay.heading.set(1,0,0);
    stay.heading.normalize();
    // Grazing along a rock, the fish keeps the way it came, side on to the rock and to the view.
    if (stay.face==='along') stay.face=new THREE.Vector3(Math.sign(stay.heading.x) || 1,0,0);
    if (stay.kind==='surface') touchSurface?.(position.x,position.z);
    if (fish.behaviour.bed!==undefined) puff?.(position.x,position.z,(fish.id==='ray' ? 1.5 : .6)*fish.mesh.scale.x);
    if (squad) gatherSquad(fish,stay);
  }

  function gatherSquad(leader, stay) {
    for (const member of leader.followers) {
      if (!member.mesh.visible || member.piece || member.activity || time<member.escapeUntil) continue;
      const n=member.slot, point=new THREE.Vector3();
      let own={};
      if (stay.kind==='plankton') {
        // A loose cloud over the coral, each fish picking at the plankton on its own.
        const angle=n*2.39996+leader.phase, reach=(1.7+(n%4)*.65)*member.behaviour.spacing/.81;
        point.set(stay.point.x+Math.cos(angle)*reach,stay.point.y+((n%3)-1)*.7,stay.point.z+Math.sin(angle)*reach*.7);
        within(point,member);
        if (!openPosition(point,member)) continue;
      } else if (stay.kind==='urchin') {
        // The other of a pair of cardinals hovers on the far side of the same urchin.
        const lift=new THREE.Vector3(-stay.lift.x*(1+n*.4),stay.lift.y+.16*n,-stay.lift.z);
        point.copy(stay.host.node.position).add(lift);
        within(point,member);
        own={ host:stay.host, lift };
      } else if (stay.kind==='crevice' || stay.kind==='stems' || stay.kind==='overhang' || stay.kind==='probe') {
        // The other of a pair waits nearby, by the way in to the wreck, among the same stems or under
        // the same overhang, holding still.
        point.copy(stay.route?.[0] ?? stay.point).add(above.set((n%2 ? -1 : 1)*(.9+leader.radius),stay.kind==='crevice' ? .9 : .25,.4));
        within(point,member);
        if (!openPosition(point,member)) continue;
        own={ face:null, tilt:stay.kind==='stems' ? stay.tilt : 0, hover:.15 };
      } else {
        // In a row along the rock, nose to tail with the leader and each other.
        const side=n%2 ? -1 : 1, along=Math.ceil(n/2)*(member.radius+leader.radius)*.95;
        const face=stay.face?.isVector3 ? stay.face : stay.heading;
        const x=stay.point.x+face.x*side*along, z=stay.point.z+face.z*side*along+((n%3)-1)*.35;
        point.set(x,surfaceBelow(x,z,member),z);
        within(point,member);
        if (!free(point,point,member) && !openPosition(point,member)) continue;
      }
      member.goal.copy(point);
      member.activity={ kind:stay.kind, point, until:0, expire:time+7, squad:leader,
        face:stay.face?.isVector3 ? stay.face.clone() : stay.face, tilt:stay.tilt, bites:stay.bites, hover:stay.hover, reach:stay.reach, ...own };
    }
  }

  // Where a fish holds itself during a stay: its point, drifting gently round it, a little upstream.
  // A fish facing a declared way drifts mostly across that way and up and down, not back and forth.
  function hoverTarget(fish, stay, delta) {
    const t=time*.62+fish.phase, hover=stay.hover ?? .3;
    // A stay by another animal moves with it: a set place by it (among an urchin's spines), a little way
    // off it facing it (a betta's display), or ahead of it (a guppy's dance in front of a female).
    if (stay.host) {
      const host=stay.host.node ?? stay.host.mesh, at=host.position;
      if (!host.visible) stay.until=time;
      if (stay.lift) stay.point.copy(at).add(stay.lift);
      else {
        offset.subVectors(fish.mesh.position,at).setY(0);
        if (offset.lengthSq()<1e-4) offset.set(1,0,0);
        offset.setLength(stay.apart ?? 1);
        if (stay.ahead) offset.addScaledVector(stay.host.heading,stay.ahead);
        stay.point.copy(at).add(offset);
        stay.point.y=(at.y+fish.mesh.position.y)*.5;
        within(stay.point,fish);
      }
    }
    if (stay.route) {
      // Along a way: a point glides on from one stop to the next, resting at each, as long as the fish
      // keeps up with it; the stay ends at the last stop.
      const next=stay.route[stay.leg+1];
      if (!next) stay.until=time;
      else if (time>=stay.restUntil && fish.mesh.position.distanceToSquared(stay.cursor)<.8) {
        offset.subVectors(next,stay.cursor);
        const left=offset.length(), stride=(stay.glide ?? .45)*delta;
        if (left<=stride) {
          stay.cursor.copy(next);
          stay.leg++;
          stay.restUntil=time+(stay.rest ?? 0);
        } else stay.cursor.addScaledVector(offset,stride/left);
      }
      // A small ellipse across the way and up and down, so a rest at a stop is never stock-still.
      faceFor(fish,stay,step).setY(0);
      if (step.lengthSq()<1e-6) step.set(1,0,0);
      lateral.set(-step.z,0,step.x).normalize();
      target.copy(stay.cursor).addScaledVector(lateral,Math.cos(t)*.09);
      target.y+=Math.sin(t)*.06;
      return;
    }
    if (stay.face===undefined) {
      target.copy(stay.point).add(offset.set(Math.cos(t)*hover-current*.25,Math.sin(t*1.3)*.06*hover/.3,Math.sin(t)*hover*.6));
      return;
    }
    // A small ellipse across the way it faces and a little along it, so the drift never slows to nothing.
    faceFor(fish,stay,step).setY(0);
    if (step.lengthSq()<1e-6) step.set(1,0,0);
    step.normalize();
    lateral.set(-step.z,0,step.x);
    target.copy(stay.inner ?? stay.point).addScaledVector(lateral,Math.cos(t)*hover*.7).addScaledVector(step,Math.sin(t)*hover*.3)
      .add(offset.set(-current*.12,Math.sin(t*1.3)*hover*.3,0));
    // A courting guppy shimmies quickly from side to side across the female's way.
    if (stay.dance) target.addScaledVector(lateral,Math.sin(time*6.5+fish.phase)*.24);
    // Poking its beak into a crevice: in, a little out, in again.
    if (stay.poke) target.addScaledVector(step,(.5+.5*Math.sin(time*3.1+fish.phase))*stay.poke);
    // A clownfish rubs to and fro among its anemone's tentacles, on the same beat as its drift, so the
    // two never cancel into a standstill.
    if (stay.rub) target.addScaledVector(step,Math.sin(t)*stay.rub);
    // Into a place in the scenery (a clownfish's anemone, the vault of an arch) a fish comes to the point
    // over or in front of it first, sinks or glides in from there along a way kept clear, and comes back
    // out to it as the stay ends, drifting gently all the while.
    if (stay.rise) {
      if (stay.settled===undefined && fish.mesh.position.distanceToSquared(stay.point)<.25) stay.settled=time;
      const inside=stay.settled===undefined ? 0 : THREE.MathUtils.smoothstep(time-stay.settled,.2,1.9)
        *(1-THREE.MathUtils.smoothstep(time,stay.until-1.4,stay.until-.3));
      offset.subVectors(target,stay.inner);
      target.lerpVectors(stay.point,stay.inner,inside).add(offset);
    }
    // Lying on the bed, the fish settles onto its fins over a second or two.
    if (stay.low) target.y=THREE.MathUtils.lerp(stay.point.y,floorAt(target.x,target.z)+fish.keel*.92,THREE.MathUtils.smoothstep(time-stay.start,0,1.6));
  }

  // The way a holding fish faces: into the current, along the rock it grazes, along its way, or as it arrived.
  function faceFor(fish, stay, out) {
    const face=stay.face;
    if (face==='current') return current ? out.set(-Math.sign(current),0,0) : out.copy(stay.heading ?? fish.heading);
    if (face==='host') {
      out.subVectors((stay.host.node ?? stay.host.mesh).position,fish.mesh.position).setY(0);
      return out.lengthSq()>1e-4 ? out : out.copy(stay.heading ?? fish.heading);
    }
    if (face==='route') {
      // Along the leg it is on, or on a straight rise or dive, along the next leg that goes anywhere.
      for (let leg=Math.min(stay.leg ?? 0,stay.route.length-2); leg<stay.route.length-1; leg++) {
        out.subVectors(stay.route[leg+1],stay.route[leg]).setY(0);
        if (out.lengthSq()>1e-4) return out;
      }
      return out.copy(stay.heading ?? fish.heading);
    }
    if (face?.isVector3) return out.copy(face);
    return out.copy(stay.heading ?? fish.heading);
  }

  // How far apart a school swims, as a share of its usual spacing: an anthias shoal slowly opens and
  // closes as it goes, a neon shoal draws in close in the shade, a rummy-nose school keeps tight.
  function schoolSpread(fish) {
    if (!fish.followers.length) return 1;
    if (fish.id==='tetra' && fish.activity?.until && fish.activity.kind==='shade') return .62;
    if (fish.behaviour.sync) return .86;
    return 1;
  }

  // A shoal opens like a fountain in front of a turtle or a ray and closes again behind it: each fish
  // moves out sideways from the big swimmer's path, the more the nearer it comes, and drifts back in
  // once it has gone by.
  function fountain(fish, out) {
    out.set(0,0,0);
    const position=fish.mesh.position;
    for (let i=0; i<actors.length+visitors.length; i++) {
      const fishy=i<actors.length, big=fishy ? actors[i] : visitors[i-actors.length];
      // The ray among the fish; among the visitors the turtles, which alone have no invertebrate profile.
      if (big===fish || !big.contact || !(big.mesh ?? big.node).visible || (fishy ? big.id!=='ray' : big.profile)) continue;
      if (big.velocity?.lengthSq()>.04) bigCourse.copy(big.velocity).normalize();
      else if (big.heading) bigCourse.copy(big.heading).normalize();
      else continue;
      bigOffset.subVectors(position,big.contact.center);
      const along=bigOffset.dot(bigCourse);
      const clear=big.contact.radius*.8+fish.contact.radius+.8;
      if (along<-clear || along>clear+5) continue;
      bigOffset.addScaledVector(bigCourse,-along);
      const aside=bigOffset.length();
      if (aside>=clear+.6) continue;
      // Ahead of the swimmer the opening widens as it nears; behind it the shoal closes again.
      const near=(1-THREE.MathUtils.smoothstep(along,clear*.4,clear+5))*THREE.MathUtils.smoothstep(along,-clear,-clear*.3);
      if (aside<1e-3) bigOffset.set(-bigCourse.z,0,bigCourse.x).multiplyScalar(fish.slot%2 ? -1 : 1);
      out.addScaledVector(bigOffset.normalize(),(clear+.6-aside)*near);
    }
    return out;
  }

  function setTarget(fish, feeding, delta, day) {
    const position=fish.mesh.position;
    fish.pause=Math.max(0,fish.pause-delta);
    fish.bite=Math.max(0,fish.bite-delta);
    fish.seek-=delta;
    // Sent darting off its way into a place in the scenery (an anemone, the vault of an arch), a fish comes
    // back to the point in front of it and glides in again from there: only that way is known to be clear.
    if (fish.activity?.rise && (time<fish.startleUntil || (time<fish.escapeUntil && fish.escapeReady))) fish.activity.settled=undefined;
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
    // The scorpionfish lies in wait and darts at a passing small fish, which scatters; it never catches one.
    if (fish.lunge) {
      if (time>fish.lunge.until || !fish.lunge.prey.mesh.visible) fish.lunge=null;
      else return within(target.copy(fish.lunge.prey.mesh.position),fish);
    }
    // Lying in wait on its fins on the bed is where the scorpionfish darts from.
    const lying=fish.activity?.kind==='perch' && fish.activity.until;
    if (PREDATORS.has(fish.id) && !feeding && time>fish.lungeAfter && (!fish.activity || lying)) {
      fish.lungeAfter=time+1.5;
      const prey=preyFor(fish);
      if (prey) {
        if (lying) fish.activity=null;
        fish.lunge={ prey, until:time+.8 };
        fish.lungeAfter=time+16+fish.random()*14;
        const {x,y,z}=fish.mesh.position;
        startle(x,y,z,2.6,.7,fish);
        return within(target.copy(prey.mesh.position),fish);
      }
    }
    // A stay that was never reached lapses; a follower's share of its school's stay ends with the leader's.
    if (fish.activity && !fish.activity.until && time>fish.activity.expire) fish.activity=null;
    if (fish.activity?.squad && fish.activity.squad.activity?.kind!==fish.activity.kind) fish.activity=null;
    // A shoal opens round a big swimmer passing through it and closes again behind it.
    if (FOUNTAIN_SHOALS.has(fish.id)) fish.fountain.lerp(fountain(fish,opening),1-Math.exp(-4*delta));
    if (fish.leader?.mesh.visible && fish.wrapFrom && !fish.activity) {
      // The leader came back in from the other side: carry on out of view to follow it round.
      fish.formationSpeed=fish.cruise*1.15;
      offset.set(fish.wrapFrom,0,fish.heading.z*.4).normalize();
      return within(target.copy(position).addScaledVector(offset,3),fish);
    }
    if (fish.leader?.mesh.visible && !fish.activity) {
      formation(target,fish);
      if (!openPosition(target,fish)) lane(target,fish,fish.lane);
      if (time<fish.returnUntil) target.lerp(fish.returnFrom,THREE.MathUtils.smoothstep((fish.returnUntil-time)/.85,0,1));
      within(target,fish);
      // Formation keeping: a follower matches its leader's velocity and closes the gap to its place
      // gently, so it neither overshoots the slot nor has to turn around and circle back to it.
      // A tightly synchronised school closes its gaps faster and lines up more with its neighbours.
      const leader=fish.leader, sync=fish.behaviour.sync ?? 0;
      offset.subVectors(target,position);
      relative.copy(leader.velocity).addScaledVector(offset,FORMATION_GAIN);
      if (sync) {
        // A synchronised school turns as one: each fish takes the way its leader is turning to as soon
        // as the leader starts to turn, and closes the gap to its place by speed and by drifting across,
        // never by turning back. After a sharp turn the leader swims on through the school to its head.
        const along=offset.dot(leader.wish), pace=leader.velocity.length();
        const ahead=Math.max(pace*.4,pace+along*1.3);
        lateral.copy(offset).addScaledVector(leader.wish,-along).multiplyScalar(1.6).clampLength(0,ahead);
        relative.copy(leader.wish).multiplyScalar(ahead).add(lateral);
      }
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
      const alignment=MATE_ALIGNMENT+.22*sync;
      if (mates) relative.multiplyScalar(1-alignment).addScaledVector(step,alignment/mates);
      // Opening round a big swimmer, a member of the shoal moves out sideways at once.
      relative.addScaledVector(fish.fountain,2.2);
      const speed=Math.min(relative.length(),fish.cruise*1.75);
      fish.formationSpeed=speed;
      if (speed<.05) relative.copy(leader.heading);
      return within(target.copy(position).addScaledVector(relative.normalize(),1.3+speed*.6),fish);
    }
    fish.formationSpeed=-1;
    // On a long way between waypoints, a fish whose day is spent at its haunts now and then finds
    // something to do on the way; the others choose only at their waypoints.
    if (!fish.activity && !fish.exit && HAUNTERS.has(fish.id) && time>=fish.interestAfter && time>=fish.lookAfter) {
      fish.lookAfter=time+4+fish.phase*.4;
      interest(fish);
    }
    // A bottom dweller follows the substrate. A waypoint raised above a rock
    // can be reached in the horizontal plane without reaching its stored height.
    // Height counts for less than distance: a fish reaching a waypoint's column on an incline
    // moves on instead of circling beneath or above it.
    // Height counts for less than distance: a fish reaching a waypoint's column on an incline
    // moves on instead of circling beneath or above it.
    const arrival=(fish.goal.x-position.x)**2+(fish.goal.z-position.z)**2+(bottom ? 0 : ((fish.goal.y-position.y)*.4)**2);
    const stay=fish.activity;
    if (stay?.until && time>=stay.until) {
      fish.activity=null;
      // After a stay at its haunts a fish swims on for a while before the next.
      // A shrimp goby is soon back at its burrow.
      if (HAUNTERS.has(fish.id)) fish.interestAfter=Math.max(fish.interestAfter,time+(fish.burrow ? 2+fish.phase*.3 : 6+fish.phase*.6));
      // Setting off from a rest on the bed, it pushes off with a beat of its tail.
      if (stay.kick) fish.kick=stay.kick;
      nextGoal(fish);
    } else if (stay?.until) {
      // A declared stay by the anemone, a rock, the cleaner, a shelter or the surface: the fish hovers
      // there, drifting gently and facing into the current, never quite still.
      hoverTarget(fish,stay,delta);
      // Slow there, except when keeping up with a fish swimming on.
      if (!stay.ahead) fish.pause=Math.max(fish.pause,.12);
      if (stay.bites && fish.bite<=0 && fish.random()<delta*stay.bites) {
        fish.bite=.36;
        if (stay.kind==='graze' && position.y-floorAt(position.x,position.z)<1.2) puff?.(position.x,position.z,.5*fish.mesh.scale.x);
      }
      return within(target,fish);
    } else if (stay) {
      // A fish arriving at a place it settles into (a clownfish at its anemone) glides the rest of the
      // way in, along a way its body clears.
      if (position.distanceToSquared(stay.point)<(stay.reach ?? .6)**2 && (!stay.settle || clearTranslation(fish,stay.point))) beginStay(fish,stay);
    } else if (chooseAhead(Math.sqrt(arrival),fish.pace,{near:Math.sqrt(1.56),lead:.18})) {
      const coast=fish.behaviour.coast;
      if (coast) fish.pause=declaredRest(coast*(1+Math.sin(time+fish.phase)*.44),coast*.56,coast*1.44);
      nextGoal(fish);
    }
    target.copy(fish.goal);
    // Without a clear way straight to its anemone, a clownfish comes in through the water in front of it.
    if (stay?.door && !stay.until && !free(position,stay.point,fish)) target.copy(stay.door);
    target.y+=Math.sin(time*(.72+fish.species.speed*.32)+fish.phase)*.25;
    // The leader of a shoal opening round a big swimmer steers out of its path as well.
    if (fish.fountain.lengthSq()>.0025) {
      offset.subVectors(target,position).setLength(2.5);
      target.copy(position).add(offset).addScaledVector(fish.fountain,2);
    }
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
      // A fish sheltering by another animal, among an urchin's spines, does not shy away from it.
      if (other===fish || other===fish.activity?.host || !(other.mesh ?? other.node).visible || !other.contact) continue;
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
    // A clownfish knows its way about its anemone: with a clear way to where it is going (the anemone, the
    // water in front of it, a point round it) it takes it, as does a fish on its way to a place in the
    // scenery it settles into (a regal angelfish to an arch). The rocks and coral round them would
    // otherwise send it off on detours that lose it behind them.
    const going=fish.activity, settling=going?.settle && !going.until;
    const homing=!escaping && !inside && (fish.anemone || settling) && !fish.piece && free(position,target,fish);
    if (homing) fish.reroute=0;
    const detouring=!escaping && !homing && fish.reroute>0 && fish.detour.distanceToSquared(position)>.27 && reachable(fish.detour);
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
    if ((homing || fish.clearance>ahead*.87) && free(position,probe,fish)) {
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
    // A step clipped by the glass can leave only the current's drift.
    // Ask the slide planner for another course when there is almost no
    // forward progress. A deliberate zero-length turn remains valid.
    if (length>0) {
      const advance=(step.x-position.x)*course.x+(step.y-position.y)*course.y+(step.z-position.z)*course.z;
      if (advance<0 || (step.z===8 && course.z>0 && advance<length*.1)) return false;
    }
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
    const yaw = easeYaw(fish, rotation.y, -Math.atan2(course.z,course.x), delta, fish.behaviour.turn);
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

  // The body closes on a new yaw at a rate that never passes the species' limit (a little more in a
  // burst, never over 14 rad/s): a course that flips behind a fish starts a turn, it does not whip the
  // body round in one frame. Small corrections close as quickly as they always did.
  function easeYaw(fish, yawNow, wanted, delta, gain, burst = 0) {
    const angle=angleBetween(yawNow,wanted);
    const limit=Math.min(14,fish.behaviour.turn*2.2*(1+burst*.5)+1)*delta;
    return yawNow+THREE.MathUtils.clamp(angle*(1-Math.exp(-delta*gain)),-limit,limit);
  }

  // Displays between fish that meet: two male bettas flare their fins and gill covers at each other,
  // a male guppy dances in front of a female. Each is a short declared stay facing the other fish.
  function socialise(fish) {
    if (fish.activity || fish.piece || !fish.mesh.visible || time<fish.socialAfter || time<fish.startleUntil || daylight<.3) return;
    const id=fish.id, courting=id==='guppy' && !fish.mesh.userData.female;
    if (id!=='betta' && !courting) return;
    fish.socialAfter=time+.5;
    let partner=null, nearest=(courting ? 3.5 : 3.2)**2;
    for (const other of actors) {
      if (other===fish || other.id!==id || !other.mesh.visible || other.piece) continue;
      // A betta meets another male not busy elsewhere; a guppy male any female.
      if (courting ? !other.mesh.userData.female : other.activity) continue;
      const distance=other.mesh.position.distanceToSquared(fish.mesh.position);
      if (distance<nearest) { nearest=distance; partner=other; }
    }
    if (!partner) return;
    const stay=kind=>({ kind, point:fish.mesh.position.clone(), until:0, expire:time+1, reach:99, face:'host', hover:.1 });
    if (courting) {
      // In front of her and a little to one side, shimmying across her way.
      fish.activity={ ...stay('court'), host:partner, ahead:.8, apart:.5, dance:true };
      fish.socialAfter=time+9+fish.phase*1.1;
    } else {
      for (const [one,other] of [[fish,partner],[partner,fish]]) {
        one.activity={ ...stay('display'), host:other, apart:1.5 };
        one.socialAfter=time+20+one.phase*2;
      }
    }
  }

  // How the body is drawn, from the pose its room in the water is reckoned on (kept in pathPitch and
  // pathRoll). Swimming along the line of sight a climb or a dive looks far steeper on the panel than it
  // is, and a fish all but hovering keeps level: in both the body is drawn pitched less than its path,
  // so it never seems to stand on its tail. A fish is drawn leaning into a turn, a discus more than
  // most, and a koi rising to a floating flake tips its nose up to it.
  function showPose(fish, delta) {
    const {heading}=fish, level=Math.hypot(heading.x,heading.z), across=level>1e-4 ? Math.abs(heading.x)/level : 1;
    // A declared pose (head down to graze, nose up to the surface) is shown as it is.
    const posed=fish.activity?.until && time<fish.activity.until;
    const steep=posed ? 1 : (.5+.5*across)*(.45+.55*THREE.MathUtils.smoothstep(fish.pace,fish.cruise*.08,fish.cruise*.45));
    fish.steep=THREE.MathUtils.damp(fish.steep,steep,4,delta);
    fish.bankShown=THREE.MathUtils.damp(fish.bankShown,fish.bank,5,delta);
    const {rotation}=fish.mesh;
    fish.pathPitch=rotation.z;
    fish.pathRoll=rotation.x;
    // The ray shapes its own disc to its turns and to the sand (aquarium-ray.mjs): its pose is left as it is.
    if (fish.id==='ray') return;
    rotation.z=fish.pathPitch*fish.steep+fish.gape*.42;
    rotation.x=fish.pathRoll-fish.bankShown*(1+(fish.behaviour.lean ?? 1));
  }

  // During a stay with a declared way to face, a fish holds station: it turns to face that way (along
  // the rock it grazes, into the current) and keeps a little way on towards its hover point, so the way
  // it faces and the way it drifts are separate. The hover point keeps moving, so it is never still.
  function holding(fish) {
    const stay=fish.activity;
    return Boolean(stay?.until) && time<stay.until && stay.face!==undefined && time>=fish.startleUntil
      && !(time<fish.escapeUntil && fish.escapeReady) && !fish.piece
      && (Boolean(stay.through || stay.inner) || fish.mesh.position.distanceToSquared(target)<2.25);
  }

  function hold(fish, delta) {
    const {mesh,behaviour}=fish, position=mesh.position, stay=fish.activity, heading=fish.heading;
    const {x:rollNow,y:yawNow,z:pitchNow}=mesh.rotation;
    faceFor(fish,stay,facing);
    facing.y=0;
    if (facing.lengthSq()<1e-6) facing.set(heading.x,0,heading.z);
    if (facing.lengthSq()<1e-6) facing.set(1,0,0);
    facing.normalize();
    // The heading turns towards the facing at a limited rate that builds up and eases off.
    const angle=heading.angleTo(facing);
    fish.holdTurn=THREE.MathUtils.clamp(Math.min(behaviour.turn*.55,angle*2.4),fish.holdTurn-delta*TURN_ACCELERATION,fish.holdTurn+delta*TURN_ACCELERATION);
    if (angle>1e-4) {
      axis.crossVectors(heading,facing);
      if (axis.lengthSq()<1e-8) axis.copy(UP);
      heading.applyAxisAngle(axis.normalize(),Math.min(angle,fish.holdTurn*delta)).normalize();
    }
    offset.subVectors(target,position);
    const distance=offset.length();
    // Dancing in front of a swimming female, a male keeps up with her.
    const speed=THREE.MathUtils.clamp(distance*1.6,fish.cruise*.05,fish.cruise*(stay.ahead ? 1.1 : .32));
    if (distance>1e-5) offset.multiplyScalar(1/distance);
    else offset.copy(heading);
    const stride=Math.min(distance,speed*delta);
    const yaw=easeYaw(fish,yawNow,-Math.atan2(heading.z,heading.x),delta,9);
    const bite=Math.sin(fish.bite*24)*.13*fish.bite/.36;
    const level=Math.asin(THREE.MathUtils.clamp(heading.y,-1,1))+(stay.tilt ?? 0);
    const pitch=THREE.MathUtils.damp(pitchNow,THREE.MathUtils.clamp(level,-MAX_PITCH,MAX_PITCH)+bite,4,delta);
    // Upside down under a vault the fish has rolled right over, belly to the roof.
    const roll=THREE.MathUtils.damp(rollNow,.03*Math.sin(time*1.7+fish.phase)+fish.invert*Math.PI,3,delta);
    const moved=holdStep(fish,offset,stride,yaw,pitch,roll) || holdStep(fish,offset,stride,yawNow,pitchNow,rollNow);
    const turned=!moved && holdStep(fish,offset,0,yaw,pitch,roll);
    if (moved || (turned && stride<1e-4)) fish.holdStuck=0;
    // Held fast by the scenery, the fish gives up the stay and swims on; turning where it is while its
    // way is barred would leave it standing still.
    // Keep time for the guided approach inside a vault or a nest. In open
    // water leave a blocked station quickly so the route planner can take over.
    else if ((fish.holdStuck+=delta)>(stay.through || stay.inner ? .6 : .07)) stay.until=time;
    fish.pace=THREE.MathUtils.damp(fish.pace,speed,4,delta);
    fish.turnSpeed=fish.holdTurn;
    fish.avoidance.copy(heading);
    fish.lead=0;
  }

  // One step of a holding fish. Only its body must stay clear of the scenery: holding station by a
  // rock, it may come closer to it than a swimming fish keeps. Inside the open hull of the wreck it
  // passes the timbers, which the hull's single box would otherwise make solid; nestled in its anemone a
  // clownfish is checked from its real underside up (see nestle).
  function holdStep(fish, course, length, yaw, pitch, roll) {
    const {mesh}=fish;
    within(step.copy(mesh.position).addScaledVector(course,length),fish);
    angles.set(roll,yaw,pitch);
    poseFishContact(fish.trial,step,angles);
    const inside=fish.activity?.through?.(step,fish.trial);
    if (!inside && (!clearTranslation(fish,step) || !clearContact(fish.trial,fish.trial.center))) return false;
    mesh.position.copy(step);
    mesh.rotation.copy(angles);
    const previous=fish.contact;
    fish.contact=fish.trial;
    fish.trial=previous;
    return true;
  }

  function advance(fish, delta, day) {
    const { mesh, behaviour, piece }=fish;
    const position=mesh.position;
    const distance=position.distanceTo(target);
    fish.bank=0;
    if (holding(fish)) {
      fish.passUntil=0;
      hold(fish,delta);
      return;
    }
    if (time<fish.passUntil) {
      swimPass(fish,delta);
      return;
    }
    const turn=direction(fish,delta);
    if (!(time<fish.escapeUntil && fish.escapeReady)) inclined(turn,fish);
    // The leader of a synchronised school shows its school the way it is turning to.
    if (behaviour.sync && fish.followers.length) fish.wish.copy(turn);
    const {x:rollNow,y:yawNow,z:pitchNow}=mesh.rotation;
    const heading=fish.heading;
    if (time<fish.escapeUntil && fish.escapeReady && facing.set(1,0,0).applyEuler(mesh.rotation).dot(turn)<0) {
      const yaw=easeYaw(fish,yawNow,-Math.atan2(turn.z,turn.x),delta,behaviour.turn);
      // Turning back towards its way out, a fish keeps a little way on: a tight turn, not a spin on the spot.
      const creep=fish.cruise*.32*delta;
      if (move(fish,facing,creep,yaw,pitchNow,rollNow) || move(fish,turn,0,yaw,pitchNow,rollNow)) {
        heading.set(1,0,0).applyEuler(mesh.rotation);
        fish.pace=THREE.MathUtils.damp(fish.pace,fish.cruise*.32,5,delta);
        return;
      }
    }
    tangent.copy(heading);
    const startled=time<fish.startleUntil;
    const burst=startled ? fish.startleStrength*Math.min(1,(fish.startleUntil-time)*1.6+.25) : fish.lunge ? .85 : 0;
    // The heading turns towards the wish at a limited, species-specific rate, and that rate itself
    // builds up and eases off, so turns start and finish smoothly instead of snapping.
    const angle=heading.angleTo(turn);
    // Followers react faster than a leader so that the school keeps its shape through a turn.
    const maxRate=behaviour.turn*(fish.leader ? .85*(1+.5*(behaviour.sync ?? 0)) : .62)*(1+burst*1.4)+(piece ? .6 : 0);
    fish.turnSpeed=limitedTurn(fish.turnSpeed,angle,{maxRate,maxAccel:TURN_ACCELERATION*(1+burst),
      maxDecel:TURN_ACCELERATION},delta);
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
    // Closing on a flake, a fish keeps a minimum of way on; the stride never overshoots the flake.
    if (piece) pace=Math.max(pace,fish.cruise*.2);
    // Coming to a place among the rocks it settles into (a clownfish's anemone, the vault of an arch), a
    // fish slows as it nears it rather than shoot past and lose it behind them.
    const going=fish.activity;
    if (going?.settle && !going.until) pace*=THREE.MathUtils.clamp(position.distanceTo(going.point)/3.5,.4,1);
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
    if (fish.activity?.until) pace=Math.max(pace,fish.cruise*.08);
    // Brushing against another body, a fish swims on briskly until it is clear; one closing on a
    // flake keeps its approach.
    if (time-fish.touching<.25 && !escaping && !piece) pace=Math.max(pace,fish.cruise*.7);
    // Setting off from a rest on the bed, a burst of pace that fades within a second.
    pace*=1+fish.kick*.9;
    // A mandarin goes in small darts: a quick push of its pectoral fins, then a glide that slows to a
    // hover before the next, never to a stop.
    if (behaviour.dart && !fish.activity?.until) {
      const beat=(time*behaviour.dart+fish.phase)%1;
      pace*=.45+2.6*Math.exp(-beat*6)*(1-Math.exp(-beat*30));
    }
    // However far behind its place in the school and however startled, no fish swims faster than
    // about twice and a half its cruising speed: a school-mate catching up in a fright would otherwise
    // shoot across the panel, a third of a unit a frame.
    pace=Math.min(pace,fish.cruise*2.4);
    fish.pace=easedSpeed(fish.pace,pace,{accel:fish.cruise*(behaviour.dart ? 34 : 9),
      brake:fish.cruise*(behaviour.dart ? 15 : 12),damping:behaviour.dart ? (pace<fish.pace ? 6 : 14) : pace<fish.pace ? 4.8 : 3.4},delta);

    fish.lead=THREE.MathUtils.clamp(-angleBetween(yawNow,-Math.atan2(turn.z,turn.x))*.42,-.38,.38);
    const turnStep=easeYaw(fish,yawNow,-Math.atan2(tangent.z,tangent.x),delta,9+burst*5,burst)-yawNow;
    const bite=Math.sin(fish.bite*24)*.13*fish.bite/.36;
    // The body points along its path, nose up on a climb and down on a dive.
    const pitch=THREE.MathUtils.damp(pitchNow,THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(tangent.y,-1,1)),-MAX_PITCH,MAX_PITCH)+bite,7,delta);
    // The body banks with a turn in proportion to how fast it is turning. Here, where the body's room
    // in the water is reckoned, it keeps the bank it always had; it is drawn leaning into the turn
    // (see showPose).
    fish.bank=THREE.MathUtils.clamp(turnStep/Math.max(delta,1e-4)*.2,-.42,.42);
    const roll=THREE.MathUtils.damp(rollNow,
      fish.bank+.044*Math.sin(time*2.5+fish.phase)+fish.invert*Math.PI,5,delta);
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
    if (time>=fish.ghostUntil && fish.pivoting<.3 && (move(fish,tangent,Math.min(stride,fish.cruise*.12*delta),yawNow+turnStep,pitch,roll)
      || move(fish,tangent,0,yawNow+turnStep,pitch,roll))) {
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
    // Where the glass would push the step backwards, keep only its sideways part: the fish slides along the glass.
    const back=(step.x-mesh.position.x)*course.x+(step.y-mesh.position.y)*course.y+(step.z-mesh.position.z)*course.z;
    if (back<0) within(step.addScaledVector(course,-back),fish);
    angles.set(roll,yaw,pitch);
    poseFishContact(fish.trial,step,angles);
    mesh.position.copy(step);
    mesh.rotation.copy(angles);
    const previous=fish.contact;
    fish.contact=fish.trial;
    fish.trial=previous;
  }

  // A pivot into rock or a hover goal below the bed can take all the way off
  // a fish. Scull sideways with the pectoral fins until the route clears.
  // Keep the side throughout a turn, and test the swept body before moving.
  function scull(fish,delta) {
    const {mesh,heading,cruise}=fish;
    const stride=cruise*.075*delta;
    if(mesh.position.distanceToSquared(beforeMove)>stride*stride*.16) {
      fish.boxed=0;
      return;
    }
    fish.boxed=(fish.boxed ?? 0)+delta;
    if(fish.boxed<.05) return;
    const {x:roll,y:yaw,z:pitch}=mesh.rotation;
    lateral.set(-heading.z,0,heading.x).normalize();
    const side=fish.scullSide ?? (fish.index%2 ? 1 : -1);
    for(let i=0;i<4;i++) {
      if(i===2) lateral.set(heading.x,0,heading.z).normalize();
      const direction=i%2 ? -side : side;
      within(probe.copy(mesh.position).addScaledVector(lateral,direction*stride),fish);
      if(probe.distanceToSquared(beforeMove)<stride*stride*.36) continue;
      if(holdStep(fish,lateral,direction*stride,yaw,pitch,roll)) {
        if(i<2) fish.scullSide=direction;
        return;
      }
    }
  }

  function tick(delta, day) {
    time+=delta;
    daylight=day;
    // The lights going out all at once make the fish scatter for a moment; with the morning light they rise.
    if (lastDay!==undefined && day<lastDay-.2) startle(viewCentre(0),waterline*.55,0,60,.42);
    if (lastDay!==undefined && lastDay<.35 && day>=.35) morningUntil=time+25;
    lastDay=day;
    const feeding=food.active();
    for (const fish of actors) {
      fish.previousCenter.copy(fish.contact.center);
    }
    for (const fish of actors) {
      // The body moves on its pose in the water; only the drawn pose differs (see showPose).
      fish.mesh.rotation.z=fish.pathPitch;
      fish.mesh.rotation.x=fish.pathRoll;
      // A shrimp goby going into, hiding in or coming out of its burrow.
      if (fish.den) {
        denStep(fish,delta);
        continue;
      }
      if (!fish.mesh.visible) {
        if (time>=fish.retryAt) {
          spawn(fish);
          // A fish that had nowhere to go swims in from a side of the view instead of popping up in sight.
          if (fish.mesh.visible && options.edgeExits) enterFromSide(fish);
        }
        if (!fish.mesh.visible) continue;
      }
      // At nightfall, or with a big fish or a turtle coming close, a shrimp goby by its burrow darts in.
      if (fish.burrow && alarmed(fish)) {
        hideAway(fish);
        denStep(fish,delta);
        continue;
      }
      watchProgress(fish,delta);
      if (options.edgeExits) turnFromEdge(fish,delta);
      socialise(fish);
      fish.spread=THREE.MathUtils.damp(fish.spread,schoolSpread(fish),.8,delta);
      if (fish.behaviour.sync && fish.followers.length) fish.schoolHeading.lerp(fish.heading,1-Math.exp(-2.4*delta)).normalize();
      setTarget(fish,feeding,delta,day);
      // Rolling over to swim belly to a vault and back upright takes a second or so.
      const vaulted=fish.activity?.invert && fish.activity.until && time<fish.activity.until;
      fish.invert=THREE.MathUtils.damp(fish.invert,vaulted ? 1 : 0,1.8,delta);
      fish.kick=Math.max(0,fish.kick-delta*1.1);
      // Lying on the bed, or browsing low under a vault, a fish comes as low as its fins reach.
      const resting=(fish.activity?.low || fish.activity?.deep) && fish.activity.until ? Math.min(fish.height,fish.keel) : fish.height;
      fish.lowest=(fish.lowest ?? fish.height)+THREE.MathUtils.clamp(resting-(fish.lowest ?? fish.height),-1.5*delta,.9*delta);
      beforeMove.copy(fish.mesh.position);
      const yawBefore=fish.mesh.rotation.y;
      advance(fish,delta,day);
      drift(fish,delta);
      scull(fish,delta);
      if (options.edgeExits) crossEdge(fish);
      // Bottom dwellers rooting along the bed stir up the sand.
      if (puff && fish.behaviour.bed!==undefined && fish.random()<delta*(fish.id==='ray' ? .12 : .35)) {
        const {x,y,z}=fish.mesh.position;
        if (y-floorAt(x,z)<fish.height+fish.behaviour.bed+.25) puff(x,z,(fish.id==='ray' ? 1.4 : .55)*fish.mesh.scale.x);
      }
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
        // A mandarin sculls with its pectoral fins, the tail held almost still: the weaker the tail
        // beat, the wider the pectorals fan.
        if (fish.behaviour.dart) stroke.y=Math.min(stroke.y,.28);
        // The tail beats faster the faster the fish swims, from a slow hover beat to a full stroke.
        const pacing=THREE.MathUtils.clamp(.48+.34*Math.min(1.2,speed/fish.cruise)+.3*stroke.y,.48,1.12);
        stroke.x=(stroke.x+delta*fish.species.speed*(3.9+day*2.2)*pacing*(1+.55*burst))%TAU;
        // The flexible body curves into a turn, head and tail both towards the inside, and
        // straightens again as the turn eases off.
        // A courting guppy quivers its body into an S as it shimmies.
        const shimmy=fish.activity?.dance && fish.activity.until ? .3*Math.sin(time*9.5+fish.phase) : 0;
        if (stroke.isVector3 || stroke.isVector4) stroke.z=THREE.MathUtils.damp(stroke.z,
          THREE.MathUtils.clamp(-yawRate*.16,-.42,.42)+shimmy,6,delta);
        // The head swings towards where the fish means to go before the body has turned.
        if (stroke.isVector4) stroke.w=THREE.MathUtils.damp(stroke.w,fish.lead ?? 0,5,delta);
      }
      // A displaying betta spreads its fins and gill covers; a koi opens its mouth to the surface, or
      // to a floating flake it rises to.
      const stay=fish.activity, staying=stay?.until && time<stay.until;
      const floating=piece && piece.y>waterline-1.6 ? piece : null;
      const gulp=staying && stay.gulp ? .55+.45*Math.sin(time*4.6+fish.phase)
        : floating && fish.id==='koi' ? 1-THREE.MathUtils.smoothstep(mesh.position.distanceTo(floating),.8,2.6) : 0;
      fish.gape=THREE.MathUtils.damp(fish.gape,staying ? 0 : gulp,6,delta);
      const display=mesh.userData.display;
      if (display) {
        // A fish the cleaner shrimp works on (`cleaning` rises to 1 while it does) holds its mouth open,
        // breathing slowly, and spreads its gill covers and fins for it.
        const cleaning=mesh.userData.cleaning ?? 0;
        const breathe=cleaning*(.8+.2*Math.sin(time*2.3+fish.phase));
        display.x=THREE.MathUtils.damp(display.x,Math.max(staying && stay.kind==='display' ? 1 : 0,cleaning*.6),4,delta);
        display.y=THREE.MathUtils.damp(display.y,Math.max(gulp,breathe),7,delta);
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
      showPose(fish,delta);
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
    // A fish on its way to one of its haunts keeps its course, even towards a side of the view.
    if (fish.leader || fish.piece || fish.activity?.keep || fish.behaviour.patrol || (fish.exit && !fish.exit.returning) || time<fish.escapeUntil) return;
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
    if (!outOfSight(fish,position,off,width)) {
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

  function enterFromSide(fish) {
    const {mesh}=fish, position=mesh.position, z=position.z;
    const side=across(position.x,z)>=0 ? 1 : -1;
    step.set(viewCentre(z)+side*(visibleWidth(z)+fish.radius+.8),position.y,z);
    const rotation=new THREE.Euler(0,side>0 ? Math.PI : 0,0,'YZX');
    poseFishContact(fish.trial,step,rotation);
    if (!free(step,step,fish) || !clearContact(fish.trial,fish.trial.center)) return;
    position.copy(step);
    mesh.rotation.copy(rotation);
    const previous=fish.contact;
    fish.contact=fish.trial;
    fish.trial=previous;
    fish.previousCenter.copy(fish.contact.center);
    fish.heading.set(-side,0,0);
    fish.exit={ side, wrap:false, returning:true, since:time };
    fish.hiddenSince=time;
    fish.checkpoint.copy(position);
    lane(fish.goal,fish,fish.lane++);
  }

  // Out of sight measured on the real view where the scene can tell, else on the width at that depth.
  const outOfSight = (fish, position, off, width) => options.seen
    ? !options.seen(position,fish.contact.radius+.3) : Math.abs(off)-fish.contact.radius-.3>width;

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
      if (options.seen?.(step,fish.contact.radius+.3)) continue;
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
      // A decoration set down on a fish in the editor: the fish swims on out of it, keeping its pace,
      // instead of jumping to a free spot and starting again from a standstill.
      for(const fish of actors) {
        if(!fish.mesh.visible || clearContact(fish.contact,fish.contact.center)) continue;
        releaseFood(fish);
        fish.ghostUntil=Math.max(fish.ghostUntil,time+1.4);
        fish.checkpointAge=0; fish.reroute=0;
      }
    }
    advanceSubsteps(delta,1/30,.12,tick,day);
  }

  // A splash at the surface scares the nearest fish for a moment; a turtle pushing past
  // makes the fish in its way dart aside more gently.
  function startle(x, y, z, radius = 3.4, force = 1, except) {
    for (const fish of actors) {
      if (!fish.mesh.visible || fish===except || (except && fish.radius>except.radius)) continue;
      // A shrimp goby by its burrow darts into it at a scare anywhere over it: a touch on the glass above
      // it, a fish lunging by.
      if (fish.burrow && (fish.den || byBurrow(fish,2.6)) && Math.hypot(fish.mesh.position.x-x,fish.mesh.position.z-z)<radius) {
        if (!fish.den) hideAway(fish);
        continue;
      }
      const distance=fish.mesh.position.distanceTo(probe.set(x,y,z));
      if (distance>radius) continue;
      const strength=(1-distance/radius)*force;
      // A clownfish nestled in its anemone stays in the safety of the tentacles a little longer, and one
      // already rising out of them ducks back in.
      const stay=fish.activity;
      if (stay?.anemone && stay.until && time<stay.until) {
        stay.until=Math.max(stay.until,time+1.4)+strength*2;
        continue;
      }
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
