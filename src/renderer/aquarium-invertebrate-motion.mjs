import { TANK_OFFERS } from './habitat-offers.mjs';
import * as THREE from '../../node_modules/three/build/three.module.js';
import { floorAt } from './aquarium-habitat.mjs';
import { fishContact, poseFishContact } from './aquarium-fish-contact.mjs';

import { advanceSubsteps, limitedTurn, easedSpeed, declaredRest } from './motion-contract.mjs';

const TAU=Math.PI*2;
const GROUND=.034;
const PROFILES={
  nerite:     {speed:.44, stride:3.1, radius:.43, height:.29, feed:4.2, cover:.44, rest:1.9},
  turbo:      {speed:.49, stride:4.4, radius:.50, height:.36, feed:4.5, cover:.48, rest:1.6},
  conch:      {speed:.58, stride:4.5, radius:.59, height:.42, feed:5.3, cover:.23, rest:2.6, vault:true},
  cowrie:     {speed:.36, stride:3.6, radius:.50, height:.30, feed:4.1, cover:.65, rest:2.9},
  nudibranch: {speed:.34, stride:3.1, radius:.51, height:.32, feed:3.6, cover:.69, rest:1.8},
  octopus:    {speed:.94, stride:6.2, radius:.70, height:.70, feed:6.4, cover:.58, rest:3.8},
  cuttlefish: {speed:1.48,stride:8.4, radius:.90, height:.35, feed:8.6, cover:.28, rest:2.5, swim:true},
  scallop:    {speed:.91, stride:2.3, radius:.52, height:.56, feed:1.1, cover:.18, rest:8.0, hop:true},
  cleaner:    {speed:1.12,stride:5.6, radius:.40, height:.47, feed:6.5, cover:.53, rest:1.5, swim:true, lift:.84, notice:'clean'},
  cherry:     {speed:.94, stride:4.3, radius:.31, height:.36, feed:5.1, cover:.62, rest:1.1, swim:true, lift:.58, notice:'shy'},
  blueShrimp: {speed:.87, stride:4.2, radius:.34, height:.37, feed:5.2, cover:.69, rest:1.5, swim:true, lift:.62, notice:'shy'},
  pistol:     {speed:.79, stride:3.5, radius:.48, height:.41, feed:4.5, cover:.84, rest:2.1, notice:'shy'},
  hermit:     {speed:.71, stride:4.3, radius:.57, height:.50, feed:5.1, cover:.45, rest:1.7, sideways:.83, notice:'shy'},
  kelpCrab:   {speed:.90, stride:5.1, radius:.64, height:.43, feed:5.4, cover:.73, rest:1.3, sideways:1.23, notice:'display'},
  porcelain:  {speed:.55, stride:3.6, radius:.52, height:.40, feed:3.9, cover:.82, rest:2.4, sideways:1.11, filter:true, notice:'shy'},
  emerald:    {speed:.77, stride:4.5, radius:.57, height:.44, feed:5.3, cover:.63, rest:1.6, sideways:1.21, notice:'display'},
  lobster:    {speed:1.04,stride:6.1, radius:.76, height:.53, feed:6.1, cover:.77, rest:2.0, notice:'display'},
  // The crayfish raises its claws at a fish that comes close, the pom-pom crab shakes its anemones at it.
  crayfish:   {speed:1.05,stride:5.2, radius:.72, height:.52, feed:6.0, cover:.67, rest:1.7, notice:'display', wave:true},
  pomPom:     {speed:.62, stride:3.7, radius:.50, height:.44, feed:4.3, cover:.66, rest:1.5, sideways:1.17, notice:'display', wave:true},
  star:       {speed:.25, stride:2.8, radius:.43, height:.21, feed:3.3, cover:.35, rest:2.7},
  urchin:     {speed:.30, stride:3.2, radius:.43, height:.40, feed:3.8, cover:.56, rest:2.2, notice:'shy'},
  cucumber:   {speed:.23, stride:2.7, radius:.65, height:.29, feed:3.1, cover:.37, rest:2.8},
  featherStar:{speed:.30, stride:2.9, radius:.69, height:.67, feed:2.6, cover:.77, rest:4.3, filter:true, notice:'shy'},
  jelly:      {speed:.57, stride:5.8, radius:.89, height:1.25, feed:5.6, cover:0, rest:1.0, swim:true, drift:true},
};

const SEARCH_TURNS=[0,.35,-.35,.69,-.69,1.03,-1.03,1.43,-1.43,1.95,-1.95,Math.PI];
const OPENING_RANGES=[1,.53];
const SOCIAL=new Set(['retreat','display','approach','clean']);
const MOVING=new Set(['feed','roam','hop','retreat','approach','swim']);
// Where a sea star feels for the stone on a rock's top: the tips of its arms, along and across its way.
const STAR_SPREAD=[[1,0],[-1,0],[0,1],[0,-1]];
// Where it feels round a spot of stone for a flat stretch of the top, the nearest first.
const ROCK_STEPS=[[0,0],[.35,0],[-.35,0],[0,.35],[0,-.35],[.35,.35],[-.35,.35],[.35,-.35],[-.35,-.35],[.7,0],[-.7,0],[0,.7],[0,-.7]];

function leavesRoom(position,from,other,gap) {
  const distance=position.distanceToSquared(other);
  return distance>=gap*gap || Boolean(from && distance>from.distanceToSquared(other)+1e-6);
}

