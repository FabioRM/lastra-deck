import * as THREE from '../node_modules/three/build/three.module.js';
import { habitatShadows } from '../src/renderer/habitat-shadows.mjs';
import { movingHabitatLights } from '../src/renderer/habitat-local-light.mjs';
import { makeHabitatFauna } from '../src/renderer/habitat-fauna.mjs';
import { aquariumResources, seededRandom } from '../src/renderer/aquarium-materials.mjs';

// Compare linear framebuffer values with an identical camera and animal pose.
// The blocker stays outside the camera, so the first difference can only be on the animal.
export function measureAnimalShadows(canvas) {
  const size=256, resources=aquariumResources();
  const scene=new THREE.Scene(), renderer=new THREE.WebGLRenderer({canvas});
  const target=resources.keep(new THREE.WebGLRenderTarget(size,size));
  const camera=new THREE.OrthographicCamera(-1.3,1.3,1.3,-1.3,.01,50);
  camera.position.set(0,2,6); camera.lookAt(0,.35,0);
  const animal=makeHabitatFauna({scene,resources,habitat:'terrarium',stock:{leopardGecko:1},
    width:5,floorAt:()=>0,random:seededRandom(442),quality:'balanced'});
  const mesh=animal.meshes[0];
  const identity=new THREE.Matrix4();
  mesh.setMatrixAt(0,identity); mesh.instanceMatrix.needsUpdate=true;
  const sun=new THREE.DirectionalLight('white',2);
  sun.position.set(-5,5,4);
  Object.assign(sun.shadow.camera,{left:-5,right:5,bottom:-5,top:5,near:.1,far:30});
  sun.shadow.camera.updateProjectionMatrix();
  scene.add(sun,sun.target,new THREE.AmbientLight('white',.06));
  const source={position:sun.position.clone(),color:new THREE.Color('white'),radius:18,power:120,visible:()=>true};
  const moveLight=movingHabitatLights(scene,[source],1);
  const stone=new THREE.Mesh(resources.keep(new THREE.BoxGeometry(2,2,2)),resources.keep(new THREE.MeshStandardMaterial()));
  stone.position.copy(sun.position).multiplyScalar(.5);
  scene.add(stone);
  const bed=new THREE.Mesh(resources.keep(new THREE.PlaneGeometry(14,14)),resources.keep(new THREE.MeshStandardMaterial({color:'white'})));
  bed.rotation.x=-Math.PI/2; bed.receiveShadow=true; bed.visible=false; scene.add(bed);
  const shadows=habitatShadows(renderer,scene,sun,resources,'balanced',[mesh]);
  shadows.configure('dynamic');
  renderer.setRenderTarget(target);
  function capture() {
    renderer.shadowMap.needsUpdate=true;
    renderer.render(scene,camera);
    const pixels=new Uint8Array(size*size*4);
    renderer.readRenderTargetPixels(target,0,0,size,size,pixels);
    return pixels;
  }
  function difference(lit,shaded) {
    let light=0,lost=0,xMoment=0,count=0;
    for(let i=0;i<lit.length;i+=4) {
      const brightness=lit[i]+lit[i+1]+lit[i+2];
      const delta=Math.max(0,brightness-shaded[i]-shaded[i+1]-shaded[i+2]);
      light+=brightness;
      if(delta<4) continue;
      lost+=delta; xMoment+=(i/4%size+.5)*delta; count++;
    }
    return {pixels:count,loss:lost/Math.max(1,light),centroid:xMoment/Math.max(1,lost)/size};
  }
  const result={};
  try {
    for(const light of ['sun','glow']) {
      sun.intensity=light==='sun'?2:0;
      moveLight(0,light==='glow'?1:0);
      stone.castShadow=false; const lit=capture();
      stone.castShadow=true; result[light]=difference(lit,capture());
      if(result[light].pixels<150 || result[light].loss<.15) throw new Error(light+' did not shade animal '+JSON.stringify(result));
    }
    stone.visible=false; bed.visible=true;
    camera.position.set(0,8,0); camera.up.set(0,0,-1); camera.lookAt(0,0,0);
    Object.assign(camera,{left:-3,right:3,bottom:-3,top:3}); camera.updateProjectionMatrix();
    mesh.setMatrixAt(0,identity.makeTranslation(0,.65,0)); mesh.instanceMatrix.needsUpdate=true;
    for(const x of [-3,3]) {
      source.position.set(x,3,.5); moveLight(0,1);
      mesh.castShadow=false; const lit=capture();
      mesh.castShadow=true; result[x]=difference(lit,capture());
    }
    if(result[-3].pixels<80 || result[3].pixels<80 || result[-3].centroid-result[3].centroid<.13)
      throw new Error('Animal shadow did not follow glow '+JSON.stringify(result));
    return result;
  } finally {
    renderer.setRenderTarget(null);
    scene.traverse(node=>{node.shadow?.dispose(); if(node.isInstancedMesh) node.dispose();});
    resources.dispose(); renderer.dispose();
  }
}
