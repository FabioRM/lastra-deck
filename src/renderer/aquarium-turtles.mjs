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
      const turtle={node,head,fins,phase:random()*6.28,clock:0,detour:null,blocker:null,nudgeAt:0,side:1,speed:0,yawRate:0,steerIn:0,open:true,
        mark:0,markAt:-Infinity,heading:new THREE.Vector3(1,0,0),course:new THREE.Vector3(1,0,0),
        lastHeading:new THREE.Vector3(1,0,0),backing:false,backUntil:0,velocity:new THREE.Vector3(),
        contact:fishContact(shape,node.scale.x),trial:fishContact(shape,node.scale.x)};
      turtles.push(turtle);
      visitors?.push(turtle);
      swimmingContacts?.set(node,turtle);
      node.visible=false;
    }
  }

  const point=new THREE.Vector3(), ahead=new THREE.Vector3(), rotation=new THREE.Euler();
  let lastTime=0, revision=options.obstacles?.revision;
  function route(out, progress, direction, index, resident) {
    const arc=progress*Math.PI*2;
    const z=resident ? -4.7+Math.cos(arc)*6.8-(index%2)*3.1
      : -6.8+Math.sin(Math.PI*progress)*8.9-(index%2)*2.6+Math.sin(arc)*1.26;
    const x=resident ? Math.sin(arc)*.87 : (progress*2-1)*1.43*direction;
    out.set(visibleWidth(z)*x,2.7 + .63*Math.sin(arc+.79+index) + (index%2)*.53,z);
  }
  const probe=new THREE.Vector3(), travel=new THREE.Vector3(), trialStart=new THREE.Vector3();
  const turns=[[1,0,0],[-1,0,0],[0,0,1],[0,0,-1],[0,1,0],[0,-1,0]];
  // A leg is open when it clears the scenery. Fish never block the turtle: they are nudged aside,
  // and a fish that is still in the way brushes past it.
  function openLeg(turtle,from,to,angles) {
    poseFishContact(turtle.trial,to,angles);
    const {center,bounds}=turtle.trial;
    travel.subVectors(from,to);
    trialStart.copy(center).add(travel);
    return !options.obstacles || options.obstacles.clear(trialStart,center,bounds.x,bounds.y,bounds.z);
  }

  // Search from the actual shell position, including steps away from the tour.
  // Each leg must fit both the shell and extended flippers before we commit to it.
  function findDetour(turtle,pass,index,resident,ceiling) {
    const period=resident ? 37+index*3 : settings.turtleVisits==='frequent' ? 19 : 24;
    // Rejoin the tour a little further on; only when that is closed, further still, past a long reef.
    return searchDetour(turtle,pass,index,resident,ceiling,period,[2.4,4.8,7.2,10.8])
      ?? searchDetour(turtle,pass,index,resident,ceiling,period,[14.4,19.2]);
  }

  function searchDetour(turtle,pass,index,resident,ceiling,period,times) {
    const origin=turtle.node.position, angles=turtle.node.rotation;
    const goals=[];
    for(const seconds of times) {
      const advance=resident ? seconds : Math.min(seconds,(.999-pass.progress)*period);
      if(advance<=0) break;
      // At the tour's own height or, when a reef stands across it, above the reef.
      for(const rise of [0,1.2,2.4]) {
        const goal=new THREE.Vector3();
        route(goal,pass.progress+advance/period,pass.direction,index,resident);
        goal.y=THREE.MathUtils.clamp(goal.y+rise,.95,ceiling);
        if(openLeg(turtle,goal,goal,angles)) { goals.push({goal,clock:turtle.clock+advance}); break; }
      }
      if(!resident && advance<seconds) break;
    }
    if(!goals.length) return null;
    const queue=[{p:origin,parent:null,x:0,y:0,z:0}], visited=new Set(['0,0,0']);
    for(let i=0;i<queue.length && i<700;i++) {
      const step=queue[i];
      for(const {goal,clock} of goals) {
        if(!openLeg(turtle,step.p,goal,angles)) continue;
        const path=[goal];
        for(let link=step;link.parent;link=link.parent) path.unshift(link.p);
        return {path,clock};
      }
      for(const [dx,dy,dz] of turns) {
        const x=step.x+dx,y=step.y+dy,z=step.z+dz,key=x+','+y+','+z;
        if(visited.has(key)) continue;
        probe.set(origin.x+x*1.65,origin.y+y*1.22,origin.z+z*1.65);
        if(probe.z< -17 || probe.z>8.5 || probe.y<.95 || probe.y>ceiling ||
          Math.abs(probe.x)>visibleWidth(probe.z)*1.46 || !openLeg(turtle,step.p,probe,angles)) continue;
        visited.add(key);
        queue.push({p:probe.clone(),parent:step,x,y,z});
      }
    }
    return null;
  }

  // The turtle swims by steering, like the fish. Its tour is a target that runs a little ahead of it
  // and waits for it when it falls behind. It heads for that target at an even pace, looking a few
  // body lengths ahead to glide round or over the reef, and turns, climbs and dives smoothly at a
  // limited rate. Only when the tour has been kept waiting for a few seconds does it plan a way out
  // of a pocket in the reef, and then it steers through that route the same way. It never stops:
  // fish dart aside or brush past, and with no way round at all it swims on through.
  const STEER_YAWS = [0,.3,-.3,.62,-.62,.95,-.95,1.35,-1.35,1.9,-1.9,2.5,-2.5,3.05,-3.05,Math.PI];
  const STEER_PITCHES = [0,.3,-.24,.55];
  const wish=new THREE.Vector3(), course=new THREE.Vector3(), candidate=new THREE.Vector3();
  const target=new THREE.Vector3(), next=new THREE.Vector3(), steerAngles=new THREE.Euler();
  const passAt=(clock,index,resident)=>resident ? { progress:clock/(37+index*3)+index*.36,direction:1 }
    : turtlePass(clock,settings.turtleVisits,index);

  function openPoses(turtle,position,direction,look,angles) {
    for (const share of [.2,.55,1]) {
      next.copy(position).addScaledVector(direction,look*share);
      if (!openLeg(turtle,next,next,angles)) return false;
    }
    return true;
  }

  function inside(point,ceiling) {
    return point.y>=.95 && point.y<=ceiling && point.z>=-17 && point.z<=8.5 && Math.abs(point.x)<=visibleWidth(point.z)*1.46;
  }

  // The clearest course towards the target: the most direct one whose next few body lengths are open.
  function steer(turtle,ceiling) {
    const position=turtle.node.position;
    wish.subVectors(target,position);
    const distance=wish.length();
    if (distance<1e-3) wish.copy(turtle.heading);
    else wish.multiplyScalar(1/distance);
    const look=Math.min(Math.max(distance,1.2),3.4);
    const baseYaw=Math.atan2(wish.z,wish.x), basePitch=Math.asin(THREE.MathUtils.clamp(wish.y,-1,1));
    let best=-Infinity;
    for (const yawOffset of STEER_YAWS) {
      for (const pitchOffset of STEER_PITCHES) {
        const yaw=baseYaw+yawOffset*turtle.side, pitch=THREE.MathUtils.clamp(basePitch+pitchOffset,-.42,.5);
        candidate.set(Math.cos(pitch)*Math.cos(yaw),Math.sin(pitch),Math.cos(pitch)*Math.sin(yaw));
        const score=candidate.dot(wish)*1.25+candidate.dot(turtle.heading)*.7-Math.abs(pitchOffset)*.45;
        if (score<=best) continue;
        probe.copy(position).addScaledVector(candidate,look);
        if (!inside(probe,ceiling)) continue;
        steerAngles.set(0,-yaw,pitch);
        // Judge a course by the poses along it, not by where the turtle already is, so one
        // resting against a rock can still turn away from it.
        if (!openPoses(turtle,position,candidate,look,steerAngles)) continue;
        best=score;
        course.copy(candidate);
        // Keep rounding an obstacle on the same side once a side is chosen.
        if (Math.abs(yawOffset)>.2) turtle.side=Math.sign(yawOffset*turtle.side);
      }
    }
    if (best===-Infinity) course.copy(wish);
    return best>-Infinity;
  }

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
    turtle.lastHeading.copy(turtle.heading);
    // On the tour, or just above a reef that stands on it.
    for (const rise of [0,1.2,2.4,3.6]) {
      next.copy(point);
      next.y=THREE.MathUtils.clamp(point.y+rise,.95,ceiling);
      if (openLeg(turtle,next,next,rotation) || rise===3.6) break;
    }
    node.position.copy(next);
    node.rotation.copy(rotation);
    poseFishContact(turtle.contact,next,rotation);
    turtle.speed=1.2;
    turtle.mark=turtle.clock;
    turtle.markAt=-Infinity;
    turtle.detour=null;
    node.visible=true;
  }

  return (time,day) => {
    const delta=Math.max(0,time-lastTime);
    lastTime=time;
    const moved=revision!==options.obstacles?.revision;
    revision=options.obstacles?.revision;
    const ceiling=(options.waterline ?? 7.25)-1;
    for (const [i,turtle] of turtles.entries()) {
      const {node,head,fins,phase}=turtle;
      const resident=settings.turtleVisits==='resident';
      const rate=resident ? 1 : .84+day*.16;
      if (moved) turtle.detour=null;
      turtle.velocity.set(0,0,0);
      if (!node.visible) turtle.clock+=delta*rate;
      const pass=passAt(turtle.clock,i,resident);
      if (!pass) {
        turtle.detour=null;
        node.visible=false;
        continue;
      }
      if (!node.visible) {
        // Appearing: take up the tour this frame and start swimming on the next.
        place(turtle,i,resident,ceiling);
        turtle.markAt=time;
        continue;
      }
      const stroke=time*(1.9+day*.43)+phase;
      const step=Math.min(delta,.1);

      // The tour runs on while the turtle keeps up with it and waits for it when it falls behind.
      route(point,pass.progress,pass.direction,i,resident);
      const lag=Math.hypot(point.x-node.position.x,point.z-node.position.z);
      if (!turtle.detour) turtle.clock+=step*rate*THREE.MathUtils.clamp(1.6-lag/3.5,0,1);
      if (turtle.clock-turtle.mark>.8) { turtle.mark=turtle.clock; turtle.markAt=time; }

      // A tour kept waiting means a pocket of reef: plan a way round, then steer through it.
      if (!turtle.detour && time-turtle.markAt>2.6) {
        turtle.detour=findDetour(turtle,pass,i,resident,ceiling);
        turtle.markAt=time;
      }
      if (turtle.detour) {
        const {path,clock:rejoin}=turtle.detour;
        while (path.length && node.position.distanceTo(path[0])<1.25) path.shift();
        if (!path.length) {
          turtle.clock=Math.max(turtle.clock,rejoin);
          turtle.mark=turtle.clock;
          turtle.markAt=time;
          turtle.detour=null;
        } else target.copy(path[0]);
      }
      if (!turtle.detour) {
        const lead=passAt(turtle.clock+2.4,i,resident) ?? pass;
        route(target,lead.progress,lead.direction,i,resident);
      }
      target.y=THREE.MathUtils.clamp(target.y,.95,ceiling);

      // Choose a course several times a second and turn towards it smoothly.
      turtle.steerIn-=step;
      if (turtle.steerIn<=0) {
        turtle.open=steer(turtle,ceiling);
        turtle.course.copy(course);
        turtle.steerIn=.1;
      }
      const heading=turtle.heading;
      const yawNow=Math.atan2(heading.z,heading.x), pitchNow=Math.asin(THREE.MathUtils.clamp(heading.y,-1,1));
      const yawWanted=Math.atan2(turtle.course.z,turtle.course.x), pitchWanted=Math.asin(THREE.MathUtils.clamp(turtle.course.y,-1,1));
      const yawTurn=Math.atan2(Math.sin(yawWanted-yawNow),Math.cos(yawWanted-yawNow));
      const yawRate=THREE.MathUtils.clamp(yawTurn*2.2,-1.1,1.1);
      turtle.yawRate=THREE.MathUtils.damp(turtle.yawRate ?? 0,yawRate,5,step);
      const yaw=yawNow+turtle.yawRate*step;
      const pitch=pitchNow+THREE.MathUtils.clamp(pitchWanted-pitchNow,-step*.7,step*.7);
      heading.set(Math.cos(pitch)*Math.cos(yaw),Math.sin(pitch),Math.cos(pitch)*Math.sin(yaw));

      // An even pace, easing off through a tight turn but never stopping.
      const pace=1.65*rate*(.5+.5*Math.max(0,Math.cos(yawTurn)));
      turtle.speed=THREE.MathUtils.damp(turtle.speed ?? pace,pace,1.6,step);
      const length=turtle.speed*step;
      // Each stroke is checked against the reef, in this order: turn towards the course while
      // swimming on; else glide onto the course without turning, which keeps a broad body clear of a
      // corner it is rounding; else, with no open way ahead, back out facing the same way and keep
      // backing for a moment instead of edging to and fro. With no clean stroke at all the turtle
      // swims on through: it never pauses, not even for a moment.
      const deadEnd=!turtle.open || turtle.lastHeading.dot(turtle.course)< -.2;
      if (!deadEnd && time>=turtle.backUntil) turtle.backing=false;
      let chosen=-1;
      for (const option of turtle.backing ? [2] : deadEnd ? [0,1,2] : [0,1]) {
        const turned=option===0;
        const along=option===0 ? heading : option===1 ? turtle.course : turtle.lastHeading;
        next.copy(node.position).addScaledVector(along,length*(option===2 ? -.5 : option===1 ? .85 : 1));
        next.y=THREE.MathUtils.clamp(next.y,.95,ceiling);
        if (turned) rotation.set(.07*Math.sin(stroke)-turtle.yawRate*.22,-Math.atan2(heading.z,heading.x),
          Math.asin(THREE.MathUtils.clamp(heading.y,-1,1))+.06*Math.sin(stroke*.49));
        else rotation.copy(node.rotation);
        if (!openLeg(turtle,node.position,next,rotation)) continue;
        chosen=option;
        break;
      }
      if (chosen===2 && !turtle.backing) { turtle.backing=true; turtle.backUntil=time+.9; }
      if (chosen<0) {
        turtle.backing=false;
        next.copy(node.position).addScaledVector(heading,length);
        next.y=THREE.MathUtils.clamp(next.y,.95,ceiling);
        rotation.set(.07*Math.sin(stroke)-turtle.yawRate*.22,-Math.atan2(heading.z,heading.x),
          Math.asin(THREE.MathUtils.clamp(heading.y,-1,1))+.06*Math.sin(stroke*.49));
      } else if (chosen>0) {
        heading.copy(turtle.lastHeading);
        turtle.yawRate=0;
      }
      turtle.lastHeading.copy(heading);
      if (step>0) turtle.velocity.subVectors(next,node.position).multiplyScalar(1/step);
      poseFishContact(turtle.trial,next,rotation);
      // A fish in the way darts aside and the turtle swims on regardless.
      if (!turtleRoom(turtle)) nudge(turtle,time);
      node.position.copy(next);
      node.rotation.copy(rotation);
      const previous=turtle.contact;
      turtle.contact=turtle.trial;
      turtle.trial=previous;

      head.rotation.z=.12*Math.sin(stroke*.54);
      head.rotation.y=.14*Math.sin(stroke*.38);
      for (const {pivot,side,rear} of fins) {
        const kick=stroke+(rear?1.4:0)+side*.18;
        pivot.rotation.x=side*(Math.sin(kick)*(rear?.25:.55)+.08);
        pivot.rotation.y=side*(Math.cos(kick)*(rear?.21:.32)+.10);
        pivot.rotation.z=.13*Math.sin(kick*.72);
      }
    }
  };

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
