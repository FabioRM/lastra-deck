import * as THREE from '../node_modules/three/build/three.module.js';
import { makeHabitatAnimalGeometry } from '../src/renderer/habitat-animal-geometry.mjs';
import { aquariumResources, seededRandom } from '../src/renderer/aquarium-materials.mjs';
import { fishSpecimen, FISH_IDS } from '../src/renderer/aquarium-fish.mjs';
import { makeRays } from '../src/renderer/aquarium-ray.mjs';
import { makeInhabitants } from '../src/renderer/aquarium-inhabitants.mjs';
import { makeTurtles } from '../src/renderer/aquarium-turtles.mjs';
import { createFoodSimulation } from '../src/renderer/aquarium-feeding.mjs';
import { floorAt } from '../src/renderer/aquarium-habitat.mjs';
import { createAquarium } from '../src/renderer/aquarium-scene.mjs';
import { createLandHabitat } from '../src/renderer/habitat-scene.mjs';

const { normalizeAquarium, activeHabitat } = window.LastraAquariumSettings;

function specimen(resources, habitat, id, quality) {
  if (habitat !== 'aquarium') {
    const species = window.LastraHabitatFauna.SPECIES[habitat][id];
    return new THREE.Mesh(makeHabitatAnimalGeometry(resources, species, quality), resources.keep(new THREE.MeshBasicMaterial()));
  }
  const scene = new THREE.Scene(), uniforms = { tankTime: {value: 0}, tankFlow: {value: .74} };
  if (FISH_IDS.includes(id)) return fishSpecimen(resources, uniforms, id, quality);
  if (id === 'ray') return makeRays(scene, resources, uniforms, seededRandom(3), 1, quality)[0].node;
  const settings = normalizeAquarium({ quality, turtleVisits:'resident', stock:{[id]:1} });
  if (settings.stock.greenTurtle || settings.stock.hawksbill) {
    makeTurtles(scene, resources, uniforms, settings, seededRandom(3), z => 9*(1-z/17.5), { waterline:7.25 })(0, 1);
  } else {
    const food = createFoodSimulation({ random:seededRandom(5), floor:floorAt });
    makeInhabitants(scene, resources, uniforms, settings, seededRandom(41), 10, [], food, {})(1, 1/30, 1);
  }
  return scene.children.find(node => node.isGroup);
}

// Use a single material to compare outlines alone. Both views use the same scale for a given animal.
export function silhouettes(habitat, stock, quality) {
  const side = 128, ids = Object.keys(stock), masks = [];
  const renderer = new THREE.WebGLRenderer({ antialias:false });
  renderer.setSize(side, side);
  const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-1,1,1,-1,.01,100);
  scene.overrideMaterial = new THREE.MeshBasicMaterial({ side:THREE.DoubleSide });
  const sheet = document.createElement('canvas');
  sheet.width = 5*side*2;
  sheet.height = Math.ceil(ids.length/5)*(side+22);
  const ctx = sheet.getContext('2d', { willReadFrequently:true });
  ctx.fillStyle = '#111820';
  ctx.fillRect(0,0,sheet.width,sheet.height);
  ctx.fillStyle = 'white';
  ctx.font = '14px system-ui';
  try {
    for (const [index,id] of ids.entries()) {
      const resources = aquariumResources();
      const node = specimen(resources, habitat, id, quality);
      if (!node) throw new Error('Missing specimen ' + id);
      scene.add(node);
      node.visible = true;
      node.position.set(0,0,0);
      node.quaternion.identity();
      const box = new THREE.Box3().setFromObject(node);
      const center = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
      const extent = Math.max(size.x,size.y,size.z)*.54;
      if (!(extent > 0)) throw new Error('Empty bounds ' + id);
      camera.zoom = 1/extent;
      camera.updateProjectionMatrix();
      const x = index%5*side*2, y = Math.floor(index/5)*(side+22);
      for (const top of [0,1]) {
        camera.position.copy(center);
        camera.position[top ? 'y' : 'z'] += 10;
        camera.up.set(0,1-top,-top);
        camera.lookAt(center);
        renderer.render(scene,camera);
        ctx.drawImage(renderer.domElement,x+top*side,y);
      }
      const pixels = ctx.getImageData(x,y,side*2,side).data;
      const mask = new Uint8Array(side*side*2);
      for (let i=0;i<mask.length;i++) mask[i] = Number(pixels[4*i] > 127);
      if (!mask.includes(1)) throw new Error('Empty silhouette ' + id);
      masks.push(mask);
      ctx.fillText(id,x+6,y+side+16);
      scene.remove(node);
      node.traverse(part => { if (part.isInstancedMesh) part.dispose(); });
      resources.dispose();
    }
  } finally {
    scene.overrideMaterial.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
  const pairs = [];
  for (let i=0;i<ids.length;i++) for (let j=0;j<i;j++) {
    const a=masks[i], b=masks[j];
    let both=0, either=0;
    for(let k=0;k<a.length;k++) { both += a[k]&b[k]; either += a[k]|b[k]; }
    pairs.push({ a:ids[i], b:ids[j], overlap:both/either });
  }
  pairs.sort((a,b) => b.overlap-a.overlap);
  return { count:ids.length, comparisons:pairs.length, closest:pairs.slice(0,5), sheet:sheet.toDataURL() };
}

export async function gallery(habitat, stock, quality) {
  const base = normalizeAquarium({ environment:habitat, quality });
  const settings = { ...base, ...activeHabitat(base), stock, seed:32356, turtleVisits:'resident',
    plantsOnly:false, shadows:'dynamic', smartAnimals:true };
  const canvas = document.querySelector('canvas'), output = document.createElement('canvas');
  output.width = 2560;
  output.height = 720;
  const ctx = output.getContext('2d');
  const create = habitat === 'aquarium' ? createAquarium : createLandHabitat;
  const scene = await create(canvas,settings,()=>true,{stillCamera:true});
  const images = {};
  try {
    scene.configure(settings);
    for(const phase of ['day','night']) {
      scene.setLight({day:Number(phase==='day'), twilight:0, moon:.65});
      for(const textures of [true,false]) {
        await scene.setTextures(textures);
        scene.draw(0);
        ctx.drawImage(canvas,0,0,output.width,output.height);
        images[phase+'-'+(textures?'on':'off')] = output.toDataURL('image/jpeg',.92);
      }
    }
    return { images, size:[canvas.width,canvas.height] };
  } finally { scene.dispose(); }
}
