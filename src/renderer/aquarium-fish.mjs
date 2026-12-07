import * as THREE from '../../node_modules/three/build/three.module.js';
import { makeFishMotion } from './aquarium-fish-motion.mjs';
import { makeRays } from './aquarium-inhabitants.mjs';
import { placeMesh } from './aquarium-materials.mjs';

const FISH = {
  clown: { shape:[.45,.22,.42,.25,.37], palette:['#ef7925','#ffeac2','#1d1820'], size:.72, speed:1.32, pattern:0,
    head:.85, tail:'round', crest:'notched', pectoral:'round', edge:.95 },
  tang: { shape:[.55,.16,.40,.17,.47], palette:['#2875dc','#f6d743','#142648'], size:1.08, speed:.82, pattern:1,
    head:.7, tail:'lunate', crest:'long', edge:.85, spine:true, snout:.05 },
  anthias: { shape:[.26,.11,.44,.19,.34], palette:['#df792a','#ffcb7f','#a6456b'], size:.49, speed:1.05, pattern:2, lyre:.3 },
  cardinal: { shape:[.35,.125,.42,.35,.40], palette:['#b2a48a','#e1dac2','#272234'], size:.59, speed:.79, pattern:3, crest:'split' },
  sardine: { shape:[.20,.11,.4,.14,.30], palette:['#75958d','#deebe6','#213e46'], size:.58, speed:1.24, pattern:4 },
  rockfish: { shape:[.34,.175,.49,.33,.29], palette:['#a65c36','#de9d62','#312525'], size:1.07, speed:.64, pattern:5,
    opercle:true, pectoralScale:1.3, pectoral:'round' },
  tetra: { shape:[.22,.104,.35,.15,.27], palette:['#183e53','#5ce7ff','#d74753'], size:.50, speed:1.17, pattern:6, adipose:true },
  discus: { shape:[.59,.145,.28,.42,.42], palette:['#ce5634','#e99f58','#4f292d'], size:1.11, speed:.66, pattern:7, head:.6 },
  cory: { shape:[.30,.16,.40,.25,.29], palette:['#aa8f56','#ddd5aa','#364b42'], size:.57, speed:.62, pattern:8,
    head:.35, barbels:2, adipose:true, pectoral:'round' },
  blackClown: { shape:[.48,.215,.37,.32,.36], palette:['#251d21','#fff4da','#08070e'], size:.70, speed:1.22, pattern:0,
    head:.95, tail:'round', crest:'notched', pectoral:'round', edge:.6, pectoralScale:1.12 },
  yellowTang: { shape:[.55,.12,.32,.22,.40], palette:['#f7cd29','#fff197','#b6861a'], size:1.01, speed:.91, pattern:9,
    head:.55, tail:'lunate', crest:'long', spine:true, snout:.11 },
  regal: { shape:[.37,.14,.31,.39,.32], palette:['#daa236','#b8dded','#353b79'], size:1.08, speed:.83, pattern:10, opercle:true, tail:'round' },
  mandarin: { shape:[.26,.18,.35,.37,.35], palette:['#1b9a9c','#dfa636','#343b91'], size:.62, speed:.63, pattern:11,
    head:.5, crest:'split', pectoral:'round', pectoralScale:1.6, tail:'round' },
  gramma: { shape:[.26,.128,.40,.27,.26], palette:['#aa379a','#f6be33','#3d195e'], size:.60, speed:.96, pattern:12, tail:'round', pelvic:.55 },
  flame: { shape:[.41,.132,.33,.30,.31], palette:['#eb5b20','#f49b35','#302340'], size:.78, speed:.86, pattern:13, opercle:true },
  butterfly: { shape:[.45,.106,.29,.34,.29], palette:['#efeee1','#dc8d41','#292432'], size:.91, speed:.81, pattern:14, fins:'beak' },
  moorish: { shape:[.43,.109,.31,.46,.35], palette:['#eceadc','#efcf59','#242631'], size:1.00, speed:.80, pattern:15, fins:'streamer', snout:.16 },
  guppy: { shape:[.23,.11,.52,.20,.54], palette:['#437fba','#f9a247','#37316c'], size:.46, speed:.93, pattern:16, fins:'fan' },
  betta: { shape:[.28,.13,.55,.35,.72], palette:['#4252c7','#d96093','#29306a'], size:.71, speed:.52, pattern:17, fins:'veil' },
  rummy: { shape:[.19,.099,.39,.17,.25], palette:['#9bbab0','#db4b4a','#39454b'], size:.48, speed:1.21, pattern:18, adipose:true, snout:.05 },
  goldfish: { shape:[.41,.22,.52,.33,.6], palette:['#ea6a29','#ffd3a2','#ae3828'], size:.91, speed:.72, pattern:19, fins:'veil',
    head:.55, twin:true },
  angel: { shape:[.62,.101,.36,.55,.46], palette:['#d2d1bd','#f2e0a6','#1f2322'], size:.86, speed:.64, pattern:20, fins:'filaments',
    head:.25, sail:.8 },
  koi: { shape:[.28,.19,.46,.215,.34], palette:['#eee1cd','#e95335','#5e5456'], size:1.27, speed:.71, pattern:21, head:.45, barbels:2 },
};

