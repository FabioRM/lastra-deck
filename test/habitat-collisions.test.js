'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');

test('a rotated beam blocks a crossing but leaves its empty corners open, and moves between grid cells',async()=>{
  const THREE=await import('../node_modules/three/build/three.module.js');
  const {aquariumObstacles}=await import('../src/renderer/aquarium-obstacles.mjs');
  const obstacles=aquariumObstacles(),root=new THREE.Group();
  const beam=new THREE.Mesh(new THREE.BoxGeometry(6,.5,.4));
  root.add(beam); root.rotation.y=Math.PI/4;
  obstacles.add(beam,undefined,root);
  const p=new THREE.Vector3(1.7,0,1.7), origin=new THREE.Vector3(),end=new THREE.Vector3(2,0,2);
  assert.ok(obstacles.clear(p,p,.15,.15));
  assert.equal(obstacles.clear(p,origin,.15,.15),false);
  assert.ok(obstacles.clearance(p,origin,.15,.15)>1);
  root.position.set(12,0,0);obstacles.refresh(root);
  assert.ok(obstacles.clear(origin,end,.15,.15));
  assert.equal(obstacles.clear(root.position,root.position,.15,.15),false);
  beam.geometry.dispose();beam.material.dispose();
});

test('a hoop has a passable opening and a solid rim',async()=>{
  const THREE=await import('../node_modules/three/build/three.module.js');
  const {aquariumObstacles}=await import('../src/renderer/aquarium-obstacles.mjs');
  const obstacles=aquariumObstacles(), hoop=new THREE.Mesh(new THREE.TorusGeometry(1,.15,8,24));
  obstacles.add(hoop);
  const through=x=>obstacles.clear(new THREE.Vector3(x,0,-1),new THREE.Vector3(x,0,1),.1,.1);
  assert.ok(through(0));
  assert.equal(through(1),false);
  hoop.geometry.dispose();hoop.material.dispose();
});

// The top of a rounded stone is read from the stone itself: lower towards its edge than the box that
// stands for it in the sweeps, the same whether the sounding tests every triangle or only those over its
// way down, and gone from where the stone was once it is moved.
test('the surface under a point follows a rounded stone, tipped or moved, not its box',async()=>{
  const THREE=await import('../node_modules/three/build/three.module.js');
  const {aquariumObstacles}=await import('../src/renderer/aquarium-obstacles.mjs');
  const obstacles=aquariumObstacles(), stone=new THREE.IcosahedronGeometry(1,4), material=new THREE.MeshStandardMaterial();
  const rocks=new THREE.InstancedMesh(stone,material,2), matrix=new THREE.Matrix4();
  rocks.setMatrixAt(0,matrix.compose(new THREE.Vector3(0,0,0),new THREE.Quaternion(),new THREE.Vector3(2,.8,1.5)));
  rocks.setMatrixAt(1,matrix.compose(new THREE.Vector3(9,0,0),new THREE.Quaternion().setFromEuler(new THREE.Euler(.35,1.1,.4)),new THREE.Vector3(1.6,.9,1.2)));
  obstacles.add(rocks);
  const lone=new THREE.Mesh(stone,material);
  lone.position.set(-9,0,0);
  obstacles.add(lone,undefined,lone);
  const ray=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0));
  for (const [x,z] of [[0,0],[1,0],[1.7,.3],[0,1.2],[9,0],[9.8,.5],[8.3,-.6],[-9,0],[-9.6,.4]]) {
    const top=obstacles.surface(x,z,-5);
    // Every triangle of the scene, sounded straight down.
    ray.ray.origin.set(x,10,z);
    const [hit]=ray.intersectObjects([rocks,lone]);
    assert.ok(hit && Math.abs(top-hit.point.y)<1e-6,`at ${x}, ${z} the surface ${top.toFixed(3)} is the stone's ${hit?.point.y.toFixed(3)}`);
  }
  assert.ok(obstacles.surface(1.7,0,-5)<.45,'towards its edge the stone is well below its top');
  assert.ok(Math.abs(obstacles.surface(0,0,-5)-.8)<.05,'and at its middle as high as it is');
  assert.equal(obstacles.surface(5,0,-5),-5,'where no stone stands, the bed');
  lone.position.x=-14;
  lone.updateMatrixWorld();
  obstacles.refresh(lone);
  assert.equal(obstacles.surface(-9,0,-5),-5,'a stone moved away leaves the bed bare');
  assert.ok(obstacles.surface(-14,0,-5)>.9,'and stands where it was moved to');
  rocks.dispose();stone.dispose();material.dispose();
});

