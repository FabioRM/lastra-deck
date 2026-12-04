import * as THREE from '../../node_modules/three/build/three.module.js';
import '../shared/habitat-scenery.js';
import { positionDecoration } from './aquarium-decorations.mjs';
import { seededRandom } from './aquarium-materials.mjs';
import { colonyLightMap } from './aquarium-colony-light.mjs';
import { habitatRidge } from './habitat-ridges.mjs';
import { habitatForms, objectModel, plantModel } from './habitat-forms.mjs';

const catalog = globalThis.LastraHabitatScenery;
const TAU = Math.PI*2;
const PALETTES = {
  terrarium:{soil:'#c79260', gravel:'#987956', rock:'#ac7656', stripe:'#ce936a', foliage:'#767e54',
    zenith:'#679dc0',horizon:'#e3c69d',hill:'#ad8669',night:'#172944',mist:'#283348',fog:.019},
  vivarium:{soil:'#535b3d', gravel:'#67583e', rock:'#666954', stripe:'#838865', foliage:'#617b3d',
    zenith:'#578572',horizon:'#b0bd94',hill:'#617d6b',night:'#162e38',mist:'#213c41',fog:.029},
  paludarium:{soil:'#837146', gravel:'#89765b', rock:'#6d7261', stripe:'#a3a383', foliage:'#546f47',
    zenith:'#68a6b0',horizon:'#c5d5bb',hill:'#809988',night:'#162d46',mist:'#263e49',fog:.022},
  alien:{soil:'#97747f', gravel:'#89718c', rock:'#675977', stripe:'#a28d9b', foliage:'#6d6483',
    zenith:'#655aa3',horizon:'#e6ae9c',hill:'#89758e',night:'#201d43',mist:'#382e50',fog:.021},
  rainforest:{soil:'#414d32', gravel:'#5a5336', rock:'#536457', stripe:'#869470', foliage:'#28633d',
    zenith:'#769d9d',horizon:'#b2c7a6',hill:'#5b8371',night:'#152c38',mist:'#203942',fog:.022},
};

export const HABITAT_WATER_LEVEL=.38;
export function habitatChannelZ(x) {
  return .10+2.55*Math.sin(x*.13)+1.2*Math.sin(x*.24+.65);
}

export function groundFunction(id) {
  return (x,z)=>{
    const near=.14*Math.sin(x*.38+z*.31)+.17*Math.cos(z*.57-x*.13)+.061*Math.sin(x*1.63+z*.72);
    const distant=Math.min(3.35,Math.max(0,(-z-10)*.094));
    const slope=.36*Math.sin(.11*x+.15*z)+.27*Math.cos(.20*z-.072*x)+.12*Math.sin(.85*x-.18*z);
    if(id==='paludarium') {
      const bank=THREE.MathUtils.smoothstep(Math.abs(z-habitatChannelZ(x)),2.35,4.52);
      return -.84+1.72*bank+near*(.42+.58*bank)+distant;
    }
    if(id==='terrarium')return -.04+distant+near+slope+.23*Math.sin(z*.41+.60*Math.sin(x*.23))+.029*Math.cos(z*4.8+.8*Math.sin(x*.62));
    if(id==='alien')return .08+distant+near+slope+.28*Math.sin(x*.31-z*.25)+.19*Math.sin(x*.19+2.2*Math.cos(z*.21));
    return .02+distant+near+slope*.58+.12*Math.sin(x*.21)*Math.cos(z*.46);
  };
}

