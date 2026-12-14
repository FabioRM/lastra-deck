import * as THREE from '../../node_modules/three/build/three.module.js';
import { bractGeometry, cactusGeometry, crystalGeometry, erodedStone, foliageSpray, epiphyteGeometry, carpetGeometry, mossGeometry, woodGeometry } from './habitat-natural-geometry.mjs';

import { stemGeometry } from './habitat-garden.mjs';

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
  let photo;
  const material=resources.keep(new THREE.MeshStandardMaterial({
    color:0xffffff,roughness:({gem:.23,obsidian:.18,leaf:.43,cactus:.40,wood:.86,bed:.96})[style] ?? .88,
    metalness:style==='gem' ? .08 : 0,flatShading:style==='gem',
    side:leaf || style==='wood' || style==='sprig' || style==='bract' || style==='moss' ? THREE.DoubleSide : THREE.FrontSide,vertexColors:leaf || style==='moss' || style==='lining',
  }));
  material.userData.habitatFinish=({wood:'wood',lining:'wood',leaf:'leaf',sprig:'leaf',bract:'leaf',canopy:'leaf',
    moss:'leaf',cactus:'leaf',bed:'sediment',gem:'crystal',obsidian:'crystal',accent:'leaf'})[style] ?? 'stone';
  material.userData.setSurfaceMaps = maps => {
    photo=({bed:maps.ground,stone:maps.rock,wood:maps.bark,lining:maps.bark,leaf:maps.leaf,canopy:maps.leaf,cactus:maps.leaf})[style];
    material.map=(style==='sprig' ? maps.foliage : style==='scanned' ? maps.boulderMap : null) ?? null;
    material.alphaTest=style==='sprig' && material.map ? .32 : 0;
    material.needsUpdate=true;
  };
  material.userData.setSurfaceMaps(textures);
  material.defaultAttributeValues={habitatStem:[0,0,0,0]};
  material.customProgramCacheKey=()=> 'landscape-'+style+(uniforms.habitatMoss?'/paludarium':'')+(uniforms.habitatAlien?'/alien':'')+(photo?'/surface':'');
  material.onBeforeCompile=(shader)=>{
    Object.assign(shader.uniforms,uniforms);
    shader.uniforms.habitatNeon??={value:1}; shader.uniforms.habitatRealism??={value:0};
    shader.uniforms.habitatNeonA??={value:new THREE.Color('#2cff8c')}; shader.uniforms.habitatNeonB??={value:new THREE.Color('#2a9bff')};
    if(photo) shader.uniforms.landSurface={value:photo};
    // Rocks, trunks and furniture that shade the ground also shelter the plants around them from the wind.
    const shelter=uniforms.habitatShadeMap ? `uniform sampler2D habitatShadeMap; uniform vec4 habitatShadeUV;
      float habitatShelter(vec3 root) {
        vec3 rootWorld=(modelMatrix*vec4(root,1.)).xyz;
        return mix(.38,1.,texture2D(habitatShadeMap,rootWorld.xz*habitatShadeUV.xy+habitatShadeUV.zw).r);
      }` : 'float habitatShelter(vec3 root) { return 1.; }';
    shader.vertexShader='attribute vec4 habitatStem; uniform vec4 habitatContacts[12]; uniform float habitatContactSize[12]; varying vec3 landPoint;\nvarying vec3 landLocal;\nvarying vec2 landUv;\nuniform float habitatTime,habitatWind;\n'+shelter+'\n'+shader.vertexShader.replace(
      '#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      #ifdef USE_INSTANCING
      if(habitatStem.w>0.) {
        // The gust that bends a plant (below) also tilts its surfaces, so the sheen of a leaf travels
        // with the bend. A horizontal shift that grows with height tilts the normal by its slope.
        vec4 rootedN=instanceMatrix*vec4(position,1.);
        float h=clamp(abs(rootedN.y-habitatStem.y),0.,4.);
        float front=habitatTime*.84-dot(habitatStem.xz,vec2(.34,.21));
        float gust=smoothstep(.03,.94,sin(front*.53)+.32*sin(front*.87+.7));
        float strength=habitatStem.w*habitatWind*habitatShelter(habitatStem.xyz);
        float bend=h*h/(1.+h)*strength, rate=(h*h+2.*h)/((1.+h)*(1.+h))*strength;
        float wave=.70+.30*sin(front-h*.65);
        vec3 slope=vec3(.76,.0,.31)*gust*(rate*wave-bend*.195*cos(front-h*.65));
        vec3 localSlope=inverse(mat3(instanceMatrix))*slope*length(instanceMatrix[1].xyz);
        objectNormal.y-=localSlope.x*objectNormal.x+localSlope.z*objectNormal.z;
      }
      #endif`).replace(
      '#include <begin_vertex>', `#include <begin_vertex>
      vec4 rooted=vec4(position,1.);
      #ifdef USE_INSTANCING
      rooted=instanceMatrix*rooted;
      #endif
      landPoint=(modelMatrix*rooted).xyz; landLocal=position; landUv=uv;
      #ifdef USE_INSTANCING
      if(habitatStem.w>0.) {
        // All pieces of one plant sample the same gust at the root. Height
        // delays the tips and progressively increases the bend of the stalk.
        // Distance from the root, above it for a plant, below it for a hanging vine.
        float h=clamp(abs(rooted.y-habitatStem.y),0.,4.);
        float front=habitatTime*.84-dot(habitatStem.xz,vec2(.34,.21));
        float gust=smoothstep(.03,.94,sin(front*.53)+.32*sin(front*.87+.7));
        float bend=h*h/(1.+h)*habitatStem.w*habitatWind*habitatShelter(habitatStem.xyz);
        vec3 drift=vec3(.76,.0,.31)*bend*gust*(.70+.30*sin(front-h*.65));
        vec3 rootWorld=(modelMatrix*vec4(habitatStem.xyz,1.)).xyz;
        for(int i=0;i<12;i++) {
          vec3 away=rootWorld-habitatContacts[i].xyz;
          // A swimmer brushing the upper leaves can be far above the root.
          away.y+=clamp(-away.y,0.,h);
          float age=habitatTime-habitatContacts[i].w, size=habitatContactSize[i];
          // A larger animal parts the plants further and from further away; a beetle barely stirs them.
          float reach=1.22*sqrt(size);
          if(age<1.15 && dot(away,away)<1.50*size) {
            float impulse=sin(age*12.)*exp(-age*4.6)*(1.-smoothstep(.05,reach,length(away)));
            drift.xz+=away.xz/max(.16,length(away.xz))*impulse*h*habitatStem.w*size;
          }
        }
        transformed+=inverse(mat3(instanceMatrix))*drift;
      } else if(habitatStem.w<-1.5) {
        // Furniture that answers a passing animal: a liana sags under its weight (-2), a fallen leaf
        // lifts and drops back (-3), the outer fibres of a nest shiver (-4).
        vec3 world=(modelMatrix*rooted).xyz;
        vec3 push=vec3(0.);
        for(int i=0;i<12;i++) {
          float age=habitatTime-habitatContacts[i].w, size=habitatContactSize[i];
          vec3 offset=world-habitatContacts[i].xyz;
          float reach=length(offset.xz)/sqrt(size);
          if(age<0. || age>2.4 || abs(offset.y)>.9) continue;
          if(habitatStem.w>-2.5) push.y-=.085*size*exp(-age*1.6)*(1.-smoothstep(.12,1.1,reach))*(.6+.4*cos(age*7.));
          else if(habitatStem.w>-3.5) push.y+=.07*min(1.6,size)*max(0.,sin(age*8.))*exp(-age*3.2)*(1.-smoothstep(.05,.42,reach));
          else if(habitatStem.w<-4.5) push.y-=.06*min(1.8,size)*(1.-exp(-age*9.))*exp(-age*1.4)*(1.-smoothstep(.1,.7,reach));
          else push.xz+=offset.xz/max(.08,length(offset.xz))*.035*size*sin(age*15.)*exp(-age*4.)*(1.-smoothstep(.1,.7,reach));
        }
        transformed+=inverse(mat3(instanceMatrix))*push;
      } else if(habitatStem.w<0.) {
        float waterPhase=habitatTime*.77+dot(rooted.xz,vec2(1.40,2.77));
        vec3 bob=vec3(.007*cos(waterPhase),.014*sin(waterPhase),0.);
        // Water in a pool or bowl ripples around an animal that wades or drinks at it.
        vec3 world=(modelMatrix*rooted).xyz;
        for(int i=0;i<12;i++) {
          float age=habitatTime-habitatContacts[i].w, size=habitatContactSize[i];
          float r=length(world.xz-habitatContacts[i].xz)/sqrt(size), rim=r-.9*age;
          if(age>=0. && age<1.6 && abs(world.y-habitatContacts[i].y)<.7) bob.y+=.02*size*sin(16.*rim)*exp(-6.*rim*rim-2.2*age);
        }
        transformed+=inverse(mat3(instanceMatrix))*bob;
      }
      #endif
      ${leaf || style==='sprig' ? 'transformed.x += .022*max(position.y,0.)*landUv.y*sin(habitatTime*1.6+landPoint.x*.52+landPoint.z*.21-landUv.y*.9);' : ''}
      ${uniforms.habitatAlien && (style==='accent' || leaf) ? `
      #ifdef USE_INSTANCING
      vec3 seat=instanceMatrix[3].xyz;
      ${style==='accent' ? `// The rims of pods and polyps contract and relax around their fixed base.
      float squeeze=pow(max(0.,sin(habitatTime*1.05+seat.x*.73+seat.z*.41)),3.);
      transformed.xz*=1.-.16*squeeze;` : `// Blades and fans open and close slowly about their hinge.
      float opening=.5+.5*sin(habitatTime*.33+seat.x*.37+seat.z*.29);
      transformed.x*=.80+.20*opening;`}
      #endif` : ''}`);
    const detail = {
      lining:`vec2 wall=landPoint.xy;
        float furrow=landNoise(vec2(wall.x*4.6,wall.y*.8))+.45*landNoise(vec2(wall.x*11.,wall.y*2.1));
        float grain=landNoise(wall*23.);
        diffuseColor.rgb*=.74+.26*furrow+.12*grain;
        // A few rivulets of water trickle down the cork, darkening it and glinting as they run.
        float lane=landNoise(vec2(floor(wall.x*1.3),7.));
        float rill=step(.72,lane)*(1.-smoothstep(.03,.11,abs(fract(wall.x*1.3+.15*sin(wall.y*1.7))-.5)));
        float drops=pow(fract(wall.y*.55+habitatTime*.32+lane*7.),7.);
        diffuseColor.rgb*=1.-.3*rill;`,
      bed:`vec3 slopeNormal=normalize(cross(dFdx(landPoint),dFdy(landPoint)));
        float steep=1.-smoothstep(.4,.8,abs(slopeNormal.y));
        vec2 p=mix(landPoint.xz,vec2(landPoint.x+landPoint.z*.35,landPoint.y*1.2),steep);
        float soilPatch=landNoise(p*.36)+.48*landNoise(p*.94);
        float grains=landNoise(p*18.);
        float furrow=sin(p.y*4.+sin(p.x*.77)*2.+sin(p.x*.32-p.y*.31)*1.8);
        diffuseColor.rgb*=.64+.40*soilPatch+.14*grains+.05*furrow;
        diffuseColor.rgb=mix(diffuseColor.rgb, diffuseColor.rgb*vec3(.76,.79,.64),smoothstep(.85,1.15,soilPatch)*.68);
        float shade=texture2D(habitatShadeMap,p*habitatShadeUV.xy+habitatShadeUV.zw).r;
        float dapple=landNoise(p*.65)+.39*landNoise(p*2.9);
        // The shade map lies flat on the ground: on a steep face it means nothing, and the flecks of sun soften.
        shade=mix(shade,1.,steep);
        diffuseColor.rgb*=mix(vec3(.78,.80,.81),vec3(1.),shade);
        diffuseColor.rgb*=mix(vec3(1.),mix(vec3(.61,.71,.67),vec3(1.16,1.10,.91),smoothstep(.69,1.0,dapple)),habitatCanopy*(1.-.6*steep));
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
    const relief={
      bed:['float surfaceHeight=.55*landNoise(p*23.)+.45*landNoise(p*61.);','.020'],
      stone:['float surfaceHeight=.45*landNoise(p*8.)+.35*landNoise(p*29.)+.10*strata;','.050'],
      cactus:['float surfaceHeight=.5+.5*cos(a*12.)-.6*rim;','.030'],
      wood:['float surfaceHeight=.6*bark+.4*landNoise(landPoint.xz*9.+landPoint.y*3.);','.040'],
      moss:['float surfaceHeight=landNoise(landPoint.xz*34.+landPoint.y*9.);','.030'],
      lining:['float surfaceHeight=.7*furrow+.3*grain;','.045'],
    };
    const texCoords=style==='bed' ? 'p*.75' : style==='wood' ? 'vec2(landUv.x*1.75,landUv.y*1.40+landPoint.y*.32)' :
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
    const terrainUniforms='uniform float habitatWaterLevel;\n'+(style==='bed' ? 'uniform sampler2D habitatShadeMap; uniform vec4 habitatShadeUV; uniform float habitatCanopy; uniform float habitatTime;\n#define habitatClock habitatTime\n' : '');
    const receivesGlow=uniforms.habitatLightMap && ['bed','stone','scanned','wood','leaf'].includes(style);
    const mossy=uniforms.habitatMoss && ['wood','stone','scanned'].includes(style);
    const mossLayer=mossy?`
      vec3 worldNormal=normalize(cross(dFdx(landPoint),dFdy(landPoint)));
      float fleck=landNoise(landPoint.xy*32.+landPoint.z*21.);
      float tuft=landNoise(landPoint.xz*2.8+landPoint.y*1.6)+.38*fleck;
      float crown=smoothstep(.04,.77,worldNormal.y+.37*tuft-.21);
      float living=smoothstep(habitatWaterLevel-.12,habitatWaterLevel+.32,landPoint.y)
        *crown*smoothstep(.53,1.05,tuft)*min(1.,habitatMoss*1.8);
      diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.021,.055,.009),vec3(.115,.19,.021),.23+.62*fleck),living*.92);`:'';
    const poolDepth=uniforms.habitatMoss && ['bed','wood','stone','scanned'].includes(style)?`
      float submersion=smoothstep(.05,1.4,habitatWaterLevel-landPoint.y);
      float distanceInWater=1.-smoothstep(-2.8,4.2,landPoint.z);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.13,.22,.21),submersion*distanceInWater);
      `:'';
    const glowUniforms=receivesGlow?'uniform sampler2D habitatLightMap; uniform vec4 habitatLightUV;':'';
    shader.fragmentShader=(mossy?'uniform float habitatMoss;':'')+glowUniforms+'\nvarying vec3 landPoint;\nvarying vec3 landLocal;\nvarying vec2 landUv;\nuniform float habitatGlow;\nuniform vec3 habitatFluorescence;\n'
      +'uniform float habitatNeon, habitatRealism;\nuniform vec3 habitatNeonA, habitatNeonB;\n'+(style==='bed' ? '' : 'uniform float habitatTime;\n')+terrainUniforms+
      'uniform float habitatDay;\nuniform float habitatRain;\n'+(photo?'uniform sampler2D landSurface;\n':'')+organicNoise+'\n'+shader.fragmentShader
      .replace('#include <color_fragment>','#include <color_fragment>\n'+(detail[style] || '')+photoDetail+mossLayer+poolDepth)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        ${['stone','scanned','wood'].includes(style) ? `float wet=1.-smoothstep(-.02,.17,landPoint.y-habitatWaterLevel);
          ${style==='wood' && uniforms.habitatCanopy.value>=.6 ? `wet=max(wet,.72*smoothstep(.22,.85,landNoise(landPoint.xz*1.6+landPoint.y*.46))
            *(1.-.55*smoothstep(.15,4.,landPoint.y)));` : ''}
          roughnessFactor=mix(roughnessFactor,${mossy?'.36':'.24'},wet); diffuseColor.rgb*=1.-.24*wet;` : ''}
        ${style==='stone' ? 'roughnessFactor*=.90+.16*landNoise(landPoint.xy*6.+landPoint.z*3.);' : ''}
        ${style==='lining' ? 'roughnessFactor=mix(roughnessFactor,.12+.2*(1.-drops),rill);' : ''}
        ${style==='cactus' ? `float cuticle=.5+.5*cos(atan(landLocal.z,landLocal.x)*12.);
          roughnessFactor=mix(roughnessFactor*1.25,roughnessFactor*.82,cuticle);` : ''}
        // Rain darkens every surface a little and leaves it glossy.
        roughnessFactor=mix(roughnessFactor,roughnessFactor*.42+.05,habitatRain*.85);
        diffuseColor.rgb*=1.-.16*habitatRain;`)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        ${!photo && relief[style] ? `
        // Without the photographic maps each surface keeps its own grain and profile: fine grains in the
        // soil, weathered grain and strata in the rock, ribs and areoles on the waxy cactus.
        ${relief[style][0]}
        vec3 dpX=dFdx(-vViewPosition),dpY=dFdy(-vViewPosition);
        vec3 reliefX=cross(dpY,normal),reliefY=cross(normal,dpX);
        float determinant=dot(dpX,reliefX);
        normal=normalize(normal*max(abs(determinant),.0000001)-sign(determinant)*
          (dFdx(surfaceHeight)*reliefX+dFdy(surfaceHeight)*reliefY)*${relief[style][1]});` : ''}
        ${photo ? `vec3 dpX=dFdx(-vViewPosition),dpY=dFdy(-vViewPosition);
          vec3 reliefX=cross(dpY,normal),reliefY=cross(normal,dpX);
          float determinant=dot(dpX,reliefX);
          normal=normalize(normal*max(abs(determinant),.0000001)-sign(determinant)*
            (dFdx(surfaceHeight)*reliefX+dFdy(surfaceHeight)*reliefY)*${leaf?'.012':style==='bed'?'.055':'.084'});`:''}`)
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        ${receivesGlow ? `vec3 pool=texture2D(habitatLightMap,landPoint.xz*habitatLightUV.xy+habitatLightUV.zw).rgb;
          float height=max(0.,landPoint.y-.38);
          totalEmissiveRadiance+=pool*habitatGlow*(.025+.22*diffuseColor.rgb)*(1.+.8*habitatRealism)/(1.+height*height);` : ''}
        ${uniforms.habitatAlien && style==='wood' ? `
        // A signal climbs each stem and vine from its root, visible by day and brighter at night.
        float climb=fract(landPoint.y*.55-habitatTime*.32+landNoise(landPoint.xz*.45)*2.7);
        float signal=exp(-pow((climb-.5)*7.,2.));
        totalEmissiveRadiance+=habitatNeonB*signal*(.05+.55*habitatGlow);` : ''}
        ${uniforms.habitatAlien && style==='accent' ? `
        // Pods and polyp rims glow with a slow pulse, each on its own beat.
        totalEmissiveRadiance+=diffuseColor.rgb*(.04+.5*habitatGlow)*pow(.5+.5*sin(habitatTime*1.05+landPoint.x*.73+landPoint.z*.41),4.);` : ''}
        ${style==='accent'||style==='gem'||style==='bract' ? `float edge=pow(1.-abs(dot(normal,normalize(vViewPosition))),1.28);
          float fiber=pow(max(0.,cos(landLocal.y*33.+landLocal.x*9.+landLocal.z*4.)),13.);
          totalEmissiveRadiance+=diffuseColor.rgb*habitatGlow*(.17+.80*edge+.27*fiber)${style==='bract' ? '*(1.-.85*habitatRealism)' : ''};` : ''}
        ${style==='lining' ? 'totalEmissiveRadiance+=vec3(.9,.95,1.)*rill*drops*.10*habitatDay;' : ''}
        ${leaf ? `float veins=exp(-abs(landLocal.x)*104.)+.44*pow(max(0.,cos(landLocal.y*71.-abs(landLocal.x)*112.)),19.);
          totalEmissiveRadiance+=habitatFluorescence*habitatGlow*veins*(.18+.32*landLocal.y)*(1.-.85*habitatRealism);` : ''}
        ${style==='stone' ? `float seam=abs(sin(landPoint.y*5.7+landPoint.x*.34+landNoise(landPoint.xz*1.17)*5.));
          float patina=smoothstep(.57,.84,landNoise(landPoint.xz*3.+landPoint.y));
          totalEmissiveRadiance+=habitatFluorescence*habitatGlow*patina*exp(-seam*26.)*.54*(1.-.85*habitatRealism);` : ''}
        ${leaf ? `
        // Vivid night glow, as in the aquarium: neon veins and rims on leaves, crusts along the seams of
        // rock, fungal strands on wood, mycelium in the soil and spores in the moss. Colonies come and go
        // across the scenery, so not every plant lights up. Realistic light leaves this out.
        if(habitatGlow>0. && habitatNeon>0.) {
          float neon=habitatGlow*habitatNeon;
          float hueMix=smoothstep(-.55,.75,sin(landPoint.x*.41+landPoint.z*.33+sin(landPoint.z*.57)*1.3));
          vec3 neonHue=mix(habitatNeonA,habitatNeonB,hueMix)
            *(.90+.10*sin(habitatTime*.57+landPoint.x*.43-landPoint.y*.87+landPoint.z*.34));
          float colony=smoothstep(.18,.86,landNoise(landPoint.xz*.21+3.7));
          float across=abs(landUv.x*2.-1.), along=landUv.y;
          float blade=smoothstep(.025,.43,along);
          float rib=(1.-smoothstep(.027,.16,across))*(1.-along*.33);
          float rimLight=smoothstep(.82,.99,across)*smoothstep(.34,.96,along);
          float ribs=abs(sin((along-.13*sqrt(across+.006))*27.));
          float vein=(1.-smoothstep(.060,.28,ribs))*smoothstep(.02,.18,across)*(1.-across);
          totalEmissiveRadiance+=neon*(.30+.70*colony)*blade*neonHue*(.04+1.10*rib+.30*vein+1.05*rimLight);
        }` : ''}
        ${style==='sprig'||style==='moss' ? `
        // Vivid night glow, as in the aquarium: neon veins and rims on leaves, crusts along the seams of
        // rock, fungal strands on wood, mycelium in the soil and spores in the moss. Colonies come and go
        // across the scenery, so not every plant lights up. Realistic light leaves this out.
        if(habitatGlow>0. && habitatNeon>0.) {
          float neon=habitatGlow*habitatNeon;
          float hueMix=smoothstep(-.55,.75,sin(landPoint.x*.41+landPoint.z*.33+sin(landPoint.z*.57)*1.3));
          vec3 neonHue=mix(habitatNeonA,habitatNeonB,hueMix)
            *(.90+.10*sin(habitatTime*.57+landPoint.x*.43-landPoint.y*.87+landPoint.z*.34));
          float colony=smoothstep(.18,.86,landNoise(landPoint.xz*.21+3.7));
          vec2 cellPoint=landPoint.xz*5.3+landPoint.y*2.1, cellIndex=floor(cellPoint);
          vec2 cellSeed=fract(sin(vec2(dot(cellIndex,vec2(19.31,73.17)),dot(cellIndex,vec2(51.37,27.23))))*4375.41);
          float spore=(1.-smoothstep(.05,.20,length(fract(cellPoint)-(.2+.6*cellSeed))))*step(.55,cellSeed.y);
          totalEmissiveRadiance+=neon*neonHue*1.*(colony*.05+spore*1.6*(.8+.2*sin(habitatTime*(.5+cellSeed.x)+cellSeed.y*6.28)));
        }` : ''}
        ${style==='canopy' ? `
        // Vivid night glow, as in the aquarium: neon veins and rims on leaves, crusts along the seams of
        // rock, fungal strands on wood, mycelium in the soil and spores in the moss. Colonies come and go
        // across the scenery, so not every plant lights up. Realistic light leaves this out.
        if(habitatGlow>0. && habitatNeon>0.) {
          float neon=habitatGlow*habitatNeon;
          float hueMix=smoothstep(-.55,.75,sin(landPoint.x*.41+landPoint.z*.33+sin(landPoint.z*.57)*1.3));
          vec3 neonHue=mix(habitatNeonA,habitatNeonB,hueMix)
            *(.90+.10*sin(habitatTime*.57+landPoint.x*.43-landPoint.y*.87+landPoint.z*.34));
          float colony=smoothstep(.18,.86,landNoise(landPoint.xz*.21+3.7));
          vec2 cellPoint=landPoint.xz*5.3+landPoint.y*2.1, cellIndex=floor(cellPoint);
          vec2 cellSeed=fract(sin(vec2(dot(cellIndex,vec2(19.31,73.17)),dot(cellIndex,vec2(51.37,27.23))))*4375.41);
          float spore=(1.-smoothstep(.05,.20,length(fract(cellPoint)-(.2+.6*cellSeed))))*step(.55,cellSeed.y);
          totalEmissiveRadiance+=neon*neonHue*.5*(colony*.05+spore*1.6*(.8+.2*sin(habitatTime*(.5+cellSeed.x)+cellSeed.y*6.28)));
        }` : ''}
        ${style==='stone'||style==='scanned' ? `
        // Vivid night glow, as in the aquarium: neon veins and rims on leaves, crusts along the seams of
        // rock, fungal strands on wood, mycelium in the soil and spores in the moss. Colonies come and go
        // across the scenery, so not every plant lights up. Realistic light leaves this out.
        if(habitatGlow>0. && habitatNeon>0.) {
          float neon=habitatGlow*habitatNeon;
          float hueMix=smoothstep(-.55,.75,sin(landPoint.x*.41+landPoint.z*.33+sin(landPoint.z*.57)*1.3));
          vec3 neonHue=mix(habitatNeonA,habitatNeonB,hueMix)
            *(.90+.10*sin(habitatTime*.57+landPoint.x*.43-landPoint.y*.87+landPoint.z*.34));
          float colony=smoothstep(.18,.86,landNoise(landPoint.xz*.21+3.7));
          vec3 rockPoint=landLocal;
          float fold=rockPoint.x*2.8+rockPoint.z*2.3+rockPoint.y*3.9+sin(rockPoint.z*4.9-rockPoint.y*1.7)+.48*sin(rockPoint.x*7.4+rockPoint.z*3.1);
          float crack=1.-smoothstep(.048,.22,abs(sin(fold*3.6)));
          float crust=smoothstep(.35,.91,sin(rockPoint.x*4.3+rockPoint.z*2.2+sin(rockPoint.y*4.1))*.7+cos(rockPoint.y*4.8+rockPoint.z*3.6)*.52);
          totalEmissiveRadiance+=neon*neonHue*crust*(.06+crack*1.15)*(.45+.55*colony);
        }` : ''}
        ${style==='wood' ? `
        // Vivid night glow, as in the aquarium: neon veins and rims on leaves, crusts along the seams of
        // rock, fungal strands on wood, mycelium in the soil and spores in the moss. Colonies come and go
        // across the scenery, so not every plant lights up. Realistic light leaves this out.
        if(habitatGlow>0. && habitatNeon>0.) {
          float neon=habitatGlow*habitatNeon;
          float hueMix=smoothstep(-.55,.75,sin(landPoint.x*.41+landPoint.z*.33+sin(landPoint.z*.57)*1.3));
          vec3 neonHue=mix(habitatNeonA,habitatNeonB,hueMix)
            *(.90+.10*sin(habitatTime*.57+landPoint.x*.43-landPoint.y*.87+landPoint.z*.34));
          float colony=smoothstep(.18,.86,landNoise(landPoint.xz*.21+3.7));
          vec3 grainPoint=landLocal;
          float fibre=sin(grainPoint.x*7.3+grainPoint.z*8.6+grainPoint.y*.69+1.7*sin(grainPoint.y*1.2+grainPoint.x*.72));
          float strand=1.-smoothstep(.064,.27,abs(fibre));
          float growth=smoothstep(-.29,.82,sin(grainPoint.y*3.8+grainPoint.z*1.9)+.38*sin(grainPoint.x*4.1+grainPoint.y*.6));
          totalEmissiveRadiance+=neon*neonHue*growth*(strand+.014)*(.40+.60*colony);
        }` : ''}
        ${style==='bed' ? `
        // Vivid night glow, as in the aquarium: neon veins and rims on leaves, crusts along the seams of
        // rock, fungal strands on wood, mycelium in the soil and spores in the moss. Colonies come and go
        // across the scenery, so not every plant lights up. Realistic light leaves this out.
        if(habitatGlow>0. && habitatNeon>0.) {
          float neon=habitatGlow*habitatNeon;
          float hueMix=smoothstep(-.55,.75,sin(landPoint.x*.41+landPoint.z*.33+sin(landPoint.z*.57)*1.3));
          vec3 neonHue=mix(habitatNeonA,habitatNeonB,hueMix)
            *(.90+.10*sin(habitatTime*.57+landPoint.x*.43-landPoint.y*.87+landPoint.z*.34));
          float colony=smoothstep(.18,.86,landNoise(landPoint.xz*.21+3.7));
          vec2 soil=landPoint.xz;
          float shoal=sin(soil.y*1.15+soil.x*.38+2.2*sin(soil.x*.62)+.61*sin(soil.y*.82-soil.x*.28));
          float hollow=smoothstep(-.53,.81,sin(soil.x*.43+soil.y*.19)*cos(soil.y*.37));
          vec2 soilCell=soil*3.1, soilIndex=floor(soilCell);
          vec2 soilSeed=fract(sin(vec2(dot(soilIndex,vec2(19.31,73.17)),dot(soilIndex,vec2(51.37,27.23))))*4375.41);
          float pin=(1.-smoothstep(.039,.155,length(fract(soilCell)-(.18+.64*soilSeed))))*(.29+soilSeed.y);
          float glint=.81+.19*sin(soilSeed.x*6.28+habitatTime*(.44+soilSeed.y*.36));
          totalEmissiveRadiance+=neon*neonHue*smoothstep(.20,.93,shoal)*hollow*(.035+pin*glint*1.8)*(1.-smoothstep(-6.,-26.,landPoint.z));
        }` : ''}
        ${style==='cactus' ? `
        // Vivid night glow, as in the aquarium: neon veins and rims on leaves, crusts along the seams of
        // rock, fungal strands on wood, mycelium in the soil and spores in the moss. Colonies come and go
        // across the scenery, so not every plant lights up. Realistic light leaves this out.
        if(habitatGlow>0. && habitatNeon>0.) {
          float neon=habitatGlow*habitatNeon;
          float hueMix=smoothstep(-.55,.75,sin(landPoint.x*.41+landPoint.z*.33+sin(landPoint.z*.57)*1.3));
          vec3 neonHue=mix(habitatNeonA,habitatNeonB,hueMix)
            *(.90+.10*sin(habitatTime*.57+landPoint.x*.43-landPoint.y*.87+landPoint.z*.34));
          float colony=smoothstep(.18,.86,landNoise(landPoint.xz*.21+3.7));
          totalEmissiveRadiance+=neon*neonHue*(.03+1.3*rim)*(.5+.5*colony);
        }` : ''}
        ${style==='accent'||style==='gem'||style==='bract' ? `
        // Vivid night glow, as in the aquarium: neon veins and rims on leaves, crusts along the seams of
        // rock, fungal strands on wood, mycelium in the soil and spores in the moss. Colonies come and go
        // across the scenery, so not every plant lights up. Realistic light leaves this out.
        if(habitatGlow>0. && habitatNeon>0.) {
          float neon=habitatGlow*habitatNeon;
          float hueMix=smoothstep(-.55,.75,sin(landPoint.x*.41+landPoint.z*.33+sin(landPoint.z*.57)*1.3));
          vec3 neonHue=mix(habitatNeonA,habitatNeonB,hueMix)
            *(.90+.10*sin(habitatTime*.57+landPoint.x*.43-landPoint.y*.87+landPoint.z*.34));
          float colony=smoothstep(.18,.86,landNoise(landPoint.xz*.21+3.7));
          totalEmissiveRadiance+=neon*mix(diffuseColor.rgb*2.2,neonHue,.35)*(.25+1.1*edge);
        }` : ''}
      `);
  };
  return material;
}

