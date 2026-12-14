import * as THREE from '../../node_modules/three/build/three.module.js';
import { faunaDetail, faunaRings, placeMesh, waterLit } from './aquarium-materials.mjs';
import { floorAt } from './aquarium-habitat.mjs';
import { fishContact, fishContactsOverlap, poseFishContact } from './aquarium-fish-contact.mjs';
import { addFaunaEmission } from './aquarium-fauna-glow.mjs';
import { faunaBatches } from './aquarium-batches.mjs';

// A feeding trip, in seconds from its start: down to the bottom, grazing, a rest, then back up.
export const FORAGE={ graze:5, rest:11, end:15 };

export function turtlePass(time, mode, index) {
  const elapsed = time - 1.8 - index*8.3;
  const length = mode === 'frequent' ? 19 : 24;
  const interval = mode === 'frequent' ? 31 : 62;
  if (elapsed < 0) return null;
  const age = elapsed % interval;
  return age < length ? { progress:age/length, direction:(Math.floor(elapsed/interval)+index)%2 ? -1 : 1 } : null;
}

// The layout of the scutes on the carapace, in the same terms in JavaScript and GLSL: p is the
// position over the shell scaled to a unit outline (x towards the head). Five vertebral scutes run
// down the middle, four costal scutes on each side, and a ring of marginal scutes round the edge.
const SCUTES=/* glsl */`
  // xy: offset from the scute's growth centre; z: distance to its nearest seam; w: an id.
  vec4 turtleScute(vec2 p) {
    float r=length(p);
    if (r>.86) {
      float around=atan(p.y,p.x)/6.28318*24.;
      float cell=floor(around)+.5;
      float angle=cell/24.*6.28318;
      return vec4(p-vec2(cos(angle),sin(angle))*.93,min((.5-abs(fract(around)-.5))*.262*r,r-.86),100.+cell);
    }
    float band=.25-.05*p.x;
    if (abs(p.y)<band) {
      float s=clamp((p.x+.86)/1.72*5.,0.,4.999), k=floor(s);
      float seam=min(min(fract(s),1.-fract(s))*.344,band-abs(p.y));
      return vec4(p-vec2(-.86+(k+.62)*.344,0.),min(seam,.86-r),k);
    }
    float s=clamp((p.x+.76)/1.52*4.,0.,3.999), k=floor(s);
    float seam=min(min(fract(s),1.-fract(s))*.38,abs(p.y)-band);
    return vec4(p-vec2(-.76+(k+.6)*.38,sign(p.y)*.55),min(seam,.86-r),10.+k+sign(p.y)*4.);
  }
`;

// The outline of the carapace narrows towards the tail.
const shellWidth=(x)=>.73*(1-.13*Math.max(0,-x));

// The carapace and its marginal rim as one surface: u runs round the shell, v from the crown out to
// the rim's edge. The hawksbill's scutes overlap like roof tiles, each lifting at its rear edge, and
// its rear margin is serrated; the green turtle's lie smooth side by side.
// High adds rings; Eco keeps the shell as it is, since its scutes and the hawksbill's serrated margin are
// what tell the two turtles apart.
function carapace(hawksbill, detail) {
  const high=detail.quality==='high';
  return surfaceGrid(high ? 96 : 72,high ? 40 : 30,(u,v,out)=>{
    const angle=u*Math.PI*2, reach=v*1.1;
    const tooth=hawksbill && reach>1 ? .085*(reach-1)/.1*(1-Math.abs(((u*24)%1)*2-1))*THREE.MathUtils.smoothstep(-Math.cos(angle),.25,.7) : 0;
    const r=Math.min(reach,1);
    const x=Math.cos(angle)*(reach+tooth), z=Math.sin(angle)*(reach+tooth)*shellWidth(Math.cos(angle)*reach);
    let y=reach<=1 ? .45*Math.pow(1-r*r,.62) : -.42*(reach-1);
    if (hawksbill && r<.86) {
      // Each tile rises towards its rear edge, where it overlaps the next one back.
      const vertebral=Math.abs(z/shellWidth(x))<.25-.05*x;
      const rows=vertebral ? 5 : 4, start=vertebral ? .86 : .76, length=start*2/rows;
      const t=((start-x)/length)%1;
      y+=.034*Math.pow(Math.max(0,t),1.6)*(1-THREE.MathUtils.smoothstep(r,.72,.86));
      if (!vertebral) y+=.012*Math.sin(Math.abs(z)*9);
    }
    out.set(x,y,z);
  });
}

