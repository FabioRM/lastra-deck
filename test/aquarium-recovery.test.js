'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

async function tank(count = 1) {
  const [THREE, { makeFishMotion }, { poseFishContact }, { aquariumObstacles }, { seededRandom }, { createFoodSimulation }] =
    await Promise.all([import('three'), import('../src/renderer/aquarium-fish-motion.mjs'),
      import('../src/renderer/aquarium-fish-contact.mjs'), import('../src/renderer/aquarium-obstacles.mjs'),
      import('../src/renderer/aquarium-materials.mjs'), import('../src/renderer/aquarium-feeding.mjs')]);
  const obstacles = aquariumObstacles(), swimmingContacts = new Map(), random = seededRandom(42);
  const food = createFoodSimulation({ random, floor:()=>0 });
  const motion = makeFishMotion(17, [], food, {obstacles,swimmingContacts,visibleWidth:()=>17});
  const meshes = Array.from({length:count},()=>{
    const mesh=new THREE.Object3D();
    mesh.userData.swimStroke=new THREE.Vector2();
    return mesh;
  });
  motion.add('clown',{speed:1.32,pattern:0},meshes,random,
    {contact:{center:0,half:[.55,.25,.18]},radius:.70,height:.35,nose:.49});
  const fish=[...swimmingContacts.values()];
  function place(actor,x,z,sign=1) {
    actor.mesh.position.set(x,3.8,z);
    actor.mesh.rotation.set(0,sign===1 ? 0 : Math.PI,0,'YZX');
    actor.heading.set(sign,0,0);
    actor.pace=0;
    actor.checkpoint.copy(actor.mesh.position);
    actor.goal.set(x+sign*10,3.8,z);
    poseFishContact(actor.contact,actor.mesh.position,actor.mesh.rotation);
  }
  function wall(x,z,width,depth,height=16,y=4) {
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(width,height,depth));
    mesh.position.set(x,y,z);
    obstacles.add(mesh);
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
  function flake(x,z) {
    const piece={x,y:3.8,z,age:1,bed:0,id:food.particles.length+1,grounded:false,eaten:false};
    food.particles.push(piece);
    return piece;
  }
  return {fish,place,wall,flake,obstacles,motion,step:()=>motion.draw(1/60,1)};
}

test('a fish can pivot and swim out of a three-sided coral pocket', async()=>{
  const {fish:[actor],place,wall,obstacles,step}=await tank();
  wall(-.6,-1.35,5,.3);
  wall(-.6,1.35,5,.3);
  wall(2,0,.4,3);
  place(actor,1.05,0);
  actor.checkpointAge=3.5;
  const previous=actor.mesh.position.clone(), displacement=previous.clone();
  let distanceBack=0, escaped=false, planned=false;
  for (let frame=0;frame<900;frame++) {
    step();
    const {mesh,contact}=actor, {x,y,z}=contact.bounds;
    assert.ok(obstacles.clear(contact.center,contact.center,x,y,z));
    if (actor.escapeReady && mesh.position.x>-.6) {
      planned=true;
      assert.ok(actor.escapeGoal.x<1.6 && Math.abs(actor.escapeGoal.z)<1.2,
        'the selected escape route points through a closed wall');
    }
    displacement.subVectors(mesh.position,previous);
    distanceBack=displacement.dot(contact.axes[0])<-.00001 ? distanceBack+displacement.length() : 0;
    assert.ok(distanceBack<contact.half[0], 'reversed more than half a body');
    previous.copy(mesh.position);
    if (mesh.position.x< -3.2) {escaped=true;break;}
  }
  assert.ok(planned && escaped, 'the fish left by the open end');
});

test('a fish turning at the glass or yielding at food can resume before an escape', async()=>{
  for (const edge of [true,false]) {
    const {fish:[actor,other],place,flake,step}=await tank(2);
    place(actor,edge?16.1:0,0,edge?-1:1);
    place(other,edge?0:1.35,0);
    actor.checkpointAge=3.5;
    if (!edge) {
      actor.piece=flake(3,0);
      actor.pursueUntil=10;
      actor.passingRisk=.95;
    }
    step();
    assert.equal(actor.escapeUntil,0);
    assert.ok(actor.waiting>0);
    other.mesh.visible=false;
    const start=actor.mesh.position.clone();
    for(let i=0;i<120 && actor.mesh.position.distanceTo(start)<1.3;i++) step();
    assert.ok(actor.mesh.position.distanceTo(start)>1.2);
    assert.equal(actor.escapeUntil,0);
  }
});

