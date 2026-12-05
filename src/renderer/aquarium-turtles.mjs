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
      const turtle={node,head,fins,phase:random()*6.28,clock:0,blocked:0,lift:0,retry:0,detour:null,blocker:null,nudgeAt:0,waited:0,velocity:new THREE.Vector3(),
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
  // A leg is open when it clears the scenery and, unless the route is planned around the scenery
  // alone, the swimmers. Fish usually move on or are nudged aside before the turtle gets there.
  function openLeg(turtle,from,to,angles,planning=false) {
    poseFishContact(turtle.trial,to,angles);
    const {center,bounds}=turtle.trial;
    travel.subVectors(from,to);
    trialStart.copy(center).add(travel);
    turtle.blocker=null;
    return (!options.obstacles || options.obstacles.clear(trialStart,center,bounds.x,bounds.y,bounds.z)) &&
      (planning || turtleRoom(turtle,travel));
  }

  // Search from the actual shell position, including steps away from the tour.
  // Each leg must fit both the shell and extended flippers before we commit to it.
  function findDetour(turtle,pass,index,resident,ceiling,withFish=false) {
    const period=resident ? 37+index*3 : settings.turtleVisits==='frequent' ? 19 : 24;
    // Rejoin the tour a little further on; only when that is closed, further still, past a long reef.
    return searchDetour(turtle,pass,index,resident,ceiling,!withFish,period,[2.4,4.8,7.2,10.8])
      ?? searchDetour(turtle,pass,index,resident,ceiling,!withFish,period,[14.4,19.2]);
  }

  function searchDetour(turtle,pass,index,resident,ceiling,planning,period,times) {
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
        if(openLeg(turtle,goal,goal,angles,true)) { goals.push({goal,clock:turtle.clock+advance}); break; }
      }
      if(!resident && advance<seconds) break;
    }
    if(!goals.length) return null;
    const queue=[{p:origin,parent:null,x:0,y:0,z:0}], visited=new Set(['0,0,0']);
    for(let i=0;i<queue.length && i<700;i++) {
      const step=queue[i];
      for(const {goal,clock} of goals) {
        if(!openLeg(turtle,step.p,goal,angles,planning)) continue;
        const path=[goal];
        for(let link=step;link.parent;link=link.parent) path.unshift(link.p);
        return {path,clock};
      }
      for(const [dx,dy,dz] of turns) {
        const x=step.x+dx,y=step.y+dy,z=step.z+dz,key=x+','+y+','+z;
        if(visited.has(key)) continue;
        probe.set(origin.x+x*1.65,origin.y+y*1.22,origin.z+z*1.65);
        if(probe.z< -17 || probe.z>8.5 || probe.y<.95 || probe.y>ceiling ||
          Math.abs(probe.x)>visibleWidth(probe.z)*1.46 || !openLeg(turtle,step.p,probe,angles,planning)) continue;
        visited.add(key);
        queue.push({p:probe.clone(),parent:step,x,y,z});
      }
    }
    return null;
  }

  return (time,day) => {
    const delta=Math.max(0,time-lastTime);
    lastTime=time;
    const moved=revision!==options.obstacles?.revision;
    revision=options.obstacles?.revision;
    for (const [i,turtle] of turtles.entries()) {
      const {node,head,fins,phase}=turtle;
      if(moved) { turtle.detour=null; turtle.retry=0; }
      if(moved && node.visible) {
        const {center,bounds}=turtle.contact;
        if(!options.obstacles.clear(center,center,bounds.x,bounds.y,bounds.z)) node.visible=false;
      }
      const resident=settings.turtleVisits==='resident';
      const clock=turtle.clock+delta*(resident ? 1 : .84+day*.16);
      const pass=resident ? { progress:clock/(37+i*3)+i*.36,direction:1 } :
        turtlePass(clock,settings.turtleVisits,i);
      turtle.velocity.set(0,0,0);
      if (!pass) {
        turtle.clock=clock; turtle.detour=null; turtle.retry=turtle.blocked=turtle.lift=0;
        node.visible=false;
        continue;
      }
      route(point,pass.progress,pass.direction,i,resident);
      route(ahead,pass.progress+.002,pass.direction,i,resident);
      ahead.sub(point);
      const stroke=time*(1.9+day*.43)+phase;
      point.y+=.094*Math.sin(stroke*2.);
      rotation.set(.07*Math.sin(stroke),-Math.atan2(ahead.z,ahead.x),.11*Math.sin(stroke*.49));
      if(node.visible) {
        const turn=rotation.y-node.rotation.y;
        rotation.y=node.rotation.y+THREE.MathUtils.clamp(Math.atan2(Math.sin(turn),Math.cos(turn)),-delta*1.6,delta*1.6);
      }
      const smart=options.smart?.(), bound=options.waterline ?? 7.25;
      let lift=THREE.MathUtils.damp(turtle.lift,0,1.1,delta);
      if(node.visible && (smart || options.obstacles)) {
        // Look along the next body length. Rise early over a rock or another swimmer.
        const probe=ahead.normalize().multiplyScalar(1.6).add(point);
        poseFishContact(turtle.trial,probe,rotation);
        const room=!smart || turtleRoom(turtle);
        if(!room) nudge(turtle,time);
        if(!room || !clearWater(turtle)) lift=Math.min(2.6,turtle.lift+delta*.84);
      }
      point.y=THREE.MathUtils.clamp(point.y+lift,.95,bound-1);
      if(node.visible) {
        // A turtle climbs over a rock on an incline as it swims forward, head raised, never straight up.
        const forward=Math.hypot(point.x-node.position.x,point.z-node.position.z);
        const rise=Math.min(delta*1.6,forward*.7+delta*.22);
        point.y=THREE.MathUtils.clamp(point.y,node.position.y-rise,node.position.y+rise);
        const incline=Math.atan2(point.y-node.position.y,Math.max(forward,delta*.2));
        turtle.pitch=THREE.MathUtils.damp(turtle.pitch ?? 0,THREE.MathUtils.clamp(incline,-.45,.45),4,delta);
        rotation.z+=turtle.pitch;
      }
      poseFishContact(turtle.trial,point,rotation);
      let room=turtleRoom(turtle), share=1;
      if(!room && node.visible && !turtle.detour) {
        // A fish beside the flippers: keep the present heading and attitude and take a shorter
        // stroke, so the turtle glides on while the fish moves aside instead of stopping dead.
        nudge(turtle,time);
        for (const part of [1,.55,.25]) {
          probe.copy(node.position).lerp(point,part);
          poseFishContact(turtle.trial,probe,node.rotation);
          if (!turtleRoom(turtle) || !clearWater(turtle)) continue;
          point.copy(probe); rotation.copy(node.rotation); room=true; share=part;
          break;
        }
        if(!room) poseFishContact(turtle.trial,point,rotation);
      }
      let clear=room && clearWater(turtle);
      turtle.retry=Math.max(0,turtle.retry-delta);
      if(!turtle.detour && !clear && node.visible) {
        turtle.blocked+=delta;
        if(turtle.blocked>.24 && !turtle.retry) {
          // Plan around the scenery; once a fish has held the turtle up, around the swimmers as well.
          const crowded=turtle.waited>=.5;
          turtle.detour=findDetour(turtle,pass,i,resident,bound-1,crowded) ?? (crowded ? findDetour(turtle,pass,i,resident,bound-1) : null);
          if(turtle.detour) turtle.waited=0;
          turtle.retry=.65;
        }
      }
      if(turtle.detour) {
        const {path,clock:rejoin}=turtle.detour, next=path[0];
        const distance=node.position.distanceTo(next), step=Math.min(distance,delta*1.65);
        point.copy(node.position).lerp(next,distance ? step/distance : 1);
        const heading=-Math.atan2(next.z-node.position.z,next.x-node.position.x);
        const turn=Math.atan2(Math.sin(heading-node.rotation.y),Math.cos(heading-node.rotation.y));
        rotation.copy(node.rotation);
        rotation.y+=THREE.MathUtils.clamp(turn,-delta*1.25,delta*1.25);
        clear=openLeg(turtle,node.position,point,rotation);
        if(clear) turtle.waited=0;
        if(!clear) {
          rotation.copy(node.rotation);
          clear=openLeg(turtle,node.position,point,rotation);
        }
        if(!clear && turtle.blocker && turtle.waited<.5) {
          // A fish is in the way: hold the detour briefly, glide on more slowly and let it move aside.
          nudge(turtle,time);
          turtle.waited+=delta;
          probe.copy(node.position).lerp(point,.35);
          clear=openLeg(turtle,node.position,probe,rotation);
          if(clear) point.copy(probe);
        } else if(!clear) {
          turtle.detour=null;
        } else if(step>=distance) {
          path.shift();
          if(!path.length) { turtle.clock=rejoin; turtle.detour=null; turtle.lift=turtle.blocked=0; }
        }
      } else if(clear || !node.visible) {
        turtle.clock+=(clock-turtle.clock)*(node.visible ? share : 1); turtle.lift=lift; turtle.blocked=0;
      }
      if (clear) {
        if (node.visible && delta>0) turtle.velocity.subVectors(point,node.position).multiplyScalar(1/delta);
        node.visible=true;
        node.position.copy(point);
        node.rotation.copy(rotation);
        const previous=turtle.contact;
        turtle.contact=turtle.trial;
        turtle.trial=previous;
      }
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

  function clearWater(turtle) {
    const {center,bounds}=turtle.trial;
    return !options.obstacles || options.obstacles.clear(turtle.node.visible?turtle.contact.center:center,
      center,bounds.x,bounds.y,bounds.z);
  }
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
    options.scare(position.x+dx*along,center.y,position.z+dz*along,turtle.contact.half[2]+1.5);
  }
}