test('feed settles on a movable rock, is reachable above it and falls again when the rock is moved',async()=>{
  const THREE=await import('../node_modules/three/build/three.module.js');
  const {aquariumObstacles}=await import('../src/renderer/aquarium-obstacles.mjs');
  const {createFoodSimulation}=await import('../src/renderer/aquarium-feeding.mjs');
  const obstacles=aquariumObstacles(),ledge=new THREE.Mesh(new THREE.BoxGeometry(6,.4,6));
  ledge.position.y=1.4;obstacles.add(ledge,undefined,ledge);
  const food=createFoodSimulation({random:()=>.5,floor:()=>0,flow:0,obstacles});
  food.drop(0,0,3,'pellets',1);
  for(let i=0;i<180;i++) food.step(1/30);
  const piece=food.particles[0];
  assert.ok(piece.onObstacle && piece.grounded && piece.y>1.6 && piece.y<1.7);
  assert.ok(food.find(piece,'swimmer',1,0));
  assert.equal(food.consume(piece,{x:piece.x,y:1,z:piece.z},.9),false);
  ledge.position.x=9;obstacles.refresh(ledge);
  for(let i=0;i<120;i++) food.step(1/30);
  assert.ok(piece.grounded && !piece.onObstacle && piece.y<.1);
  ledge.geometry.dispose();ledge.material.dispose();
});

test('the placement map refuses intersecting decorations and lets a pre-existing overlap separate',async()=>{
  const {decorationPlacementGuard}=await import('../src/editor/decoration-collisions.mjs');
  const fits=decorationPlacementGuard();
  for(const [environment,type] of [['aquarium','boulders'],['alien','basaltSpire']]) {
    const settings={environment,seed:24437,quality:'eco',depth:'standard'};
    const fixed={type,x:0,depth:50,rotation:0,size:100}, moving={...fixed,x:65};
    assert.equal(fits(settings,[fixed,moving],1,fixed,32/9),false);
    assert.equal(fits(settings,[fixed,fixed],1,moving,32/9),true);
    assert.equal(fits(settings,[fixed,fixed],1,fixed,32/9,true),false);
  }
});

test('a small animal retreats from a visible hunter and a solid wall breaks visual contact',async()=>{
  const THREE=await import('../node_modules/three/build/three.module.js');
  const {habitatLocomotion}=await import('../src/renderer/habitat-locomotion.mjs');
  const {seededRandom}=await import('../src/renderer/aquarium-materials.mjs');
  const {SPECIES}=require('../src/shared/habitat-fauna');
  const fox=Object.values(SPECIES.terrarium).find(s=>s.form==='fox');
  const rodent=Object.values(SPECIES.terrarium).find(s=>s.form==='rodent');
  const wall=new THREE.Mesh(new THREE.BoxGeometry(.3,5,18));
  for(const blocked of [false,true]) {
    const actors=[],random=seededRandom(17);
    const sim=habitatLocomotion({actors,random,width:10,visibleWidth:()=>10,habitat:'terrarium',
      floorAt:()=>0,decorations:blocked?[wall]:[],staticObstacles:[],smart:()=>true});
    const body={x:.38,z:.20,minY:0,maxY:.34,reach:.43,parts:[{x:0,hx:.38,hz:.20,minY:0,maxY:.34}]};
    sim.start({info:rodent,x:-1.55,z:0,scale:.65,heading:Math.PI,bank:1},body);
    sim.start({info:fox,x:1.55,z:0,scale:1.5,heading:Math.PI,bank:1},body);
    const [prey,hunter]=actors;
    let retreat=false,tracked=false;
    for(let i=0;i<55;i++) {
      sim.update(1/30,1);
      if(prey.intent==='retreat') {retreat=true;assert.ok(prey.goalX<prey.x);}
      if(hunter.intent==='track') tracked=true;
    }
    assert.equal(retreat,!blocked);
    if(blocked) assert.equal(tracked,false);
  }
  wall.geometry.dispose();wall.material.dispose();
});

