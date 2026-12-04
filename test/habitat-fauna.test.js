'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { SPECIES, STOCK } = require('../src/shared/habitat-fauna');

test('hoppers travel in the air and hold the landing between jumps', async () => {
  const { habitatLocomotion } = await import('../src/renderer/habitat-locomotion.mjs');
  const { seededRandom } = await import('../src/renderer/aquarium-materials.mjs');
  const actors = [], shape = { x:.47, z:.23, minY:0, maxY:.33, reach:.52, parts:[] };
  const sim = habitatLocomotion({ actors, random:seededRandom(17), width:12, visibleWidth:() => 12,
    habitat:'terrarium', floorAt:() => 0, decorations:[], staticObstacles:[] });
  const info = SPECIES.terrarium.jerboa;
  sim.start({ info, x:-3, z:0, scale:info.size, heading:0, bank:1 }, shape);
  sim.attract(4,0);
  const actor = actors[0];
  let flights = 0, restingFrames = 0;
  for (let frame=0; frame<300; frame++) {
    const phase = actor.jumpPhase, x = actor.x, z = actor.z;
    sim.update(1/30,1);
    if (actor.jumpPhase < 1) {
      assert.ok(actor.y > actor.base);
      if (phase === 1) flights++;
    } else if (phase === 1 && actor.jumpWait > 0) {
      assert.ok(Math.hypot(actor.x-x,actor.z-z) < 1e-8);
      restingFrames++;
    }
  }
  assert.ok(flights >= 3 && restingFrames >= 6);
});

async function route(t, habitat, speciesId, obstacle, floor, channelZ, generated=false) {
  const THREE = await import('../node_modules/three/build/three.module.js');
  const { aquariumResources } = await import('../src/renderer/aquarium-materials.mjs');
  const { makeHabitatFauna } = await import('../src/renderer/habitat-fauna.mjs');
  const scene = new THREE.Scene(), resources = aquariumResources();
  const box = new THREE.Mesh(resources.keep(new THREE.BoxGeometry(...obstacle.size)),
    resources.keep(new THREE.MeshBasicMaterial()));
  box.position.set(...obstacle.position);
  scene.add(box);
  const simulation = makeHabitatFauna({scene, resources, habitat, species: SPECIES[habitat], stock: {[speciesId]: 1},
    width: 9, floorAt: () => floor, channelZ, staticObstacles: generated?[box]:[], decorations: generated?[]:[box],
    quality: 'eco', random: () => .5});
  const mesh = scene.getObjectByName(SPECIES[habitat][speciesId].label);
  const matrix = new THREE.Matrix4(), point = new THREE.Vector3();
  t.after(() => {
    scene.traverse(node => { if (node.isInstancedMesh) node.dispose(); });
    resources.dispose();
  });
  let time = 0;
  return { box, walk(frames, inspect) {
    for (let i=0;i<frames;i++) {
      if (i%100 === 0) simulation.attract(4.5,-.36);
      time += .04;
      simulation.update(time,.04,0,1);
      mesh.getMatrixAt(0,matrix);
      point.setFromMatrixPosition(matrix);
      inspect(point);
    }
    return point.clone();
  } };
}

test('ground residents walk around furniture on their way to a touch and clear furniture moved in the editor', async (t) => {
  const setup = { size:[1.2,1.3,1.8], position:[2,.65,-1.15] };
  for (const id of ['leopardGecko','sandBoa']) {
    const {box,walk} = await route(t,'terrarium',id,setup,0);
    let offset = 0;
    const arrived = walk(480,({x,z}) => {
      assert.ok(Math.abs(x-2) >= .6 || Math.abs(z+1.15) >= .9);
      offset = Math.max(offset,Math.abs(z+1.15));
    });
    assert.ok(offset > 1.15, id);
    assert.ok(arrived.x > 4.1, id);
    box.position.set(arrived.x,.65,arrived.z);
    walk(1,({x,z}) => assert.ok(Math.abs(x-arrived.x) > .6 || Math.abs(z-arrived.z) > .9));
  }
});