export function habitatForms(resources, uniforms,textures={},referenceMaterials=false) {
  const geometries = new Map(), materials = new Map();
  const sprays = [];
  const shapes = {
    stone:erodedStone,boulder:()=>erodedStone('round'),chip:()=>erodedStone('chip'),mesa:()=>erodedStone('mesa'),slate:()=>erodedStone('slate'),
    chimney:()=>erodedStone('chimney'),scan:()=>textures.boulderGeometry || erodedStone(),
    bulb:()=>cactusGeometry(false),column:()=>cactusGeometry(true),oval:()=>new THREE.SphereGeometry(1,12,8),petal:()=>new THREE.SphereGeometry(1,8,5),
    bract:bractGeometry,pitcher:()=>new THREE.LatheGeometry([[.08,0],[.45,.07],[.70,.22],[.69,.41],[.45,.67],
      [.44,.83],[.58,.95],[.68,.97],[.66,.91],[.53,.88],[.35,.76],[.22,.55]].map(([x,y])=>new THREE.Vector2(x,y)),18),
    moss:mossGeometry,carpet:carpetGeometry,epiphyte:epiphyteGeometry,crown:()=>erodedStone('chip'),spray:foliageSpray,rod:()=>woodGeometry('twig'),limb:()=>woodGeometry('limb'),
    buttress:()=>woodGeometry('buttress'),stem:()=>woodGeometry('stem'),tube:()=>woodGeometry('tube'),crystal:crystalGeometry,
    block:()=>new THREE.BoxGeometry(1,1,1), hoop:()=>new THREE.TorusGeometry(1,.15,8,24),
    cup:()=>new THREE.LatheGeometry([[.20,0],[.54,.06],[.72,.38],[.74,.51],[.64,.52],[.55,.29],[.25,.18]]
      .map(([x,y])=>new THREE.Vector2(x,y)),18),
    blade:()=>bladeGeometry('blade'), broad:()=>bladeGeometry('broad'), heart:()=>bladeGeometry('heart'),
    ribbon:()=>stemGeometry('ribbon'), whorl:()=>stemGeometry('whorl'), pairedStem:()=>stemGeometry('pairedStem'), crozier:()=>stemGeometry('crozier'),
    fern:()=>bladeGeometry('fern'), fan:()=>bladeGeometry('fan'),
  };
  const getMaterial=(id)=>{
    if (!materials.has(id)) {
      const material=surface(resources,id,uniforms,textures);
      if(referenceMaterials) {
        material.roughness=id==='gem'?.31:id==='leaf'?.57:.88;
        material.metalness=id==='gem'?.18:0;
      }
      materials.set(id,material);
    }
    return materials.get(id);
  };
  function withStem(surfaceGeometry,stem) {
    if(!stem) return surfaceGeometry;
    const geometry=resources.keep(new THREE.InstancedBufferGeometry());
    geometry.setIndex(surfaceGeometry.index);
    for(const [name,attribute] of Object.entries(surfaceGeometry.attributes)) geometry.setAttribute(name,attribute);
    geometry.setAttribute('habitatStem',stem);
    return geometry;
  }
  function batch(parent,obstacles,emitters,plants) {
    // One representative luminous surface per plant or rock cluster. The
    // anchor is local so rotating or scaling an editor decoration moves its light.
    let emitter, largest=0;
    const groups=new Map();
    let flexibility=0,plant,plantId;
    const root=new THREE.Object3D(),part=new THREE.Object3D(),delta=new THREE.Vector3(),q=new THREE.Quaternion();
    function piece(shape,style,color,x,y,z,sx,sy,sz,rx=0,ry=0,rz=0) {
      const scale=root.scale.x;
      if(plants && (['leaf','sprig','moss'].includes(style) || plantId && ['cactus','gem'].includes(style)
        || plantId==='pricklyPear' || plantId==='ocotillo')) {
        const height=scale*Math.max(.1,y+Math.abs(sy)*.8);
        if(plant) plant.top=Math.max(plant.top,plant.y+height);
        else {
          plant=plants.add(root.position.x,root.position.y,root.position.z,height);
          if(plantId) plant.species=plantId;
        }
      }
      // Every rock an animal could be seen walking through is solid, chips and flat slates included:
      // anything at least about 10 cm tall and 12 cm across. Only gravel and leaf litter stay underfoot.
      // Firm pieces are also what animals stand, climb and perch on, in the furniture the user adds too.
      const firm=['stone','scanned','cactus'].includes(style) && !['crown','petal'].includes(shape) &&
          Math.min(sx,sz)*scale>.12 && sy*scale>.10 ||
        style==='gem' && shape==='crystal' && Math.min(sx,sz)*scale>.09 && sy*scale>.2 ||
        style==='wood' && Math.min(sx,sz)*scale>.11 && sy*scale>.64;
      const solid=Boolean(obstacles && firm);
      const id=shape+'/'+style+'/'+solid+'/'+firm+'/'+Boolean(flexibility);
      if (!groups.has(id)) groups.set(id,{shape,style,parts:[],solid,firm});
      part.position.set(x,y,z);
      part.scale.set(sx,sy,sz);
      if (rx?.isQuaternion) part.quaternion.copy(rx);
      else part.rotation.set(rx,ry,rz,'YXZ');
      part.updateMatrix();
      // Sample the blade mesh before the batch discards the individual transforms.
      // The centre row supports a walker. The margin gives ants a narrow trail.
      if(plant && style==='leaf' && (shape==='heart' || shape==='broad' || shape==='fan') &&
        ['pothos','begonia','birdsNest','bromeliad','jewel','pitcher','elephantEar','fanPalm'].includes(plantId)) {
        if(!geometries.has(shape)) geometries.set(shape,resources.keep(shapes[shape]()));
        const vertices=geometries.get(shape).getAttribute('position');
        const matrix=new THREE.Matrix4().multiplyMatrices(root.matrix,part.matrix);
        const mid=new THREE.Vector3().fromBufferAttribute(vertices,Math.min(32,vertices.count-1)).applyMatrix4(matrix);
        if(!plant.blade || mid.y>plant.blade.mid.y) plant.blade={mid,shape,matrix,vertices};
      }
      if (emitters && ['gem','bract','accent'].includes(style)) {
        const area=scale*scale*Math.max(sx*sy,sy*sz,sx*sz);
        if (area>largest) {
          if (!emitter) {
            emitter={anchor:new THREE.Vector3(),position:new THREE.Vector3(),color:new THREE.Color(),
              parent,visible:()=>parent.visible,radius:0,power:0};
            emitters.push(emitter);
          }
          largest=area;
          emitter.anchor.set(0,.72,0).applyMatrix4(part.matrix).applyMatrix4(root.matrix);
          emitter.color.set(color);
          emitter.localRadius=Math.min(5,.9+Math.sqrt(area)*4.2);
          emitter.localPower=Math.min(7,.3+area*7.5);
        }
      }
      const stem=flexibility ? [...root.position.toArray(),flexibility] : null;
      groups.get(id).parts.push([new THREE.Matrix4().multiplyMatrices(root.matrix,part.matrix),color,stem]);
    }
    const line=(a,b,r,color,style='wood',shape='rod')=>{
      delta.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
      const length=delta.length();
      q.setFromUnitVectors(up,delta.normalize());
      piece(shape,style,color,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,r,length,r,q);
    };
    return { piece,line,hasFoliage:textures.useFoliage ?? Boolean(textures.foliage),hasScan:Boolean(textures.boulderGeometry),
      bend(amount) { flexibility=amount; },
      // A leaf of the plant last begun that an animal can sit on: the world height of its blade where the
      // stalk a climber goes up meets it, and the heading along the blade (see the paludarium's broad leaves).
      pad(y,yaw) {
        if(!plant) return;
        plant.pad={ y:root.position.y+y*root.scale.y, yaw:yaw+root.rotation.y };
        // Called just after the selected banana blade. Retain the centre of its sixth row, not
        // the centreline of the plant: a frog's leap ends away from the stem.
        if(plantId==='banana') {
          if(!geometries.has('broad')) geometries.set('broad',resources.keep(shapes.broad()));
          plant.pad.mid=new THREE.Vector3().fromBufferAttribute(geometries.get('broad').attributes.position,32)
            .applyMatrix4(part.matrix).applyMatrix4(root.matrix);
        }
      },
      fruit(x,y,z) {
        if(plant) plant.fruit=new THREE.Vector3(x,y,z).applyMatrix4(root.matrix);
      },
      fallenFlower(x,y,z) {
        if(plant) plant.fallenFlower=new THREE.Vector3(x,y,z).applyMatrix4(root.matrix);
      },
      bloom(x,y,z) {
        if(!plant) return;
        const head=new THREE.Vector3(x,y,z).applyMatrix4(root.matrix);
        if(!plant.bloom || head.y>plant.bloom.top) plant.bloom={x:head.x,z:head.z,y:plant.y,top:head.y,species:plant.species};
      },
      at(x,y,z,size=1,angle=0,species) {
        plantId=species;
        flexibility=0; plant=null; emitter=null; largest=0;
        root.position.set(x,y,z);root.rotation.y=angle;root.scale.setScalar(size);root.updateMatrix();
      },
      finish() {
        const tint=new THREE.Color();
        for (const {shape,style,parts,solid,firm} of groups.values()) {
          if (!geometries.has(shape)) geometries.set(shape,
            shape==='scan' && textures.boulderGeometry ? textures.boulderGeometry : resources.keep(shapes[shape]()));
          const stem=parts[0][2] ? new THREE.InstancedBufferAttribute(new Float32Array(parts.flatMap(p=>p[2])),4) : null;
          const geometry=withStem(geometries.get(shape),stem);
          const mesh=new THREE.InstancedMesh(geometry,getMaterial(style),parts.length);
          mesh.name=shape+'/'+style;
          if (firm && style==='wood') mesh.userData.walkable='wood';
          if (firm && (style==='stone' || style==='scanned')) mesh.userData.walkable='rock';
          if (shape==='spray' || shape==='epiphyte') {
            if (!geometries.has('bareSpray')) geometries.set('bareSpray',resources.keep(bladeGeometry('fern')));
            sprays.push({mesh,photo:geometry,bare:withStem(geometries.get('bareSpray'),stem)});
            // What hides an animal behind the spray: the full leafy spray, whichever geometry is drawn.
            mesh.userData.screen=geometry;
          }
          parts.forEach(([matrix,color],i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,tint.set(color));});
          mesh.castShadow=true;
          mesh.receiveShadow=true;
          mesh.userData.solidHabitatPart=!['sprig','leaf','bract','canopy','moss'].includes(style);
          parent.add(mesh);
          if(solid){mesh.updateWorldMatrix(true,false);obstacles.push(mesh);}
        }
        groups.clear();
      },
    };
  }
  function setTextures(maps) {
    for (const material of materials.values()) material.userData.setSurfaceMaps(maps);
    for (const {mesh,photo,bare} of sprays) {
      mesh.geometry=maps.foliage ? photo : bare;
      mesh.boundingSphere=null;
      mesh.boundingBox=null;
    }
  }
  return {batch,material:getMaterial,setTextures};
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

