import * as THREE from '../../node_modules/three/build/three.module.js';
import { faunaCount, faunaDice, faunaRings, placeInstances, placeMesh, seededRandom, waterLit } from './aquarium-materials.mjs';
import { addFaunaEmission } from './aquarium-fauna-glow.mjs';
import { poseEaser } from './aquarium-pose-ease.mjs';

const UP = new THREE.Vector3(0,1,0);
const vector = (p) => new THREE.Vector3(...p);

// A surface sampled on a grid of (u, v) in [0, 1]; the uv attribute carries the same coordinates,
// so a shell or a mantle can be patterned along its own growth lines and margins.
function gridSurface(columns, rows, point) {
  const positions=[], uvs=[], indices=[], at=new THREE.Vector3();
  for (let j=0;j<=rows;j++) for (let i=0;i<=columns;i++) {
    point(i/columns,j/rows,at);
    positions.push(at.x,at.y,at.z);
    uvs.push(i/columns,j/rows);
    if (i && j) {
      const k=j*(columns+1)+i;
      indices.push(k-columns-2,k-1,k-columns-1,k-1,k,k-columns-1);
    }
  }
  const surface=new THREE.BufferGeometry();
  surface.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  surface.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  surface.setIndex(indices);
  surface.computeVertexNormals();
  return surface;
}

// A shell or mantle material patterned in its own uv: `color` is GLSL that scales diffuseColor.rgb
// (with u across and v from the hinge to the margin), `glow` the night emission, which can use
// what `color` computed. `color` can fade its finest lines with tankTextured, the textures switch.
function patterned(resources, uniforms, key, options, color, { glow='', finish='shell', nightGlow=false }={}) {
  const material=waterLit(resources,uniforms,options,{grain:'organic',fauna:true,nightGlow});
  material.userData.habitatFinish=finish;
  const base=material.onBeforeCompile;
  material.customProgramCacheKey=()=>`aquarium-mollusc-${key}`;
  material.onBeforeCompile=(shader)=>{
    base(shader);
    shader.vertexShader='varying vec2 molluscUv;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n molluscUv=uv;');
    shader.fragmentShader='varying vec2 molluscUv;\n'+shader.fragmentShader.replace('#include <color_fragment>',/* glsl */`
      #include <color_fragment>
      float u=molluscUv.x, v=molluscUv.y;
      ${color}
    `);
    if (glow) addFaunaEmission(shader,uniforms,glow);
  };
  return material;
}

// Giant clam: an upright fan of a valve with five deep radial folds whose scalloped rims interlock.
// The umbo sits at the bottom; u runs along the gape, v from the umbo to the rim, and `side` picks
// the valve. The folds are displaced the same way on both valves, so crest meets trough at the rim.
const CLAM_FOLDS=2.5;
function clamValve(side, detail) {
  return gridSurface(faunaRings(detail,44,30),faunaRings(detail,18,12),(i,j,out)=>{
    const a=i*2-1, u=j;
    const alpha=a*1.13, reach=u*(1+.075*u*u*Math.cos(a*Math.PI*CLAM_FOLDS*2));
    const bulge=.25*Math.pow(Math.sin(Math.PI*Math.min(.999,u)),.72)*(1-.3*a*a);
    out.set(Math.sin(alpha)*reach*.66,Math.cos(alpha)*reach*.48,
      side*bulge+.082*Math.pow(u,1.35)*Math.cos(a*Math.PI*CLAM_FOLDS*2));
  });
}

// The clam's mantle spills out of the gape along the top of the valves, wavy and frilled at the margin.
function clamMantle(detail) {
  return gridSurface(faunaRings(detail,56,38),faunaRings(detail,10,7),(i,j,out)=>{
    const a=(i*2-1)*.84, across=j*2-1, edge=Math.abs(across);
    const alpha=a*1.13, rim=.985*(1+.075*Math.cos(a*Math.PI*CLAM_FOLDS*2));
    const frill=Math.pow(edge,3)*Math.sin(i*46+across*1.7);
    const swell=.055*(1-across*across)-.075*Math.pow(edge,4);
    const radius=rim+swell+.016*frill;
    const width=.21*(1-.42*a*a);
    out.set(Math.sin(alpha)*radius*.66,Math.cos(alpha)*radius*.48,
      across*width+.082*Math.cos(a*Math.PI*CLAM_FOLDS*2)+.022*frill);
  });
}

// A flame scallop's valve: an oval with fine regular ribs and small ears by the hinge. u runs
// across the valve, v from the hinge to the margin.
// Its 21 ribs need at least two columns each, so Eco keeps nearly all of them.
function scallopValve(detail) {
  return gridSurface(faunaRings(detail,48,44),faunaRings(detail,14,9),(i,j,out)=>{
    const a=i*2-1, u=j;
    const angle=a*1.02, reach=u*(1-.16*a*a);
    const ear=.16*Math.pow(1-u,2.2)*Math.pow(Math.abs(a),.6);
    const dome=.15*Math.pow(Math.sin(Math.PI*Math.min(.999,u)),.55)*(1-.25*a*a);
    const ribs=.011*Math.sin(a*Math.PI*21)*Math.min(1,u*2.4);
    out.set(Math.cos(angle*.7)*reach*.8+ear*.1,dome+ribs,Math.sin(angle)*(reach*.66+ear));
  });
}

function ridgedShell(resources, profile, ridges, detail) {
  const shape = new THREE.LatheGeometry(profile.map(([x,y])=>new THREE.Vector2(x,y)),faunaRings(detail,38,24));
  const vertex = shape.attributes.position;
  for (let i=0;i<vertex.count;i++) {
    const x=vertex.getX(i), y=vertex.getY(i), z=vertex.getZ(i);
    const spiral=Math.atan2(z,x)*ridges - y*3.1;
    const sculpt=1+.072*Math.sin(spiral)+.05*Math.sin(y*24.5+spiral*.71);
    vertex.setXYZ(i,x*sculpt,y,z*sculpt);
  }
  shape.computeVertexNormals();
  return resources.keep(shape);
}

// The zebra nerite's shell: low and almost hemispherical, with a tiny spire tucked at the back and a
// wide aperture that sits flat on the foot. u runs round the shell, v from the spire to the lip.
function neriteShell(detail) {
  return gridSurface(faunaRings(detail,48,30),faunaRings(detail,16,10),(i,j,out)=>{
    const a=i*Math.PI*2, v=j, reach=Math.pow(Math.sin(v*Math.PI/2),.8);
    const spire=Math.pow(1-v,1.6);
    out.set(Math.cos(a)*.31*reach-.11*spire,.21*(1-Math.pow(v,2.4))+.02*spire,Math.sin(a)*.26*reach+.03*spire);
  });
}

function nerite(node, parts, resources, uniforms) {
  const { hull, pigment, eyes, random, detail }=parts;
  const foot=placeMesh(node,hull,pigment('#8c8572'),.06,.055,0,.37,.055,.2);
  // Wavy zigzag stripes, black on gold, running from the spire to the lip.
  const shellMat=shared(resources,'nerite-shell-material',()=>patterned(resources,uniforms,'nerite-shell',{color:'#ffffff',roughness:.36,side:THREE.DoubleSide},/* glsl */`
    float wave=sin(u*6.2832*10.+sin(v*17.+u*29.)*1.2+v*5.);
    float stripe=smoothstep(-.3,.3,wave);
    vec3 shell=mix(vec3(.05,.04,.03),vec3(.86,.63,.19),stripe);
    shell=mix(shell,vec3(.5,.37,.14),smoothstep(.94,1.,v)*.7);
    diffuseColor.rgb*=shell;
  `,{glow:'totalEmissiveRadiance+=faunaNight*vec3(1.,.72,.2)*stripe*smoothstep(.2,.9,v)*.3;'}));
  placeMesh(node,shared(resources,'nerite-shell',()=>neriteShell(detail),detail),shellMat,-.05,.075,0);
  // The operculum, a horny D-shaped door riding on the back of the foot behind the shell.
  const door=placeMesh(node,hull,pigment('#5b3d1d',{roughness:.4}),-.33,.1,0,.075,.018,.1);
  door.rotation.z=.5;
  const eyesOn=[];
  for (const side of [-1,1]) {
    const feeler=new THREE.Group();
    feeler.position.set(.33,.08,side*.07);
    node.add(feeler);
    const stalk=placeMesh(feeler,shared(resources,'nerite-tentacle',()=>new THREE.CylinderGeometry(.006,.016,.22,detail.limb).translate(0,.11,0),detail),
      pigment('#b2a785'),0,0,0);
    stalk.rotation.set(side*.5,0,-1.1);
    placeMesh(feeler,hull,eyes,-.005,.012,side*.03,.016);
    eyesOn.push(feeler);
  }
  const phase=random()*6;
  const ease=poseEaser();
  return (time,_day,bite,mode,speed=0) => {
    ease.frame(time);
    // The foot ripples as it creeps and pumps while the radula rasps the algae.
    foot.scale.x=.37+(.012+.03*speed)*Math.sin(time*4.1+phase)+.03*ease.to('bite',bite?1:0,10)*(.5+.5*Math.sin(time*9.));
    const extension=mode==='inspect' ? 1.15 : mode==='rest' ? .65 : .96;
    eyesOn.forEach((feeler,index)=>{
      feeler.rotation.y=.25*Math.sin(time*1.7+index*2.);
      feeler.scale.setScalar(ease.to('feeler'+index,extension,5));
    });
  };
}

