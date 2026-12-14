import * as THREE from '../../node_modules/three/build/three.module.js';
import '../shared/habitat-scenery.js';
import { positionDecoration } from './aquarium-decorations.mjs';
import { seededRandom } from './aquarium-materials.mjs';
import { colonyLightMap } from './aquarium-colony-light.mjs';
import { habitatCrater, habitatRidge } from './habitat-ridges.mjs';
import { COVE, coveRise, makeCoveGround, plantCove } from './habitat-cove.mjs';
import { habitatForms, objectModel, plantModel } from './habitat-forms.mjs';

import { plantPaludarium, paludariumChannel, paludariumFloor } from './habitat-paludarium.mjs';
import { CREEK_FLOW_GLSL, creekFlow, creekMotes } from './paludarium-flow.mjs';

import { cascadeWaves, poolMirror } from './paludarium-water.mjs';
import { paludariumPlants } from './paludarium-ecology.mjs';
import { growGarden } from './habitat-garden.mjs';

const catalog = globalThis.LastraHabitatScenery;
const TAU = Math.PI*2;
const PALETTES = {
  terrarium:{soil:'#455237', gravel:'#555038', rock:'#59664e', stripe:'#798367', foliage:'#698647',
    zenith:'#657959',horizon:'#536847',hill:'#455c3c',night:'#172944',mist:'#283348',fog:.019},
  vivarium:{soil:'#535b3d', gravel:'#67583e', rock:'#666954', stripe:'#838865', foliage:'#617b3d',
    zenith:'#578572',horizon:'#b0bd94',hill:'#617d6b',night:'#162e38',mist:'#213c41',fog:.025},
  paludarium:{soil:'#39382e', gravel:'#5a6250', rock:'#474c43', stripe:'#72806a', foliage:'#528335',
    zenith:'#718769',horizon:'#546746',hill:'#354733',night:'#162d46',mist:'#263e49',fog:.022},
  alien:{soil:'#97747f', gravel:'#89718c', rock:'#675977', stripe:'#a28d9b', foliage:'#6d6483',
    zenith:'#655aa3',horizon:'#e6ae9c',hill:'#89758e',night:'#201d43',mist:'#382e50',fog:.021},
  rainforest:{soil:'#414d32', gravel:'#5a5336', rock:'#536457', stripe:'#869470', foliage:'#28633d',
    zenith:'#769d9d',horizon:'#b2c7a6',hill:'#5b8371',night:'#152c38',mist:'#203942',fog:.022},
};

export const HABITAT_WATER_LEVEL=.38;
export { paludariumChannel as habitatChannelZ };

export function groundFunction(id) {
  if(id==='paludarium') return paludariumFloor;
  // The floor bends up in a cove and rises as the back wall: one surface for the animals and the plants.
  return (x,z)=>groundBase(id,x,z)+coveRise(id,x,z);
}

function groundBase(id,x,z) {
    const near=.14*Math.sin(x*.38+z*.31)+.17*Math.cos(z*.57-x*.13)+.061*Math.sin(x*1.63+z*.72);
    const distant=Math.min(3.35,Math.max(0,(-z-10)*.094));
    const slope=.36*Math.sin(.11*x+.15*z)+.27*Math.cos(.20*z-.072*x)+.12*Math.sin(.85*x-.18*z);
    if(id==='terrarium')return -.04+distant+near+slope+.23*Math.sin(z*.41+.60*Math.sin(x*.23))+.029*Math.cos(z*4.8+.8*Math.sin(x*.62));
    if(id==='alien')return .08+distant+near+slope+.28*Math.sin(x*.31-z*.25)+.19*Math.sin(x*.19+2.2*Math.cos(z*.21));
    return .02+distant+near+slope*.58+.12*Math.sin(x*.21)*Math.cos(z*.46);
}

function makeGround(scene, resources, forms, environment, palette, visibleWidth, floorAt, quality) {
  const width=Math.max(68,visibleWidth(-40)*2.65);
  if(COVE[environment]) return makeCoveGround(scene,resources,forms.material('bed'),{id:environment,palette,width,
    quality,groundBase:(x,z)=>groundBase(environment,x,z)});
  const geometry=resources.keep(new THREE.PlaneGeometry(width,83,quality==='eco'?100:170,quality==='eco'?76:125));
  geometry.rotateX(-Math.PI/2).translate(0,0,-25);
  const points=geometry.attributes.position;
  const colors=[], tint=new THREE.Color(),soil=new THREE.Color(palette.soil),edged=new THREE.Color(palette.gravel);
  const creekbed=new THREE.Color('#484a3b'), greenery=new THREE.Color(palette.foliage);
  for(let i=0;i<points.count;i++){
    const x=points.getX(i),z=points.getZ(i),h=floorAt(x,z);
    points.setY(i,h);
    const patch=.5+.5*Math.sin(x*.31-z*.24+Math.cos(z*.32));
    tint.copy(soil).lerp(edged,.18+.37*patch);
    if(environment==='paludarium') tint.lerp(creekbed,1-THREE.MathUtils.smoothstep(h,.06,.65));
    if(environment==='rainforest'||environment==='vivarium') tint.lerp(greenery,.31*THREE.MathUtils.smoothstep(patch,.42,.9));
    colors.push(tint.r,tint.g,tint.b);
  }
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  const material=forms.material('bed');
  material.vertexColors=true;
  const ground=new THREE.Mesh(geometry,material);
  ground.receiveShadow=true;
  scene.add(ground);
}