test('a bird flies over low furniture and aquatic residents pass below the bank within the channel', async (t) => {
  const obstacle = {size:[1.2,.7,1.8],position:[2,.35,-1.15]};
  const bird = await route(t,'terrarium','finch',obstacle,0);
  let flewOver = false;
  bird.walk(360,({x,y,z}) => { if (Math.abs(x-2)<.5 && Math.abs(z+1.15)<.6 && y>.8) flewOver=true; });
  assert.ok(flewOver);
  const fish = await route(t,'paludarium','pearlDanio',obstacle,-.9,()=>-1.15);
  let swamUnder = false;
  fish.walk(400,({x,y,z}) => {
    assert.ok(Math.abs(z+1.15)<=2.4 && y<.38);
    if (Math.abs(x-2)<.5 && Math.abs(z+1.15)<.6 && y<0) swamUnder=true;
  });
  assert.ok(swamUnder);
});

test('a submerged solid redirects a fish along its bank without tunneling, and a tall generated trunk redirects a bird', async (t) => {
  for(const [habitat,species,obstacle,floor] of [
    ['paludarium','pearlDanio',{size:[.90,1.34,.9],position:[2,-.26,-1.15]},-.9],
    ['terrarium','finch',{size:[1.1,8.0,1.30],position:[2,3.8,-1.15]},0],
  ]) {
    const {walk}=await route(t,habitat,species,obstacle,floor,()=>-1.15,true);
    let detour=0;
    const arrived=walk(650,({x,z})=>{
      if(Math.abs(x-2)<obstacle.size[0]*.5) {
        assert.ok(Math.abs(z+1.15)>obstacle.size[2]*.5);
        detour=Math.max(detour,Math.abs(z+1.15));
      }
    });
    assert.ok(detour>.75,species);
    assert.ok(arrived.x>4,species);
  }
});

test('coincident starting positions spread into distinct, visible, moving residents in each habitat', async () => {
  const { habitatLocomotion }=await import('../src/renderer/habitat-locomotion.mjs');
  const { seededRandom }=await import('../src/renderer/aquarium-materials.mjs');
  const { habitatChannelZ }=await import('../src/renderer/habitat-scenery.mjs');
  const body={x:.65,z:.32,minY:.05,maxY:.5,reach:.68,parts:[{x:0,hx:.64,hz:.32,minY:.05,maxY:.5}]};
  for(const [habitat,stock] of Object.entries(STOCK)) {
    const actors=[],random=seededRandom(91273);
    const sim=habitatLocomotion({actors,random,width:16,visibleWidth:()=>16,habitat,channelZ:habitatChannelZ,
      waterLevel:.38,floorAt:()=>habitat==='paludarium'?-.96:0,decorations:[],staticObstacles:[]});
    const species=Object.keys(stock);
    for(let i=0;i<36;i++) {
      const info=SPECIES[habitat][species[i%species.length]];
      sim.start({info,x:0,z:0,scale:info.size,heading:Math.PI*.5,bank:i%2?1:-1},body);
    }
    const distances=actors.map(()=>0);
    for(let i=0;i<360;i++) {
      if(i===90 || i===225) sim.attract(i===90?2.3:-2.3,-1.4);
      sim.update(1/30,.65);
      for(let j=0;j<actors.length;j++) {
        const a=actors[j];
        assert.ok(a.visible,habitat);
        const advance=Math.hypot(a.x-a.oldX,a.z-a.oldZ);
        assert.ok(advance<.11,habitat);
        distances[j]+=advance;
        if(i%8) continue;
        for(let k=0;k<j;k++) {
          const b=actors[k],size=a.scale+b.scale;
          if(Math.abs((a.y+.22*a.scale)-(b.y+.22*b.scale))<.13*size)
            assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>.23*size,habitat);
        }
      }
    }
    assert.ok(distances.filter(n=>n>.40).length>actors.length*.60,habitat);
  }
});

