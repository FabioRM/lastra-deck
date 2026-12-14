import * as THREE from '../../node_modules/three/build/three.module.js';
import { offering } from './habitat-offers.mjs';

// Lianas and the monkey ladder: a monkey hangs from them by its hands and feet, so a stretch shorter
// than its body will do.
const SWAY=offering('sway');

// Sample actual upward-facing triangles, once at scene creation. The same
// geometry supplies the route with photographs enabled or disabled.
export function habitatSupports(meshes, visibleWidth, floorAt, minLength=.82) {
  const paths=[], probe=new THREE.Mesh(), ray=new THREE.Raycaster();
  const matrix=new THREE.Matrix4(), end=new THREE.Vector3(), start=new THREE.Vector3();
  const origin=new THREE.Vector3(), hits=[];
  ray.ray.direction.set(0,-1,0);
  for(const mesh of meshes) {
    const kind=mesh.userData.walkable;
    if(!kind || !mesh.isInstancedMesh) continue;
    mesh.updateWorldMatrix(true,false);
    probe.geometry=mesh.geometry; probe.material=mesh.material;
    for(let i=0;i<mesh.count;i++) {
      mesh.getMatrixAt(i,matrix); matrix.premultiply(mesh.matrixWorld);
      const arch=mesh.userData.archLine;
      if(arch) { start.copy(arch[0]); end.copy(arch[8]); }
      else if(kind==='wood') { start.set(0,-.40,0); end.set(0,.40,0); }
      else { start.set(-.56,0,0); end.set(.56,0,0); }
      start.applyMatrix4(matrix); end.applyMatrix4(matrix);
      const length=Math.hypot(end.x-start.x,end.z-start.z);
      if(length<minLength || Math.abs(end.y-start.y)>length*1.35 ||
        start.z< -15 || end.z< -15 || start.z>6.8 || end.z>6.8 ||
        Math.abs(start.x)>visibleWidth(start.z)*.90 || Math.abs(end.x)>visibleWidth(end.z)*.90) continue;
      probe.matrixWorld.copy(matrix);
      const points=[];
      for(let j=0;j<=8;j++) {
        if(arch) origin.copy(arch[j]).applyMatrix4(matrix);
        else origin.lerpVectors(start,end,j/8);
        ray.ray.origin.set(origin.x,Math.max(start.y,end.y)+8,origin.z);
        hits.length=0; probe.raycast(ray,hits);
        let top=null;
        for(const hit of hits) if(!top || hit.distance<top.distance) top=hit;
        if(!top || top.point.y<floorAt(origin.x,origin.z)+.09 || top.point.y>7.8) break;
        points.push(top.point);
      }
      if(points.length===9) {
        const path={kind,points,length,center:points[4],taken:false};
        if(arch) { path.piece='rootArch'; path.only='riverKingfisher'; }
        paths.push(path);
      }
    }
  }
  return paths;
}

// The supports offered by the furniture: rebuilt when a piece moves in the editor.
// The monkey ladder leans too steeply and flexes too much to be found as walkable wood: its climb runs up
// the middle, between the ends of its two rails (the two longest rods), from the foot to the top.
const LADDERS=new Set(['monkeyLadder']);
function ladderPath(node,visibleWidth,floorAt) {
  const rails=[], matrix=new THREE.Matrix4();
  node.updateWorldMatrix(true,true);
  node.traverse(part=>{
    if(!part.isInstancedMesh) return;
    part.geometry.computeBoundingBox();
    const {min,max}=part.geometry.boundingBox;
    for(let i=0;i<part.count;i++) {
      part.getMatrixAt(i,matrix); matrix.premultiply(part.matrixWorld);
      const a=new THREE.Vector3(0,min.y,0).applyMatrix4(matrix), b=new THREE.Vector3(0,max.y,0).applyMatrix4(matrix);
      rails.push(a.y<=b.y ? [a,b] : [b,a]);
    }
  });
  rails.sort((p,q)=>q[0].distanceTo(q[1])-p[0].distanceTo(p[1]));
  if(rails.length<2) return null;
  const foot=rails[0][0].clone().add(rails[1][0]).multiplyScalar(.5), top=rails[0][1].clone().add(rails[1][1]).multiplyScalar(.5);
  foot.y=Math.max(foot.y,floorAt(foot.x,foot.z)+.02);
  if(Math.abs(foot.x)>visibleWidth(foot.z)*.9 || Math.abs(top.x)>visibleWidth(top.z)*.9 || foot.z<-15 || foot.z>6.8) return null;
  const points=Array.from({length:9},(_,j)=>new THREE.Vector3().lerpVectors(foot,top,j/8));
  return {kind:'wood',points,length:foot.distanceTo(top),center:points[4],taken:false,furniture:true,piece:node.name,node,steep:true};
}

