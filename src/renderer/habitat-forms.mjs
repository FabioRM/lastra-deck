import * as THREE from '../../node_modules/three/build/three.module.js';
import { bractGeometry, cactusGeometry, crystalGeometry, erodedStone, foliageSpray, woodGeometry } from './habitat-natural-geometry.mjs';
import { horizonSampling } from './habitat-horizon.mjs';

const TAU = Math.PI * 2;
const up = new THREE.Vector3(0, 1, 0);

function bladeGeometry(form) {
  const positions = [], colors = [], indices = [], coordinates=[];
  function blade(bx, by, bz, length, breadth, lean, angle) {
    const first = positions.length / 3;
    const segments=length<.45 ? 4 : length<.67 ? 6 : 10;
    const halfColumns=form==='broad'||form==='heart' ? 2 : 1,columns=halfColumns*2+1;
    for (let row = 0; row <= segments; row++) {
      const t = row / segments;
      const heart = form === 'heart';
      const width = breadth * (.011 + Math.sin(Math.PI * (heart ? t ** .62 : t)) ** (heart ? .70 : .85));
      const swept=t*t*.085*length+.014*Math.sin(t*5.7)*length;
      for (let column = -halfColumns; column <= halfColumns; column++) {
        const fraction=column/halfColumns, margin=Math.abs(fraction)**2;
        const x = swept+t*lean+fraction*width*(1+.07*Math.sin(t*12+fraction*1.1))* (1+.045*Math.sin(t*62+column)*margin);
        const y = t * length - (heart && column ? .13 * length * (1 - t) ** 3 : 0);
        const z = (.53*t*t-.14*t)*length - margin*.32*width +fraction*Math.sin(t*7.1)*width*.15;
        positions.push(bx + x*Math.cos(angle) - y*Math.sin(angle),by+x*Math.sin(angle)+y*Math.cos(angle),bz+z);
        coordinates.push(.5+.5*fraction,t);
        const shade=.79+.17*t-.08*margin+(column===0?.12:0);
        colors.push(shade*.95,shade,.93*shade);
        if (row && column > -halfColumns) {
          const i=first+row*columns+column+halfColumns;
          indices.push(i-columns-1,i-1,i-columns,i-columns,i-1,i);
        }
      }
    }
  }
  if (form === 'fern') {
    blade(0,0,0,1,.012,.02,0);
    for (let i=1;i<=9;i++) {
      const t=i/11, length=.12+.20*(1-t);
      for (const sign of [-1,1]) blade(0,t,t*t*.35,length,.035*(1-t*.6),.015,sign*(1.15-t*.35));
    }
  } else if (form === 'fan') {
    blade(0,0,0,.42,.015,0,0);
    for (let i=-5;i<=5;i++) blade(0,.37,.045,.58-Math.abs(i)*.024,.08,0,i*.16);
  } else blade(0,0,0,1,form === 'heart' ? .35 : form === 'broad' ? .22 : .092,0,0);
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(coordinates,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const organicNoise = `
  float landHash(vec2 q) { return fract(sin(dot(mod(q,512.),vec2(12.9898,78.233)))*43758.5453); }
  float landNoise(vec2 q) {
    vec2 i=floor(q), f=fract(q); f=f*f*(3.-2.*f);
    return mix(mix(landHash(i),landHash(i+vec2(1.,0.)),f.x),mix(landHash(i+vec2(0.,1.)),landHash(i+1.),f.x),f.y);
  }`;

function surface(resources, style, uniforms,textures) {
  const leaf=style==='leaf';
  const plantPhoto=style==='sprig' && textures.foliage;
  const photo=({bed:textures.ground,stone:textures.rock,wood:textures.bark,leaf:textures.leaf,canopy:textures.leaf,cactus:textures.leaf})[style];
  const distant=Boolean(textures.horizon && uniforms.habitatHorizon);
  const material=resources.keep(new THREE.MeshStandardMaterial({
    color:0xffffff,roughness:style==='gem' ? .31 : leaf ? .57 : .88, metalness:style==='gem' ? .18 : 0,
    side:leaf || style==='wood' || style==='sprig' || style==='bract' ? THREE.DoubleSide : THREE.FrontSide,vertexColors:leaf,
    map:plantPhoto || (style==='scanned'?textures.boulderMap:null),alphaTest:plantPhoto?.isTexture ? .32 : 0,
  }));
  material.customProgramCacheKey=()=> 'landscape-'+style+(photo?'/surface':'')+(distant?'/horizon':'');
  material.onBeforeCompile=(shader)=>{
    Object.assign(shader.uniforms,uniforms);
    if(photo) shader.uniforms.landSurface={value:photo};
    shader.vertexShader='varying vec3 landPoint;\nvarying vec3 landLocal;\nvarying vec2 landUv;\nuniform float habitatTime;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', `#include <begin_vertex>
      vec4 rooted=vec4(position,1.);
      #ifdef USE_INSTANCING
      rooted=instanceMatrix*rooted;
      #endif
      landPoint=(modelMatrix*rooted).xyz; landLocal=position; landUv=uv;
      ${leaf ? 'transformed.x += .026*position.y*position.y*sin(habitatTime*.78+landPoint.x*.46+landPoint.z*.23);' : ''}`);
    const detail = {
      bed:`vec2 p=landPoint.xz;
        float soilPatch=landNoise(p*.36)+.48*landNoise(p*.94);
        float grains=landNoise(p*18.);
        float furrow=sin(p.y*4.+sin(p.x*.77)*2.+sin(p.x*.32-p.y*.31)*1.8);
        diffuseColor.rgb*=.64+.40*soilPatch+.14*grains+.05*furrow;
        diffuseColor.rgb=mix(diffuseColor.rgb, diffuseColor.rgb*vec3(.76,.79,.64),smoothstep(.85,1.15,soilPatch)*.68);
        float shade=texture2D(habitatShadeMap,p*habitatShadeUV.xy+habitatShadeUV.zw).r;
        float dapple=landNoise(p*.65)+.39*landNoise(p*2.9);
        diffuseColor.rgb*=mix(vec3(.39,.46,.49),vec3(1.),shade);
        diffuseColor.rgb*=mix(vec3(1.),mix(vec3(.61,.71,.67),vec3(1.16,1.10,.91),smoothstep(.69,1.0,dapple)),habitatCanopy);
        float submerged=smoothstep(-.025,.83,habitatWaterLevel-landPoint.y);
        float refracted=abs(sin(p.x*3.1+p.y*2.0+sin(p.y*1.88+habitatClock*.65)*2.1));
        diffuseColor.rgb*=mix(vec3(1.),vec3(.63,.82,.78)*(1.+pow(1.-refracted,11.)*habitatDay*.65),submerged);`,
      stone:`vec2 p=landPoint.xy+landPoint.z*.31;
        float strata=sin(p.y*17.+sin(p.x*.97)*1.7 + landNoise(p*2.)*2.);
        diffuseColor.rgb*=.76+.30*landNoise(p*2.6)+.13*landNoise(p*14.)+.065*strata;`,
      wood:`float bark=sin(landLocal.x*36.+landLocal.z*33.+sin(landLocal.y*17.)*.45);
        diffuseColor.rgb *= .78+.23*landNoise(landPoint.xz*4.+landPoint.y)+.11*bark;`,
      leaf:`float midrib=1.-smoothstep(.002,.021,abs(landLocal.x));
        diffuseColor.rgb*= .91+.10*landNoise(landPoint.xz*7.+landPoint.y*5.)+.16*midrib;`,
      cactus:`float a=atan(landLocal.z,landLocal.x), v=landLocal.y;
        vec2 nodes=vec2(a*1.91,(v+1.)*7.+.22*cos(a*7.));
        float areole=length(fract(nodes+.5)-.5);
        float rim=(1.-smoothstep(.035,.11,areole));
        diffuseColor.rgb=mix(diffuseColor.rgb*(.85+.14*cos(a*12.)),vec3(.56,.49,.30),rim*.61);`,
      bract:`diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.83,.45,.095),smoothstep(.72,1.,landUv.x)*.71);
        diffuseColor.rgb*=.71+.30*landUv.y+.11*sin(landUv.x*26.+landUv.y*2.7);`,
      canopy:`float clump=landNoise(landPoint.xz*2.3+landPoint.y)+.38*landNoise(landPoint.xy*8.6);
        diffuseColor.rgb*=mix(vec3(.51,.68,.60),vec3(1.2,1.13,.91),smoothstep(.26,1.03,clump));`,
    };
    const texCoords=style==='bed' ? 'landPoint.xz*.75' : style==='wood' ? 'vec2(landUv.x*1.75,landUv.y*1.40+landPoint.y*.32)' :
      style==='leaf'||style==='cactus' ? 'landUv' : 'landPoint.xy*.53+landPoint.zy*vec2(.43,.11)';
    const photoDetail=photo?`
      vec2 texCoord=${texCoords};
      vec3 fine=texture2D(landSurface,texCoord).rgb;
      ${style==='bed' || style==='stone' ? `
        vec3 broad=texture2D(landSurface,mat2(.80,.60,-.60,.80)*texCoord*.37+vec2(.14,.43)).rgb;
        vec3 surfaceGrain=.78*fine+.22*broad;` : 'vec3 surfaceGrain=fine;'}
      float surfaceHeight=dot(surfaceGrain,vec3(.24,.56,.20));
      ${leaf ? 'diffuseColor.rgb*=mix(vec3(.81,.85,.77),vec3(1.38,1.30,1.16),clamp(surfaceHeight*1.9,0.,1.));' :
        'diffuseColor.rgb*=clamp(vec3(.43)+surfaceGrain*2.15+.42*surfaceHeight,vec3(.36),vec3(1.98));'}
    `:'';
    const terrainUniforms=style==='bed' ? 'uniform sampler2D habitatShadeMap; uniform vec4 habitatShadeUV; uniform float habitatCanopy,habitatWaterLevel; uniform float habitatTime;\n#define habitatClock habitatTime\n' : '';
    shader.fragmentShader='varying vec3 landPoint;\nvarying vec3 landLocal;\nvarying vec2 landUv;\nuniform float habitatGlow;\nuniform vec3 habitatFluorescence;\n'+terrainUniforms+
      'uniform float habitatDay;\n'+(distant?horizonSampling+'\n':'')+(photo?'uniform sampler2D landSurface;\n':'')+organicNoise+'\n'+shader.fragmentShader
      .replace('#include <color_fragment>','#include <color_fragment>\n'+(detail[style] || '')+photoDetail)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        ${photo ? `vec3 dpX=dFdx(-vViewPosition),dpY=dFdy(-vViewPosition);
          vec3 reliefX=cross(dpY,normal),reliefY=cross(normal,dpX);
          float determinant=dot(dpX,reliefX);
          normal=normalize(normal*max(abs(determinant),.0000001)-sign(determinant)*
            (dFdx(surfaceHeight)*reliefX+dFdy(surfaceHeight)*reliefY)*${leaf?'.012':style==='bed'?'.055':'.084'});`:''}`)
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        ${style==='accent'||style==='gem'||style==='bract' ? `float edge=pow(1.-abs(dot(normal,normalize(vViewPosition))),1.28);
          float fiber=pow(max(0.,cos(landLocal.y*33.+landLocal.x*9.+landLocal.z*4.)),13.);
          totalEmissiveRadiance+=diffuseColor.rgb*habitatGlow*(.17+.80*edge+.27*fiber);` : ''}
        ${leaf ? `float veins=exp(-abs(landLocal.x)*104.)+.44*pow(max(0.,cos(landLocal.y*71.-abs(landLocal.x)*112.)),19.);
          totalEmissiveRadiance+=habitatFluorescence*habitatGlow*veins*(.18+.32*landLocal.y);` : ''}
        ${style==='stone' ? `float seam=abs(sin(landPoint.y*5.7+landPoint.x*.34+landNoise(landPoint.xz*1.17)*5.));
          float patina=smoothstep(.57,.84,landNoise(landPoint.xz*3.+landPoint.y));
          totalEmissiveRadiance+=habitatFluorescence*habitatGlow*patina*exp(-seam*26.)*.54;` : ''}
      `);
    if(distant){
      shader.fragmentShader=shader.fragmentShader.replace('#include <fog_fragment>','')
        .replace('#include <tonemapping_fragment>',`
          float haze=smoothstep(${style==='bed'?'18.,61.':'25.,76.'},vViewPosition.z);
          if(haze>.0003){
            vec3 ray=normalize(landPoint-cameraPosition);
            float elevation=(ray.y+.125)/.417;
            haze*=smoothstep(.004,.19,elevation);
            // The plate has no data below its lower edge. Use genuine ground texture there,
            // and diffuse distant highlights into atmospheric colour across the transition.
            vec3 aerial=texture2D(habitatHorizon,horizonUv(ray),${style==='bed'?'4.*(1.-haze)':'3.5'}).rgb;
            vec3 distantColor=horizonRadiance(aerial,habitatDay);
            gl_FragColor.rgb=mix(gl_FragColor.rgb,distantColor,haze);
          }
          #include <tonemapping_fragment>`);
    }
  };
  return material;
}