test('rendering 30 Hz, 60 Hz and irregular intervals samples the same continuous path', async (t) => {
  const THREE=await import('../node_modules/three/build/three.module.js');
  const { makeHabitatFauna }=await import('../src/renderer/habitat-fauna.mjs');
  const { aquariumResources,seededRandom }=await import('../src/renderer/aquarium-materials.mjs');
  function run(steps) {
    const scene=new THREE.Scene(),resources=aquariumResources();
    const sim=makeHabitatFauna({scene,resources,habitat:'terrarium',species:SPECIES.terrarium,stock:{leopardGecko:3},
      width:12,random:seededRandom(28),floorAt:(x,z)=>.16*Math.sin(x*.31+z*.10),quality:'eco'});
    const mesh=scene.getObjectByName('Leopard gecko');
    let time=0;
    const path=[];
    for(let k=0;k<10;k++) {
      if(k===1 || k===6) sim.attract(k===1?-2:2,0);
      for(const dt of steps) {time+=dt; sim.update(time,dt,.4,.6);}
      path.push(...mesh.instanceMatrix.array);
    }
    t.after(()=>{scene.traverse(node=>{if(node.isInstancedMesh) node.dispose();});resources.dispose();});
    return path;
  }
  const base=run(Array(15).fill(1/30));
  for(const path of [run(Array(30).fill(1/60)),run([.083,.025,.065,.044,.078,.073,.064,.068])])
    assert.ok(path.every((value,i)=>Math.abs(value-base[i])<1e-5));
});

test('a resident finds a local way out when every sampled home destination coincides with its feet', async () => {
  const {habitatLocomotion}=await import('../src/renderer/habitat-locomotion.mjs');
  const actors=[], info=SPECIES.terrarium.leopardGecko;
  const sim=habitatLocomotion({actors,random:()=>.5,width:10,visibleWidth:()=>10,habitat:'terrarium',
    floorAt:()=>0,decorations:[],staticObstacles:[]});
  sim.start({info,x:0,z:0,scale:1,heading:0,bank:1}, {x:.45,z:.2,minY:0,maxY:.3,reach:.5,parts:[]});
  let travel=0;
  for(let i=0;i<600;i++) {
    sim.update(1/30,1);
    const a=actors[0];
    const distance=Math.hypot(a.x-a.oldX,a.z-a.oldZ);
    assert.ok(distance<.08);
    travel+=distance;
  }
  assert.ok(travel>1.5);
});

test('smart night-active residents select reachable cover in daylight and explore after dark', async () => {
  const THREE=await import('../node_modules/three/build/three.module.js');
  const {habitatLocomotion}=await import('../src/renderer/habitat-locomotion.mjs');
  const {seededRandom}=await import('../src/renderer/aquarium-materials.mjs');
  const actors=[], info=SPECIES.terrarium.leopardGecko;
  const cover=new THREE.Group();
  cover.position.set(2,0,0);
  let enabled=true;
  const sim=habitatLocomotion({actors,random:seededRandom(33),width:12,visibleWidth:()=>12,habitat:'terrarium',
    floorAt:()=>0,decorations:[cover],staticObstacles:[],smart:()=>enabled});
  sim.start({info,x:0,z:0,scale:1,heading:0,bank:1}, {x:.47,z:.24,minY:0,maxY:.33,reach:.52,parts:[]});
  const animal=actors[0];
  assert.equal(animal.intent,'shelter');
  let travelled=0;
  for(let i=0;i<660;i++) {
    sim.update(1/30,0);
    travelled+=Math.hypot(animal.x-animal.oldX,animal.z-animal.oldZ);
  }
  assert.ok(travelled>2);
  assert.equal(animal.intent,'explore');
  enabled=false;
  sim.attract(-2,1);
  assert.ok(sim.isAttracted());
});