// Sample the face of the kapok and the underside of the granite arch.
// Neither surface is an upward-facing walking path.
function climbingFace(node,visibleWidth) {
  const arch=node.name==='overhang', points=[], ray=new THREE.Raycaster();
  node.updateWorldMatrix(true,true);
  const bounds=new THREE.Box3().setFromObject(node);
  const height=bounds.max.y-node.position.y;
  for(let i=0;i<9;i++) {
    const u=i/8;
    if(arch) {
      ray.ray.origin.set((u-.5)*.8, .16, 0).applyMatrix4(node.matrixWorld);
      ray.ray.direction.set(0,1,0);
    } else {
      ray.ray.origin.set(0,0,3).applyMatrix4(node.matrixWorld);
      ray.ray.origin.y+=height*(.18+u*.72);
      ray.ray.direction.set(0,0,-1).transformDirection(node.matrixWorld);
    }
    const hit=ray.intersectObject(node,true).find(h=>arch || h.object.name==='rod/wood' && h.instanceId===0);
    if(!hit || Math.abs(hit.point.x)>visibleWidth(hit.point.z)*.89 || hit.point.z>6.2 || hit.point.z< -13) return null;
    points.push(hit.point);
  }
  return {kind:'wood',points,length:points[0].distanceTo(points[8]),center:points[4],taken:false,
    furniture:true,piece:node.name,node,steep:!arch,ceiling:arch,only:arch?'tokay':'marmoset'};
}
// Rail centres and radii match the two bamboo uprights and the main cork trunk.
// The front surface gives adhesive feet a continuous route even on a vertical pole.
function geckoRails(node,visibleWidth,paths) {
  const bamboo=node.name==='bamboo';
  node.updateWorldMatrix(true,false);
  for(const side of [-1,1]) {
    const points=[];
    for(let i=0;i<9;i++) {
      const t=.14+.095*i;
      const p=bamboo ? new THREE.Vector3(side*.37,1.88*t,.47-.9*t+.074) :
        new THREE.Vector3(-.13+.21*t+.16*side,1.12*t,-.07*t+.266);
      points.push(p.applyMatrix4(node.matrixWorld));
    }
    if(points.some(p=>Math.abs(p.x)>visibleWidth(p.z)*.88 || p.z>6 || p.z< -13)) continue;
    const accepts=bamboo ? ['dayGecko','electricGecko'] : ['dayGecko','leafGecko','electricGecko'];
    paths.push({points,length:points[0].distanceTo(points[8]),center:points[4],node,piece:node.name,
      only:'geckos',accepts,kind:'wood',steep:true,furniture:true,taken:false});
  }
}
// A hop has to end on the stone itself. Select the most level strip on the
// actual rotated mesh, rejecting gaps, vertical faces and buried fragments.
function hoppingStrip(node,only,visibleWidth,floorAt) {
  node.updateWorldMatrix(true,true);
  const ray=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0));
  let best,score=-Infinity;
  for(const across of [false,true]) for(const offset of [0,.24,-.24]) {
    const points=[];
    let low=Infinity,high=-Infinity;
    for(let i=-4;i<=4;i++) {
      const along=i*.084;
      ray.ray.origin.set(across?offset:along,5,across?along:offset).applyMatrix4(node.matrixWorld);
      const p=ray.intersectObject(node,true)[0]?.point;
      if(!p || p.y<floorAt(p.x,p.z)+.06 || p.z>6 || p.z< -14 || Math.abs(p.x)>visibleWidth(p.z)*.90) break;
      low=Math.min(low,p.y); high=Math.max(high,p.y);
      points.push(p);
    }
    if(points.length!==9 || high-low>.48*node.scale.y) continue;
    const value=low-(high-low);
    if(value>score) {
      score=value;
      best={points,length:points[0].distanceTo(points[8]),center:points[4],node,piece:node.name,
        kind:'rock',only,furniture:true,taken:false};
    }
  }
  return best;
}