test('a resident turtle swims on past a full-height reef pillar without ever pausing or jumping', async (t) => {
  const THREE=await import('../node_modules/three/build/three.module.js');
  const {aquariumObstacles}=await import('../src/renderer/aquarium-obstacles.mjs');
  const {aquariumResources,seededRandom}=await import('../src/renderer/aquarium-materials.mjs');
  const {makeTurtles}=await import('../src/renderer/aquarium-turtles.mjs');
  const scene=new THREE.Scene(), resources=aquariumResources(), obstacles=aquariumObstacles();
  const pillar=new THREE.Mesh(resources.keep(new THREE.BoxGeometry(1,12,4)),resources.keep(new THREE.MeshBasicMaterial()));
  pillar.position.set(4,4,1.8);
  obstacles.add(pillar); t.after(()=>resources.dispose());
  const visitors=[];
  const tour=makeTurtles(scene,resources,{tankTime:{value:0}},{stock:{greenTurtle:1},turtleVisits:'resident'},
    seededRandom(15),()=>12,{visitors,obstacles});
  const turtle=visitors[0], previous=new THREE.Vector3();
  let passed=false;
  for(let i=0;i<1800;i++) {
    tour(i/30,1);
    assert.ok(turtle.node.visible);
    // The turtle gives way to nothing: it swims on through the reef rather than stop or turn back.
    if(i>1) {
      const moved=previous.distanceTo(turtle.node.position);
      assert.ok(moved<.2,`turtle jumped ${moved.toFixed(2)} at ${i}`);
      assert.ok(moved>.5/30,`turtle slowed to a stop at ${i}`);
    }
    previous.copy(turtle.node.position);
    if(previous.x>6.5) passed=true;
  }
  assert.ok(passed,'turtle stayed on the near side of the pillar');
});

test('resident and visiting turtles swim on out of a three-sided reef without pausing or jumping', async (t) => {
  const THREE=await import('three');
  const {aquariumObstacles}=await import('../src/renderer/aquarium-obstacles.mjs');
  const {aquariumResources,seededRandom}=await import('../src/renderer/aquarium-materials.mjs');
  const {makeTurtles}=await import('../src/renderer/aquarium-turtles.mjs');
  for(const mode of ['resident','frequent']) {
    const scene=new THREE.Scene(), resources=aquariumResources(), obstacles=aquariumObstacles(), visitors=[];
    t.after(()=>resources.dispose());
    const tour=makeTurtles(scene,resources,{tankTime:{value:0}},{stock:{greenTurtle:1},turtleVisits:mode},
      seededRandom(15),()=>12,{visitors,obstacles});
    const turtle=visitors[0];
    const start=mode==='resident'?0:11.3;
    tour(start,1);
    const origin=turtle.node.position.clone(), previous=origin.clone();
    for(const [x,z,width,depth] of [[-.8,-2.62,6.8,.4],[-.8,2.62,6.8,.4],[2.65,0,.4,5.6]]) {
      const wall=new THREE.Mesh(resources.keep(new THREE.BoxGeometry(width,16,depth)),resources.keep(new THREE.MeshBasicMaterial()));
      wall.position.set(origin.x+x,4,origin.z+z);
      obstacles.add(wall);
    }
    let left=false,yaw=turtle.node.rotation.y;
    for(let i=1;i<=600 && !left;i++) {
      tour(start+i/30,1);
      assert.ok(turtle.node.visible,mode+' vanished inside the tank');
      // Walled in on three sides, the turtle neither waits nor turns back: it swims on through.
      const moved=previous.distanceTo(turtle.node.position);
      assert.ok(moved<.22,mode+' jumped');
      assert.ok(moved>.5/30,`${mode} slowed to a stop at ${i}`);
      const turn=turtle.node.rotation.y-yaw;
      assert.ok(Math.abs(Math.atan2(Math.sin(turn),Math.cos(turn)))<.06,mode+' snapped round');
      yaw=turtle.node.rotation.y;
      previous.copy(turtle.node.position);
      if(previous.distanceTo(origin)>6) left=true;
    }
    assert.ok(left,mode+' turtle stayed in the pocket');
  }
});
