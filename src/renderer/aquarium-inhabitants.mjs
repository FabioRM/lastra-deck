import * as THREE from '../../node_modules/three/build/three.module.js';
import { floorAt } from './aquarium-habitat.mjs';
import { placeInstances, placeMesh, waterLit } from './aquarium-materials.mjs';
import { makeMollusc } from './aquarium-molluscs.mjs';
import { aquariumInvertebrateMotion } from './aquarium-invertebrate-motion.mjs';
import { addFaunaEmission } from './aquarium-fauna-glow.mjs';
import { poseEaser } from './aquarium-pose-ease.mjs';

const CRUSTACEANS = {
  cleaner: { body:'#dd704e', edge:'#ffeae5', shrimp:true },
  cherry: { body:'#b13b3c', edge:'#eba587', shrimp:true, hump:true },
  blueShrimp: { body:'#3879a6', edge:'#80bdc8', shrimp:true, rostrum:true, slim:true },
  pistol: { body:'#b77953', edge:'#ead2ab', shrimp:true, claws:true },
  hermit: { body:'#bd6a47', edge:'#b49864', claws:true },
  kelpCrab: { body:'#887546', edge:'#b49864', claws:true, reach:1.45, spiny:true },
  porcelain: { body:'#b9a491', edge:'#ead4ac', claws:true },
  emerald: { body:'#567a51', edge:'#9ea479', claws:true, flat:true, reach:.92 },
  lobster: { body:'#815e7b', edge:'#dbaf8a', shrimp:true, claws:false, large:true, spiny:true, antennae:1.7 },
  crayfish: { body:'#2e6299', edge:'#6799b8', shrimp:true, claws:true, large:true },
  pomPom: { body:'#b96e52', edge:'#e9af81', claws:true },
};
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

function line(parent, resources, coordinates, material) {
  const geometry = resources.keep(new THREE.BufferGeometry().setFromPoints(coordinates.map((v) => new THREE.Vector3(...v))));
  const object = new THREE.Line(geometry,material);
  parent.add(object);
  return object;
}

function shell(resources, uniforms, color, markings) {
  const material = waterLit(resources,uniforms,{ color, roughness:.48 }, { grain:'organic' });
  material.userData.habitatFinish='shell';
  const underWater = material.onBeforeCompile;
  material.customProgramCacheKey=()=>`aquarium-shell-${markings}`;
  material.onBeforeCompile=(shader)=>{
    underWater(shader);
    shader.vertexShader='varying vec3 shellPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n shellPoint = position;');
    shader.fragmentShader='varying vec3 shellPoint;\n'+shader.fragmentShader.replace('#include <color_fragment>', /* glsl */`
      #include <color_fragment>
      vec3 p=shellPoint;
      float a=atan(p.z,p.x);
      float spiral=a*7.0+length(p.xz)*7.0+p.y*6.4;
      float striae=sin(spiral+sin(a*12.+p.y*5.)*.45);
      float ridges=smoothstep(.18,.57,striae)* ${markings.toFixed(3)};
      diffuseColor.rgb *= 1.04 - ridges + sin(spiral*2.3)*.10;
    `);
    addFaunaEmission(shader,uniforms,/* glsl */`
      float crest=smoothstep(.72,.98,striae);
      vec3 nacre=mix(vec3(.12,1.26,.85),vec3(.32,.43,1.35),.5+.5*cos(a+p.y*2.9));
      totalEmissiveRadiance+=faunaNight*crest*nacre;
    `);
  };
  return material;
}