// The turbo snail: a tall turban of a shell with spiral ridges.
function turbo(node, parts, resources, uniforms) {
  const { hull, pigment, eyes, random, detail } = parts;
  const body=placeMesh(node,hull,pigment('#827764'),.08,.087,0,.43,.105,.15);
  const skin=shared(resources,'turbo-shell-material',()=>turboShell(resources,uniforms));
  const profile=[[.02,0],[.30,.08],[.33,.26],[.34,.36],[.28,.44],[.24,.51],[.23,.66],[.15,.72],[.13,.81],[.07,.87],[0,.9]];
  placeMesh(node,shared(resources,'turbo-shell',()=>ridgedShell(resources,profile,11,detail),detail),skin,-.13,.082,0,.88,.57,.69).rotation.z=.29;
  const eyesOn=[];
  for (const side of [-1,1]) {
    const antenna=new THREE.Group();
    antenna.position.set(.29,.114,side*.095);
    node.add(antenna);
    const stem=shared(resources,'turbo-stem',()=>new THREE.CylinderGeometry(.010,.026,.19,faunaRings(detail,7,4)),detail);
    const stalk=placeMesh(antenna,stem,pigment('#bba981'),.065,.071,side*.017);
    stalk.rotation.z=-.67;
    placeMesh(antenna,hull,eyes,.129,.144,side*.03,.021);
    eyesOn.push(antenna);
  }
  const phase=random()*6;
  const ease=poseEaser();
  return (time,_day,bite,mode,speed=0) => {
    ease.frame(time);
    body.scale.x=.41+(.015+.035*speed)*Math.sin(time*4.1+phase)+.034*ease.to('bite',bite?1:0,10);
    const extension=mode==='inspect' ? 1.15 : mode==='rest' ? .62 : .96;
    const raise=.16*ease.to('inspect',mode==='inspect'?1:0,7);
    eyesOn.forEach((antenna,index)=>{
      antenna.rotation.z=.17*Math.sin(time*2.+index)+raise;
      antenna.scale.setScalar(ease.to('eye'+index,extension,5));
    });
  };
}

// The turbo's shell: brown and olive whorls with pale crests along the spiral ridges.
function turboShell(resources, uniforms) {
  const skin=waterLit(resources,uniforms,{color:'#ffffff',roughness:.70},{grain:'organic',fauna:true});
  skin.userData.habitatFinish='shell';
  const base=skin.onBeforeCompile;
  skin.customProgramCacheKey=()=>'aquarium-gastropod-turbo';
  skin.onBeforeCompile=(shader)=>{
    base(shader);
    shader.vertexShader='varying vec3 shellLocal;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n shellLocal=position;');
    shader.fragmentShader='varying vec3 shellLocal;\n'+shader.fragmentShader.replace('#include <color_fragment>',/* glsl */`
      #include <color_fragment>
      float a=atan(shellLocal.z,shellLocal.x);
      float band=sin(a*10.+shellLocal.y*26.);
      // Brown and olive whorls with pale crests along the spiral ridges and fine growth lines across.
      float ridge=smoothstep(.45,.95,sin(a*11.-shellLocal.y*3.1));
      vec3 turban=mix(vec3(.36,.35,.19),vec3(.26,.2,.12),.5+.5*sin(a*3.+shellLocal.y*7.));
      turban=mix(turban,vec3(.8,.74,.54),ridge*.6);
      // The fine growth lines are micro-detail: with the textures off only the whorls and ridges stay.
      diffuseColor.rgb *= turban*(.9+.1*tankTextured*sin(shellLocal.y*90.+a*2.))*1.55;
    `);
    addFaunaEmission(shader,uniforms,/* glsl */`
      float growth=smoothstep(.66,.95,band);
      vec3 nacre=mix(vec3(.09,1.26,.78),vec3(.27,.44,1.39),.5+.5*cos(a+shellLocal.y*5.));
      totalEmissiveRadiance+=nacre*growth*faunaNight;
    `);
  };
  return skin;
}

// The fighting conch: a knobbed brown-orange spire, a flared glossy lip, ringed eyes on long stalks,
// and a narrow foot ending in a sickle-shaped operculum it digs into the sand to vault forward.
const CONCH_PROFILE=[[.01,0],[.30,.10],[.31,.21],[.23,.37],[.28,.50],[.17,.67],[.13,.77],[.09,.89],[0,1]];
function conch(node, parts, resources, uniforms) {
  const { hull, pigment, eyes, random, detail }=parts;
  placeMesh(node,hull,pigment('#a07f61'),.13,.065,0,.42,.06,.11);
  const shellMat=shared(resources,'conch-shell-material',()=>patterned(resources,uniforms,'conch-shell',{color:'#ffffff',roughness:.62},/* glsl */`
    // Zigzag brown streaks down the whorls over a warm orange ground, paler spiral bands.
    float zig=sin(u*6.2832*13.+sin(v*38.)*1.6);
    vec3 shell=mix(vec3(.56,.31,.12),vec3(.3,.15,.06),smoothstep(-.1,.7,zig)*.75);
    shell=mix(shell,vec3(.82,.6,.36),smoothstep(.55,1.,sin(v*21.))*.35);
    diffuseColor.rgb*=shell*1.15;
  `,{glow:'totalEmissiveRadiance+=faunaNight*vec3(1.,.55,.25)*smoothstep(.6,1.,sin(v*21.))*.35;'}));
  const shell=new THREE.Group();
  node.add(shell);
  placeMesh(shell,shared(resources,'conch-spire',()=>ridgedShell(resources,CONCH_PROFILE,8,detail),detail),shellMat,-.13,.082,0,.74,.69,.69).rotation.z=.83;
  // The flared lip, glossy orange pink.
  const lip=placeMesh(shell,hull,pigment('#f2896c',{roughness:.16}),.02,.17,.15,.25,.12,.035);
  lip.rotation.set(-.55,.15,-.25);
  const stalks=[];
  for (const side of [-1,1]) {
    const stalk=new THREE.Group();
    stalk.position.set(.36,.1,side*.06);
    node.add(stalk);
    placeMesh(stalk,shared(resources,'conch-stalk',()=>new THREE.CylinderGeometry(.009,.018,.3,detail.limb).translate(0,.15,0),detail),
      pigment('#c9a27a'),0,0,0);
    // Eyes ringed in yellow and orange round a black pupil.
    placeMesh(stalk,hull,pigment('#f0b43a'),0,.31,0,.034);
    placeMesh(stalk,hull,eyes,side*.004,.315,side*.022,.02);
    stalk.rotation.set(side*.45,0,-.75);
    stalks.push(stalk);
  }
  const claw=new THREE.Group();
  claw.position.set(.5,.06,0);
  node.add(claw);
  const sickle=new THREE.CatmullRomCurve3([[0,0,0],[.07,.02,0],[.13,-.01,0],[.16,-.06,0]].map(vector));
  placeMesh(claw,shared(resources,'conch-claw',()=>new THREE.TubeGeometry(sickle,faunaRings(detail,10,6),.016,faunaRings(detail,5,4)),detail),
    pigment('#5b3a1e',{roughness:.4}),0,0,0);
  const phase=random()*6;
  const ease=poseEaser();
  return (time,_day,bite,mode,speed=0) => {
    ease.frame(time);
    // Each vault: the claw reaches forward, digs in and pushes back, and the shell heaves up and over.
    const going=ease.to('going',speed>.15 ? 1 : 0,4);
    const leap=Math.pow(Math.max(0,Math.sin(time*2.4)),3)*going;
    shell.position.y=.05*leap;
    shell.rotation.z=-.14*leap;
    claw.rotation.z=(.45*Math.cos(time*2.4))*going-.25*ease.to('sift',bite || mode==='inspect' ? 1 : 0,4)*(.5+.5*Math.sin(time*5.+phase));
    const raised=mode==='inspect' ? .2 : mode==='rest' ? -.1 : 0;
    stalks.forEach((stalk,index)=>{ stalk.rotation.z=-.75+ease.to('raise',raised,4)+.12*Math.sin(time*1.6+index*2.1+phase); });
  };
}