export function furnitureSupports(nodes,visibleWidth,floorAt) {
  // Each path keeps the piece it belongs to and its name, so a liana or a ladder can answer the load and
  // an animal on it is not held up by the piece itself.
  const paths=[];
  for(const node of nodes) {
    if(['meteor','crystalField','fault'].includes(node.name)) {
      const path=hoppingStrip(node,node.name==='crystalField'?'plasmaHopper':'pulseHopper',visibleWidth,floorAt);
      if(path) paths.push(path);
    }
    if(node.name==='sandArch' || node.name==='mesa') {
      // The top spans separate stone instances. Sample their shared upper
      // envelope along the arch, or across the crown of the sandstone butte.
      node.updateWorldMatrix(true,true);
      const arch=node.name==='sandArch', points=[];
      const ray=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0));
      for(let j=0;j<=8;j++) {
        const x=arch ? -.96+.24*j : -.94+.13*j;
        ray.ray.origin.set(x,5,arch?0:.07).applyMatrix4(node.matrixWorld);
        const hit=ray.intersectObject(node,true)[0];
        if(!hit || hit.point.y<floorAt(hit.point.x,hit.point.z)+.09) break;
        points.push(hit.point);
      }
      if(points.length===9 && points.every(p=>Math.abs(p.x)<visibleWidth(p.z)*.90 && p.z<6.8 && p.z> -15)) {
        paths.push({points,length:points[0].distanceTo(points[8]),center:points[4],node,piece:node.name,
          kind:'rock',only:arch?'desertIguana':'redAgama',furniture:true,taken:false});
      }
    }
    if(node.name==='brushwood' || node.name==='cork') {
      // The dry snag's trunk and the upper inside wall of the hollow tube.
      // A scorpion can walk them even when a horizontal ray finds no ledge.
      node.updateWorldMatrix(true,false);
      const ceiling=node.name==='cork';
      const points=Array.from({length:9},(_,i)=>{
        const t=.1+.1*i;
        return (ceiling ? new THREE.Vector3(-1.1+2.21*t,.64+.1*t,-.20+.41*t)
          : new THREE.Vector3(-.13+.21*t,1.96*t,.14-.07*t)).applyMatrix4(node.matrixWorld);
      });
      paths.push({points,length:points[0].distanceTo(points[8]),center:points[4],node,piece:node.name,
        kind:'wood',only:'barkScorpion',ceiling,steep:!ceiling,furniture:true,taken:false});
    }
    // Alternate shelves around the central stem. Each is a short landing
    // strip, not a walkable rock for a larger animal.
    if(node.name==='lichenShelf') {
      node.updateWorldMatrix(true,false);
      for(const i of [1,3,5,7]) {
        const angle=i*2.4, x=.29*Math.cos(angle), z=.29*Math.sin(angle);
        const points=Array.from({length:9},(_,j)=>new THREE.Vector3(x+(j-4)*.078,.255+.15*i,z).applyMatrix4(node.matrixWorld));
        paths.push({points,length:points[0].distanceTo(points[8]),center:points[4],node,piece:node.name,
          kind:'rock',only:'mossHopper',furniture:true,taken:false});
      }
    }
    // The highest point of a narrow hoop or beacon is wide enough for a floating
    // animal but is not a walkable ledge. Keep the anchors in the model's space.
    const tip=({ringWreck:[.04,2.25,-.28],signalRelic:[0,2.22,0],relay:[0,2.22,0]})[node.name];
    if(tip) {
      node.updateWorldMatrix(true,false);
      const center=new THREE.Vector3(...tip).applyMatrix4(node.matrixWorld);
      const points=Array.from({length:9},(_,i)=>new THREE.Vector3(tip[0]+(i-4)*.06,tip[1],tip[2]).applyMatrix4(node.matrixWorld));
      paths.push({points,length:points[0].distanceTo(points[8]),center,node,piece:node.name,
        kind:'beacon',furniture:true,taken:false});
    }
    if(node.name==='corkTower' || node.name==='bamboo') geckoRails(node,visibleWidth,paths);
    if(node.name==='corkTower') {
      // Up the front of the cork, then out onto the bough. Keep one reservation across the elbow.
      const points=Array.from({length:9},(_,i)=>{
        const t=i/4;
        return (i<=4 ? new THREE.Vector3(-.09+.14*t,.18+.78*t,.27-.06*t)
          : new THREE.Vector3(.05+.89*(t-1),.96+.135*(t-1),.21+.06*(t-1))).applyMatrix4(node.matrixWorld);
      });
      if(points.every(p=>Math.abs(p.x)<visibleWidth(p.z)*.88 && p.z<=6 && p.z>=-13))
        paths.push({points,length:points[0].distanceTo(points[4])+points[4].distanceTo(points[8]),
          center:points[4],node,piece:node.name,only:'milkFrog',kind:'wood',steep:true,furniture:true,taken:false});
    }
    if(node.name==='buttress' || node.name==='overhang') {
      const face=climbingFace(node,visibleWidth);
      if(face) paths.push(face);
    }
    if(LADDERS.has(node.name)) { const path=ladderPath(node,visibleWidth,floorAt); if(path) paths.push(path); continue; }
    const meshes=[];
    node.traverse(part=>{ if(part.isInstancedMesh && part.userData.walkable) meshes.push(part); });
    for(const path of habitatSupports(meshes,visibleWidth,floorAt,node.name==='stepping'?.38:.82))
      paths.push({...path,furniture:true,piece:node.name,node});
  }
  return paths;
}