function smallParts(resources, uniforms, random) {
  const styles=new Map();
  const hull=resources.keep(new THREE.SphereGeometry(1,17,12));
  const pebble=resources.keep(new THREE.IcosahedronGeometry(1,2));
  const limb=resources.keep(new THREE.CylinderGeometry(.77,1,1,6));
  const tip=resources.keep(new THREE.ConeGeometry(1,1,5));
  const thinTail=resources.keep(new THREE.TubeGeometry(curve([[.17,.025,0],[-.16,0,0],[-.43,-.06,.04],[-.56,-.12,.05]]),12,.044,7));
  const stars=new THREE.Shape();
  for (let i=0; i<45; i++) {
    const angle=i/45*Math.PI*2;
    const radius=.21+.32*Math.pow(.5+.5*Math.cos(angle*5),3.1);
    stars[i===0?'moveTo':'lineTo'](Math.cos(angle)*radius,Math.sin(angle)*radius);
  }
  stars.closePath();
  const starGeometry=resources.keep(new THREE.ExtrudeGeometry(stars,{ depth:.057, bevelEnabled:true,
    bevelSize:.033, bevelThickness:.037, bevelSegments:3, steps:1 }));
  starGeometry.rotateX(-Math.PI/2);
  function pigment(color, options = {}) {
    const key=options.emissive ? `${color}/${options.emissive}/${options.emissiveIntensity}` : color;
    if (!styles.has(key)) styles.set(key,waterLit(resources,uniforms,{ color,roughness:.64,...options },
      { grain:'organic',nightGlow:Boolean(options.emissive) }));
    return styles.get(key);
  }
  const luminous=(color,emissive,emissiveIntensity=1.6)=>pigment(color,{emissive,emissiveIntensity});
  function strand(color,nightColor,opacity=1) {
    const key=`strand/${color}/${nightColor}/${opacity}`;
    if (!styles.has(key)) styles.set(key,strandMaterial(resources,uniforms,color,nightColor,opacity));
    return styles.get(key);
  }
  const eyes=pigment('#141d21',{ roughness:.22 });
  return { hull, pebble, limb, tip, thinTail, starGeometry, pigment, luminous, strand, eyes, random };
}

function bottomAnimal(parent, parts, resources, uniforms, id) {
  const { hull, pebble, tip, pigment, eyes, starGeometry, random } = parts;
  if (id==='star') {
    const red=random()<.5;
    const back=pigment(red ? '#c77942' : '#bf5748');
    placeMesh(parent,starGeometry,back,0,.02,0);
    const markings=[];
    for (let i=0;i<5;i++) {
      const angle=i/5*Math.PI*2;
      for (let j=1;j<10;j++) {
        const d=.046*j;
        const s=.018 + .010*(1-d) + .007*random();
        markings.push({position:[Math.cos(angle)*d,.111+random()*.005,-Math.sin(angle)*d],scale:[s,s*.60,s],
          color:j%2 ? '#e7a572' : '#e3b374' });
      }
    }
    placeInstances(parent,pebble,parts.luminous('#ffffff',NIGHT_COLORS.star,2.1),markings);
    const ease=poseEaser();
    return (t,_day,feeding) => {
      ease.frame(t);
      parent.rotation.x=.025*Math.sin(t*.8)+.045*ease.to('feeding',feeding?1:0,5);
    };
  }
  if (id==='urchin') {
    placeMesh(parent,hull,pigment('#4e304b'),0,.19,0,.22,.18,.22);
    const spines=[];
    for (let i=0;i<117;i++) {
      const h=.28+.71*i/116, phi=i*2.39996;
      const horizontal=Math.sqrt(1-h*h);
      const direction=new THREE.Vector3(Math.cos(phi)*horizontal,h-.33,Math.sin(phi)*horizontal).normalize();
      const length=.12+random()*.20, needle=.010+random()*.010;
      const end=direction.clone().multiplyScalar(.17+length*.52);
      spines.push({position:[end.x,.19+end.y,end.z],scale:[needle,length,needle],
        quaternion:new THREE.Quaternion().setFromUnitVectors(UP,direction),color:i%4===0?'#8d596e':'#534656'});
    }
    const needles=waterLit(resources,uniforms,{color:'#fff',roughness:.65},{grain:'organic'});
    const base=needles.onBeforeCompile;
    needles.customProgramCacheKey=()=>'aquarium-urchin-spines';
    needles.onBeforeCompile=(shader)=>{
      base(shader);
      shader.vertexShader='varying float spineHeight;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n spineHeight=position.y;');
      shader.fragmentShader='varying float spineHeight;\n'+shader.fragmentShader;
      addFaunaEmission(shader,uniforms,/* glsl */`
        float tip=smoothstep(.03,.38,spineHeight), ring=1.-smoothstep(.028,.075,abs(spineHeight+.12));
        totalEmissiveRadiance+=faunaNight*(vec3(.58,.27,1.44)*tip+vec3(.22,.91,1.3)*ring);
      `);
    };
    placeInstances(parent,tip,needles,spines);
    return (t) => { parent.rotation.z=.027*Math.sin(t*.47); };
  }
  const body=placeMesh(parent,hull,pigment('#878879'),.085,.111,0,.31,.081,.128);
  const carapace=placeMesh(parent,hull,shell(resources,uniforms,'#b9985e',.77),-.039,.215,0,.27,.16,.23);
  carapace.rotation.z=-.12;
  placeMesh(parent,hull,pigment('#3a3530'),.13,.17,0,.07,.07,.13);
  const feelers=[-1,1].map((side)=>{
    const group=new THREE.Group();
    group.position.set(.272,.176,.065*side);
    parent.add(group);
    line(group,resources,[[0,0,0],[.11,.068,.023*side],[.142,.122,.061*side]],parts.strand('#c5aa85','#90d9ff'));
    placeMesh(group,hull,eyes,.13,.11,.055*side,.022);
    return group;
  });
  const ease=poseEaser();
  return (t,_day,biting,mode,speed=0) => {
    ease.frame(t);
    body.scale.x=.305+(.012+.034*speed)*Math.sin(t*2.6)+.028*ease.to('bite',biting?1:0,10);
    const inspecting=mode==='inspect';
    const raise=.20*ease.to('inspect',inspecting?1:0,7);
    for (const [i,antenna] of feelers.entries()) {
      antenna.rotation.z=.19*Math.sin(t*1.54+i)+raise;
      const reach=inspecting ? 1.07+.1*Math.sin(t*1.9+i) : mode==='rest' ? .62 : .93;
      antenna.scale.setScalar(ease.to('feeler'+i,reach,5));
    }
  };
}

