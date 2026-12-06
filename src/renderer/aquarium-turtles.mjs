import * as THREE from '../../node_modules/three/build/three.module.js';
import { placeMesh, waterLit } from './aquarium-materials.mjs';
import { fishContact, fishContactsOverlap, poseFishContact } from './aquarium-fish-contact.mjs';
import { addFaunaEmission } from './aquarium-fauna-glow.mjs';

export function turtlePass(time, mode, index) {
  const elapsed = time - 1.8 - index*8.3;
  const length = mode === 'frequent' ? 19 : 24;
  const interval = mode === 'frequent' ? 31 : 62;
  if (elapsed < 0) return null;
  const age = elapsed % interval;
  return age < length ? { progress:age/length, direction:(Math.floor(elapsed/interval)+index)%2 ? -1 : 1 } : null;
}

function shellMaterial(resources, uniforms, hawksbill) {
  const material=waterLit(resources,uniforms,{color:hawksbill?'#92704c':'#797653',roughness:.64},{grain:'organic'});
  material.userData.habitatFinish='shell';
  const tint=material.onBeforeCompile;
  material.customProgramCacheKey=()=>`aquarium-turtle-shell-${hawksbill}`;
  material.onBeforeCompile=(shader)=>{
    tint(shader);
    shader.vertexShader='varying vec3 carapace;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n carapace=position;');
    shader.fragmentShader='varying vec3 carapace;\n'+shader.fragmentShader.replace('#include <color_fragment>',/* glsl */`
      #include <color_fragment>
      vec2 p=vec2(carapace.x*3.6,carapace.z*2.7);
      p+=vec2(.11*sin(p.y*2.1),.065*cos(p.x*2.4));
      vec2 grid=vec2(1.,1.73205);
      vec2 a=mod(p,grid)-.5*grid;
      vec2 b=mod(p-.5*grid,grid)-.5*grid;
      vec2 scuteOffset=dot(a,a)<dot(b,b) ? a : b;
      vec2 q=abs(scuteOffset);
      float edge=max(q.x,dot(q,vec2(.5,.866)));
      float seam=smoothstep(.403,.476,edge);
      vec2 cell=p-scuteOffset;
      float shade=fract(sin(dot(cell,vec2(61.3,17.1)))*471.13);
      float lines=sin(edge*37.+.66*cos(atan(scuteOffset.y,scuteOffset.x)*4.));
      float gloss=.72+.31*shade+.10*lines;
      diffuseColor.rgb *= gloss * mix(vec3(1.),vec3(.43,.40,.35),seam*.86);
      diffuseColor.rgb += ${hawksbill ? 'vec3(.12,.058,.018)' : 'vec3(.044,.044,.018)'}*smoothstep(.69,.95,shade)*(1.-seam);
    `);
    addFaunaEmission(shader,uniforms,/* glsl */`
      float innerRim=(1.-smoothstep(.016,.047,abs(edge-.36)))*smoothstep(.19,.62,shade);
      float growthRing=(1.-smoothstep(.012,.036,abs(edge-.22)))*smoothstep(.58,.85,shade);
      vec3 crest=${hawksbill ? 'vec3(.49,.26,1.37)' : 'vec3(.07,1.16,.77)'};
      vec3 enamel=${hawksbill ? 'vec3(.96,.24,.68)' : 'vec3(.12,.69,1.36)'};
      float pulse=.9+.1*sin(tankTime*.65+cell.x*.61+cell.y*.92);
      totalEmissiveRadiance+=faunaNight*pulse*(crest*seam*.85+enamel*(innerRim+growthRing*.6));
    `);
  };
  return material;
}