const climbers=new Set(['dayGecko','crestedGecko','leafGecko','electricGecko','greenAnole','treeSnail',
  'treeBoa','greenPython','tokay','greenIguana','eyelashViper','pinkToe','leafInsect','twigInsect','jungleNymph',
  // The bark scorpion is the one scorpion that climbs, up the mesquite and the cork tube.
  'barkScorpion',
  // In the vivarium the milk and red-eyed tree frogs, the emerald swift, the bumblebee millipede and
  // both snails climb the moss log, the cork tower, the liana bridge, the roots and the cave; so do the sun
  // beetle and the spotted flower chafer, which in the wild go about on bark and stems after sap and flowers.
  'milkFrog','redEye','emeraldSwift','bumbleMillipede','cubanSnail','forestSnail','sunBeetle','flowerChafer',
  // The African giant millipede climbs too, but only wood as long as its whole body (SPECIES_GRIP).
  'giantMillipede',
  // The Asian weaver ant runs along the roots, the branches and the vine bridge, in file as along the rims
  // of the leaves it weaves together.
  'weaverAnt',
  // In the rainforest the Hercules beetle, which in the wild climbs trunks after sap and rotting fruit, goes
  // up the kapok's buttress roots and the lianas.
  'hercules','rainbowStag','splendidLeaf']);