function crustacean(parent, parts, resources, uniforms, id) {
  const { hull, limb, thinTail, pigment, eyes } = parts;
  const { body:bodyColor, edge:edgeColor, shrimp, claws, large, hump, rostrum, slim, flat, spiny, antennae=1 } = CRUSTACEANS[id];
  const hermit=id==='hermit';
  const back=pigment(bodyColor);
  const edge=parts.luminous(edgeColor,NIGHT_COLORS[id]);
  const scale=(shrimp?.78:1)*(CRUSTACEANS[id].reach ?? 1);
  const body=placeMesh(parent,hull,back,0,.228,0,large?.36:shrimp?.255:.31*(flat?1.12:1),(shrimp?.122:.146)*(flat?.68:1),
    (large?.20:shrimp?.135:.244)*(slim?.82:flat?1.22:1));
  // Small features that tell look-alikes apart: a cherry shrimp's hump, a blue shrimp's long rostrum, spines.
  if (hump) placeMesh(parent,hull,back,-.04,.31,0,.15,.075,.1);
  if (rostrum) placeMesh(parent,hull,edge,.33,.27,0,.16,.012,.014).rotation.z=.22;
  if (spiny) {
    const spines=[];
    for (let i=0;i<14;i++) {
      const a=i*2.399963, r=.35+.6*((i*7)%5)/5;
      spines.push({position:[Math.cos(a)*r*(large?.3:.25),(large?.33:.36)+.02*Math.sin(i),Math.sin(a)*r*(large?.15:.2)],scale:[.012,.04,.012],color:edgeColor});
    }
    placeInstances(parent,hull,parts.luminous('#fff',NIGHT_COLORS[id],1.1),spines);
  }
  let tailFan;
  if (shrimp) {
    placeMesh(parent,thinTail,back,0,.172,0);
    for (let i=0;i<5;i++) {
      const shrink=.105-i*.013;
      placeMesh(parent,hull,back,-.19-i*.066,.20-i*.024,0,shrink,.091-i*.009,.114-i*.013);
      const joint=placeMesh(parent,hull,edge,-.226-i*.064,.20-i*.024,0,.020,.078-i*.008,.103-i*.012);
      joint.rotation.z=.19;
    }
    const fan=placeMesh(parent,hull,edge,-.57,.104,0,.131,.022,.110);
    tailFan=fan;
    fan.rotation.z=.39;
    if (id==='cleaner') placeMesh(parent,hull,edge,-.027,.324,0,.218,.017,.049);
    if (large) for (const side of [-1,1]) {
      const blade=placeMesh(parent,hull,back,-.54,.098,side*.108,.15,.025,.094);
      blade.rotation.y=side*.28;
    }
  } else if (hermit) {
    const shellMesh=placeMesh(parent,hull,shell(resources,uniforms,'#b29467',.44),-.212,.358,-.045,.314,.307,.253);
    shellMesh.rotation.z=.43;
    placeMesh(parent,hull,shellMesh.material,-.35,.48,-.07,.167,.137,.144);
  } else if (id==='porcelain'||id==='pomPom'||id==='emerald') {
    const tiles=[];
    for(let i=0;i<28;i++) {
      const angle=i*2.399963, r=parts.random()*.93;
      const ratio=.016+parts.random()*.027;
      tiles.push({position:[Math.cos(angle)*r*.283,.27+Math.sqrt(1-r*r)*.099,Math.sin(angle)*r*.21],
        scale:[ratio,.018,ratio],color:id==='porcelain'?(i%3===0?'#936b5a':'#ded3b1'):edgeColor});
    }
    placeInstances(parent,hull,parts.luminous('#fff',NIGHT_COLORS[id],1.2),tiles);
  }
  for (const side of [-1,1]) {
    placeMesh(parent,hull,eyes,shrimp?.20:.235,.30,side*(shrimp?.105:.155),shrimp?.037:.048);
  }
  const whiskers=[];
  if (shrimp) for (const side of [-1,1]) {
    const whisker = new THREE.Group();
    whisker.position.set(.203,.282,side*.077);
    parent.add(whisker);
    line(whisker,resources,curve([[0,0,0],[.26*antennae,.12,side*.13*antennae],[.42*antennae,.28,side*.26*antennae],[.67*antennae,.38,side*.43*antennae]]).getPoints(13).map((q)=>q.toArray()),
      parts.strand(id==='cleaner'?'#ffefe2':'#deaa89',NIGHT_COLORS[id],.84));
    line(whisker,resources,[[0,0,0],[.25,.03,side*.098],[.54,.14,side*.22]],parts.strand('#e6bd87',NIGHT_COLORS[id],.75));
    whiskers.push(whisker);
  }
  const clawGroups=[];
  if (claws) for (const side of [-1,1]) {
    const arm=new THREE.Group();
    arm.position.set(.265,.183,.17*side);
    if (id==='pistol') arm.scale.setScalar(side>0 ? 1.33 : .51);
    if (large) arm.scale.setScalar(1.38);
    parent.add(arm);
    placeMesh(arm,hull,back,.141,.016,.05*side,.174,.084,.119);
    const pincer=placeMesh(arm,hull,edge,.233,.033,.072*side,.113,.047,.042);
    pincer.rotation.y=side*.38;
    const other=placeMesh(arm,hull,back,.227,.014,.003*side,.121,.054,.048);
    other.rotation.y=-side*.25;
    if (id==='pomPom'||id==='porcelain') {
      const frond=[];
      const pompoms=id==='pomPom';
      for (let i=0;i<19;i++) {
        const a=i*2.399963, r=.031+parts.random()*.063;
        frond.push({position:[.40+(pompoms?.035:.087)*Math.cos(a),.058+r*Math.sin(a),.06*side+r*Math.cos(a)],
          scale:[pompoms?.054:.082,.011,.011],rotation:[0,a,.69*Math.sin(a)],color:i%2?'#d9ac86':'#ebbaae'});
      }
      placeInstances(arm,hull,parts.luminous('#fff',NIGHT_COLORS[id]),frond);
    }
    clawGroups.push(arm);
  }
  const legCount=shrimp?5:4;
  const limbs=new THREE.InstancedMesh(limb,back,legCount*4);
  limbs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  limbs.frustumCulled=false;
  parent.add(limbs);
  const knee=new THREE.Vector3(), joint=new THREE.Vector3(), toe=new THREE.Vector3(), stretch=new THREE.Vector3();
  const dummy=new THREE.Object3D();
  function write(index,origin,end,width) {
    stretch.subVectors(end,origin);
    dummy.position.copy(origin).lerp(end,.5);
    dummy.scale.set(width,stretch.length(),width);
    dummy.quaternion.setFromUnitVectors(UP,stretch.normalize());
    dummy.updateMatrix();
    limbs.setMatrixAt(index,dummy.matrix);
  }
  const ease=poseEaser();
  return (t,day,biting,mode,speed=0) => {
    ease.frame(t);
    // Each attitude fades in and out, so a crab that starts displaying or backing off does not snap.
    const retreat=ease.to('retreat',mode==='retreat' || mode==='shelter' ? 1 : 0,9);
    const display=ease.to('display',mode==='display' ? 1 : 0,8);
    const tending=ease.to('tending',mode==='clean' || mode==='approach' || mode==='inspect' ? 1 : 0,7);
    const bite=ease.to('bite',biting ? 1 : 0,10);
    const stride=.14+speed*.86;
    body.rotation.y=.055*Math.sin(t*1.8);
    body.rotation.z=.025*Math.sin(t*2.1)+(.12+.13*Math.sin(t*6.2)-.025*Math.sin(t*2.1))*retreat;
    if (tailFan) tailFan.rotation.z=.39+.10*speed*Math.sin(t*5.5)+(.53*Math.sin(t*11)-.10*speed*Math.sin(t*5.5))*retreat;
    const gait=t*(3.1+(1-day)*2.0)+.67*bite;
    for (let i=0;i<legCount*2;i++) {
      const leg=i%legCount, side=i<legCount ? -1 : 1;
      const step=gait+leg*1.24+(side===1 ? Math.PI : 0);
      joint.set(.145-leg*.098,.165,side*(shrimp?.093:.152));
      knee.set(joint.x-.058+Math.sin(step)*.09*stride,.182+Math.cos(step)*.034*stride,side*(.33+(.046-leg*.012))*scale);
      toe.set(knee.x-.125+Math.sin(step)*.125*stride,.033+Math.max(0,Math.cos(step))*.093*stride,side*(.325+(.12-leg*.025))*scale);
      write(i*2,joint,knee,(shrimp?.018:.032)*(1-leg*.075));
      write(i*2+1,knee,toe,(shrimp?.013:.025)*(1-leg*.085));
    }
    limbs.instanceMatrix.needsUpdate=true;
    for (const [i,group] of clawGroups.entries()) {
      group.rotation.y=.25*Math.sin(t*1.75+i)+.28*(i ? -1 : 1)*display;
      let claw=.08*Math.sin(t*2.9+i);
      claw+=(.31+.16*Math.sin(t*5+i)-claw)*retreat;
      claw+=(.25+.27*Math.sin(t*8.7+i)-claw)*bite;
      claw+=(.83+.19*Math.sin(t*5+i)-claw)*display;
      group.rotation.z=claw;
    }
    for (const [i,group] of whiskers.entries()) {
      group.rotation.y=(.23+.15*tending)*Math.sin(t*2.13+i*2.5);
      group.rotation.z=.16*Math.cos(t*1.7+i)+.24*tending-.15*retreat*(1-tending);
    }
  };
}