export function habitatForms(resources, uniforms,textures={}) {
  const geometries = new Map(), materials = new Map();
  const shapes = {
    stone:erodedStone,chip:()=>erodedStone('chip'),mesa:()=>erodedStone('mesa'),slate:()=>erodedStone('slate'),
    chimney:()=>erodedStone('chimney'),scan:()=>textures.boulderGeometry || erodedStone(),
    bulb:()=>cactusGeometry(false),column:()=>cactusGeometry(true),oval:()=>new THREE.SphereGeometry(1,12,8),petal:()=>new THREE.SphereGeometry(1,8,5),
    bract:bractGeometry,pitcher:()=>new THREE.LatheGeometry([[.08,0],[.45,.07],[.70,.22],[.69,.41],[.45,.67],
      [.44,.83],[.58,.95],[.68,.97],[.66,.91],[.53,.88],[.35,.76],[.22,.55]].map(([x,y])=>new THREE.Vector2(x,y)),18),
    crown:()=>erodedStone('chip'),spray:foliageSpray,rod:()=>woodGeometry('twig'),limb:()=>woodGeometry('limb'),
    buttress:()=>woodGeometry('buttress'),stem:()=>woodGeometry('stem'),tube:()=>woodGeometry('tube'),crystal:crystalGeometry,
    block:()=>new THREE.BoxGeometry(1,1,1), hoop:()=>new THREE.TorusGeometry(1,.15,8,24),
    cup:()=>new THREE.LatheGeometry([[.20,0],[.54,.06],[.72,.38],[.74,.51],[.64,.52],[.55,.29],[.25,.18]]
      .map(([x,y])=>new THREE.Vector2(x,y)),18),
    blade:()=>bladeGeometry('blade'), broad:()=>bladeGeometry('broad'), heart:()=>bladeGeometry('heart'),
    fern:()=>bladeGeometry('fern'), fan:()=>bladeGeometry('fan'),
  };
  const getMaterial=(id)=>{
    if (!materials.has(id)) materials.set(id,surface(resources,id,uniforms,textures));
    return materials.get(id);
  };
  function batch(parent,obstacles) {
    const groups=new Map();
    const root=new THREE.Object3D(),part=new THREE.Object3D(),delta=new THREE.Vector3(),q=new THREE.Quaternion();
    function piece(shape,style,color,x,y,z,sx,sy,sz,rx=0,ry=0,rz=0) {
      const scale=root.scale.x;
      const solid=Boolean(obstacles && (
        ['stone','scanned','cactus'].includes(style) && !['chip','crown','petal'].includes(shape) &&
          Math.min(sx,sz)*scale>.18 && sy*scale>.24 ||
        style==='wood' && Math.min(sx,sz)*scale>.11 && sy*scale>.64));
      const id=shape+'/'+style+'/'+solid;
      if (!groups.has(id)) groups.set(id,{shape,style,parts:[],solid});
      part.position.set(x,y,z);
      part.scale.set(sx,sy,sz);
      if (rx?.isQuaternion) part.quaternion.copy(rx);
      else part.rotation.set(rx,ry,rz,'YXZ');
      part.updateMatrix();
      groups.get(id).parts.push([new THREE.Matrix4().multiplyMatrices(root.matrix,part.matrix),color]);
    }
    const line=(a,b,r,color,style='wood',shape='rod')=>{
      delta.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
      const length=delta.length();
      q.setFromUnitVectors(up,delta.normalize());
      piece(shape,style,color,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,r,length,r,q);
    };
    return { piece,line,hasFoliage:Boolean(textures.foliage),hasScan:Boolean(textures.boulderGeometry&&textures.boulderMap),
      at(x,y,z,size=1,angle=0) {
        root.position.set(x,y,z);root.rotation.y=angle;root.scale.setScalar(size);root.updateMatrix();
      },
      finish() {
        const tint=new THREE.Color();
      for (const {shape,style,parts,solid} of groups.values()) {
          if (!geometries.has(shape)) geometries.set(shape,
            shape==='scan' && textures.boulderGeometry ? textures.boulderGeometry : resources.keep(shapes[shape]()));
          const mesh=new THREE.InstancedMesh(geometries.get(shape),getMaterial(style),parts.length);
          parts.forEach(([matrix,color],i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,tint.set(color));});
          mesh.castShadow=style!=='accent';
          mesh.receiveShadow=true;
          parent.add(mesh);
          if(solid){mesh.updateWorldMatrix(true,false);obstacles.push(mesh);}
        }
        groups.clear();
      },
    };
  }
  return {batch,material:getMaterial};
}