// Walkers of the terrarium that go up onto its rocks besides the lizards and the tortoises: the blue
// death-feigning beetle, which in the wild clambers over the stones of its desert.
const ROCK_WALKERS=new Set(['blueBeetle']);
const rockSitter=(actor,habitat)=>habitat==='alien' && ['mossHopper','plasmaHopper','pulseHopper'].includes(actor.info.id)
  || habitat==='vivarium' && actor.info.id==='forestSnail' || habitat==='terrarium'
  && (['agama','gecko','iguana'].includes(actor.info.form) || actor.info.id==='pancakeTortoise' || ROCK_WALKERS.has(actor.info.id));

// Whether an animal sits on supports at all: perching birds, rock-sitting reptiles and frogs, climbers.
export function usesSupports(actor,habitat) {
  const {form,id}=actor.info;
  return actor.info.group==='birds' && form!=='wader' && form!=='hummingbird' && actor.info.movement!=='hop'
    || habitat==='alien' && actor.info.group==='alienFliers'
    || habitat==='paludarium' && actor.info.movement!=='swim' && !['hover','flutter','soar'].includes(actor.info.movement)
    || rockSitter(actor,habitat)
    || form==='chameleon' || form==='monkey' || climbers.has(id);
}

// Whether a stretch is long enough to hold the animal: a perching bird needs less than its body, a
// monkey hanging from a liana less still, and a climber one and a half body lengths. In the vivarium
// the branches of the furniture are short beside its chameleons and geckos: there a climber grips a
// stretch about as long as its body, head and tail reaching past the ends, as a chameleon does at the
// tip of a twig (GRIP, a share of half the body).
const GRIP={ vivarium:.8 };
// A green python lies on a branch in bends that hang down on either side of it, holding on with them, and
// needs a stretch of less than half its length; so does the emerald tree boa, its double in the rainforest,
// and the eyelash viper, which waits on its branch coiled up (about three metres long at the scene's scale,
// it found no branch long enough for a climber of its length).
// The African giant millipede, longer than any root that reaches the vivarium's floor, lies along the wood
// from head to tail and needs a stretch as long as its whole body, the moss log: up a shorter root its hind
// half hung in the air past the low end, its legs walking on nothing.
const SPECIES_GRIP={ greenPython:.45, treeBoa:.45, eyelashViper:.45, giantMillipede:2 };
// A green iguana lies along a branch with its long tail hanging off it, wherever it lives: it grips by its
// body, a stretch as long as its fore half (BODY_GRIP, a share of it). The desert iguana and the chuckwalla
// lie the same on the terrarium's rocks, the tail hanging down the flank: measured with the tail, no rock
// was long enough for them and they never got on one.
const BODY_GRIP={ greenIguana:1, desertIguana:1.2, chuckwalla:1.2 };
export function divingLedge(actor,path) {
  return actor.info.id==='waterSkink' && path.piece==='stepping'
    || actor.info.id==='waterDragon' && (path.piece==='wetShelf' || path.piece==='rootBridge');
}
export function holdsAnimal(actor,path,perching=false,habitat=null) {
  if(actor.info.id==='mossHopper') return path.piece==='lichenShelf' && path.only==='mossHopper';
  if(actor.info.id==='pulseHopper' || actor.info.id==='plasmaHopper') return path.only===actor.info.id;
  const hanging=actor.info.form==='monkey' && SWAY.has(path.piece), id=actor.info.id;
  if(path.kind==='beacon') return actor.info.group==='alienFliers';
  if(path.kind==='leaf') return path.only===id;
  if(path.accepts) return path.accepts.includes(id) && path.length>actor.front;
  if(path.only) return path.only===id && path.length>actor.front;
  if(id==='twigInsect' && path.piece==='epiphyte') return path.length>=.76*actor.scale;
  if((id==='squirrelMonkey' || id==='greenIguana' || id==='splendidLeaf') && path.piece==='liana') return path.length>=.65*actor.scale;
  // The tail can overhang the ledge. Only the span between the feet needs support.
  if(divingLedge(actor,path)) return path.length>=(id==='waterSkink'?.48:.62)*actor.scale;
  if(id==='greenHeron' && path.kind==='wood') return path.length>=.76*actor.scale;
  // A red-claw crosses sideways. Only the width of its shell needs a foothold,
  // not the full reach of its pincers, which hang across the root.
  if(id==='redClawCrab' && path.kind==='wood' && path.piece==='mangrove') return path.length>=.8*actor.scale;
  // Where the habitat grips by the body (GRIP), a long tail hanging off the end does not count: the body is
  // measured by its fore half, a little more.
  const grip=!perching && !hanging && (BODY_GRIP[id]!==undefined || SPECIES_GRIP[id]===undefined && GRIP[habitat]!==undefined);
  const half=grip && actor.front ? Math.min(actor.halfX,1.25*actor.front) : actor.halfX;
  return path.length>=Math.max(.8,half*(perching?.72:hanging?.6:SPECIES_GRIP[id] ?? BODY_GRIP[id] ?? GRIP[habitat] ?? 1.55));
}