// The tiger cowrie: a high glossy dome, white with round black spots, and a mantle with papillae that
// the animal draws up over the shell, by night all the way, and pulls back in when disturbed.
function cowrie(node, parts, resources, uniforms) {
  const { hull, pigment, eyes, random, detail }=parts;
  placeMesh(node,hull,pigment('#8d7f69'),.04,.065,0,.42,.06,.2);
  placeMesh(node,hull,shared(resources,'cowrie-shell-material',()=>cowrieShell(resources,uniforms)),-.06,.2,0,.37,.2,.245);
  const cover={value:0};
  const mantleMat=waterLit(resources,uniforms,{color:'#ffffff',roughness:.7},{grain:'organic',fauna:true});
  const mantleBase=mantleMat.onBeforeCompile;
  mantleMat.customProgramCacheKey=()=>'aquarium-cowrie-mantle';
  mantleMat.onBeforeCompile=(shader)=>{
    mantleBase(shader);
    shader.uniforms.mantleCover=cover;
    shader.vertexShader='varying vec3 mantleLocal;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n mantleLocal=position;');
    shader.fragmentShader='varying vec3 mantleLocal; uniform float mantleCover;\n'+shader.fragmentShader.replace('#include <color_fragment>',/* glsl */`
      #include <color_fragment>
      // The two lobes of the mantle creep up the sides; their wavy edges meet over the back.
      float around=atan(mantleLocal.z,mantleLocal.x);
      float edge=mix(-1.1,1.15,mantleCover)+.08*sin(around*9.+tankTime*.8);
      if (mantleLocal.y>edge) discard;
      vec2 papilla=vec2(around*6.,mantleLocal.y*7.);
      float tuft=1.-smoothstep(.12,.3,length(fract(papilla)-.5));
      diffuseColor.rgb*=mix(vec3(.42,.36,.29),vec3(.8,.72,.58),tuft);
    `);
  };
  placeMesh(node,hull,mantleMat,-.06,.2,0,.385,.215,.26).userData.cover=cover;
  const feelers=[];
  for (const side of [-1,1]) {
    const feeler=new THREE.Group();
    feeler.position.set(.36,.07,side*.06);
    node.add(feeler);
    placeMesh(feeler,shared(resources,'cowrie-tentacle',()=>new THREE.CylinderGeometry(.006,.014,.18,detail.limb).translate(0,.09,0),detail),
      pigment('#a89474'),0,0,0).rotation.set(side*.5,0,-1.15);
    placeMesh(feeler,hull,eyes,0,.012,side*.028,.014);
    feelers.push(feeler);
  }
  const phase=random()*6;
  const ease=poseEaser();
  return (time,day,bite,mode,_speed,alarmed) => {
    ease.frame(time);
    // By night the mantle covers the whole shell; by day only its foot; a fright pulls it in.
    const wanted=alarmed || mode==='retreat' || mode==='shelter' ? 0 : THREE.MathUtils.lerp(.98,.3,day ?? 1)+(bite ? .1 : 0);
    cover.value=ease.to('cover',Math.min(1,wanted),alarmed ? 3 : .7);
    feelers.forEach((feeler,index)=>{ feeler.rotation.y=.25*Math.sin(time*1.5+index*2.+phase); });
  };
}

// The tiger cowrie's glossy shell: round dark spots of different sizes over a white ground.
function cowrieShell(resources, uniforms) {
  const shellMat=waterLit(resources,uniforms,{color:'#ffffff',roughness:.1},{grain:'organic',fauna:true});
  shellMat.userData.habitatFinish='shell';
  const shellBase=shellMat.onBeforeCompile;
  shellMat.customProgramCacheKey=()=>'aquarium-cowrie-shell';
  shellMat.onBeforeCompile=(shader)=>{
    shellBase(shader);
    shader.vertexShader='varying vec3 shellLocal;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n shellLocal=position;');
    shader.fragmentShader='varying vec3 shellLocal;\n'+shader.fragmentShader.replace('#include <color_fragment>',/* glsl */`
      #include <color_fragment>
      // Round dark spots of different sizes over a white ground, densest on the back.
      vec3 cell=shellLocal*vec3(4.6,5.6,5.6);
      vec3 base=floor(cell);
      float spot=0.;
      for (int x=-1;x<=1;x++) for (int y=-1;y<=1;y++) for (int z=-1;z<=1;z++) {
        vec3 h=base+vec3(x,y,z);
        vec3 o=fract(sin(vec3(dot(h,vec3(127.1,311.7,74.7)),dot(h,vec3(269.5,183.3,246.1)),dot(h,vec3(113.5,271.9,124.6))))*43758.5453);
        float size=.16+.17*o.x;
        spot=max(spot,1.-smoothstep(size-.04,size,length(h+o-cell)));
      }
      spot*=smoothstep(-.55,-.1,shellLocal.y);
      diffuseColor.rgb*=mix(vec3(.96,.93,.87),vec3(.07,.05,.04),spot);
    `);
    addFaunaEmission(shader,uniforms,'totalEmissiveRadiance+=faunaNight*vec3(.35,.9,1.)*(1.-spot)*smoothstep(.3,1.,shellLocal.y)*.25;');
  };
  return shellMat;
}

function makeValve(id) {
  const mussel=id==='mussel', oyster=id==='oyster';
  const points=[], indices=[];
  for (let j=0;j<=12;j++) for (let i=0;i<=34;i++) {
    const u=j/12, angle=(i/34-.5)*Math.PI*1.46;
    const scallop=id==='scallop';
    const rib=mussel ? .97+.032*Math.cos(i*.88) : oyster ? .81+.18*Math.cos(i*1.42) :
      scallop ? .86+.14*Math.pow(.5+.5*Math.cos(i/34*Math.PI*36),2.) : .7+.3*Math.pow(.5+.5*Math.cos(i/34*Math.PI*10),.8);
    const h=Math.sin(Math.PI*u)*.22 + (oyster ? .079 : scallop ? .012 : .07)*Math.cos(i*.8)*u;
    const taper=mussel ? .46+.38*Math.sin(u*1.56) : 1;
    // The scallop's ears: the hinge line runs straight out to either side.
    const ear=scallop ? .22*(1-u)*Math.pow(Math.abs(Math.sin(angle)),.5)*(u<.35 ? 1 : 0) : 0;
    points.push(Math.cos(angle*.70)*u-.13+(oyster ? .047*u*Math.sin(i*1.9) : 0)-ear*.4,h*rib,
      Math.sin(angle)*(u+ear)*(mussel ? .57 : .83)*taper*rib);
    if (i&&j) {
      const p=points.length/3-1;
      indices.push(p-36,p-35,p-1,p-1,p-35,p);
    }
  }
  const shell=new THREE.BufferGeometry();
  shell.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  shell.setIndex(indices);
  shell.computeVertexNormals();
  return shell;
}

// Geometry shared by every individual of a species in one tank.
const sharedGeometry=new WeakMap();
function shared(resources, key, make, detail) {
  if (!sharedGeometry.has(resources)) sharedGeometry.set(resources,new Map());
  const store=sharedGeometry.get(resources);
  if (detail) key+=`/${detail.quality}`;
  if (!store.has(key)) store.set(key,resources.keep(make()));
  return store.get(key);
}

const CLAM_WAVE=(Math.PI*CLAM_FOLDS*2).toFixed(4);
function giantClam(node, parts, resources, uniforms) {
  const { random, detail }=parts;
  // Heavy pale valves with growth lines parallel to the rim, bleached on the crests of the folds.
  const shellMat=shared(resources,'clam-shell-material',()=>patterned(resources,uniforms,'clam-shell',{color:'#ddd5c0',roughness:.74,side:THREE.DoubleSide},/* glsl */`
    float growth=.5+.5*tankTextured*sin(v*96.+sin(u*29.)*.7);
    float crest=cos((u*2.-1.)*${CLAM_WAVE});
    diffuseColor.rgb*=(.84+.12*growth)*(.9+.1*crest)*mix(vec3(.93,.9,.84),vec3(1.),v);
  `));
  // The mantle: iridescent turquoise and blue that shifts with the angle to the eye, pale dots, a green margin.
  const mantleMat=shared(resources,'clam-mantle-material',()=>patterned(resources,uniforms,'clam-mantle',{color:'#ffffff',roughness:.42,side:THREE.DoubleSide},/* glsl */`
    float across=abs(v*2.-1.);
    float facing=abs(dot(normalize(vNormal),normalize(vViewPosition)));
    vec3 mantle=mix(vec3(.03,.50,.58),vec3(.05,.20,.62),.5+.5*sin(u*37.+across*5.+facing*6.));
    vec2 cell=vec2(u*74.,across*10.);
    vec2 jitter=vec2(sin(floor(cell.x)*3.1+floor(cell.y)*1.7),cos(floor(cell.y)*5.3+floor(cell.x)*.9))*.22;
    float dots=(1.-smoothstep(.11,.2,length(fract(cell)-.5+jitter)))*step(across,.8);
    float margin=smoothstep(.76,.93,across);
    mantle=mix(mantle,vec3(.62,.95,.98),dots*.75);
    mantle=mix(mantle,vec3(.21,.55,.16),margin);
    diffuseColor.rgb*=mantle*1.35;
  `,{finish:'skin',glow:/* glsl */`
    totalEmissiveRadiance+=faunaNight*(vec3(.12,1.05,1.2)*dots+vec3(.2,1.,.38)*margin*.55+vec3(.05,.22,.55)*(1.-margin)*.35);
  `}));
  const valves=[-1,1].map((side)=>{
    const hinge=new THREE.Group();
    hinge.position.y=-.03;
    node.add(hinge);
    placeMesh(hinge,shared(resources,`clam-valve${side}`,()=>clamValve(side,detail),detail),shellMat,0,0,0);
    return {hinge,side};
  });
  const mantle=new THREE.Group();
  mantle.position.y=-.03;
  node.add(mantle);
  placeMesh(mantle,shared(resources,'clam-mantle',()=>clamMantle(detail),detail),mantleMat,0,0,0);
  const phase=random()*6;
  const ease=poseEaser();
  return (time,_day,snack,mode)=>{
    ease.frame(time);
    // A shadow passing over or a touch: the mantle draws in between the valves, which half close.
    const shut=ease.to('shut',mode==='shut' ? 1 : mode==='shy' ? .72 : 0,mode==='shut' || mode==='shy' ? 4.5 : 1.4);
    const gape=(.10+.016*Math.sin(time*.9+phase)+.035*ease.to('snack',snack?1:0,4))*(1-.9*shut);
    for (const {hinge,side} of valves) hinge.rotation.x=side*gape;
    const breathe=1+.06*Math.sin(time*1.3+phase);
    mantle.scale.set(1-.05*shut,1-.08*shut,Math.max(.12,(1-.8*shut)*breathe));
  };
}