function spray(b,shape,color,count,length,spread,y=0,angle=0,width=1) {
  for (let i=0;i<count;i++) {
    const az=angle+i*2.39996, reach=length*(.78+.22*Math.sin(i*1.4+.9));
    b.piece(shape,'leaf',color,0,y,0,reach*width,reach,reach,spread+.13*Math.cos(i),az);
  }
}

function blossom(b,x,y,z,color,size) {
  for (let p=0;p<5;p++) {
    const a=TAU*p/5;
    b.piece('petal','accent',color,x+Math.sin(a)*size*.65,y,z+Math.cos(a)*size*.65,size*.48,size*.31,size*.83,.20,a);
  }
  b.piece('petal','accent','#edcd81',x,y+size*.12,z,size*.43,size*.38,size*.43);
}

export function plantModel(b,{form,color,accent},rand) {
  const angle=rand()*TAU;
  const bulb=(x,y,z,rx,ry,rz,tilt=0)=>b.piece('bulb','cactus',color,x,y,z,rx,ry,rz,0,angle,tilt);
  switch (form) {
    case 'saguaro':
      b.piece('column','cactus',color,0,.65,0,.125,.73,.139,.028,angle,.036);
      for (const [s,h] of [[-1,.64+rand()*.16],[1,.27+rand()*.12]]) {
        b.line([0,h,0],[s*.16,h-.01,.035],.088,color,'cactus');
        b.line([s*.15,h-.01,.035],[s*.23,h+.09,.052],.092,color,'cactus');
        const arm=.14+rand()*.11;
        b.piece('column','cactus',color,s*.235,h+.08+arm,.055,.086,arm+.05,.088,0,angle);
      }
      if(rand()>.36)blossom(b,.01,1.37,0,accent,.052);
      break;
    case 'barrel': case 'stoneplant':
      for (let i=0;i<4;i++) {
        const a=i*2.4,r=i===0 ? 0 : .42, h=(i===0 ? .50 : .29)*(form==='barrel' ? 1.14 : .56);
        const x=Math.cos(a)*r,z=Math.sin(a)*r;
        bulb(x,h*.75,z,h+.10,h,h+.09);
        if (i===0 || i===2) blossom(b,x,h*1.76,z,accent,form==='barrel' ? .070 : .11);
      }
      break;
    case 'paddle':
      for (const [x,y,z,s,r] of [[0,.28,0,.66,0],[-.19,.67,0,.56,.45],[.22,.63,.03,.54,-.54],[-.29,.99,.02,.38,-.1],[.36,.91,.06,.37,-.26]]) {
        b.piece('oval','stone',color,x,y,z,s*.34,s*.62,s*.13,0,0,r);
        if (y>.9) b.piece('oval','accent',accent,x,y+s*.58,z,.056,.09,.056);
      }
      break;
    case 'agave': case 'succulent': case 'yucca': case 'rosette': case 'bromeliad':
      if (form==='yucca') b.line([0,0,0],[0,.58,0],.085,'#887255');
      spray(b,form==='rosette' || form==='bromeliad' ? 'broad' : 'blade',color,form==='yucca' ? 20 : 13,
        1,1.02,form==='yucca' ? .54 : .05,angle,form==='succulent' ? 1.85 : 1);
      spray(b,'blade',form==='bromeliad' ? accent : color,8,.60,.40,form==='yucca' ? .54 : .05,angle+.35);
      if (form==='succulent' || form==='yucca' || form==='bromeliad') {
        b.line([0,.12,0],[.06,1.28,.04],.024,color);
        for(let i=0;i<6;i++) b.piece('oval','accent',accent,Math.cos(i*2.4)*.06,.92+i*.064,Math.sin(i*2.4)*.06,.067,.102,.049,0,angle,i%2 ? .4 : -.4);
      }
      break;
    case 'fern': case 'palm': case 'fan': {
      const trunk=form==='palm' ? .74 : form==='fan' ? .47 : .02;
      if(trunk>.1) b.line([-.05,0,.02],[0,trunk,0],.067,'#826f4c');
      spray(b,form==='fan' ? 'fan' : 'fern',color,form==='fan' ? 6 : 8,1.03,.86,trunk,angle);
      break;
    }
    case 'moss':
      for(let i=0;i<9;i++){
        const a=i*2.4, r=.14*Math.sqrt(i);
        b.piece('crown','stone',i%3 ? color : accent,Math.cos(a)*r,.12,Math.sin(a)*r,.28,.16,.28);
      }
      spray(b,'fern',accent,5,.36,.83,.14);
      break;
    case 'aroid': case 'veined': case 'banana': case 'heliconia': case 'orchid':
      for(let i=0;i<(form==='banana' ? 7 : 6);i++){
        const a=i*2.4+angle,h=.33+.12*(i%4), x=Math.cos(a)*.30,z=Math.sin(a)*.30;
        const neck=[x*.34,h*.68,z*.34];
        b.line([0,0,0],neck,.027,color);
        b.line(neck,[x,h,z],.020,color);
        const length=form==='banana'||form==='heliconia' ? .96 : .63;
        const shape=form==='aroid'||form==='veined' ? 'heart' : 'broad';
        b.piece(shape,'leaf',i%3===0 && form==='veined' ? accent : color,x,h,z,length,length,length,.63+.43*rand(),Math.PI/2-a,.29*(rand()-.5));
      }
      if (form==='heliconia' || form==='orchid') {
        b.line([0,.16,0],[.13,1.50,.02],.032,color);
        for (let i=0;i<5;i++){
          if (form==='orchid') blossom(b,.13+.10*Math.sin(i),1+i*.11,.05,accent,.097);
          else {
            const s=.62-.049*i;
            b.piece('bract','bract',accent,.13,.86+i*.13,.02,s,s,s,.05,i%2 ? Math.PI-.15 : .15);
          }
        }
      }
      break;
    case 'pitcher':
      spray(b,'broad',color,6,.83,1.08,.04,angle);
      for(let i=0;i<4;i++){
        const a=angle+i*2.4,x=.36*Math.cos(a),z=.36*Math.sin(a),h=.44+.10*(i%3);
        b.line([0,.02,0],[x,h*.55,z],.018,color);
        b.piece('pitcher','wood',accent,x,.10,z,.17,h,.17,.04,a);
        b.piece('hoop','accent',accent,x,.10+.97*h,z,.106,.106,.076,Math.PI/2+.11,a);
        b.piece('broad','leaf',color,x,.09+h,z-.055,.26,.23,.24,.89,a);
      }
      break;
    case 'lily': case 'lotus':
      for(let i=0;i<6;i++){
        const a=i*2.4,r=.20*Math.sqrt(i),x=r*Math.cos(a),z=r*Math.sin(a),h=form==='lotus' ? .31+(i%3)*.10 : .023;
        if (form==='lotus') b.line([0,.02,0],[x,h,z],.016,color);
        b.piece('oval','stone',color,x,h,z,.29,.020,.25,.07,a);
      }
      blossom(b,.14,form==='lotus' ? .58 : .075,.10,accent,.123);
      break;
    case 'helix': case 'orb': case 'chimney':
      for(let i=0;i<4;i++){
        const a=angle+i*2.4,r=i*.10,x=Math.cos(a)*r,z=Math.sin(a)*r,h=1.1-.12*i;
        if(form==='helix'){
          let previous=[x,0,z];
          for(let j=1;j<=10;j++){
            const t=j/10,point=[x+.14*Math.sin(t*7+a),t*h,z+.14*Math.cos(t*7+a)];
            b.line(previous,point,.034,color);previous=point;
          }
          b.piece('oval','accent',accent,...previous,.065,.09,.065);
        }else if(form==='orb'){
          b.line([0,0,0],[x,h,z],.045,color);
          b.piece('bulb','gem',accent,x,h,z,.17,.22,.17);
          b.piece('hoop','accent',color,x,h,z,.21,.21,.21,1.25,a);
        }else{
          b.piece('tube','wood',color,x,h*.40,z,.13,h*.8,.13);
          b.piece('hoop','accent',accent,x,h*.80,z,.124,.124,.124,Math.PI/2,a);
        }
      }
      break;
    case 'grass': case 'cattail': case 'iris': case 'papyrus': case 'cane': case 'wildflower':
      if(form!=='cane') spray(b,'blade',color,form==='grass' ? 15 : 9,.74,.67,.015,angle);
      for(let i=0;i<(form==='cane' ? 8 : 5);i++){
        const a=angle+i*2.4,x=Math.cos(a)*.36,z=Math.sin(a)*.36,h=.53+rand()*.63;
        b.line([x*.46,0,z*.46],[x,h,z],form==='cane' ? .035 : .017,color);
        if (form==='cattail') b.piece('oval','wood',accent,x,h-.1,z,.040,.15,.04);
        else if (form==='papyrus') {
          for(let j=0;j<8;j++){
            const turn=j*TAU/8;
            b.line([x,h,z],[x+.23*Math.cos(turn),h+.08,z+.23*Math.sin(turn)],.012,color);
          }
        }else if(form==='iris' || form==='wildflower') blossom(b,x,h,z,accent,form==='iris' ? .082 : .048);
        else b.piece('oval','accent',accent,x,h,z,.027,.063,.029,.3,a);
      }
      break;
  }
}