function makeJellies(scene, resources, uniforms, random, count, width, movement, emitters) {
  if (!count) return;
  const bell=resources.keep(new THREE.SphereGeometry(1,26,16,0,Math.PI*2,0,Math.PI*.57));
  const ring=resources.keep(new THREE.TorusGeometry(1,.014,6,40).rotateX(Math.PI/2));
  const blob=resources.keep(new THREE.TorusGeometry(.19,.035,8,24,Math.PI*1.65).rotateX(Math.PI/2));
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
    const edge=placeMesh(object,ring,rim,0,-.054,0);
    for (let j=0;j<4;j++) {
      const a=j*Math.PI*.5;
      const mark=placeMesh(object,blob,organs,Math.cos(a)*.31,.199,Math.sin(a)*.31,.87);
      mark.rotation.y=-a;
    }
    const tentacles=[];
    for (let j=0;j<17;j++) {
      const a=j/17*Math.PI*2, radius=.2+random()*.76, length=.37+random()*.87;
      const pendulum=new THREE.Group();
      pendulum.position.set(Math.cos(a)*radius,-.047,Math.sin(a)*radius);
      object.add(pendulum);
      const trace=Array.from({length:17},(_,k)=>{
        const t=k/16;
        return [t*.08*Math.sin(t*17+a),-t*length,t*.17*Math.sin(t*8.+a)];
      });
      if (j<4) {
        const appendage=resources.keep(new THREE.TubeGeometry(curve(trace),21,.026,5));
        placeMesh(pendulum,appendage,oralArms,0,0,0);
      } else line(pendulum,resources,trace,filaments);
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

export function makeRays(scene, resources, uniforms, random, count) {
  if (!count) return [];
  const vertices=[], indices=[];
  const columns=30, rows=16;
  for (let i=0;i<=columns;i++) {
    const span=i/columns*2-1, tip=Math.abs(span);
    const reach=Math.pow(1-tip,.52);
    for (let j=0;j<=rows;j++) {
      const u=j/rows;
      const sweep=-.47*tip-.13*Math.sin(tip*3);
      const x=sweep+(u*1.46-.64)*reach;
      vertices.push(x,.18*Math.sin(u*Math.PI)*(1-tip)**2-.11*tip,span*1.46);
      if (i && j) {
        const k=vertices.length/3-1;
        indices.push(k-rows-2,k-1,k-rows-1,k-1,k,k-rows-1);
      }
    }
  }
  const ray=resources.keep(new THREE.BufferGeometry());
  ray.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  ray.setIndex(indices);
  ray.computeVertexNormals();
  const tail=resources.keep(new THREE.TubeGeometry(curve([[0,-.03,0],[-.33,0,.02],[-.64,-.02,.089],[-.96,.038,.22],[-1.18,.12,.33]]),20,.026,7));
  const dotBody=resources.keep(new THREE.SphereGeometry(1,15,9));
  function rayMaterial(stroke) {
    const material=resources.keep(new THREE.MeshStandardMaterial({ color:'#b18654', roughness:.72, side:THREE.DoubleSide }));
    material.userData.habitatFinish='skin';
    material.onBeforeCompile=(shader)=>{
      Object.assign(shader.uniforms,uniforms,{swimStroke:{value:stroke}});
      shader.vertexShader='varying vec3 rayPoint; uniform vec2 swimStroke;\n'+shader.vertexShader.replace('#include <begin_vertex>', /* glsl */`
        #include <begin_vertex>
        rayPoint=position;
        transformed.y += pow(abs(position.z)/1.46,1.16)*mix(.12,.40,swimStroke.y)*sin(swimStroke.x - position.x*2.1 - abs(position.z)*1.2);
      `);
      shader.fragmentShader='varying vec3 rayPoint;\n'+shader.fragmentShader.replace('#include <color_fragment>', /* glsl */`
        #include <color_fragment>
        vec2 samplePos = rayPoint.xz * 8.2;
        samplePos.x += mod(floor(samplePos.y),2.)*.5;
        vec2 sampleCell=floor(samplePos);
        vec2 j = vec2(cos(sampleCell.x*4.31+sampleCell.y*7.1),sin(sampleCell.x*3.53-sampleCell.y*5.6))*.23;
        float d=length(fract(samplePos)-.5+j);
        float dotBody=1.-smoothstep(.15,.24,d);
        diffuseColor.rgb *= .82 + .21*sin(rayPoint.z*9.+rayPoint.x*4.);
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.035,.27,.52),dotBody*.95);
      `);
      addFaunaEmission(shader,uniforms,/* glsl */`
        float span=clamp(abs(rayPoint.z)/1.46,0.,1.);
        float leading=-.47*span-.13*sin(span*3.)+.82*pow(1.-span,.52);
        float ridge=1.-smoothstep(.019,.065,abs(rayPoint.x-leading+.045));
        float ocellus=1.-smoothstep(.057,.14,abs(d-.18));
        vec3 blue=mix(vec3(.24,.43,1.58),vec3(.03,1.32,1.17),span);
        totalEmissiveRadiance+=faunaNight*blue*(ridge+ocellus*(.70+.30*cos(sampleCell.y*1.71)));
      `);
    };
    return material;
  }
  const bodyMat=waterLit(resources,uniforms,{color:'#937452',roughness:.72},{grain:'organic'});
  const eyeMat=resources.keep(new THREE.MeshStandardMaterial({color:'#262a28',roughness:.36}));
  return Array.from({length:count},(_,i)=>{
    const node=new THREE.Group();
    node.scale.setScalar(.78+random()*.28);
    scene.add(node);
    node.userData.swimStroke=new THREE.Vector2();
    placeMesh(node,ray,rayMaterial(node.userData.swimStroke),0,0,0);
    placeMesh(node,dotBody,bodyMat,.18,0,0,.61,.141,.36);
    for (const side of [-1,1]) placeMesh(node,dotBody,eyeMat,.36,.101,side*.16,.073,.064,.078);
    const whip=placeMesh(node,tail,bodyMat,-.54,-.025,0);
    return {node,whip,phase:i*1.9+random()};
  });
}

export function makeInhabitants(scene, resources, uniforms, settings, random, width, rocks, food, options) {
  const parts=smallParts(resources,uniforms,random);
  const movement=aquariumInvertebrateMotion(random,width,rocks,food,options);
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
        : ['star','urchin','nerite'].includes(id) ? bottomAnimal(node,parts,resources,uniforms,id)
          : makeMollusc(node,parts,resources,uniforms,id);
      const bank=rocks[(i*2+population)%rocks.length] ?? {x:0,z:-4,size:0};
      const sign=population++%2 ? 1 : -1;
      const x=i===0 ? width*sign*(.12+random()*.40) : bank.x+.42*sign;
      const z=i===0 ? 2.65-random()*1.8 : bank.z+bank.size*1.31+.54;
      const phase=random()*Math.PI*2;
      if (movement.add(id,node,pose,null,x,z)) continue;
      // Shells sit on free ground, never inside a rock or a coral.
      let px=x, pz=z;
      for (let attempt=1; attempt<48 && options?.obstacles && !options.obstacles.clear(
        probe.set(px,floorAt(px,pz)+.2*scale,pz),probe,.34*scale,.22*scale); attempt++) {
        const angle=phase+attempt*2.39996, reach=.45+.3*Math.sqrt(attempt);
        px=x+Math.cos(angle)*reach;
        pz=z+Math.sin(angle)*reach;
      }
      node.position.set(px,floorAt(px,pz)+.034,pz);
      node.rotation.y=phase;
      anchored.push({node,pose,phase,seek:random()*.34,bite:0,piece:null,shut:0,flinch:0,scale});
    }
  }

  makeJellies(scene,resources,uniforms,random,settings.stock.jelly,width,movement,options?.emitters);
  // A touch nearby closes the shells and makes urchins, stars and snails flinch.
  function startle(x, z, radius=2.6) {
    for (const animal of anchored) {
      if (Math.hypot(animal.node.position.x-x,animal.node.position.z-z)<radius) animal.shut=2.2+random()*1.4;
    }
    movement.startle(x,z,radius+.3);
  }
  return Object.assign((time,delta,day) => {
    const feeding=food.active();
    for (const animal of anchored) {
      const {node,pose,phase}=animal;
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
      pose(time*.82+phase,day,Boolean(animal.bite || animal.piece) && !animal.shut,animal.shut>0 ? 'shut' : undefined);
    }
    movement.animate(delta,day,anchored);
  },{ startle });
}