// The flame scallop (a file clam): fine-ribbed oval valves, a fiery mantle between them with a fringe
// of long red tentacles, and a bright line along the mantle's lip that flickers.
function flameScallop(node, parts, resources, uniforms) {
  const { random, detail }=parts;
  const valve=shared(resources,'scallop-valve',()=>scallopValve(detail),detail);
  // Outside, a pale shell with fine regular ribs; inside, lining both valves, the fiery mantle.
  const shellMat=shared(resources,'scallop-shell-material',()=>patterned(resources,uniforms,'scallop-shell',{color:'#ffffff',roughness:.72,side:THREE.DoubleSide,
    emissive:'#ff5a92',emissiveIntensity:1.25},/* glsl */`
    float inside=gl_FrontFacing ? 1. : 0.;
    float rib=.5+.5*sin((u*2.-1.)*${(Math.PI*21).toFixed(4)});
    float growth=.5+.5*tankTextured*sin(v*74.);
    float fleck=.5+.5*tankTextured*sin(u*140.)*sin(v*9.+u*31.);
    vec3 shell=vec3(.84,.74,.61)*(.8+.18*rib)*(.92+.08*growth)*mix(vec3(1.),vec3(1.,.8,.68),smoothstep(.55,1.,v)*.7);
    vec3 mantle=mix(vec3(.78,.1,.06),vec3(.98,.3,.16),fleck)*(.75+.25*smoothstep(.2,.9,v));
    diffuseColor.rgb*=mix(shell,mantle,inside);
  `,{finish:'skin',nightGlow:true,glow:'totalEmissiveRadiance*=inside*smoothstep(.3,.95,v);'}));
  const x0=-.42, y0=.11;
  placeMesh(node,valve,shellMat,x0,y0,0,1,-1,1);
  const hinge=new THREE.Group();
  hinge.position.set(x0,y0+.005,0);
  node.add(hinge);
  placeMesh(hinge,valve,shellMat,0,0,0);
  // The margin of the valves, where the long tentacles grow from both lobes of the mantle.
  const rim=(a,out,scale=1)=>{
    const angle=a*1.02, reach=scale*(1-.16*a*a);
    return out.set(Math.cos(angle*.7)*reach*.8,0,Math.sin(angle)*reach*.66);
  };
  // Tentacles in pairs round the margin, one from each lobe: 28 pairs at Balanced, fewer at Eco.
  const point=new THREE.Vector3(), out=new THREE.Vector3(), upper=[], lower=[];
  const pairs=faunaCount(detail,28,18), dice=faunaDice(random,56);
  for (let i=0;i<pairs*2;i++) {
    const top=i%2===0, a=(Math.floor(i/2)+.5)/pairs*1.94-.97;
    rim(a,point,.97);
    out.copy(point).setY(0).normalize();
    out.y=(top ? 1 : -1)*(.18+.2*Math.abs(Math.sin(i*1.7)));
    const length=.22+.2*((i*7)%5)/4+dice(i)[0]*.07;
    (top ? upper : lower).push({position:[point.x+(top ? 0 : x0),top ? .012 : y0-.012,point.z],scale:[length,length,length],
      quaternion:new THREE.Quaternion().setFromUnitVectors(UP,out.normalize()),color:i%3 ? '#e2452e' : '#f8693d'});
  }
  // The tentacles draw in while the valves clap and spread again at rest.
  const reach={value:1};
  const tentacleMat=waterLit(resources,uniforms,{color:'#ffffff',roughness:.55,emissive:'#ff6fb0',emissiveIntensity:.8},{grain:'organic',fauna:true,nightGlow:true});
  // Each tentacle's wave is seeded by its place in the scallop, so the tentacles are never batched.
  tentacleMat.userData.batch=false;
  const waving=tentacleMat.onBeforeCompile;
  tentacleMat.customProgramCacheKey=()=>'aquarium-scallop-tentacles';
  tentacleMat.onBeforeCompile=(shader)=>{
    waving(shader);
    shader.uniforms.tentacleReach=reach;
    shader.vertexShader='uniform float tentacleReach;\n'+shader.vertexShader.replace('#include <begin_vertex>',/* glsl */`
      #include <begin_vertex>
      // Each tentacle waves from its root, out of step with its neighbours.
      float seed=0.;
      #ifdef USE_INSTANCING
        seed=instanceMatrix[3].x*29.+instanceMatrix[3].z*37.;
      #endif
      float along=clamp(position.y,0.,1.);
      transformed.x+=along*along*.3*sin(tankTime*2.2+seed+along*3.1);
      transformed.z+=along*along*.22*cos(tankTime*1.7+seed*1.3+along*2.3);
      transformed*=tentacleReach;
    `);
  };
  const tentacle=shared(resources,'scallop-tentacle',()=>new THREE.CylinderGeometry(.022,.07,1,faunaRings(detail,5,4),faunaRings(detail,6,3)).translate(0,.5,0),detail);
  placeInstances(hinge,tentacle,tentacleMat,upper);
  placeInstances(node,tentacle,tentacleMat,lower);
  // The lip's light: bright in daylight too, flickering a couple of times a second.
  const lineMat=resources.keep(new THREE.MeshStandardMaterial({color:'#f4fbff',emissive:'#e8f7ff',emissiveIntensity:.3,roughness:.3}));
  lineMat.userData.habitatFinish='skin';
  const outline=Array.from({length:25},(_,i)=>rim(i/24*1.94-.97,new THREE.Vector3(),.985));
  placeMesh(hinge,shared(resources,'scallop-lip',()=>new THREE.TubeGeometry(new THREE.CatmullRomCurve3(outline),faunaRings(detail,48,30),.011,faunaRings(detail,5,4)),detail),
    lineMat,0,.008,0);
  const open=.2+random()*.08, phase=random()*6;
  const ease=poseEaser();
  return (time,_day,snack,mode)=>{
    ease.frame(time);
    // Clapping blends in for a swim or an escape; at rest the mantle and the tentacles keep moving.
    const swim=ease.to('hop',mode==='hop' || mode==='retreat' ? 1 : 0,9);
    const shut=ease.to('shut',mode==='shut'?1:0,mode==='shut'?12:2);
    const resting=open+Math.sin(time*1.15+phase)*.045+.08*ease.to('snack',snack?1:0,6);
    const clap=.04+(open+.12)*(.5+.5*Math.sin(time*11.5));
    hinge.rotation.z=(resting+(clap-resting)*swim)*(1-.93*shut);
    reach.value=Math.max(.3,1-.35*swim-.6*shut)*(1+.05*Math.sin(time*1.7+phase));
    const flicker=Math.pow(Math.max(0,Math.sin(time*7.4+phase)),8)+.6*Math.pow(Math.max(0,Math.sin(time*7.4+phase+2.2)),12);
    lineMat.emissiveIntensity=(.12+1.9*flicker)*(1-shut);
  };
}

// A mussel's valve: a long teardrop, pointed at the umbo and broad and rounded behind. u runs across,
// v from the umbo to the far margin.
function musselValve(detail) {
  return gridSurface(faunaRings(detail,20,14),faunaRings(detail,18,11),(i,j,out)=>{
    const across=i*2-1, v=j;
    const width=.3*Math.pow(Math.sin(Math.PI*Math.min(.999,Math.pow(v,.62))),.85);
    const dome=.13*Math.pow(Math.sin(Math.PI*Math.min(.999,v)),.5)*Math.sqrt(Math.max(0,1-across*across));
    out.set(v*.92,dome,across*width+.05*v*v);
  });
}

