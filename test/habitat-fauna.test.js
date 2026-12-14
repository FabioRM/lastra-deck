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

test('locust crouch is declared only while its legs are actively loading', async () => {
  const { habitatLocomotion } = await import('../src/renderer/habitat-locomotion.mjs');
  const { seededRandom } = await import('../src/renderer/aquarium-materials.mjs');
  const actors = [], info = SPECIES.terrarium.desertLocust;
  const sim = habitatLocomotion({ actors, random:seededRandom(17), width:12, visibleWidth:() => 12,
    habitat:'terrarium', floorAt:() => 0, decorations:[], staticObstacles:[] });
  sim.start({ info, style:25, x:-3, z:0, scale:info.size, heading:0, bank:1 },
    { x:.47, z:.23, minY:0, maxY:.33, reach:.52, parts:[] });
  const actor = actors[0];
  sim.attract(4,0);
  let frames = 0, takeoffs = 0;
  for (let frame=0; frame<180; frame++) {
    const load = actor.load ?? 0;
    sim.update(1/30,1);
    if (sim.stateOf(actor) === 'crouch') {
      assert.equal(actor.jumpPhase, 1);
      assert.ok(actor.load > load && actor.load < 1);
      assert.ok(actor.crouch >= actor.load);
      assert.ok(++frames <= 6);
    } else {
      if (frames && actor.jumpPhase < 1) takeoffs++;
      frames = 0;
    }
  }
  assert.ok(takeoffs >= 2);
  assert.notEqual(sim.stateOf({ ...actor, jumpPhase:1, load:.5, loadingJump:false }), 'crouch');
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
    // Furniture set down on top of it: it walks out within a few seconds, without jumping.
    box.position.set(arrived.x,.65,arrived.z);
    let last = arrived, out = false;
    walk(75,(point) => {
      assert.ok(Math.hypot(point.x-last.x,point.z-last.z) < .2, id);
      last = point.clone();
      if (Math.abs(point.x-arrived.x) > .6 || Math.abs(point.z-arrived.z) > .9) out = true;
    });
    assert.ok(out, id);
  }
});