function atmosphere(scene,resources,uniforms,palette,id) {
  const day={value:.8},twilight={value:0},exposure=uniforms.habitatExposure;
  const color=(key)=>({value:new THREE.Color(palette[key])});
  const material=resources.keep(new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,depthTest:false,
    uniforms:{day,twilight,exposure,zenith:color('zenith'),horizon:color('horizon'),hill:color('hill'),
      nightSky:color('night'),nightMist:color('mist'),...uniforms},
    vertexShader:`
      varying vec3 direction;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        direction=p.xyz-cameraPosition;
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader:`
      varying vec3 direction;
      uniform float day,twilight,exposure;
      uniform vec3 zenith,horizon,hill,nightSky,nightMist;
      float hash(vec2 p){return fract(sin(dot(mod(p,512.),vec2(12.9898,78.233)))*43758.5453);}
      float noise(vec2 p){
        vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
      }
      void main(){
        vec3 dir=normalize(direction);
        float elev=dir.y,angle=atan(dir.x,-dir.z);
        float fade=smoothstep(-.02,.58,elev);
        vec3 base=mix(mix(nightMist,nightSky,fade),mix(horizon,zenith,fade),day);
        base+=vec3(.22,.067,.025)*twilight*(1.-fade);
        vec2 uv=vec2(angle,elev);
        float cloud=noise(uv*vec2(5.,29.))+noise(uv*vec2(16.,65.))*.33;
        base=mix(base, mix(vec3(.12,.15,.22),vec3(.86,.81,.72),day),smoothstep(.76,1.14,cloud)*.22*smoothstep(-.02,.19,elev));
        vec2 star=uv*vec2(180.,182.);
        float stars=step(.987,hash(floor(star)))*(1.-smoothstep(.01,.17,length(fract(star)-.5)));
        base+=vec3(.70,.81,1.)*stars*(1.-day)*smoothstep(.025,.15,elev);
        vec2 sun=uv-vec2(-.62,.075+day*.49),moon=uv-vec2(.43,.218);
        float disc=length(sun);
        base+=vec3(.74,.52,.24)*day*(exp(-disc*19.)*.46+(1.-smoothstep(.023,.026,disc))*.82);
        ${id==='alien' ? `
          vec2 orb=uv-vec2(.51,.182);
          float planet=1.-smoothstep(.060,.062,length(orb));
          float bands=.52+.19*sin(orb.y*211.+orb.x*27.);
          vec3 planetColor=mix(vec3(.47,.35,.55),vec3(.93,.73,.60),bands);
          float shade=clamp(.65-dot(orb,vec2(5.2,3.6)),.21,1.);
          vec2 ring=mat2(.943,.332,-.332,.943)*orb;
          float ringRadius=length(ring*vec2(1.,3.7));
          float rings=smoothstep(.075,.078,ringRadius)*(1.-smoothstep(.100,.103,ringRadius));
          base=mix(base,planetColor*shade*(.45+.50*day),planet);
          base=mix(base,vec3(.71,.64,.76)*(.5+day*.32),rings*(orb.y<-.31*orb.x ? .83 : .80*(1.-planet)));`
          : `float lun=1.-smoothstep(.015,.017,length(moon));
          base=mix(base,vec3(.66,.77,.91),lun*(1.-day)*.85);`}
        gl_FragColor=vec4(base*exposure,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  material.userData.habitatFinish='cloud';
  const sky=new THREE.Mesh(resources.keep(new THREE.SphereGeometry(80,44,21)),material);
  sky.renderOrder=-10;
  sky.frustumCulled=false;
  scene.add(sky);
  const fogDay=new THREE.Color(palette.horizon).lerp(new THREE.Color(palette.hill),.34);
  const fogNight=new THREE.Color(palette.mist);
  scene.fog=new THREE.FogExp2(fogDay,palette.fog*.68);
  return (d,tw,brightness,glow)=>{
    day.value=d; twilight.value=tw; exposure.value=brightness;
    uniforms.habitatGlow.value=glow; uniforms.habitatDay.value=d;
    scene.fog.color.copy(fogNight).lerp(fogDay,d).multiplyScalar(brightness);
  };
}

function creek(scene,resources,uniforms,visibleWidth,floorAt,quality) {
  const reach=Math.max(43,visibleWidth(-18)*1.46);
  const geometry=resources.keep(new THREE.PlaneGeometry(reach*2,1,140,21));
  geometry.rotateX(-Math.PI/2);
  const points=geometry.attributes.position;
  const depth=[];
  for(let i=0;i<points.count;i++){
    const x=points.getX(i),back=paludariumChannel(x)-4.5;
    const z=THREE.MathUtils.lerp(back,7.2,points.getZ(i)+.5);
    depth.push(Math.max(0,HABITAT_WATER_LEVEL-floorAt(x,z)));
    points.setXYZ(i,x,HABITAT_WATER_LEVEL,z);
  }
  geometry.setAttribute('streamDepth',new THREE.Float32BufferAttribute(depth,1));
  const material=resources.keep(new THREE.MeshPhysicalMaterial({
    color:'#97afa8',metalness:0,roughness:.16,transparent:true,depthWrite:false,forceSinglePass:true,
    clearcoat:.15,clearcoatRoughness:.12,side:THREE.DoubleSide,
  }));
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader = cascadeWaves + 'attribute float streamDepth; varying float creekDepth; varying vec2 creekCoord;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        creekCoord=position.xz;
        creekDepth=streamDepth;
        transformed.y+=cascadeWave(creekCoord).x*smoothstep(0.,.28,creekDepth);`);
    const flowing=Boolean(uniforms.creekFlow);
    shader.fragmentShader=cascadeWaves+(flowing?CREEK_FLOW_GLSL:'')+'varying vec2 creekCoord; varying float creekDepth;\nuniform float habitatDay,habitatWaterLevel; uniform vec4 habitatContacts[12]; uniform float habitatContactSize[12]; uniform sampler2D poolMirrorMap; uniform mat4 poolMirrorProjection;\n'+shader.fragmentShader
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        vec2 p=creekCoord;
        float meander=sin(p.x*.61+p.y*.41+habitatTime*.23)+cos(p.x*.29-p.y*.68);
        float slow=sin(dot(p,vec2(1.40,2.77))+habitatTime*.77+meander*1.26);
        float crossWave=sin(dot(p,vec2(-3.64,4.71))-habitatTime*1.23+1.6*slow);
        float ripple=sin(dot(p,vec2(6.32,10.80))+habitatTime*1.65+2.18*crossWave);
        vec2 slope=vec2(.036*slow+.038*crossWave+.018*ripple,.052*slow-.063*crossWave+.030*ripple);
        for(int i=0;i<12;i++) {
          float age=habitatTime-habitatContacts[i].w, size=habitatContactSize[i];
          vec2 offset=p-habitatContacts[i].xz;
          // A heron's step rings wider and stronger than a newt's.
          float r=length(offset),rim=r/sqrt(size)-1.10*age;
          if(age<1.15 && abs(habitatContacts[i].y-.38)<.65)
            slope+=offset/max(.05,r)*.15*min(1.8,size)*sin(18.*rim)*exp(-9.*rim*rim-2.7*age);
        }
        vec2 impact = p - habitatCascade;
        vec3 wave = cascadeWave(p) * smoothstep(0.,.28,creekDepth);
        slope += wave.yz;
        float foam = 0.;
        if(dot(impact,impact)<12.) {
          // Bubbles drift out from the landing zone and break up along the current.
          vec2 wake = impact - vec2(.05,.35);
          float distanceToJet = length(wake*vec2(.90,1.53));
          float eddy = sin(wake.x*7.7 + 1.8*sin(wake.y*6.-habitatTime*2.7));
          float churn = .5+.5*sin(distanceToJet*17.-habitatTime*6.2 + 1.7*eddy);
          float foamMask = 1.-smoothstep(.15,1.25,distanceToJet+.12*eddy);
          foam = fallStrength * foamMask * (.13+.72*churn) * smoothstep(.02,.24,creekDepth);
          slope += fallStrength * foamMask * vec2(.12*eddy,.16*(churn-.5));
        }
        vec3 nWorld=normalize(vec3(-slope.x,1.,-slope.y));
        normal=normalize((viewMatrix*vec4(nWorld,0.)).xyz);
        vec3 eye=normalize(cameraPosition-vec3(p.x,habitatWaterLevel+wave.x,p.y));
        float facing=clamp(dot(nWorld,eye),0.,1.);
        float fresnel=.02+.98*pow(1.-facing,5.);
        float mirrorWeight=cameraPosition.y>habitatWaterLevel ? .64*fresnel*(1.-foam) : 0.;
        float bodyWeight=.016+.034*(1.-exp(-creekDepth*.74))+foam*.72;
        diffuseColor.a=min(.92,mirrorWeight+bodyWeight);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.87,.82),foam);
        roughnessFactor=mix(roughnessFactor,.65,foam);
        ${flowing ? `
        // Faint streaks carried by the current show which way the water runs round stones and roots.
        vec2 current=creekStreaks(p,habitatTime);
        float drift=current.x*smoothstep(.02,.30,creekDepth)*(1.-foam)*clamp(current.y*2.4,.25,1.);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.80,.88,.84),drift*.42);
        diffuseColor.a=min(.92,diffuseColor.a+drift*.14);` : ''}`)
      .replace('#include <opaque_fragment>',`
        vec3 deflection=reflect(-eye,nWorld)-reflect(-eye,vec3(0.,1.,0.));
        vec4 mirrorPoint=poolMirrorProjection*vec4(p.x,habitatWaterLevel+wave.x,p.y,1.);
        mirrorPoint+=poolMirrorProjection*vec4(deflection*2.15,0.);
        vec2 uv=clamp(.5+.5*mirrorPoint.xy/max(.001,mirrorPoint.w),.001,.999);
        vec3 bank=texture2D(poolMirrorMap,uv).rgb;
        outgoingLight=mix(outgoingLight,bank,mirrorWeight/max(.001,mirrorWeight+bodyWeight));
        #include <opaque_fragment>`);
  };
  material.userData.habitatFinish='water';
  const water=new THREE.Mesh(geometry,material);
  water.renderOrder=2;
  scene.add(water);

  // The cut face is part of the water volume, so its meniscus follows the surface
  // when the user orbits the scene. The small depth tint keeps the fish legible.
  const glass=resources.keep(new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms,
    vertexShader:`
      varying vec3 waterPoint;
      void main(){
        waterPoint=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(waterPoint,1.);
      }`,
    fragmentShader:`
      varying vec3 waterPoint;
      uniform float habitatTime,habitatDay,habitatWaterLevel,habitatExposure;
      void main(){
        float wave=.007*sin(waterPoint.x*2.37+habitatTime*.83)+.003*sin(waterPoint.x*5.-habitatTime);
        float depth=habitatWaterLevel-waterPoint.y+wave;
        if(depth<0.) discard;
        float contact=1.-smoothstep(.006,.026,depth);
        float glint=.5+.5*sin(waterPoint.x*1.8+.7*sin(waterPoint.x*.8)+habitatTime*.47);
        vec3 colour=mix(vec3(.016,.095,.086),vec3(.39,.54,.33),contact)*(.15+.85*habitatDay)*habitatExposure;
        gl_FragColor=vec4(colour,.012+.062*smoothstep(0.,3.8,depth)+contact*(.15+.18*glint));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  const front=new THREE.Mesh(resources.keep(new THREE.PlaneGeometry(reach*2,8)),glass);
  front.position.set(0,HABITAT_WATER_LEVEL+.011-4,7.2);
  front.renderOrder=3;
  scene.add(front);
  return poolMirror(resources,uniforms,water,front,quality);
}

function groundShadows(resources,uniforms,width) {
  // Bake contact under thousands of static instances once, including on low-power GPUs.
  const w=512,h=192,data=new Uint8Array(w*h).fill(255),halfWidth=Math.max(18,width(-24)*1.24);
  const zMin=-42,zRange=57,sx=(w-1)/(2*halfWidth),sz=(h-1)/zRange;
  const texture=resources.keep(new THREE.DataTexture(data,w,h,THREE.RedFormat));
  texture.minFilter=texture.magFilter=THREE.LinearFilter;
  uniforms.habitatShadeUV={value:new THREE.Vector4(1/(2*halfWidth),1/zRange,.5,-zMin/zRange)};
  uniforms.habitatShadeMap={value:texture};
  texture.needsUpdate=true;
  return (x,z,rx,rz,strength)=>{
    const cx=(x+halfWidth)*sx,cz=(z-zMin)*sz,radiusX=Math.max(1,rx*sx),radiusZ=Math.max(1,rz*sz);
    for(let j=Math.max(1,Math.floor(cz-radiusZ));j<=Math.min(h-2,cz+radiusZ);j++) {
      for(let i=Math.max(1,Math.floor(cx-radiusX));i<=Math.min(w-2,cx+radiusX);i++){
        const d=((cx-i)/radiusX)**2+((cz-j)/radiusZ)**2;
        if(d<1)data[j*w+i]=Math.min(data[j*w+i],Math.round(255*(1-strength*(1-d)**2)));
      }
    }
  };
}

// `cutouts` is the generator of the foliage cutouts alone: the scenery's own draws are the same with them
// and without them, so trees, rocks and plants stand where the headless audits and tests put them.
function tree(b,palette,rand,height,cutouts) {
  const bark='#604c37';
  const foot=[0,-.17,0],shoulder=[height*(rand()-.5)*.17,height*.61,-.12];
  const mid=[shoulder[0]*.37+.28,height*.31,.11];
  const trunk=height*.047;
  b.line(foot,mid,trunk*1.41,bark,'wood','buttress');
  b.line([mid[0],mid[1]-.12,mid[2]],shoulder,trunk*.93,bark,'wood','limb');
  const crowns=7;
  for(let i=0;i<crowns;i++){
    const a=TAU*i/crowns+rand()*.40,s=height*(.26+rand()*.20),h=height*(.80+rand()*.20);
    const dx=Math.cos(a),dz=Math.sin(a),tip=[shoulder[0]+dx*s,h,shoulder[2]+dz*s];
    const elbow=[shoulder[0]+dx*s*.48,h-.17*height,shoulder[2]+dz*s*.60];
    const fork=[shoulder[0],shoulder[1]*(.77+.22*rand()),shoulder[2]];
    b.line(fork,elbow,trunk*.64,bark,'wood','limb');
    b.line(elbow,tip,trunk*.39,bark,'wood','limb');
    for(let j=0;j<3;j++){
      const leafAngle=a+.8*(j-1),r=height*.115*(j===1?.40:1);
      const leafX=tip[0]+r*Math.cos(leafAngle),leafZ=tip[2]+r*Math.sin(leafAngle);
      const budY=h-rand()*height*.13;
      // The bare leaves' tilts are drawn whether or not a cutout replaces them.
      const tilts=[rand(),rand(),rand(),rand(),rand()];
      if(b.hasFoliage){
        const size=height*(.19+cutouts()*.094);
        b.line(tip,[leafX,budY,leafZ],trunk*.14,bark);
        b.piece('spray','sprig',j===1 ? '#c1c699':'#8daa77',leafX,budY-.36,leafZ,
          size,size*.89,size,.66+a*.048,a+cutouts(),.23*(cutouts()-.5));
      }else tilts.forEach((tilt,k)=>b.piece('heart','leaf',palette.foliage,leafX,budY,leafZ,
        height*.12,height*.18,height*.14,1.03+tilt*.31,a+k*1.21));
    }
    if (i%2===0) {
      const toe=[dx*height*.14,.015,dz*height*.14];
      b.line([0,height*.22,0],toe,trunk*.75,bark,'wood','buttress');
      const mid=[tip[0]-.20,tip[1]-height*.29,tip[2]+.16];
      const end=[mid[0]+.25,mid[1]-height*(.16+.13*rand()),mid[2]+.11];
      b.line(tip,mid,.047,'#697147');
      b.line(mid,end,.033,'#697147');
      for(let l=0;l<4;l++){
        const t=l/4,vx=mid[0]*(1-t)+end[0]*t,vy=mid[1]*(1-t)+end[1]*t,vz=mid[2]*(1-t)+end[2]*t;
        b.piece('heart','leaf',l%2 ? '#658245':'#739252',vx,vy,vz,.28,.36,.33,1.9,l*2.4);
      }
    }
  }
}

function forestBackdrop(scene,forms,id,palette,width,floorAt,random,density) {
  if(!density) return;
  const batch=forms.batch(scene);
  const forest=id==='rainforest';
  const columns=Math.ceil((forest?26:19)*density/100);
  for(let row=0;row<2;row++) for(let i=0;i<columns;i++) {
    const u=(i+.18+.64*random())/columns*2.35-1.17;
    const z=(forest?-26:-19)-row*12-random()*6;
    const x=u*width(z),h=(forest?12:8.6)*(.58+random()*.72);
    batch.at(x,floorAt(x,z)-.1,z,1,random()*TAU);
    const lean=(random()-.5)*h*.19;
    batch.line([0,0,0],[lean,h*.76,0],h*.041,'#625749','wood','limb');
    for(let arm=0;arm<3;arm++) {
      const a=arm*2.4+random()*.44,r=h*(.12+random()*.12);
      const tip=[lean+Math.cos(a)*r,h*(.78+random()*.24),Math.sin(a)*r];
      batch.line([lean*.72,h*.54,0],tip,h*.022,'#625749','wood','limb');
      batch.piece('crown','canopy',palette.foliage,...tip,r*1.52,r*.76,r*1.20,.12,a);
      if(arm===0) batch.line([0,h*.27,0],[Math.cos(a)*h*.13,0,Math.sin(a)*h*.13],h*.024,'#63574a','wood','buttress');
    }
  }
  batch.finish();
}

function gnarledWood(b,rand,side,span,height,cutouts) {
  const bark='#684c34';
  const path=[[0,-.17,.25],[-.34*side,height*.24,-.29],[-.19*span*side,height*.50,-.06],
    [-.42*span*side,height*.58,.33],[-.64*span*side,height*.83,-.18],[-span*side,height,-.64]];
  for(let k=1;k<path.length;k++){
    const r=.70-.096*k;
    b.line(path[k-1],path[k],r,bark,'wood',k===1?'buttress':'limb');
    const a=path[k-1],z=path[k];
    for(let i=0;i<2;i++){
      const t=.28+.38*i,at=a.map((v,j)=>v+(z[j]-v)*t);
      const tip=[at[0]+(rand()-.48)*1.8,at[1]+.22+rand()*.72,at[2]+(rand()-.48)*1.4];
      b.line(at,tip,r*(.25+rand()*.12),bark,'wood','stem');
      if(i===1 && b.hasFoliage)
        b.piece('spray','sprig','#a4bc83',...at,.52,.62,.48,1.08,cutouts()*TAU);
    }
  }
  for(let j=0;j<7;j++){
    const a=TAU*j/7,dx=Math.cos(a),dz=Math.sin(a);
    const tip=[dx*(1.28+rand()*.66),-.08,dz*(1.05+rand()*.53)],knee=[tip[0]*.57,.22+rand()*.37,tip[2]*.74];
    b.line([-.20*side,.72,0],knee,.17,bark,'wood','limb');b.line(knee,tip,.11,bark,'wood','stem');
  }
}

function foregroundGeology(b,id,palette,rng,width,floorAt,density,shade) {
  if(density<=0)return;
  const rows=id==='vivarium'?[[-.85,3.8,1.31],[.67,-4.8,1.48],[.94,4.1,.71],[-.48,-9.6,1.5]]:
    id==='alien'?[[-.91,2.4,1.40],[.72,-5.7,1.57],[.40,-11.2,.89],[.99,5.4,1.0]]:
    [[-.93,4.7,1.50],[.80,-6.1,1.46],[.96,4.0,.90],[-.46,-10.9,.98]];
  const count=Math.ceil(rows.length*Math.min(1,density*1.52));
  for (let i=0;i<count;i++){
    const [across,z,s]=rows[i],x=across*width(z),size=s*(.55+density*.77);
    b.at(x,floorAt(x,z)-.13*size,z,size,rng()*TAU);
    // The scanned boulder takes the stone's own outline, as in the paludarium's strata: as long, a little
    // deeper for its narrower plan, and tilted as little, with its flat top (at about four fifths of the
    // scan's height) where the stone's top is. The ledge an animal walks or waits on then runs where it does
    // in the headless audits, which build without the boulder, within a few centimetres; the wider, flatter
    // boulder dropped one ledge of the vivarium and lowered others by up to 27 cm.
    if(b.hasScan && i<3){
      b.piece('scan','scanned',id==='terrarium'?'#d3a883':id==='alien'?'#b9a2c2':'#a3ae97',0,.08,0,1.36,1.40,1.265,.06,rng()*TAU);
    }else b.piece(id==='terrarium'?'mesa':'stone','stone',palette.rock,0,.24,0,1.36,.97,1.10,.14,rng()*TAU);
    for(let j=0;j<13;j++){
      const a=j*2.39996,r=.67+rng()*1.04,dx=r*Math.cos(a),dz=r*Math.sin(a),s=.11+rng()**2*.46;
      b.piece(s>.34?'slate':'chip','stone',j%3 ? palette.rock:palette.stripe,dx,.12*s,dz,s*1.37,s*.70,s,.33*rng(),a,.22*rng());
    }
    if(id==='alien'){
      for(let j=0;j<12;j++){
        const a=j*2.4,s=.15+rng()*.78,x=.39+Math.cos(a)*rng()*.59,z=.15+Math.sin(a)*rng()*.44;
        b.piece('crystal','gem',j%3?'#7aa7b0':'#b594ae',x,.26+s*.36,z,s*.17,s,s*.22,.19*Math.cos(a),a,.32*Math.sin(a));
      }
    }
    shade(x+.19*size,z-.10*size,size*2.42,size*1.94,.97);
  }
}

function addLandscape(b,id,palette,random,width,floorAt,rocks,plants,quality,shade,cutouts) {
  // The distant canopy or ridgeline establishes the biome across wide and portrait panels.
  const forest=id==='rainforest', vivarium=id==='vivarium';
  const rocky=rocks/100, green=plants/100;
  const mossyRock='#'+new THREE.Color(palette.rock).lerp(new THREE.Color(palette.foliage),.3).getHexString();
  const count=Math.round(2+8*rocky);
  for(let i=0;i<count;i++){
    const z=-17-random()*25;
    const across=i/Math.max(1,count-1)*2.28-1.14+(random()-.5)*.24;
    const x=across*width(z);
    if (!rocky) break;
    b.at(x,floorAt(x,z)-.13,z,(.70+rocky*.55)*(.81+random()*.83),random()*TAU);
    shade(x+.4,z-.15,3.8,2.1,.96);
    if(id==='terrarium'){
      const h=.63+random()**2*2.7,r=1.24+random()*4.1;
      b.piece('mesa','stone',palette.rock,0,h*.30,0,r,h,r*.58,.13,random()*TAU,.08);
      b.piece('slate','stone',palette.stripe,r*.55,h*.09,-.45,r*.90,h*.45,r*.75,.04,-.19,.18);
    }else if(id==='alien'){
      for(let j=0;j<3;j++){
        const h=.84+random()**1.25*4, radius=.62+random()*.85;
        b.piece('chimney','stone',j===1?palette.stripe:palette.rock,j*radius*.82,h*.53,random()*.85,radius,h*.79,radius,.16-random()*.26,random()*2,.2-random()*.48);
      }
    }else{
      // Far boulders, out of the animals' reach, are worn round: in the vivarium a mossy one sunk into the
      // slope with a smaller one leaning on it, never a disc on a dome.
      const r=1.26+random()*1.8;
      if(vivarium){
        b.piece('boulder','stone',mossyRock,0,.1,0,r*1.25,r*1.05,r*1.05,.2,random()*TAU);
        b.piece('boulder','stone',palette.rock,r*.85,-.05,r*.35,r*.62,r*.55,r*.6,.3,random());
      }else b.piece('boulder','stone',palette.rock,0,.4,0,r*1.50,r*.62,r,.2,random()*TAU);
    }
  }
  if(vivarium && (rocky || green)){
    // Isolated outcrops flank the forest hollow. Leave sight lines between them to the distant undergrowth.
    const outcrops=[-.96,-.77,-.49,-.40,-.12,.28,.59,.68,.94,1.08];
    for(let i=0;i<outcrops.length;i++){
      const z=-17-random()*8,across=outcrops[i],x=across*width(z);
      const h=.29+Math.abs(across)*.62+random()*.65;
      const breadth=1.13+1.12*Math.abs(across)+h*.35;
      b.at(x,floorAt(x,z)-.13*h,z,1,random()*2-.95);
      // Boulders about as tall as they are wide, with a smaller stone at their foot, not stacked slabs.
      const tall=Math.max(h*.68,breadth*.5);
      if(rocky){
        const slope=random()*.33;
        b.piece('boulder','stone',i%2 ? mossyRock : palette.rock,0,h*.17,0,breadth,tall,Math.max(1.18,breadth*.6),.12,.02,slope);
        b.piece('boulder','stone',palette.stripe,breadth*.76,h*.06,.34,breadth*.42,breadth*.34,.7,.22,.71,-.23);
      }
      if(green && i%3!==0){
        b.at(x,floorAt(x,z)+(rocky ? h*.17+tall*.88:.07),z+.14,1.22+random(),random()*TAU);
        plantModel(b,catalog.vivarium.plantModels.buttonFern,random);
      }
    }
    if(green){
      for(const sign of [-1,1]){
        const z=sign<0 ? -3.1:-7,x=sign*width(z)*.86;
        b.at(x,floorAt(x,z),z,1,0);
        gnarledWood(b,random,sign,sign<0 ? 4.93:3.85,sign<0 ? 3.97:2.86,cutouts);
        shade(x,z,2.4,1.4,.95);
      }
    }
  }
  if(forest && green){
    const count=Math.ceil(23*(.28+green*.81));
    for(let i=0;i<count;i++){
      const row=i%2,z=-11-row*11-random()*8;
      const x=((Math.floor(i/2)+random()*.86)/(count*.5)*2.45-1.20)*width(z);
      b.at(x,floorAt(x,z),z,1,random()*TAU);
      tree(b,palette,random,6.4*(.91+random()*.87),cutouts);
      shade(x,z,2.05,1.55,.91);
      shade(x+2.25,z-1.2,4.5,2.3,.51);
    }
    for(const sign of [-1,1]){
      const z=sign<0 ? -1.5 : -6.6,x=width(z)*sign*.94;
      b.at(x,floorAt(x,z),z,1,random()*TAU);
      tree(b,palette,random,8.5,cutouts);
      // Exposed limbs below the leafy crown. Each section has its own
      // landing space, so a pair can share a bough without overlapping.
      b.at(x,floorAt(x,z),z);
      const base=sign<0 ? 3.25 : 4.65;
      const start=sign<0 ? 2.65 : 7.65;
      const fork=[-sign*start,base+.14,-.2], tip=[-sign*(start+2.45),base+.33,.12];
      b.line([0,base-.5,0],fork,.22,'#604c37','wood','limb');
      b.line(fork,tip,.176,'#604c37','wood','limb');
      const twig=[-sign*(start+4.8),base+.61,.48];
      b.line(tip,twig,.148,'#68533b','wood','limb');
      b.line(twig,[-sign*(start+7.03),base+.96,.22],.121,'#71593c','wood','limb');
      shade(x+1.65,z-.92,4.8,2.7,.86);
    }
  }
  if(!rocky)return;
  foregroundGeology(b,id,palette,random,width,floorAt,rocky,shade);
  const boulders=Math.ceil(14*rocky);
  for(let i=0;i<boulders;i++){
    const z=-13+random()*19,x=(random()*2-1)*width(z)*1.08,s=.27+random()*.67;
    b.at(x,floorAt(x,z)-.11,z,s,random()*TAU);
    objectModel(b,{form:'talus',color:palette.rock,accent:palette.stripe},random);
    shade(x+.1*s,z-.10*s,s*1.9,s*1.4,.96);
  }
  const litter=Math.round((quality==='eco'?110:quality==='high'?310:200)*rocky);
  for(let i=0;i<litter;i++){
    const z=-14+random()*25.2,x=(random()*2-1)*width(z)*1.10,s=.042+random()*.13;
    b.at(x,floorAt(x,z)+.014,z,s,random()*TAU);
    if((forest||vivarium) && i%3!==0)
      b.piece('broad','leaf',i%3 ? '#967448':'#a48b56',0,.08,0,1.8,1.8,.85,1.4,random()*TAU);
    else b.piece('chip','stone',i%2?palette.gravel:palette.stripe,0,0,0,1,.41,.83,random()*.22,random());
  }
}

function vegetation(b,{environment:id,plant,plantDensity,quality},random,width,floorAt,shade,groundLight,cutouts) {
  const models=catalog[id].plantModels;
  const keys=Object.hasOwn(models,plant) ? [plant] : Object.keys(models);
  const groups=Math.round(plantDensity*(quality==='eco' ? .61:quality==='high' ? 1.18:.91)*(id==='rainforest' ? 1.27 : 1));
  for(let i=0;i<groups;i++){
    const key=keys[i%keys.length],model=models[key],front=i%5===0;
    const z=front ? .8+random()*6.0 : -14+random()*16;
    const x=front ? (i%2 ? -1:1)*(.46+random()*.58)*width(z) : (random()*2-1)*width(z)*1.10;
    const size=model.size*(.58+random()*.74)*(front ? .89:1);
    b.at(x,floorAt(x,z),z,size,random()*TAU,key);
    plantModel(b,model,random);
    if(groundLight && key==='lantern') groundLight.add(x,z,size*2.7,.65,[1,.43,.13],floorAt(x,z)+size*1.12);
    shade(x+.06*size,z-.14*size,size*1.04,size*.74,.80);
  }
  if(plant==='mixed' && groups && (id==='terrarium' || id==='vivarium') && b.hasFoliage) {
    // Communities of cutouts are placed by their own generator, so the carpet after them is the same
    // with and without the foliage maps.
    const communities=Math.ceil(groups*.57);
    for(let i=0;i<communities;i++){
      const z=-13+cutouts()*21,x=(cutouts()*2-1)*width(z)*1.12;
      const size=(id==='terrarium'?.42:.57)+cutouts()**1.4*(id==='vivarium'?1.26:.96);
      b.at(x,floorAt(x,z)-.024,z,size,cutouts()*TAU);
      b.bend(id==='terrarium' ? .14 : .22);
      const count=id==='vivarium' ? 4:2;
      for(let j=0;j<count;j++){
        const a=j*2.39+cutouts()*.38,r=j*.18,s=.67+cutouts()*.37;
        const tone=id==='terrarium'?'#d6c6a9':'#b4ce8d';
        b.piece('spray','sprig',tone,r*Math.cos(a),.018,r*Math.sin(a),s,s*(id==='terrarium'?.84:.99),s,.22+cutouts()*.51,a);
      }
      shade(x,z,size*1.23,size*.84,.84);
    }
  }
  if(plant!=='mixed' || !groups || !['vivarium','rainforest'].includes(id))return;
  const rainforest=id==='rainforest', vivarium=id==='vivarium';
  const carpet=Math.round(groups*(rainforest ? .78 : .80));
  for(let i=0;i<carpet;i++){
    const z=-11+random()*19,x=(random()*2-1)*width(z)*1.12;
    const size=.40+random()*.62, y=floorAt(x,z);
    b.at(x,y-.025,z,size,random()*TAU);
    if(vivarium) {
      for(let j=0;j<5;j++){
        const a=j*2.4,r=Math.sqrt(j)*.42;
        b.piece('crown','canopy',j%3 ? '#597537':'#779448',r*Math.cos(a),.088,r*Math.sin(a),.68,.22,.59,.09,a);
      }
      if(i%4===0)plantModel(b,models.buttonFern,random);
    }else if(rainforest && i%4===0)plantModel(b,models.treeFern,random);
    else {
      const shape=rainforest ? 'heart':'blade';
      b.bend(rainforest ? .20 : .31);
      for(let j=0;j<(rainforest ? 7:12);j++){
        const a=j*2.4,length=.32+random()*.47;
        b.piece(shape,'leaf',j%3 ? '#527839':'#7b964a',Math.cos(a)*.24,.05,Math.sin(a)*.24,length,length,length,.83+random()*.33,a);
      }
    }
    shade(x+.04,z,size*1.22,size*.94,.84);
  }
  if(rainforest){
    // Broad leaves and low palms frame the view below the tall emergent crowns.
    const banks=Math.ceil(plantDensity/8);
    for(let i=0;i<banks;i++){
      const z=1+random()*6,x=(i%2 ? -1:1)*width(z)*(.81+.24*random());
      const size=1.65+random()*1.23;
      b.at(x,floorAt(x,z),z,size,random()*TAU);
      plantModel(b,i%3===0 ? models.fanPalm : i%3===1 ? models.treeFern : models.banana,random);
      shade(x,z,2.4,1.8,.91);
    }
  }
}

function skyParticles(scene,resources,uniforms,id,width,random,quality) {
  const count=quality==='eco' ? 45 : quality==='high' ? 120:78;
  const positions=[],seeds=[],isFirefly=['rainforest','paludarium','vivarium','alien'].includes(id);
  for(let i=0;i<count;i++){
    const z=-17+random()*23;
    positions.push((random()*2-1)*width(z),.51+random()*5.4,z);
    seeds.push(random()*TAU);
  }
  const geo=resources.keep(new THREE.BufferGeometry());
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('phase',new THREE.Float32BufferAttribute(seeds,1));
  const mat=resources.keep(new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,uniforms,
    vertexShader:`attribute float phase; varying float flicker; uniform float habitatTime,habitatGlow,habitatNeon;
      void main(){vec3 p=position;
        p.x+=.26*sin(habitatTime*.19+phase);p.y+=.13*cos(habitatTime*.35+phase*1.4);
        vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
        flicker=(.3+.7*pow(.5+.5*cos(habitatTime*1.1+phase),3.))*(.030+habitatGlow*${isFirefly?'1.':'0.49'}*(1.+1.4*habitatNeon));
        gl_PointSize=clamp((39.+habitatGlow*(16.+30.*habitatNeon))/max(2.,-mv.z),1.,5.+3.*habitatNeon*habitatGlow);
      }`,
    fragmentShader:`varying float flicker;
      void main(){float a=1.-smoothstep(.04,.5,length(gl_PointCoord-.5));
      gl_FragColor=vec4(${id==='alien'?'vec3(.42,.93,.95)':id==='terrarium'?'vec3(.96,.75,.49)':'vec3(.81,1.,.51)'},a*flicker);}
    `,
  }));
  scene.add(new THREE.Points(geo,mat));
}

const NIGHT_COLORS={aquarium:'#8bb9af',terrarium:'#a6c7a0',vivarium:'#92eab7',paludarium:'#7ddcde',alien:'#b88dff',rainforest:'#87efa5'};
// Vivid night glow, as in the aquarium: two neon hues for each world, blended across the scenery.
const NEON_COLORS={aquarium:['#04dc9c','#0966ff'],terrarium:['#17f0b6','#ffa336'],vivarium:['#2cff8c','#2a9bff'],
  paludarium:['#16e6dc','#7dff4a'],alien:['#b24dff','#1fe0ff'],rainforest:['#6dff3d','#18c9ff']};
const newUniforms=(environment)=>({habitatTime:{value:0},habitatExposure:{value:1},habitatGlow:{value:0},habitatDay:{value:1},
  habitatContacts:{value:Array.from({length:12},()=>new THREE.Vector4(0,0,0,-10))},
  // The size of the animal behind each contact, so its mark on plants, water and furniture is in proportion.
  habitatContactSize:{value:Array.from({length:12},()=>1)},
  habitatWind:{value:({aquarium:.64,terrarium:.54,vivarium:.44,paludarium:.88,alien:.70,rainforest:.80})[environment]},
  habitatWaterLevel:{value:environment==='paludarium'?HABITAT_WATER_LEVEL:-50},
  habitatCanopy:{value:environment==='rainforest' ? .88 : environment==='vivarium' ? .68 : environment==='paludarium' ? .68 : 0},
  habitatFluorescence:{value:new THREE.Color(NIGHT_COLORS[environment])},habitatRain:{value:0},
  // 1 for vivid neon on leaves, rock, wood and soil; 0 with realistic light, where only living lights glow.
  habitatNeon:{value:1},habitatRealism:{value:0},
  habitatNeonA:{value:new THREE.Color(NEON_COLORS[environment][0])},habitatNeonB:{value:new THREE.Color(NEON_COLORS[environment][1])},
  // The alien flora is alive in its own way: signals climb its stems, rims breathe and blades open and close.
  ...(environment==='alien' ? {habitatAlien:{value:1}} : {})});

export function aquariumGarden(scene,resources,settings,width,floor,waterline,clock) {
  const uniforms=newUniforms('aquarium');
  uniforms.habitatTime=clock.tankTime;
  uniforms.habitatDay=clock.tankLight;
  uniforms.habitatGlow=clock.tankNight;
  if(clock.tankNeon) uniforms.habitatNeon=clock.tankNeon;
  const forms=habitatForms(resources,uniforms,{});
  const b=forms.batch(scene);
  growGarden(b,settings,width,floor,seededRandom(settings.seed^67215),waterline);
  b.finish();
  return maps=>forms.setTextures({rock:maps.rock});
}

export function makeScenerySpecimen(resources,{environment,type,id,seed=1,textures={}}) {
  const group=new THREE.Group(), forms=habitatForms(resources,newUniforms(environment),textures), parts=forms.batch(group);
  const data=catalog[environment],model=(type==='plant'?data.plantModels:data.objectModels)[id];
  if (model) {
    parts.at(0,0,0,model.size);
    (type==='plant'?plantModel:objectModel)(parts,model,seededRandom(seed));
    parts.finish();
  }
  return group;
}

// Whether the leaves of the generated vegetation lie across a line: a bird sitting inside a crown of
// leaves or behind tall understory is hidden from the panel although no trunk is in the way. The leaves
// (and, with the foliage maps, the leafy sprays of the crowns) are not solid, so the animals' own
// clearance never sees them. Each leaf is tested by a sphere round it and only the few the line comes
// near by their triangles, from both sides. A spray counts with its full leafy geometry even while the
// maps are off or still loading, so a perch chosen then is not hidden once they are on.
function foliageScreen(meshes) {
  let leaves=null;
  const ray=new THREE.Raycaster(), probe=new THREE.Mesh(), hits=[], matrix=new THREE.Matrix4(), point=new THREE.Vector3();
  const sides=new THREE.MeshBasicMaterial({side:THREE.DoubleSide}), bounds=new Map();
  const bound=(geometry)=>{
    if(!bounds.has(geometry)) {
      if(!geometry.boundingSphere) geometry.computeBoundingSphere();
      bounds.set(geometry,geometry.boundingSphere.center.length()+geometry.boundingSphere.radius);
    }
    return bounds.get(geometry);
  };
  return (from,to)=>{
    if(!leaves) {
      leaves=[];
      for(const mesh of meshes) {
        mesh.updateWorldMatrix(true,false);
        for(let i=0;i<mesh.count;i++) {
          mesh.getMatrixAt(i,matrix); matrix.premultiply(mesh.matrixWorld);
          point.setFromMatrixPosition(matrix);
          leaves.push({mesh,matrix:matrix.clone(),x:point.x,y:point.y,z:point.z,scale:matrix.getMaxScaleOnAxis()});
        }
      }
    }
    point.subVectors(to,from);
    const length=point.length();
    if(length<1e-6) return false;
    point.divideScalar(length);
    ray.set(from,point); ray.far=length;
    for(const leaf of leaves) {
      const geometry=leaf.mesh.userData.screen ?? leaf.mesh.geometry, r=bound(geometry)*leaf.scale;
      const t=THREE.MathUtils.clamp((leaf.x-from.x)*point.x+(leaf.y-from.y)*point.y+(leaf.z-from.z)*point.z,0,length);
      const dx=from.x+point.x*t-leaf.x, dy=from.y+point.y*t-leaf.y, dz=from.z+point.z*t-leaf.z;
      if(dx*dx+dy*dy+dz*dz>r*r) continue;
      probe.geometry=geometry; probe.material=sides; probe.matrixWorld.copy(leaf.matrix);
      hits.length=0; probe.raycast(ray,hits);
      if(hits.length) return true;
    }
    return false;
  };
}

export function makeHabitatScenery(scene,resources,options,visibleWidth) {
  const {environment,decorations,quality,seed,plantDensity,rockDensity,textures={}}=options;
  const palette=PALETTES[environment],data=catalog[environment];
  const floorAt=groundFunction(environment);
  const staticObstacles=[];
  const uniforms=newUniforms(environment);
  if(environment==='paludarium') uniforms.habitatMoss={value:plantDensity/100};
  const groundLight=environment==='alien' ? colonyLightMap(resources,uniforms,{
    left:-visibleWidth(-16)*1.3,right:visibleWidth(-16)*1.3,back:-23,front:12}) : null;
  const glowSources=[];
  // Every plant is registered, so animals visit plants and bend the ones they actually touch.
  const plants=!options.plantsOnly ? paludariumPlants() : null;
  const forms=habitatForms(resources,uniforms,textures,options.referenceMaterials),parts=forms.batch(scene,staticObstacles,glowSources,plants);
  const shade=groundShadows(resources,uniforms,visibleWidth);
  const light=atmosphere(scene,resources,uniforms,palette,environment);
  makeGround(scene,resources,forms,environment,palette,visibleWidth,floorAt,quality);
  const ridgeRandom=seededRandom(seed^49157);
  if(options.ridges!==false && rockDensity && environment==='alien') {
    const density=.46+.54*rockDensity/100;
    for(const [z,h,depth,gap] of [[-49,15,8,-.25],[-31,9,6,.17]]) {
      habitatRidge(scene,resources,{width:visibleWidth(z)*1.5,z,height:h*density,depth,lift:COVE.alien.height,
        opening:gap+.10*ridgeRandom(),color:palette.rock,accent:palette.stripe,random:ridgeRandom,quality});
    }
    // An impact crater behind the animals' floor, its far inner wall catching the light.
    const z=-28-3*ridgeRandom(), side=ridgeRandom()<.5 ? -1 : 1;
    habitatCrater(scene,resources,{x:side*(.22+.2*ridgeRandom())*visibleWidth(z),z,radius:5.6+1.4*ridgeRandom(),
      height:(1.2+.5*ridgeRandom())*density,floorAt,color:palette.rock,accent:palette.stripe,random:ridgeRandom,quality});
  }
  if(environment==='rainforest' && !options.referenceMaterials) {
    // Rain-washed leaves of the forest are glossier than the matte litter under them.
    forms.material('leaf').roughness=.34;
  }
  if(environment==='alien' && !options.referenceMaterials) {
    // Basalt has a broad, weak sheen; obsidian a narrow, bright one.
    forms.material('stone').roughness=.62;
    forms.material('scanned').roughness=.66;
    forms.material('obsidian').roughness=.12;
  }
  let reflectPool, flow, bank;
  if(environment==='paludarium') {
    const reach=Math.max(43,visibleWidth(-18)*1.46);
    flow=creekFlow(uniforms,{left:-reach,right:reach,back:-6.4,front:7.2,level:HABITAT_WATER_LEVEL});
    reflectPool=creek(scene,resources,uniforms,visibleWidth,floorAt,quality);
    creekMotes(scene,resources,uniforms,{left:-reach,right:reach,back:-6.4,front:7.2,level:HABITAT_WATER_LEVEL,floorAt,quality,random:seededRandom(seed^61519)});
    bank=plantPaludarium(parts,options,data.plantModels,seededRandom(seed^7169),visibleWidth,shade,
      {scene,resources,uniforms,material:forms.material('wood'),obstacles:staticObstacles});
  } else if(environment==='terrarium') {
    // Edge-on glass catches a narrow highlight along the two front seams.
    parts.at(0,0,5);
    for(const side of [-1,1]) {
      parts.piece('block','stone','#35413d',side*visibleWidth(5)*.995,4,0,.052,13,.08);
      parts.piece('block','stone','#b2c8ae',side*visibleWidth(5)*.995-.024,4,.048,.009,13,.008);
    }
  } else {
    if(['vivarium','rainforest'].includes(environment))
      forestBackdrop(scene,forms,environment,palette,visibleWidth,floorAt,ridgeRandom,plantDensity);
    addLandscape(parts,environment,palette,seededRandom(seed^7169),visibleWidth,floorAt,rockDensity,plantDensity,quality,shade,
      seededRandom(seed^40693));
    vegetation(parts,options,seededRandom(seed^12653),visibleWidth,floorAt,shade,groundLight,seededRandom(seed^52361));
  }
  plantCove(scene,forms,parts,{id:environment,models:data.plantModels,plantDensity,rockDensity,width:visibleWidth,
    floorAt,shade,seed,groundBase:(x,z)=>groundBase(environment,x,z)});
  const selected=data.plantModels[options.plant];
  growGarden(parts,options,visibleWidth,floorAt,seededRandom(seed^67215),HABITAT_WATER_LEVEL,selected && ((x,y,z,size,rng)=>{
    if(environment==='paludarium' && ['lotus','lily'].includes(selected.form)) y=HABITAT_WATER_LEVEL+.017;
    parts.at(x,y,z,size*selected.size,rng()*TAU,environment==='terrarium'?options.plant:undefined);
    plantModel(parts,selected,rng);
  }));
  parts.finish();
  const shadowTexture=uniforms.habitatShadeMap.value;
  const staticShade=shadowTexture.image.data.slice();
  const nodes=decorations.map((item,index)=>{
    const node=new THREE.Group(),batch=forms.batch(node,null,item.type==='fault'?null:glowSources),model=data.objectModels[item.type];
    node.name=item.type;
    batch.at(0,0,0,model.size);
    objectModel(batch,model,seededRandom(seed^((index+1)*1933)));
    batch.finish();
    if(environment==='alien' && item.type==='fault') {
      for(const surface of node.children) surface.material=forms.material('obsidian');
    }
    positionDecoration(node,item,floorAt,visibleWidth(0));
    scene.add(node);
    return node;
  });
  function shadeDecorations(moved) {
    for(const source of glowSources) {
      if(moved && source.parent!==moved) continue;
      source.parent.localToWorld(source.position.copy(source.anchor));
      source.radius=source.localRadius*source.parent.scale.x;
      source.power=source.localPower*source.parent.scale.x**2;
    }
    if(staticShade) shadowTexture.image.data.set(staticShade);
    for(const node of nodes) {
      const radius=node.scale.x*data.objectModels[node.name].size;
      shade(node.position.x+.15*radius,node.position.z-.08*radius,1.85*radius,1.14*radius,.92);
    }
    shadowTexture.needsUpdate=true;
    flow?.bake(staticObstacles,nodes);
    groundLight?.bake(nodes.filter(node=>node.name==='ionGeode' || node.name==='crystalField').map(node=>({
      x:node.position.x,y:node.position.y+.95*node.scale.x,z:node.position.z,radius:3.1*node.scale.x,strength:.94,colour:[.24,.82,1]})));
  }
  shadeDecorations();
  if(!options.plantsOnly) skyParticles(scene,resources,uniforms,environment,visibleWidth,seededRandom(seed^29731),quality);
  function setTextures(maps) {
    forms.setTextures(maps);
  }
  setTextures(textures);
  // `size` is the animal's scale: 1 for a typical resident, less for an insect, more for a tapir or a heron.
  function contact(x,y,z,size=1) {
    const now=uniforms.habitatTime.value, contacts=uniforms.habitatContacts.value;
    // Let each response settle. Overwriting an active impulse makes fronds snap back.
    // Keep room for both surface wakes and submerged foliage in a crowded pool.
    const pool=environment==='paludarium';
    const surface=pool && Math.abs(y-HABITAT_WATER_LEVEL)<.20;
    const index=contacts.findIndex((p,i)=>(!pool || (surface ? i<3 : i>=3)) && now-p.w>1.15);
    if(index<0) return;
    contacts[index].set(x,y,z,now);
    uniforms.habitatContactSize.value[index]=THREE.MathUtils.clamp(Number.isFinite(size) ? size : 1,.35,2.4);
  }
  // The broad red bracts of the heliconias hide a bird as well as leaves do.
  // The openings in the paludarium's line of stones, where the animals of the bank come down to the ground.
  const ecology=plants && {plants,fords:bank?.fords ?? [],logs:bank?.logs ?? [],reeds:bank?.reeds ?? [],horsetail:bank?.horsetail ?? [],
    stalks:bank?.stalks ?? [],pads:bank?.pads ?? [],
    cascade:rockDensity && environment==='paludarium' ? uniforms.habitatCascade?.value ?? null : null,
    screened:foliageScreen(scene.children.filter(mesh=>mesh.isInstancedMesh && /\/(leaf|sprig|bract)$/.test(mesh.name)))};
  const calmWind=uniforms.habitatWind.value;
  // A shower wets leaves, wood, stone and soil and blows the plants about a little more.
  function setRain(level, wet=level) {
    uniforms.habitatRain.value=wet;
    uniforms.habitatWind.value=calmWind*(1+.6*level);
  }
  function setLightStyle(style) {
    const realistic=style==='realistic';
    uniforms.habitatNeon.value=realistic ? 0 : 1;
    uniforms.habitatRealism.value=realistic ? 1 : 0;
  }
  setLightStyle(options.lightStyle);
  return {floorAt,ecology,reflectPool,clock:uniforms.habitatTime,nodes,staticObstacles,glowSources,light,shadeDecorations,setTextures,contact,setRain,
    setLightStyle,neonColours:NEON_COLORS[environment],update(elapsed){uniforms.habitatTime.value=elapsed;}};
}