// An oyster's valve, irregular for each individual: a lobed outline, stacked growth layers and a
// ruffled margin. The lower valve is cupped, the upper one a flatter lid.
function oysterValve(lobes, cupped, detail) {
  return gridSurface(faunaRings(detail,40,28),faunaRings(detail,14,9),(i,j,out)=>{
    const a=i*Math.PI*2, v=j;
    const outline=1+lobes[0][0]*Math.sin(2*a+lobes[0][1])+lobes[1][0]*.7*Math.sin(3*a+lobes[1][1])+lobes[2][0]*.4*Math.sin(5*a+lobes[2][1]);
    const reach=v*outline*(cupped ? 1 : .96);
    const layers=.012*((v*7)%1);
    const ruffle=.035*Math.sin(a*13+lobes[1][1])*v*v*v;
    out.set(Math.cos(a)*reach*.46,(cupped ? .14 : .06)*(1-v*v)+layers+ruffle,Math.sin(a)*reach*.38);
  });
}

// The inside of a valve shows mother-of-pearl when it gapes; outside, `color` paints the shell.
function valveMaterial(resources, uniforms, key, roughness, color, glow) {
  return shared(resources,`${key}-material`,()=>patterned(resources,uniforms,key,{color:'#ffffff',roughness,side:THREE.DoubleSide},/* glsl */`
    float inside=gl_FrontFacing ? 1. : 0.;
    ${color}
    vec3 nacre=mix(vec3(.72,.72,.78),vec3(.6,.62,.76),.5+.5*sin(u*20.+v*9.));
    // At the gape the dark fringed edge of the mantle shows, the pearl only further in.
    nacre=mix(nacre,vec3(.3,.25,.22)*(.8+.4*tankTextured*sin(u*90.)),smoothstep(.7,.92,v));
    diffuseColor.rgb*=mix(shell,nacre,inside);
  `,{glow}));
}

// A clump of blue mussels standing on their pointed ends at odd angles, each a different size.
function musselClump(node, parts, resources, uniforms) {
  const { random, detail }=parts;
  const valve=shared(resources,'mussel-valve',()=>musselValve(detail),detail);
  const shellMat=valveMaterial(resources,uniforms,'mussel-shell',.28,/* glsl */`
    // Glossy blue black with paler growth lines parallel to the margin, brown towards the umbo.
    float growth=mix(.1,smoothstep(.75,.98,sin(v*64.+sin(u*9.)*.6)),tankTextured);
    vec3 shell=mix(vec3(.07,.08,.13),vec3(.16,.19,.28),growth*.5);
    shell=mix(vec3(.24,.18,.1),shell,smoothstep(.0,.3,v));`,
    'totalEmissiveRadiance+=faunaNight*vec3(.35,.45,1.2)*growth*.25*(1.-inside);');
  const shells=[];
  const count=3+Math.floor(random()*3);
  for (let i=0;i<count;i++) {
    const mussel=new THREE.Group();
    const angle=i/count*Math.PI*2+random()*.6, reach=i ? .1+random()*.08 : 0;
    mussel.position.set(Math.cos(angle)*reach,0,Math.sin(angle)*reach);
    mussel.rotation.set((random()-.5)*.5,random()*Math.PI*2,.75+random()*.5);
    mussel.scale.setScalar((.55+random()*.5)*.62);
    node.add(mussel);
    placeMesh(mussel,valve,shellMat,0,0,0,1,-1,1);
    const lid=new THREE.Group();
    mussel.add(lid);
    placeMesh(lid,valve,shellMat,0,0,0);
    shells.push({lid,open:.12+random()*.1,phase:random()*6});
  }
  return shells;
}

// Mussels and oysters gape to feed, wider in a stronger current and when food comes by, breathing
// with its eddies, and close at a touch or under a sea star.
function filterPose(shells, uniforms) {
  const ease=poseEaser();
  return (time,_day,snack,mode)=>{
    ease.frame(time);
    const flow=uniforms.tankFlow?.value ?? .74;
    const shut=ease.to('shut',mode==='shut' ? 1 : 0,mode==='shut' ? 10 : 1.4);
    const fed=ease.to('snack',snack ? 1 : 0,3);
    for (const {lid,open,phase} of shells) {
      const eddy=.5+.5*Math.sin(time*(.7+flow*.9)+phase);
      lid.rotation.z=open*(.55+.45*Math.min(1.5,flow))*(.75+.25*eddy)*(1+.8*fed)*(1-.95*shut);
    }
  };
}

function rockOyster(node, parts, resources, uniforms) {
  const { random, detail }=parts;
  const shellMat=valveMaterial(resources,uniforms,'oyster-shell',.82,/* glsl */`
    // Grey brown in stacked layers, the margin stained purple.
    float layer=fract(v*7.+.15*sin(u*31.));
    vec3 shell=mix(vec3(.5,.46,.4),vec3(.36,.3,.25),smoothstep(.3,.7,layer));
    shell=mix(shell,vec3(.68,.65,.58),smoothstep(.85,1.,layer)*.6);
    shell=mix(shell,vec3(.36,.18,.36),smoothstep(.82,.97,v));`,
    'totalEmissiveRadiance+=faunaNight*vec3(.8,.35,1.1)*smoothstep(.85,1.,v)*.4*(1.-inside);');
  // Each oyster's valves are its own shape.
  const shell=new THREE.Group();
  shell.scale.setScalar(.75);
  node.add(shell);
  const lobes=[0,1,2].map(()=>[random()*.14,random()*Math.PI*2]);
  placeMesh(shell,resources.keep(oysterValve(lobes,true,detail)),shellMat,0,.07,0,1,-1,1);
  const lid=new THREE.Group();
  lid.position.set(-.4,.075,0);
  shell.add(lid);
  placeMesh(lid,resources.keep(oysterValve(lobes,false,detail)),shellMat,.4,0,0);
  return [{lid,open:.04+random()*.03,phase:random()*6}];
}

function bivalve(node, parts, resources, uniforms, id) {
  if (id==='clam') return giantClam(node,parts,resources,uniforms);
  if (id==='scallop') return flameScallop(node,parts,resources,uniforms);
  // A shell's many little choices come from dice of its own, seeded by one throw of the shared ones,
  // so the animals made after it throw the shared dice as they did before.
  const own={...parts,random:seededRandom(Math.floor(parts.random()*4294967296))};
  if (id==='mussel') return filterPose(musselClump(node,own,resources,uniforms),uniforms);
  if (id==='oyster') return filterPose(rockOyster(node,own,resources,uniforms),uniforms);
  return filterPose([],uniforms);
}

export function makeMusselBed(scene, resources, uniforms, random) {
  const shell=resources.keep(makeValve('mussel'));
  const material=waterLit(resources,uniforms,{color:'#fff',roughness:.61,side:THREE.DoubleSide},{grain:'organic',fauna:true});
  const valves=[];
  for (let i=0;i<26;i++) {
    const a=i*2.399963, radius=Math.sqrt(i/26)*.94, size=.22+random()*.27;
    const color=['#353744','#465365','#645b63','#2c4351'][i%4];
    const position=[Math.cos(a)*radius,.035+random()*.08,Math.sin(a)*radius*.56];
    const rotation=[(random()-.5)*.31,random()*6.28,(random()-.5)*.41];
    valves.push({position,rotation,color,scale:[size,size,size]});
    valves.push({position:[position[0],position[1]+.022,position[2]],rotation:[rotation[0]+Math.PI,rotation[1],rotation[2]],
      color,scale:[size,size,size]});
  }
  placeInstances(scene,shell,material,valves);
}

// The blue nudibranch's body: flat, rounded in front and tapering to a tail, under a mantle whose edge
// is free to ripple. u runs from the tail to the head, v across.
function nudibranchBody(detail) {
  return gridSurface(faunaRings(detail,40,26),faunaRings(detail,16,10),(i,j,out)=>{
    const along=i*2-1, across=j*2-1;
    const outline=Math.pow(Math.max(0,1-along*along),.45)*(along<0 ? 1+along*.4 : 1);
    out.set(along*.47,.035+.11*Math.sqrt(Math.max(0,1-across*across))*outline,across*.2*outline);
  });
}

// The sea cucumber's body: a long soft sausage with a flatter sole. u runs from the tail to the mouth,
// v round the body.
function cucumberBody(detail) {
  return gridSurface(faunaRings(detail,36,22),faunaRings(detail,16,10),(i,j,out)=>{
    const along=i*2-1, angle=j*Math.PI*2;
    const radius=.17*Math.pow(Math.max(0,1-Math.pow(Math.abs(along),2.6)),.45);
    const up=Math.sin(angle);
    out.set(along*.66,.15+radius*(up<0 ? up*.55 : up),radius*Math.cos(angle)*1.12);
  });
}