function makeGround(scene, resources, forms, environment, palette, visibleWidth, floorAt, quality) {
  const width=Math.max(68,visibleWidth(-40)*2.65);
  const geometry=resources.keep(new THREE.PlaneGeometry(width,83,quality==='eco'?100:170,quality==='eco'?76:125));
  geometry.rotateX(-Math.PI/2).translate(0,0,-25);
  const points=geometry.attributes.position;
  const colors=[], tint=new THREE.Color(),soil=new THREE.Color(palette.soil),edged=new THREE.Color(palette.gravel);
  const creekbed=new THREE.Color('#746e54'), greenery=new THREE.Color(palette.foliage);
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
  const day={value:.8},twilight={value:0},exposure={value:1};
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

function creek(scene,resources,uniforms,visibleWidth,floorAt) {
  const reach=Math.max(43,visibleWidth(-18)*1.46);
  const geometry=resources.keep(new THREE.PlaneGeometry(reach*2,11.3,140,21));
  geometry.rotateX(-Math.PI/2);
  const points=geometry.attributes.position;
  const depth=[];
  for(let i=0;i<points.count;i++){
    const x=points.getX(i),z=points.getZ(i)+habitatChannelZ(x);
    depth.push(Math.max(0,HABITAT_WATER_LEVEL-floorAt(x,z)));
    points.setXYZ(i,x,HABITAT_WATER_LEVEL,z);
  }
  geometry.setAttribute('streamDepth',new THREE.Float32BufferAttribute(depth,1));
  const material=resources.keep(new THREE.MeshPhysicalMaterial({
    color:'#245b54',metalness:0,roughness:.36,transparent:true,opacity:.55,depthWrite:false,
    clearcoat:.23,clearcoatRoughness:.24,side:THREE.DoubleSide,
  }));
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader='attribute float streamDepth; varying float creekDepth; varying vec2 creekCoord;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ncreekCoord=position.xz;creekDepth=streamDepth;');
    shader.fragmentShader='varying vec2 creekCoord; varying float creekDepth;\nuniform float habitatTime,habitatDay; uniform vec4 habitatContacts[6];\n'+shader.fragmentShader
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        vec2 p=creekCoord;
        float meander=sin(p.x*.61+p.y*.41+habitatTime*.23)+cos(p.x*.29-p.y*.68);
        float slow=sin(dot(p,vec2(1.40,2.77))+habitatTime*.77+meander*1.26);
        float crossWave=sin(dot(p,vec2(-3.64,4.71))-habitatTime*1.23+1.6*slow);
        float ripple=sin(dot(p,vec2(6.32,10.80))+habitatTime*1.65+2.18*crossWave);
        vec2 slope=vec2(.036*slow+.038*crossWave+.018*ripple,.052*slow-.063*crossWave+.030*ripple);
        for(int i=0;i<6;i++) {
          float age=habitatTime-habitatContacts[i].w;
          vec2 offset=p-habitatContacts[i].xz;
          float r=length(offset),rim=r-1.10*age;
          if(age<1.15 && abs(habitatContacts[i].y-.38)<.65)
            slope+=offset/max(.05,r)*.15*sin(18.*rim)*exp(-9.*rim*rim-2.7*age);
        }
        vec3 nWorld=normalize(vec3(-slope.x,1.,-slope.y));
        normal=normalize((viewMatrix*vec4(nWorld,0.)).xyz);
        vec3 eye=normalize(cameraPosition-vec3(p.x,.38,p.y));
        float fresnel=.026+.79*pow(1.-clamp(dot(nWorld,eye),0.,1.),4.5);
        float column=1.-exp(-creekDepth*1.63);
        diffuseColor.a=clamp(.065+.35*column+.46*fresnel,.05,.80);
        diffuseColor.rgb*=mix(vec3(1.31,1.08,.82),vec3(.50,.83,.94),column);`)
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        vec3 reflected=reflect(-eye,nWorld);
        vec3 env=mix(vec3(.15,.24,.21),vec3(.39,.60,.69),smoothstep(-.04,.60,reflected.y));
        float elevation=.075+.49*habitatDay;
        float reach=sqrt(1.-elevation*elevation);
        vec3 sunDirection=vec3(reach*sin(-.62),elevation,-reach*cos(-.62));
        float sunlight=smoothstep(.973,.998,dot(reflected,sunDirection));
        totalEmissiveRadiance+=(env*fresnel*.87+sunlight*vec3(.39,.33,.23))*(.063+habitatDay*.937);`);
  };
  const water=new THREE.Mesh(geometry,material);
  water.renderOrder=2;
  scene.add(water);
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