test('a bird flies over low furniture and aquatic residents pass below the bank within the channel', async (t) => {
  const obstacle = {size:[1.2,.7,1.8],position:[2,.35,-1.15]};
  // The terrarium's finch and wheatear now hop about the ground; the cotinga still flies.
  const bird = await route(t,'rainforest','cotinga',obstacle,0);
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

test('the paludarium keeps land animals on the emergent bank, water lizards afloat, and fish below the waterline', async () => {
  const { habitatLocomotion } = await import('../src/renderer/habitat-locomotion.mjs');
  const { habitatChannelZ, groundFunction, HABITAT_WATER_LEVEL } = await import('../src/renderer/habitat-scenery.mjs');
  const { seededRandom } = await import('../src/renderer/aquarium-materials.mjs');
  const actors = [], floorAt = groundFunction('paludarium');
  const sim = habitatLocomotion({ actors, random:seededRandom(83), width:16, visibleWidth:()=>16,
    habitat:'paludarium', channelZ:habitatChannelZ, waterLevel:HABITAT_WATER_LEVEL, floorAt,
    decorations:[], staticObstacles:[] });
  const shape = { x:.45, z:.2, minY:0, maxY:.3, reach:.5, parts:[] };
  for (const [id,x] of [['spottedSalamander',-4],['pearlDanio',3],['waterSkink',-2]]) {
    sim.start({ info:SPECIES.paludarium[id], index:0, x, z:5, scale:1, heading:0 }, shape);
  }
  const [salamander,fish,skink] = actors;
  for (let frame=0; frame<900; frame++) {
    if (frame%180===0) sim.attract(frame%360===0 ? -7 : 7,5);
    sim.update(1/30,1);
    assert.ok(salamander.visible && floorAt(salamander.x,salamander.z)>HABITAT_WATER_LEVEL);
    // The water skink may swim, but only at the surface: never walking along the bottom.
    if (floorAt(skink.x,skink.z)<HABITAT_WATER_LEVEL-.12) assert.ok(skink.base+skink.maxY>HABITAT_WATER_LEVEL);
    assert.ok(fish.visible && fish.y+fish.maxY<=HABITAT_WATER_LEVEL && fish.y>=floorAt(fish.x,fish.z));
  }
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

test('coincident starting positions spread into visible, moving residents that brush past but never stay merged', async () => {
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
    const distances=actors.map(()=>0), together=new Map();
    let checks=0, touching=0, longest=0;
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
        // Residents no longer hold one another up: they may brush past, but never stay merged.
        for(let k=0;k<j;k++) {
          const b=actors[k],size=a.scale+b.scale,key=j*64+k;
          checks++;
          const merged=Math.abs((a.y+.22*a.scale)-(b.y+.22*b.scale))<.13*size && Math.hypot(a.x-b.x,a.z-b.z)<=.23*size;
          if(!merged) { together.delete(key); continue; }
          touching++;
          const span=(together.get(key) ?? 0)+8/30;
          together.set(key,span);
          longest=Math.max(longest,span);
        }
      }
    }
    if(process.env.BRUSH_REPORT) console.log(habitat,'merged',(100*touching/checks).toFixed(2)+'%','longest',longest.toFixed(2));
    // A slow egret wading past a crab on the same narrow strip of bank takes a few seconds to step over it.
    assert.ok(longest<5 && touching/checks<.02,`${habitat}: merged ${(100*touching/checks).toFixed(2)}% of checks, longest ${longest.toFixed(2)} s`);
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
  const {makeHabitatScenery,habitatChannelZ,HABITAT_WATER_LEVEL}=await import('../src/renderer/habitat-scenery.mjs');
  const {makeHabitatFauna}=await import('../src/renderer/habitat-fauna.mjs');
  const visibleWidth=z=>(17.5-z)*Math.tan(Math.PI/10)*(32/9);
  // Every land habitat, not only the rainforest: nobody holds still in one spot for twelve seconds.
  for(const habitat of ['rainforest','terrarium','vivarium','paludarium','alien'])
  for(const smart of [false,true]) {
    const value=normalizeAquarium({environment:habitat}), settings={...value,...activeHabitat(value),plantsOnly:false};
    const scene=new THREE.Scene(), resources=aquariumResources();
    t.after(()=>{scene.traverse(node=>{if(node.isInstancedMesh) node.dispose();});resources.dispose();});
    const terrain=makeHabitatScenery(scene,resources,{...settings,plantDensity:settings.plants,rockDensity:settings.rocks},visibleWidth);
    const sim=makeHabitatFauna({scene,resources,habitat,species:SPECIES[habitat],stock:settings.stock,
      width:visibleWidth(0),visibleWidth,floorAt:terrain.floorAt,staticObstacles:terrain.staticObstacles,
      decorations:terrain.nodes,quality:settings.quality,random:seededRandom(settings.seed^82717),smart:()=>smart,
      ...(habitat==='paludarium' ? {channelZ:habitatChannelZ,waterLevel:HABITAT_WATER_LEVEL,ecology:terrain.ecology,onContact:terrain.contact} : {})});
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
        // An animal still waiting for room to appear is not on screen, so it cannot look stuck.
        if(Math.abs(matrix.determinant())<1e-9) { track.still=0; continue; }
        if(point.distanceToSquared(track.anchor)>.075**2) {
          track.anchor.copy(point); track.still=0;
        } else track.still+=6;
        assert.ok(track.still<360,habitat+' '+track.mesh.name+' stalled with Smart '+smart);
      }
    }
  }
});

