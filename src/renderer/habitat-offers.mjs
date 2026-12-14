import * as THREE from '../../node_modules/three/build/three.module.js';

// What each piece of furniture and each tall plant offers the animals, declared in one place: water to
// drink, a den to sleep or shelter in, warm stone to bask on, a nest for ants, light that draws the alien
// fliers at night, cover for frightened fish, an anchor for a spider's web, a current that carries the
// swimmers, a support that sags under a load, leaves, fibres or water that answer a passing animal.
// Species that use a piece in their own way (a chuckwalla in the talus, a turtle on the log) are listed in
// the locomotion's DEN_TYPES, BASK_TYPES and HAUNTS.
export const OFFERS = Object.freeze({
  water: ['clayBowl', 'springBowl', 'tapirPool', 'spring', 'clayLick'],
  den: ['burrow', 'cork', 'limestoneCave', 'cocoHide', 'mudHollow', 'clayPot', 'eelTrap', 'termite', 'tangle', 'cocoaPods', 'overhang'],
  rainCover: ['fanPalm', 'elephantEar', 'overhang'],
  dig: ['leafLitter', 'sandNest', 'tangle', 'burrow'],
  food: ['banana', 'elephantEar', 'cocoaPods', 'clayLick', 'shelfFungi'],
  bask: ['sunShelf', 'mesa', 'roadstone'],
  nest: ['sandNest', 'termite', 'burrow'],
  light: ['lantern', 'starfruit', 'ionGeode', 'crystalField', 'prism', 'orb'],
  fishCover: ['mangrove', 'eelTrap', 'clayPot', 'wetShelf', 'wetLog', 'rootBridge'],
  webAnchor: ['buttress', 'liana', 'figRoots', 'monkeyLadder', 'treeFern', 'banana', 'fanPalm', 'epiphyte'],
  current: ['spring', 'dam'],
  // Supports that sag under an animal's weight and swing back.
  sway: ['lianaBridge', 'liana', 'monkeyLadder'],
  // Ground pieces that answer an animal passing through or drinking: leaves that lift, nest fibres that
  // shiver, water that rings out.
  stir: ['leafLitter', 'riverCache', 'reedNest', 'tapirPool', 'clayBowl', 'springBowl'],
});

// The tank has a separate catalogue. A cleaner's position is a live reference,
// shared with the swimming fish even while the shrimp walks around its station.
export const TANK_OFFERS = Object.freeze({
  cleaningStation: ['cleaner'],
  host: ['anemone'],
  shelter: ['arch', 'wreck', 'ruins', 'boulders', 'driftwood', 'jar', 'sponge'],
});
export function aquariumHosts(scene) {
  const hosts=[];
  scene.traverse(node=>{ if(TANK_OFFERS.host.includes(node.name)) hosts.push(node); });
  return hosts;
}

// The pieces offering one thing, as a set of furniture names.
export function offering(kind) {
  return new Set(OFFERS[kind] ?? []);
}

// Everything one piece of furniture offers.
export function offersOf(name) {
  return [OFFERS,TANK_OFFERS].flatMap(table=>Object.keys(table).filter(kind=>table[kind].includes(name)));
}

// Sample the actual triangles once per placement, including the instance transform.
// A den is approached from the open end. Project a point just inside its lip
// onto the floor in locomotion. A drinker aims for the near edge of the water.
const samples=new WeakMap();
export function furnitureContact(node,kind,x,z) {
  if(!node.isObject3D || !node.children.length) return null;
  node.updateWorldMatrix(true,true);
  let sample=samples.get(node);
  if(!sample || !sample.matrix.equals(node.matrixWorld) || sample.kind!==kind) {
    sample={kind,matrix:node.matrixWorld.clone(),points:[]};
    samples.set(node,sample);
    const water=kind==='water', surface=water && node.getObjectByName('oval/gem');
    const target=surface || node;
    const box=new THREE.Box3().setFromObject(target);
    if(box.isEmpty()) return null;
    const ray=new THREE.Raycaster(), point=new THREE.Vector3();
    ray.ray.direction.set(0,-1,0);
    const radius=Math.hypot(box.max.x-box.min.x,box.max.z-box.min.z)*.55;
    const tube=['cork','mossLog','wetLog','forestLog','eelTrap'].includes(node.name);
    const axis=tube ? new THREE.Vector3(1,0,node.name==='eelTrap' ? 0 : .19) : new THREE.Vector3(0,0,1);
    axis.transformDirection(node.matrixWorld);
    const count=water ? 12 : tube ? 2 : 1;
    const center=box.getCenter(new THREE.Vector3());
    for(let i=0;i<count;i++) {
      if(water) axis.set(Math.cos(i*Math.PI/6),0,Math.sin(i*Math.PI/6));
      else if(i) axis.negate();
      // Search from the rim in. Skip a narrow strip at the edge for the
      // animal's footing and to keep the muzzle inside the waterline.
      let first=null;
      for(let j=16;j>=0;j--) {
        point.copy(water ? center : node.position).addScaledVector(axis,radius*j/16);
        ray.ray.origin.set(point.x,box.max.y+.1,point.z);
        const hit=ray.intersectObject(target,true)[0];
        if(!hit) continue;
        if(!first) { first=hit.point; continue; }
        first=hit.point;
        break;
      }
      if(first) sample.points.push(first);
    }
  }
  let best=null, nearest=Infinity;
  for(const p of sample.points) {
    const d=(p.x-x)**2+(p.z-z)**2;
    if(d<nearest) { nearest=d; best=p; }
  }
  return best;
}