function tree(b,palette,rand,height,habit) {
  const swamp=habit==='swamp';
  const bark=swamp?'#7b6952':'#604c37';
  const foot=[0,-.17,0],shoulder=[height*(rand()-.5)*.17,height*(swamp?.49:.61),-.12];
  const mid=[shoulder[0]*.37+.28,height*.31,.11];
  const trunk=height*(swamp?.041:.047);
  b.line(foot,mid,trunk*1.41,bark,'wood','buttress');
  b.line([mid[0],mid[1]-.12,mid[2]],shoulder,trunk*.93,bark,'wood','limb');
  const crowns=swamp?5:7;
  for(let i=0;i<crowns;i++){
    const a=TAU*i/crowns+rand()*.40,s=height*(swamp?.21+rand()*.16:.26+rand()*.20),h=height*(.80+rand()*.20);
    const dx=Math.cos(a),dz=Math.sin(a),tip=[shoulder[0]+dx*s,h,shoulder[2]+dz*s];
    const elbow=[shoulder[0]+dx*s*.48,h-.17*height,shoulder[2]+dz*s*.60];
    const fork=[shoulder[0],shoulder[1]*(.77+.22*rand()),shoulder[2]];
    b.line(fork,elbow,trunk*.64,bark,'wood','limb');
    b.line(elbow,tip,trunk*.39,bark,'wood','limb');
    for(let j=0;j<3;j++){
      const leafAngle=a+.8*(j-1),r=height*(swamp?.09:.115)*(j===1?.40:1);
      const leafX=tip[0]+r*Math.cos(leafAngle),leafZ=tip[2]+r*Math.sin(leafAngle);
      const budY=h-rand()*height*.13;
      if(b.hasFoliage){
        const size=height*(.19+rand()*.094);
        b.line(tip,[leafX,budY,leafZ],trunk*.14,bark);
        b.piece('spray','sprig',j===1 ? '#c1c699':swamp?'#94ad92':'#8daa77',leafX,budY-.36,leafZ,
          size,size*(swamp?.78:.89),size,.66+a*.048,a+rand(),.23*(rand()-.5));
      }else for(let k=0;k<5;k++) b.piece('heart','leaf',palette.foliage,leafX,budY,leafZ,
        height*.12,height*.18,height*.14,1.03+rand()*.31,a+k*1.21);
    }
    if (i%2===0) {
      const toe=[dx*height*.14,.015,dz*height*.14];
      b.line([0,height*(swamp?.27:.22),0],toe,trunk*.75,bark,'wood','buttress');
      if(habit==='forest') {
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
}

function forestBackdrop(scene,forms,id,palette,width,floorAt,random,density) {
  if(!density) return;
  const batch=forms.batch(scene);
  const swamp=id==='paludarium', forest=id==='rainforest';
  const columns=Math.ceil((forest?26:swamp?15:19)*density/100);
  for(let row=0;row<2;row++) for(let i=0;i<columns;i++) {
    const u=(i+.18+.64*random())/columns*2.35-1.17;
    const z=(swamp?-16:forest?-26:-19)-row*12-random()*6;
    const x=u*width(z),h=(forest?12:swamp?6.7:8.6)*(.58+random()*.72);
    batch.at(x,floorAt(x,z)-.1,z,1,random()*TAU);
    const lean=(random()-.5)*h*.19;
    batch.line([0,0,0],[lean,h*.76,0],h*.041,'#625749','wood','limb');
    for(let arm=0;arm<3;arm++) {
      const a=arm*2.4+random()*.44,r=h*(.12+random()*.12);
      const tip=[lean+Math.cos(a)*r,h*(.78+random()*.24),Math.sin(a)*r];
      batch.line([lean*.72,h*.54,0],tip,h*.022,'#625749','wood','limb');
      batch.piece('crown','canopy',palette.foliage,...tip,r*1.52,r*(swamp?.58:.76),r*1.20,.12,a);
      if(swamp || arm===0) batch.line([0,h*.27,0],[Math.cos(a)*h*.13,0,Math.sin(a)*h*.13],h*.024,'#63574a','wood','buttress');
    }
  }
  batch.finish();
}

function gnarledWood(b,rand,side,span,height,swamp=false) {
  const bark=swamp?'#635540':'#684c34';
  const path=[[0,-.17,.25],[-.34*side,height*.24,-.29],[-.19*span*side,height*.50,-.06],
    [-.42*span*side,height*.58,.33],[-.64*span*side,height*.83,-.18],[-span*side,height,-.64]];
  for(let k=1;k<path.length;k++){
    const r=(.70-.096*k)*(swamp?.84:1);
    b.line(path[k-1],path[k],r,bark,'wood',k===1?'buttress':'limb');
    const a=path[k-1],z=path[k];
    for(let i=0;i<2;i++){
      const t=.28+.38*i,at=a.map((v,j)=>v+(z[j]-v)*t);
      const tip=[at[0]+(rand()-.48)*1.8,at[1]+.22+rand()*.72,at[2]+(rand()-.48)*1.4];
      b.line(at,tip,r*(.25+rand()*.12),bark,'wood','stem');
      if(i===1 && b.hasFoliage && !swamp)
        b.piece('spray','sprig','#a4bc83',...at,.52,.62,.48,1.08,rand()*TAU);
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
  const rows=id==='paludarium'?[[-.85,4.0,1.03],[.84,-1.7,.92],[-.42,-6.8,.74],[.31,-.8,.63]]:
    id==='vivarium'?[[-.85,3.8,1.31],[.67,-4.8,1.48],[.94,4.1,.71],[-.48,-9.6,1.5]]:
    id==='alien'?[[-.91,2.4,1.40],[.72,-5.7,1.57],[.40,-11.2,.89],[.99,5.4,1.0]]:
    [[-.93,4.7,1.50],[.80,-6.1,1.46],[.96,4.0,.90],[-.46,-10.9,.98]];
  const count=Math.ceil(rows.length*Math.min(1,density*1.52));
  for (let i=0;i<count;i++){
    const [across,z,s]=rows[i],x=across*width(z),size=s*(.55+density*.77);
    b.at(x,floorAt(x,z)-.13*size,z,size,rng()*TAU);
    if(b.hasScan && i<3){
      b.piece('scan','scanned',id==='terrarium'?'#d3a883':id==='alien'?'#b9a2c2':'#a3ae97',0,-.04,0,1.65,1.32,1.10,0,rng()*TAU);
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

function addLandscape(b,id,palette,random,width,floorAt,rocks,plants,quality,shade) {
  // The distant canopy or ridgeline establishes the biome across wide and portrait panels.
  const forest=id==='rainforest', vivarium=id==='vivarium', swamp=id==='paludarium';
  const rocky=rocks/100, green=plants/100;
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
      const r=1.26+random()*1.8;
      b.piece('stone','stone',palette.rock,0,.4,0,r*1.50,r*(vivarium ? .93:.62),r,.2,random()*TAU);
      if(vivarium)b.piece('stone','stone',palette.foliage,0,r*.71,0,r*1.14,.20,r*.74,.1,random());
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
      if(rocky){
        const slope=random()*.33;
        b.piece(i%3?'stone':'slate','stone',palette.rock,0,h*.17,0,breadth,h*.68,1.18,.12,.02,slope);
        b.piece('chip','stone',palette.stripe,breadth*.76,h*.06,.34,breadth*.39,h*.37,.63,.22,.71,-.23);
      }
      if(green && i%3!==0){
        b.at(x,floorAt(x,z)+(rocky ? h*.77:.07),z+.14,1.22+random(),random()*TAU);
        plantModel(b,catalog.vivarium.plantModels.buttonFern,random);
      }
    }
    if(green){
      for(const sign of [-1,1]){
        const z=sign<0 ? -3.1:-7,x=sign*width(z)*.86;
        b.at(x,floorAt(x,z),z,1,0);
        gnarledWood(b,random,sign,sign<0 ? 4.93:3.85,sign<0 ? 3.97:2.86);
        shade(x,z,2.4,1.4,.95);
      }
    }
  }
  if((forest || swamp) && green){
    const count=Math.ceil((forest ? 23 : 12)*(.28+green*.81));
    for(let i=0;i<count;i++){
      const row=i%2,z=(forest ? -11 : -14)-row*11-random()*8;
      const x=((Math.floor(i/2)+random()*.86)/(count*.5)*2.45-1.20)*width(z);
      b.at(x,floorAt(x,z),z,1,random()*TAU);
      tree(b,palette,random,(forest ? 6.4 : 5.2)*(.91+random()*.87),swamp ? 'swamp':'forest');
      shade(x,z,2.05,1.55,.91);
      if(forest) shade(x+2.25,z-1.2,4.5,2.3,.51);
    }
    if(forest){
      for(const sign of [-1,1]){
        const z=sign<0 ? -1.5 : -6.6,x=width(z)*sign*.94;
        b.at(x,floorAt(x,z),z,1,random()*TAU);
        tree(b,palette,random,8.5,'forest');
        shade(x+1.65,z-.92,4.8,2.7,.86);
      }
    }
  }
  if(!rocky)return;
  foregroundGeology(b,id,palette,random,width,floorAt,rocky,shade);
  if(swamp){
    const x=-width(2)*.75,z=habitatChannelZ(x)+3.6;
    b.at(x,floorAt(x,z),z,.82+rocky*.20,-.61);
    gnarledWood(b,random,-1,3.47,1.55,true);
  }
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

function vegetation(b,{environment:id,plant,plantDensity,quality},random,width,floorAt,shade,groundLight) {
  const models=catalog[id].plantModels;
  const keys=Object.hasOwn(models,plant) ? [plant] : Object.keys(models);
  const groups=Math.round(plantDensity*(quality==='eco' ? .61:quality==='high' ? 1.18:.91)*(id==='rainforest' ? 1.27 : 1));
  for(let i=0;i<groups;i++){
    const key=keys[i%keys.length],model=models[key],front=i%5===0;
    let z=front ? .8+random()*6.0 : -14+random()*16;
    const x=front ? (i%2 ? -1:1)*(.46+random()*.58)*width(z) : (random()*2-1)*width(z)*1.10;
    let y;
    if(id==='paludarium'){
      const mid=habitatChannelZ(x);
      if(model.form==='lily' || model.form==='lotus'){
        z=mid+(random()*2-1)*1.60;
        y=HABITAT_WATER_LEVEL+.014;
      }else if(Math.abs(z-mid)<3.90){
        z=mid+(z>mid?1:-1)*(3.76+random());
      }
    }
    const size=model.size*(.58+random()*.74)*(front ? .89:1);
    b.at(x,y??floorAt(x,z),z,size,random()*TAU);
    plantModel(b,model,random);
    if(groundLight && key==='lantern') groundLight.add(x,z,size*2.7,.65,[1,.43,.13],floorAt(x,z)+size*1.12);
    if(y===undefined)shade(x+.06*size,z-.14*size,size*1.04,size*.74,.80);
  }
  if(plant==='mixed' && groups && (id==='terrarium' || id==='paludarium' || id==='vivarium') && b.hasFoliage) {
    const communities=Math.ceil(groups*(id==='paludarium' ? .41 : .57));
    for(let i=0;i<communities;i++){
      const z=-13+random()*21,x=(random()*2-1)*width(z)*1.12;
      if(id==='paludarium' && Math.abs(z-habitatChannelZ(x))<3.86)continue;
      const size=(id==='terrarium'?.42:.57)+random()**1.4*(id==='vivarium'?1.26:.96);
      b.at(x,floorAt(x,z)-.024,z,size,random()*TAU);
      b.bend(id==='terrarium' ? .14 : .22);
      const count=id==='vivarium' ? 4:2;
      for(let j=0;j<count;j++){
        const a=j*2.39+random()*.38,r=j*.18,s=.67+random()*.37;
        const tone=id==='terrarium'?'#d6c6a9':id==='vivarium'?'#b4ce8d':'#b1be95';
        b.piece('spray','sprig',tone,r*Math.cos(a),.018,r*Math.sin(a),s,s*(id==='terrarium'?.84:.99),s,.22+random()*.51,a);
      }
      shade(x,z,size*1.23,size*.84,.84);
    }
  }
  if(plant!=='mixed' || !groups || !['vivarium','rainforest','paludarium'].includes(id))return;
  const rainforest=id==='rainforest', vivarium=id==='vivarium';
  const carpet=Math.round(groups*(rainforest ? .78 : vivarium ? .80 : .41));
  for(let i=0;i<carpet;i++){
    const z=-11+random()*19,x=(random()*2-1)*width(z)*1.12;
    if(id==='paludarium' && Math.abs(z-habitatChannelZ(x))<3.96)continue;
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
    vertexShader:`attribute float phase; varying float flicker; uniform float habitatTime,habitatGlow;
      void main(){vec3 p=position;
        p.x+=.26*sin(habitatTime*.19+phase);p.y+=.13*cos(habitatTime*.35+phase*1.4);
        vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
        flicker=(.3+.7*pow(.5+.5*cos(habitatTime*1.1+phase),3.))*(.030+habitatGlow*${isFirefly?'1.':'0.49'});
        gl_PointSize=clamp((39.+habitatGlow*16.)/max(2.,-mv.z),1.,5.);
      }`,
    fragmentShader:`varying float flicker;
      void main(){float a=1.-smoothstep(.04,.5,length(gl_PointCoord-.5));
      gl_FragColor=vec4(${id==='alien'?'vec3(.42,.93,.95)':id==='terrarium'?'vec3(.96,.75,.49)':'vec3(.81,1.,.51)'},a*flicker);}
    `,
  }));
  scene.add(new THREE.Points(geo,mat));
}

const NIGHT_COLORS={terrarium:'#a6c7a0',vivarium:'#92eab7',paludarium:'#7ddcde',alien:'#b88dff',rainforest:'#87efa5'};
const newUniforms=(environment)=>({habitatTime:{value:0},habitatGlow:{value:0},habitatDay:{value:1},
  habitatContacts:{value:Array.from({length:6},()=>new THREE.Vector4(0,0,0,-10))},
  habitatWind:{value:({terrarium:1.10,vivarium:.44,paludarium:.88,alien:.70,rainforest:.80})[environment]},
  habitatWaterLevel:{value:environment==='paludarium'?HABITAT_WATER_LEVEL:-50},
  habitatCanopy:{value:environment==='rainforest' ? .88 : environment==='vivarium' ? .68 : environment==='paludarium' ? .19 : 0},
  habitatFluorescence:{value:new THREE.Color(NIGHT_COLORS[environment])}});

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

export function makeHabitatScenery(scene,resources,options,visibleWidth) {
  const {environment,decorations,quality,seed,plantDensity,rockDensity,textures={}}=options;
  const palette=PALETTES[environment],data=catalog[environment];
  const floorAt=groundFunction(environment);
  const staticObstacles=[];
  const uniforms=newUniforms(environment);
  const groundLight=environment==='alien' ? colonyLightMap(resources,uniforms,{
    left:-visibleWidth(-16)*1.3,right:visibleWidth(-16)*1.3,back:-23,front:12}) : null;
  const glowSources=[];
  const forms=habitatForms(resources,uniforms,textures,options.referenceMaterials),parts=forms.batch(scene,staticObstacles,glowSources);
  const shade=groundShadows(resources,uniforms,visibleWidth);
  const light=atmosphere(scene,resources,uniforms,palette,environment);
  makeGround(scene,resources,forms,environment,palette,visibleWidth,floorAt,quality);
  const ridgeRandom=seededRandom(seed^49157);
  if(options.ridges!==false && rockDensity && (environment==='alien' || environment==='terrarium')) {
    const crater=environment==='alien', density=.46+.54*rockDensity/100;
    for(const [z,h,depth,gap] of (crater?[[-49,15,8,-.25],[-31,9,6,.17]]:[[-52,17,10,-.18],[-30,10.4,6,.27]])) {
      habitatRidge(scene,resources,{width:visibleWidth(z)*1.5,z,height:h*density,depth,
        opening:gap+.10*ridgeRandom(),color:palette.rock,accent:palette.stripe,random:ridgeRandom,quality});
    }
  }
  if(environment==='paludarium')creek(scene,resources,uniforms,visibleWidth,floorAt);
  if(['vivarium','paludarium','rainforest'].includes(environment)) {
    forestBackdrop(scene,forms,environment,palette,visibleWidth,floorAt,ridgeRandom,plantDensity);
    if(environment==='paludarium') habitatRidge(scene,resources,{width:visibleWidth(-23)*1.45,z:-20,
      height:3.15,depth:3.1,opening:-.38,color:palette.gravel,accent:palette.soil,random:ridgeRandom,quality});
  }
  addLandscape(parts,environment,palette,seededRandom(seed^7169),visibleWidth,floorAt,rockDensity,plantDensity,quality,shade);
  vegetation(parts,options,seededRandom(seed^12653),visibleWidth,floorAt,shade,groundLight);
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
    groundLight?.bake(nodes.filter(node=>node.name==='ionGeode' || node.name==='crystalField').map(node=>({
      x:node.position.x,y:node.position.y+.95*node.scale.x,z:node.position.z,radius:3.1*node.scale.x,strength:.94,colour:[.24,.82,1]})));
  }
  shadeDecorations();
  skyParticles(scene,resources,uniforms,environment,visibleWidth,seededRandom(seed^29731),quality);
  function setTextures(maps) {
    forms.setTextures(maps);
  }
  setTextures(textures);
  function contact(x,y,z) {
    const now=uniforms.habitatTime.value, contacts=uniforms.habitatContacts.value;
    // Let each response settle. Overwriting an active impulse makes fronds snap back.
    const slot=contacts.find(p=>now-p.w>1.15);
    slot?.set(x,y,z,now);
  }
  return {floorAt,nodes,staticObstacles,glowSources,light,shadeDecorations,setTextures,contact,update(elapsed){uniforms.habitatTime.value=elapsed;}};
}