export function findHabitatSupport(actor,paths,habitat,available,waterLevel=.38,preference) {
  const {form,id}=actor.info;
  // Sails, orbs and petals settle on the alien spires, rings and trees as birds do on a branch.
  const alienFlier=habitat==='alien' && actor.info.group==='alienFliers';
  const canPerch=actor.info.group==='birds' && form!=='wader' && form!=='hummingbird' && actor.info.movement!=='hop' || alienFlier;
  const frog=habitat==='paludarium' && form==='frog';
  // On the paludarium's stony bank every land animal climbs the stones: crabs and salamanders clamber
  // over them, herons and water dragons stand on them, as they do in the wild.
  const shore=habitat==='paludarium' && actor.info.movement!=='swim' && !['hover','flutter','soar'].includes(actor.info.movement);
  const onRock=frog || shore || rockSitter(actor,habitat);
  const onWood=form==='chameleon' || form==='monkey' || climbers.has(id);
  // Every individual may use a support; each support still takes one animal at a time.
  if(!(canPerch || onRock || onWood)) return null;
  let best=null, nearest=Infinity;
  for(const path of paths) {
    const ledge=divingLedge(actor,path);
    // A flooded support is still valid for shrimp, but never a bird perch.
    if(habitat==='paludarium' && (canPerch || id==='yellowWagtail') && path.center.y<waterLevel+.025) continue;
    if(ledge && path.center.y<waterLevel+.025) continue;
    const root=path.kind==='wood' && (id==='redClawCrab' && path.piece==='mangrove'
      || id==='greenHeron' && (!path.piece || path.piece==='rootBridge' || path.piece==='wetLog'));
    if(path.taken || (!canPerch && !root && !ledge && path.kind!==(onRock?'rock':'wood')) || !holdsAnimal(actor,path,canPerch,habitat)) continue;
    if(root && path.points.some(p=>p.y<waterLevel-actor.wadeDepth)) continue;
    if(frog && path.points.some(p=>p.y<waterLevel+.06)) continue;
    // Birds perch on rock in the desert and by the water (kingfisher, wagtail), on wood elsewhere.
    if(canPerch && path.kind==='rock' && !['terrarium','paludarium','alien'].includes(habitat)
      && !(path.piece==='clayLick' && (id==='scarletMacaw' || id==='blueMacaw'))) continue;
    const p=path.center, distance=Math.hypot(actor.x-p.x,actor.z-p.z)+(preference?.(path) ?? 0);
    if(distance<nearest && available(p,path)) {nearest=distance;best=path;}
  }
  if(best) best.taken=true;
  return best;
}

export function sampleHabitatSupport(route,t,out) {
  const index=THREE.MathUtils.clamp(t,0,1)*8,i=Math.min(7,Math.floor(index));
  return out.lerpVectors(route.points[i],route.points[i+1],index-i);
}
