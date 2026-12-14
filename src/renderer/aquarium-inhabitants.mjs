import * as THREE from '../../node_modules/three/build/three.module.js';
import { floorAt } from './aquarium-habitat.mjs';
import { faunaCount, faunaDetail, faunaDice, faunaRings, placeInstances, placeMesh, seededRandom, waterLit } from './aquarium-materials.mjs';
import { makeMollusc } from './aquarium-molluscs.mjs';
import { aquariumInvertebrateMotion } from './aquarium-invertebrate-motion.mjs';
import { addFaunaEmission } from './aquarium-fauna-glow.mjs';
import { poseEaser } from './aquarium-pose-ease.mjs';
import { faunaBatches } from './aquarium-batches.mjs';
import { CRUSTACEANS, crustacean } from './aquarium-crustaceans.mjs';
import { crustaceanHabits, plantStems } from './aquarium-crustacean-habits.mjs';

const BOTTOM_DWELLERS = ['star','urchin','nerite','turbo','conch','cowrie','nudibranch','clam','scallop',
  'octopus','cuttlefish','cucumber','featherStar','mussel','oyster'];
const NIGHT_COLORS = { star:'#75ffe4', cleaner:'#8cf7ff', cherry:'#ff89b6', blueShrimp:'#789eff',
  pistol:'#d596ff', hermit:'#75eac7', kelpCrab:'#8ce8af', porcelain:'#bad9ff', emerald:'#59f1bd',
  lobster:'#cb88f8', crayfish:'#64dffa', pomPom:'#f59dd6' };
const UP = new THREE.Vector3(0,1,0);
const curve = (points) => new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));

function strandMaterial(resources, uniforms, color, nightColor, opacity) {
  const material=resources.keep(new THREE.LineBasicMaterial({ color,opacity,transparent:opacity<1,depthWrite:opacity===1 }));
  material.onBeforeCompile=(shader)=>{
    Object.assign(shader.uniforms,uniforms,{strandTint:{value:new THREE.Color(nightColor)}});
    shader.fragmentShader='uniform float tankNight; uniform float tankLight; uniform vec3 strandTint;\n'+
      shader.fragmentShader.replace('#include <color_fragment>',/* glsl */`
        #include <color_fragment>
        diffuseColor.rgb=diffuseColor.rgb*(.18+.82*tankLight)+strandTint*tankNight*1.52;
      `);
  };
  return material;
}

function smallParts(resources, uniforms, random, quality) {
  const styles=new Map();
  const detail=faunaDetail(quality);
  const hull=resources.keep(new THREE.SphereGeometry(1,...detail.sphere));
  const pebble=resources.keep(new THREE.IcosahedronGeometry(1,detail.quality==='eco' ? 1 : 2));
  const limb=resources.keep(new THREE.CylinderGeometry(.77,1,1,detail.limb));
  const tip=resources.keep(new THREE.ConeGeometry(1,1,detail.tip));
  // An octopus's suckers are small enough to take a coarser sphere than the bodies.
  const cup=resources.keep(new THREE.SphereGeometry(1,faunaRings(detail,10,6),faunaRings(detail,7,4)));
  function pigment(color, options = {}) {
    const key=options.emissive ? `${color}/${options.emissive}/${options.emissiveIntensity}` : color;
    if (!styles.has(key)) styles.set(key,waterLit(resources,uniforms,{ color,roughness:.64,...options },
      { grain:'organic',fauna:true,nightGlow:Boolean(options.emissive) }));
    return styles.get(key);
  }
  const luminous=(color,emissive,emissiveIntensity=1.6)=>pigment(color,{emissive,emissiveIntensity});
  function strand(color,nightColor,opacity=1) {
    const key=`strand/${color}/${nightColor}/${opacity}`;
    if (!styles.has(key)) styles.set(key,strandMaterial(resources,uniforms,color,nightColor,opacity));
    return styles.get(key);
  }
  const eyes=pigment('#141d21',{ roughness:.22 });
  return { hull, pebble, limb, tip, cup, pigment, luminous, strand, eyes, random, detail };
}