function flipperShape(side, rear) {
  const points=[], indices=[];
  const length=rear ? .68 : 1.21;
  const span=rear ? .27 : .39;
  for (let i=0; i<=13; i++) {
    const t=i/13, center=-.34*t-.52*t*t;
    const radius=Math.max(.013,Math.pow(Math.sin(Math.PI*(.11+.89*t)),.76));
    for (let j=0; j<=10; j++) {
      const angle=j/10*Math.PI*2;
      points.push(center+Math.cos(angle)*radius*span,
        .052*Math.sin(angle)*radius-.13*t*t, t*length*side);
      if (i && j) {
        const k=points.length/3-1;
        if (side > 0) indices.push(k-12,k-11,k-1,k-1,k-11,k);
        else indices.push(k-12,k-1,k-11,k-1,k,k-11);
      }
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function makeTurtles(scene, resources, uniforms, settings, random, visibleWidth, options = {}) {
  const { visitors, swimmingContacts } = options;
  if (!settings.stock.greenTurtle && !settings.stock.hawksbill) return () => {};
  const dome=resources.keep(new THREE.SphereGeometry(1,35,20,0,Math.PI*2,0,Math.PI*.55));
  const body=resources.keep(new THREE.SphereGeometry(1,21,14));
  const rim=resources.keep(new THREE.TorusGeometry(1,.046,9,56).rotateX(Math.PI/2));
  const flippers=[false,true].flatMap(rear => [-1,1].map(side=>resources.keep(flipperShape(side,rear))));
  const belly=waterLit(resources,uniforms,{color:'#c1ad7f',roughness:.7},{grain:'organic'});
  const eye=resources.keep(new THREE.MeshStandardMaterial({color:'#181b16',roughness:.25}));
  const turtles=[];

  for (const id of ['greenTurtle','hawksbill']) {
    const count=settings.stock[id];
    if (!count) continue;
    const hawksbill=id==='hawksbill';
    const shell=shellMaterial(resources,uniforms,hawksbill);
    const skin=waterLit(resources,uniforms,{color:hawksbill?'#948063':'#7f8b6d',roughness:.71,side:THREE.DoubleSide},{grain:'organic'});
    for (let i=0;i<count;i++) {
      const node=new THREE.Group();
      scene.add(node);
      node.scale.setScalar((hawksbill ? .74 : .93)+random()*.19);
      placeMesh(node,dome,shell,-.105,.14,0,1.01,.51,.73);
      placeMesh(node,rim,shell,-.11,.102,0,.995,.58,.73);
      placeMesh(node,body,belly,-.095,.056,0,.93,.205,.654);
      placeMesh(node,body,skin,-1.0,.027,0,.235,.072,.10).rotation.z=.14;
      const head=new THREE.Group();
      head.position.set(.69,.094,0);
      node.add(head);
      placeMesh(head,body,skin,.09,.011,0,.35,.154,.189);
      placeMesh(head,body,skin,.32,.015,0,hawksbill?.227:.19,.172,.178);
      placeMesh(head,body,belly,.461,-.044,0,hawksbill?.123:.103,.071,.128);
      // The hawksbill's hooked, narrow beak; the green turtle's short rounded one.
      if (hawksbill) placeMesh(head,body,belly,.57,-.02,0,.09,.06,.05).rotation.z=-.6;
      for (const side of [-1,1]) {
        placeMesh(head,body,eye,.372,.096,side*.147,.049,.042,.021);
        placeMesh(head,body,skin,.29,.13,side*.133,.105,.055,.047);
      }
      const fins=flippers.map((shape,index)=>{
        const side=index%2===0 ? -1:1, rear=index>=2;
        const pivot=new THREE.Group();
        pivot.position.set(rear?-.72:.48,.06,side*(rear?.39:.52));
        node.add(pivot);
        placeMesh(pivot,shape,skin,0,0,0);
        return {pivot,side,rear};
      });
      // Include the front flippers throughout their stroke.
      const shape={center:.045,half:[1.43,.82,1.76]};
      // Every minute or so the turtle rises to breathe; a touch nearby makes it raise its head.
      const turtle={node,head,fins,phase:random()*6.28,clock:0,blocker:null,nudgeAt:0,speed:0,yawRate:0,lift:0,
        breatheAt:0, breathing:0, breathed:false, alarmUntil:-1, headLift:0,
        heading:new THREE.Vector3(1,0,0),velocity:new THREE.Vector3(),
        contact:fishContact(shape,node.scale.x),trial:fishContact(shape,node.scale.x)};
      // Derived from the phase, so the shared dice are left as they were.
      turtle.breatheAt=30+i*17+turtle.phase*4;
      turtles.push(turtle);
      visitors?.push(turtle);
      swimmingContacts?.set(node,turtle);
      node.visible=false;
    }
  }

  const point=new THREE.Vector3(), ahead=new THREE.Vector3(), rotation=new THREE.Euler();
  let lastTime=0;
  function route(out, progress, direction, index, resident) {
    const arc=progress*Math.PI*2;
    const z=resident ? -4.7+Math.cos(arc)*6.8-(index%2)*3.1
      : -6.8+Math.sin(Math.PI*progress)*8.9-(index%2)*2.6+Math.sin(arc)*1.26;
    const x=resident ? Math.sin(arc)*.87 : (progress*2-1)*1.43*direction;
    out.set(visibleWidth(z)*x,2.7 + .63*Math.sin(arc+.79+index) + (index%2)*.53,z);
  }
  const travel=new THREE.Vector3(), trialStart=new THREE.Vector3();
  // The scenery at a pose, ignoring fish: used only to rise over a rock, never to stop.
  function openLeg(turtle,from,to,angles) {
    poseFishContact(turtle.trial,to,angles);
    const {center,bounds}=turtle.trial;
    travel.subVectors(from,to);
    trialStart.copy(center).add(travel);
    return !options.obstacles || options.obstacles.clear(trialStart,center,bounds.x,bounds.y,bounds.z);
  }

  // The turtle is the largest swimmer and gives way to nothing. It follows its tour at an even pace,
  // turning, climbing and diving smoothly at a limited rate. It rises over a rock it sees ahead, and
  // swims straight through anything else: fish dart aside, and it never pauses, turns back or jumps.
  const wish=new THREE.Vector3(), target=new THREE.Vector3(), next=new THREE.Vector3();
  const passAt=(clock,index,resident)=>resident ? { progress:clock/(37+index*3)+index*.36,direction:1 }
    : turtlePass(clock,settings.turtleVisits,index);

  function place(turtle,index,resident,ceiling) {
    const {node}=turtle;
    const pass=passAt(turtle.clock,index,resident);
    route(point,pass.progress,pass.direction,index,resident);
    const later=passAt(turtle.clock+.5,index,resident) ?? pass;
    route(ahead,later.progress,later.direction,index,resident);
    turtle.heading.subVectors(ahead,point).setY(0);
    if (turtle.heading.lengthSq()<1e-6) turtle.heading.set(1,0,0);
    turtle.heading.normalize();
    rotation.set(0,-Math.atan2(turtle.heading.z,turtle.heading.x),0);
    point.y=THREE.MathUtils.clamp(point.y,.95,ceiling);
    node.position.copy(point);
    node.rotation.copy(rotation);
    poseFishContact(turtle.contact,point,rotation);
    turtle.speed=1.4;
    turtle.lift=0;
    node.visible=true;
  }

  function startle(x, z, radius=4.5) {
    for (const turtle of turtles) {
      const {position}=turtle.node;
      if (turtle.node.visible && Math.hypot(position.x-x,position.z-z)<radius) turtle.alarmUntil=lastTime+1.8;
    }
  }

  return Object.assign((time,day) => {
    const delta=Math.max(0,time-lastTime);
    lastTime=time;
    const waterline=options.waterline ?? 7.25;
    const ceiling=waterline-1;
    for (const [i,turtle] of turtles.entries()) {
      const {node,head,fins,phase}=turtle;
      const resident=settings.turtleVisits==='resident';
      const rate=resident ? 1 : .84+day*.16;
      turtle.velocity.set(0,0,0);
      if (!node.visible) turtle.clock+=delta*rate;
      const pass=passAt(turtle.clock,i,resident);
      if (!pass) {
        node.visible=false;
        continue;
      }
      if (!node.visible) {
        place(turtle,i,resident,ceiling);
        continue;
      }
      const step=Math.min(delta,.1);
      const stroke=time*(1.9+day*.43)+phase;

      // The tour runs on while the turtle keeps up with it and waits for it when it falls behind;
      // the turtle heads for a point a little further along it.
      route(point,pass.progress,pass.direction,i,resident);
      const lag=Math.hypot(point.x-node.position.x,point.z-node.position.z);
      turtle.clock+=step*rate*THREE.MathUtils.clamp(1.6-lag/3.5,0,1);
      const lead=passAt(turtle.clock+2.4,i,resident) ?? pass;
      route(target,lead.progress,lead.direction,i,resident);
      // Time to breathe: up to just below the surface, a ripple as the nostrils break it, then back down.
      if (!turtle.breathing && time>=turtle.breatheAt) { turtle.breathing=time+9; turtle.breathed=false; }
      if (turtle.breathing && time>=turtle.breathing) { turtle.breathing=0; turtle.breatheAt=time+45+(turtle.phase*7.3+time)%30; }
      const breathCeiling=turtle.breathing ? waterline-.42 : ceiling;
      if (turtle.breathing) {
        target.y=breathCeiling;
        if (!turtle.breathed && node.position.y>waterline-.75) {
          turtle.breathed=true;
          turtle.alarmUntil=Math.max(turtle.alarmUntil,time+1.4);
          const nose=node.position.clone().addScaledVector(turtle.heading,.7*node.scale.x);
          options.surface?.(nose.x,nose.z);
          turtle.breathing=Math.min(turtle.breathing,time+1.6);
        }
      }

      // Rise early over a rock seen a body length or two ahead, and settle back down after it.
      ahead.copy(node.position).addScaledVector(turtle.heading,2.2);
      rotation.copy(node.rotation);
      const rock=!openLeg(turtle,ahead,ahead,rotation);
      turtle.lift=rock ? Math.min(2.8,turtle.lift+step*1.1) : Math.max(0,turtle.lift-step*.45);
      target.y=THREE.MathUtils.clamp(target.y+turtle.lift,.95,breathCeiling);

      // Turn towards it smoothly, at a limited rate, and swim on at an even pace.
      const heading=turtle.heading;
      wish.subVectors(target,node.position);
      if (wish.lengthSq()<1e-6) wish.copy(heading);
      wish.normalize();
      const yawNow=Math.atan2(heading.z,heading.x), pitchNow=Math.asin(THREE.MathUtils.clamp(heading.y,-1,1));
      const yawTurn=Math.atan2(Math.sin(Math.atan2(wish.z,wish.x)-yawNow),Math.cos(Math.atan2(wish.z,wish.x)-yawNow));
      turtle.yawRate=THREE.MathUtils.damp(turtle.yawRate,THREE.MathUtils.clamp(yawTurn*2,-1,1),4,step);
      const yaw=yawNow+turtle.yawRate*step;
      const pitchWanted=THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(wish.y,-1,1)),-.42,turtle.breathing ? .62 : .5);
      const pitch=pitchNow+THREE.MathUtils.clamp(pitchWanted-pitchNow,-step*.6,step*.6);
      heading.set(Math.cos(pitch)*Math.cos(yaw),Math.sin(pitch),Math.cos(pitch)*Math.sin(yaw));
      const pace=1.65*rate*(.72+.28*Math.max(0,Math.cos(yawTurn)));
      turtle.speed=THREE.MathUtils.damp(turtle.speed,pace,1.4,step);
      next.copy(node.position).addScaledVector(heading,turtle.speed*step);
      next.y=THREE.MathUtils.clamp(next.y,.95,breathCeiling);
      rotation.set(.07*Math.sin(stroke)-turtle.yawRate*.22,-yaw,pitch+.06*Math.sin(stroke*.49));

      if (step>0) turtle.velocity.subVectors(next,node.position).multiplyScalar(1/step);
      poseFishContact(turtle.trial,next,rotation);
      // A fish in the way darts aside; the turtle swims on regardless.
      if (!turtleRoom(turtle)) nudge(turtle,time);
      node.position.copy(next);
      node.rotation.copy(rotation);
      const previous=turtle.contact;
      turtle.contact=turtle.trial;
      turtle.trial=previous;

      turtle.headLift=THREE.MathUtils.damp(turtle.headLift,time<turtle.alarmUntil ? 1 : 0,time<turtle.alarmUntil ? 7 : 2,step);
      head.rotation.z=.12*Math.sin(stroke*.54)+.42*turtle.headLift;
      head.rotation.y=.14*Math.sin(stroke*.38);
      for (const {pivot,side,rear} of fins) {
        const kick=stroke+(rear?1.4:0)+side*.18;
        pivot.rotation.x=side*(Math.sin(kick)*(rear?.25:.55)+.08);
        pivot.rotation.y=side*(Math.cos(kick)*(rear?.21:.32)+.10);
        pivot.rotation.z=.13*Math.sin(kick*.72);
      }
    }
  },{ startle });

  function turtleRoom(turtle,sweep) {
    turtle.blocker=null;
    if (swimmingContacts) for (const [node,other] of swimmingContacts) {
      if (node!==turtle.node && node.visible && fishContactsOverlap(turtle.trial,other.contact,sweep)) { turtle.blocker=other; return false; }
    }
    if (visitors) for (const other of visitors) {
      if (!swimmingContacts?.has(other.node) && other!==turtle && other.node.visible
        && fishContactsOverlap(turtle.trial,other.contact,sweep)) { turtle.blocker=other; return false; }
    }
    return true;
  }

  // A turtle nosing through a school makes the fish in its way dart aside, out of its path,
  // instead of stopping and waiting for them to swim on.
  function nudge(turtle,time) {
    const other=turtle.blocker;
    if (!options.scare || !other?.contact || time<turtle.nudgeAt) return;
    turtle.nudgeAt=time+.8;
    const {position,rotation}=turtle.node;
    const dx=Math.cos(rotation.y), dz=-Math.sin(rotation.y), {center}=other.contact;
    const along=Math.max(0,(center.x-position.x)*dx+(center.z-position.z)*dz);
    // Startle from just across the turtle's path, so even a fish right ahead darts off to one side.
    const across=(center.x-position.x)*-dz+(center.z-position.z)*dx;
    const side=across<0 ? -1 : 1;
    options.scare(position.x+dx*along+dz*side*.7,center.y,position.z+dz*along-dx*side*.7,turtle.contact.half[2]+1.5);
  }
}