function surfaceGrid(columns, rows, point) {
  const positions=[], indices=[], at=new THREE.Vector3();
  for (let j=0;j<=rows;j++) for (let i=0;i<=columns;i++) {
    point(i/columns,j/rows,at);
    positions.push(at.x,at.y,at.z);
    if (i && j) {
      const k=j*(columns+1)+i;
      indices.push(k-columns-2,k-1,k-columns-1,k-1,k,k-columns-1);
    }
  }
  const surface=new THREE.BufferGeometry();
  surface.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  surface.setIndex(indices);
  surface.computeVertexNormals();
  return surface;
}

function shellMaterial(resources, uniforms, hawksbill) {
  const material=waterLit(resources,uniforms,{color:'#ffffff',roughness:hawksbill?.48:.6,side:THREE.DoubleSide},{grain:'organic',fauna:true});
  material.userData.habitatFinish='shell';
  const tint=material.onBeforeCompile;
  material.customProgramCacheKey=()=>`aquarium-turtle-shell-${hawksbill}`;
  material.onBeforeCompile=(shader)=>{
    tint(shader);
    shader.vertexShader='varying vec3 carapace;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n carapace=position;');
    shader.fragmentShader='varying vec3 carapace;\n'+SCUTES+shader.fragmentShader.replace('#include <color_fragment>',/* glsl */`
      #include <color_fragment>
      vec2 p=vec2(carapace.x,carapace.z/(.73*(1.-.13*max(0.,-carapace.x))));
      vec4 scute=turtleScute(p);
      float seam=1.-smoothstep(.006,.022,scute.z);
      float shade=fract(sin(scute.w*12.9898)*43758.5453);
      // Light rays fan out from each scute's growth centre.
      float rays=pow(.5+.5*cos(atan(scute.y,scute.x)*7.+shade*6.2832),5.)*smoothstep(.02,.2,length(scute.xy));
      ${hawksbill ? /* glsl */`
      // Tortoiseshell: amber marbled with brown and black, streaked with light rays; the rear edge of
      // each tile is pale where it lifts over the next and shadowed beneath it.
      float marble=sin(p.x*13.+sin(p.y*9.+shade*4.)*2.1)*sin(p.y*11.-sin(p.x*7.)*2.3)+.6*sin((p.x+p.y)*23.+shade*9.);
      vec3 shell=mix(vec3(.70,.42,.13),vec3(.27,.12,.045),smoothstep(-.1,.5,marble));
      shell=mix(shell,vec3(.07,.04,.025),smoothstep(.75,1.25,marble));
      shell=mix(shell,vec3(.98,.80,.45),rays*.55*(1.-smoothstep(.4,1.,marble)));
      float back=step(scute.w,90.)*smoothstep(.25,.0,scute.z)*step(scute.x,0.);
      shell*=1.+.25*back;
      diffuseColor.rgb*=shell*mix(1.,.35,seam);` : /* glsl */`
      // Olive brown scutes lying smooth side by side, with pale rays and darker clouding.
      float cloud=.5+.5*sin(p.x*9.+shade*5.)*sin(p.y*8.+shade*3.);
      vec3 shell=mix(vec3(.34,.31,.17),vec3(.2,.17,.09),cloud*.8);
      shell=mix(shell,vec3(.72,.63,.37),rays*.42);
      diffuseColor.rgb*=shell*mix(1.,.45,seam);`}
    `);
    addFaunaEmission(shader,uniforms,/* glsl */`
      float growthRing=(1.-smoothstep(.01,.03,abs(length(scute.xy)-.12)))*smoothstep(.58,.85,shade);
      vec3 crest=${hawksbill ? 'vec3(.49,.26,1.37)' : 'vec3(.07,1.16,.77)'};
      vec3 enamel=${hawksbill ? 'vec3(.96,.24,.68)' : 'vec3(.12,.69,1.36)'};
      float pulse=.9+.1*sin(tankTime*.65+scute.w*.61);
      totalEmissiveRadiance+=faunaNight*pulse*(crest*seam*.85+enamel*(rays*.35+growthRing*.6));
    `);
  };
  return material;
}