// Paired fins (pectorals, and an angelfish's pelvic filaments) row on their own; other fins are part 2.
const PAIRED = 2.3;

function fishGeometry(species, detailed) {
  const [height, thickness, tailLength, dorsal, tailWidth] = species.shape;
  const positions = [], pieces = [], finUv = [], indices = [];
  const register = (point, kind, u = 0, v = 0) => {
    const index = positions.length/3;
    positions.push(...point);
    pieces.push(kind);
    finUv.push(u,v);
    return index;
  };
  const ringCount = detailed ? 30 : 21, sideCount = detailed ? 26 : 18;
  const outline = (x, below) => {
    const t = THREE.MathUtils.clamp((x+.74)/1.68,0,1);
    const taper = t>.5 ? .72*(1-(species.head ?? 0)*.55) : .72;
    const envelope = Math.pow(Math.max(.004, Math.sin(Math.PI*t)), taper)*(.63+t*.47);
    return height*envelope*(below ? .88 : 1)+.065*(1-Math.min(t/.22,1));
  };
  for (let ring=0; ring<=ringCount; ring++) {
    const t=ring/ringCount, x=-.74+1.68*t + (species.fins === 'beak' ? .19*t**7 : 0) + (species.snout ?? 0)*t**9;
    // The head rounds off for blunt-headed reef fish instead of tapering to a point.
    const taper = t>.5 ? .72*(1-(species.head ?? 0)*.55) : .72;
    const envelope = Math.pow(Math.max(.004, Math.sin(Math.PI*t)), taper)*(.63+t*.47);
    const peduncle = .065 * (1 - Math.min(t/.22,1));
    for (let i=0; i<=sideCount; i++) {
      const a=i/sideCount*Math.PI*2;
      const belly=Math.cos(a)>0 ? 1 : .88;
      register([x, .045*t + Math.cos(a)*(height*envelope*belly+peduncle), Math.sin(a)*(thickness*envelope+peduncle*.75)],0);
      if (ring && i) {
        const k=positions.length/3-1;
        indices.push(k-sideCount-2,k-sideCount-1,k-1,k-1,k-sideCount-1,k);
      }
    }
  }

  function membrane(origin, points, kind) {
    const center = register(origin,kind,.5,0);
    const ridge = points.map((point,j) => register(point.map((component, i) => component*.56+origin[i]*.44+Number(i===2)*.036),kind,j/(points.length-1),.56));
    const outer = points.map((point,j)=>register(point,kind,j/(points.length-1),1));
    for (let i=0; i<points.length-1; i++) indices.push(center,ridge[i],ridge[i+1],ridge[i],outer[i],outer[i+1],ridge[i],outer[i+1],ridge[i+1]);
  }

  const end = -.77-tailLength;
  if (species.fins === 'fan' || species.fins === 'veil') {
    const fringe = Array.from({ length: 25 }, (_, index) => {
      const angle = (index / 24 - .5) * Math.PI * 1.16;
      const fold = 1 + .09 * Math.cos(index * 2.3);
      return [-.77 - Math.cos(angle) * tailLength * fold, Math.sin(angle) * tailWidth * fold,
        Math.sin(index * .76) * .065 * Math.cos(angle)];
    });
    // A fantail goldfish has a double tail: two fans spread a little apart.
    if (species.twin) for (const side of [-1,1]) membrane([-.65,0,side*.03], [[-.73,-.07,side*.03],...fringe.map(([x,y,z])=>[x,y*.92,z+side*.11]),[-.73,.07,side*.03]], 1);
    else membrane([-.65,0,0], [[-.73,-.07,0],...fringe,[-.73,.07,0]], 1);
  } else if (species.tail === 'round') {
    const fan = Array.from({ length: 15 }, (_, index) => {
      const angle = (index / 14 - .5) * Math.PI * .92;
      return [-.77 - Math.cos(angle) * tailLength * .92, Math.sin(angle) * tailWidth, Math.sin(index * .9) * .012];
    });
    membrane([-.65,0,0], [[-.74,-.068,0],...fan,[-.74,.069,0]], 1);
  } else if (species.tail === 'lunate') {
    membrane([-.65,0,0], [[-.74,.069,0],[end+.05,tailWidth*.96,0],[end-.03,tailWidth*1.04,0],[end+tailLength*.2,tailWidth*.42,.012],
      [end+tailLength*.27,0,.016],[end+tailLength*.2,-tailWidth*.42,.012],[end-.03,-tailWidth*1.04,0],[end+.05,-tailWidth*.96,0],[-.74,-.068,0]],1);
  } else {
    // A lyretail's outer rays run on into long filaments.
    const lyre=species.lyre ?? 0;
    membrane([-.65,0,0], [[-.74,.069,0],[end+.12,tailWidth*.85,0],[end-lyre,tailWidth*(1+lyre*.6),0],
      [end+.082,tailWidth*.49,.016],[end+tailLength*.51,0,.019],[end+.05,-tailWidth*.59,0],
      [end-lyre,-tailWidth*(.84+lyre*.6),0],[end+.13,-tailWidth*.72,0],[-.74,-.068,0]],1);
  }

  const dorsalCount=species.pattern===5 ? 18 : (detailed ? 15 : 9);
  const upper=[], lower=[];
  for (let i=0;i<=dorsalCount;i++) {
    const t=i/dorsalCount, x=.61-t*1.28;
    const lobe=(from,to,power)=>Math.pow(Math.max(0,Math.sin(Math.PI*THREE.MathUtils.clamp((t-from)/(to-from),0,1))),power);
    // A clownfish's spiny and soft dorsal fins form two rounded lobes; a tang's runs long and low.
    const shape=species.crest === 'split' ? Math.max(lobe(0,.34,.55)*1.3,lobe(.44,1,.7)*.72)
      : species.crest === 'notched' ? Math.max(lobe(0,.46,.7)*.66,lobe(.36,1,.55))
      : species.crest === 'long' ? Math.pow(Math.max(0,Math.sin(Math.PI*t)),.3)*(1-.2*t)
      : Math.pow(Math.max(0,Math.sin(Math.PI*t)),.75)*(1-.41*t);
    const serration=species.pattern===5 ? (i%2 ? .72 : 1.18) : (i%2 ? .93 : 1);
    const angel = species.fins === 'filaments';
    // An angelfish's dorsal and anal fins are broad sails swept back towards the tail.
    // Rising steadily from the head to a high point behind the middle, then falling away to the tail.
    const triangle = (peak, end) => t<peak ? THREE.MathUtils.smoothstep(t,.03,peak) : 1-THREE.MathUtils.smoothstep(t,peak,end);
    const sail = species.fins === 'streamer' ? Math.exp(-((t - .36)**2) / .031) * .59
      : angel ? triangle(.5,.86) * (species.sail ?? .59) : 0;
    const keel = angel ? triangle(.56,.9) * (species.sail ?? .59) * .95 : 0;
    // A tang's dorsal and anal fins run long and low, close along the back and belly.
    const rise = species.crest === 'long' ? .045*THREE.MathUtils.clamp((x+.74)/1.68,0,1)+outline(x,false)*.94+(height*.16+dorsal)*shape
      : height*(.36+shape*.65)+dorsal*shape*serration;
    const drop = species.crest === 'long' ? outline(x-.21,true)*.94-.045*THREE.MathUtils.clamp((x-.21+.74)/1.68,0,1)-.17+(height*.14+dorsal*.8)*shape
      : shape*(height*.49+dorsal*.34);
    upper.push([x - sail * (angel ? .95 : .42),rise+sail,.013*Math.sin(t*8)]);
    lower.push([x-.21-keel*.9,-.17-drop-(species.fins === 'veil' ? shape*.29 : 0)-keel,.012*Math.cos(t*7)]);
  }
  membrane([.18,height*.48,0],upper,2);
  membrane([-.16,-height*.51,0],lower,2);
  for (const side of [-1,1]) {
    const base=thickness*.85*side, pec=species.pectoralScale ?? 1;
    const fin=(points)=>points.map(([x,y,z])=>[.40+(x-.40)*pec,-height*.33+(y+height*.33)*pec,base+(z-base)*pec]);
    if (species.pectoral === 'round') membrane([.37,-height*.33,base], fin([[.40,-height*.27,base],[.2,-height*.27,base*1.42],
      [.03,-height*.45,base*1.88],[-.03,-height*.7,base*2.05],[.06,-height*.9,base*1.98],[.24,-height*.86,base*1.6],[.40,-height*.5,base]]),PAIRED);
    else membrane([.37,-height*.33,base], fin([[.40,-height*.27,base],[.16,-height*.34,base*1.47],[-.05,-height*.86,base*2.03],
      [.07,-height*1.01,base*1.97],[.29,-height*.66,base*1.38],[.40,-height*.48,base]]),PAIRED);
    if (species.fins === 'filaments' || species.pelvic) {
      const reach=species.pelvic ?? 1;
      membrane([.43,-.31*height/.62,base], [[.44,-.34*height/.62,base],[.40,-.31-(.33*reach),base*.89],
        [.13,-.31-.83*reach,base*.8],[.15,-.31-.45*reach,base],[.30,-.39*height/.62,base]], PAIRED);
    }
    if (species.barbels) for (let j=0;j<species.barbels;j++) appendBall(.80+(species.snout ?? 0), -height*(.08+.07*j), side*(.03+.03*j), .085, .011, .011, 0);
    if (species.opercle) appendBall(.44, -height*.12, side*thickness*.74, .075, .014, .016, 2);
    if (species.spine) appendBall(-.64, .02, side*thickness*.34, .06, .013, .012, 5);
    // Cornea, iris and pupil use the same draw call and follow the body deformation.
    const eyeRadius = species.pattern===3 ? .103 : species.pattern===4 ? .079 : .075;
    const centerZ = thickness*.64*side;
    appendBall(.66, height*.34, centerZ, eyeRadius * 1.15, eyeRadius*1.18, eyeRadius*.56, 3);
    appendBall(.677, height*.35, centerZ+side*eyeRadius*.42, eyeRadius*.70, eyeRadius*.73, eyeRadius*.35, 4);
    appendBall(.700, height*.39, centerZ+side*eyeRadius*.67, eyeRadius*.22, eyeRadius*.23, eyeRadius*.10, 5);
  }
  if (species.adipose) appendBall(-.43, height*.66, 0, .05, .04, .012, 2);
  function appendBall(x,y,z,sx,sy,sz,kind) {
    const shape=new THREE.SphereGeometry(1,10,6);
    const attr=shape.attributes.position, start=pieces.length;
    for (let i=0; i<attr.count; i++) register([x+attr.getX(i)*sx,y+attr.getY(i)*sy,z+attr.getZ(i)*sz],kind);
    for (const i of shape.index.array) indices.push(start+i);
    shape.dispose();
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('fishPart',new THREE.Float32BufferAttribute(pieces,1));
  geometry.setAttribute('finUv',new THREE.Float32BufferAttribute(finUv,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius += .25;
  return geometry;
}

const pigmentShader = /* glsl */`
  varying vec3 fishBody;
  varying float fishRegion;
  uniform vec3 baseColor;
  uniform vec3 paleColor;
  uniform vec3 darkColor;
  uniform float tankTime;
  uniform float tankLight;
  float stripe(float x, float center, float size) {
    return 1. - smoothstep(size*.83, size, abs(x-center));
  }
  vec3 paintFish(float x,float y,float z,float region) {
    float belly=1.-smoothstep(-.39,.23,y);
    float scaleX=(x+y*.17)*49.;
    float scaleY=y*59.;
    float stagger=mod(floor(scaleX),2.)*.5;
    float sheet=1.-smoothstep(.25,1.2,max(fwidth(scaleX),fwidth(scaleY)));
    float pattern=pow(max(0.,sin(scaleX*3.14159)*sin((scaleY+stagger)*3.14159)),3.)*sheet;
    float skin=1. + .15*pattern + .08*sin(x*38.+sin(y*18.)*2.)*.5;
    vec3 pigment=mix(baseColor,paleColor,.23*belly);
    #if FISH_PATTERN == 0
      float marks = x + y*.19 + cos(y*10.+x*4.)*.04;
      float outline=max(stripe(marks,.46,.131),max(stripe(marks,-.03,.147),stripe(marks,-.61,.11)));
      float bar=max(stripe(marks,.46,.102),max(stripe(marks,-.03,.114),stripe(marks,-.61,.082)));
      pigment=mix(pigment,darkColor,outline);
      pigment=mix(pigment,paleColor,bar);
    #elif FISH_PATTERN == 1
      float saddle=(1.-smoothstep(.19,.24,abs(y-.13-sin(x*4.)*.13)))*(1.-smoothstep(.44,.62,x));
      pigment=mix(baseColor,darkColor,max(saddle*.93,smoothstep(.21,.45,y)*.72));
      pigment=mix(pigment,paleColor,1.-smoothstep(-.71,-.63,x));
    #elif FISH_PATTERN == 2
      pigment=mix(baseColor,mix(paleColor,darkColor,smoothstep(-.05,.28,y)),.39 + .30*sin(x*2.3-y*3.));
      // The violet stripe from the eye to the pectoral fin.
      pigment=mix(pigment,vec3(.62,.30,.78),stripe(y+(x-.62)*.55,.0,.022)*smoothstep(.28,.42,x)*(1.-smoothstep(.62,.74,x)));
    #elif FISH_PATTERN == 3
      float a=x+y*.34;
      float bars=max(stripe(a,.57,.084),max(stripe(a,.07,.077),stripe(a,-.43,.094)));
      pigment=mix(pigment,darkColor,bars);
      float dots=pow(max(0.,sin(x*51.+sin(y*29.))*sin(y*43.+z*18.)),12.);
      pigment=mix(pigment,paleColor,dots*.90);
    #elif FISH_PATTERN == 4
      pigment=mix(paleColor,baseColor,smoothstep(-.1,.16,y));
      pigment=mix(pigment,darkColor,smoothstep(.04,.2,y)*.78);
      pigment=mix(pigment,paleColor,stripe(y,-.02,.034)*.48);
      // A row of dark spots along the flank.
      pigment=mix(pigment,darkColor,stripe(y,.075,.032)*pow(max(0.,sin(x*21.)),10.)*.85*(1.-smoothstep(.2,.5,x)));
      pigment*=1.+.23*pattern;
    #elif FISH_PATTERN == 5
      float mottling=sin(x*14.+sin(y*23.)+z*6.)*sin(y*18.-x*12.+z*15.);
      pigment=mix(pigment,darkColor,smoothstep(.14,.72,mottling)*.69+.15*smoothstep(-.04,.2,y));
    #elif FISH_PATTERN == 6
      float red=(1.-smoothstep(-.02,.06,x))*(1.-smoothstep(-.04,.04,y))*.95;
      float neon=stripe(y,.069+sin(x*.99)*.029,.042)*(1.-smoothstep(.65,.88,x));
      pigment=mix(mix(baseColor,darkColor,red),paleColor,neon*.96);
    #elif FISH_PATTERN == 7
      float bands=pow(.5+.5*cos(x*25.+sin(y*8.+x*3.)*.9),3.);
      float contour=pow(.5+.5*sin(y*40.+cos(x*9.)*2.8),5.);
      pigment=mix(mix(baseColor,paleColor,contour*.45),darkColor,.46*bands);
    #elif FISH_PATTERN == 8
      float band=stripe(y,.078+sin(x*2.)*.13,.125);
      pigment=mix(mix(baseColor,paleColor,belly*.66),darkColor,band*.77);
      // Two rows of bony plates catch the light as fine vertical seams.
      pigment*=1.-.18*(1.-smoothstep(.0,.08,abs(fract(x*9.)-.5)-.38));
    #elif FISH_PATTERN == 9
      pigment=mix(baseColor,paleColor,.48*belly);
      pigment=mix(pigment,darkColor,smoothstep(.32,.49,y)*.58);
    #elif FISH_PATTERN == 20
      float bars=smoothstep(.56,.7,.5+.5*cos(x*14.5+y*2.2+sin(6.*y)*.35));
      pigment=mix(mix(baseColor,paleColor,(1.-smoothstep(.25,.7,x))*.0+smoothstep(.45,.85,x)*.45),darkColor,bars*.94);
    #elif FISH_PATTERN == 10 || FISH_PATTERN == 13 || FISH_PATTERN == 14
      float bands=pow(.5+.5*cos(x*(FISH_PATTERN == 10 ? 27. : 18.) + y*3. + sin(7.*y)*.65),5.);
      pigment=mix(baseColor,FISH_PATTERN == 14 ? paleColor : darkColor,bands*.86);
      #if FISH_PATTERN == 10
        pigment=mix(pigment,paleColor,pow(bands,4.)*.84);
      #elif FISH_PATTERN == 14
        pigment=mix(pigment,darkColor,max(stripe(x,.68,.062),stripe(x,-.50,.07)*smoothstep(.11,.33,y)));
      #endif
    #elif FISH_PATTERN == 11
      float maze=sin(x*17.+sin(y*32.)*2.) * cos(y*27.+sin(x*15.)*1.7);
      pigment=mix(baseColor,paleColor,smoothstep(.18,.61,maze));
      pigment=mix(pigment,darkColor,smoothstep(.67,.86,maze)*.68);
    #elif FISH_PATTERN == 12
      pigment=mix(paleColor,baseColor,smoothstep(-.3,.17,x+y*.29));
      pigment=mix(pigment,darkColor,smoothstep(.17,.37,y)*.68);
    #elif FISH_PATTERN == 15
      float band=max(stripe(x+y*.49,.66,.13),stripe(x+y*.62,-.14,.25));
      pigment=mix(mix(baseColor,paleColor,stripe(x+y*.2,-.49,.28)),darkColor,band);
    #elif FISH_PATTERN == 16
      // A guppy: a small olive-grey body; the colour is in the tail.
      float iridescence=.5+.5*cos(x*27.+y*17.+z*13.);
      pigment=mix(vec3(.46,.48,.40),baseColor,(.18+.25*iridescence)*smoothstep(-.6,-.2,-x));
    #elif FISH_PATTERN == 17
      // A betta: the whole body in its colour with a metallic sheen across the scales.
      float sheen=pow(.5+.5*cos(x*31.+y*23.+z*9.),3.);
      pigment=mix(baseColor*.82,mix(baseColor,paleColor,.35),sheen*.6);
    #elif FISH_PATTERN == 18
      pigment=mix(mix(baseColor,paleColor,smoothstep(.39,.71,x)),darkColor,
        (1.-smoothstep(-.66,-.49,x)) * pow(.5+.5*cos(y*47.),3.));
    #else
      float islands=sin(x*8.+y*3.+z)*cos(x*4.-y*11.)+.32*sin(x*23.+y*19.);
      pigment=mix(baseColor,paleColor,smoothstep(-.2,.24,islands)*(FISH_PATTERN == 21 ? 1. : .62));
      pigment=mix(pigment,darkColor,pow(belly,5.)*.19);
    #endif
    if (region > 2.5) {
      if (region > 4.5) return vec3(.96,.99,1.);
      if (region > 3.5) return vec3(.008,.014,.021);
      return mix(vec3(.02,.029,.039),paleColor,.43);
    }
    if (region>.5) {
      float rays=pow(abs(sin(y*66.+2.*sin(x*13.))),6.);
      vec3 fin=mix(pigment,paleColor,.17)*(.67+.33*rays);
      #if FISH_PATTERN == 1
        fin = region < 1.5 ? paleColor*(.76+.19*rays) : mix(darkColor,baseColor,.28+.18*rays);
      #elif FISH_PATTERN == 3
        fin = mix(darkColor,paleColor,pow(abs(sin(y*55.+x*23.)*cos(x*36.)),11.));
      #elif FISH_PATTERN == 0
        fin = baseColor*(.86+.14*rays);
      #elif FISH_PATTERN == 16
        float dots=pow(max(0.,sin(x*40.+sin(y*30.))*sin(y*37.)),6.);
        fin=mix(mix(baseColor,paleColor,.6),darkColor,max(pow(abs(sin(y*29.+x*7.)),8.)*.63,dots*.8));
      #elif FISH_PATTERN == 17
        // Long flowing fins: the body colour deepening along dark rays, paler at the trailing edge.
        fin=mix(baseColor*.9,darkColor,pow(abs(sin(y*36.+x*5.)),10.)*.55);
        fin=mix(fin,paleColor,smoothstep(-.9,-1.25,x)*.45);
      #endif
      pigment=fin;
    }
    float ripples=pow(.5+.5*sin(x*14.+y*11.+tankTime*.48+sin(z*10.+tankTime*.74)),12.);
    float gill=region<.5 ? stripe(x+.28*y+1.2*y*y,.53,.021) * (1.-smoothstep(.14,.32,abs(y))) : 0.;
    return pigment*skin*(1. + ripples*.36*tankLight)*(1.-gill*.32);
  }
`;

const nightFishShader = /* glsl */`
  uniform float tankNight;
  uniform float tankNeon;
  uniform vec2 bodySize;
  uniform vec4 swimStroke;
  varying vec2 finCoord;
  vec3 nightMarkings(vec3 body, float region) {
    if (tankNight<=0.) return vec3(0.);
    float x=body.x, h=body.y/bodySize.x;
    #if FISH_PATTERN == 2 || FISH_PATTERN == 12 || FISH_PATTERN == 17 || FISH_PATTERN == 19
      vec3 core=vec3(1.37,.16,.73), tip=vec3(.39,.30,1.56);
    #elif FISH_PATTERN == 0 || FISH_PATTERN == 8 || FISH_PATTERN == 9 || FISH_PATTERN == 21
      vec3 core=vec3(.10,1.34,.75), tip=vec3(.12,.55,1.43);
    #elif FISH_PATTERN == 5 || FISH_PATTERN == 7 || FISH_PATTERN == 11 || FISH_PATTERN == 13
      vec3 core=vec3(.26,.64,1.52), tip=vec3(1.32,.19,.70);
    #else
      vec3 core=vec3(.08,1.10,1.43), tip=vec3(.49,.29,1.55);
    #endif
    float pulse=tankNight*tankNeon*(.9+.1*sin(tankTime*.76+swimStroke.x*.17+x*3.1));
    if (region>2.5) return region<3.5 ? core*pulse*.42 : vec3(0.);
    if (region>.5) {
      float rays=pow(.5+.5*cos(finCoord.x*(region<1.5 ? 63. : 53.)),5.);
      float edge=smoothstep(.84,.98,finCoord.y);
      float ribs=rays*smoothstep(.32,.68,finCoord.y);
      return mix(core,tip,finCoord.y)*pulse*(edge*.95+ribs*.55);
    }
    float flank=smoothstep(.19,.62,abs(body.z)/bodySize.y);
    float trunk=smoothstep(-.73,-.55,x)*(1.-smoothstep(.43,.67,x));
    float mid=.07+.085*sin(x*4.3);
    float ribbon, beads;
    #if FISH_PATTERN == 0
      float band=x+body.y*.19+cos(body.y*10.+x*4.)*.04;
      float rim=min(abs(abs(band-.46)-.099),min(abs(abs(band+.03)-.111),abs(abs(band+.61)-.081)));
      ribbon=1.-smoothstep(.016,.039,rim);
    #elif FISH_PATTERN == 3 || FISH_PATTERN == 7 || FISH_PATTERN == 10 || FISH_PATTERN == 13 || FISH_PATTERN == 14 || FISH_PATTERN == 15 || FISH_PATTERN == 20
      float band=.5+.5*cos(x*(FISH_PATTERN==7 || FISH_PATTERN==10 ? 25. : 17.)+h*1.35+.66*sin(h*3.6));
      ribbon=smoothstep(.78,.97,band)*smoothstep(-.5,.12,h);
    #elif FISH_PATTERN == 5 || FISH_PATTERN == 11 || FISH_PATTERN == 16 || FISH_PATTERN == 21
      float maze=sin(x*14.+sin(h*4.6)*1.6)+.61*cos(h*8.3+2.1*sin(x*6.));
      ribbon=1.-smoothstep(.10,.36,abs(maze));
    #else
      ribbon=1.-smoothstep(.047,.16,abs(h-mid));
    #endif
    // Paired lateral photophores and a crescent on the gill cover are common to each family.
    float row=abs(h-mid+.31+.055*cos(x*14.));
    beads=(1.-smoothstep(.052,.15,row))*smoothstep(.13,.74,cos(x*34.));
    float gill=(1.-smoothstep(.015,.048,abs(x+.28*body.y+1.2*body.y*body.y-.53)))
      *(1.-smoothstep(.24,.70,abs(h)));
    return pulse*flank*(core*(ribbon*trunk+gill*.8)+tip*beads*trunk*1.45);
  }
`;

function fishMaterial(resources, species, uniforms, stroke) {
  const material=resources.keep(new THREE.MeshStandardMaterial({ color:'#fff', roughness:.43, metalness:.085, side:THREE.DoubleSide }));
  const [baseColor,paleColor,darkColor]=species.palette.map(color=>({ value:new THREE.Color(color) }));
  material.defines={ FISH_PATTERN:species.pattern, FISH_EDGE:Math.round((species.edge ?? 0)*100) };
  material.userData.habitatFinish='fish';
  material.customProgramCacheKey=()=>`aquarium-fish-${species.pattern}-${species.speed}-${species.edge ?? 0}`;
  material.onBeforeCompile=(shader)=>{
    Object.assign(shader.uniforms,uniforms,{ baseColor,paleColor,darkColor, swimStroke:{value:stroke},
      bodySize:{value:new THREE.Vector2(...species.shape.slice(0,2))} });
    shader.uniforms.tankNeon ??= { value: 1 };
    shader.vertexShader = /* glsl */`
      attribute float fishPart;
      attribute vec2 finUv;
      varying vec2 finCoord;
      varying float fishRegion;
      varying vec3 fishBody;
      varying vec3 fishWorld;
      uniform vec4 swimStroke;
    ` + shader.vertexShader.replace('#include <begin_vertex>', /* glsl */`
      #include <begin_vertex>
      fishBody = position;
      fishRegion = fishPart;
      finCoord = finUv;
      float swing = pow(1.-smoothstep(-1.13,.52,position.x),1.8);
      transformed.z += swing*mix(.042,.225,swimStroke.y)*sin(swimStroke.x - position.x*5.7);
      float bendArm = position.x-.08;
      transformed.z += swimStroke.z*bendArm*bendArm*.46;
      // The head leads into a turn: it swings towards the new course before the body follows.
      float lead = max(0., position.x+.12);
      transformed.z += swimStroke.w*lead*lead*.62;
      // Paired fins row with the stroke and fan faster when the fish hovers; on the inside of a turn
      // the fin flares out to brake and pivot the body.
      if (fishPart>2.15 && fishPart<2.5) {
        float side = sign(position.z);
        float reach = finUv.y;
        float beat = swimStroke.x*.55 + side*.5;
        float fan = .045 + .085*(1.-swimStroke.y);
        transformed.z += side*reach*(fan*(.55+.45*sin(beat)) + max(0.,side*swimStroke.z)*.34);
        transformed.x -= reach*fan*.9*cos(beat);
      }
      // Dorsal and anal fins ripple along their length with each stroke.
      if (fishPart>1.5 && fishPart<2.15) transformed.z += finUv.y*(.028+.045*swimStroke.y)*sin(swimStroke.x*1.15 - position.x*6.);
      // The trailing edge of the tail lags a little behind the body wave.
      if (fishPart>.5 && fishPart<1.5) transformed.z += finUv.y*(.025+.05*swimStroke.y)*sin(swimStroke.x - position.x*5.7 - 1.1);
      fishWorld = (modelMatrix*vec4(transformed,1.)).xyz;
      if (fishPart>1.5 && fishPart<2.5) transformed.y -= mix(.026,.046,swimStroke.y)*sin(swimStroke.x + position.x*3.)*abs(position.z)*3.;
    `);
    shader.fragmentShader = pigmentShader + nightFishShader + /* glsl */`
      uniform float tankFlow;
      uniform float surfaceHeight;
      varying vec3 fishWorld;
      // Dappled sunlight from the moving surface falls on the upper flank of each fish.
      float fishCaustic(vec3 p) {
        float beat=tankTime*(.5+tankFlow*.7);
        vec2 q=p.xz*1.35+vec2(sin(p.z*.9+beat*.43),cos(p.x*.8-beat*.37))*.8;
        float a=abs(sin(q.x+cos(q.y*1.21)*.7)), b=abs(sin(q.y*1.13-q.x*.41+beat*.21));
        float depthFade=smoothstep(-1.,surfaceHeight,p.y);
        return pow(1.-min(a,b),10.)*depthFade;
      }
    ` + shader.fragmentShader.replace('#include <color_fragment>', /* glsl */`
      #include <color_fragment>
      diffuseColor.rgb *= paintFish(fishBody.x,fishBody.y,fishBody.z,fishRegion);
      #if FISH_EDGE > 0
        // A dark margin rims the fins and tail.
        if (fishRegion>.5 && fishRegion<2.5) diffuseColor.rgb=mix(diffuseColor.rgb,darkColor,smoothstep(.7,.84,finCoord.y)*float(FISH_EDGE)/100.);
      #endif
      float skyward=clamp(dot(normalize(vNormal),normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz)),0.,1.);
      diffuseColor.rgb *= 1.+fishCaustic(fishWorld)*skyward*tankLight*.55;
    `).replace('#include <emissivemap_fragment>', /* glsl */`
      #include <emissivemap_fragment>
      totalEmissiveRadiance+=nightMarkings(fishBody,fishRegion);
    `).replace('#include <roughnessmap_fragment>', /* glsl */`
      #include <roughnessmap_fragment>
      float scaleFlash=abs(sin(fishBody.x*77. + sin(fishBody.y*56.)*.61));
      float facing=abs(dot(normalize(vNormal), normalize(vViewPosition)));
      roughnessFactor=fishRegion > 2.5 ? .19 : mix(.23,.54,facing)+scaleFlash*.047;
    `);
  };
  return material;
}

// Thin decorations (filaments, barbels, a second tail, small spines) do not change how much room a
// fish needs to swim: its clearance comes from the plain body and fins.
const DECORATIONS = ['lyre','pelvic','barbels','twin','spine','opercle','adipose','snout','pectoralScale'];
function clearanceGeometry(species, geometry) {
  if (!DECORATIONS.some((key) => species[key])) return geometry;
  const plain = { ...species };
  for (const key of DECORATIONS) delete plain[key];
  const reference = fishGeometry(plain, false);
  reference.userData.disposable = true;
  geometry.userData.clearanceBox = reference.boundingBox.clone();
  return reference;
}

function swimClearance(geometry) {
  const vertices=geometry.attributes.position;
  let radius=0, height=0;
  for (let i=0; i<vertices.count; i++) {
    const x=vertices.getX(i), y=vertices.getY(i), z=Math.abs(vertices.getZ(i))+.225;
    // Allow clearance for the deformed fins, bank and pitch while turning.
    radius=Math.max(radius,Math.hypot(x,y,z));
    height=Math.max(height,Math.abs(y)+Math.abs(x)*.423+z*.375);
  }
  const {min,max}=geometry.boundingBox;
  const contact={center:(min.x+max.x)*.5,half:[(max.x-min.x)*.5,
    Math.max(-min.y,max.y)+.08,Math.max(-min.z,max.z)+.225]};
  if (geometry.userData.disposable) geometry.dispose();
  return { radius:radius+.065, height, nose:.74, contact };
}

export function makeFish(scene, resources, uniforms, settings, random, width, landmarks, food, options) {
  const movement = makeFishMotion(width,landmarks,food,options);
  // Keep enough room to pass in a tall, narrow tank as well as in the panorama.
  const tankScale=THREE.MathUtils.clamp(.57+width*.085,.66,1);
  for (const [id,species] of Object.entries(FISH)) {
    const count=settings.stock[id];
    if (!count) continue;
    const geometry=resources.keep(fishGeometry(species,settings.quality!=='eco'));
    const meshes=Array.from({length:count},()=>{
      const stroke=new THREE.Vector4();
      const material=fishMaterial(resources,species,uniforms,stroke);
      const mesh=placeMesh(scene,geometry,material,0,0,0,tankScale*species.size*(.78+random()*.42));
      mesh.userData.swimStroke=stroke;
      const glowColor=[2,12,17,19].includes(species.pattern)?'#fd79bf':[0,8,9,21].includes(species.pattern)?'#53ebba':
        [5,7,11,13].includes(species.pattern)?'#679fff':'#52d4ed';
      // A glowing fish lights the sand, rock and coral it swims over within about two body lengths
      // of the bottom, fading with distance and adding to the colour the colonies already cast.
      options?.emitters?.push({position:mesh.position,color:new THREE.Color(glowColor),
        radius:4.2*species.size,power:3.2*species.size,visible:()=>mesh.visible});
      return mesh;
    });
    movement.add(id,species,meshes,random,swimClearance(clearanceGeometry(species,geometry)));
  }
  const rays=makeRays(scene,resources,uniforms,random,settings.stock.ray);
  if (!rays.length) return Object.assign((delta,day)=>movement.draw(delta,day),{ startle:movement.startle });
  for (const {node} of rays) node.scale.multiplyScalar(tankScale);
  movement.add('ray',{pattern:22,speed:.64},rays.map(({node})=>node),random,
    {radius:1.83,height:1.05,nose:.45,contact:{center:-.45,half:[1.31,.55,1.47]}});
  return Object.assign((delta,day)=>{
    movement.draw(delta,day);
    for (const ray of rays) {
      const {whip,node,phase}=ray;
      const stroke=node.userData.swimStroke;
      whip.rotation.y=(.08+.18*stroke.y)*Math.sin(stroke.x+phase);
      // Settled on the sand, the ray sinks into it until only its back shows.
      const stay=options?.swimmingContacts?.get(node)?.activity;
      const buried=stay?.until && (stay.kind==='bury' || stay.kind==='rest') ? 1 : 0;
      ray.sink=THREE.MathUtils.damp(ray.sink ?? 0,buried,buried ? 1.4 : 3,delta);
      for (const child of node.children) {
        child.userData.restY??=child.position.y;
        child.position.y=child.userData.restY-ray.sink*.16;
      }
    }
  },{ startle:movement.startle });
}