test('paludarium frogs push off rock tops and land with their feet on the sampled surface', async (t) => {
  // Here no water lies within reach, so the frog stays on its rocks and never dives.
  const THREE=await import('three');
  const {habitatLocomotion}=await import('../src/renderer/habitat-locomotion.mjs');
  const {habitatSupports}=await import('../src/renderer/habitat-supports.mjs');
  const {seededRandom}=await import('../src/renderer/aquarium-materials.mjs');
  const rocks=new THREE.InstancedMesh(new THREE.BoxGeometry(2,.8,1.3),new THREE.MeshBasicMaterial(),3);
  rocks.userData.walkable='rock';
  for(let i=0;i<3;i++) rocks.setMatrixAt(i,new THREE.Matrix4().makeTranslation(i*1.95,i===2?-.62:.68,0));
  t.after(()=>{rocks.dispose();rocks.geometry.dispose();rocks.material.dispose();});
  const floorAt=()=>-1, visibleWidth=()=>12, supports=habitatSupports([rocks],visibleWidth,floorAt);
  const actors=[], sim=habitatLocomotion({actors,habitat:'paludarium',channelZ:()=>0,waterLevel:-2,
    visibleWidth,width:12,floorAt,random:seededRandom(17),supports,staticObstacles:[rocks],decorations:[]});
  sim.start({info:SPECIES.paludarium.reedFrog,index:0,x:0,z:0,scale:1,heading:0},
    {x:.32,z:.18,minY:0,maxY:.25,reach:.37,parts:[]});
  const frog=actors[0];
  let height=0,landings=0,travel=0;
  const used=new Set();
  for(let i=0;i<900;i++) {
    const before=frog.jumpPhase, oldX=frog.x;
    sim.update(1/30,1);
    assert.ok(frog.onSupport);
    used.add(frog.support);
    height=Math.max(height,frog.y-frog.base);
    if(before<1 && frog.jumpPhase===1) {landings++;assert.ok(Math.abs(frog.y-1.08)<1e-5);}
    if(before===1 && frog.jumpPhase===1) assert.equal(frog.x,oldX);
    travel+=Math.abs(frog.x-oldX);
  }
  assert.ok(height>.20 && landings>4 && travel>3);
  assert.equal(used.size,2,'both exposed rocks were reachable');
});

test('paludarium fish approach and eat sinking food released near the surface', async () => {
  const {habitatLocomotion}=await import('../src/renderer/habitat-locomotion.mjs');
  const {seededRandom}=await import('../src/renderer/aquarium-materials.mjs');
  const actors=[], sim=habitatLocomotion({actors,habitat:'paludarium',channelZ:()=>0,waterLevel:.38,
    visibleWidth:()=>12,width:12,floorAt:()=>-2,random:seededRandom(23),foodRandom:seededRandom(16),
    staticObstacles:[],decorations:[]});
  sim.start({info:SPECIES.paludarium.pearlDanio,index:0,x:-1,z:0,scale:1,heading:0},
    {x:.4,z:.16,minY:.04,maxY:.31,reach:.46,parts:[]});
  assert.ok(sim.food.drop(.7,0,.38,'flakes',1));
  assert.equal(sim.food.drop(.7,0,.38,'flakes',1),false);
  const pieces=[...sim.food.particles];
  assert.equal(pieces.length,13);
  for(let i=0;i<450;i++) sim.update(1/30,1);
  assert.ok(pieces.some(p=>p.eaten));
  assert.ok(pieces.every(p=>p.y>=p.bed));
});

test('cruising danios renew their course without a rest between waypoints', async () => {
  const {habitatLocomotion}=await import('../src/renderer/habitat-locomotion.mjs');
  const {seededRandom}=await import('../src/renderer/aquarium-materials.mjs');
  for(const smart of [false,true]) {
    const actors=[],sim=habitatLocomotion({actors,random:seededRandom(17),width:15,visibleWidth:()=>15,
      floorAt:()=>-3.5,channelZ:()=>0,waterLevel:.38,habitat:'paludarium',decorations:[],staticObstacles:[],smart:()=>smart});
    const fish={info:SPECIES.paludarium.pearlDanio,x:-4,z:0,scale:.7,heading:.1};
    sim.start(fish,{x:.38,z:.14,minY:0,maxY:.25,reach:.42,parts:[]});
    let travel=0,waypoints=0,paused=0;
    for(let i=0;i<1800;i++) {
      const {x,z,goalX}=fish;
      sim.update(1/30,1);
      const step=Math.hypot(fish.x-x,fish.z-z);
      travel+=step;
      if(fish.goalX!==goalX) waypoints++;
      if(step<.0005) paused++;
      assert.equal(fish.rest,0);
    }
    assert.ok(travel>25 && waypoints>=6 && paused<150,JSON.stringify({smart,travel,waypoints,paused}));
  }
});