// Skin of polygonal scales: the green turtle's are pale and outlined in dark brown, the hawksbill's
// dark and edged with cream.
function skinMaterial(resources, uniforms, hawksbill) {
  const material=waterLit(resources,uniforms,{color:'#ffffff',roughness:.71,side:THREE.DoubleSide},{grain:'organic',fauna:true});
  const base=material.onBeforeCompile;
  material.customProgramCacheKey=()=>`aquarium-turtle-skin-${hawksbill}`;
  material.onBeforeCompile=(shader)=>{
    base(shader);
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',/* glsl */`
      #include <color_fragment>
      vec3 scaleCell=tankPart*9.;
      vec3 scaleBase=floor(scaleCell), scaleFrac=fract(scaleCell);
      float nearest=8., second=8.;
      for (int x=-1;x<=1;x++) for (int y=-1;y<=1;y++) for (int z=-1;z<=1;z++) {
        vec3 g=vec3(x,y,z), h=scaleBase+g;
        vec3 o=fract(sin(vec3(dot(h,vec3(127.1,311.7,74.7)),dot(h,vec3(269.5,183.3,246.1)),dot(h,vec3(113.5,271.9,124.6))))*43758.5453);
        float d=length(g+o*.8+.1-scaleFrac);
        if (d<nearest) { second=nearest; nearest=d; } else if (d<second) second=d;
      }
      float outline=1.-smoothstep(.05,.16,second-nearest);
      diffuseColor.rgb*=${hawksbill ? 'mix(vec3(.36,.24,.13),vec3(.93,.84,.62),outline)' : 'mix(vec3(.62,.61,.46),vec3(.2,.16,.09),outline)'};
    `);
  };
  return material;
}

function flipperShape(side, rear, detail) {
  const points=[], indices=[];
  const length=rear ? .68 : 1.21;
  const span=rear ? .27 : .39;
  const rings=faunaRings(detail,13,8), around=faunaRings(detail,10,7);
  for (let i=0; i<=rings; i++) {
    const t=i/rings, center=-.34*t-.52*t*t;
    const radius=Math.max(.013,Math.pow(Math.sin(Math.PI*(.11+.89*t)),.76));
    for (let j=0; j<=around; j++) {
      const angle=j/around*Math.PI*2;
      points.push(center+Math.cos(angle)*radius*span,
        .052*Math.sin(angle)*radius-.13*t*t, t*length*side);
      if (i && j) {
        const k=points.length/3-1, previous=k-around-1;
        if (side > 0) indices.push(previous-1,previous,k-1,k-1,previous,k);
        else indices.push(previous-1,k-1,previous,k-1,k,previous);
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
  const { visitors, swimmingContacts, current=0 } = options;
  if (!settings.stock.greenTurtle && !settings.stock.hawksbill) return () => {};
  const detail=faunaDetail(settings.quality);
  const body=resources.keep(new THREE.SphereGeometry(1,faunaRings(detail,21,14),faunaRings(detail,14,9)));
  const beak=resources.keep(new THREE.ConeGeometry(1,1,faunaRings(detail,10,7)).rotateZ(-Math.PI/2).translate(.5,0,0));
  const flippers=[false,true].flatMap(rear => [-1,1].map(side=>resources.keep(flipperShape(side,rear,detail))));
  const belly=waterLit(resources,uniforms,{color:'#c1ad7f',roughness:.7},{grain:'organic',fauna:true});
  const eye=resources.keep(new THREE.MeshStandardMaterial({color:'#181b16',roughness:.25}));
  const turtles=[];

  for (const id of ['greenTurtle','hawksbill']) {
    const count=settings.stock[id];
    if (!count) continue;
    const hawksbill=id==='hawksbill';
    const shell=shellMaterial(resources,uniforms,hawksbill);
    const skin=skinMaterial(resources,uniforms,hawksbill);
    const plates=resources.keep(carapace(hawksbill,detail));
    for (let i=0;i<count;i++) {
      const node=new THREE.Group();
      scene.add(node);
      node.scale.setScalar((hawksbill ? .74 : .93)+random()*.19);
      placeMesh(node,plates,shell,-.105,.1,0);
      placeMesh(node,body,belly,-.095,.056,0,.93,.205,.654);
      placeMesh(node,body,skin,-1.0,.027,0,.235,.072,.10).rotation.z=.14;
      const head=new THREE.Group();
      head.position.set(.69,.094,0);
      node.add(head);
      placeMesh(head,body,skin,.09,.011,0,.35,.154,.189);
      if (hawksbill) {
        // A long narrow head ending in a hooked, hawk-like beak.
        placeMesh(head,body,skin,.34,.02,0,.25,.135,.13);
        placeMesh(head,beak,belly,.5,.0,0,.15,.075,.07).rotation.z=-.42;
        placeMesh(head,body,belly,.5,-.06,0,.1,.035,.06).rotation.z=-.2;
      } else {
        // A small rounded head with a short blunt snout.
        placeMesh(head,body,skin,.3,.022,0,.175,.158,.16);
        placeMesh(head,body,belly,.42,-.035,0,.075,.072,.105);
      }
      for (const side of [-1,1]) {
        placeMesh(head,body,eye,hawksbill ? .39 : .35,.085,side*(hawksbill ? .115 : .135),.045,.04,.02);
        placeMesh(head,body,skin,hawksbill ? .34 : .3,.118,side*(hawksbill ? .1 : .12),.1,.05,.045);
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
      const turtle={node,head,fins,hawksbill,phase:random()*6.28,clock:0,blocker:null,nudgeAt:0,speed:0,yawRate:0,lift:0,
        breatheAt:0, breathing:0, breathed:false, alarmUntil:-1, headLift:0, forage:null, calm:0, nibble:0, poke:0,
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

  // The seagrass and algae on the bed, where the green turtle grazes: the plant tufts already in the tank.
  const pasture=[], tuft=new THREE.Matrix4();
  for (const mesh of scene.children) {
    if (!mesh.isInstancedMesh || mesh.material?.userData?.habitatFinish!=='leaf') continue;
    for (let k=0;k<mesh.count;k++) pasture.push(new THREE.Vector3().setFromMatrixPosition(mesh.getMatrixAt(k,tuft)));
  }
  // The nearest tuft ahead of a turtle, within a few body lengths.
  function pastureAhead(turtle) {
    let best=null, nearest=7*7;
    for (const spot of pasture) {
      const dx=spot.x-turtle.node.position.x, dz=spot.z-turtle.node.position.z, distance=dx*dx+dz*dz;
      if (distance<nearest && dx*turtle.heading.x+dz*turtle.heading.z>0) { nearest=distance; best=spot; }
    }
    return best;
  }

  const point=new THREE.Vector3(), ahead=new THREE.Vector3(), rotation=new THREE.Euler();
  let lastTime=0;
  const batches=faunaBatches(scene,turtles.map(({node})=>node),resources);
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
  const snout=new THREE.Vector3(), below=new THREE.Vector3();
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
      // The stroke keeps its own clock, so it slows while the turtle grazes or rests without a jump.
      turtle.stroke??=time*(1.9+day*.43)+phase;
      turtle.stroke+=step*(1.9+day*.43)*(1-.5*turtle.calm);
      const stroke=turtle.stroke;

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

      // Now and then the turtle goes down to feed: the green turtle grazes the seagrass and the algae on
      // the bed, the hawksbill pokes its beak into the corals and sponges. Then it rests a few seconds,
      // gliding on low over the bottom with slow strokes, and swims back up to its tour. It never stops.
      turtle.forageAt??=time+14+i*11+phase*2;
      if (!turtle.forage && !turtle.breathing && time>=turtle.forageAt) {
        turtle.forage={start:time,spot:turtle.hawksbill ? null : pastureAhead(turtle)};
      }
      let feeding=0, resting=0;
      if (turtle.forage) {
        const elapsed=time-turtle.forage.start;
        if (turtle.breathing || elapsed>=FORAGE.end) {
          turtle.forage=null;
          turtle.forageAt=time+40+(phase*9.1+time)%25;
        } else {
          feeding=elapsed>=FORAGE.graze && elapsed<FORAGE.rest ? 1 : 0;
          resting=elapsed>=FORAGE.rest ? 1 : 0;
        }
      }
      turtle.calm=THREE.MathUtils.damp(turtle.calm,feeding ? .6 : resting,1.5,step);
      const low=floorAt(node.position.x,node.position.z)+(turtle.hawksbill ? .55 : .42)*node.scale.x;
      if (turtle.forage) {
        // Down to the patch it chose and round it while it grazes; resting, it glides on along its tour.
        if (turtle.forage.spot && !resting) target.set(turtle.forage.spot.x,target.y,turtle.forage.spot.z);
        target.y=low;
      }
      // Below its usual depth after feeding, it is never pushed back up, only steered.
      const bottom=turtle.forage ? low : Math.min(.95,Math.max(low,node.position.y));

      // Rise early over a rock seen a body length or two ahead, and settle back down after it.
      ahead.copy(node.position).addScaledVector(turtle.heading,2.2);
      rotation.copy(node.rotation);
      const rock=!openLeg(turtle,ahead,ahead,rotation);
      turtle.lift=rock ? Math.min(2.8,turtle.lift+step*1.1) : Math.max(0,turtle.lift-step*.45);
      target.y=THREE.MathUtils.clamp(target.y+turtle.lift,bottom,breathCeiling);

      // Turn towards it smoothly, at a limited rate, and swim on at an even pace.
      const heading=turtle.heading;
      wish.subVectors(target,node.position);
      if (wish.lengthSq()<1e-6) wish.copy(heading);
      wish.normalize();
      const yawNow=Math.atan2(heading.z,heading.x), pitchNow=Math.asin(THREE.MathUtils.clamp(heading.y,-1,1));
      const yawTurn=Math.atan2(Math.sin(Math.atan2(wish.z,wish.x)-yawNow),Math.cos(Math.atan2(wish.z,wish.x)-yawNow));
      turtle.yawRate=THREE.MathUtils.damp(turtle.yawRate,THREE.MathUtils.clamp(yawTurn*2,-1,1),4,step);
      const yaw=yawNow+turtle.yawRate*step;
      const pitchWanted=THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(wish.y,-1,1)),turtle.forage ? -.55 : -.42,turtle.breathing ? .62 : .5);
      const pitch=pitchNow+THREE.MathUtils.clamp(pitchWanted-pitchNow,-step*.6,step*.6);
      heading.set(Math.cos(pitch)*Math.cos(yaw),Math.sin(pitch),Math.cos(pitch)*Math.sin(yaw));
      const pace=1.65*rate*(.72+.28*Math.max(0,Math.cos(yawTurn)))*(1-.5*feeding-.68*resting);
      turtle.speed=THREE.MathUtils.damp(turtle.speed,pace,1.4,step);
      next.copy(node.position).addScaledVector(heading,turtle.speed*step);
      // The current carries it a little downstream, less than a fish for its size; its tour steers it back.
      next.x+=current*step*.012;
      // Back from a breath above its usual ceiling, it is steered down, never pushed down.
      next.y=THREE.MathUtils.clamp(next.y,bottom,Math.max(breathCeiling,Math.min(waterline-.42,node.position.y)));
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
      // Grazing, the head dips and the jaws nip; over a reef the hawksbill reaches its beak down into it.
      let reef=0;
      if (turtle.hawksbill && feeding && options.obstacles) {
        snout.copy(node.position).addScaledVector(heading,.9*node.scale.x);
        below.copy(snout).setY(snout.y-.9);
        reef=options.obstacles.clear(snout,below,.12,.05) ? 0 : 1;
      }
      turtle.nibble=THREE.MathUtils.damp(turtle.nibble,feeding,3,step);
      turtle.poke=THREE.MathUtils.damp(turtle.poke,reef,3,step);
      const bite=Math.pow(Math.max(0,Math.sin(time*4.3+phase)),3);
      head.rotation.z=.12*Math.sin(stroke*.54)*(1-turtle.nibble)+.42*turtle.headLift-turtle.nibble*(.3+.14*bite)-.16*turtle.poke;
      head.rotation.y=.14*Math.sin(stroke*.38);
      head.position.x=.69+.035*turtle.nibble*bite+.11*turtle.poke*Math.pow(Math.max(0,Math.sin(time*2.3+phase)),2);
      const sweep=1-.55*turtle.calm;
      for (const {pivot,side,rear} of fins) {
        const kick=stroke+(rear?1.4:0)+side*.18;
        pivot.rotation.x=side*(Math.sin(kick)*(rear?.25:.55)*sweep+.08);
        pivot.rotation.y=side*(Math.cos(kick)*(rear?.21:.32)*sweep+.10);
        pivot.rotation.z=.13*Math.sin(kick*.72);
      }
    }
  },{ startle, commit:batches.commit, batches });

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