function bottomAnimal(parent, parts, resources, uniforms, id) {
  const { hull, pebble, tip, pigment, random, detail } = parts;
  if (id==='star') {
    // Five arms of slightly different lengths for each star, their tips curling up a little.
    const reach=Array.from({length:5},()=>.84+random()*.3), curl=Array.from({length:5},()=>.5+random()*.6);
    const armOf=(angle)=>((Math.round(angle/(Math.PI*2/5))%5)+5)%5;
    const outline=new THREE.Shape(), corners=faunaRings(detail,90,50);
    for (let i=0; i<corners; i++) {
      const angle=i/corners*Math.PI*2;
      const radius=.21+.32*reach[armOf(angle)]*Math.pow(.5+.5*Math.cos(angle*5),3.1);
      outline[i===0?'moveTo':'lineTo'](Math.cos(angle)*radius,Math.sin(angle)*radius);
    }
    outline.closePath();
    const body=resources.keep(new THREE.ExtrudeGeometry(outline,{ depth:.057, bevelEnabled:true,
      bevelSize:.033, bevelThickness:.037, bevelSegments:faunaRings(detail,3,2), steps:1 }));
    body.rotateX(-Math.PI/2);
    const upturn=(x,z)=>curl[armOf(Math.atan2(-z,x))]*Math.pow(Math.max(0,Math.hypot(x,z)-.24),2);
    const vertex=body.attributes.position;
    for (let i=0; i<vertex.count; i++) vertex.setY(i,vertex.getY(i)+upturn(vertex.getX(i),vertex.getZ(i)));
    body.computeVertexNormals();
    // The arms hump over whatever the star wraps itself round, and the tips lift in turn as it feels its way.
    const bend={ hump:{value:0}, time:{value:0} };
    const flex=(material,key)=>{
      const base=material.onBeforeCompile;
      // The hump and the lift are measured in the star's own frame, so its parts are never batched.
      material.userData.batch=false;
      material.customProgramCacheKey=()=>`aquarium-star-${key}`;
      material.onBeforeCompile=(shader)=>{
        base(shader);
        shader.uniforms.starHump=bend.hump;
        shader.uniforms.starTime=bend.time;
        shader.vertexShader='uniform float starHump; uniform float starTime;\n'+shader.vertexShader.replace('#include <project_vertex>',/* glsl */`
          vec4 mvPosition=vec4(transformed,1.);
          #ifdef USE_INSTANCING
            mvPosition=instanceMatrix*mvPosition;
          #endif
          float starReach=length(mvPosition.xz);
          mvPosition.y+=starHump*.22*(1.-smoothstep(.0,.5,starReach))
            +.05*(.5+.5*sin(starTime*1.3+atan(mvPosition.z,mvPosition.x)*2.))*smoothstep(.22,.5,starReach);
          mvPosition=modelViewMatrix*mvPosition;
          gl_Position=projectionMatrix*mvPosition;
        `);
      };
      return material;
    };
    const back=flex(waterLit(resources,uniforms,{color:random()<.5 ? '#c4552c' : '#b8352d',roughness:.66},{grain:'organic',fauna:true}),'skin');
    placeMesh(parent,body,back,0,.02,0);
    // Pale tubercles in three neat rows down each arm, smaller towards the tip. At Eco the side rows keep
    // every other tubercle; the middle row, which draws the arm, keeps them all.
    const markings=[];
    for (let i=0;i<5;i++) {
      const angle=i/5*Math.PI*2, dx=Math.cos(angle), dz=-Math.sin(angle);
      for (let j=1;j<10;j++) {
        const d=.046*j*reach[i];
        for (const row of j>1 && j<8 ? [-1,0,1] : [0]) {
          const side=row*.06*(1-d/.62);
          const x=dx*d-dz*side, z=dz*d+dx*side;
          const s=(.016+.011*(1-d)+.006*random())*(row ? .9 : 1);
          const lift=random()*.005;
          if (row && j%2 && detail.quality==='eco') continue;
          markings.push({position:[x,.111+upturn(x,z)+lift-Math.abs(row)*.012,z],scale:[s,s*.6,s],
            color:row ? '#efc9a0' : '#f4d9b0'});
        }
      }
    }
    placeInstances(parent,pebble,flex(waterLit(resources,uniforms,{color:'#ffffff',roughness:.6,emissive:NIGHT_COLORS.star,
      emissiveIntensity:2.1},{grain:'organic',fauna:true,nightGlow:true}),'tubercles'),markings);
    const ease=poseEaser();
    return (t,_day,feeding,mode) => {
      ease.frame(t);
      bend.time.value=t;
      bend.hump.value=ease.to('wrap',mode==='wrap' ? 1 : 0,1.5);
      parent.rotation.x=.025*Math.sin(t*.8)+.045*ease.to('feeding',feeding?1:0,5);
    };
  }
  if (id==='urchin') {
    placeMesh(parent,hull,pigment('#33182f'),0,.19,0,.22,.18,.22);
    // A golden-angle spiral of spines over the test: fewer at Eco, more at High.
    const spines=[], count=faunaCount(detail,117,60), dice=faunaDice(random,117,2);
    for (let i=0;i<count;i++) {
      const h=.28+.71*i/(count-1), phi=i*2.39996;
      const horizontal=Math.sqrt(1-h*h);
      const direction=new THREE.Vector3(Math.cos(phi)*horizontal,h-.33,Math.sin(phi)*horizontal).normalize();
      const [first,second]=dice(i);
      const length=.12+first*.20, needle=.010+second*.010;
      const end=direction.clone().multiplyScalar(.17+length*.52);
      spines.push({position:[end.x,.19+end.y,end.z],scale:[needle,length,needle],
        quaternion:new THREE.Quaternion().setFromUnitVectors(UP,direction),color:i%4===0?'#f2e3ff':'#ffffff'});
    }
    // Spines that turn slowly towards whatever comes close: each leans its tip that way, the ones on
    // that side the most.
    const lean={value:new THREE.Vector4(0,0,0,0)};
    const needles=waterLit(resources,uniforms,{color:'#fff',roughness:.6},{grain:'organic',fauna:true});
    // Each spine leans by its own axis in the urchin's frame, so the spines are never batched.
    needles.userData.batch=false;
    const base=needles.onBeforeCompile;
    needles.customProgramCacheKey=()=>'aquarium-urchin-spines';
    needles.onBeforeCompile=(shader)=>{
      base(shader);
      shader.uniforms.spineLean=lean;
      shader.vertexShader='varying float spineHeight; uniform vec4 spineLean;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n spineHeight=position.y;').replace('#include <project_vertex>',/* glsl */`
        vec4 mvPosition=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          mvPosition=instanceMatrix*mvPosition;
          vec3 spineAxis=normalize(instanceMatrix[1].xyz);
          float along=clamp(position.y+.5,0.,1.);
          mvPosition.xyz+=spineLean.xyz*spineLean.w*along*along*.12*(.45+.55*max(0.,dot(spineAxis,spineLean.xyz)));
        #endif
        mvPosition=modelViewMatrix*mvPosition;
        gl_Position=projectionMatrix*mvPosition;
      `);
      shader.fragmentShader='varying float spineHeight;\n'+shader.fragmentShader.replace('#include <color_fragment>',/* glsl */`
        #include <color_fragment>
        // Dark violet at the root, fading to lilac at the tip.
        diffuseColor.rgb*=mix(vec3(.16,.05,.18),vec3(.70,.55,.86),smoothstep(-.35,.5,spineHeight));
      `);
      addFaunaEmission(shader,uniforms,/* glsl */`
        float tip=smoothstep(.03,.38,spineHeight), ring=1.-smoothstep(.028,.075,abs(spineHeight+.12));
        totalEmissiveRadiance+=faunaNight*(vec3(.58,.27,1.44)*tip+vec3(.22,.91,1.3)*ring);
      `);
    };
    placeInstances(parent,tip,needles,spines).userData.lean=lean.value;
    const ease=poseEaser(), aim=new THREE.Vector3(0,1,0);
    return (t,_day,_feeding,_mode,_speed,_alarmed,threat) => {
      ease.frame(t);
      parent.rotation.z=.027*Math.sin(t*.47);
      if (threat) {
        parent.updateMatrixWorld();
        parent.worldToLocal(aim.copy(threat));
        aim.y-=.19;
        aim.normalize();
      }
      // The spines swing round slowly, over a couple of seconds, not at once.
      lean.value.set(ease.to('x',aim.x,1.4),ease.to('y',aim.y,1.4),ease.to('z',aim.z,1.4),ease.to('lean',threat ? 1 : 0,1.3));
    };
  }
  return () => {};
}