const plantFlexibility={saguaro:0,paddle:.018,barrel:0,stoneplant:0,agave:.047,succulent:.033,yucca:.075,
  cane:.18,wildflower:.25,grass:.38,fern:.23,moss:.035,palm:.12,pitcher:.10,rosette:.12,
  bromeliad:.055,banana:.21,heliconia:.14,helix:.25,chimney:.055,orb:.14,lily:-1,lotus:.11};

export function plantModel(b,{id,form,color,accent},rand) {
  const leaves=plantFlexibility[form] ?? .16;
  b.bend(leaves);
  const angle=rand()*TAU;
  const bulb=(x,y,z,rx,ry,rz,tilt=0)=>b.piece('bulb','cactus',color,x,y,z,rx,ry,rz,0,angle,tilt);
  switch (form) {
    case 'whorl': case 'pairedStem': case 'ribbon':
      for(let j=0;j<5;j++) {
        const turn=j*2.4+angle,h=.58+rand()*.63;
        b.piece(form,'leaf',j%3?color:accent,.18*Math.cos(turn),0,.18*Math.sin(turn),h,h,h,.16+.15*j,turn);
      }
      break;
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
      // Each part answers the wind in its own way: the yucca's woody trunk barely moves, the leaves bend
      // from their base, the flower stalk of aloe and yucca sways more, and a bromeliad's central bract
      // stays steady.
      if (form==='yucca') { b.bend(.012); b.line([0,0,0],[0,.58,0],.085,'#887255'); b.bend(leaves); }
      // Rosettes rise from the ground itself; only the yucca's crown sits on its short trunk.
      spray(b,form==='rosette' || form==='bromeliad' ? 'broad' : 'blade',color,form==='yucca' ? 20 : 13,
        1,1.02,form==='yucca' ? .54 : -.012,angle,form==='succulent' ? 1.85 : 1);
      spray(b,'blade',form==='bromeliad' ? accent : color,8,.60,.40,form==='yucca' ? .54 : -.012,angle+.35);
      if (form==='succulent' || form==='yucca' || form==='bromeliad') {
        b.bend(form==='bromeliad' ? .03 : .19);
        b.line([0,.12,0],[.06,1.28,.04],.024,color);
        b.bloom?.(.06,1.28,.04);
        for(let i=0;i<6;i++) b.piece('oval','accent',accent,Math.cos(i*2.4)*.06,.92+i*.064,Math.sin(i*2.4)*.06,.067,.102,.049,0,angle,i%2 ? .4 : -.4);
      }
      if(id==='bromeliad') {
        b.bend(0);
        b.piece('oval','accent','#ca6329',.48,.085,.38,.14,.12,.12);
        b.piece('oval','accent','#e4a434',.57,.067,.25,.095,.082,.086);
        b.fruit?.(.48,.195,.38);
        blossom(b,.34,.044,.51,accent,.064);
        b.fallenFlower?.(.34,.044,.51);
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
      if (form==='orchid') b.bend(.06);
      for(let i=0;i<(form==='banana' ? 7 : 6);i++){
        const a=i*2.4+angle,h=.33+.12*(i%4), x=Math.cos(a)*.30,z=Math.sin(a)*.30;
        const neck=[x*.34,h*.68,z*.34];
        b.line([0,0,0],neck,.027,color);
        b.line(neck,[x,h,z],.020,color);
        const length=form==='banana'||form==='heliconia' ? .96 : .63;
        const shape=form==='aroid'||form==='veined' ? 'heart' : 'broad';
        b.piece(shape,'leaf',i%3===0 && form==='veined' ? accent : color,x,h,z,length,length,length,.63+.43*rand(),Math.PI/2-a,.29*(rand()-.5));
        if(form==='banana' && i===3) b.pad?.(h+length*.48,-a);
      }
      if(id==='begonia') {
        b.line([0,.08,0],[.13,1.04,.02],.016,color);
        blossom(b,.13,1.04,.02,accent,.072);
        b.bloom?.(.13,1.04,.02);
      }
      if (form==='heliconia' || form==='orchid') {
        b.bend(form==='heliconia' ? .07 : .21);
        b.line([0,.16,0],[.13,1.50,.02],.032,color);
        for (let i=0;i<5;i++){
          if (form==='orchid') {
            const x=.13+.10*Math.sin(i), y=1+i*.11;
            blossom(b,x,y,.05,accent,.097);
            b.bloom?.(x,y,.05);
          }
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
        b.bloom?.(x,.10+.97*h,z);
        b.piece('broad','leaf',color,x,.09+h,z-.055,.26,.23,.24,.89,a);
      }
      break;
    case 'lily': case 'lotus':
      for(let i=0;i<6;i++){
        const a=i*2.4,r=.20*Math.sqrt(i),x=r*Math.cos(a),z=r*Math.sin(a),h=form==='lotus' ? .31+(i%3)*.10 : .023;
        if (form==='lotus') b.line([0,.02,0],[x,h,z],.016,color);
        if (form==='lotus' && i%3===0) { b.bend(-1); b.piece('oval','stone',color,x,.012,z,.29,.020,.25,.02,a); b.bend(leaves); }
        else b.piece('oval','stone',color,x,h,z,.29,.020,.25,.07,a);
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
      if (form==='cattail' || form==='papyrus' || form==='iris') b.bend(id==='ginger' ? leaves*.45 : leaves*1.4);
      for(let i=0;i<(form==='cane' ? 8 : 5);i++){
        const a=angle+i*2.4,x=Math.cos(a)*.36,z=Math.sin(a)*.36,h=.53+rand()*.63;
        b.line([x*.46,0,z*.46],[x,h,z],form==='cane' ? .035 : .017,color);
        if (form==='cattail') b.piece('oval','wood',accent,x,h-.1,z,.040,.15,.04);
        else if (form==='papyrus') {
          for(let j=0;j<8;j++){
            const turn=j*TAU/8;
            b.line([x,h,z],[x+.23*Math.cos(turn),h+.08,z+.23*Math.sin(turn)],.012,color);
          }
        }else if(form==='iris' || form==='wildflower') {
          blossom(b,x,h,z,accent,form==='iris' ? .082 : .048);
          if(id==='ginger' || id==='brittlebush') b.bloom?.(x,h,z);
        }
        else b.piece('oval','accent',accent,x,h,z,.027,.063,.029,.3,a);
      }
      break;
  }
}

export function objectModel(b,{id,form,color,accent},rand) {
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
        if(id==='fernRock'){
          b.bend(.2);
          for(let i=0;i<7;i++){
            const a=i*2.4+.3,r=.18+.09*(i%3);
            b.piece('fern','leaf',i%3 ? '#5d8b3e' : '#7aa24c',Math.cos(a)*r,.42+.06*(i%2),Math.sin(a)*r,.62,.66,.62,.62+.18*(i%2),a);
          }
          b.bend(0);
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
          b.bend(.22);
          b.line(end,[dx*r*1.36,h+.75+rand()*.24,dz*r*1.18],.040,accent);
          b.bend(0);
        }else{
          const height=form==='stilt' ? .84+rand()*.58:.42+rand()*.36;
          const knee=[dx*r*.65,height*.42,dz*r*.69], base=[dx*r,-.035,dz*r];
          b.line([0,height,0],knee,form==='stilt' ? .16:.11,color);
          b.line(knee,base,.092,color);
          if(form==='roots')b.line(knee,[dx*r*1.10,.01,dz*r*.36],.059,accent);
        }
      }
      if(form==='knees') {
        // A low exposed cypress root runs between the knees, clear of the
        // upright tips. Its upper face is sampled for perching and basking.
        b.line([-1.07,.26,.88],[1.04,.32,.94],.29,color);
        b.line([-.65,.24,.89],[-.71,.01,.46],.19,color);
        b.line([.67,.29,.92],[.71,.01,.45],.2,color);
      }
      if(form==='stump') {
        // The small lateral bough follows the last four samples of the milk frog's climb.
        if(id==='corkTower') b.line([.04,.87,.19],[.94,1,.27],.095,color);
        b.piece('oval','wood',accent,.08,tall,-.07,.23,.034,.25);
        b.bend(.2);
        for(let i=0;i<4;i++)b.piece('fern','leaf',accent,.08,tall,-.07,.50,.53,.52,.71,i*1.57);
        b.bend(0);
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
        if(id==='mossLog'){
          for(let i=0;i<6;i++) b.piece('crown','stone',i%2 ? '#5b7f32' : '#76963c',-.85+i*.34,.72+.02*i,(rand()-.5)*.2,.26,.12,.24);
          b.bend(.2);
          for(let i=0;i<5;i++) b.piece('fern','leaf','#6a9644',-.7+i*.36,.74,(rand()-.5)*.16,.42,.46,.42,.66,i*2.4);
          b.bend(0);
        }
      }else if(form==='lattice'){
        for(let i=0;i<9;i++){
          const a=i*TAU/9,y=.35+Math.cos(a)*.28,z=Math.sin(a)*.28;
          b.line([-1,y,z],[1,y+.21,z],.026,color);
        }
        for(let i=0;i<6;i++)ring(-1+i*.40,.35+i*.042,0,.28,0,Math.PI/2,accent);
      }else if(form==='dam'){
        for(let i=0;i<14;i++){
          const z=(rand()-.5)*.8,h=.055+(i%3)*.11;
          b.line([-1.38+rand()*.36,h,z],[.9+rand()*.55,h+.14,z+(rand()-.5)*1.2],.067,i%4 ? color : accent);
        }
      }else{
        b.bend(-2);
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
        b.bend(-1);
        b.piece('oval','gem',accent,0,jar ? .78 : .255,0,jar ? .46:.83,.015,jar ? .46:.72);
        b.bend(0);
        if(jar) for(const side of [-1,1]) b.piece('hoop','stone',color,side*.54,.64,0,.17,.24,.13);
      }
      break;
    case 'ribs': case 'nest': case 'pods': case 'litter': case 'fungi':
      if(form==='ribs'){
        // The spine lies half sunk in the ground and each rib arches over to end buried in it.
        b.line([-1.22,.05,0],[1.16,.24,0],.09,accent);
        for(let i=0;i<8;i++) {
          const x=-1+i*.28,s=.29+.13*Math.sin(i*.62),y=.05+.19*(x+1.22)/2.38;
          for(const k of [-1,1]){
            b.line([x,y+.06,0],[x-.048,y+.34,k*s],.041,color);
            b.line([x-.048,y+.34,k*s],[x+.002,-.03,k*s*1.26],.035,color);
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
        b.bend(-4);
        for(let i=0;i<19;i++) {
          const a=i*TAU/19,r=.67+rand()*.10;
          b.line([Math.cos(a)*r,.04+rand()*.06,Math.sin(a)*r],[Math.cos(a+.50)*r,.03+rand()*.07,Math.sin(a+.50)*r],.055,color);
        }
        b.bend(0);
        for(let i=0;i<3;i++)b.piece('oval','stone',accent,Math.cos(i*2.4)*.24,.15,Math.sin(i*2.4)*.24,.14,.20,.14,.3,i);
      }else if(form==='litter'){
        // Leaf litter lifts where it is touched (-3); a bed of leaves sinks under a passing animal and
        // springs back (-5).
        b.bend(id==='riverCache' ? -5 : -3);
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
        b.bend(-2);
        for(const x of [-.37,.37])b.line([x,0,.47],[x,1.88,-.43],.067,color);
        for(let i=0;i<7;i++) b.line([-.39,.14+i*.25,.41-i*.12],[.39,.14+i*.25,.41-i*.12],.052,accent);
        b.bend(0);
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