// Bends a soft body: `bend` curves it sideways along its length (as it turns), `wave` and `phase` send
// a ripple along it. Applied after instancing, so papillae and tentacles follow the body they sit on.
function softBody(material, key, deform) {
  const base=material.onBeforeCompile;
  // The bend and the ripple are measured along the animal's own body, so its parts are never batched.
  material.userData.batch=false;
  material.customProgramCacheKey=()=>`aquarium-soft-${key}`;
  material.onBeforeCompile=(shader)=>{
    base(shader);
    Object.assign(shader.uniforms,{ softBend:deform.bend, softWave:deform.wave, softPhase:deform.phase });
    shader.vertexShader='uniform float softBend; uniform float softWave; uniform float softPhase;\n'+
      shader.vertexShader.replace('#include <project_vertex>',/* glsl */`
        vec4 mvPosition=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          mvPosition=instanceMatrix*mvPosition;
        #endif
        ${key.startsWith('nudibranch') ? /* glsl */`
          // The free edge of the mantle ripples in waves that run back along the body.
          float rim=smoothstep(.1,.2,abs(mvPosition.z));
          mvPosition.y+=softWave*rim*sin(mvPosition.x*16.-softPhase);` : /* glsl */`
          // Waves of contraction run along the body.
          float swell=1.+softWave*sin(mvPosition.x*9.-softPhase);
          mvPosition.yz=vec2(.15,0.)+(mvPosition.yz-vec2(.15,0.))*swell;`}
        mvPosition.z+=softBend*mvPosition.x*mvPosition.x;
        mvPosition=modelViewMatrix*mvPosition;
        gl_Position=projectionMatrix*mvPosition;
      `);
  };
  return material;
}

function nudibranch(node, parts, resources, uniforms) {
  const { hull, random, detail }=parts;
  const deform={ bend:{value:0}, wave:{value:0}, phase:{value:0} };
  node.userData.soft=deform;
  // Blue, with black lines along the back and an orange border.
  const skin=softBody(patterned(resources,uniforms,'nudibranch-skin',{color:'#ffffff',roughness:.45,side:THREE.DoubleSide},/* glsl */`
    float across=abs(v*2.-1.);
    float lines=max(1.-smoothstep(.02,.05,abs(across-.45)),1.-smoothstep(.015,.04,across));
    vec3 body=mix(vec3(.1,.3,.86),vec3(.03,.03,.06),lines*.92);
    body=mix(body,vec3(.98,.95,.9),smoothstep(.66,.72,across)*(1.-smoothstep(.76,.8,across)));
    body=mix(body,vec3(1.,.5,.08),smoothstep(.8,.86,across));
    diffuseColor.rgb*=body;
  `,{finish:'skin',glow:'totalEmissiveRadiance+=faunaNight*(vec3(.2,.55,1.4)*(1.-lines)*(1.-smoothstep(.6,.8,across))*.4+vec3(1.,.55,.15)*smoothstep(.8,.86,across)*.6);'}),
  'nudibranch-skin',deform);
  placeMesh(node,shared(resources,'nudibranch-body',()=>nudibranchBody(detail),detail),skin,0,0,0);
  const orange=softBody(waterLit(resources,uniforms,{color:'#f4891f',roughness:.5,emissive:'#ffb347',emissiveIntensity:1.4},
    {grain:'organic',fauna:true,nightGlow:true}),'nudibranch-gills',deform);
  // Two club-shaped rhinophores in front, the gill plume behind.
  const tufts=[];
  for (const side of [-1,1]) {
    tufts.push({position:[.33,.2,side*.055],scale:[.022,.16,.022],rotation:[side*.2,0,-.25]});
    tufts.push({position:[.315,.28,side*.065],scale:[.03,.05,.03]});
  }
  const plumes=faunaCount(detail,9,6);
  for (let i=0;i<plumes;i++) {
    const a=i/plumes*Math.PI*2;
    tufts.push({position:[-.27+Math.cos(a)*.05,.18,Math.sin(a)*.05],scale:[.016,.12,.016],rotation:[Math.sin(a)*.6,0,Math.cos(a)*.6]});
  }
  const gills=placeInstances(node,hull,orange,tufts);
  const phase=random()*6;
  const ease=poseEaser(), ripple=strokeClock();
  let heading;
  return (time,_day,bite,mode,speed=0) => {
    ease.frame(time);
    // The body curves into a turn, measured from how fast the animal swings round.
    const turn=heading===undefined ? 0 : Math.atan2(Math.sin(node.rotation.y-heading),Math.cos(node.rotation.y-heading));
    heading=node.rotation.y;
    deform.bend.value=ease.to('bend',THREE.MathUtils.clamp(turn*14,-.5,.5),3);
    const pace=ease.to('pace',speed,3);
    deform.wave.value=.01+.018*pace;
    deform.phase.value=ripple(time,2.2+4*pace)+phase;
    gills.scale.setScalar(1+.08*Math.sin(time*2.3+phase)+.12*ease.to('sense',mode==='inspect' || bite ? 1 : 0,4));
  };
}

function seaCucumber(node, parts, resources, uniforms) {
  const { hull, tip, pigment, random, detail }=parts;
  const deform={ bend:{value:0}, wave:{value:0}, phase:{value:0} };
  node.userData.soft=deform;
  // Brown, mottled darker, with a paler sole.
  const skin=softBody(patterned(resources,uniforms,'cucumber-skin',{color:'#ffffff',roughness:.68,side:THREE.DoubleSide},/* glsl */`
    vec2 cell=vec2(u*26.,v*12.);
    vec2 jitter=vec2(sin(floor(cell.x)*4.1+floor(cell.y)*2.3),cos(floor(cell.y)*3.7+floor(cell.x)*1.3))*.25;
    float blot=1.-smoothstep(.16,.3,length(fract(cell)-.5+jitter));
    vec3 body=mix(vec3(.43,.31,.18),vec3(.17,.11,.06),blot*.85);
    float sole=1.-smoothstep(.0,.2,abs(v-.75));
    diffuseColor.rgb*=mix(body,vec3(.6,.52,.4),sole*.8);
  `,{finish:'skin',glow:'totalEmissiveRadiance+=faunaNight*vec3(.25,.9,.7)*(1.-blot)*(1.-sole)*.18;'}),'cucumber-skin',deform);
  placeMesh(node,shared(resources,'cucumber-body',()=>cucumberBody(detail),detail),skin,0,0,0);
  // Pale conical papillae over the back and flanks.
  const papillae=[], dice=faunaDice(random,64,4);
  for (let i=0;i<faunaCount(detail,64,36);i++) {
    const [first,second,third,fourth]=dice(i);
    const along=-.9+1.8*first, angle=Math.PI/2+(second-.5)*2.4;
    const radius=.17*Math.pow(Math.max(0,1-Math.pow(Math.abs(along),2.6)),.45);
    const normal=new THREE.Vector3(0,Math.sin(angle),Math.cos(angle)*1.12).normalize();
    const size=.012+.016*third;
    papillae.push({position:[along*.66,.15+radius*Math.sin(angle),radius*Math.cos(angle)*1.12],scale:[size,size*2.4,size],
      quaternion:new THREE.Quaternion().setFromUnitVectors(UP,normal),color:fourth<.3 ? '#efe1c2' : '#d8c49e'});
  }
  placeInstances(node,tip,softBody(waterLit(resources,uniforms,{color:'#ffffff',roughness:.6,emissive:'#63ecc5',emissiveIntensity:1.2},
    {grain:'organic',fauna:true,nightGlow:true}),'cucumber-papillae',deform),papillae);
  // The ring of branched feeding tentacles round the mouth, dabbing the sand in turn.
  const mouth=new THREE.Group();
  mouth.position.set(.66,.13,0);
  node.add(mouth);
  const tentacles=[];
  for (let i=0;i<10;i++) {
    const a=i/10*Math.PI*2, arm=new THREE.Group();
    arm.position.set(0,Math.sin(a)*.06,Math.cos(a)*.06);
    arm.rotation.x=-a;
    mouth.add(arm);
    placeMesh(arm,hull,pigment('#cdb994'),.05,0,0,.05,.012,.012);
    placeMesh(arm,hull,pigment('#e4d6b6'),.1,0,0,.022,.03,.03);
    tentacles.push(arm);
  }
  const phase=random()*6;
  const ease=poseEaser(), ripple=strokeClock();
  let heading;
  return (time,_day,bite,mode,speed=0) => {
    ease.frame(time);
    const turn=heading===undefined ? 0 : Math.atan2(Math.sin(node.rotation.y-heading),Math.cos(node.rotation.y-heading));
    heading=node.rotation.y;
    deform.bend.value=ease.to('bend',THREE.MathUtils.clamp(turn*12,-.45,.45),2.5);
    const pace=ease.to('pace',speed,3);
    deform.wave.value=.03+.06*pace;
    deform.phase.value=ripple(time,1.6+3*pace)+phase;
    // Each tentacle sweeps down to the sand and back up to the mouth, one after another.
    const feeding=ease.to('feed',bite || mode==='inspect' || mode==='rest' ? 1 : .55,3);
    tentacles.forEach((arm,i)=>{ arm.rotation.z=-.25-feeding*.9*Math.max(0,Math.sin(time*1.8-i*.63+phase)); });
  };
}