function makeJellies(scene, resources, uniforms, random, count, width, movement, emitters, detail) {
  if (!count) return;
  const bell=resources.keep(new THREE.SphereGeometry(1,faunaRings(detail,26,12),faunaRings(detail,16,8),0,Math.PI*2,0,Math.PI*.57));
  const ring=resources.keep(new THREE.TorusGeometry(1,.014,faunaRings(detail,6,4),faunaRings(detail,40,24)).rotateX(Math.PI/2));
  const blob=resources.keep(new THREE.TorusGeometry(.19,.035,faunaRings(detail,8,5),faunaRings(detail,24,14),Math.PI*1.65).rotateX(Math.PI/2));
  const membrane=resources.keep(new THREE.MeshPhysicalMaterial({ color:'#a4cdd9',
    roughness:.42, metalness:0, clearcoat:.6, transparent:true, opacity:.56, side:THREE.DoubleSide, depthWrite:false }));
  membrane.userData.habitatFinish='skin';
  membrane.onBeforeCompile=(shader)=>{
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader='varying vec3 bellPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n bellPoint=position;');
    shader.fragmentShader='varying vec3 bellPoint; uniform float tankTime;\n'+shader.fragmentShader;
    addFaunaEmission(shader,uniforms,/* glsl */`
      float a=atan(bellPoint.z,bellPoint.x+.00001), radius=length(bellPoint.xz);
      float canal=pow(.5+.5*cos(a*8.+sin(radius*8.)*.23),8.)*smoothstep(.08,.38,radius);
      float wave=1.-smoothstep(.065,.24,abs(fract(radius*.85-tankTime*.19)-.5));
      vec3 vein=mix(vec3(.40,.27,1.64),vec3(.04,1.40,1.23),radius);
      totalEmissiveRadiance+=faunaNight*(vein*canal*(.9+.9*wave)+vec3(.20,.24,.63)*wave*.32);
    `);
  };
  const tissue=(color,emissive,emissiveIntensity,opacity)=>waterLit(resources,uniforms,
    {color,emissive,emissiveIntensity,transparent:true,opacity,depthWrite:false,roughness:.48},{nightGlow:true});
  const rim=tissue('#d1f6ff','#71f9fc',2.2,.65);
  const organs=tissue('#ccaad9','#ef83ee',2.1,.65);
  organs.userData.castsTranslucentShadow=true;
  const oralArms=tissue('#a4cdd9','#9b9eff',1.25,.57);
  const filaments=strandMaterial(resources,uniforms,'#c3e8f2','#99e8ff',.41);
  const jellyArms=[];
  // The margin's fine fringe of short tentacles, all round the rim.
  const strands=faunaCount(detail,120,64);
  const fringe=resources.keep(new THREE.BufferGeometry());
  fringe.setAttribute('position',new THREE.Float32BufferAttribute(Array.from({length:strands},(_,k)=>{
    const a=k/strands*Math.PI*2, drop=.08+.06*((k*7)%5)/4;
    return [Math.cos(a),0,Math.sin(a),Math.cos(a)*1.025,-drop,Math.sin(a)*1.025];
  }).flat(),3));
  for (let i=0;i<count;i++) {
    const object=new THREE.Group();
    const scale=.48+random()*.38;
    object.scale.setScalar(scale);
    scene.add(object);
    const source={position:object.position,color:new THREE.Color('#84dfff'),power:2.9*scale,
      radius:3.4*scale,visible:()=>object.visible,pulse:1};
    emitters?.push(source);
    const dome=placeMesh(object,bell,membrane,0,.04,0,1,.43,1);
    dome.renderOrder=2;
    // The rim and its fringe pulse together.
    const edge=new THREE.Group();
    edge.position.y=-.054;
    object.add(edge);
    placeMesh(edge,ring,rim,0,0,0);
    edge.add(new THREE.LineSegments(fringe,filaments));
    for (let j=0;j<4;j++) {
      const a=j*Math.PI*.5;
      const mark=placeMesh(object,blob,organs,Math.cos(a)*.31,.199,Math.sin(a)*.31,.87);
      mark.rotation.y=-a;
    }
    const tentacles=[];
    // Four frilled oral arms hang from the middle; the long trailing threads of other jellies are not
    // a moon jelly's.
    for (let j=0;j<4;j++) {
      const a=j/4*Math.PI*2+.4, radius=.12+random()*.14, length=.55+random()*.5;
      const pendulum=new THREE.Group();
      pendulum.position.set(Math.cos(a)*radius,-.047,Math.sin(a)*radius);
      object.add(pendulum);
      // Each of the four arms hangs in its own wavy line, the same in every jelly; its length is a stretch
      // of the line, so the arms of all the jellies are drawn together.
      const appendage=jellyArms[j] ??= resources.keep(new THREE.TubeGeometry(curve(Array.from({length:17},(_,k)=>{
        const t=k/16;
        return [t*.08*Math.sin(t*17+a),-t,t*.17*Math.sin(t*8.+a)];
      })),faunaRings(detail,21,10),.032,faunaRings(detail,5,4)));
      placeMesh(pendulum,appendage,oralArms,0,0,0,1,length,1);
      tentacles.push(pendulum);
    }
    const offset=random()*Math.PI*2, x=(i/Math.max(1,count-1)*1.12-.56)*width;
    const ease=poseEaser();
    const pose=(t,_day,feeding)=>{
      ease.frame(t);
      const droop=.12*ease.to('feeding',feeding?1:0,4);
      // The motion clock already integrates changes in swimming pace.
      const pulse=.5+.5*Math.sin(t*2.15+offset);
      object.rotation.x=.17*Math.sin(t*.63+offset);
      source.pulse=.78+.22*pulse;
      // The bell drives the jelly on as it contracts and coasts while it opens out again; the motion
      // reads this on the next step.
      object.userData.thrust=.35+1.3*Math.max(0,Math.cos(t*2.15+offset));
      dome.scale.set(1.02-.18*pulse,.38+.24*pulse,1.02-.18*pulse);
      edge.scale.setScalar(1.010-.174*pulse);
      edge.position.y=-.04-.046*pulse;
      for (const [j,arm] of tentacles.entries()) {
        arm.rotation.z=.12*Math.sin(t*1.36+j*.33+offset)+.23*pulse*Math.cos(j*2.13)+droop;
        arm.rotation.x= .12*Math.cos(t*1.52+j*.39+offset);
      }
    };
    movement.add('jelly',object,pose,null,x,-3.22-i%4*1.2);
  }
}