test('shrimp visit submerged vegetation, graze briefly and brush leaves, with and without smart mode', async () => {
  const {habitatLocomotion}=await import('../src/renderer/habitat-locomotion.mjs');
  const {paludariumPlants,deflectFromCascade}=await import('../src/renderer/paludarium-ecology.mjs');
  const {seededRandom}=await import('../src/renderer/aquarium-materials.mjs');
  const plants=paludariumPlants();
  plants.add(1.7,-3.3,0,1.3);
  plants.add(-4,-3.3,.7,1.1);
  plants.add(.9,2,0,2); // An emergent leaf is inaccessible from the pool.
  for(const smart of [false,true]) {
    const actors=[],contacts=[];
    const sim=habitatLocomotion({actors,random:seededRandom(17),width:15,visibleWidth:()=>15,
      floorAt:()=>-3.3,channelZ:()=>0,waterLevel:.38,habitat:'paludarium',decorations:[],staticObstacles:[],smart:()=>smart,
      ecology:{plants,cascade:null},onContact:(x,y,z)=>contacts.push({x,y,z})});
    const shrimp={info:SPECIES.paludarium.amano,index:0,x:0,z:0,scale:.7,heading:.1};
    sim.start(shrimp,{x:.38,z:.14,minY:0,maxY:.25,reach:.42,parts:[]});
    assert.equal(shrimp.intent,'graze');
    assert.equal(shrimp.lastPlant.y,-3.3);
    let bout=false,resumed=false;
    for(let i=0;i<1200;i++) {
      sim.update(1/30,1);
      if(shrimp.grazingUntil>i/30 && shrimp.rest>0) bout=true;
      if(bout && shrimp.velocity>.15) resumed=true;
    }
    assert.ok(bout && resumed);
    assert.ok(contacts.some(p=>p.y<0 && Math.hypot(p.x-1.7,p.z)<1));
  }
  const impact={x:1.2,y:.1},fish={x:0,z:0,velocity:.8,radius:.35,index:0};
  assert.ok(Math.abs(deflectFromCascade(fish,0,impact,1))>.3);
  assert.equal(deflectFromCascade({...fish,x:8},0,impact,1),0);
});