test('two flight levels crossing in a flock cannot pin a toucan or a macaw in place', async () => {
  const THREE=await import('../node_modules/three/build/three.module.js');
  const {habitatLocomotion}=await import('../src/renderer/habitat-locomotion.mjs');
  const {seededRandom}=await import('../src/renderer/aquarium-materials.mjs');
  const random=seededRandom(442), actors=[];
  const log=new THREE.Mesh(new THREE.BoxGeometry(2.5,1.3,1.3),new THREE.MeshBasicMaterial());
  log.position.set(-1,.50,0);
  const sim=habitatLocomotion({actors,random,width:15,visibleWidth:()=>15,habitat:'rainforest',
    floorAt:()=>0,decorations:[log],staticObstacles:[],smart:()=>true});
  const flock=['scarletMacaw','blueMacaw','eclectus','sunConure','toco','keelToucan','aracari','woodnymph',
    'hermitHummer','thorntail','cotinga','pitta'];
  for(const [i,id] of flock.entries()) {
    const info=SPECIES.rainforest[id];
    sim.start({info,x:(i%4-1.5)*2.1,z:(Math.floor(i/4)-1)*1.6,scale:info.size,heading:random()*Math.PI*2,bank:i%2?1:-1},
      {x:.49,z:.25,minY:0,maxY:.34,reach:.55,parts:[{x:0,hx:.47,hz:.24,minY:0,maxY:.34}]});
  }
  const stationary=actors.map(()=>0);
  for(let frame=0;frame<900;frame++) {
    sim.update(1/30,1);
    for(const [i,a] of actors.entries()) {
      const travel=Math.hypot(a.x-a.oldX,a.z-a.oldZ);
      stationary[i]=travel<.0005 ? stationary[i]+1 : 0;
      assert.ok(stationary[i]<300,flock[i]+' remained stationary for 10 seconds');
    }
  }
  log.geometry.dispose(); log.material.dispose();
});

test('default rainforest residents keep covering ground between rocks and perches, with either behaviour', async (t) => {
  const THREE=await import('../node_modules/three/build/three.module.js');
  const {normalizeAquarium,activeHabitat}=require('../src/shared/aquarium');
  const {aquariumResources,seededRandom}=await import('../src/renderer/aquarium-materials.mjs');
  const {makeHabitatScenery}=await import('../src/renderer/habitat-scenery.mjs');
  const {makeHabitatFauna}=await import('../src/renderer/habitat-fauna.mjs');
  const value=normalizeAquarium({environment:'rainforest'}), settings={...value,...activeHabitat(value)};
  const visibleWidth=z=>(17.5-z)*Math.tan(Math.PI/10)*(32/9);
  for(const smart of [false,true]) {
    const scene=new THREE.Scene(), resources=aquariumResources();
    t.after(()=>{scene.traverse(node=>{if(node.isInstancedMesh) node.dispose();});resources.dispose();});
    const terrain=makeHabitatScenery(scene,resources,{...settings,plantDensity:settings.plants,rockDensity:settings.rocks},visibleWidth);
    const sim=makeHabitatFauna({scene,resources,habitat:'rainforest',species:SPECIES.rainforest,stock:settings.stock,
      width:visibleWidth(0),visibleWidth,floorAt:terrain.floorAt,staticObstacles:terrain.staticObstacles,
      decorations:terrain.nodes,quality:settings.quality,random:seededRandom(settings.seed^82717),smart:()=>smart});
    const tracks=sim.meshes.flatMap(mesh=>Array.from({length:mesh.count},(_,index)=>({
      mesh,index,anchor:new THREE.Vector3(),still:0
    })));
    const matrix=new THREE.Matrix4(),point=new THREE.Vector3();
    for(let i=1;i<=3600;i++) {
      sim.update(i/30,1/30,.68,.5);
      if(i%6) continue;
      for(const track of tracks) {
        track.mesh.getMatrixAt(track.index,matrix);
        point.setFromMatrixPosition(matrix);
        if(point.distanceToSquared(track.anchor)>.075**2) {
          track.anchor.copy(point); track.still=0;
        } else track.still+=6;
        assert.ok(track.still<360,track.mesh.name+' stalled with Smart '+smart);
      }
    }
  }
});