export function makeInhabitants(scene, resources, uniforms, settings, random, width, rocks, food, options) {
  const firstRoot=scene.children.length;
  const parts=smallParts(resources,uniforms,random,settings.quality);
  // The crustaceans' habits use the plants, anemones, clams and decorations of the tank; the clams are
  // added below with the other shells. They draw their own numbers, leaving the tank's draws alone.
  const clams=[], anemones=[];
  scene.traverse((node)=>{ if (node.name==='anemone') anemones.push(node); });
  const habits=crustaceanHabits({ scene, resources, uniforms, parts, random:seededRandom((settings.seed ?? 1)^61003),
    plants:plantStems(scene,uniforms), anemones, clams, shelters:options?.shelters, landmarks:rocks,
    swimmingContacts:options?.swimmingContacts, puff:options?.puff, snap:options?.snap, burrows:options?.burrows });
  const movement=aquariumInvertebrateMotion(random,width,rocks,food,{...options,habits});
  const anchored=[];
  const probe=new THREE.Vector3();
  let population=0;
  for (const [kind,list] of [['crustacean',Object.keys(CRUSTACEANS)],['bottom',BOTTOM_DWELLERS]]) for (const id of list) {
    for (let i=0;i<settings.stock[id];i++) {
      const node=new THREE.Group();
      const scale=(CRUSTACEANS[id]?.large || id==='octopus' ? 1.12 : kind==='crustacean'?.75: .79)+random()*.375;
      node.scale.setScalar(scale);
      scene.add(node);
      const pose=kind==='crustacean' ? crustacean(node,parts,resources,uniforms,id)
        : ['star','urchin'].includes(id) ? bottomAnimal(node,parts,resources,uniforms,id)
          : makeMollusc(node,parts,resources,uniforms,id);
      const bank=rocks[(i*2+population)%rocks.length] ?? {x:0,z:-4,size:0};
      const sign=population++%2 ? 1 : -1;
      const x=i===0 ? width*sign*(.12+random()*.40) : bank.x+.42*sign;
      const z=i===0 ? 2.65-random()*1.8 : bank.z+bank.size*1.31+.54;
      const phase=random()*Math.PI*2;
      if (movement.add(id,node,pose,null,x,z)) continue;
      // Oysters are cemented on top of a rock where there is room. Other shells, and an oyster with no
      // rock to hand, sit on free ground in view, never inside a rock, a coral or a decoration. A shell
      // with nowhere free to sit is left out.
      const seat=(id==='oyster' && rockLedge(i*3+population,scale)) || freeGround(x,z,phase,scale);
      if (!seat) {
        scene.remove(node);
        continue;
      }
      node.position.copy(seat);
      node.rotation.y=phase;
      anchored.push({id,node,pose,phase,seek:random()*.34,bite:0,piece:null,shut:0,flinch:0,scale,shy:0,watch:phase%.3});
      if (id==='clam') clams.push(node);
    }
  }

  makeJellies(scene,resources,uniforms,random,settings.stock.jelly,width,movement,options?.emitters,parts.detail);
  // Everything built here (animals, shells and their loose shells) is drawn in shared batches once the tank draws.
  const batches=faunaBatches(scene,scene.children.slice(firstRoot),resources);

  // A point of the bed where a shell has room: near its bank if it can, else anywhere in view, the way
  // the mobile animals find a place. With no room anywhere it gives none, and the shell is left out.
  function freeGround(x,z,phase,scale) {
    const visibleWidth=options?.visibleWidth ?? ((depth)=>width*(1-depth/17.5)), middle=options?.viewCentre ?? (()=>0);
    const free=(px,pz)=>!options?.obstacles || options.obstacles.clear(probe.set(px,floorAt(px,pz)+.2*scale,pz),probe,.34*scale,.22*scale);
    const seen=(px,pz)=>pz>-18.3 && pz<9.1 && Math.abs(px-middle(pz))<visibleWidth(pz)*.9;
    for (let attempt=0; attempt<48; attempt++) {
      const angle=phase+attempt*2.39996, reach=attempt ? .45+.3*Math.sqrt(attempt) : 0;
      const px=x+Math.cos(angle)*reach, pz=z+Math.sin(angle)*reach;
      if (seen(px,pz) && free(px,pz)) return probe.set(px,floorAt(px,pz)+.034,pz);
    }
    for (let attempt=0; attempt<160; attempt++) {
      const depth=8.2-24*((phase/(Math.PI*2)+attempt*.618034)%1);
      const px=middle(depth)+(2*((phase/(Math.PI*2)*.41+attempt*.414214)%1)-1)*visibleWidth(depth)*.85;
      if (free(px,depth)) return probe.set(px,floorAt(px,depth)+.034,depth);
    }
    return null;
  }

  // The top of a rock where an oyster fits: probing down from above each bank until the stone is met,
  // with room for the shell above it.
  function rockLedge(seed,scale) {
    if (!options?.obstacles) return null;
    for (let attempt=0; attempt<24 && rocks.length; attempt++) {
      const bank=rocks[(seed+attempt)%rocks.length];
      if (!(bank.size>.3)) continue;
      const angle=seed*2.39996+attempt*1.7, reach=bank.size*(.15+.55*((attempt*.618034)%1));
      const x=bank.x+Math.cos(angle)*reach, z=bank.z+Math.sin(angle)*reach*.8, floor=floorAt(x,z);
      for (let y=floor+3.5; y>floor+.2; y-=.04) {
        if (options.obstacles.clear(probe.set(x,y,z),probe,.18*scale,.02)) continue;
        const top=y+.06;
        if (options.obstacles.clear(probe.set(x,top+.2*scale,z),probe,.32*scale,.21*scale)) return probe.set(x,top,z);
        break;
      }
    }
    return null;
  }
  // A touch nearby closes the shells and makes urchins, stars and snails flinch.
  function startle(x, z, radius=2.6) {
    for (const animal of anchored) {
      if (Math.hypot(animal.node.position.x-x,animal.node.position.z-z)<radius) animal.shut=2.2+random()*1.4;
    }
    movement.startle(x,z,radius+.3);
  }
  // A giant clam draws its mantle in when a fish or a turtle passes close over it.
  function overshadowed(animal) {
    const {position}=animal.node;
    for (const fish of options?.swimmers ?? []) {
      if (!fish.visible) continue;
      const reach=.9*animal.scale+fish.scale.x*.7;
      if (Math.abs(fish.position.x-position.x)<reach && Math.abs(fish.position.z-position.z)<reach &&
        fish.position.y-position.y<1.6+fish.scale.x*.5) return true;
    }
    return false;
  }
  return Object.assign((time,delta,day) => {
    const feeding=food.active();
    for (const animal of anchored) {
      const {node,pose,phase}=animal;
      animal.shy=Math.max(0,animal.shy-delta);
      if (animal.id==='clam' && (animal.watch-=delta)<=0) {
        animal.watch=.25;
        if (overshadowed(animal)) animal.shy=1.3+(phase*.37)%.6;
      }
      animal.seek-=delta;
      animal.bite=Math.max(0,animal.bite-delta);
      if (!feeding || animal.piece?.eaten || animal.piece?.age>21) animal.piece=null;
      if (feeding && animal.seek<=0 && !animal.bite) {
        animal.seek=.32;
        animal.piece=food.find(node.position,'sifter',.88,Math.floor(phase*4));
      }
      if (animal.piece && food.consume(animal.piece,node.position,.68)) {
        animal.bite=.69;
        animal.piece=null;
      }
      animal.shut=Math.max(0,animal.shut-delta);
      animal.flinch+=((animal.shut>0 ? 1 : 0)-animal.flinch)*(1-Math.exp(-delta*(animal.shut>0 ? 9 : 1.6)));
      node.scale.y=animal.scale*(1-.1*animal.flinch);
      pose(time*.82+phase,day,Boolean(animal.bite || animal.piece) && !animal.shut,animal.shut>0 ? 'shut' : animal.shy>0 ? 'shy' : undefined);
    }
    movement.animate(delta,day,anchored);
  },{ startle, commit:batches.commit, batches });
}