test('a surprise touch beside a gecko sends it running while a tortoise comes to look and a viper holds still', async (t) => {
  const THREE = await import('../node_modules/three/build/three.module.js');
  const { aquariumResources } = await import('../src/renderer/aquarium-materials.mjs');
  const { makeHabitatFauna } = await import('../src/renderer/habitat-fauna.mjs');
  const where = async (id) => {
    const scene = new THREE.Scene(), resources = aquariumResources();
    t.after(() => { scene.traverse(node => { if (node.isInstancedMesh) node.dispose(); }); resources.dispose(); });
    const simulation = makeHabitatFauna({scene, resources, habitat: 'terrarium', species: SPECIES.terrarium, stock: {[id]: 1},
      width: 9, floorAt: () => 0, quality: 'eco', random: () => .5});
    const mesh = scene.getObjectByName(SPECIES.terrarium[id].label), matrix = new THREE.Matrix4(), point = new THREE.Vector3();
    let time = 0;
    const run = (frames) => {
      for (let i = 0; i < frames; i++) { time += 1/30; simulation.update(time, 1/30, 1, 0); }
      mesh.getMatrixAt(0, matrix);
      return point.setFromMatrixPosition(matrix).clone();
    };
    return { simulation, run };
  };
  const gecko = await where('leopardGecko');
  const start = gecko.run(30);
  const touch = { x: start.x + .7, z: start.z };
  gecko.simulation.attract(touch.x, touch.z);
  const fled = gecko.run(45);
  assert.ok(Math.hypot(fled.x - touch.x, fled.z - touch.z) > Math.hypot(start.x - touch.x, start.z - touch.z) + .9,
    'the gecko bolts away from a touch that lands beside it');

  const tortoise = await where('desertTortoise');
  const slow = tortoise.run(30);
  const call = { x: slow.x + 3, z: slow.z };
  tortoise.simulation.attract(call.x, call.z);
  const visit = tortoise.run(150);
  assert.ok(Math.hypot(visit.x - call.x, visit.z - call.z) < Math.hypot(slow.x - call.x, slow.z - call.z) - .6,
    'the tortoise walks towards the touch');

  const viper = await where('hornedViper');
  const coiled = viper.run(30);
  viper.simulation.attract(coiled.x + 3, coiled.z);
  assert.equal(viper.simulation.isAttracted(), true);
  const after = viper.run(90);
  assert.ok(Math.hypot(after.x - coiled.x - 3, after.z - coiled.z) > 1.5, 'the viper does not answer the call');
});

test('rainforest birds veer around one another instead of stalling or climbing straight up', async (t) => {
  const THREE = await import('../node_modules/three/build/three.module.js');
  const { aquariumResources, seededRandom } = await import('../src/renderer/aquarium-materials.mjs');
  const { makeHabitatFauna } = await import('../src/renderer/habitat-fauna.mjs');
  const species = SPECIES.rainforest;
  const stock = Object.fromEntries(Object.entries(species).filter(([, s]) => ['parrot', 'toucan'].includes(s.form)).slice(0, 5).map(([id]) => [id, 3]));
  const scene = new THREE.Scene(), resources = aquariumResources();
  t.after(() => { scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); }); resources.dispose(); });
  const sim = makeHabitatFauna({ scene, resources, habitat: 'rainforest', species, stock, width: 9, floorAt: () => 0,
    quality: 'eco', random: seededRandom(3), smart: () => true });
  const birds = sim.actors.filter((a) => a.flies);
  assert.ok(birds.length >= 10);
  const previous = new Map();
  let samples = 0, vertical = 0, stalled = 0, time = 0;
  for (let frame = 0; frame < 30 * 40; frame++) {
    time += 1 / 30;
    sim.update(time, 1 / 30, 1, 0);
    for (const a of birds) {
      const last = previous.get(a);
      previous.set(a, [a.x, a.y, a.z]);
      if (!last || frame < 30 || a.onSupport || a.rest > 0 || !a.visible) continue;
      samples++;
      const dx = (a.x - last[0]) * 30, dy = (a.y - last[1]) * 30, dz = (a.z - last[2]) * 30;
      if (Math.abs(dy) > .3 && Math.abs(dy) > Math.hypot(dx, dz) * 1.2) vertical++;
      if (Math.hypot(dx, dy, dz) < .1) stalled++;
    }
  }
  assert.ok(vertical / samples < .085, `birds flew mostly vertically ${(100 * vertical / samples).toFixed(1)}% of the time`);
  assert.ok(stalled / samples < .03, `birds stalled in the air ${(100 * stalled / samples).toFixed(1)}% of the time`);
});

