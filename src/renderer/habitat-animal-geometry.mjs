import * as THREE from '../../node_modules/three/build/three.module.js';
import { skinPatterns, tissue } from './habitat-animal-surface.mjs';

// Each animal is a single indexed mesh. Vertex data identifies the joint/pivot of a wing,
// leg or tail, so every individual can articulate without a draw call for each appendage.
export const JOINT = { fixed:0, leg:1, wing:2, tail:3, ripple:4, feeler:5, paddle:6, shin:7, sole:8, perchFoot:9 };
const fixed = [JOINT.fixed,0,0,0,0];
const axes = new THREE.Vector3(0,1,0);
const sphereCache = new Map();
function sphere(quality) {
  if (!sphereCache.has(quality)) {
    const segments = {eco:8,balanced:12,high:16}[quality] ?? 12;
    sphereCache.set(quality,new THREE.SphereGeometry(1,segments,segments/2+1));
  }
  return sphereCache.get(quality);
}
const rod = new THREE.CylinderGeometry(.76,1,1,7,1);
const spike = new THREE.ConeGeometry(1,1,8,1);

// Anatomical cross-sections along the spine join the hips, shoulders, neck and jaw
// into a continuous contour. Each station is [x, spine height, half-height, half-width, lateral bend].
function bodyGeometry(stations, quality) {
  const sides = quality === 'eco' ? 10 : quality === 'high' ? 20 : 16;
  const steps = quality === 'eco' ? 2 : 3;
  const vertices = [], faces = [];
  const rings = (stations.length - 1) * steps + 1;
  for (let ring = 0; ring < rings; ring++) {
    const index = Math.min(stations.length - 2, Math.floor(ring / steps));
    const t = ring / steps - index;
    const a=stations[Math.max(index-1,0)], b=stations[index], c=stations[index+1], d=stations[Math.min(index+2,stations.length-1)];
    const profile = (axis) => {
      const start=b[axis]??0, end=c[axis]??0;
      const v0=(end-(a[axis]??0))*.5, v1=((d[axis]??0)-start)*.5;
      return start+t*(v0+t*(3*(end-start)-2*v0-v1+t*(2*(start-end)+v0+v1)));
    };
    const x = THREE.MathUtils.lerp(b[0], c[0], t), y = profile(1), z = profile(4);
    const height = Math.max(.001,profile(2)), width = Math.max(.001,profile(3));
    for (let side=0; side<sides; side++) {
      const angle=side*Math.PI*2/sides;
      vertices.push(x, y+height*Math.cos(angle), z+width*Math.sin(angle));
      if (!ring) continue;
      const current=ring*sides+side, next=ring*sides+(side+1)%sides;
      faces.push(current-sides,next-sides,current,next-sides,next,current);
    }
  }
  for (let side=1;side<sides-1;side++) {
    const last=(rings-1)*sides;
    faces.push(0,side+1,side,last,last+side,last+side+1);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  return geometry;
}

const traits = {
  knobtail:'knob', leafGecko:'leafTail', helmetGecko:'helmet', crestedGecko:'eyelash', greenAnole:'dewlap',
  collaredLizard:'collar', basilisk:'sailback', fireSkink:'smooth', sandSkink:'smooth', crocSkink:'armor',
  hornedViper:'horns', eyelashViper:'horns', pancakeTortoise:'flatShell', hornedFrog:'brows',
  milkFrog:'bigEyes', redEye:'bigEyes', splendidLeaf:'bigEyes', fennec:'largeEars', jerboa:'tuftedTail',
  kangarooRat:'tuftedTail', marmoset:'earTufts', tamarin:'mane', agouti:'shortTail',
  hercules:'horn', rainbowStag:'mandibles', goliath:'fork', orchidMantis:'petalLegs', flowerMantis:'petalLegs',
  leafInsect:'broadLeaf', leafcutter:'carryLeaf', fiddlerCrab:'largeClaw', regalJumping:'wideEyes',
  cometMoth:'trailingWings', atlasMoth:'hookedWings', sunConure:'shortFan', greenHeron:'plume', egret:'plume',
  yellowWagtail:'longFan', toco:'bigBill', keelToucan:'bigBill',
};


function buildModel(species,quality) {
  const trait=traits[species.id];
  const positions=[], normals=[], colors=[], joints=[], details=[], indices=[];
  const surfaces=[], pigments=[];
  const skinType = { reptiles:tissue.scale, amphibians:tissue.bare, birds:tissue.feather, mammals:tissue.fur,
    insects:tissue.cuticle, arachnids:tissue.cuticle, fish:tissue.scale, molluscs:tissue.bare,
    crustaceans:tissue.cuticle, invertebrates:tissue.cuticle }[species.group] ?? tissue.alien;
  const pattern = Math.max(0, skinPatterns.indexOf(species.pattern));
  const primary = new THREE.Color(species.color), accent = new THREE.Color(species.accent);
  const shadow = primary.clone().multiplyScalar(.32);
  const belly = primary.clone().lerp(new THREE.Color('#f6dcb1'),.40);
  const shell = primary.clone().lerp(accent,.24);
  const eye = new THREE.Color('#141824'), catchlight = new THREE.Color('#eaeada');
  const mat = {skin:primary,body:primary,accent,belly,dark:shadow,shell,eye,light:catchlight,leaf:new THREE.Color('#659554')};
  const matrix = new THREE.Matrix4(), normalMatrix = new THREE.Matrix3(), rot = new THREE.Quaternion();
  const euler = new THREE.Euler(), p = new THREE.Vector3(), n = new THREE.Vector3();
  const center = new THREE.Vector3(), size = new THREE.Vector3(), shade = new THREE.Color();
  const eyeSpec = species.pattern === 'mask' ? 'accent' : 'skin';
  const marked = primary.clone().multiplyScalar(.20).lerp(accent,.19);

  function append(geometry, ink, rig, fluorescent) {
    const offset=positions.length/3, at=geometry.attributes.position, norm=geometry.attributes.normal;
    normalMatrix.getNormalMatrix(matrix);
    for(let i=0;i<at.count;i++) {
      p.fromBufferAttribute(at,i).applyMatrix4(matrix);
      n.fromBufferAttribute(norm,i).applyNormalMatrix(normalMatrix);
      positions.push(p.x,p.y,p.z); normals.push(n.x,n.y,n.z);
      shade.copy(mat[ink]);
      const surface=ink==='eye'||ink==='light' ? tissue.eye : ink==='shell' ? tissue.shell : ink==='dark' ? tissue.horn : skinType;
      surfaces.push(surface, ink==='skin' ? pattern : 0);
      pigments.push(Math.round(marked.r*255),Math.round(marked.g*255),Math.round(marked.b*255));
      let light=fluorescent;
      if (ink==='skin') {
        // Dorsal pigment and countershading follow anatomy independently of the light direction.
        shade.lerp(belly, Math.max(0,-n.y)*.60);
        shade.multiplyScalar(.94-.11*Math.max(0,n.y));
        if (species.form==='orb') {
          // Light diffuses from the lobed organ underneath the mantle and fades before the crown.
          const angle=Math.atan2(p.z,p.x);
          const height=.43+.045*Math.cos(3*angle+.6)+.025*Math.sin(5*angle);
          const lobe=.45+.55*(.5+.5*Math.cos(3*angle+.52))**2;
          light+=lobe*Math.exp(-((p.y-height)**2)/.012);
          shade.lerp(accent,.48*light);
        } else if (pattern) light+=.26*THREE.MathUtils.smoothstep(Math.sin(p.x*19.+p.z*11.)*Math.cos(p.y*18.-p.z*9.),.29,.87);
      }
      colors.push(shade.r,shade.g,shade.b);
      joints.push(rig[0],rig[1],rig[2],rig[3]); details.push(rig[4],light);
    }
    if(geometry.index) for(const i of geometry.index.array) indices.push(offset+i);
    else for(let i=0;i<at.count;i++) indices.push(offset+i);
  }
  function oval(ink,x,y,z,sx,sy,sz,rig=fixed,angles=null,light=0) {
    rot.setFromEuler(euler.set(...(angles ?? [0,0,0])));
    matrix.compose(center.set(x,y,z),rot,size.set(sx,sy,sz));
    append(sphere(quality),ink,rig,light);
  }
  function body(ink,stations,rig=fixed) {
    const geometry=bodyGeometry(stations,quality);
    matrix.identity();
    append(geometry,ink,rig,0);
    geometry.dispose();
  }
  function segment(ink,from,to,radius,pointed=false,rig=fixed,light=0) {
    p.set(to[0]-from[0],to[1]-from[1],to[2]-from[2]);
    const length=p.length();
    if (!length) return;
    rot.setFromUnitVectors(axes,p.divideScalar(length));
    center.set((from[0]+to[0])/2,(from[1]+to[1])/2,(from[2]+to[2])/2);
    matrix.compose(center,rot,size.set(radius,length,radius));
    append(pointed ? spike : rod,ink,rig,light);
  }
  // Cambered, tapered membranes with the local +Y side facing upward on either wing.
  function membrane(ink,outline,mid,rig,light=0) {
    const geom=new THREE.BufferGeometry(), vertices=[...mid,...outline.flat()], faces=[];
    const reverse = (outline[0][0]-mid[0])*(outline[1][2]-mid[2])-(outline[1][0]-mid[0])*(outline[0][2]-mid[2]) > 0;
    for (let i=0;i<outline.length;i++) {
      const a=i+1,b=(i+1)%outline.length+1;
      faces.push(0,reverse ? b : a,reverse ? a : b);
    }
    geom.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    geom.setIndex(faces); geom.computeVertexNormals();
    matrix.identity(); append(geom,ink,rig,light); geom.dispose();
  }
  function eyes(x,y,z,r,rig=fixed) {
    const slit=['gecko','viper','fox'].includes(form);
    for(const side of [-1,1]) {
      oval('body',x,y,z*side,r*1.06,r*.87,r*.55,rig);
      oval('shell',x+r*.07,y,(z+r*.25)*side,r*.88,r*.71,r*.40,rig);
      oval('eye',x+r*.13,y,(z+r*.52)*side,r*(slit?.24:.57),r*.64,r*.24,rig);
      oval('light',x+r*.29,y+r*.23,(z+r*.72)*side,r*.15,r*.12,r*.07,rig);
    }
  }
  function limb(side,hip,knee,foot,radius,phase,webbed=false) {
    const reflect=([x,y,z])=>[x,y,z*side];
    const h=reflect(hip),k=reflect(knee),f=reflect(foot);
    const rig=[JOINT.leg,...h,phase+(side<0 ? Math.PI : 0)];
    const lower=[JOINT.shin,...h,rig[4]];
    segment('body',h,k,radius,false,rig);
    segment('shell',k,f,radius*.7,false,lower);
    oval('body',...k,radius*.80,radius*.87,radius*.82,rig);
    const toes=webbed || skinType===tissue.scale || form==='wader';
    const sole=[f[0]+radius*.53,f[1],f[2]];
    oval('body',...sole,radius*(toes?1.16:1.42),radius*.39,radius*(webbed?1.05:.69),lower);
    if(toes) for(let j=-1;j<=1;j++) {
      const length=(form==='wader'?4.4:webbed?2.45:1.86)-.33*Math.abs(j);
      const end=[sole[0]+radius*length,f[1]-.012,sole[2]+j*radius*(webbed?1.42:1.25)];
      segment('body',sole,end,radius*.20,true,lower);
      if(webbed) oval('belly',...end,radius*.34,radius*.13,radius*.29,lower);
    }
  }
  function reptile() {
    const gecko=form==='gecko', iguana=form==='iguana', crest=iguana || form==='agama', chameleon=form==='chameleon';
    const salamander=form==='salamander'||form==='newt';
    const h=chameleon ? .41 : .27;
    const stomach = chameleon ? .30 : .175, girth = gecko ? .224 : .195;
    body('skin',[[-.49,h,.082,.077],[-.35,h,.145,girth*.89],[-.08,h,stomach,girth],
      [.17,h+.015,stomach*.83,girth*.86],[.294,h+.057,.097,.126],
      [.438,h+.085,crest?.17:.14,gecko?.202:.176],[.542,h+.061,.113,.148],[.698,h+.043,.042,.054],[.726,h+.042,.009,.012]]);
    for(const s of [-1,1]) {
      segment('dark',[.513,h+.019,s*.145],[.686,h+.032,s*.051],.007,true);
      oval('dark',.663,h+.081,s*.061,.012,.008,.007);
    }
    eyes(.52,h+.145,gecko?.182:.16,chameleon?.109:.055);
    if(trait==='eyelash'||trait==='helmet') for(const s of [-1,1]) {
      for(let j=0;j<4;j++) segment('shell',[.59-j*.07,h+.197,s*.115],
        [.57-j*.085,h+.24+(trait==='helmet'?.09:.028),s*.153],.037,true);
    }
    if(trait==='dewlap') oval('accent',.345,h-.01,0,.131,.17,.038);
    if(trait==='collar') oval('dark',.295,h+.076,0,.037,.154,.190);
    if(trait==='sailback') membrane('accent',[[.46,h+.15,0],[.30,h+.53,0],[-.41,h+.45,0],[-.46,h+.10,0]],
      [0,h+.25,.01],fixed,.18);
    if(trait==='armor') for(let j=0;j<7;j++) for(const s of [-1,1]) {
      const x=-.40+j*.12;
      segment('shell',[x,h+.13,s*.08],[x-.048,h+.211,s*.12],.052,true);
    }
    if(crest) for(let j=0;j<9;j++) {
      const x=-.49+j*.118, crown=.19+.10*Math.sin((j+1)*Math.PI/10);
      segment('accent',[x,h+crown*.51,0],[x-.06,h+crown+.05,0],.062,true,fixed,.19);
    }
    if(chameleon) segment('shell',[.35,h+.21,0],[.28,h+.48,0],.14,true);
    if(form==='agama') oval('shell',.34,h+.014,0,.16,.17,.21);
    for(const s of [-1,1]) {
      const spread=trait==='smooth'?.23:.34;
      limb(s,[.25,h,.13],[.21,h-.04,spread-.02],[.36,.063,spread],.066,0,gecko||salamander);
      limb(s,[-.28,h,.14],[-.44,h-.06,spread],[-.30,.060,spread+.06],.078,Math.PI,gecko||salamander);
    }
    const root=[-.39,h,0],rig=[JOINT.tail,...root,0];
    if(chameleon) {
      let last=root;
      for(let j=0;j<=12;j++) {
        const a=j*.45, radius=.27-j*.013;
        const next=[-.68+Math.cos(a+.52)*radius,h+.04-Math.sin(a+.52)*radius,0];
        segment('skin',last,next,.105-j*.006,false,rig); last=next;
      }
    } else {
      const tail=[];
      for(let j=0;j<=7;j++) {
        const t=j/7, radius=(.007+(1-t)**.81*(gecko?.133:.092));
        tail.push([-.36-t*.78,h-.11*t,radius,radius*(gecko?1.16:1),.072*Math.sin(t*4.3)]);
      }
      body('skin',tail.reverse(),rig);
      const last=[tail[0][0],tail[0][1],tail[0][4]];
      if(trait==='knob') oval('accent',...last,.083,.061,.067,rig);
      if(trait==='leafTail') oval('skin',-.93,h-.09,.06,.24,.048,.15,rig,[0,-.24,0]);
    }
  }
  function serpent() {
    const rig=[JOINT.ripple,0,0,0,0],alien=form==='ribbon';
    const curve=species.id==='sidewinder' || species.id==='hornedViper' ? .075 : .21;
    const spine=[];
    for(let i=0;i<19;i++) {
      const t=i/18,x=-1.24+t*2.15,z=Math.sin(t*7.4)*curve;
      const r=.043+.097*Math.sin(Math.PI*t*.85);
      spine.push([x,.020+r,r,alien?r*1.48:r,z]);
      if(alien && i%2===0) segment('accent',[x,.16,z],[x-.058,.29+r,z],.05,true,rig,.72);
    }
    const z=Math.sin(7.4)*curve;
    spine.push([.977,.151,.102,form==='viper'?.177:.123,z],[1.070,.147,.086,.117,z],[1.171,.134,.038,.045,z],[1.18,.134,.01,.01,z]);
    body('skin',spine,rig);
    for(const s of [-1,1]) {
      oval('eye',1.04,.201,z+s*.108,.039,.037,.031,rig);
      if(trait==='horns') segment('accent',[.987,.23,z+s*.11],[.963,.325,z+s*.145],.039,true,rig,.33);
    }
  }
  function chelonian() {
    oval('belly',0,.23,0,.53,.18,.36);
    const dome=trait==='flatShell'?.68:1;
    oval('skin',-.04,.33,0,.55,.31*dome,.378);
    // Keratin plates follow the dome. A recessed border and smaller growth ring catch the raking light.
    const shellPoint=(u,v,lift)=>[-.04+.55*u,.33+.31*dome*Math.sqrt(Math.max(.02,1-u*u-v*v))+lift,.378*v];
    for(let row=-1;row<=1;row++) for(let i=0;i<5-Math.abs(row);i++) {
      const u=(i-(row===0?2:1.5))*.35, v=row*(.50-.09*u*u);
      const outline=(scale,lift)=>Array.from({length:6},(_,j)=>{
        const a=Math.PI*j/3;
        return shellPoint(u+.196*scale*Math.cos(a),v+.292*scale*Math.sin(a),lift);
      });
      membrane('shell',outline(1,.006),shellPoint(u,v,.031),fixed);
      membrane(species.id==='starTortoise'?'accent':'skin',outline(.68,.021),shellPoint(u,v,.035),fixed,.10);
    }
    oval(eyeSpec,.54,.32,0,.23,.12,.14); eyes(.64,.36,.105,.043);
    segment('body',[-.48,.21,0],[-.72,.13,0],.067,true);
    for(const s of [-1,1]) {
      limb(s,[.29,.21,.21],[.35,.17,.34],[.39,.06,.36],.09,0);
      limb(s,[-.29,.21,.21],[-.32,.16,.34],[-.38,.06,.33],.09,Math.PI);
    }
  }
  function anuran() {
    const toad=form==='toad';
    body('skin',[[-.51,.19,.015,.033],[-.39,.215,.132,.179],[-.19,.25,toad?.22:.187,.293],
      [.015,.269,.19,.28],[.22,.281,.172,.252],[.38,.268,.122,.209],[.521,.252,.035,.063],[.535,.252,.012,.017]]);
    eyes(.35,.419,.173,trait==='bigEyes'?.111:.089);
    for(const s of [-1,1]) {
      if(trait==='brows') segment('accent',[.30,.411,s*.154],[.21,.577,s*.213],.093,true);
      oval('skin',-.27,.205,s*.219,.28,.145,.142,fixed,[0,-s*.34,.13]);
      limb(s,[-.22,.21,.20],[-.50,.11,.32],[-.19,.06,.35],.103,Math.PI,true);
      limb(s,[.17,.23,.17],[.13,.14,.32],[.33,.051,.37],.062,0,true);
    }
  }
  function mammal() {
    const fox=form==='fox', hare=form==='hare', monkey=form==='monkey', tapir=form==='tapir';
    const h=tapir?.48:fox?.42:monkey?.39:.30;
    const hip=tapir?.282:.221;
    body('skin',[[tapir?-.68:-.55,h-.01,.021,.029],[-.41,h,.205,hip*.88],[-.22,h+.016,tapir?.31:.24,hip],
      [.017,h+.01,tapir?.28:.196,hip*.86],[.20,h+.041,.197,hip*.85],[.265,h+.167,.132,.129],
      [.369,h+.206,monkey?.193:.16,.163],[.483,h+.181,.144,.139],
      [.558,h+.146,.087,.104],[tapir?.739:fox?.681:.632,h+.13,.036,.047]]);
    oval('dark',tapir?.733:.663,h+.17,0,.05,.056,.073);
    eyes(.46,h+.253,.149,.046);
    for(const s of [-1,1]) {
      const earHeight=hare?.29:trait==='largeEars'?.249:.096;
      oval('shell',.31,h+.37+earHeight*.41,s*.117,.080,earHeight,.074,fixed,[s*.22,0,-.12]);
      oval('belly',.337,h+.39+earHeight*.41,s*.144,.054,earHeight*.70,.042);
      if(trait==='earTufts'||trait==='mane') for(let j=0;j<5;j++) {
        const a=j*.48;
        oval(trait==='earTufts'?'belly':'accent',.31-.069*Math.sin(a),h+.22+.14*Math.cos(a),
          s*(.162+.053*Math.sin(a)),.067,.116,.085,fixed,[s*(a-.6),0,-.13]);
      }
      limb(s,[.22,h-.07,.14],[.24,h*.51,.17],[.30,.068,.17],tapir?.091:.065,0);
      limb(s,[-.31,h-.05,.14],[-.42,h*.55,.18],[-.30,.07,.19],tapir?.109:.086,Math.PI);
    }
    const rig=[JOINT.tail,-.42,h+.05,0,0];
    if(fox) {
      oval('skin',-.67,h+.12,0,.31,.145,.15,rig,[0,0,-.33]);
      oval('belly',-.89,h+.22,0,.145,.10,.10,rig,[0,0,-.33]);
    } else if(monkey || (form==='rodent' && trait!=='shortTail')) {
      let last=[-.40,h+.05,0];
      for(let j=1;j<=7;j++) {
        const next=[-.40-j*.092,h+.05+Math.sin(j*.41)*(monkey?.53:.13),Math.sin(j*.35)*.12];
        segment(j%2&&monkey?'shell':'body',last,next,.062-j*.004,j===7,rig);
        last=next;
      }
      if(trait==='tuftedTail') oval('dark',...last,.105,.041,.046,rig);
    } else oval('belly',-.52,h+.09,0,.11,.093,.10,rig);
  }
  function avian() {
    const wader=form==='wader',toucan=form==='toucan',parrot=form==='parrot',hummer=form==='hummingbird';
    const y=wader?.64:.23;
    const head=wader?y+.42:y+.175;
    body('skin',[[-.482,y+.035,.016,.025],[-.325,y+.018,.125,.132],[-.131,y,.187,.18],
      [.066,y,.193,.199],[.161,y+.036,.163,.152],[.245,wader?y+.236:y+.117,wader?.074:.12,wader?.061:.105],
      [.348,head,.156,.141],[.442,head-.004,.103,.106],[.50,head-.014,.031,.051]]);
    eyes(.388,head+.039,.122,.040);
    const length=trait==='bigBill'?.51:toucan?.40:wader?.41:hummer?.37:form==='kingfisher'?.30:.17;
    const from=[.46,head-.018,0],to=[.46+length,head-(toucan?.081:.012),0];
    segment(toucan||parrot?'accent':'dark',from,to,toucan?.131:hummer?.023:.067,true);
    if(toucan) {
      // The deep, laterally compressed upper bill gives toucans their characteristic profile.
      oval('accent',.49+length*.31,head+.015,0,length*.53,.109,.081,fixed,[0,0,-.065]);
      oval('dark',.48+length*.81,head-.012,0,length*.15,.065,.052,fixed,[0,0,-.30]);
    }
    if(trait==='plume') for(const s of [-1,1]) segment('belly',[.27,head+.088,s*.055],[.025,head+.129,s*.091],.02,true);
    if(parrot) segment('accent',[.56,head+.01,0],[.59,head-.13,0],.057,true);
    for(const s of [-1,1]) {
      const rig=wader?fixed:[JOINT.wing,0,y+.045,s*.102,s];
      if(wader) {
        oval('skin',-.08,y+.01,s*.15,.35,.13,.084);
        limb(s,[.014,.57,.10],[-.04,.31,.12],[.03,.026,.13],.035,0);
      } else {
        const ankle=[-.055,.035,s*.082], footRig=[JOINT.perchFoot,-.07,.15,s*.08,s];
        segment('dark',[-.07,.15,s*.08],ankle,.018,false,footRig);
        for(const tip of [[.026,.018,s*.128],[.041,.016,s*.064],[-.127,.022,s*.076]])
          segment('dark',ankle,tip,.010,true,footRig);
        // Primaries spread at the tips; coverts overlap them along the leading edge.
        const span=hummer?.63:.90;
        membrane('skin',[[.23,y+.052,s*.08],[.16,y+.104,s*span*.63],[-.18,y+.061,s*span],
          [-.46,y+.015,s*span*.80],[-.40,y,s*.32],[-.24,y+.02,s*.08]],[-.035,y+.15,s*span*.45],rig);
        for(let i=0;i<4;i++) {
          const x=-.13-i*.070, z=s*(span*(.77-i*.088));
          oval(i===0?'accent':'shell',x,y+.054,z,.057,.024,span*.29,rig,[s*.053,-s*(.33+i*.084),0],.15);
        }
      }
      const tailLength=trait==='shortFan'?.34:trait==='longFan'||parrot?.61:hummer?.28:.39;
      oval('shell',-.42-tailLength*.30,y+.016,s*.064,tailLength,.034,.071,
        [JOINT.tail,-.30,y,0,0],[0,s*.13,.09],.13);
    }
  }
  function shrimp() {
    const crystal=species.id==='beeShrimp';
    body('skin',[[-.44,.15,.046,.048],[-.24,.23,.106,.094],[.04,.26,.14,.12],[.28,.25,.13,.115],[.40,.26,.065,.063]]);
    for(let i=0;i<6;i++) {
      const x=-.02-i*.085, y=.255-.13*(i/5)**1.65, radius=.124-.010*i;
      oval(crystal && i%2===0?'accent':'shell',x,y,0,.10,radius,radius*.92);
    }
    segment('shell',[.27,.29,0],[.62,.35,0],.042,true);
    eyes(.37,.32,.085,.044);
    for(const s of [-1,1]) {
      const feeler=[JOINT.feeler,.35,.27,s*.07,s];
      segment('shell',[.35,.27,s*.07],[.69,.36,s*.19],.012,false,feeler);
      segment('shell',[.69,.36,s*.19],[1.00,.35,s*.32],.008,true,feeler);
      for(let j=0;j<5;j++) {
        const x=.29-j*.12;
        limb(s,[x,.19,.07],[x+.065,.12,.17],[x+.14,.018,.20],.012,j*.85);
      }
    }
    for(const s of [-1,0,1]) oval('shell',-.54,.116,s*.075,.146,.025,.060,[JOINT.tail,-.42,.15,0,0],[0,-s*.44,.06]);
  }
  function arthropod() {
    const spider=form==='spider'||form==='stalker',scorpion=form==='scorpion',crab=form==='crab';
    const mantis=form==='mantis', stick=form==='stick',cricket=form==='cricket';
    const ant=form==='ant', beetle=form==='beetle', alien=form==='trilobe';
    const segments=form==='millipede'||alien;
    const h=mantis||stick?.345:spider?.24:.19;
    const legs=segments?9:spider||crab||scorpion?4:3;
    if(segments) {
      for(let j=0;j<11;j++) {
        const x=-.65+j*.118,r=.72+.28*Math.sin(j*Math.PI/10);
        oval(j%3===0?'accent':'skin',x,h,0,.145,r*(alien?.15:.108),r*(alien?.27:.115),fixed,null,.1);
      }
    } else if(crab) oval('skin',0,h,0,.37,.17,.345);
    else if(stick) {
      segment('skin',[-.63,h-.03,0],[.43,h+.06,0],.075);
      segment('accent',[-.43,h+.05,.023],[.18,h+.09,.03],.020);
    } else {
      oval('skin',ant?-.37:-.20,h,0,mantis?.38:.31,spider?.205:.146,spider?.224:.159);
      oval('shell',.14,h+.02,0,ant?.12:.208,.133,spider?.151:.134);
    }
    const hx=segments?.62:mantis?.41:.38,hy=mantis?.46:h+.045;
    if(mantis) segment('body',[.13,h,0],[hx,hy,0],.082);
    oval(eyeSpec,hx,hy,0,mantis?.118:.139,.103,mantis?.148:.118);
    eyes(hx+.055,hy+.046,.091,trait==='wideEyes'?.076:.044);
    for(const s of [-1,1]) {
      for(let j=0;j<legs;j++) {
        const t=j/Math.max(1,legs-1), x=segments?.52-t*1.10:.21-t*.59;
        const reach=spider?.49:stick?.44:crab?.39:segments?.22:.30;
        if(mantis&&j===0) {
          limb(s,[.30,.39,.09],[.53,.61,.26],[.57,.37,.28],.059,0);
          if(trait==='petalLegs') oval('accent',.41,.47,s*.184,.11,.050,.079,[JOINT.leg,.30,.39,s*.09,0],null,.35);
        } else {
          limb(s,[x,h,.105],[x+(t-.5)*-.15,h*(cricket && j===2?2.45:1.04),reach*.75],
            [x+(t-.5)*-.26,.033,reach+.053*Math.sin(t*Math.PI)],segments?.027:spider?.050:.039,
            segments ? j*.71 : spider || scorpion ? j*2.35 : j*Math.PI);
        }
      }
      if(!spider && !crab && !scorpion) {
        const rig=[JOINT.feeler,hx,hy,0,s];
        segment('dark',[hx+.05,hy+.04,s*.064],[hx+.185,hy+.17,s*.159],.016,false,rig);
        segment('shell',[hx+.185,hy+.17,s*.159],[hx+.30,hy+.20,s*.236],.012,true,rig);
      }
      if(crab || scorpion) {
        segment('body',[.26,h+.018,s*.12],[.46,h+.06,s*.38],.074);
        oval('accent',.51,h+.09,s*.39,.139,.109,.095);
        segment('accent',[.56,h+.11,s*.42],[.73,h+.149,s*.44],.052,true);
        segment('body',[.55,h+.066,s*.36],[.72,h+.080,s*.39],.038,true);
        if(trait==='largeClaw' && s>0) oval('accent',.53,h+.115,s*.406,.197,.159,.124);
      }
      if(beetle||cricket) oval('skin',-.179,h+.089,s*.079,.326,.096,.095,fixed,[s*.21,s*.054,0],.10);
      if(trait==='mandibles'||trait==='fork') segment('dark',[.394,h+.11,s*.07],
        [.65,h+(trait==='fork'?.30:.136),s*(trait==='fork'?.062:.16)],.062,true);
    }
    if(scorpion) {
      let last=[-.36,h,0];
      for(let j=1;j<=6;j++) {
        const a=j*.41,next=[-.36-.29*Math.sin(a),h+.32*(1-Math.cos(a)),0];
        segment('shell',last,next,.10-j*.006,false,[JOINT.tail,-.36,h,0,0]);
        oval('body',...next,.095-j*.006,.09-j*.006,.091-j*.006,[JOINT.tail,-.36,h,0,0]);
        last=next;
      }
      segment('accent',last,[last[0]+.16,last[1]-.085,0],.069,true,[JOINT.tail,-.36,h,0,0],.42);
    }

    if(trait==='horn') segment('dark',[.21,h+.14,0],[.72,h+.31,0],.08,true);
    if(trait==='broadLeaf'||trait==='carryLeaf') {
      const x=trait==='carryLeaf'?.44:-.092,y=trait==='carryLeaf'?.45:h+.05;
      oval(trait==='carryLeaf'?'leaf':'skin',x,y,0,.36,.056,.17,fixed,[0,0,trait==='carryLeaf'?.79:.08]);
      segment('accent',[x-.24,y+.044,0],[x+.25,y+.061,0],.017,true);
    }
  }
  function wingedInsect() {
    const dragon=form==='dragonfly',firefly=form==='firefly',moth=form==='moth';
    oval('skin',dragon?-.16:-.055,.23,0,dragon?.57:.306,.079,.081);
    oval(firefly?'accent':'shell',-.27,.222,0,.14,.077,.079,fixed,null,firefly?1.30:.22);
    oval('body',.14,.244,0,.128,.116,.111);
    eyes(.24,.28,.059,dragon?.082:.045);
    for(const s of [-1,1]) {
      const rig=[JOINT.wing,.09,.28,s*.06,s];
      segment('dark',[.19,.28,s*.05],[.36,.37,s*.144],.013,true);
      for(let j=0;j<2;j++) {
        const x=.13-j*(dragon?.23:.17),len=firefly?.39:dragon?.81:j?.49:.66;
        const lead=dragon?.058:firefly?.06:moth?.21:.27, trail=dragon?.099:moth?.30:.24;
        const z=s*len,mid=[x-.020,.328,s*len*.54];
        membrane(j===0?'skin':'shell',[[x+.08,.28,s*.058],[x+lead,.32,z*.70],
          [x+(moth?.04:lead*.66),.29,z],[x-trail,.26,z*.92],[x-trail*.84,.26,z*.40],[x-.09,.27,s*.07]],mid,rig,.23);
        segment('accent',[x+.05,.289,s*.09],[x+lead*.70,.321,z*.73],.013,false,rig,.46);
        if(!dragon && !firefly) {
          oval('dark',x-.025,.307,z*.70,lead*.40,.013,.105,rig);
          oval('accent',x-.022,.319,z*.70,lead*.26,.012,.067,rig,null,.79);
          if(trait==='trailingWings'&&j===1) oval('accent',x-.27,.272,z*.83,.252,.017,.041,rig,[0,s*.24,0],.48);
          if(trait==='hookedWings'&&j===0) oval('accent',x+lead*.60,.29,z*.94,.092,.019,.063,rig,null,.48);
        }
      }
    }
  }
  function fish() {
    const y=.19;
    const shoaling=form==='fish', height=shoaling ? (species.id==='rainbowfish'?.78:.61) : 1;
    const girth=shoaling ? .72 : 1;
    const spine=[[-.488,y,.030,.031],[-.39,y,.063,.045],[-.19,y,.171,.112],[.046,y,.208,.144],
      [.231,y+.008,.162,.126],[.353,y+.003,.112,.094],[.46,y-.012,.048,.045],[.491,y-.014,.009,.015]];
    if(shoaling) {
      // A silver flank catches the light between the dark back and species-coloured fins.
      mat.skin=primary.clone().lerp(new THREE.Color('#a5bdb4'),.31);
      mat.shell=mat.skin.clone().lerp(belly,.32);
    }
    body('skin',spine.map(([x,cy,h,r])=>[x,cy,h*height,r*girth]));
    eyes(.324,y+.061*height,.105*girth,.048*(shoaling?.78:1));
    const rig=[JOINT.tail,-.34,y,0,0];
    membrane('accent',[[-.35,y,0],[-.75,y+.22*height,.014],[shoaling?-.55:-.66,y,.010],[-.72,y-.206*height,.012]],
      [-.54,y,.024],rig,.31);
    membrane('shell',[[.17,y+.14*height,0],[-.17,y+.42*height,.01],[-.27,y+.14*height,0]],[0,y+.20*height,.02],fixed,.14);
    for(const s of [-1,1]) {
      const fin=[JOINT.paddle,.15,y,s*.105*girth,s];
      membrane('accent',[[.16,y,s*.10*girth],[-.11,y-.09*height,s*.34*girth],[-.08,y-.11*height,s*.14*girth]],
        [-.02,y-.05*height,s*.18*girth],fin,.30);
      if(form==='catfish') segment('shell',[.44,y-.03,s*.03],[.63,y-.10,s*.19],.015,true);
    }
  }
  function gastropod() {
    oval('belly',-.09,.102,0,.55,.095,.15,[JOINT.sole,0,0,0,0]);
    oval('body',.34,.182,0,.176,.144,.139);
    oval('skin',-.12,.324,0,.294,.284,.227);
    for(const s of [-1,1]) {
      let last=[-.075,.32,s*.232];
      for(let j=1;j<=14;j++) {
        const a=j*.51,r=.018+j*.012,next=[-.12+Math.cos(a)*r,.322+Math.sin(a)*r,s*(.235-r*.22)];
        segment('accent',last,next,.016,false,fixed,.22); last=next;
      }
      const feeler=[JOINT.feeler,.39,.25,s*.07,s];
      segment('body',[.38,.253,s*.073],[.51,.445,s*.155],.025,false,feeler);
      oval('eye',.51,.444,s*.155,.031,.031,.031,feeler,null,.16);
    }
  }
  function alienWalker() {
    const tall=form==='strider',spire=form==='spire',hopper=form==='hopper',grazer=form==='grazer';
    const h=tall?.88:spire?.59:hopper?.38:.44;
    const breadth=grazer?.29:hopper?.184:.214;
    body('skin',[[-.52,h+.014,.013,.022],[-.39,h+.037,.162,breadth*.82],[-.19,h+.044,spire?.294:.216,breadth],
      [.018,h+.075,spire?.322:hopper?.169:.217,breadth*.89],[.17,h+.048,.152,breadth*.65],
      [.31,h+.106,.142,.159],[.438,h+.16,.109,.147],[.506,h+.115,.062,.105],[.53,h+.09,.017,.041]]);
    const crown=spire?3:grazer?6:2;
    for(let j=0;j<crown;j++) {
      const x=-.35+(j+.50)*.7/crown,lift=spire?.484:grazer?.19:.23;
      segment('accent',[x,h+.14,0],[x-.111,h+lift+.13+.054*Math.sin(j),0],spire?.105:.084,true,fixed,.82);
    }
    for(const s of [-1,1]) {
      // Narrow coloured seams follow the edges of overlapping lateral gill covers.
      for(let j=0;j<3;j++) {
        const x=-.275+j*.132, z=s*breadth*(.83+.07*Math.sin(j));
        oval('shell',x,h+.01,z,.111,.109,.044,fixed,[s*.25,0,-.31]);
        oval('accent',x-.053,h+.014,z+s*.025,.026,.076,.022,fixed,[s*.25,0,-.31],.49);
      }
      for(let j=0;j<(hopper?2:3);j++) {
        const x=.27-j*(hopper?.52:.26);
        limb(s,[x,h-.055,.13],[x+(j===0?.12:-.15),h*(hopper?1.35:.65),.37],
          [x+(j===0?.19:-.20),.059,tall?.47:.42],hopper&&j===1?.108:.059,j*Math.PI);
      }
      const stalk=[.24,h+.12,s*.115],tip=[.46,h+.28,s*.213];
      segment('shell',stalk,tip,.045);
      oval('accent',...tip,.086,.084,.085,fixed,null,.92);
      oval('eye',tip[0]+.052,tip[1],tip[2],.053,.052,.054);
    }
  }
  function alienFlier() {
    const orb=form==='orb',petal=form==='petal',h=.43;
    if(orb) {
      body('skin',[[-.316,h,.016,.029],[-.283,h+.028,.127,.144],[-.135,h+.05,.243,.254],
        [.018,h+.066,.296,.302],[.139,h+.05,.252,.269],[.256,h+.014,.164,.158],[.316,h,.016,.027]]);
    } else {
      body('skin',[[-.505,h+.024,.012,.020],[-.32,h+.014,.078,.103],[-.14,h+.023,.122,.18],
        [.057,h+.054,.152,.19],[.23,h+.077,.115,.14],[.369,h+.054,.060,.094],[.421,h+.024,.011,.021]]);
    }
    if(orb) {
      for(let j=0;j<7;j++) {
        const a=j*Math.PI*2/7,x=Math.cos(a)*.23,z=Math.sin(a)*.22,rig=[JOINT.feeler,x,h-.14,z,j];
        segment('shell',[x,h-.14,z],[x-.05,h-.38,z+.044],.036,false,rig);
        const tip=[x-.14-.028*Math.sin(a),h-.49-.09*Math.cos(a*2),z+.073];
        segment('accent',[x-.05,h-.38,z+.044],tip,.023,true,rig,.27+.16*Math.cos(a));
      }
    } else for(const s of [-1,1]) {
      const rig=[JOINT.wing,0,h,s*.10,s];
      if(petal) for(let j=0;j<3;j++) {
        oval(j===1?'accent':'skin',.20-j*.22,h+.053,s*(.43+.06*Math.sin(j)),.145,.044,.39,rig,
          [s*.11,s*(.28-j*.21),0],.44+j*.097);
      } else {
        membrane('skin',[[.40,h,s*.07],[.15,h+.07,s*.46],[-.29,h+.21,s*1.06],[-.41,h+.08,s*.84],
          [-.29,h-.03,s*.39],[-.56,h-.10,s*.13]],[-.04,h+.15,s*.41],rig,.29);
        segment('accent',[.22,h+.04,s*.14],[-.29,h+.21,s*1.06],.025,true,rig,.96);
      }
    }
    eyes(.25,h+.069,orb?.21:.143,.057);
    if(!orb) segment('accent',[-.36,h,0],[-.96,h+.02,0],.063,true,[JOINT.tail,-.36,h,0,0],.81);
  }
  const form=species.form;
  const builders={
    lizard:reptile,gecko:reptile,agama:reptile,chameleon:reptile,iguana:reptile,salamander:reptile,newt:reptile,
    snake:serpent,viper:serpent,ribbon:serpent,tortoise:chelonian,turtle:chelonian,frog:anuran,toad:anuran,
    rodent:mammal,hare:mammal,fox:mammal,monkey:mammal,tapir:mammal,bird:avian,parrot:avian,toucan:avian,
    hummingbird:avian,wader:avian,kingfisher:avian,dragonfly:wingedInsect,firefly:wingedInsect,moth:wingedInsect,
    butterfly:wingedInsect,fish,catfish:fish,snail:gastropod,strider:alienWalker,grazer:alienWalker,
    spire:alienWalker,hopper:alienWalker,orb:alienFlier,sail:alienFlier,petal:alienFlier,
    scorpion:arthropod,spider:arthropod,millipede:arthropod,beetle:arthropod,mantis:arthropod,
    stick:arthropod,cricket:arthropod,ant:arthropod,crab:arthropod,shrimp,trilobe:arthropod,stalker:arthropod,
  };
  builders[form]();
  const geometry=new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('habitatPigment',new THREE.Uint8BufferAttribute(pigments,3,true));
  geometry.setAttribute('habitatSurface',new THREE.Uint8BufferAttribute(surfaces,2));
  geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setAttribute('habitatJoint',new THREE.Float32BufferAttribute(joints,4));
  geometry.setAttribute('habitatDetail',new THREE.Float32BufferAttribute(details,2));
  geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  return geometry;
}

export function makeHabitatAnimalGeometry(resources,species,quality='balanced') {
  return resources.keep(buildModel(species,quality));
}