function featherStar(node, parts, resources, uniforms) {
  const { hull,limb,pigment,detail }=parts;
  const crown=new THREE.Group();
  crown.position.y=.18;
  node.add(crown);
  placeMesh(node,hull,pigment('#6e3b30'),0,.11,0,.20,.13,.17);
  const feathers=[];
  const add=(a,b,r,color)=>{
    const delta=b.clone().sub(a);
    feathers.push({position:a.clone().lerp(b,.5).toArray(),scale:[r,delta.length(),r],
      quaternion:new THREE.Quaternion().setFromUnitVectors(UP,delta.normalize()),color});
  };
  // Red-brown arms, their pinnules orange on some arms and yellow on others; each arm is drawn in twelve
  // segments with a pair of pinnules on each, eight at Eco and sixteen at High.
  const segments=faunaRings(detail,12,8);
  for (let k=0;k<11;k++) {
    const a=k/11*Math.PI*2, dx=Math.cos(a), dz=Math.sin(a);
    const point=(t)=>vector([dx*t*.70,Math.sin(t*2.06)*.64,dz*t*.70]);
    const pinnule=k%3===1 ? '#f2c94c' : k%3===2 ? '#f0a03a' : '#e9772c';
    for (let i=1;i<=segments;i++) {
      const t=i/segments, head=point(t);
      add(point((i-1)/segments),head,.022*(1-t*.47),'#8a3d2c');
      for (const sign of [-1,1]) {
        const r=(.07+.085*Math.sin(t*Math.PI))*sign;
        add(head,vector([head.x+r*dz,head.y+.08,head.z-r*dx]),.008,pinnule);
      }
    }
  }
  // The arms open out into the current to filter it, and beat in two alternating sets to swim.
  const stroke={ spread:{value:0}, beat:{value:0}, phase:{value:0} };
  node.userData.crown=stroke;
  const material=waterLit(resources,uniforms,{color:'#ffffff',roughness:.64,emissive:'#b38bfa',emissiveIntensity:1.6},
    {grain:'organic',fauna:true,nightGlow:true});
  // The arms beat by their place round the crown, so the crown is never batched.
  material.userData.batch=false;
  const base=material.onBeforeCompile;
  material.customProgramCacheKey=()=>'aquarium-feather-star';
  material.onBeforeCompile=(shader)=>{
    base(shader);
    Object.assign(shader.uniforms,{ crownSpread:stroke.spread, crownBeat:stroke.beat, crownPhase:stroke.phase });
    shader.vertexShader='uniform float crownSpread; uniform float crownBeat; uniform float crownPhase;\n'+
      shader.vertexShader.replace('#include <project_vertex>',/* glsl */`
        vec4 mvPosition=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          mvPosition=instanceMatrix*mvPosition;
        #endif
        float armReach=length(mvPosition.xz);
        float armIndex=floor(mod(atan(mvPosition.z,mvPosition.x)/6.28318*11.+11.5,11.));
        float lean=armReach*armReach;
        mvPosition.xz*=1.+crownSpread*.35*smoothstep(.0,.6,armReach);
        mvPosition.y+=lean*(-crownSpread*.5+crownBeat*.9*sin(crownPhase+mod(armIndex,2.)*3.14159));
        mvPosition=modelViewMatrix*mvPosition;
        gl_Position=projectionMatrix*mvPosition;
      `);
  };
  placeInstances(crown,limb,material,feathers);
  const ease=poseEaser();
  return (time,_day,feeding,mode,speed=0)=>{
    ease.frame(time);
    const flow=uniforms.tankFlow?.value ?? .74;
    const swimming=ease.to('swim',mode==='swim' ? 1 : 0,3);
    crown.rotation.y=.19*Math.sin(time*1.2)*(1-swimming);
    const height=mode==='retreat' || mode==='shelter' ? .52 : mode==='roam' ? .68+.11*speed : feeding ? 1.08 : .92;
    crown.scale.y=ease.to('crown',height,5)+.10*Math.sin(time*1.63);
    // At rest it opens wider the stronger the current runs; swimming, it beats its arms.
    stroke.spread.value=ease.to('spread',mode==='rest' || mode==='inspect' || feeding ? Math.min(1,.4+.5*flow) : .1,1.5)*(1-swimming);
    stroke.beat.value=swimming;
    stroke.phase.value=time*5.5;
  };
}

// A phase that runs at a changing rate: integrated over the pose clock, so a change of rate changes
// how fast it turns, never where it is.
function strokeClock() {
  let last, phase=0;
  return (time,rate)=>{
    if (last!==undefined) phase+=Math.min(.25,Math.max(0,time-last))*rate;
    last=time;
    return phase;
  };
}

// An arm of unit length along x, tapering to its tip, for an octopus or a cuttlefish.
function cephalopodArm(octopus, detail) {
  const path=new THREE.CatmullRomCurve3([[0,0,0],[.37,-.08,.02],[.74,-.10,.058],[1,.02,.13]].map(vector));
  const lengthwise=faunaRings(detail,16,10), around=faunaRings(detail,8,5);
  const shape=new THREE.TubeGeometry(path,lengthwise,octopus?.102:.047,around), attr=shape.attributes.position;
  const center=new THREE.Vector3(), vertex=new THREE.Vector3();
  for (let j=0;j<attr.count;j++) {
    const t=Math.floor(j/(around+1))/lengthwise;
    path.getPointAt(t,center);
    vertex.fromBufferAttribute(attr,j).lerp(center,t*.85);
    attr.setXYZ(j,vertex.x,vertex.y,vertex.z);
  }
  shape.computeVertexNormals();
  return shape;
}

// The cuttlefish's fin: a frill running the whole length of the mantle on each side. u runs from the
// tail to the head, v from the root out to the free edge.
function cuttleFin(side, detail) {
  return gridSurface(faunaRings(detail,36,24),detail.quality==='high' ? 4 : 3,(i,j,out)=>{
    const x=-.9+1.42*i, along=(x+.13)/.81;
    const root=.37*Math.sqrt(Math.max(0,1-along*along))*.96;
    out.set(x,.17-.02*j,side*(root+j*.12*Math.sqrt(Math.max(.05,1-along*along))));
  });
}

// A W-shaped pupil for the cuttlefish.
function wPupil() {
  const outline=new THREE.Shape();
  [[-1,.6],[-.55,-.6],[0,.15],[.55,-.6],[1,.6],[.7,.6],[.5,-.05],[0,.62],[-.5,-.05],[-.7,.6]]
    .forEach(([x,y],i)=>outline[i ? 'lineTo' : 'moveTo'](x,y));
  outline.closePath();
  return new THREE.ExtrudeGeometry(outline,{depth:.2,bevelEnabled:false});
}