export function objectModel(b,{form,color,accent},rand) {
  const rock=(x,y,z,rx,ry,rz,tint=color,tilt=0)=>b.piece(Math.max(rx,ry,rz)<.43?'chip':'stone','stone',tint,x,y,z,rx,ry,rz,.05,rand()*.45,tilt);
  const ring=(x,y,z,r,rx,ry=0,tint=accent,style='wood')=>b.piece('hoop',style,tint,x,y,z,r,r,r,rx,ry);
  switch (form) {
    case 'mesa': case 'cairn': case 'shelf': case 'pillar': {
      if(form==='mesa'){
        b.piece('mesa','stone',color,-.45,.79,.07,1.14,1.13,.91,-.07,-.41,.03);
        b.piece('slate','stone',accent,.40,.22,-.13,1.29,.43,.83,.09,-.22,.13);
        b.piece('chimney','stone',color,-.93,1.13,-.39,.46,1.29,.56,.14,.22,-.06);
      }else if(form==='pillar'){
        b.piece('chimney','stone',color,0,.98,0,.54,1.42,.51,.035,.43,-.15);
        b.piece('chimney','stone',accent,.39,.66,-.16,.33,.90,.34,-.16,.48,.19);
        for(let i=0;i<5;i++){
          const a=i*2.39,h=.23+rand()*.57;
          b.piece('crystal','gem',accent,.43*Math.cos(a),.18+h*.44,.41*Math.sin(a),.13,h,.15,.25*Math.sin(a),a);
        }
      }else if(form==='shelf'){
        b.piece('slate','stone',color,.03,.24,0,1.50,.43,.77,.15,.42,.15);
        rock(-.59,.18,-.21,.68,.42,.54);
        b.piece('slate','stone',accent,-.56,.36,-.24,.92,.19,.68,-.08,-.13,-.12);
      }else for(let i=0;i<6;i++) {
        const radius=.80-i*.106;
        rock(.10*Math.sin(i),i*.25+.10,.07*Math.cos(i),radius,.25,radius*.81,i%3 ? color:accent,.07*Math.sin(i));
      }
      break;
    }
    case 'talus': case 'geode': case 'crystals': case 'crater': case 'burrow': case 'arch':
      if(form==='burrow' || form==='arch') {
        const open=form==='arch' ? 1.0:.63, rise=form==='arch' ? 1.56:.76;
        for(let i=0;i<=9;i++){
          const a=Math.PI*i/9;
          rock(open*Math.cos(a),.12+rise*Math.sin(a),.03*Math.sin(2*a),.37,.35,.42,i%4 ? color:accent,a);
          if(form==='burrow')rock(.84*open*Math.cos(a),rise*.83*Math.sin(a),-.40,.31,.39,.45);
        }
      }else if(form==='crater'){
        for(let i=0;i<17;i++){
          const a=i*TAU/17;
          rock(Math.cos(a)*1.31,.10,Math.sin(a),.43,.16+rand()*.14,.38,i%4 ? color:accent);
        }
      }else{
        for(let i=0;i<(form==='talus'?9:5);i++){
          const a=i*2.4,r=.31*Math.sqrt(i),s=i===0 ? .98 : .22+rand()*.37;
          rock(Math.cos(a)*r,s*.26,Math.sin(a)*r,s,s*.66,s*.85,i%3 ? color:accent);
        }
        if(form==='crystals' || form==='geode'){
          for(let i=0;i<10;i++){
            const a=i*2.4,r=.13*Math.sqrt(i),h=.39+rand()*(form==='geode'?.42:1.04);
            b.piece('crystal','gem',accent,Math.cos(a)*r,.37+h*.40,Math.sin(a)*r+.2,.14,h,.15,.23*Math.cos(a),a,.25*Math.sin(a));
          }
        }
      }
      break;
    case 'stump': case 'stilt': case 'roots': case 'snag': case 'knees': {
      const tall=form==='stilt' ? 2.69 : form==='snag' ? 1.96:1.12;
      if (form!=='knees') b.line([-.13,0,0],[.08,tall,-.07],form==='snag' ? .14:.31,color);
      for(let i=0;i<(form==='roots' ? 10 : 7);i++){
        const a=i*2.4,r=.60+rand()*.72, dx=Math.cos(a),dz=Math.sin(a);
        if(form==='knees'){
          const h=.53+rand()*1.23;
          b.piece('crystal','wood',i%3 ? color:accent,dx*r,h*.49,dz*r,.19+rand()*.14,h,.22,.11*dx,a);
        }else if(form==='snag'){
          const h=.36+rand()*1.28, end=[dx*r,h+.45,dz*r];
          b.line([0,h,0],end,.075,color);
          b.line(end,[dx*r*1.36,h+.75+rand()*.24,dz*r*1.18],.040,accent);
        }else{
          const height=form==='stilt' ? .84+rand()*.58:.42+rand()*.36;
          const knee=[dx*r*.65,height*.42,dz*r*.69], base=[dx*r,-.035,dz*r];
          b.line([0,height,0],knee,form==='stilt' ? .16:.11,color);
          b.line(knee,base,.092,color);
          if(form==='roots')b.line(knee,[dx*r*1.10,.01,dz*r*.36],.059,accent);
        }
      }
      if(form==='stump') {
        b.piece('oval','wood',accent,.08,tall,-.07,.23,.034,.25);
        for(let i=0;i<4;i++)b.piece('fern','leaf',accent,.08,tall,-.07,.50,.53,.52,.71,i*1.57);
      }
      break;
    }
    case 'log': case 'bridge': case 'dam': case 'lattice':
      if(form==='log'){
        const x1=[-1.10,.37,-.20],x2=[1.11,.47,.21];
        b.line(x1,x2,.39,color,'wood','tube');
        for (const [x,y,z] of [x1,x2]) ring(x,y,z,.35,.02,Math.PI*.44,accent);
        b.line([.09,.53,.01],[.60,.91,-.21],.13,color);
        b.line([.57,.9,-.21],[.62,1.10,-.31],.067,accent);
      }else if(form==='lattice'){
        for(let i=0;i<9;i++){
          const a=i*TAU/9,y=.35+Math.cos(a)*.28,z=Math.sin(a)*.28;
          b.line([-1,y,z],[1,y+.21,z],.026,color);
        }
        for(let i=0;i<6;i++)ring(-1+i*.40,.35+i*.042,0,.28,0,Math.PI/2,accent);
      }else if(form==='dam'){
        for(let i=0;i<14;i++){
          const z=(rand()-.5)*.8,h=.1+(i%3)*.10;
          b.line([-1.38+rand()*.36,h,z],[.9+rand()*.55,h+.14,z+(rand()-.5)*1.2],.067,i%4 ? color : accent);
        }
      }else{
        for(const z of [-.22,.22]) {
          const points=[[-1.60,0,z],[-.90,.57,z],[.05,.68,z],[.97,.56,z],[1.55,.02,z]];
          for(let i=1;i<points.length;i++)b.line(points[i-1],points[i],.13,color);
        }
        for(let i=0;i<8;i++){
          const x=-1.24+i*.35,h=.74-.25*x*x;
          b.line([x,h,-.36],[x+.06,h+.015,.38],.068,accent);
        }
      }
      break;
    case 'bowl': case 'jar': case 'shell':
      if (form==='shell'){
        b.piece('cup','wood',color,0,.60,0,1.16,1.18,1.0,Math.PI*.67);
        ring(0,.37,.45,.44,.16,0,accent);
      }else{
        const jar=form==='jar';
        b.piece('cup','stone',color,0,0,0,jar ? .84:1.40,jar ? 1.75:.69,jar ? .84:1.20);
        b.piece('oval','gem',accent,0,jar ? .78 : .255,0,jar ? .46:.83,.015,jar ? .46:.72);
        if(jar) for(const side of [-1,1]) b.piece('hoop','stone',color,side*.54,.64,0,.17,.24,.13);
      }
      break;
    case 'ribs': case 'nest': case 'pods': case 'litter': case 'fungi':
      if(form==='ribs'){
        b.line([-1.22,.20,0],[1.16,.41,0],.09,accent);
        for(let i=0;i<8;i++) {
          const x=-1+i*.28,s=.29+.13*Math.sin(i*.62);
          for(const k of [-1,1]){
            b.line([x,.32,0],[x-.048,.57,k*s],.041,color);
            b.line([x-.048,.57,k*s],[x+.002,.28,k*s*1.26],.035,color);
          }
        }
      }else if(form==='fungi'){
        b.line([-.20,0,0],[.13,1.34,.04],.30,'#75664f');
        for (let i=0;i<8;i++){
          const a=i*2.4,x=.29*Math.cos(a),z=.29*Math.sin(a),h=.13+i*.15;
          b.piece('oval','stone',accent,x,h,z,.41,.075,.36,0,a);
          b.piece('oval','accent',color,x*.90,h+.050,z*.90,.34,.075,.28,0,a);
        }
      }else if(form==='nest'){
        for(let i=0;i<19;i++) {
          const a=i*TAU/19,r=.67+rand()*.10;
          b.line([Math.cos(a)*r,.18+rand()*.10,Math.sin(a)*r],[Math.cos(a+.50)*r,.12+rand()*.13,Math.sin(a+.50)*r],.055,color);
        }
        for(let i=0;i<3;i++)b.piece('oval','stone',accent,Math.cos(i*2.4)*.24,.15,Math.sin(i*2.4)*.24,.14,.20,.14,.3,i);
      }else if(form==='litter'){
        for(let i=0;i<24;i++){
          const a=i*2.4,r=rand()*1.05;
          b.piece('broad','leaf',i%3 ? color:accent,r*Math.cos(a),.07+rand()*.05,r*Math.sin(a),.75,.58,.38,1.5,a);
        }
      }else{
        for(let i=0;i<8;i++){
          const a=i*2.4,r=.22*Math.sqrt(i),s=.14+rand()*.13;
          b.piece('bulb','stone',i%4 ? color:accent,r*Math.cos(a),s*.67,r*Math.sin(a),s,s*1.40,s,.73,a);
        }
      }
      break;
    case 'ladder': case 'steps': case 'relic': case 'ring': case 'tripod':
      if(form==='ladder'){
        for(const x of [-.37,.37])b.line([x,0,.47],[x,1.88,-.43],.067,color);
        for(let i=0;i<7;i++) b.line([-.39,.14+i*.25,.41-i*.12],[.39,.14+i*.25,.41-i*.12],.052,accent);
      }else if(form==='steps'){
        for(let i=0;i<6;i++)rock(-1.22+i*.48,.10+i*.055,Math.sin(i*.75)*.37,.45,.17,.45,i%3 ? color:accent);
      }else if(form==='ring'){
        ring(.04,1.13,0,1.13,-.25,-.30,color,'stone');
        ring(.04,1.13,.052,.99,-.25,-.30,accent,'gem');
        rock(-.90,.16,.09,.63,.36,.53);
      }else{
        for(let i=0;i<3;i++){
          const a=i*TAU/3,r=form==='relic' ? .47 : .95;
          b.line([Math.cos(a)*r,0,Math.sin(a)*r],[0,1.49,0],.11,color,'stone');
        }
        b.piece('crystal','gem',accent,0,1.53,0,.32,.69,.32);
        ring(0,1.73,0,.47,.75,.22,accent,'gem');
      }
      break;
  }
}