test('birds gain and lose height on an incline while flying forward, nose along the path', async (t) => {
  const THREE = await import('../node_modules/three/build/three.module.js');
  const { aquariumResources, seededRandom } = await import('../src/renderer/aquarium-materials.mjs');
  const { makeHabitatFauna } = await import('../src/renderer/habitat-fauna.mjs');
  const species = SPECIES.rainforest;
  const stock = Object.fromEntries(Object.entries(species).filter(([, s]) => s.movement === 'soar').slice(0, 5).map(([id]) => [id, 3]));
  const scene = new THREE.Scene(), resources = aquariumResources();
  t.after(() => { scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); }); resources.dispose(); });
  const sim = makeHabitatFauna({ scene, resources, habitat: 'rainforest', species, stock, width: 9, floorAt: () => 0,
    quality: 'eco', random: seededRandom(11), smart: () => true });
  const birds = sim.actors.filter((a) => a.flies);
  const previous = new Map();
  let moving = 0, steep = 0, time = 0;
  for (let frame = 0; frame < 30 * 40; frame++) {
    time += 1 / 30;
    sim.update(time, 1 / 30, 1, 0);
    for (const a of birds) {
      const last = previous.get(a);
      previous.set(a, [a.x, a.base, a.z]);
      if (!last || frame < 30 || a.onSupport || a.departing || !a.visible) continue;
      const dx = (a.x - last[0]) * 30, dy = (a.base - last[1]) * 30, dz = (a.z - last[2]) * 30;
      const level = Math.hypot(dx, dz);
      if (Math.hypot(level, dy) < .1) continue;
      moving++;
      if (Math.abs(dy) > .2 && Math.abs(dy) > level * Math.tan(.55) * 1.2) steep++;
    }
  }
  assert.ok(moving > 1000);
  assert.ok(steep / moving < .01, `birds rose or sank almost vertically ${(100 * steep / moving).toFixed(2)}% of the time`);
});

test('a hopper and a flier sharing a paludarium rock never hold each other there', async (t) => {
  const THREE=await import('../node_modules/three/build/three.module.js');
  const {normalizeAquarium,activeHabitat}=require('../src/shared/aquarium');
  const {aquariumResources,seededRandom}=await import('../src/renderer/aquarium-materials.mjs');
  const {makeHabitatScenery,habitatChannelZ,HABITAT_WATER_LEVEL}=await import('../src/renderer/habitat-scenery.mjs');
  const {makeHabitatFauna}=await import('../src/renderer/habitat-fauna.mjs');
  const visibleWidth=z=>(17.5-z)*Math.tan(Math.PI/10)*(32/9);
  // These seeds once left a leopard frog and a kingfisher waiting on the same rock for good.
  for(const shift of [2,4]) {
    const value=normalizeAquarium({environment:'paludarium'}), settings={...value,...activeHabitat(value),plantsOnly:false};
    const scene=new THREE.Scene(), resources=aquariumResources();
    t.after(()=>{scene.traverse(node=>{if(node.isInstancedMesh) node.dispose();});resources.dispose();});
    const terrain=makeHabitatScenery(scene,resources,{...settings,plantDensity:settings.plants,rockDensity:settings.rocks},visibleWidth);
    const sim=makeHabitatFauna({scene,resources,habitat:'paludarium',species:SPECIES.paludarium,stock:settings.stock,
      width:visibleWidth(0),visibleWidth,floorAt:terrain.floorAt,staticObstacles:terrain.staticObstacles,
      decorations:terrain.nodes,quality:settings.quality,random:seededRandom((settings.seed^82717)+shift*7919),smart:()=>false,
      channelZ:habitatChannelZ,waterLevel:HABITAT_WATER_LEVEL,ecology:terrain.ecology,onContact:terrain.contact});
    const tracks=sim.actors.map(a=>({a,x:a.x,y:a.y,z:a.z,still:0}));
    for(let i=1;i<=2400;i++) {
      sim.update(i/30,1/30,.68,.5);
      if(i%6) continue;
      for(const track of tracks) {
        const {a}=track;
        if(!a.visible) { track.still=0; continue; }
        if((a.x-track.x)**2+(a.y-track.y)**2+(a.z-track.z)**2>.075**2) Object.assign(track,{x:a.x,y:a.y,z:a.z,still:0});
        else track.still+=6;
        assert.ok(track.still<360,`${a.info.id} held still on seed shift ${shift}`);
      }
    }
  }
});