test('a follower eats an accessible flake, leaves embedded food and returns to its school', async()=>{
  for (const reef of [false,true]) {
    const {fish:[lead,fish],place,wall,flake,step}=await tank(2);
    place(lead,4,-1);
    place(fish,0,0);
    if (reef) wall(2,2,.8,.8);
    const blocked=reef ? flake(2,2) : null;
    const meal=flake(1.7,0);
    lead.seek=60;
    let returned=false,claimed=false,joined=0;
    for(let i=0;i<720;i++) {
      step();
      claimed ||= fish.piece===meal;
      if (blocked) {
        assert.notEqual(fish.piece,blocked);
        assert.equal(blocked.eaten,false);
      }
      if (meal.eaten && fish.returnUntil>0) returned=true;
      if (returned && lead.mesh.position.distanceTo(fish.mesh.position)<4) joined++;
    }
    assert.ok(claimed && meal.eaten && returned && joined>180);
  }
});

test('the stroke keeps its phase and follows actual displacement out of a tight box, through a restart and a bite',async()=>{
  const {fish:[fish],place,wall,flake,step}=await tank();
  place(fish,0,0);
  const stroke=fish.mesh.userData.swimStroke;
  wall(0,0,2,2);
  const initial=fish.mesh.position.clone();
  // Walled in too tightly even to turn, the fish does not stay stuck: it swims on out of the box.
  for(let i=0;i<30;i++) step();
  assert.ok(initial.distanceTo(fish.mesh.position)>.05);
  place(fish,4,0);
  const meal=flake(6,0);
  let peak=0,afterBite=0,previous=stroke.clone();
  for(let i=0;i<240;i++) {
    step();
    const phase=(stroke.x-previous.x+Math.PI*2)%(Math.PI*2);
    assert.ok(phase>.02 && phase<.18);
    assert.ok(Math.abs(stroke.y-previous.y)<.066);
    peak=Math.max(peak,stroke.y);
    if(meal.eaten) afterBite++;
    previous.copy(stroke);
  }
  assert.ok(peak>.6 && afterBite>60);
});

test('the first meal uses the instanced colours prepared with the empty tank',async()=>{
  const [THREE,{makeFood},{aquariumResources}]=await Promise.all([
    import('three'),import('../src/renderer/aquarium-feeding.mjs'),import('../src/renderer/aquarium-materials.mjs')]);
  const scene=new THREE.Scene(),resources=aquariumResources(),food={particles:[]};
  const paint=makeFood(scene,resources,{},food);
  const [grains]=scene.children;
  try {
    paint();
    assert.equal(grains.count,0);
    const colors=grains.instanceColor;
    assert.ok(colors);
    food.particles.push({x:1,y:2,z:3,size:.1,age:.1,phase:0,color:'#ffaa55',type:'flakes'});
    paint();
    assert.equal(grains.count,1);
    assert.equal(grains.instanceColor,colors);
    assert.ok(colors.version>0);
  } finally {
    grains.dispose();
    resources.dispose();
  }
});

test('a passing route checks the whole body sweep across depth and height', async () => {
  const {fishContact, poseFishContact, fishContactsOverlap} = await import('../src/renderer/aquarium-fish-contact.mjs');
  const {Euler,Vector3} = await import('three');
  const body={center:0,half:[.45,.24,.18]};
  const a=fishContact(body,1), b=fishContact(body,1);
  const pose=new Euler(.15,.55,0);
  poseFishContact(a,new Vector3(-2,2,-1),pose);
  poseFishContact(b,new Vector3(0,3,0),pose);
  const travel=new Vector3(4,2,2);
  assert.equal(fishContactsOverlap(a,b),false);
  assert.equal(fishContactsOverlap(a,b,travel),true);
  poseFishContact(a,new Vector3(2,4,1),pose);
  assert.equal(fishContactsOverlap(a,b),false);
  // Overlap in each projected plane at different times is a safe pass.
  poseFishContact(b,new Vector3(-1,4,1),pose);
  poseFishContact(a,new Vector3(-2,2,-1),pose);
  assert.equal(fishContactsOverlap(a,b,travel),false);
});

test('a cruising fish banks into open water before reaching a submerged reef',async()=>{
  const {fish:[actor],place,wall,obstacles,step}=await tank();
  place(actor,-5,0);
  wall(0,0,.8,12,4,2);
  actor.pace=actor.cruise;
  let crossed=false, climbedEarly=false, stationary=0;
  const previous=actor.mesh.position.clone();
  for(let i=0;i<420;i++) {
    step();
    const p=actor.mesh.position,c=actor.contact;
    assert.ok(obstacles.clear(c.center,c.center,c.bounds.x,c.bounds.y,c.bounds.z));
    if(p.x<-1.5 && p.y>4.12) climbedEarly=true;
    stationary=p.distanceTo(previous)<.001 ? stationary+1 : 0;
    assert.ok(stationary<12,'the fish stopped in front of the reef');
    previous.copy(p);
    if(p.x>1.3) {crossed=true;break;}
  }
  assert.ok(climbedEarly && crossed,'the fish should cross above the reef in one pass');
});