export function aquariumInvertebrateMotion(random,width,landmarks,food,options={}) {
  const {obstacles,visibleWidth=z=>width*(1-z/17.5),viewCentre=()=>0,waterline=7.25,swimmers=[],current=.74,
    visitors,swimmingContacts,cleaners,puff,shelters=[],scare,mark,habits:speciesHabits}=options;
  // Snails and slugs plough a furrow; walking crabs, shrimps and lobsters leave paired prints.
  const FURROWERS=new Set(['nerite','turbo','conch','cowrie','nudibranch','cucumber']);
  // The cuttlefish and the octopus stalk a small fish now and then and lunge; the fish scatters and
  // is never caught.
  const HUNTERS=new Set(['cuttlefish','octopus']);
  // Urchins, snails and the emerald crab graze the algae on the rocks, and the nudibranch the sponges
  // that grow on them: a rest by a rock is spent browsing it with small bites.
  const GRAZERS=new Set(['urchin','nerite','turbo','cowrie','emerald','nudibranch']);
  let clock=0;
  const prey=new THREE.Vector3();
  function stalk(animal) {
    animal.huntAt=clock+18+(animal.phase*5.3)%12;
    if (!swimmingContacts || animal.piece) return;
    const position=animal.node.position;
    let best=null, nearest=3.2*3.2;
    for (const [mesh,fish] of swimmingContacts) {
      if (!mesh.visible || !fish.behaviour || fish.radius>.75) continue;
      const distance=mesh.position.distanceToSquared(position);
      if (distance<nearest) { nearest=distance; best=mesh; }
    }
    if (!best) return;
    const floor=floorAt(best.position.x,best.position.z);
    fit(prey,animal,best.position.x,best.position.z,animal.profile.swim ? Math.max(.2,best.position.y-floor-GROUND) : 0);
    if (!path(animal,position,prey)) return;
    setCourse(animal,prey,'feed','hunt');
    animal.hunting={ mesh:best, until:clock+2.6 };
  }
  // Dens among the decorations: the octopus in an amphora or the ruins, the lobster and the crayfish
  // under the wreck, the ruins or the driftwood.
  const DENS={ octopus:['jar','ruins','wreck'], lobster:['wreck','ruins','driftwood'], crayfish:['driftwood','ruins','wreck'],
    nerite:['driftwood'], nudibranch:['sponge'] };
  function denFor(animal) {
    const kinds=DENS[animal.id];
    if (!kinds) return null;
    let best=null, nearest=Infinity;
    for (const node of shelters) {
      if (!kinds.includes(node.userData?.decoration)) continue;
      const distance=node.position.distanceToSquared(animal.node.position);
      if (distance<nearest) { nearest=distance; best=node; }
    }
    return best && { x:best.position.x, z:best.position.z, size:.45 };
  }
  const touched=new THREE.Vector3();
  const residents=[];
  const candidate=new THREE.Vector3(), middle=new THREE.Vector3(), a=new THREE.Vector3(), b=new THREE.Vector3();
  const best=new THREE.Vector3(), step=new THREE.Vector3(), mouth=new THREE.Vector3();
  const visitor=new THREE.Vector3();
  const bodyPosition=new THREE.Vector3(), bodyRotation=new THREE.Euler();
  const claims=new Set();
  const unclaimed=piece=>!claims.has(piece);
  // What a species does beyond roaming (the crustaceans' climbs, burrows, perches and shells) is
  // written elsewhere and reaches the motion through these few functions.
  const habits=speciesHabits?.({fit,path,clear,room,setCourse,restHere,release,clock:()=>clock});

  function fit(position, animal, x, z, altitude=0) {
    z=THREE.MathUtils.clamp(z,-18.3,9.1);
    // The view is off-centre: keep animals within what the camera actually sees, on both sides.
    const edge=Math.max(.30,visibleWidth(z)*.95-animal.radius*.32), middle=viewCentre(z);
    x=THREE.MathUtils.clamp(x,middle-edge,middle+edge);
    return position.set(x,Math.min(waterline-animal.height*2,floorAt(x,z)+GROUND+Math.max(0,altitude)),z);
  }

  function clear(animal,from,to) {
    if (!obstacles) return true;
    const center=animal.profile.drift ? -animal.height*.48 : animal.height;
    a.copy(from); a.y+=center;
    b.copy(to); b.y+=center;
    const height=animal.height*.94;
    if (obstacles.clear(a,b,animal.radius,height)) return true;
    // An animal that overlaps the scenery where it stands (it was let through rather than stopped) may
    // leave it: from its own place only the end of a move has to be free, not the sweep out.
    return from===animal.node.position && from!==to && !obstacles.clear(a,a,animal.radius,height)
      && obstacles.clear(b,b,animal.radius,height);
  }

  function path(animal, from, to) {
    // A crawler follows the sand height even when the two ends of the path sit on a slope.
    if (!clear(animal,to,to)) return false;
    if (animal.profile.swim || animal.profile.hop) return clear(animal,from,to);
    fit(middle,animal,(from.x+to.x)*.5,(from.z+to.z)*.5);
    return clear(animal,from,middle) && clear(animal,middle,to);
  }

  function room(animal,position,others,from) {
    for (const other of residents) {
      if (animal===other || !other.node.visible) continue;
      if (!leavesRoom(position,from,other.node.position,(animal.radius+other.radius)*.97)) return false;
    }
    for (const other of others) {
      // A sea star may climb right onto the mussel it is after.
      if (other===animal.prey) continue;
      const {node}=other;
      if (node.visible && !leavesRoom(position,from,node.position,animal.radius+node.scale.x*.36)) return false;
    }
    // Fish and turtles brush past instead of holding an invertebrate up.
    if (swimmingContacts) poseBody(animal,animal.trial,position);
    return true;
  }

  function poseBody(animal,contact,position) {
    bodyPosition.copy(position);
    bodyPosition.y+=animal.profile.drift ? -animal.height*.48 : animal.height;
    poseFishContact(contact,bodyPosition,bodyRotation);
  }

  function cruisingHeight(profile) {
    if (profile.drift) return 2.05+random()*2.33;
    if (profile.lift) return .11+random()*profile.lift;
    return profile.swim ? .49+random()*1.94 : 0;
  }

  function add(id,node,pose,shadow,x,z) {
    const profile=PROFILES[id];
    if (!profile) return false;
    const scale=node.scale.x;
    if (TANK_OFFERS.cleaningStation.includes(id)) cleaners?.push(node.position);
    const animal={id,profile,node,pose,shadow,phase:random()*TAU,
      radius:profile.radius*scale,height:profile.height*scale*.5,speed:profile.speed*(.86+random()*.29),
      bearing:random()*TAU, turnRate:0, pace:0, clearance:Infinity, time:random()*2, rest:random()*(profile.hop ? 5 : 1.1),
      goal:new THREE.Vector3(), detour:new THREE.Vector3(), anchor:new THREE.Vector3(), bypass:0,
      trail:[], mode:'rest', idea:'roam', piece:null, seek:random()*.32, bite:0,
      span:0, timer:0, stalled:0, nearbyTime:0, observe:.28+random()*.34, warning:0,
      side:random()<.5 ? -1 : 1, attention:null, size:scale, appear:1, hover:random()*TAU,
    };
    const body={center:0,half:[animal.radius*.82,animal.height,animal.radius*.82]};
    animal.contact=fishContact(body,1);
    animal.trial=fishContact(body,1);
    animal.velocity=new THREE.Vector3();
    const altitude=cruisingHeight(profile);
    const {position}=node;
    fit(position,animal,x,z,altitude);
    let placed=clear(animal,position,position) && room(animal,position,[]);
    for (let i=0; !placed && i<48; i++) {
      const spread=.64+Math.floor(i/7)*.95;
      const angle=animal.bearing+i*2.39996;
      fit(position,animal,x+Math.cos(angle)*spread,z+Math.sin(angle)*spread,altitude);
      placed=clear(animal,position,position) && room(animal,position,[]);
    }
    // Try the rest of the tank when the nearest bank is covered by coral or other animals.
    for (let i=0; !placed && i<160; i++) {
      const depth=8.7-26.2*((animal.phase/TAU+i*.618034)%1);
      const across=2*((animal.phase/TAU*.41+i*.414214)%1)-1;
      fit(position,animal,viewCentre(depth)+across*visibleWidth(depth)*.89,depth,altitude);
      placed=clear(animal,position,position) && room(animal,position,[]);
    }
    node.visible=placed;
    node.rotation.y=-animal.bearing;
    animal.retryIn=2.7+animal.phase*.3;
    animal.goal.copy(position);
    animal.anchor.copy(position);
    poseBody(animal,animal.contact,position);
    // The urchin's spines, which small fish can read from the visitors to shelter among: they reach
    // this far round the urchin's position, and their centre stands this high above it.
    if (id==='urchin') animal.spines={ reach:.5*scale, height:.19*scale };
    visitors?.push(animal);
    residents.push(animal);
    habits?.add(animal);
    return true;
  }

  function choose(animal,day,others) {
    const {profile,node}=animal;
    const position=node.position;
    animal.trail.push(position.clone());
    if (animal.trail.length>5) animal.trail.shift();
    // Now and then a sea star or a nerite crawls up onto a low rock: the star to lie on it a while, the
    // nerite to graze the film of algae on its top. Neither goes up the front glass.
    if (animal.id==='nerite' && seekRock(animal,others)) return true;
    if (animal.id==='star' && (seekMussels(animal,others) || seekRock(animal,others))) return true;
    if (animal.id==='featherStar' && seekSwim(animal,others)) return true;
    // Most take cover more by night; the octopus keeps to its den by day and comes out at night.
    const preferCover=random()<profile.cover*(animal.id==='octopus' ? (day>.4 ? 1.5 : .25) : 1+(1-day)*.65);
    const den=preferCover ? denFor(animal) : null;
    let highest=-Infinity, idea='roam';
    for (let trial=0; trial<24; trial++) {
      const bank=den && trial<5 ? den : preferCover && landmarks.length && trial<7 ? landmarks[Math.floor(random()*landmarks.length)] : null;
      const angle=animal.bearing+(trial+1)*2.39996+(random()-.5)*.8;
      const short=trial>=16;
      const distance=short ? .79+random()*1.33 : profile.stride*(.48+random()*.71);
      const altitude=cruisingHeight(profile);
      let x=bank ? bank.x+Math.cos(angle)*(bank.size*1.45+animal.radius+.8) : position.x+Math.cos(angle)*distance;
      let z=bank ? bank.z+Math.sin(angle)*(bank.size*1.31+animal.radius+.62) : position.z+Math.sin(angle)*distance;
      // A den out of reach is made for a stride at a time, so an animal that has wandered off comes home.
      const away=Math.hypot(x-position.x,z-position.z), most=profile.stride*1.3;
      if (bank && bank===den && away>most) {
        x=position.x+(x-position.x)/away*most;
        z=position.z+(z-position.z)/away*most;
      }
      fit(candidate,animal,x,z,altitude);
      const length=position.distanceTo(candidate);
      if (length<(short ? .56 : Math.max(.64,profile.stride*.26)) || length>profile.stride*1.58 ||
        !path(animal,position,candidate) || !room(animal,candidate,others)) continue;
      let recent=0;
      for (const point of animal.trail) recent+=Math.max(0,1-candidate.distanceTo(point)/3.1);
      const approach=Math.atan2(candidate.z-position.z,candidate.x-position.x);
      let crowd=0;
      if(options.smart?.()) {
        for(const other of residents) {
          if(other===animal || !other.node.visible) continue;
          // Prefer an unoccupied patch of substrate or column of water.
          crowd+=1/(.4+other.node.position.distanceToSquared(candidate));
        }
      }
      const score=-2*crowd+length*.28+Math.cos(approach-animal.bearing)*.37+random()*.45+(bank===den && den ? .9 : bank ? .46 : 0)-recent*.71;
      if (score<=highest) continue;
      highest=score;
      best.copy(candidate);
      idea=bank ? 'inspect' : 'roam';
    }
    if (highest===-Infinity) {
      if (findOpening(animal,others,animal.bearing+Math.PI*.79)) return true;
      restHere(animal,'inspect',.35+random()*.45);
      return false;
    }
    setCourse(animal,best,profile.hop ? 'hop' : 'roam',idea);
    return true;
  }

  function nearRock(position,reach) {
    return landmarks.some((rock)=>Math.hypot(rock.x-position.x,rock.z-position.z)<reach+(rock.size ?? 1)*1.45);
  }

  // Now and then a feather star lets go and swims a few metres, beating its arms, then settles again.
  function seekSwim(animal,others) {
    animal.swimAt??=25+animal.phase*5;
    if (clock<animal.swimAt) return false;
    animal.swimAt=clock+40+animal.phase*6;
    const position=animal.node.position;
    for (let trial=0; trial<8; trial++) {
      const angle=animal.bearing+trial*2.39996, distance=2.6+(trial%3)*.6;
      fit(candidate,animal,position.x+Math.cos(angle)*distance,position.z+Math.sin(angle)*distance);
      if (position.distanceTo(candidate)<2 || !path(animal,position,candidate) || !room(animal,candidate,others)) continue;
      setCourse(animal,candidate,'swim','roam');
      return true;
    }
    return false;
  }

  // A sea star now and then crawls to a mussel or an oyster close by and humps itself over it to feed;
  // the shell stays shut while the star is on it.
  function seekMussels(animal,others) {
    animal.prey=null;
    animal.wrapAt??=12+animal.phase*4;
    if (clock<animal.wrapAt) return false;
    animal.wrapAt=clock+30+animal.phase*5;
    const position=animal.node.position;
    let nearest=7*7;
    for (const other of others) {
      if ((other.id!=='mussel' && other.id!=='oyster') || !other.node.visible) continue;
      const distance=other.node.position.distanceToSquared(position);
      if (distance<nearest) { nearest=distance; animal.prey=other; }
    }
    if (!animal.prey) return false;
    fit(candidate,animal,animal.prey.node.position.x,animal.prey.node.position.z);
    if (!path(animal,position,candidate) || !room(animal,candidate,others)) {
      animal.prey=null;
      return false;
    }
    setCourse(animal,candidate,'roam','wrap');
    animal.timer=4+animal.span/animal.speed*2;
    return true;
  }

  // The top of whatever stands on the bed at a point (a rock, a coral head), or the bed itself, read from
  // the stone's own surface: the box that stands for a rounded stone in the sweeps reaches well above its
  // edges, and a star lying on the box would hang in the water there.
  function topAt(x,z) {
    const floor=floorAt(x,z);
    return obstacles?.surface ? obstacles.surface(x,z,floor) : floor;
  }

  // A sea star now and then crawls up onto a low rock close by, stays a while on its flat top and comes
  // down again the way it went, slowly. A nerite does the same, and grazes up there.
  function seekRock(animal,others) {
    animal.climbAt??=8+animal.phase*3;
    if (clock<animal.climbAt || !obstacles?.surface) return false;
    animal.climbAt=clock+50+animal.phase*8;
    const position=animal.node.position, reach=animal.radius*.8;
    // A spot on a flat top wide enough for the star: where the stone is low enough, the nearest such spot
    // round where the star feels it. The surface is the topmost stone at each point, so nothing hangs over it.
    const flatTop=(x,z)=>{
      const top=topAt(x,z), rise=top-floorAt(x,z);
      return rise>=.25 && rise<=1 && STAR_SPREAD.every(([dx,dz])=>Math.abs(topAt(x+dx*reach,z+dz*reach)-top)<.1) ? top : null;
    };
    // Feeling over a stone costs a few dozen soundings of the scenery: a handful of stones is enough for one look round.
    let stones=0;
    for (let trial=0; trial<30 && stones<4; trial++) {
      const angle=animal.bearing+trial*2.39996, distance=1.2+(trial%6)*.75;
      let x=position.x+Math.cos(angle)*distance, z=position.z+Math.sin(angle)*distance;
      if (topAt(x,z)-floorAt(x,z)<.25) continue;
      stones++;
      let top=null;
      for (const [dx,dz] of ROCK_STEPS) {
        top=flatTop(x+dx,z+dz);
        if (top===null) continue;
        x+=dx;
        z+=dz;
        break;
      }
      if (top===null) continue;
      // The foot of the rock on the star's side, the first spot of bare bed back the way it would come
      // where the star fits.
      const back=Math.atan2(position.z-z,position.x-x), away=Math.hypot(position.x-x,position.z-z);
      const bare=(at)=>topAt(at.x,at.z)-floorAt(at.x,at.z)<.02;
      let foot=null;
      for (let out=.2; out<away+.4 && !foot; out+=.1) {
        fit(candidate,animal,x+Math.cos(back)*out,z+Math.sin(back)*out);
        if (!bare(candidate) || !clear(animal,candidate,candidate)) continue;
        // An arm's length off the stone, so that at the foot the star lies flat on the sand with no arm
        // left on the rock, and is not slowed to a crawl against it on the way.
        fit(candidate,animal,x+Math.cos(back)*(out+animal.radius*.9+.15),z+Math.sin(back)*(out+animal.radius*.9+.15));
        if (bare(candidate) && clear(animal,candidate,candidate)) foot=candidate.clone();
      }
      if (!foot || !path(animal,position,foot) || !room(animal,foot,others)) continue;
      animal.rock={ foot, top:new THREE.Vector3(x,top,z) };
      setCourse(animal,foot,'roam','climb');
      animal.timer=4+animal.span/animal.speed*2;
      return true;
    }
    return false;
  }

  // Up the side of the rock, a while on its top, and down again. The star's height and tilt come from the
  // stone under the tips of its front and back arms and under its middle: it leans up against the rock
  // with its front arms on the top, draws itself over the edge, and lies flat on the top; coming down
  // it tips forward over the edge the same way. Height and tilt follow at a limited rate, and the star
  // slows while its body catches up with the stone, so nothing jumps.
  function climbRock(animal,delta) {
    const {node}=animal, position=node.position, c=animal.climb;
    if (c.phase==='top') {
      c.hold-=delta;
      animal.mode='rest';
      animal.pace=THREE.MathUtils.damp(animal.pace,0,4,delta);
      // A grazer up on the rock rasps at the algae on its top all the while it is there.
      if (GRAZERS.has(animal.id)) animal.bite=Math.max(animal.bite,c.hold);
      if (c.hold<=0) Object.assign(c,{ phase:'down', to:animal.rock.foot });
    } else {
      animal.mode='roam';
      const to=c.to, dx=to.x-position.x, dz=to.z-position.z, left=Math.hypot(dx,dz);
      // Right at its mark the way to it is no longer a direction: it keeps the one it came by.
      if (left>.05) animal.bearing=Math.atan2(dz,dx);
      const lag=Math.abs(c.height-position.y);
      const pace=animal.speed*.6*THREE.MathUtils.clamp(1-lag*6,.35,1);
      animal.pace=THREE.MathUtils.damp(animal.pace,pace,4,delta);
      const travel=Math.min(left,animal.pace*delta);
      if (left>1e-4) {
        position.x+=dx/left*travel;
        position.z+=dz/left*travel;
      }
      if (left-travel<.02) {
        // How long it stays on the top comes from its own phase and the clock, so the habitat's dice
        // are left as they were.
        if (c.phase==='up') Object.assign(c,{ phase:'top', hold:6+(animal.phase*7.3+clock*.61)%6 });
        // Back at the foot, once it lies on the sand again.
        else if (position.y-floorAt(position.x,position.z)-GROUND<.02) {
          animal.climb=null;
          animal.rock=null;
          restHere(animal,'rest',.6+animal.phase%.6);
          return true;
        } else if ((c.further=(c.further ?? 0)+1)<=4) {
          // Still up on an arm at the foot: it crawls on a little the same way rather than wait there.
          fit(candidate,animal,position.x+Math.cos(animal.bearing)*.3,position.z+Math.sin(animal.bearing)*.3);
          if (clear(animal,candidate,candidate)) c.to=candidate.clone();
          else c.sink=true;
        } else c.sink=true;
      }
    }
    // The stone under the tips of the arms along the way it faces, and under its middle; with no bare sand
    // to crawl on to, it settles through the stone onto the bed where it is, rather than hang on it.
    const reach=animal.radius*.9, cos=Math.cos(animal.bearing), sin=Math.sin(animal.bearing);
    const front=c.sink ? floorAt(position.x,position.z) : topAt(position.x+cos*reach,position.z+sin*reach);
    const back=c.sink ? front : topAt(position.x-cos*reach,position.z-sin*reach);
    const middle=c.sink ? front : topAt(position.x,position.z);
    c.height=Math.max(middle,(front+back)*.5)+GROUND;
    position.y+=THREE.MathUtils.clamp(c.height-position.y,-.35*delta,.35*delta);
    const tilt=Math.atan2(front-back,2*reach);
    node.rotation.z+=THREE.MathUtils.clamp(tilt-node.rotation.z,-1.2*delta,1.2*delta);
    const facing=-animal.bearing;
    node.rotation.y+=THREE.MathUtils.clamp(Math.atan2(Math.sin(facing-node.rotation.y),Math.cos(facing-node.rotation.y)),-2*delta,2*delta);
    return true;
  }

  function setCourse(animal,destination,mode,idea) {
    const position=animal.node.position;
    animal.goal.copy(destination);
    animal.span=Math.max(.3,position.distanceTo(destination));
    animal.mode=mode;
    animal.idea=idea;
    animal.timer=2.2+animal.span/animal.speed*1.67;
    animal.bypass=0;
    animal.stalled=0;
    animal.anchor.copy(position);
    animal.nearbyTime=0;
    // A hop measures its arc by the way it has come, starting from wherever the animal is in the water.
    animal.hopRun=0;
    animal.hopFrom=Math.max(0,position.y-floorAt(position.x,position.z)-GROUND);
  }

  function restHere(animal,mode,seconds) {
    animal.mode=mode;
    animal.rest=declaredRest(seconds,.1,mode==='wrap' ? 16 : 12);
    animal.bypass=0;
  }

  function release(animal) {
    if (animal.piece) claims.delete(animal.piece);
    animal.piece=null;
  }

  function findOpening(animal,neighbours,bearing) {
    const position=animal.node.position;
    const {profile}=animal;
    const altitude=profile.swim ? Math.max(.13,position.y-floorAt(position.x,position.z)+.41) : 0;
    for (const range of OPENING_RANGES) {
      for (const turn of SEARCH_TURNS) {
        const angle=bearing+turn*animal.side;
        const span=(.65+animal.radius*.29)*range;
        fit(candidate,animal,position.x+Math.cos(angle)*span,position.z+Math.sin(angle)*span,altitude);
        if (position.distanceToSquared(candidate)<span*span*.52 || !path(animal,position,candidate) ||
          !room(animal,candidate,neighbours,position)) continue;
        setCourse(animal,candidate,'retreat','inspect');
        return true;
      }
    }
    return false;
  }

  function backAway(animal, other, neighbours) {
    const position=animal.node.position;
    release(animal);
    animal.seek=.83;
    const bearing=Math.atan2(position.z-other.position.z,position.x-other.position.x);
    const profile=animal.profile;
    const floor=floorAt(position.x,position.z);
    const altitude=profile.swim ? Math.max(.11,position.y-floor+(profile.lift ?? 0)*.61) : 0;
    for (const turn of SEARCH_TURNS) {
      const angle=bearing+turn*animal.side;
      const distance=1.17+animal.radius;
      fit(candidate,animal,position.x+Math.cos(angle)*distance,position.z+Math.sin(angle)*distance,altitude);
      if (position.distanceToSquared(candidate)<.5 || !path(animal,position,candidate) ||
        !room(animal,candidate,neighbours,position)) continue;
      setCourse(animal,candidate,'retreat','inspect');
      return;
    }
    if (!findOpening(animal,neighbours,bearing)) restHere(animal,'shelter',.66);
  }

  // The fighting conch goes in vaults: it digs in the claw of its foot and heaves itself forward, then
  // gathers itself for the next, never quite coming to a halt.
  const vaulting=(animal)=>.2+2.4*Math.pow(Math.max(0,Math.sin((animal.time+animal.phase)*2.4)),3);

  // Sand stirred by the animals that work it: the conch kicks up a little with each vault and sifts it
  // with its snout at rest; the sea cucumber swallows it in front and lets it out behind.
  function sandWork(animal,delta) {
    const {position}=animal.node, size=animal.size, b=animal.bearing;
    const behind=(reach)=>[position.x-Math.cos(b)*reach*size,position.z-Math.sin(b)*reach*size];
    if (animal.id==='conch') {
      const surge=Math.sin((animal.time+animal.phase)*2.4);
      if (MOVING.has(animal.mode) && surge>.7 && !animal.kicked) {
        animal.kicked=true;
        puff(...behind(.32),.45*size);
      }
      if (surge<0) animal.kicked=false;
    }
    animal.siftAt=(animal.siftAt ?? animal.phase)-delta;
    if (animal.siftAt>0) return;
    animal.siftAt=animal.id==='conch' ? 2+animal.phase%1 : 2.6+animal.phase%1.2;
    if (animal.id==='conch') {
      if (!MOVING.has(animal.mode)) puff(...behind(-.48),.3*size);
      return;
    }
    puff(...behind(.66),.35*size);
    mark?.(...behind(.74),b,'cast',size);
  }

  // What an urchin turns its spines towards: the nearest fish, turtle or other animal close by.
  function threatTo(animal,delta) {
    animal.watch=(animal.watch ?? animal.phase%.3)-delta;
    if (animal.watch>0) return animal.threat;
    animal.watch=.3;
    const position=animal.node.position;
    let nearest=3.2*3.2;
    animal.threat=null;
    for (const node of [...swimmers,...residents.map((other)=>other.node)]) {
      if (node===animal.node || !node.visible) continue;
      const distance=node.position.distanceToSquared(position);
      if (distance<nearest) { nearest=distance; animal.threat=node.position; }
    }
    return animal.threat;
  }

  // The flame scallop claps away from a sea star that comes near, a couple of strides off.
  function avoidStars(animal,delta,neighbours) {
    animal.wary=(animal.wary ?? animal.phase%.4)-delta;
    if (animal.wary>0 || animal.mode==='retreat') return;
    animal.wary=.4;
    const position=animal.node.position;
    for (const other of residents) {
      if (other.id!=='star' || !other.node.visible) continue;
      const reach=animal.radius+other.radius+1.1;
      if (other.node.position.distanceToSquared(position)>reach*reach) continue;
      const bearing=Math.atan2(position.z-other.node.position.z,position.x-other.node.position.x);
      for (const turn of SEARCH_TURNS) {
        const angle=bearing+turn*animal.side, distance=2.1+animal.radius;
        fit(candidate,animal,position.x+Math.cos(angle)*distance,position.z+Math.sin(angle)*distance);
        if (!path(animal,position,candidate) || !room(animal,candidate,neighbours,position)) continue;
        release(animal);
        setCourse(animal,candidate,'retreat','inspect');
        animal.rest=0;
        return;
      }
      return;
    }
  }

  function canSee(animal,node) {
    if(!obstacles) return true;
    a.copy(animal.node.position); a.y+=animal.height;
    b.copy(node.position); b.y+=.10*node.scale.y;
    return obstacles.clear(a,b,.025,.025);
  }

  function observeNearby(animal,delta,neighbours) {
    if (!animal.profile.notice) return;
    animal.observe-=delta;
    animal.warning-=delta;
    if (animal.observe>0 || animal.warning>0) return;
    animal.observe=.32+random()*.22;
    const {node,profile,radius}=animal;
    const position=node.position;
    if (profile.notice==='clean') {
      if (animal.piece) return;
      let closest=10.2, guest=null;
      for (const fish of swimmers) {
        const distance=position.distanceToSquared(fish.position);
        if (!fish.visible || distance>=closest || fish.position.y-floorAt(fish.position.x,fish.position.z)>2.25 || !canSee(animal,fish)) continue;
        closest=distance;
        guest=fish;
      }
      if (!guest) return;
      const distance=Math.sqrt(closest);
      const margin=radius+guest.scale.x*.53+.27;
      if (distance<=margin+.33) {
        animal.attention=guest;
        restHere(animal,'clean',.87);
      } else {
        visitor.copy(position).lerp(guest.position,Math.min(.68,(distance-margin)/distance));
        fit(candidate,animal,visitor.x,visitor.z,Math.max(.28,visitor.y-floorAt(visitor.x,visitor.z)));
        if (!path(animal,position,candidate) || !room(animal,candidate,neighbours)) return;
        animal.attention=guest;
        setCourse(animal,candidate,'approach','clean');
      }
      animal.warning=3.1+random()*1.3;
      return;
    }

    let intrusion=1, rival=null;
    for (const other of residents) {
      if (other===animal || !other.node.visible || other.profile.drift) continue;
      const reach=radius+other.radius+.47;
      const closeness=position.distanceToSquared(other.node.position)/(reach*reach);
      if (closeness>=intrusion || !canSee(animal,other.node)) continue;
      intrusion=closeness;
      rival=other.node;
    }
    for (const fish of swimmers) {
      if (!fish.visible) continue;
      const reach=radius+fish.scale.x*.64+.51;
      const closeness=position.distanceToSquared(fish.position)/(reach*reach);
      if (closeness>=intrusion || !canSee(animal,fish)) continue;
      intrusion=closeness;
      rival=fish;
    }
    if (!rival) return;
    animal.attention=rival;
    animal.warning=2.1+random()*1.4;
    if (profile.notice==='display' && (profile.wave || !swimmers.includes(rival)) && !animal.piece) restHere(animal,'display',.54+random()*.24);
    else backAway(animal,rival,neighbours);
  }

  function sense(animal,delta,feeding) {
    const {profile,node}=animal;
    animal.seek-=delta;
    animal.bite=Math.max(0,animal.bite-delta);
    if (animal.piece && (!feeding || animal.piece.eaten || animal.piece.age>21 || animal.timer<=0)) {
      release(animal);
      restHere(animal,'inspect',.52+random()*.5);
      animal.seek=.65+random()*.60;
    }
    if (!feeding || animal.piece || animal.seek>0 || animal.bite>0 || SOCIAL.has(animal.mode)) return;
    animal.seek=.30+random()*.22;
    const kind=profile.hop || profile.filter ? 'sifter' : profile.swim && !profile.lift ? 'swimmer' : 'bed';
    const found=food.find(node.position,kind,profile.feed,Math.floor(animal.phase*9),unclaimed);
    if (!found) return;
    animal.piece=found;
    claims.add(found);
    animal.timer=profile.hop ? 1.8 : 4.8+profile.feed*.58;
    animal.mode=profile.hop ? 'inspect' : 'feed';
    animal.bypass=0;
    animal.stalled=0;
    animal.anchor.copy(node.position);
    animal.nearbyTime=0;
    // A feather star in mid-swim that turns to a morsel on the bed sinks to it over the way there.
    if (!profile.swim && !profile.hop) {
      const {position}=node;
      animal.hopRun=0;
      animal.hopFrom=Math.max(0,position.y-floorAt(position.x,position.z)-GROUND);
      animal.span=Math.max(.3,Math.hypot(found.x-position.x,found.z-position.z));
    }
  }

  function steer(animal,goal,others) {
    const {node,profile}=animal;
    const position=node.position;
    const length=Math.hypot(goal.x-position.x,goal.z-position.z);
    const bearing=length>.035 ? Math.atan2(goal.z-position.z,goal.x-position.x) : animal.bearing;
    const look=.74+animal.radius*.69+Math.max(animal.speed,animal.pace)*.94;
    const flight=profile.swim || profile.hop;
    const forward=Math.min(look,Math.max(.70,length));
    const x=position.x+Math.cos(animal.bearing)*forward, z=position.z+Math.sin(animal.bearing)*forward;
    fit(candidate,animal,x,z,flight ? position.y-floorAt(x,z)-GROUND : 0);
    const center=profile.drift ? -animal.height*.48 : animal.height;
    a.copy(position); a.y+=center;
    b.copy(candidate); b.y+=center;
    animal.clearance=obstacles ? obstacles.clearance(a,b,animal.radius,animal.height*.94) : Infinity;
    const clearAhead=animal.clearance>forward*.95 && room(animal,candidate,others,position);

    if (animal.bypass>0 && position.distanceToSquared(animal.detour)>.19 &&
      clear(animal,position,animal.detour) && room(animal,animal.detour,others,position)) {
      return Math.atan2(animal.detour.z-position.z,animal.detour.x-position.x);
    }
    const reach=Math.min(length,look);
    if (profile.swim || profile.hop) candidate.copy(position).lerp(goal,length>.035 ? Math.min(1,reach/length) : 1);
    else fit(candidate,animal,position.x+Math.cos(bearing)*reach,position.z+Math.sin(bearing)*reach);
    if (clearAhead && clear(animal,position,candidate) && room(animal,candidate,others,position)) return bearing;
    let score=-Infinity, answer=animal.bearing;
    for (const turn of SEARCH_TURNS) {
      const angle=bearing+turn;
      const stride=Math.max(1.27+animal.radius*.80,look);
      fit(candidate,animal,position.x+Math.cos(angle)*stride,position.z+Math.sin(angle)*stride,
        profile.swim ? Math.max(.55,position.y-floorAt(position.x,position.z)) : 0);
      if (position.distanceToSquared(candidate)<.17 || !path(animal,position,candidate) || !room(animal,candidate,others)) continue;
      const value=-candidate.distanceTo(goal)*.67+Math.cos(angle-animal.bearing)*.81;
      if (value<=score) continue;
      score=value;
      animal.detour.copy(candidate);
      answer=angle;
    }
    if (score>-Infinity) {
      animal.bypass=.91;
      return answer;
    }
    return bearing;
  }

  function move(animal,delta,day,others) {
    const {node,profile,goal}=animal;
    const position=node.position;
    const bearing=steer(animal,goal,others);
    const turn=Math.atan2(Math.sin(bearing-animal.bearing),Math.cos(bearing-animal.bearing));
    const oldBearing=animal.bearing;
    animal.turnRate=limitedTurn(animal.turnRate,turn,{response:4.7,maxRate:3.8,maxAccel:65,maxDecel:65,damping:8.5},delta);
    animal.bearing+=animal.turnRate*delta;
    // Crabs keep to their sideways scuttle whatever they are doing, so the body does not swing round each time.
    const movingSideways=Boolean(profile.sideways) && animal.mode!=='clean' && animal.mode!=='display';
    const facing=-animal.bearing+(movingSideways ? (profile.sideways ?? 0)*animal.side : 0);
    node.rotation.y+=Math.atan2(Math.sin(facing-node.rotation.y),Math.cos(facing-node.rotation.y))*Math.min(1,delta*4.8);
    const distance=position.distanceTo(goal);
    const driving=animal.speed*(.72+day*.28)*(animal.mode==='retreat' ? 1.85 : animal.mode==='feed' ? 1.31 : animal.mode==='swim' ? 1.7 : 1);
    const turning=1-Math.min(.37,Math.abs(turn)*.19);
    const braking=Math.sqrt(driving*5.0*Math.max(.016,animal.clearance-.06));
    // A floor on the approach speed: the animal reaches its spot instead of creeping ever slower towards it.
    const pace=Math.min(driving*turning,Math.max(driving*.32,braking),Math.max(distance*3.5,driving*.22));
    animal.pace=easedSpeed(animal.pace,pace,{accel:animal.speed*8,brake:animal.speed*9,damping:4.2},delta);
    // A scallop swims in spurts: each clap of the valves, as they close, drives it on; a jelly is driven
    // on as its bell contracts, except when it sinks after food, drifting steadily.
    const spurt=profile.hop ? .4+1.2*Math.max(0,-Math.cos((animal.time+animal.phase)*11.5))
      : profile.drift && !animal.piece ? node.userData.thrust ?? 1 : profile.vault ? vaulting(animal) : 1;
    const travel=Math.min(distance,animal.pace*delta*spurt);
    const tangent=(oldBearing+animal.bearing)*.5;
    let moved=tryStep(animal,tangent,travel,distance,delta,others);
    const correction=THREE.MathUtils.clamp(turn,-.46,.46);
    if (!moved) moved=tryStep(animal,tangent+correction,travel*.75,distance,delta,others);
    if (!moved && animal.stalled>.13) {
      for (const turn of SEARCH_TURNS) {
        const angle=bearing+turn*animal.side;
        if (!tryStep(animal,angle,Math.max(delta*.24,travel*.76),distance,delta,others)) continue;
        moved=true;
        break;
      }
    }
    if (!moved && travel>1e-5) {
      // Never stuck: with no clean step it moves on through, and keeps going for a moment.
      if (animal.time>=(animal.ghostUntil ?? -1)) animal.ghostUntil=animal.time+1.2;
      const length=Math.max(travel,animal.speed*.3*delta);
      const x=position.x+Math.cos(tangent)*length, z=position.z+Math.sin(tangent)*length;
      // A hopper keeps to its arc through it, instead of dropping to the bed for a frame.
      fit(step,animal,x,z,profile.swim ? Math.max(.08,position.y-floorAt(x,z)-GROUND) : hopLift(animal,length));
      moved=position.distanceToSquared(step)>1e-7;
    }
    if (!moved) {
      animal.stalled+=delta;
      animal.pace=THREE.MathUtils.damp(animal.pace,0,6.4,delta);
      return;
    }
    animal.stalled=0;
    if (profile.swim || profile.hop) node.rotation.z+=(THREE.MathUtils.clamp((step.y-position.y)*9,-.20,.20)-node.rotation.z)*delta*4.5;
    animal.hopRun=(animal.hopRun ?? 0)+Math.hypot(step.x-position.x,step.z-position.z);
    position.copy(step);
  }

  // How high a scallop's hop, or a feather star's swim, carries it after a step of this length: up and
  // down again over its leg, by the way it has come, so the arc never runs backwards; a leg begun in
  // mid-water starts from there. A feather star that shies away from a fish in mid-swim sinks back to the
  // bed over the way it backs off, rather than drop onto it in one frame.
  function hopLift(animal,length) {
    const height=animal.profile.hop ? .62 : animal.mode==='swim' ? Math.min(1.1,.36*animal.span) : 0;
    if (!height && !(animal.hopFrom>.001)) return 0;
    const progress=Math.min(1,((animal.hopRun ?? 0)+length)/animal.span);
    return (animal.hopFrom ?? 0)*(1-progress)+height*Math.sin(Math.PI*progress);
  }

  function tryStep(animal,bearing,travel,distance,delta,others) {
    const {node,profile,goal}=animal;
    const position=node.position;
    const drift=profile.drift ? current*delta*(.24+.12*Math.sin(animal.time*.76+animal.phase)) : 0;
    // A contracting jelly bell still carries it forward against the current.
    // Leave following flow and the drift between strokes alone.
    const forward=Math.cos(bearing);
    const push=drift*forward<0 && Math.abs(drift)>.60*travel ? Math.sign(drift)*.60*travel : drift;
    const x=position.x+forward*travel+push, z=position.z+Math.sin(bearing)*travel;
    let lift=0;
    if (profile.swim) {
      const wanted=THREE.MathUtils.clamp((goal.y-position.y)*delta*1.5,-travel*.8,travel*.8);
      // A cuttlefish getting up off the sand rises to swimming height smoothly, not in one step.
      const minimum=Math.min(profile.drift ? 1.32 : profile.lift ? .08 : .32,position.y-floorAt(x,z)-GROUND+delta*.6);
      lift=Math.max(minimum,position.y+wanted-floorAt(x,z)-GROUND);
    } else lift=hopLift(animal,travel);
    fit(step,animal,x,z,lift);
    // Other animals never hold a step up: they only steer where an animal heads next.
    return position.distanceToSquared(step)>1e-7 && clear(animal,position,step) && clear(animal,step,step);
  }

  let revision=obstacles?.revision;
  function animate(delta,day,others) {
    // The initial zero-time draw sets the bell, tentacles and emitters before the first frame.
    if (delta===0) return tick(0,day,others);
    advanceSubsteps(delta,1/30,.12,tick,day,others);
  }

  function tick(delta,day,others) {
    clock+=delta;
    const moved=revision!==obstacles?.revision;
    revision=obstacles?.revision;
    const feeding=food.active();
    for (const animal of residents) {
      // A star up on a rock is on the stone, not wedged in it.
      if(moved && animal.node.visible && !animal.climb && !clear(animal,animal.node.position,animal.node.position)) {
        const origin=animal.node.position;
        animal.node.visible=false;
        animal.retryIn=0;
        release(animal);
        for(let i=1;i<=32;i++) {
          const angle=animal.bearing+i*2.39996,radius=animal.radius+.48*Math.sqrt(i);
          fit(candidate,animal,origin.x+Math.cos(angle)*radius,origin.z+Math.sin(angle)*radius,
            Math.max(0,origin.y-floorAt(origin.x,origin.z)-GROUND));
          if(!clear(animal,candidate,candidate) || !room(animal,candidate,others)) continue;
          origin.copy(candidate); animal.anchor.copy(candidate); animal.goal.copy(candidate);
          animal.node.visible=true; animal.timer=0; animal.appear=0; break;
        }
      }
      if (!animal.node.visible) {
        animal.retryIn-=delta;
        if(animal.retryIn>0) continue;
        animal.retryIn=2.7+animal.phase*.3;
        for(let i=0;i<24;i++) {
          const z=8.7-random()*26.2;
          fit(candidate,animal,viewCentre(z)+(random()*2-1)*visibleWidth(z)*.89,z,cruisingHeight(animal.profile));
          if(!clear(animal,candidate,candidate) || !room(animal,candidate,others)) continue;
          animal.node.position.copy(candidate); animal.anchor.copy(candidate);
          animal.goal.copy(candidate); poseBody(animal,animal.contact,candidate);
          animal.node.visible=true; animal.appear=0; break;
        }
        if(!animal.node.visible) continue;
      }
      const {node,profile,pose,goal,shadow}=animal;
      const position=node.position;
      // An animal that reappears grows in over half a second instead of popping into view.
      if (animal.appear<1) {
        animal.appear=Math.min(1,animal.appear+delta*2.2);
        node.scale.setScalar(animal.size*animal.appear*animal.appear*(3-2*animal.appear));
      }
      animal.timer-=delta;
      animal.bypass-=delta;
      animal.rest-=delta;
      // An animal busy with a habit (up a stem, in its burrow, on a fish) neither feeds nor shies away.
      const busy=habits?.busy(animal) || Boolean(animal.climb);
      if (!busy) sense(animal,delta,feeding);
      if (!busy) observeNearby(animal,delta,others);
      if (animal.id==='scallop') avoidStars(animal,delta,others);
      if (HUNTERS.has(animal.id)) {
        animal.huntAt??=18+(animal.phase*7.1)%14;
        if (!animal.hunting && clock>=animal.huntAt && !feeding) stalk(animal);
        const hunt=animal.hunting;
        if (hunt) {
          const {x,y,z}=hunt.mesh.position;
          if (hunt.mesh.position.distanceTo(position)<1.4+animal.radius || clock>hunt.until || !hunt.mesh.visible) {
            if (hunt.mesh.position.distanceTo(position)<2.6) scare?.(x,y,z,2.4);
            animal.hunting=null;
          }
        }
      }
      if (animal.mode==='display' && animal.rest<=0 && animal.attention) backAway(animal,animal.attention,others);
      const piece=animal.piece;
      if (piece) {
        const feedingAltitude=profile.swim ? Math.max(profile.lift ? .08 : .32,piece.y-floorAt(piece.x,piece.z)-GROUND) : 0;
        if (!profile.hop) fit(goal,animal,piece.x,piece.z,feedingAltitude);
        const nose=animal.radius*.63;
        mouth.set(position.x+Math.cos(animal.bearing)*nose,position.y+animal.height*.58,position.z+Math.sin(animal.bearing)*nose);
        if (food.consume(piece,mouth,profile.hop ? .72 : .41+animal.radius*.21)) {
          release(animal);
          animal.seek=.95+random()*.65;
          animal.bite=.85;
          restHere(animal,'inspect',.7+random()*.7);
        }
      }
      // A habit may move the animal itself this frame: a climb, a perch, a burrow, a ride on a fish.
      const driven=(animal.climb ? climbRock(animal,delta) : false) || (habits?.drive(animal,delta,day,others) ?? false);
      let moving=!driven && MOVING.has(animal.mode);
      if (moving && position.distanceToSquared(animal.anchor)>.27) {
        animal.anchor.copy(position);
        animal.nearbyTime=0;
      }
      if (moving) animal.nearbyTime+=delta;
      const blocked=animal.stalled>.69 || animal.nearbyTime>2.2+.60/animal.speed;
      if (moving && blocked && !animal.piece && findOpening(animal,others,animal.bearing+animal.side*.73)) {
        animal.stalled=0;
      } else if (moving && (animal.timer<=0 || blocked || (!animal.piece &&
        position.distanceToSquared(goal)<Math.min(.065,animal.span*animal.span*.13)))) {
        if (animal.piece) animal.seek=1.2+random()*.74;
        release(animal);
        animal.stalled=0;
        const response=blocked ? 'inspect' : animal.idea;
        // At the foot of its rock a star or a nerite starts up it, even if the rock slowed it to a crawl.
        if (animal.idea==='climb' && animal.rock && Math.hypot(position.x-animal.rock.foot.x,position.z-animal.rock.foot.z)<.6) {
          animal.climb={ phase:'up', to:animal.rock.top, height:position.y };
          animal.rest=.1;
        }
        else if (response==='wrap' && animal.prey) restHere(animal,'wrap',9+animal.phase);
        else restHere(animal,['roam','wrap'].includes(response) ? 'rest' : response,blocked ? .42+random()*.43 : profile.rest*(.36+random()*.67));
        // The cuttlefish's rests are long enough for it to settle on the sand.
        if (animal.id==='cuttlefish' && animal.mode==='rest') animal.rest*=3.2;
        if (GRAZERS.has(animal.id) && !blocked && nearRock(position,animal.radius+1.1)) animal.bite=animal.rest;
        // The nerite also rasps the film of algae on driftwood, and the nudibranch browses a sponge,
        // lingering over them.
        const wood=(animal.id==='nerite' || animal.id==='nudibranch') && !blocked && denFor(animal);
        if (wood && Math.hypot(wood.x-position.x,wood.z-position.z)<animal.radius+2) animal.bite=animal.rest*=2.4;
        moving=false;
      }
      if (!driven && !moving && !animal.piece && animal.rest<=0) {
        moving=habits?.choose(animal,day,others) || choose(animal,day,others);
      }
      if (moving) move(animal,delta,day,others);
      else if (!driven) {
        animal.pace*=Math.max(0,1-delta*4.8);
        animal.turnRate=THREE.MathUtils.damp(animal.turnRate,0,8.5,delta);
        const guest=animal.attention;
        if ((animal.mode==='clean' || animal.mode==='display') && guest?.visible) {
          const angle=Math.atan2(guest.position.z-position.z,guest.position.x-position.x);
          const turn=Math.atan2(Math.sin(-angle-node.rotation.y),Math.cos(-angle-node.rotation.y));
          node.rotation.y+=turn*Math.min(1,delta*4.8);
        }
        if (profile.swim) {
          // Swimmers tread water at rest: a slow bob and a drift with the current (strong for jellies,
          // slight for shrimps) instead of hanging still.
          animal.hover+=delta;
          const bob=Math.cos(animal.hover*1.4)*.045*delta;
          const x=position.x+(profile.drift ? current*delta*.2 : current*delta*.03), z=position.z;
          // A resting cuttlefish sinks slowly to lie on the sand, where it takes on its colours.
          const settle=animal.id==='cuttlefish' && animal.mode==='rest';
          const height=settle ? Math.max(.04,position.y-floorAt(x,z)-GROUND-delta*.45) : position.y+bob-floorAt(x,z)-GROUND;
          const lowest=Math.min(profile.drift ? 1.32 : profile.lift ? .08 : .32,position.y-floorAt(x,z)-GROUND+delta*.6);
          fit(step,animal,x,z,Math.max(settle ? .04 : lowest,height));
          // Overlapping the scenery, it keeps treading water there rather than hanging still in it.
          if (clear(animal,position,step) && clear(animal,step,step) || !clear(animal,position,position)) position.copy(step);
          // With no sand to settle on below it, it swims on instead of hanging in mid water.
          else if (settle) animal.rest=Math.min(animal.rest,.25);
        }
        if (!profile.swim && position.y>floorAt(position.x,position.z)+GROUND) {
          fit(step,animal,position.x,position.z,Math.max(0,position.y-floorAt(position.x,position.z)-GROUND-delta*.91));
          if (clear(animal,position,step) && clear(animal,step,step) && room(animal,step,others,position)) position.copy(step);
        }
        node.rotation.z*=Math.max(0,1-delta*3.1);
      }
      if (shadow) shadow.position.y=(floorAt(position.x,position.z)-position.y+.018)/node.scale.y;
      if (visitors) {
        animal.velocity.copy(animal.contact.center);
        poseBody(animal,animal.contact,position);
        animal.velocity.subVectors(animal.contact.center,animal.velocity).multiplyScalar(delta>0 ? 1/delta : 0);
      }
      animal.time+=delta*(.49+Math.min(1.7,animal.pace)*1.08);
      animal.alarm=Math.max(0,(animal.alarm ?? 0)-delta);
      if (mark && !profile.swim && !profile.hop && position.y-floorAt(position.x,position.z)<GROUND+.12) {
        const furrow=FURROWERS.has(animal.id);
        animal.markFrom??=position.clone();
        if (animal.markFrom.distanceTo(position)>(furrow ? .11 : .17)*animal.size) {
          mark(position.x,position.z,animal.bearing,furrow ? 'furrow' : 'print',animal.size*(furrow ? 1.2 : 1));
          animal.markFrom.copy(position);
        }
      }
      if (animal.mode==='wrap' && animal.prey) animal.prey.shut=Math.max(animal.prey.shut ?? 0,.4);
      if (puff && (animal.id==='conch' || animal.id==='cucumber')) sandWork(animal,delta);
      pose(animal.time+animal.phase,day,animal.bite>0 || (profile.hop&&Boolean(animal.piece)),animal.mode,
        Math.min(1,animal.pace/animal.speed),animal.alarm>0,animal.id==='urchin' ? threatTo(animal,delta) : animal.gesture);
    }
  }

  // A touch close by: crabs, shrimps and the cephalopods back away from it; the octopus squirts ink
  // and the cuttlefish blanches as it goes.
  function startle(x, z, radius=2.8) {
    for (const animal of residents) {
      const position=animal.node.position;
      // A star or a snail on a rock clings to it.
      if (!animal.node.visible || animal.climb || Math.hypot(position.x-x,position.z-z)>radius) continue;
      if (habits?.startle(animal,x,z)) continue;
      touched.set(x,position.y,z);
      backAway(animal,{position:touched},residents);
      animal.rest=0;
      animal.alarm=1.6;
      if (animal.id==='octopus') puff?.(position.x,position.z,1.6,'#20182a',position.y+.45*animal.node.scale.y);
    }
  }

  return {add,animate,startle};
}
