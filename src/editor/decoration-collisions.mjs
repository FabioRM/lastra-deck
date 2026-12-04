import * as THREE from '../../node_modules/three/build/three.module.js';
import {aquariumResources,seededRandom} from '../renderer/aquarium-materials.mjs';
import {makeDecorations,positionDecoration} from '../renderer/aquarium-decorations.mjs';
import {floorAt as sand} from '../renderer/aquarium-habitat.mjs';
import {groundFunction,makeScenerySpecimen} from '../renderer/habitat-scenery.mjs';
import {meshColliders,overlapDepth} from '../renderer/habitat-colliders.mjs';

// The map and sliders also work when the WebGL preview is offscreen. Build the
// same seeded rigid parts on the CPU and reuse them throughout an edit gesture.
export function decorationPlacementGuard() {
  let signature,resources,models=[],floor,width;
  function geometry(model,item) {
    positionDecoration(model.root,item,floor,width);
    const parts=[],bounds=new THREE.Box3();
    model.root.traverse(node=>{
      if(!node.isMesh || !node.userData.solidHabitatPart) return;
      for(const shape of meshColliders(node,node.userData.collisionClusters)) {
        parts.push(shape); bounds.union(shape.box);
      }
    });
    return {parts,bounds};
  }
  function prepare(settings,items,ratio) {
    const {environment,seed,quality,depth}=settings;
    const key=JSON.stringify([environment,seed,quality,depth,ratio,items.map(item=>item.type)]);
    if(signature===key) return;
    resources?.dispose();
    for(const {root} of models) root.traverse(node=>{if(node.isInstancedMesh) node.dispose();});
    resources=aquariumResources();
    const water=environment==='aquarium';
    const lens=water ? {shallow:33,standard:35,deep:39}[depth] : 36;
    width=17.5*Math.tan(THREE.MathUtils.degToRad(lens/2))*ratio;
    floor=water?sand:groundFunction(environment);
    const nodes=water ? makeDecorations(new THREE.Group(),resources,{},floor,width,items,
      seededRandom(seed^72289),quality).nodes : items.map((item,index)=>makeScenerySpecimen(resources,{
      environment,type:'object',id:item.type,seed:seed^((index+1)*1933)}));
    models=nodes.map(root=>({root}));
    signature=key;
  }
  function penetration(a,b) {
    let depth=0;
    if(a.bounds.intersectsBox(b.bounds)) for(const first of a.parts) for(const second of b.parts) {
      depth=Math.max(depth,overlapDepth(first,second));
    }
    return depth;
  }
  return function fits(settings,items,index,candidate,ratio,adding=false) {
    prepare(settings,items,ratio);
    // Keep an older layout editable if an earlier version allowed overlapping solids.
    const current=items.map((item,i)=>{
      const model=models[i], key=[item.x,item.depth,item.size,item.rotation].join('/');
      if(model.key!==key) {model.shape=geometry(model,item);model.key=key;}
      return model.shape;
    });
    const moved=geometry(models[index],candidate);
    return current.every((other,i)=>i===index ||
      penetration(moved,other)<=(adding?0:penetration(current[index],other))+.012);
  };
}
