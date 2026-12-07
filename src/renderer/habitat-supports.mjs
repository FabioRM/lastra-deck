import * as THREE from '../../node_modules/three/build/three.module.js';

// Sample actual upward-facing triangles, once at scene creation. The same
// geometry supplies the route with photographs enabled or disabled.
export function habitatSupports(meshes, visibleWidth, floorAt) {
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
      if(kind==='wood') { start.set(0,-.40,0); end.set(0,.40,0); }
      else { start.set(-.56,0,0); end.set(.56,0,0); }
      start.applyMatrix4(matrix); end.applyMatrix4(matrix);
      const length=Math.hypot(end.x-start.x,end.z-start.z);
      if(length<.82 || Math.abs(end.y-start.y)>length*1.35 ||
        start.z< -15 || end.z< -15 || start.z>6.8 || end.z>6.8 ||
        Math.abs(start.x)>visibleWidth(start.z)*.90 || Math.abs(end.x)>visibleWidth(end.z)*.90) continue;
      probe.matrixWorld.copy(matrix);
      const points=[];
      for(let j=0;j<=8;j++) {
        origin.lerpVectors(start,end,j/8);
        ray.ray.origin.set(origin.x,Math.max(start.y,end.y)+8,origin.z);
        hits.length=0; probe.raycast(ray,hits);
        let top=null;
        for(const hit of hits) if(!top || hit.distance<top.distance) top=hit;
        if(!top || top.point.y<floorAt(origin.x,origin.z)+.09 || top.point.y>7.8) break;
        points.push(top.point);
      }
      if(points.length===9) paths.push({kind,points,length,center:points[4],taken:false});
    }
  }
  return paths;
}

// The supports offered by the furniture: rebuilt when a piece moves in the editor.
export function furnitureSupports(nodes,visibleWidth,floorAt) {
  const meshes=[];
  for(const node of nodes) node.traverse(part=>{ if(part.isInstancedMesh && part.userData.walkable) meshes.push(part); });
  return habitatSupports(meshes,visibleWidth,floorAt).map(path=>({...path,furniture:true}));
}

const climbers=new Set(['dayGecko','crestedGecko','leafGecko','electricGecko','greenAnole','treeSnail',
  'treeBoa','greenPython','tokay','greenIguana','eyelashViper','pinkToe','leafInsect','twigInsect',
  // The bark scorpion is the one scorpion that climbs, up the mesquite and the cork tube.
  'barkScorpion',
  // In the vivarium the milk and red-eyed tree frogs, the emerald swift, the bumblebee millipede and
  // both snails climb the moss log, the cork tower, the liana bridge, the roots and the cave.
  'milkFrog','redEye','emeraldSwift','bumbleMillipede','cubanSnail','forestSnail']);

// Whether an animal sits on supports at all: perching birds, rock-sitting reptiles and frogs, climbers.
export function usesSupports(actor,habitat) {
  const {form,id}=actor.info;
  return actor.info.group==='birds' && form!=='wader' && form!=='hummingbird' && actor.info.movement!=='hop'
    || habitat==='alien' && actor.info.group==='alienFliers'
    || habitat==='paludarium' && actor.info.movement!=='swim' && !['hover','flutter','soar'].includes(actor.info.movement)
    || habitat==='terrarium' && ['agama','gecko','iguana','tortoise'].includes(form)
    || form==='chameleon' || form==='monkey' || climbers.has(id);
}

export function findHabitatSupport(actor,paths,habitat,available,waterLevel=.38) {
  const {form,id}=actor.info;
  // Sails, orbs and petals settle on the alien spires, rings and trees as birds do on a branch.
  const alienFlier=habitat==='alien' && actor.info.group==='alienFliers';
  const canPerch=actor.info.group==='birds' && form!=='wader' && form!=='hummingbird' && actor.info.movement!=='hop' || alienFlier;
  const frog=habitat==='paludarium' && form==='frog';
  // On the paludarium's stony bank every land animal climbs the stones: crabs and salamanders clamber
  // over them, herons and water dragons stand on them, as they do in the wild.
  const shore=habitat==='paludarium' && actor.info.movement!=='swim' && !['hover','flutter','soar'].includes(actor.info.movement);
  const onRock=frog || shore || habitat==='terrarium' && ['agama','gecko','iguana','tortoise'].includes(form);
  const onWood=form==='chameleon' || form==='monkey' || climbers.has(id);
  // Every individual may use a support; each support still takes one animal at a time.
  if(!(canPerch || onRock || onWood)) return null;
  let best=null, nearest=Infinity;
  for(const path of paths) {
    if(path.taken || (!canPerch && path.kind!==(onRock?'rock':'wood')) ||
      path.length<Math.max(.8,actor.halfX*(canPerch?.72:1.55))) continue;
    if(frog && path.points.some(p=>p.y<waterLevel+.06)) continue;
    // Birds perch on rock in the desert and by the water (kingfisher, wagtail), on wood elsewhere.
    if(canPerch && path.kind==='rock' && !['terrarium','paludarium','alien'].includes(habitat)) continue;
    const p=path.center, distance=Math.hypot(actor.x-p.x,actor.z-p.z);
    if(distance<nearest && available(p)) {nearest=distance;best=path;}
  }
  if(best) best.taken=true;
  return best;
}

export function sampleHabitatSupport(route,t,out) {
  const index=THREE.MathUtils.clamp(t,0,1)*8,i=Math.min(7,Math.floor(index));
  return out.lerpVectors(route.points[i],route.points[i+1],index-i);
}
