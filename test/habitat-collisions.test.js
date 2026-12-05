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

test('a resident turtle swims round a full-height reef pillar without ever pausing', async (t) => {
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
  let passed=false, touching=0, streak=0;
  for(let i=0;i<1800;i++) {
    tour(i/30,1);
    assert.ok(turtle.node.visible);
    const {center,bounds}=turtle.contact;
    // Its broad flippers may brush the pillar as it rounds the corner, but only briefly.
    const touch=!obstacles.clear(center,center,bounds.x,bounds.y,bounds.z);
    streak=touch ? streak+1/30 : 0;
    touching+=touch ? 1/30 : 0;
    assert.ok(streak<1,`turtle stayed against the pillar for ${streak.toFixed(2)} s at ${i}`);
    if(i>1) {
      const moved=previous.distanceTo(turtle.node.position);
      assert.ok(moved<.2,`turtle jumped ${moved.toFixed(2)} at ${i}`);
      assert.ok(moved>.3/30,`turtle paused at ${i}`);
    }
    previous.copy(turtle.node.position);
    if(previous.x>6.5) passed=true;
  }
  assert.ok(touching<1.5,`turtle touched the pillar for ${touching.toFixed(2)} s`);
  assert.ok(passed,'turtle stayed on the near side of the pillar');
});

test('resident and visiting turtles back out of a three-sided reef and swim round it without pausing', async (t) => {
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
    let retreated=false,passed=false,yaw=turtle.node.rotation.y,touching=0,streak=0;
    for(let i=1;i<=1800 && !passed;i++) {
      tour(start+i/30,1);
      assert.ok(turtle.node.visible,mode+' vanished inside the tank');
      const {center,bounds}=turtle.contact;
      // Wedged among walls barely wider than its flippers, it may brush them, but never stays.
      const touch=!obstacles.clear(center,center,bounds.x,bounds.y,bounds.z);
      streak=touch ? streak+1/30 : 0;
      touching+=touch ? 1/30 : 0;
      assert.ok(streak<2,`${mode} stayed against the reef for ${streak.toFixed(2)} s`);
      const moved=previous.distanceTo(turtle.node.position);
      assert.ok(moved<.22,mode+' jumped');
      if(i>1) assert.ok(moved>.3/30,`${mode} paused at ${i}`);
      const turn=turtle.node.rotation.y-yaw;
      assert.ok(Math.abs(Math.atan2(Math.sin(turn),Math.cos(turn)))<.06,mode+' snapped to the tour heading');
      yaw=turtle.node.rotation.y;
      previous.copy(turtle.node.position);
      if(previous.x<origin.x-4) retreated=true;
      if(retreated && previous.x>origin.x+3) passed=true;
    }
    assert.ok(touching<4,`${mode} touched the reef for ${touching.toFixed(2)} s`);
    assert.ok(passed,mode+' turtle could not leave the pocket and resume its pass');
  }
});
