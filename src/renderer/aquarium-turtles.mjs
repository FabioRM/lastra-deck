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
      const turtle={node,head,fins,phase:random()*6.28,clock:0,blocked:0,lift:0,offset:new THREE.Vector2(),hold:0,side:0,velocity:new THREE.Vector3(),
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
  return (time,day) => {
    const delta=Math.max(0,time-lastTime);
    lastTime=time;
    const moved=revision!==options.obstacles?.revision;
    revision=options.obstacles?.revision;
    for (const [i,turtle] of turtles.entries()) {
      const {node,head,fins,phase}=turtle;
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
        turtle.clock=clock; turtle.offset.set(0,0); turtle.hold=turtle.blocked=turtle.lift=turtle.side=0;
        node.visible=false;
        continue;
      }
      route(point,pass.progress,pass.direction,i,resident);
      route(ahead,pass.progress+.002,pass.direction,i,resident);
      ahead.sub(point);
      const decay=turtle.hold>0 ? 1 : Math.exp(-delta*.55);
      point.x+=turtle.offset.x*decay; point.z+=turtle.offset.y*decay;
      const stroke=time*(1.9+day*.43)+phase;
      point.y+=.094*Math.sin(stroke*2.);
      rotation.set(.07*Math.sin(stroke),-Math.atan2(ahead.z,ahead.x),.11*Math.sin(stroke*.49));
      const smart=options.smart?.(), bound=options.waterline ?? 7.25;
      let lift=THREE.MathUtils.damp(turtle.lift,0,1.1,delta);
      if(node.visible && (smart || options.obstacles)) {
        // Look along the next body length. Rise early over a rock or another swimmer.
        const probe=ahead.normalize().multiplyScalar(1.6).add(point);
        poseFishContact(turtle.trial,probe,rotation);
        if((smart && !turtleRoom(turtle)) || !clearWater(turtle)) lift=Math.min(2.6,turtle.lift+delta*.84);
      }
      point.y=THREE.MathUtils.clamp(point.y+lift,.95,bound-1);
      if(node.visible) point.y=THREE.MathUtils.clamp(point.y,node.position.y-delta*1.6,node.position.y+delta*1.6);
      poseFishContact(turtle.trial,point,rotation);
      let clear=turtleRoom(turtle) && clearWater(turtle);
      let detour=false;
      if(!clear && node.visible && turtle.blocked>.55) {
        // A tall obstacle can close every vertical route. Follow its side
        // until there is room to advance along the original pass again.
        const yaw=rotation.y, preferred=turtle.side || (node.position.z> -4 ? -1 : 1);
        for(const side of turtle.blocked<1.6 ? [0] : [preferred,-preferred,0]) {
          point.copy(node.position);
          if(side) {
            point.x+=side*Math.sin(yaw)*delta*1.15;
            point.z+=side*Math.cos(yaw)*delta*1.15;
            if(point.z< -17 || point.z>8.5 || Math.abs(point.x)>visibleWidth(point.z)*1.45) continue;
          } else point.y=THREE.MathUtils.clamp(point.y+delta*.82,.95,bound-1);
          if(point.distanceToSquared(node.position)<1e-10) continue;
          poseFishContact(turtle.trial,point,node.rotation);
          clear=turtleRoom(turtle) && clearWater(turtle);
          if(clear) { turtle.side=side; break; }
        }
        detour=clear;
      }
      turtle.blocked=clear && !detour ? 0 : turtle.blocked+delta;
      if(!clear && !node.visible) turtle.clock=clock;
      if (clear) {
        if (node.visible && delta>0) turtle.velocity.subVectors(point,node.position).multiplyScalar(1/delta);
        if(detour) {
          turtle.lift+=point.y-node.position.y;
          turtle.offset.x+=point.x-node.position.x; turtle.offset.y+=point.z-node.position.z;
          turtle.hold=2.3;
        } else {
          turtle.clock=clock; turtle.lift=lift;
          turtle.offset.multiplyScalar(decay);
          turtle.hold=Math.max(0,turtle.hold-delta);
          if(!turtle.hold) turtle.side=0;
        }
        node.visible=true;
        node.position.copy(point);
        if(!detour) node.rotation.copy(rotation);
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
  function turtleRoom(turtle) {
    if (swimmingContacts) for (const [node,other] of swimmingContacts) {
      if (node!==turtle.node && node.visible && fishContactsOverlap(turtle.trial,other.contact)) return false;
    }
    if (visitors) for (const other of visitors) {
      if (!swimmingContacts?.has(other.node) && other!==turtle && other.node.visible
        && fishContactsOverlap(turtle.trial,other.contact)) return false;
    }
    return true;
  }
}