function cephalopod(node, parts, resources, uniforms, id) {
  const { hull,pigment,eyes,random,detail }=parts;
  const octopus=id==='octopus';
  // The skin's colour and texture follow the animal's mood: `camo` blends it into the sand with the
  // papillae raised, `zebra` and `cloud` are the cuttlefish's stripes and the dark waves that pass
  // down its mantle when it hunts.
  const mood={ camo:{value:0}, zebra:{value:0}, cloud:{value:0}, time:{value:0} };
  node.userData.skin=mood;
  const mantle=waterLit(resources,uniforms,{color:'#ffffff', roughness:.69},{grain:'organic',fauna:true});
  const original=mantle.onBeforeCompile;
  mantle.customProgramCacheKey=()=>`aquarium-cephalopod-${id}`;
  mantle.onBeforeCompile=(shader)=>{
    original(shader);
    Object.assign(shader.uniforms,{ skinCamo:mood.camo, skinZebra:mood.zebra, skinCloud:mood.cloud, skinTime:mood.time });
    shader.vertexShader='varying vec3 skinLocal;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n skinLocal=position;');
    shader.fragmentShader='varying vec3 skinLocal; uniform float skinCamo; uniform float skinZebra; uniform float skinCloud; uniform float skinTime;\n'+
      shader.fragmentShader.replace('#include <color_fragment>',/* glsl */`
      #include <color_fragment>
      float skinWave=sin(skinLocal.x*13.+sin(skinLocal.y*11.)*1.6 + tankTime*.48)*sin(skinLocal.z*14.-skinLocal.y*6.);
      // Papillae: small pale bumps, raised when the animal matches the ground.
      vec3 bumpCell=skinLocal*vec3(15.,17.,15.);
      vec3 bumpOffset=fract(bumpCell)-.5+.25*vec3(sin(dot(floor(bumpCell),vec3(1.7,9.2,3.1))),cos(dot(floor(bumpCell),vec3(7.3,2.1,5.9))),0.);
      // With the textures off the papillae give way to their mean tone; the streaks of the camouflage stay.
      float papilla=mix(.2,1.-smoothstep(.12,.3,length(bumpOffset)),tankTextured);
      vec3 sand=mix(vec3(.66,.6,.47),vec3(.42,.37,.28),.5+.5*sin(skinLocal.x*23.+skinLocal.z*19.));
      ${octopus ? /* glsl */`
      vec3 skin=mix(vec3(.6,.27,.19),vec3(.38,.15,.1),.5+.5*skinWave);
      skin=mix(skin,vec3(.82,.55,.42),papilla*.35);` : /* glsl */`
      vec3 skin=mix(vec3(.66,.52,.36),vec3(.46,.34,.22),.5+.5*skinWave);
      // Zebra stripes across the back, and passing clouds of dark running down the mantle.
      float stripe=smoothstep(.1,.5,sin(skinLocal.x*26.+sin(skinLocal.z*9.)*1.4))*smoothstep(-.2,.3,skinLocal.y);
      skin=mix(skin,vec3(.12,.09,.07),stripe*skinZebra*.85);
      skin=mix(skin,vec3(.95,.9,.82),(1.-stripe)*skinZebra*.35*smoothstep(-.2,.3,skinLocal.y));
      float cloudBand=smoothstep(.4,.95,sin(skinLocal.x*7.+skinTime*6.));
      skin*=1.-.55*cloudBand*skinCloud;`}
      skin=mix(skin,sand*(1.+.35*papilla),skinCamo);
      diffuseColor.rgb*=skin;
    `);
    addFaunaEmission(shader,uniforms,/* glsl */`
      float wave=sin(skinLocal.x*12.+sin(skinLocal.y*6.)*1.6+tankTime*.48);
      float spots=smoothstep(.48,.87,skinWave);
      float band=1.-smoothstep(.1,.4,abs(wave));
      totalEmissiveRadiance+=faunaNight*(${octopus ? 'vec3(.31,.28,1.38)*spots+vec3(.10,.99,.96)*band*.54'
        : 'vec3(.08,1.24,.81)*band+vec3(.44,.34,1.40)*spots*.62'});
    `);
  };
  const head=placeMesh(node,hull,mantle,-.13,octopus?.47:.19,0,octopus?.48:.81,octopus?.40:.23,octopus?.41:.37);
  for (const side of [-1,1]) {
    const eye=placeMesh(node,hull,pigment(octopus ? '#d8b25a' : '#dfb881'),.31,octopus?.56:.27,side*.244,.103,.087,.068);
    eye.rotation.x=side*.18;
    // The octopus's pupil is a horizontal bar, the cuttlefish's a W.
    if (octopus) placeMesh(node,hull,eyes,.34,.565,side*.293,.062,.016,.022);
    else placeMesh(node,shared(resources,'cuttle-pupil',wPupil),eyes,.315,.272,side*.308,.05,.045,side*.05);
  }
  const arms=[];
  for (let i=0;i<8;i++) {
    const arm=new THREE.Group();
    const angle=octopus ? i/8*Math.PI*2 : (i-3.5)*.18;
    arm.position.set(octopus?.04:.51,octopus?.20:.10,0);
    node.add(arm);
    const length=octopus ? .82+random()*.56 : .46+random()*.24;
    // The arm's line only reaches forward by its length, so one shape of unit length, stretched, serves
    // every arm of every animal of the species.
    const path=new THREE.CatmullRomCurve3([[0,0,0],[length*.37,-.08,.02],[length*.74,-.10,.058],[length,.02,.13]].map(vector));
    placeMesh(arm,shared(resources,`${id}-arm`,()=>cephalopodArm(octopus,detail),detail),mantle,0,0,0,length,1,1);
    if (octopus) {
      // Two rows of suckers down each arm: nine pairs at Balanced, five at Eco, twelve at High.
      const cups = [], count=faunaCount(detail,9,5);
      for (let j=1;j<=count;j++) {
        const t=j/(count+1), p=path.getPointAt(t), s=.048*(1-t*.68);
        for (const z of [-1,1]) cups.push({position:[p.x,p.y-.05*(1-t*.76),p.z+z*s*.61],scale:[s,s*.36,s],
          color:j%2?'#dab194':'#c98d7a'});
      }
      placeInstances(arm,parts.cup ?? hull,parts.luminous('#fff','#73eeee'),cups);
    }
    arms.push({arm,angle,phase:random()*6});
  }
  // The cuttlefish swims with the frill along its mantle: waves run along it, faster when it goes.
  const ripple={ amplitude:{value:0}, phase:{value:0} };
  if (!octopus) {
    const frill=waterLit(resources,uniforms,{color:'#d6b991',roughness:.6,side:THREE.DoubleSide,emissive:'#9866ed',emissiveIntensity:1.6},
      {grain:'organic',fauna:true,nightGlow:true});
    const base=frill.onBeforeCompile;
    frill.customProgramCacheKey=()=>'aquarium-cuttle-fin';
    frill.onBeforeCompile=(shader)=>{
      base(shader);
      Object.assign(shader.uniforms,{ finAmplitude:ripple.amplitude, finPhase:ripple.phase });
      shader.vertexShader='uniform float finAmplitude; uniform float finPhase;\n'+shader.vertexShader.replace('#include <begin_vertex>',/* glsl */`
        #include <begin_vertex>
        transformed.y+=finAmplitude*uv.y*sin(position.x*15.-finPhase);
      `);
    };
    for (const side of [-1,1]) placeMesh(node,shared(resources,`cuttle-fin${side}`,()=>cuttleFin(side,detail),detail),frill,0,0,0);
  }
  const ease=poseEaser(), wave=strokeClock();
  const pale=new THREE.Color('#f1e6d6');
  return (time,day,bite,mode,speed=0,alarmed=false) => {
    ease.frame(time);
    mood.time.value=time;
    head.scale.y=(octopus?.40:.24)*(1+.095*Math.sin(time*2.3));
    // Alarmed by a touch, the cuttlefish blanches and its colour comes back as it calms down.
    if (!octopus) mantle.color.setRGB(1,1,1).lerp(pale,.55*ease.to('flash',alarmed?1:0,alarmed?8:1.2));
    const still=mode==='rest' || mode==='shelter' || mode==='inspect';
    // Settled, the animal takes the colour and texture of the ground; on the move or alarmed it shows
    // its own. Stalking, the cuttlefish flashes its stripes and sends clouds down its back.
    mood.camo.value=ease.to('camo',alarmed ? 0 : still ? (octopus ? .55+.3*(day ?? 1) : .8) : octopus ? .1 : .15,alarmed ? 6 : .9);
    if (!octopus) {
      const stalking=mode==='feed' && !bite;
      mood.zebra.value=ease.to('zebra',stalking || alarmed ? 1 : still ? .15 : .45,2);
      mood.cloud.value=ease.to('cloud',stalking ? 1 : 0,2);
      const pace=ease.to('pace',speed,3);
      ripple.amplitude.value=.02+.05*pace;
      // The waves run faster as it speeds up, on a phase of their own so a change of pace never jumps them.
      ripple.phase.value=wave(time,4+7*pace);
    }
    // Probing: by a rock the octopus reaches out and works its arms into the gaps.
    const reaching=mode==='inspect' || mode==='feed';
    const probe=octopus ? ease.to('probe',mode==='inspect' ? 1 : 0,3) : 0;
    const curl=.18*ease.to('bite',bite?1:0,8)+.18*ease.to('rest',mode==='rest'?1:0,4);
    const reach=ease.to('reach',reaching?1.16:mode==='rest'?.78:1,4);
    for(const {arm,angle,phase} of arms) {
      arm.rotation.y=angle + (.13+.20*speed+.12*probe)*Math.sin(time*(octopus?2.17:3.5)+phase);
      arm.rotation.z=(.064+.13*speed)*Math.cos(time*2.24+phase)+curl-.2*probe*Math.max(0,Math.sin(time*1.3+phase));
      arm.scale.x=reach*(1+.12*probe*Math.sin(time*1.7+phase*2));
    }
  };
}

export function makeMollusc(node, parts, resources, uniforms, id) {
  if (['clam','scallop','mussel','oyster'].includes(id)) return bivalve(node,parts,resources,uniforms,id);
  if (id==='nudibranch') return nudibranch(node,parts,resources,uniforms);
  if (id==='cucumber') return seaCucumber(node,parts,resources,uniforms);
  if (id==='featherStar') return featherStar(node,parts,resources,uniforms);
  if (id==='octopus'||id==='cuttlefish') return cephalopod(node,parts,resources,uniforms,id);
  if (id==='nerite') return nerite(node,parts,resources,uniforms);
  if (id==='conch') return conch(node,parts,resources,uniforms);
  if (id==='cowrie') return cowrie(node,parts,resources,uniforms);
  return turbo(node,parts,resources,uniforms);
}