test('a splash startles nearby fish into a short burst away from it while distant fish keep cruising', async()=>{
  const {fish:[near,far],place,motion,step}=await tank(2);
  place(near,0,0);
  place(far,-12,-6);
  for (let frame=0;frame<90;frame++) step();
  const splash=near.mesh.position.clone().add({x:.6,y:.4,z:0});
  const startNear=near.mesh.position.distanceTo(splash), farFrom=far.mesh.position.clone();
  motion.startle(splash.x,splash.y,splash.z);
  assert.ok(near.startleUntil>0 && near.startleStrength>.5, 'the nearby fish is startled');
  assert.equal(far.startleUntil,0, 'a fish outside the radius stays calm');
  let fastest=0;
  for (let frame=0;frame<45;frame++) {
    const before=near.mesh.position.clone();
    step();
    fastest=Math.max(fastest,near.mesh.position.distanceTo(before)*60);
    assert.ok(Number.isFinite(near.mesh.userData.swimStroke.x));
  }
  assert.ok(near.mesh.position.distanceTo(splash)>startNear+.8, 'the fish darts away from the splash');
  assert.ok(fastest>near.cruise*1.1, 'the escape is faster than cruising');
  assert.ok(far.mesh.position.distanceTo(farFrom)>.3, 'the distant fish keeps swimming');
});

test('a fish that has swum into the scenery by a side of the view makes for open water, not the glass', async()=>{
  const {fish:[fish],place,wall,obstacles,step}=await tank();
  // A thicket reaching from the bed to the surface beside the right-hand glass, with the fish inside it
  // heading for the glass while its waypoint lies back across the tank.
  wall(14,0,5,5);
  place(fish,14,0);
  fish.goal.set(-6,3.8,0);
  let pinned=0, longest=0, cleared=-1;
  for(let i=0;i<600;i++) {
    const before=fish.mesh.position.clone();
    step();
    const {center,bounds:{x,y,z}}=fish.contact;
    if (cleared<0 && obstacles.clear(center,center,x,y,z)) cleared=i;
    // Pressed against the glass, the fish would stand still there.
    pinned=fish.mesh.position.distanceTo(before)<.005 ? pinned+1 : 0;
    longest=Math.max(longest,pinned);
  }
  assert.ok(cleared>=0 && cleared<360, `still inside the scenery after ${((cleared<0 ? 600 : cleared)/60).toFixed(1)} s`);
  assert.ok(longest<30, `stood still for ${(longest/60).toFixed(2)} s`);
  assert.ok(fish.mesh.position.x<8, `still by the glass at x ${fish.mesh.position.x.toFixed(2)}`);
});

test('the sides of the view are measured from its middle, so no fish crosses over in sight', async()=>{
  const [THREE,{makeFishMotion},{seededRandom},{createFoodSimulation}]=await Promise.all([import('three'),
    import('../src/renderer/aquarium-fish-motion.mjs'),import('../src/renderer/aquarium-materials.mjs'),
    import('../src/renderer/aquarium-feeding.mjs')]);
  // The camera stands right of the tank's centre line and looks across it, so the view is off centre.
  const visibleWidth=z=>12*(1-z/17.5), viewCentre=z=>1.2-z*.06;
  const swimmingContacts=new Map(), random=seededRandom(8397);
  const motion=makeFishMotion(12,[],createFoodSimulation({random,floor:()=>0}),
    {visibleWidth,viewCentre,waterline:6.8,swimmingContacts,edgeExits:true});
  const meshes=Array.from({length:12},()=>{
    const mesh=new THREE.Object3D();
    mesh.userData.swimStroke=new THREE.Vector4();
    return mesh;
  });
  motion.add('anthias',{speed:1.2,pattern:3},meshes,random,{contact:{center:0,half:[.5,.22,.14]},radius:.6,height:.3,nose:.45});
  const fish=[...swimmingContacts.values()];
  // The step that carried a fish out of sight came before it crossed, so allow for one step's travel.
  const hidden=(x,z,f,travel=0)=>Math.abs(x-viewCentre(z))-f.contact.radius-.3+travel>visibleWidth(z);
  const last=new Map(fish.map(f=>[f,f.mesh.position.clone()]));
  let crossings=0, nearest=Infinity;
  for (let tick=0; tick<150*30; tick++) {
    motion.draw(1/30,.8);
    for (const f of fish) {
      const before=last.get(f), {x,z}=f.mesh.position;
      if (before.distanceTo(f.mesh.position)>1) {
        crossings++;
        assert.ok(hidden(before.x,before.z,f,.25) && hidden(x,z,f),
          `a fish crossed over in sight from x ${before.x.toFixed(2)} to ${x.toFixed(2)} at depth ${z.toFixed(2)}`);
      }
      // Clear of the sides, a fish keeps within the view measured from its middle.
      if (!f.exit && !f.wrapFrom && !f.outside) nearest=Math.min(nearest,visibleWidth(z)-Math.abs(x-viewCentre(z)));
      before.copy(f.mesh.position);
    }
  }
  assert.ok(crossings>=1, 'no fish came back in from the opposite side');
  assert.ok(nearest>-.05, `a fish strayed ${(-nearest).toFixed(2)} past a side of the view`);
});
