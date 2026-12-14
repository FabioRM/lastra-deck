import * as THREE from '../../node_modules/three/build/three.module.js';
import { patternCode, tissue, finishes } from './habitat-animal-surface.mjs';
import { liveryFor } from './habitat-liveries.mjs';

// Each animal is a single indexed mesh. Vertex data identifies the joint/pivot of a wing,
// leg or tail, so every individual can articulate without a draw call for each appendage.
// Each species also has its own livery (colours by body region, up to two marking layers, a finish,
// iris and pupil) and its own proportions and optional parts, so no two species of a habitat share a shape.
export const JOINT = { fixed:0, leg:1, wing:2, tail:3, ripple:4, feeler:5, paddle:6, shin:7, sole:8, perchFoot:9, load:10, fruit:11 };
export const REGION = { body:0, head:1, tail:2, limb:3, wing:4, fin:5, eye:6, crest:7, shell:8 };
// The fourth pigment component is an exact 24-bit integer in a Float32.
// 10 bits along the body, 10 around its cross-section, 4 for the anatomical region.
export const ANATOMY=Object.freeze({head:0,neck:1,back:2,flank:3,belly:4,tail:5,limb:6,foot:7,wing:8,fin:9,shell:10,carapace:11});
const fixed = [JOINT.fixed,0,0,0,0];
// A part fixed to the body but hinged for a gesture (an ear that turns, the fiddler crab's big claw, the
// flower mantis's display wings) keeps joint kind 0 and carries its hinge point in the joint, which a
// gesture reads; the gait leaves it alone.
const hinged = (x,y,z) => [JOINT.fixed,x,y,z,0];
const axes = new THREE.Vector3(0,1,0);
const sphereCache = new Map();
function sphere(quality) {
  if (!sphereCache.has(quality)) {
    // A fin that bends in a wave along its length needs more stations along it than any quality gives.
    const segments = {eco:8,balanced:12,high:16,fin:28}[quality] ?? 12;
    sphereCache.set(quality,new THREE.SphereGeometry(1,segments,segments/2+1));
  }
  return sphereCache.get(quality);
}
const rod = new THREE.CylinderGeometry(.76,1,1,7,1);
const spike = new THREE.ConeGeometry(1,1,8,1);
const cube = new THREE.BoxGeometry(1,1,1);

// Anatomical cross-sections along the spine join the hips, shoulders, neck and jaw
// into a continuous contour. Each station is [x, spine height, half-height, half-width, lateral bend].
function bodyGeometry(stations, quality, sidesOverride) {
  const sides = sidesOverride ?? (quality === 'eco' ? 10 : quality === 'high' ? 20 : 16);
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
  geometry.userData.ringSides=sides;
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  return geometry;
}

// Where the head begins and the tail ends along the body axis, per builder, so that fixed parts
// can be told apart by region for colour and markings.
const HEAD_FROM = { reptile:.40, serpent:.93, chelonian:.47, anuran:.30, mammal:.25, avian:.25, shrimp:.30, arthropod:.33,
  wingedInsect:.12, fish:.28, gastropod:.30, alienWalker:.30, alienFlier:.18 };
const TAIL_FROM = { reptile:-.42, serpent:-.95, chelonian:-.50, anuran:-9, mammal:-.47, avian:-.40, shrimp:-.42, arthropod:-.40,
  wingedInsect:-.30, fish:-.40, gastropod:-9, alienWalker:-.45, alienFlier:-.38 };

function buildModel(species,quality) {
  const livery=liveryFor(species);
  const S=livery.shape, parts=livery.parts, trait=livery.trait;
  const positions=[], normals=[], colors=[], joints=[], details=[], indices=[];
  const surfaces=[], pigments=[];
  let nose=-Infinity, tip=Infinity;
  const skinType = { reptiles:tissue.scale, amphibians:tissue.bare, birds:tissue.feather, mammals:tissue.fur,
    insects:tissue.cuticle, arachnids:tissue.cuticle, fish:tissue.scale, molluscs:tissue.bare,
    crustaceans:tissue.cuticle, invertebrates:tissue.cuticle }[species.group] ?? tissue.alien;
  const tissueOf = livery.tissue ? tissue[livery.tissue] ?? skinType : skinType;
  const primary = new THREE.Color(livery.base), accent = new THREE.Color(livery.accent);
  const shadow = primary.clone().multiplyScalar(.32);
  const belly = livery.belly ? new THREE.Color(livery.belly) : primary.clone().lerp(new THREE.Color('#f6dcb1'),.40);
  const shell = livery.shell ? new THREE.Color(livery.shell) : primary.clone().lerp(accent,.24);
  const iris = livery.iris ? new THREE.Color(livery.iris) : shell.clone();
  const eye = new THREE.Color(livery.pupilColor ?? '#141824'), catchlight = new THREE.Color('#eaeada');
  const beak = new THREE.Color(livery.beak ?? (['toucan','parrot'].includes(species.form) ? livery.accent : '#2a2522'));
  const legs = new THREE.Color(livery.legs ?? '#3a3330');
  const mat = {skin:primary,body:primary,accent,belly,dark:shadow,shell,eye,light:catchlight,iris,beak,legs,leaf:new THREE.Color('#659554')};
  mat.tongue=new THREE.Color(species.id==='blueTongue'?'#345aff':'#da7f86');
  const regionColors = Object.fromEntries(Object.entries(livery.regions).map(([key, value]) => [REGION[key], new THREE.Color(value)]));
  const layers = livery.marks.map(([pattern, color, scale = 1, where = 'body head tail']) => ({
    code: patternCode(pattern, scale), color: new THREE.Color(color), where: new Set(where.split(/\s+/)),
  }));
  const finishCode = finishes[livery.finish?.[0] ?? livery.finish ?? 'none'] ?? 0;
  const finishWhere = new Set((Array.isArray(livery.finish) ? livery.finish[1] : 'body head tail limb wing fin crest shell').split(/\s+/));
  const matrix = new THREE.Matrix4(), normalMatrix = new THREE.Matrix3(), rot = new THREE.Quaternion();
  const euler = new THREE.Euler(), p = new THREE.Vector3(), n = new THREE.Vector3();
  const center = new THREE.Vector3(), size = new THREE.Vector3(), shade = new THREE.Color();
  const eyeSpec = species.pattern === 'mask' ? 'accent' : 'skin';
  const form=species.form;
  const builderName = { lizard:'reptile',gecko:'reptile',agama:'reptile',chameleon:'reptile',iguana:'reptile',salamander:'reptile',newt:'reptile',
    snake:'serpent',viper:'serpent',ribbon:'serpent',tortoise:'chelonian',turtle:'chelonian',frog:'anuran',toad:'anuran',
    rodent:'mammal',hare:'mammal',fox:'mammal',monkey:'mammal',tapir:'mammal',bird:'avian',parrot:'avian',toucan:'avian',
    hummingbird:'avian',wader:'avian',kingfisher:'avian',dragonfly:'wingedInsect',firefly:'wingedInsect',moth:'wingedInsect',
    butterfly:'wingedInsect',fish:'fish',catfish:'fish',snail:'gastropod',strider:'alienWalker',grazer:'alienWalker',
    spire:'alienWalker',hopper:'alienWalker',orb:'alienFlier',sail:'alienFlier',petal:'alienFlier',
    scorpion:'arthropod',spider:'arthropod',millipede:'arthropod',beetle:'arthropod',mantis:'arthropod',
    stick:'arthropod',cricket:'arthropod',ant:'arthropod',crab:'arthropod',shrimp:'shrimp',trilobe:'arthropod',stalker:'arthropod' }[form];
  let headFrom = HEAD_FROM[builderName] ?? .3, tailFrom = TAIL_FROM[builderName] ?? -.4;
  let zone = null;

  function regionOf(ink, rig, point) {
    if (zone !== null) return zone;
    if (ink === 'eye' || ink === 'light' || ink === 'iris') return REGION.eye;
    const kind = rig[0];
    if (kind === JOINT.leg || kind === JOINT.shin || kind === JOINT.sole || kind === JOINT.perchFoot || kind === JOINT.feeler) return REGION.limb;
    if (kind === JOINT.wing) return REGION.wing;
    if (kind === JOINT.paddle) return REGION.fin;
    if (kind === JOINT.tail) return REGION.tail;
    if (point.x > headFrom) return REGION.head;
    if (point.x < tailFrom) return REGION.tail;
    return REGION.body;
  }
  const REGION_NAMES = Object.fromEntries(Object.entries(REGION).map(([name, value]) => [value, name]));

  function anatomyRegion(region,kind,ink,angle) {
    if(kind===JOINT.sole || kind===JOINT.perchFoot) return ANATOMY.foot;
    if(region===REGION.limb) return ANATOMY.limb;
    if(region===REGION.wing) return ANATOMY.wing;
    if(region===REGION.fin) return ANATOMY.fin;
    if(region===REGION.shell || ink==='shell') return form==='snail' ? ANATOMY.shell : ANATOMY.carapace;
    if(region===REGION.tail) return ANATOMY.tail;
    if(region===REGION.head || region===REGION.eye) return ANATOMY.head;
    if(p.x>headFrom-.09) return ANATOMY.neck;
    const up=Math.cos(angle);
    return up>.58 ? ANATOMY.back : up<-.58 ? ANATOMY.belly : ANATOMY.flank;
  }
  function append(geometry, ink, rig, fluorescent, arcStart, arcLength=0) {
    const offset=positions.length/3, at=geometry.attributes.position, norm=geometry.attributes.normal;
    normalMatrix.getNormalMatrix(matrix);
    for(let i=0;i<at.count;i++) {
      p.fromBufferAttribute(at,i).applyMatrix4(matrix);
      n.fromBufferAttribute(norm,i).applyNormalMatrix(normalMatrix);
      positions.push(p.x,p.y,p.z); normals.push(n.x,n.y,n.z);
      const region = regionOf(ink, rig, p);
      const regionName = REGION_NAMES[region];
      const skinLike = ink==='skin' || ink==='body';
      if (skinLike && regionColors[region]) shade.copy(regionColors[region]);
      else if (ink==='shell' && region===REGION.limb && regionColors[REGION.limb]) shade.copy(regionColors[REGION.limb]).multiplyScalar(.86);
      else if (ink==='accent' && livery.accentRegions?.[regionName]) shade.set(livery.accentRegions[regionName]);
      else shade.copy(mat[ink]);
      const surface=ink==='eye'||ink==='light'||ink==='iris' ? tissue.eye : ink==='shell' ? tissue.shell : ink==='dark' ? tissue.horn : tissueOf;
      const token = ink==='accent' ? 'crest' : ink==='shell' && region!==REGION.limb ? 'shell' : regionName;
      const markable = skinLike || ink==='accent' || ink==='shell';
      const codeA = markable && layers[0] && (layers[0].where.has(token) || layers[0].where.has('all')) ? layers[0].code : 0;
      const codeB = markable && layers[1] && (layers[1].where.has(token) || layers[1].where.has('all')) ? layers[1].code : 0;
      const finish = finishCode && (finishWhere.has(token) || (skinLike && finishWhere.has('all'))) && ink!=='eye' && ink!=='light' ? finishCode : 0;
      surfaces.push(surface, codeA, codeB, finish);
      const colourA = layers[0]?.color ?? shadow, colourB = layers[1]?.color ?? shadow;
      // Both marking colours travel in one attribute (WebGL allows only 16): each channel holds A·256 + B.
      pigments.push(Math.round(colourA.r*255)*256+Math.round(colourB.r*255),Math.round(colourA.g*255)*256+Math.round(colourB.g*255),
        Math.round(colourA.b*255)*256+Math.round(colourB.b*255));
      // Cross-section meshes have the true polar angle even on a bent spine.
      // Other primitives use the local profile, independent of world pose.
      const sides=geometry.userData.ringSides;
      const angle=sides ? (i%sides)*Math.PI*2/sides :
        Math.atan2(at.getZ(i),geometry===rod || geometry===spike ? at.getX(i) : at.getY(i));
      const part=anatomyRegion(region,rig[0],ink,angle);
      const turn=Math.round(angle*1024/(Math.PI*2))&1023;
      pigments.push(part*1024+turn);
      // A curled tail crosses the same X coordinate more than once. Follow the
      // centreline of each segment, with the same station on both sides of a seam.
      const arc=geometry.userData.arc ? geometry.userData.arc[Math.floor(i/sides)] :
        arcStart===undefined ? undefined : arcStart+arcLength*(at.getY(i)+.5);
      // Legs need their phase for animation. Pack the hip-to-foot distance
      // into the two spare high bytes of the red and green pigment words.
      // Zero selects the ordinary joint projection for unsegmented primitives.
      if(arc!==undefined && (rig[0]===JOINT.leg || rig[0]===JOINT.shin)) {
        const word=Math.min(65535,1+Math.round(arc*4096));
        pigments[pigments.length-4]+=(word&255)*65536;
        pigments[pigments.length-3]+=(word>>>8)*65536;
      }
      const along=rig[0]===JOINT.tail ? rig[1]-(arc ?? Math.hypot(p.x-rig[1],p.y-rig[2],p.z-rig[3])) : p.x;
      if(part!==ANATOMY.foot && part!==ANATOMY.limb && part!==ANATOMY.wing && part!==ANATOMY.fin) {
        nose=Math.max(nose,along); tip=Math.min(tip,along);
      }
      let light=fluorescent;
      if (skinLike) {
        // Dorsal pigment and countershading follow anatomy independently of the light direction.
        if (!livery.noCountershade) shade.lerp(belly, Math.max(0,-n.y)*.60);
        shade.multiplyScalar(.94-.11*Math.max(0,n.y));
        if (species.form==='orb') {
          // Light diffuses from the lobed organ underneath the mantle and fades before the crown.
          const angle=Math.atan2(p.z,p.x);
          const height=.43+.045*Math.cos(3*angle+.6)+.025*Math.sin(5*angle);
          const lobe=.45+.55*(.5+.5*Math.cos(3*angle+.52))**2;
          light+=lobe*Math.exp(-((p.y-height)**2)/.012);
          shade.lerp(accent,.48*light);
        } else if (codeA) light+=.26*THREE.MathUtils.smoothstep(Math.sin(p.x*19.+p.z*11.)*Math.cos(p.y*18.-p.z*9.),.29,.87);
      }
      if (livery.glow && (ink==='accent' || region===REGION.crest)) light=Math.max(light,livery.glow);
      colors.push(shade.r,shade.g,shade.b);
      joints.push(rig[0],rig[1],rig[2],rig[3]);
      // Only the coloured eye and pupil retract beneath the green eyelid.
      // Tails have no step phase. Negative values below or equal to -1
      // reserve this channel for centreline distance without another attribute.
      details.push(arc!==undefined && rig[0]===JOINT.tail ? -1-arc : species.id==='redEye' && region===REGION.eye ? -2 : rig[4],species.id==='nightStalker' && ink==='iris' ? 2 : light);
    }
    if(geometry.index) for(const i of geometry.index.array) indices.push(offset+i);
    else for(let i=0;i<at.count;i++) indices.push(offset+i);
  }
  function oval(ink,x,y,z,sx,sy,sz,rig=fixed,angles=null,light=0,detail=quality,arc) {
    rot.setFromEuler(euler.set(...(angles ?? [0,0,0])));
    matrix.compose(center.set(x,y,z),rot,size.set(sx,sy,sz));
    append(sphere(detail),ink,rig,light,arc);
  }
  function box(ink,x,y,z,sx,sy,sz,rig=fixed,angles=null,light=0) {
    rot.setFromEuler(euler.set(...(angles ?? [0,0,0])));
    matrix.compose(center.set(x,y,z),rot,size.set(sx,sy,sz));
    append(cube,ink,rig,light);
  }
  function body(ink,stations,rig=fixed,sides) {
    const geometry=bodyGeometry(stations,quality,sides);
    matrix.identity();
    append(geometry,ink,rig,0);
    geometry.dispose();
  }
  function segment(ink,from,to,radius,pointed=false,rig=fixed,light=0,arcStart,alongAxis=true) {
    p.set(to[0]-from[0],to[1]-from[1],to[2]-from[2]);
    const length=p.length();
    if (!length) return arcStart;
    rot.setFromUnitVectors(axes,p.divideScalar(length));
    center.set((from[0]+to[0])/2,(from[1]+to[1])/2,(from[2]+to[2])/2);
    matrix.compose(center,rot,size.set(radius,length,radius));
    append(pointed ? spike : rod,ink,rig,light,arcStart,alongAxis ? length : 0);
    if(arcStart!==undefined) return arcStart+length;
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
  // A skin sail stretched over long spines, as on a basilisk's back and tail: the edge dips between
  // the spine tips and the membrane pleats a little along each spine. Each ray is
  // [x, base height, tip height, lateral offset]; the spines lean back by `lean` of their height.
  function sail(ink,rays,rig=fixed,{spineInk=null,lean=.08,dip=.16,pleat=.012}={}) {
    const columns=[], rows=3, vertices=[], faces=[];
    rays.forEach(([x,base,top,z=0],i)=>{
      columns.push([x,base,top,z,0]);
      const next=rays[i+1];
      if (next) columns.push([(x+next[0])/2,(base+next[1])/2,
        (top+next[2])/2-dip*Math.min(top-base,next[2]-next[1]),(z+(next[3]??0))/2,i%2?pleat:-pleat]);
    });
    for (const [x,base,top,z,fold] of columns) for (let r=0;r<rows;r++) {
      const f=r/(rows-1);
      vertices.push(x-lean*(top-base)*f,base+(top-base)*f,z+fold*f);
    }
    for (let k=0;k<columns.length-1;k++) for (let r=0;r<rows-1;r++) {
      const a=k*rows+r, b=a+rows;
      faces.push(a,b,a+1,a+1,b,b+1);
    }
    const geom=new THREE.BufferGeometry();
    geom.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    geom.setIndex(faces); geom.computeVertexNormals();
    matrix.identity(); append(geom,ink,rig,0); geom.dispose();
    if (spineInk) for (const [x,base,top,z=0] of rays) if (top-base>.03)
      segment(spineInk,[x,base,z],[x-lean*(top-base)*1.04,base+(top-base)*1.04,z],.009,true,rig);
  }
  function eyes(x,y,z,r,rig=fixed) {
    const pupil=livery.pupil ?? (['gecko','viper','fox'].includes(form) ? 'slit' : 'round');
    r*=S.eyes;
    for(const side of [-1,1]) {
      oval('body',x,y,z*side,r*1.06,r*.87,r*.55,rig);
      oval('iris',x+r*.07,y,(z+r*.25)*side,r*.88,r*.71,r*.40,rig);
      if(pupil==='triangle') {
        const face=(z+r*.66)*side;
        membrane('eye',[[x-.46*r,y+.36*r,face],[x+.67*r,y+.36*r,face],[x+.1*r,y-.58*r,face]],
          [x+.1*r,y,face+side*.08*r],rig);
      } else {
        const [px,py]=pupil==='slit' ? [.24,.64] : pupil==='horizontal' ? [.60,.26] : pupil==='heart' ? [.40,.40] : [.57,.64];
        oval('eye',x+r*.13,y,(z+r*.52)*side,r*px,r*py,r*.24,rig);
      }
      oval('light',x+r*.29,y+r*.23,(z+r*.72)*side,r*.15,r*.12,r*.07,rig);
      if (parts.has('eyelids')) oval('body',x+r*.05,y+r*.42,(z+r*.25)*side,r*.95,r*.32,r*.5,rig);
    }
  }
  function limb(side,hip,knee,foot,radius,phase,webbed=false) {
    const reflect=([x,y,z])=>[x,y,z*side];
    const h=reflect(hip),k=reflect(knee),f=reflect(foot);
    const rig=[JOINT.leg,...h,phase+(side<0 ? Math.PI : 0)];
    const lower=[JOINT.shin,...h,rig[4]];
    const thigh=segment('body',h,k,radius,false,rig,0,0);
    const ankle=segment('shell',k,f,radius*.7,false,lower,0,thigh);
    oval('body',...k,radius*.80,radius*.87,radius*.82,rig,null,0,quality,thigh);
    const toes=webbed || skinType===tissue.scale || form==='wader';
    const sole=[f[0]+radius*.53,f[1],f[2]];
    const pads=parts.has('pads') ? 1.35 : 1;
    const footInk=species.id==='egret'?'accent':'body';
    oval(footInk,...sole,radius*(toes?1.16:1.42),radius*.39,radius*(webbed?1.05:.69),lower,null,0,quality,ankle);
    if(toes) for(let j=-1;j<=1;j++) {
      const length=(form==='wader'?4.4:webbed?2.45:1.86)*S.toes-.33*Math.abs(j);
      const end=[sole[0]+radius*length,f[1]-.012,sole[2]+j*radius*(webbed?1.42:1.25)];
      const tip=segment(footInk,sole,end,radius*.20,true,lower,0,ankle);
      if(webbed || pads>1) oval('belly',...end,radius*.34*pads,radius*.13,radius*.29*pads,lower,null,0,quality,tip);
    }
    if (parts.has('hairyLegs')) for (let j=1;j<=3;j++) {
      const t=j/4, at=[h[0]+(k[0]-h[0])*t,h[1]+(k[1]-h[1])*t,h[2]+(k[2]-h[2])*t];
      segment('shell',at,[at[0],at[1]+radius*1.6,at[2]+side*radius*.6],radius*.18,true,rig,0,thigh*t,false);
    }
  }
  // Rows of small spikes or bumps: crest, flank spines, tubercles, ciliate brows.
  function spines(ink,from,to,count,height,radius,lean=.06,rig=fixed,light=0) {
    for(let j=0;j<count;j++) {
      const t=count===1?.5:j/(count-1);
      const at=[from[0]+(to[0]-from[0])*t,from[1]+(to[1]-from[1])*t,from[2]+(to[2]-from[2])*t];
      const h=height*(.55+.45*Math.sin(Math.PI*(t*.9+.05)));
      segment(ink,at,[at[0]-lean,at[1]+h,at[2]],radius,true,rig,light);
    }
  }

  function reptile() {
    const gecko=form==='gecko', iguana=form==='iguana', chameleon=form==='chameleon';
    const crest=(iguana || form==='agama' || parts.has('crest')) && !parts.has('noCrest');
    const salamander=form==='salamander'||form==='newt';
    const h=(chameleon ? .41 : .27)*S.height;
    const stomach=(chameleon ? .30 : .175)*S.belly, girth=(gecko ? .224 : .195)*S.girth;
    // Head stations are scaled from the neck; a longer snout stretches only the jaw.
    const hx=(x)=>x<=.294 ? x*S.length : .294*S.length+(x-.294)*S.head+Math.max(0,x-.5)*(S.snout-1)*S.head;
    const hs=S.head;
    headFrom=hx(.40);
    body('skin',[[-.49*S.length,h,.082*S.girth,.077*S.girth],[-.35*S.length,h,.145*S.belly,girth*.89],[-.08*S.length,h,stomach,girth],
      [.17*S.length,h+.015,stomach*.83,girth*.86],[hx(.294),h+.057,.097*S.neck,.126*S.neck],
      [hx(.438),h+.085*hs,(crest?.17:.14)*hs,(gecko?.202:.176)*hs*S.jaw],[hx(.542),h+.061*hs,.113*hs,.148*hs*S.jaw],
      [hx(.698),h+.043*hs,.042*hs,.054*hs],[hx(.726),h+.042*hs,.009,.012]]);
    for(const s of [-1,1]) {
      segment('dark',[hx(.513),h+.019,s*.145*hs],[hx(.686),h+.032,s*.051*hs],.007,true);
      oval('dark',hx(.663),h+.081*hs,s*.061*hs,.012,.008,.007);
    }
    if(species.id==='crocSkink') for(const s of [-1,1])
      oval('iris',hx(.52),h+.145*hs,s*.157*hs,.079*hs,.069*hs,.021);
    eyes(hx(.52),h+.145*hs,(gecko?.182:.16)*hs,(chameleon?.109:.055)*hs);
    if(species.id==='blueTongue' || species.id==='whiptail') {
      const wide=species.id==='blueTongue', lip=[hx(.65),h+.055*hs,0];
      const rig=[JOINT.load,...lip,0];
      oval('tongue',lip[0]+.13,lip[1]-.016,0,.155,.017,wide?.064:.013,rig);
      if(!wide) for(const side of [-1,1]) segment('tongue',[lip[0]+.23,lip[1]-.016,0],
        [lip[0]+.34,lip[1]-.02,side*.034],.009,true,rig);
    }
    if(['dayGecko','crestedGecko','pantherChameleon'].includes(species.id)) {
      const lip=[hx(.674),h+.031*hs,0], tip=species.id==='crestedGecko'
        ? [hx(.52),h+.148*hs,.228*hs] : [hx(.725),lip[1]-.055,0];
      const tongue=[JOINT.load,...lip,0];
      segment('tongue',lip,tip,.023,false,tongue);
      oval('tongue',...tip,.038,.03,.031,tongue);
    }
    if(species.id==='spottedSalamander') for(const s of [-1,1]) for(let i=0;i<6;i++) {
      const x=-.32+i*.108;
      oval('accent',x,h+.154,s*.086,.039,.024,.036);
      segment('dark',[x,h+.11,s*.159],[x-.014,h-.064,s*.196],.009,true);
    }
    if(trait==='eyelash'||trait==='helmet'||parts.has('helmetPlates')) for(const s of [-1,1]) {
      if (trait==='helmet' || parts.has('helmetPlates')) {
        // Flat bony plates rather than soft spines.
        for(let j=0;j<3;j++) box('shell',hx(.56-j*.07),h+.215*hs,s*.10*hs,.065*hs,.022*hs,.055*hs,fixed,[0,0,-.18]);
      } else for(let j=0;j<4;j++) segment('shell',[hx(.59-j*.07),h+.197*hs,s*.115*hs],
        [hx(.57-j*.085),h+(.24+.028)*hs,s*.153*hs],.037,true);
    }
    if(trait==='dewlap') oval('accent',.345*S.length,h-.01,0,.131,.17*S.dewlap,.038);
    if(trait==='collar'||parts.has('collar2')) {
      oval('dark',.295*S.length,h+.076,0,.037,.154*S.neck,.190*S.neck);
      if (parts.has('collar2')) oval('dark',.235*S.length,h+.066,0,.03,.15*S.neck,.188*S.neck);
    }
    if(trait==='sailback') {
      // A plumed basilisk: skin sails over long spines from the shoulders to the hips and along the base
      // of the tail, a tall lobed crest at the back of the head with a small one in front of it, and a
      // low row of spines on the nape. All are the colour of the skin, and none of them glows.
      const back=[];
      for(let j=0;j<=10;j++) {
        const u=j/10;
        back.push([(.19-.53*u)*S.length,h+.13,h+.17+.34*S.sail*Math.sin(Math.PI*u)**.7*(1-.2*u)]);
      }
      sail('skin',back,fixed,{spineInk:'dark'});
      const root=-.39*S.length, tail=[];
      for(let j=0;j<=8;j++) {
        const t=.4*j/8, top=h-.11*t+(.007+(1-t)**.81*.092)*S.tailGirth;
        tail.push([root+.03-t*.78*S.tail,top-.025,top+.22*S.sail*Math.sin(Math.PI*j/8)**.6*(1-.35*j/8),.072*Math.sin(t*4.3)]);
      }
      sail('skin',tail,[JOINT.tail,root,h,0,0],{spineInk:'dark'});
      sail('skin',[[hx(.50),h+.21*hs,h+.24*hs],[hx(.47),h+.21*hs,h+.31*hs],[hx(.44),h+.21*hs,h+.38*hs],[hx(.41),h+.20*hs,h+.43*hs],
        [hx(.38),h+.18*hs,h+.45*hs],[hx(.355),h+.16*hs,h+.39*hs],[hx(.335),h+.15*hs,h+.24*hs],[hx(.32),h+.14*hs,h+.14*hs]],
        fixed,{lean:.35,dip:.04,pleat:.006});
      sail('skin',[[hx(.60),h+.12*hs,h+.13*hs],[hx(.57),h+.15*hs,h+.22*hs],[hx(.545),h+.16*hs,h+.24*hs],
        [hx(.52),h+.17*hs,h+.19*hs]],fixed,{lean:.2,dip:.05,pleat:0});
      spines('skin',[.21*S.length,h+.14,0],[hx(.33),h+.14,0],4,.07,.018,.02);
    }
    if(trait==='armor') for(let j=0;j<7;j++) for(const s of [-1,1]) {
      const x=(-.40+j*.12)*S.length;
      segment('shell',[x,h+.13,s*.08],[x-.048,h+.211,s*.12],.052,true);
    }
    if(crest && trait!=='sailback') spines('accent',[-.49*S.length,h+.1,0],[hx(.45),h+.16*hs,0],Math.round(9*S.length),(.17+.06)*S.crest,.062,.06,fixed,.19);
    if(parts.has('beard')) for(let j=0;j<7;j++) {
      const a=(j/6-.5)*2.1;
      segment('shell',[hx(.47),h-.03,Math.sin(a)*.12*hs],[hx(.45),h-.11,Math.sin(a)*.2*hs],.026,true);
    }
    if(parts.has('sideSpines')) for(const s of [-1,1]) spines('shell',[-.36*S.length,h-.02,s*girth*1.02],[.16*S.length,h-.02,s*girth*.92],6,.06,.026,.02);
    if(parts.has('tubercles')) for(let j=0;j<10;j++) for(const s of [-1,1]) {
      const x=(-.42+j*.065)*S.length;
      if(species.id==='ribbedNewt') oval('accent',x,h+.025,s*girth*(.82+.17*Math.sin(j*.35)),.025,.035,.025);
      else oval('accent',x,h+stomach*.82,s*girth*(.32+.18*(j%2)),.018,.016,.018);
    }
    if(parts.has('fringe')) for(const s of [-1,1]) {
      membrane('skin',[[hx(.62),h-.02,s*.13*hs],[hx(.36),h-.05,s*.2*hs],[.1,h-.06,s*girth*1.35],[-.4,h-.04,s*girth*1.1]],
        [0,h-.03,s*girth*.95],fixed);
    }
    if(parts.has('cheekScale')) for(const s of [-1,1]) oval('belly',hx(.45),h+.07*hs,s*.15*hs,.05*hs,.05*hs,.012);
    if(parts.has('jowls')) for(const s of [-1,1]) oval('skin',hx(.36),h+.01,s*.15*hs,.11*hs,.09*hs,.07*hs);
    if(parts.has('parotoids')) for(const s of [-1,1]) oval('accent',hx(.36),h+.12*hs,s*.13*hs,.09*hs,.045*hs,.05*hs);
    if(chameleon && !parts.has('noCasque')) segment('shell',[hx(.35),h+.21*hs,0],[hx(.28),h+(.48*S.casque)*hs,0],.14*hs,true);
    if(form==='agama') oval('shell',hx(.34),h+.014,0,.16*hs,.17*hs,.21*hs);
    const spread=(trait==='smooth'?.23:.34)*S.legs;
    for(const s of [-1,1]) {
      limb(s,[.25*S.length,h,.13],[.21*S.length,h-.04,spread-.02],[.36*S.length,.063,spread],.066*S.limbGirth,0,gecko||salamander);
      limb(s,[-.28*S.length,h,.14],[-.44*S.length,h-.06,spread],[-.30*S.length,.060,spread+.06*S.legs],.078*S.limbGirth*S.hindLegs,Math.PI,gecko||salamander);
    }
    const root=[-.39*S.length,h,0],rig=[JOINT.tail,...root,0];
    tailFrom=root[0];
    if(chameleon || parts.has('curledTail')) {
      // A single tapered tube closes the gaps at every bend. The tangent in
      // the plane of the coil fixes the same dorsal meridian on successive rings.
      const sides=quality==='eco' ? 7 : quality==='high' ? 13 : 10;
      const path=[root], vertices=[], faces=[], arc=[0];
      const steps=quality==='eco' ? 1 : 2;
      for(let i=0;i<=12*steps;i++) {
        const j=i/steps, a=j*.45+.52, radius=(.27-j*.013)*S.tail;
        path.push([root[0]-.29+Math.cos(a)*radius,h+.04-Math.sin(a)*radius,0]);
      }
      for(let i=0;i<path.length;i++) {
        const [x,y]=path[i], prev=path[Math.max(0,i-1)], next=path[Math.min(i+1,path.length-1)];
        const dx=next[0]-prev[0], dy=next[1]-prev[1], length=Math.hypot(dx,dy);
        const radius=(.105-.006*(i/steps))*S.tailGirth;
        if(i) arc.push(arc[i-1]+Math.hypot(x-prev[0],y-prev[1]));
        for(let s=0;s<sides;s++) {
          const angle=2*Math.PI*s/sides, offset=radius*Math.cos(angle)/length;
          vertices.push(x+dy*offset,y-dx*offset,radius*Math.sin(angle));
          if(!i) continue;
          const a=i*sides+s, b=i*sides+(s+1)%sides;
          faces.push(a-sides,a,b-sides,b-sides,a,b);
        }
      }
      const end=(path.length-1)*sides;
      for(let s=1;s<sides-1;s++) faces.push(0,s,s+1,end,end+s+1,end+s);
      const tube=new THREE.BufferGeometry();
      tube.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
      tube.userData.ringSides=sides;
      tube.userData.arc=arc;
      tube.setIndex(faces); tube.computeVertexNormals();
      matrix.identity(); append(tube,'skin',rig,0); tube.dispose();
    } else {
      const tail=[];
      for(let j=0;j<=7;j++) {
        const t=j/7, radius=(.007+(1-t)**.81*(gecko?.133:.092))*S.tailGirth;
        // A tail carried low (tailDrop) sinks further towards the ground on its way to the tip.
        const blade=form==='newt' || species.id==='waterDragon';
        tail.push([root[0]+.03-t*.78*S.tail,h-.11*t*S.tailDrop,radius*(blade?1.48:parts.has('flatTail')?.6:1),
          radius*(blade?.64:gecko?1.16:1)*(parts.has('flatTail') && !blade?1.5:1),.072*Math.sin(t*4.3)]);
      }
      body('skin',tail.reverse(),rig);
      const last=[tail[0][0],tail[0][1],tail[0][4]];
      if(trait==='knob') oval('accent',...last,.083,.061,.067,rig);
      if(trait==='leafTail') oval('skin',last[0]+.1,h-.09,.06,.24,.048,.15,rig,[0,-.24,0]);
      if(parts.has('paddleTail')) oval('skin',last[0]+.18,h-.06,0,.26,.138,.025,rig);
    }
  }
  function serpent() {
    const rig=[JOINT.ripple,0,0,0,0],alien=form==='ribbon';
    const curve=(species.id==='sidewinder' || species.id==='hornedViper' ? .075 : .21)*S.curve;
    const length=S.length, girth=S.girth;
    const spine=[];
    for(let i=0;i<19;i++) {
      const t=i/18,x=(-1.24+t*2.15)*length,z=Math.sin(t*7.4)*curve;
      const taper=species.id==='ribbonSnake'?.22+.78*Math.min(1,t*3):t<.2 ? S.tail+(1-S.tail)*t/.2 : 1;
      const r=(.043+.097*Math.sin(Math.PI*t*.85))*girth*taper;
      spine.push([x,.020+r,r*(parts.has('flat')?.55:1),alien||parts.has('flat')?r*1.48:r,z]);
      if(alien && i%2===0 && !parts.has('noFins')) segment('accent',[x,.16,z],[x-.058,.29+r,z],.05,true,rig,.72);
      if(parts.has('tufts') && i%2===1) oval('accent',x,.04+2*r,z,.035,.05,.035,rig,null,.4);
      if(parts.has('plates') && i%1===0) box('shell',x,.02+1.9*r,z,.07,.025,r*1.6,rig,[0,0,.2]);
      if(parts.has('embers') && i%3===0) oval('accent',x,.025+1.85*r,z,.03,.012,.05,rig,null,.9);
    }
    const z=Math.sin(7.4)*curve;
    const hw=(form==='viper'?.177:.123)*S.head, hl=S.snout;
    const tip=.977*length;
    headFrom=tip-.05;
    spine.push([tip,.151*girth,.102*S.head,hw,z],[tip+.093*hl,.147*girth,.086*S.head,.117*S.head,z],
      [tip+.194*hl,.134*girth,.038,.045,z],[tip+.203*hl,.134*girth,.01,.01,z]);
    body('skin',spine,rig);
    for(const s of [-1,1]) {
      if(species.id==='grassSnake') {
        oval('dark',tip-.147,.116,s*.075,.061,.095,.075,rig);
        oval('accent',tip-.099,.139,z*.73+s*.077,.038,.089,.056,rig);
      }
      if(species.id==='ribbonSnake') segment('light',[tip,.096,z+s*.096],[tip+.192,.09,z+s*.044],.013,true,rig);
      oval('eye',tip+.063*hl,.201*girth,z+s*.108*S.head,.039*S.eyes,.037*S.eyes,.031,rig);
      oval('iris',tip+.06*hl,.201*girth,z+s*.1*S.head,.046*S.eyes,.042*S.eyes,.03,rig);
      if(trait==='horns') segment('accent',[tip+.01,.23*girth,z+s*.11*S.head],[tip-.014,(.23+.095*S.horns)*girth,z+s*.145*S.head],.039,true,rig,.33);
      if(parts.has('brows')) for(let j=0;j<3;j++) segment('accent',[tip+.02+j*.025,.225*girth,z+s*.1*S.head],
        [tip+.01+j*.025,.26*girth,z+s*.12*S.head],.016,true,rig);
      if(parts.has('pits')) oval('dark',tip+.17*hl,.135*girth,z+s*.06*S.head,.012,.008,.008,rig);
    }
    if(parts.has('rattle')) for(let j=0;j<4;j++) oval('shell',spine[0][0]-.03-j*.045,.03+spine[0][2],spine[0][4],.03,.022-j*.002,.024-j*.002,rig);
  }
  function chelonian() {
    const dome=(trait==='flatShell'?.68:1)*S.dome, len=S.length;
    const musk=species.id==='muskTurtle', painted=species.id==='paintedTurtle', spotted=species.id==='spottedTurtle';
    oval('belly',0,.23*S.height,0,(musk?.39:.53)*len,.18,(musk?.22:.36)*S.girth);
    zone=REGION.shell;
    // Keep the high dome above the plastron, so the feet set the ground plane.
    const trim=musk?.055:0;
    oval('skin',-.04,.33*S.height+trim,0,.55*len,.31*dome-trim,.378*S.girth);
    if(painted) oval('accent',-.04,.293,0,.563*len,.046,.389*S.girth);
    const shellPoint=(u,v,lift)=>[-.04+.55*len*u,.33*S.height+.31*dome*Math.sqrt(Math.max(.02,1-u*u-v*v))+lift,.378*S.girth*v];
    for(let row=-1;row<=1;row++) for(let i=0;i<5-Math.abs(row);i++) {
      const u=(i-(row===0?2:1.5))*.35, v=row*(.50-.09*u*u);
      const outline=(scale,lift)=>Array.from({length:6},(_,j)=>{
        const a=Math.PI*j/3;
        return shellPoint(u+.196*scale*Math.cos(a),v+.292*scale*Math.sin(a),lift);
      });
      const peak=parts.has('pyramids') ? .08 : .031;
      membrane('shell',outline(1,.006),shellPoint(u,v,peak),fixed);
      membrane(livery.scuteInk ?? (species.id==='starTortoise'?'accent':'skin'),outline(painted?.88:.68,.021),shellPoint(u,v,peak+.004),fixed,.10);
      if(spotted) oval('belly',...shellPoint(u,v,peak+.009),.032,.018,.032);
    }
    if(parts.has('keel')) for(let j=0;j<5;j++) oval('shell',-.04+(-.36+j*.18)*len,.33*S.height+.31*dome+.02,0,.06,.025,.025);
    if(parts.has('waist')) for(const s of [-1,1]) oval('shell',-.04,.3*S.height,s*.33*S.girth,.2*len,.12*dome,.04);
    zone=null;
    if(parts.has('gular')) oval('shell',.5*len,.2*S.height,0,.1,.03,.12);
    const neck=S.neck;
    if(musk) {
      body('skin',[[.30,.3,.085,.092],[.56,.33,.13,.15],[.69,.34,.12,.143],[.79,.315,.075,.103],[.87,.30,.02,.026]]);
      for(const s of [-1,1]) for(const y of [.29,.384])
        segment('accent',[.43,y,.115*s],[.74,y+.008,.132*s],.012);
    } else oval(eyeSpec,(.54+.06*(neck-1))*len,.32*S.height,0,.23*neck,.12*S.head,.14*S.head);
    if(spotted || painted) for(const s of [-1,1]) {
      if(spotted) oval('accent',.536,.366,s*.131,.037,.028,.019);
      else segment('accent',[.34,.283,s*.109],[.55,.30,s*.138],.017);
    }
    eyes((.64+.1*(neck-1))*len,.36*S.height,.105*S.head,.043);
    if(parts.has('barbels')) for(const s of [-1,1]) segment('belly',[.70*len,.24*S.height,s*.03],[.74*len,.15*S.height,s*.04],.016,true);
    segment('body',[-.48*len,.21,0],[-.72*len,.13,0],.067,true);
    // A tortoise walks in diagonal pairs whose hind foot leaves the ground a seventh of a step before the
    // forefoot across from it, so its feet lift one after another (left hind, right fore, right hind, left
    // fore) instead of two at once as in a trot. A pond turtle walks out on the bank the same way, and in the
    // water the hind foot of each pair strokes a little before the forefoot.
    const lead=form==='tortoise' || form==='turtle' ? .3*Math.PI : 0;
    for(const s of [-1,1]) {
      limb(s,[.29*len,.21,.21*S.girth],[.35*len,.17,.34*S.girth*S.legs],[.39*len,.06,.36*S.girth*S.legs],.09*S.limbGirth,0,form==='turtle');
      limb(s,[-.29*len,.21,.21*S.girth],[-.32*len,.16,.34*S.girth*S.legs],[-.38*len,.06,.33*S.girth*S.legs],.09*S.limbGirth,Math.PI+lead,form==='turtle');
    }
  }
  function anuran() {
    const toad=form==='toad', w=S.girth, hs=S.head;
    body('skin',[[-.51*S.length,.19,.015,.033*w],[-.39*S.length,.215,.132*S.height,.179*w],[-.19*S.length,.25,(toad?.22:.187)*S.height,.293*w],
      [.015,.269,.19*S.height,.28*w],[.22,.281,.172*S.height*hs,.252*w*hs],[.38,.268,.122*hs,.209*w*hs*S.jaw],[.521*S.snout,.252,.035,.063*hs],[.535*S.snout,.252,.012,.017]]);
    eyes(.35,.419+.04*(S.eyes-1),.173*hs,trait==='bigEyes'?.111:.089);
    if(parts.has('warts')) for(let j=0;j<14;j++) {
      const a=j*2.4, r=.08+.11*((j*7)%5)/5;
      oval('accent',-.15+Math.cos(a)*r*1.3,.37*S.height+.04,Math.sin(a)*r*1.6,.026,.018,.026);
    }
    // A marsh frog has two lateral sacs, the reed frog one below its jaw.
    // The fixed pivot lets each membrane inflate without pulling the face.
    if(parts.has('vocalSacs')) for(const s of [-1,1]) {
      const z=s*.207*hs;
      oval('accent',.31,.27,z,.071,.066,.059,[JOINT.fixed,.31,.27,z,0]);
    }
    if(species.id==='reedFrog') oval('accent',.32,.161,0,.085,.064,.083,[JOINT.fixed,.32,.161,0,0]);
    if(species.id==='strawberryDart') {
      const rider=[JOINT.load,-.09,.446,0,0];
      oval('dark',-.09,.485,0,.11,.064,.076,rider);
      segment('dark',[-.14,.47,0],[-.335,.435,.048],.038,true,rider);
      for(const side of [-1,1]) oval('iris',-.021,.518,side*.039,.016,.016,.016,rider);
    }
    if(species.id==='goldDart') {
      const tongue=[JOINT.load,.504,.23,0,0];
      oval('tongue',.52,.23,0,.036,.022,.021,tongue);
    }
    if(species.id==='belliedToad') {
      oval('belly',-.016,.17,0,.385,.116,.281);
      for(const s of [-1,1]) for(const x of [-.19,.035,.19])
        oval('dark',x,.067+Math.abs(x)*.1,s*(.081+.17*x),.053,.019,.049);
    }
    if(species.id==='leopardFrog' || species.id==='marshFrog') for(const s of [-1,1])
      segment('belly',[-.31,.345,.148*s],[.25,.408,.157*s],.015);
    for(const s of [-1,1]) {
      if(trait==='brows') segment('accent',[.30,.411,s*.154*hs],[.21,.577,s*.213*hs],.093,true);
      if(parts.has('heelFrill')) oval('accent',-.42,.12,s*.36,.08,.02,.05);
      oval('skin',-.27,.205,s*.219*w,.28*S.legs,.145,.142,fixed,[0,-s*.34,.13]);
      limb(s,[-.22,.21,.20*w],[-.50*S.legs,.11,.32*w],[-.19,.06,.35*w],.103*S.limbGirth,Math.PI,!parts.has('noWebs'));
      limb(s,[.17,.23,.17*w],[.13,.14,.32*w],[.33,.051,.37*w],.062*S.limbGirth,0,!parts.has('noWebs'));
    }
  }
  function mammal() {
    const fox=form==='fox', hare=form==='hare', monkey=form==='monkey', tapir=form==='tapir';
    const h=(tapir?.48:fox?.42:monkey?.39:.30)*S.height;
    const hip=(tapir?.282:.221)*S.girth, hs=S.head, L=S.length;
    body('skin',[[(tapir?-.68:-.55)*L,h-.01,.021,.029],[-.41*L,h,.205*S.girth,hip*.88],[-.22*L,h+.016,(tapir?.31:.24)*S.girth,hip],
      [.017*L,h+.01,(tapir?.28:.196)*S.girth,hip*.86],[.20*L,h+.041,.197*S.girth,hip*.85],[.265*L,h+.167*S.neck,.132,.129],
      [.369*L,h+.206*S.neck,(monkey?.193:.16)*hs,.163*hs],[.483*L,h+.181*S.neck,.144*hs,.139*hs],
      [(.483+.075*S.snout)*L,h+.146*S.neck,.087*hs,.104*hs],[((tapir?.739:fox?.681:.632)+(S.snout-1)*.15)*L,h+.13*S.neck,.036,.047]]);
    headFrom=.27*L;
    const nose=((tapir?.733:.663)+(S.snout-1)*.15)*L;
    oval('dark',nose,h+.17*S.neck,0,.05,.056,.073);
    if(parts.has('proboscis')) segment('skin',[nose-.02,h+.17*S.neck,0],[nose+.13,h+.1*S.neck,0],.045,false);
    if(parts.has('pouches')) for(const s of [-1,1]) oval('skin',.45*L,h+.16*S.neck,s*.12*hs,.12*hs,.10*hs,.096*hs,
      [JOINT.load,.45*L,h+.16*S.neck,s*.12*hs,0]);
    eyes(.46*L,h+.253*S.neck,.149*hs,.046);
    for(const s of [-1,1]) {
      const earHeight=(hare?.29:trait==='largeEars'?.249:.096)*S.ears;
      // Each ear turns about its own base.
      const ear=hinged(.31*L,h+.37*S.neck,s*.117*hs);
      oval('shell',.31*L,h+.37*S.neck+earHeight*.41,s*.117*hs,.080*S.earWidth,earHeight,.074,ear,[s*.22,0,-.12]);
      oval('belly',.337*L,h+.39*S.neck+earHeight*.41,s*.144*hs,.054*S.earWidth,earHeight*.70,.042,ear);
      if(parts.has('earTips')) oval('dark',.31*L,h+.37*S.neck+earHeight*1.25,s*.117*hs,.05,earHeight*.25,.05,ear,[s*.22,0,-.12]);
      if(trait==='earTufts'||trait==='mane') for(let j=0;j<5;j++) {
        const a=j*.48;
        oval(trait==='earTufts'?'belly':'accent',.31*L-.069*Math.sin(a),h+.22+.14*Math.cos(a),
          s*(.162+.053*Math.sin(a)),.067,.116,.085,fixed,[s*(a-.6),0,-.13]);
      }
      limb(s,[.22*L,h-.07,.14],[.24*L,h*.51,.17],[.30*L,.068,.17],(tapir?.091:.065)*S.limbGirth,0);
      limb(s,[-.31*L,h-.05,.14],[-.42*L,h*.55,.18],[-.30*L,.07,.19],(tapir?.109:.086)*S.limbGirth*S.hindLegs,Math.PI);
    }
    if(parts.has('maneRidge')) spines('dark',[.0,h+.18,0],[.28*L,h+.25*S.neck,0],6,.06,.03,.02);
    const rig=[JOINT.tail,-.42*L,h+.05,0,0];
    tailFrom=-.47*L;
    if(fox || parts.has('bushyTail')) {
      oval('skin',-.67*L,h+.12,0,.31*S.tail,.145*S.tailGirth,.15*S.tailGirth,rig,[0,0,-.33]);
      oval(parts.has('darkTailTip')?'dark':'belly',-.67*L-.22*S.tail,h+.22,0,.145,.10*S.tailGirth,.10*S.tailGirth,rig,[0,0,-.33]);
    } else if(monkey || (form==='rodent' && trait!=='shortTail')) {
      let last=[-.40*L,h+.05,0], arc=0;
      for(let j=1;j<=7;j++) {
        const next=[-.40*L-j*.092*S.tail,h+.05+Math.sin(j*.41)*(monkey?.53:.13)*S.tailCurl,Math.sin(j*.35)*.12];
        arc=segment(j%2&&monkey?'shell':'body',last,next,(.062-j*.004)*S.tailGirth,j===7,rig,0,arc);
        last=next;
      }
      if(trait==='tuftedTail') oval('dark',...last,.105,.041,.046,rig,null,0,quality,arc);
    } else oval('belly',-.52*L,h+.09,0,.11*S.tail,.093,.10,rig);
  }
  function avian() {
    const wader=form==='wader',toucan=form==='toucan',parrot=form==='parrot',hummer=form==='hummingbird';
    const y=(wader?.64:.23)*(wader ? S.legs : 1)+(!wader ? (S.legs-1)*.12 : 0);
    const head=wader?y+.52*S.neck:y+.175*S.neck;
    const skull=wader?[JOINT.fixed,.348,head,1,0]:fixed;
    const p2=S.plump;
    const torso=[[-.482,y+.035,.016,.025],[-.325,y+.018,.125*p2,.132*p2],[-.131,y,.187*p2,.18*p2],
      [.066,y,.193*p2,.199*p2],[.161,y+.036,.163*p2,.152*p2]];
    if(wader) {
      body('skin',[...torso,[.252,y+.06,.073,.085],[.276,y+.055,.014,.017]]);
      // Each ring pivots around its centre as the folded neck straightens.
      // Keep the skull, eye and bill on the very last pivot.
      const curve=new THREE.CatmullRomCurve3([
        new THREE.Vector3(.18,y+.05,0),new THREE.Vector3(.27,y+.19*S.neck,0),
        new THREE.Vector3(.18,y+.38*S.neck,0),new THREE.Vector3(.348,head,0)]);
      const rings=quality==='eco'?9:15, sides=quality==='eco'?7:10;
      const tube=new THREE.TubeGeometry(curve,rings,species.id==='egret'?.059:.088,sides);
      const start=joints.length;
      matrix.identity(); append(tube,'belly',fixed,0); tube.dispose();
      for(let i=0;i<=rings;i++) {
        const centre=curve.getPointAt(i/rings);
        for(let j=0;j<=sides;j++) {
          const offset=start+4*(i*(sides+1)+j);
          joints[offset+1]=centre.x; joints[offset+2]=centre.y; joints[offset+3]=i/rings;
        }
      }
      zone=REGION.head;
      oval('skin',.348,head,0,.165,.135,.137,skull);
      zone=null;
    } else body('skin',[...torso,[.245,y+.117*S.neck,.12*S.neck,.105],
      [.348,head,.156*S.head,.141*S.head],[.442,head-.004,.103*S.head,.106*S.head],[.50,head-.014,.031,.051]]);
    headFrom=.27;
    eyes(.388,head+.039,.122*S.head,.040,skull);
    const length=(trait==='bigBill'?.51:toucan?.40:wader?.41:hummer?.37:form==='kingfisher'?.30:.17)*S.beak;
    const depth=S.beakDepth;
    const from=[.46,head-.018,0],to=[.46+length,head-(toucan?.081:.012)-(parts.has('curvedBill')?.09:0),0];
    if(parts.has('curvedBill')) {
      const mid=[.46+length*.55,head-.01,0];
      segment('beak',from,mid,(hummer?.023:.05)*depth,false);
      segment('beak',mid,to,(hummer?.02:.04)*depth,true);
    } else segment('beak',from,to,(toucan?.131:hummer?.023:.067)*depth,true,skull);
    if(species.id==='finch') {
      mat.grass=new THREE.Color('#dbc888');
      segment('grass',[to[0],to[1],-.28],[to[0]-.02,to[1]+.03,.26],.015,true,[JOINT.load,...to,8]);
    }
    if(form==='kingfisher') {
      // A silver minnow held across the bill on the return flight.
      const jaw=[JOINT.load,.715,head-.02,0,0];
      mat.silver=new THREE.Color('#a7c7c7');
      oval('silver',.715,head-.046,0,.052,.071,.202,jaw);
      oval('eye',.75,head-.028,.123,.014,.014,.014,jaw);
      membrane('silver',[[.715,head-.04,-.15],[.715,head+.05,-.28],[.715,head-.14,-.28]],
        [.724,head-.04,-.215],jaw);
      for(const s of [-1,1]) oval('light',.293,head-.048,.165*s,.063,.071,.026);
      oval('light',.41,head-.13,0,.065,.054,.084);
    }
    if(toucan) {
      // The deep, laterally compressed upper bill gives toucans their characteristic profile.
      if(species.id==='toco') {
        const x=.48+length*.73;
        mat.berry=new THREE.Color('#d73540');
        oval('berry',x,head+.104,0,.074,.073,.074,[JOINT.fruit,x,head+.104,0,0]);
      }
      oval('beak',.49+length*.31,head+.015,0,length*.53,.109*depth,.081*Math.min(1,depth),fixed,[0,0,-.065]);
      oval(parts.has('billTipRed')?'shell':'dark',.48+length*.81,head-.012,0,length*.15,.065*depth,.052,fixed,[0,0,-.30]);
    }
    if(parts.has('facePatch')) for(const s of [-1,1]) oval('accent',.40,head+.01,s*.1*S.head,.06,.055,.02);
    if(trait==='plume' && !parts.has('crest')) for(const s of [-1,1]) segment('belly',[.27,head+.088,s*.055],[.025,head+.129,s*.091],.02,true,skull);
    if(species.id==='greenHeron') {
      const crest=[JOINT.fixed,.348,head,2,0];
      for(let j=0;j<4;j++) segment('beak',[.36-j*.03,head+.095,0],[.21-j*.046,head+.158-j*.008,0],.024,true,crest);
    } else if(parts.has('crest')) for(let j=0;j<4;j++) segment('accent',[.36-j*.03,head+.12*S.head,0],[.24-j*.05,head+(.24+.03*j)*S.head,0],.022,true);
    if(parrot) segment('beak',[.56,head+.01,0],[.59,head-.13*depth,0],.057*depth,true);
    for(const s of [-1,1]) {
      const rig=wader?fixed:[JOINT.wing,0,y+.045,s*.102,s];
      if(wader) {
        oval('skin',-.08,y+.01,s*.15,.35,.13,.084);
        limb(s,[.014,.57*S.legs,.10],[-.04,.31*S.legs,.12],[.03,.026,.13],.035,0);
      } else {
        const legLift=(S.legs-1)*.12;
        const ankle=[-.055,.035,s*.082], footRig=[JOINT.perchFoot,-.07,.15+legLift,s*.08,s];
        segment('legs',[-.07,.15+legLift,s*.08],ankle,.018,false,footRig);
        for(const tip of [[.026,.018,s*.128],[.041,.016,s*.064],[-.127,.022,s*.076]])
          segment('legs',ankle,tip,.010,true,footRig);
        // Primaries spread at the tips; coverts overlap them along the leading edge.
        const span=(hummer?.63:.90)*S.wings;
        membrane('skin',[[.23,y+.052,s*.08],[.16,y+.104,s*span*.63],[-.18,y+.061,s*span],
          [-.46,y+.015,s*span*.80],[-.40,y,s*.32],[-.24,y+.02,s*.08]],[-.035,y+.15,s*span*.45],rig);
        for(let i=0;i<4;i++) {
          const x=-.13-i*.070, z=s*(span*(.77-i*.088));
          oval(i===0?'accent':'shell',x,y+.054,z,.057,.024,span*.29,rig,[s*.053,-s*(.33+i*.084),0],.15);
        }
      }
      const tailLength=(trait==='shortFan'?.34:trait==='longFan'||parrot?.61:hummer?.28:.39)*S.tail;
      const tailRig=[JOINT.tail,-.30,y,0,0];
      if(parts.has('forkTail')) oval('shell',-.42-tailLength*.30,y+.016,s*.11,tailLength,.03,.05,tailRig,[0,s*.28,.09],.13);
      else oval(trait==='longFan'?'skin':'shell',-.42-tailLength*.30,y+.016,s*.064,tailLength,.034,.071,tailRig,[0,s*.13,.09],.13);
      if(trait==='longFan') segment('light',[-.38,y+.028,s*.12],[-.42-tailLength*1.27,y-.045,s*.22],.017,true,tailRig);
      if(parts.has('spikeTail')) segment('shell',[-.4,y+.01,s*.04],[-.4-tailLength*1.4,y+.03,s*.12],.012,true,tailRig);
    }
    if(parts.has('longCentralTail')) segment('belly',[-.4,y+.02,0],[-.4-.62*S.tail,y+.03,0],.02,true,[JOINT.tail,-.30,y,0,0]);
  }
  function shrimp() {
    const crystal=species.id==='beeShrimp';
    const L=S.length;
    body('skin',[[-.44*L,.15,.046,.048],[-.24*L,.23,.106*S.girth,.094*S.girth],[.04,.26,.14*S.girth,.12*S.girth],[.28,.25,.13,.115],[.40,.26,.065,.063]]);
    for(let i=0;i<6;i++) {
      const x=(-.02-i*.085)*L, y=.255-.13*(i/5)**1.65, radius=(.124-.010*i)*S.girth;
      oval(crystal && i%2===0?'accent':'shell',x,y,0,.10,radius,radius*.92);
      if(species.id==='amano') for(const s of [-1,1])
        oval('accent',x,y-.006,s*(radius*.92+.004),.034,.014,.009);
    }
    segment('shell',[.27,.29,0],[.27+.35*S.snout,.35,0],.042,true);
    eyes(.37,.32,.085,.044);
    for(const s of [-1,1]) {
      const feeler=[JOINT.feeler,.35,.27,s*.07,s];
      segment('shell',[.35,.27,s*.07],[.69,.36,s*.19],.012,false,feeler);
      segment('shell',[.69,.36,s*.19],[.69+.31*S.antennae,.35,s*.32],.008,true,feeler);
      for(let j=0;j<5;j++) {
        const x=.29-j*.12;
        limb(s,[x,.19,.07],[x+.065,.12,.17],[x+.14,.018,.20],.012,j*.85);
      }
    }
    for(const s of [-1,0,1]) oval('shell',-.54*L,.116,s*.075,.146,.025,.060,[JOINT.tail,-.42*L,.15,0,0],[0,-s*.44,.06]);
  }
  function arthropod() {
    const spider=form==='spider'||form==='stalker',scorpion=form==='scorpion',crab=form==='crab';
    const mantis=form==='mantis', stick=form==='stick',cricket=form==='cricket';
    const ant=form==='ant', beetle=form==='beetle', alien=form==='trilobe';
    const segments=form==='millipede'||alien;
    const h=(mantis||stick?.345:spider?.24:.19)*S.height;
    const legs=segments?Math.round(9*(parts.has('manySegments')?1.6:1)):spider||crab||scorpion?4:3;
    const L=S.length;
    if(segments) {
      const count=Math.round(11*(parts.has('manySegments')?1.8:1)*(alien?1:1));
      for(let j=0;j<count;j++) {
        const x=(-.65+j*1.18/count)*L,r=.72+.28*Math.sin(j*Math.PI/(count-1));
        oval(j%3===0?'accent':'skin',x,h,0,.145*L*11/count,r*(alien?.15:.108)*S.girth,r*(alien?.27:.115)*S.girth*(alien?S.width:1),fixed,null,.1);
        if(alien && parts.has('genalSpines') && j===count-1) for(const s of [-1,1]) segment('shell',[x,h,s*.2*S.width],[x-.55,h-.02,s*.32*S.width],.03,true);
      }
      if(alien && parts.has('stalks')) for(const s of [-1,1]) segment('shell',[.55*L,h+.05,s*.08],[.6*L,h+.25,s*.1],.016);
    } else if(crab) {
      body('skin',[[-.35,.04,.16],[-.29,.135,.31],[-.19,.16,.35],[.19,.17,.35],[.31,.13,.32],[.36,.06,.24]]
        .map(([x,r,w])=>[x*S.width,h,r*S.height,w*S.girth]));
    } else if(stick) {
      segment('skin',[-.63*L,h-.03,0],[.43*L,h+.06,0],.075*S.girth);
      segment('accent',[-.43*L,h+.05,.023],[.18*L,h+.09,.03],.020);
      if(parts.has('thoraxSpines')) spines('shell',[-.2*L,h+.06,0],[.3*L,h+.1,0],5,.05,.02);
    } else {
      oval('skin',(ant?-.37:-.20)*L,h,0,(mantis?.38:.31)*L*S.abdomen,(spider?.205:.146)*S.girth*S.abdomen,(spider?.224:.159)*S.girth*S.abdomen*(parts.has('flatBody')?1.3:1));
      // Forewings folded flat over the abdomen, hinged at the thorax; the startle display raises and
      // spreads them to show the eyespots.
      if(parts.has('displayWings')) {
        const top=h+.146*S.girth*S.abdomen-.012;
        for(const s of [-1,1]) oval('accent',-.11*L,top,s*.07,.27*L,.016,.115,hinged(.08,top,s*.03),[0,s*.10,0]);
      }
      oval('shell',.14,h+.02,0,(ant?.12:.208)*S.thorax,.133*S.thorax*(parts.has('flatBody')?.6:1),(spider?.151:.134)*S.thorax);
    }
    const hx=(segments?.62:mantis?.41:.38)*(segments?L:1),hy=mantis?.46*S.height:h+.045;
    headFrom=hx-.08;
    if(mantis) segment('body',[.13,h,0],[hx,hy,0],.082);
    if(!crab) {
      oval(eyeSpec,hx,hy,0,(mantis?.118:.139)*S.head,.103*S.head,(mantis?.148:.118)*S.head);
      if(parts.has('stalks')) eyes(.6*L,h+.25,.1,.047);
      else eyes(hx+.055*S.head,hy+.046,.091*S.head,trait==='wideEyes'?.076:.044);
    }
    if(parts.has('pronotumShield')) oval('accent',hx-.02,hy+.04,0,.15,.04,.13);
    for(const s of [-1,1]) {
      for(let j=0;j<legs;j++) {
        const t=j/Math.max(1,legs-1), x=segments?(.52-t*1.10)*L:.21-t*.59;
        const reach=(spider?.49:stick?.44:crab?.39:segments?.22:.30)*S.legs;
        if(mantis&&j===0&&parts.has('foldedForelegs')) {
          // A mantis walks on its four hind legs and carries its raptorial forelegs folded before the
          // thorax, the tibia closed back along the underside of the femur, off the ground: built on the
          // body, they stay gathered instead of hanging from a raised knee like a leg about to step.
          const hip=[.30,.37,s*.08],knee=[.46,.27,s*.12],claw=[.37,.36,s*.11];
          segment('body',hip,knee,.059,false);
          segment('shell',knee,claw,.040,true);
          oval('body',...knee,.047,.051,.048);
        } else if(mantis&&j===0) {
          limb(s,[.30,.39,.09],[.53,.61,.26],[.57,.37,.28],.059,0);
          if(trait==='petalLegs') oval('accent',.41,.47,s*.184,.11,.050,.079,[JOINT.leg,.30,.39,s*.09,0],null,.35);
        } else {
          // A cricket's long hind thigh slopes up and back from the hip, its knee above and behind it, and the
          // shin folds down and forward under it to the foot: a thigh standing straight up looked like a spike.
          const hindKnee=cricket && j===2;
          limb(s,[x,h,.105],[hindKnee ? x-.22*S.hindLegs : x+(t-.5)*-.15,hindKnee ? h*(1+S.hindLegs) : h*1.04*(spider?S.kneeHeight:1),reach*.75],
            [x+(t-.5)*-.26,.033,reach+.053*Math.sin(t*Math.PI)],(segments?.027:spider?.050:species.id==='reedBeetle' && j===2?.058:.039)*S.limbGirth,
            segments ? j*.71 : spider || scorpion ? j*2.35 : j*Math.PI);
          if(parts.has('petalAllLegs') && !segments) oval('accent',x+(t-.5)*-.08,h*.95,s*reach*.5,.07,.03,.05,[JOINT.leg,x,h,s*.105,0],null,.3);
        }
      }
      if(!spider && !crab && !scorpion) {
        const rig=[JOINT.feeler,hx,hy,0,s];
        const antenna=S.antennae;
        segment('dark',[hx+.05,hy+.04,s*.064],[hx+.185*antenna,hy+.17*antenna,s*.159*antenna],.016,false,rig);
        segment('shell',[hx+.185*antenna,hy+.17*antenna,s*.159*antenna],[hx+.30*antenna,hy+.20*antenna,s*.236*antenna],.012,true,rig);
        if(parts.has('clubAntennae')) oval('dark',hx+.30*antenna,hy+.20*antenna,s*.236*antenna,.03,.02,.03,rig);
      }
      if(crab || scorpion) {
        const claw=S.claws, thin=parts.has('thinClaws') ? .55 : 1;
        // The fiddler crab's big claw is hinged at the shoulder so it can wave it.
        const arm=trait==='largeClaw' && s>0 ? hinged(.26,h+.018,s*.12) : fixed;
        segment('body',[.26,h+.018,s*.12],[.46,h+.06,s*.38*S.armSpread],.074*thin,false,arm);
        oval('accent',.51,h+.09,s*.39*S.armSpread,.139*claw,.109*claw*thin,.095*claw*thin,arm);
        segment('accent',[.56,h+.11,s*.42*S.armSpread],[.56+.17*claw,h+.149,s*.44*S.armSpread],.052*claw*thin,true,arm);
        segment('body',[.55,h+.066,s*.36*S.armSpread],[.55+.17*claw,h+.080,s*.39*S.armSpread],.038*claw*thin,true,arm);
        if(trait==='largeClaw' && s>0) oval('accent',.53,h+.115,s*.406,.197,.159,.124,arm);
        if(crab && parts.has('eyeStalks')) {
          const top=h+.12+.12*S.stalks, r=species.id==='vampireCrab'?.057:.04;
          segment('shell',[.27,h+.08,s*.115],[.33,top,s*.165],.022);
          oval('iris',.33,top,s*.165,r,r,r,fixed,null,species.id==='vampireCrab'?.21:0);
          oval('eye',.33+r*.69,top,s*(.165+r*.43),r*.44,r*.55,r*.45);
        }
      }
      if(beetle||cricket) oval('skin',-.179*L,h+.089*S.elytra,s*.079,.326*L,.096*S.elytra,.095*S.girth,fixed,[s*.21,s*.054,0],.10);
      if(species.id==='desertLocust') oval('belly',-.18,h+.12,s*.34,.29,.018,.33,
        [JOINT.load,.06,h+.12,s*.06,0],[s*.18,s*.45,0]);
      if(trait==='mandibles'||trait==='fork') segment('dark',[.394,h+.11,s*.07],
        [.394+.256*S.horns,h+(trait==='fork'?.30:.136),s*(trait==='fork'?.062:.16)],.062,true);
      if(parts.has('ovipositor') && s>0) segment('shell',[-.45*L,h,0],[-.75*L,h+.12,0],.025,true);
    }
    if(scorpion) {
      let last=[-.36,h,0], arc=0;
      const tail=S.tail, rig=[JOINT.tail,...last,0];
      for(let j=1;j<=6;j++) {
        const a=j*.41,next=[-.36-.29*Math.sin(a)*tail,h+.32*(1-Math.cos(a))*tail*(parts.has('sideTail')?.35:1),parts.has('sideTail')?.1*j*.04:0];
        arc=segment('shell',last,next,(.10-j*.006)*S.tailGirth,false,rig,0,arc);
        oval('body',...next,(.095-j*.006)*S.tailGirth,(.09-j*.006)*S.tailGirth,(.091-j*.006)*S.tailGirth,rig,null,0,quality,arc);
        last=next;
      }
      segment('accent',last,[last[0]+.16,last[1]-.085,0],.069*S.tailGirth,true,rig,.42,arc);
    }
    if(trait==='horn') {
      segment('dark',[.21,h+.14,0],[.21+.51*S.horns,h+.31,0],.08,true);
      if(parts.has('cephalicHorn')) segment('dark',[.42,h+.1,0],[.42+.3*S.horns,h+.24,0],.05,true);
    }
    if(species.id==='harvesterAnt') {
      mat.seed=new THREE.Color('#ffdc83');
      oval('seed',.56,h+.11,0,.104,.051,.056,[JOINT.load,.46,h+.09,0,0],[0,.28,.4]);
    }
    if(trait==='broadLeaf'||trait==='carryLeaf') {
      const x=trait==='carryLeaf'?.44:-.092,y=trait==='carryLeaf'?.45:h+.05;
      // The leafcutter's leaf is a load held in its mandibles (JOINT.load, hinged there): the shader shows it
      // only while the ant carries it.
      const held=trait==='carryLeaf' ? [JOINT.load,.394,h+.11,0,0] : fixed;
      oval(trait==='carryLeaf'?'leaf':'skin',x,y,0,.36*(trait==='broadLeaf'?S.width:1),.056,.17*(trait==='broadLeaf'?S.width:1),held,[0,0,trait==='carryLeaf'?.79:.08]);
      segment('accent',[x-.24,y+.044,0],[x+.25,y+.061,0],.017,true,trait==='carryLeaf' ? held : undefined);
      if(species.id==='leafcutter') {
        // A minim rides on the fragment and leaves with the load.
        for(const [u,r] of [[-.042,.031],[.008,.021],[.046,.025]]) {
          oval('dark',x+u,y+.122+u,0,r,r*.86,r*.9,held);
        }
        for(const side of [-1,1]) for(const u of [-.024,.012,.034])
          segment('legs',[x+u,y+.11+u,0],[x+u+.024,y+.084+u,.049*side],.006,true,held);
      }
    }
    if(parts.has('spinyAbdomen')) spines('shell',[-.4*L,h+.12,0],[-.05*L,h+.14,0],4,.07,.025,.02);
    if(parts.has('hornY')) { segment('dark',[hx+.05,hy+.08,0],[hx+.12,hy+.2,0],.03,false);
      for(const s of [-1,1]) segment('dark',[hx+.12,hy+.2,0],[hx+.15,hy+.26,s*.04],.018,true); }
    if(parts.has('backSpikes')) spines('accent',[-.35*L,h+.15,0],[.2,h+.15,0],5,.12,.03,.03,fixed,livery.glow ?? 0);
    if(parts.has('sacs')) for(const s of [-1,1]) oval('accent',-.25*L,h+.13,s*.1,.09,.07,.07,fixed,null,livery.glow ?? .4);
    if(parts.has('petalBody')) for(let j=0;j<4;j++) oval('accent',-.2*L,h+.12,0,.18,.03,.12,fixed,[0,j*Math.PI/4,.3],.2);
  }
  function wingedInsect() {
    const dragon=form==='dragonfly',firefly=form==='firefly',moth=form==='moth';
    const damsel=parts.has('damselfly');
    const L=S.length, W=S.wings;
    oval('skin',(dragon?-.16:-.055)*L,.23,0,(dragon?.57:.306)*L,.079*S.abdomen*(parts.has('broadAbdomen')?1:1),.081*S.abdomen*(parts.has('broadAbdomen')?1.8:1));
    oval(firefly?'accent':'shell',-.27*L,.222,0,.14,.077,.079,fixed,null,firefly?1.30:.22);
    oval('body',.14,.244,0,.128*S.thorax,.116*S.thorax,.111*S.thorax);
    if(parts.has('pronotumShield')) oval('accent',.2,.27,0,.12,.035,.1);
    if(moth && parts.has('fuzzy')) oval('body',.12,.27,0,.16,.12,.13);
    eyes(.24,.28,.059*(damsel?1.4:1),dragon?.082:.045);
    if(parts.has('proboscis')) segment('dark',[.3,.25,0],[.52,.17,0],.008,true);
    for(const s of [-1,1]) {
      const rig=[JOINT.wing,.09,.28,s*.06,s];
      // Three pairs of legs under the thorax meet the seed head or leaf at the same height.
      if(dragon || species.id==='peacock') for(let j=-1;j<=1;j++) {
        const knee=[.10+j*.115,.105,s*.108];
        segment('dark',[.10+j*.052,.20,s*.052],knee,.012);
        segment('dark',knee,[.04+j*.083,.012,s*.042],.009);
      }
      if(parts.has('featherAntennae')) oval('dark',.34,.35,s*.12,.08,.008,.04,fixed,[0,s*.6,.4]);
      else segment('dark',[.19,.28,s*.05],[.36,.37,s*.144],.013,true);
      for(let j=0;j<2;j++) {
        const x=.13-j*(dragon?.23:.17),len=(firefly?.39:dragon?.81:j?.49*S.hindWing:.66)*W;
        const lead=(dragon||damsel?.058:firefly?.06:moth?.21:.27)*S.chord, trail=(dragon||damsel?.099:moth?.30:.24)*S.chord*(j?S.hindWing:1);
        const z=s*len,mid=[x-.020,.328,s*len*.54];
        membrane(j===0?'skin':'shell',[[x+.08,.28,s*.058],[x+lead,.32,z*.70],
          [x+(moth?.04:lead*.66),.29,z],[x-trail,.26,z*.92],[x-trail*.84,.26,z*.40],[x-.09,.27,s*.07]],mid,rig,.23);
        segment('accent',[x+.05,.289,s*.09],[x+lead*.70,.321,z*.73],.013,false,rig,.46);
        if(!dragon && !firefly && !damsel) {
          oval('dark',x-.025,.307,z*.70,lead*.40,.013,.105,rig);
          oval('accent',x-.022,.319,z*.70,lead*.26,.012,.067,rig,null,.79);
          // The comet moth's hind wings run out into long, slender tails, twice the length of the body, that
          // trail behind it from the lobe at the back of each hind wing, a little apart.
          if(trait==='trailingWings'&&j===1) oval('shell',x-.80,.262,z*.42,.52,.014,.038,rig,[0,s*.07,0],.48);
          if(trait==='hookedWings'&&j===0) oval('accent',x+lead*.60,.29,z*.94,.092,.019,.063,rig,null,.48);
          if(parts.has('tails')&&j===1) segment('shell',[x-trail*.6,.265,z*.6],[x-trail*.6-.22*S.tails,.26,z*.7],.018,true,rig);
          if(parts.has('jaggedEdge')&&j===0) oval('shell',x+lead*.2,.29,z*.98,.05,.012,.04,rig);
        }
        if(damsel) oval('accent',x-.02,.33,z*.6,.06,.006,len*.18,rig);
      }
    }
  }
  function fish() {
    const y=.19;
    const medaka=species.id==='ricefish', panda=species.id==='pandaCory';
    const shoaling=form==='fish', height=(shoaling ? (species.id==='rainbowfish'?.78:.61) : 1)*S.height;
    const girth=(shoaling ? .72 : 1)*S.girth, L=S.length;
    const spine=[[-.488*L,y,.030,.031],[-.39*L,y,.063,.045],[-.19*L,y,.171,.112],[.046,y,.208,.144],
      [.231,y+.008,.162*S.head,.126*S.head],[.353,y+.003,.112*S.head,.094*S.head],[.46*S.snout,y-.012,.048,.045],[.491*S.snout,y-.014,.009,.015]];
    if(shoaling && !livery.regions.body) {
      // A silver flank catches the light between the dark back and species-coloured fins.
      mat.skin=primary.clone().lerp(new THREE.Color('#a5bdb4'),.31);
      mat.shell=mat.skin.clone().lerp(belly,.32);
    }
    if(medaka) {
      // Flat back and a short upturned mouth at the film.
      spine[2][1]+=.019; spine[4][1]+=.013; spine[5][1]+=.036;
      spine[6][1]=y+.077; spine[7][1]=y+.099;
    }
    body('skin',spine.map(([x,cy,h,r])=>[x,cy,h*height,r*girth]));
    if(panda) {
      mat.dark=new THREE.Color('#141414');
      // Keep the eye mask and caudal spot readable with procedural texture disabled.
      for(const s of [-1,1]) {
        oval('dark',.31,y+.051,s*.095,.062,.123,.033,fixed,[0,0,-.32]);
        oval('dark',-.31,y,s*.05,.069,.086,.022);
      }
    }
    eyes(.324,y+.061*height,.105*girth,.048*(shoaling?.78:1));
    const rig=[JOINT.tail,-.34*L,y,0,0];
    const tail=S.tail, lyre=parts.has('lyreTail');
    if(species.id==='pearlDanio') {
      membrane('accent',[[-.35*L,y,0],[-.65*L,y+.12,.01],[-.75*L,y+.075,.012],[-.76*L,y-.075,.012],
        [-.65*L,y-.12,.01]],[-.54*L,y,.024],rig,.18);
      for(const s of [-1,1]) segment('dark',[-.47*L,y+s*.018,0],[-.72*L,y+s*.079,.01],.013,false,rig);
    } else {
      membrane('accent',[[-.35*L,y,0],[(-.75*tail-(lyre?.15:0))*L,y+(.22+(lyre?.1:0))*height*tail,.014],[(shoaling?-.55:-.66)*L*(parts.has('forkTail')?.92:1),y,.010],
        [(-.72*tail-(lyre?.15:0))*L,y-(.206+(lyre?.1:0))*height*tail,.012]],[-.54*L,y,.024],rig,.31);
    }
    if(lyre) {
      for(const s of [-1,1]) {
        const tip=[(s>0?-.75*tail-.15:-.72*tail-.15)*L,y+s*(s>0?.32:.306)*height*tail,.014];
        segment('accent',[-.42*L,y+s*.045,0],tip,.027,false,rig);
        segment('light',[-.54*L,y+s*.12,.008],tip,.011,true,rig);
      }
    }
    if(medaka) {
      membrane('shell',[[-.18,.266,0],[-.35,.352,.01],[-.38,.221,0]],[-.29,.268,.012],fixed,.14);
      membrane('accent',[[.06,.107,0],[-.03,.026,.008],[-.35,.059,.008],[-.33,.142,0]],[-.15,.095,.01],fixed,.12);
    } else if(parts.has('twinDorsal')) {
      // Separate fan bases. A zero phase distinguishes the dorsal rays from the paired paddles.
      mat.dark=new THREE.Color('#25251b');
      for(const [x,w,h] of [[.126,.21,.23],[-.112,.25,.18]]) {
        const base=y+(x>0?.13:.10), fan=[JOINT.paddle,x,base,0,0];
        const front=[x-w*.44,base+h,0], back=[x-w,base+h*.67,.01];
        membrane('accent',[[x,base,0],front,back,[x-w,base-.05,0]],[x-w*.6,base+h*.32,.02],fan,.13);
        segment('dark',[x,base,0],front,.012,true,fan);
        segment('dark',[x-w*.5,base,0],back,.011,true,fan);
        segment('light',front,back,.012,false,fan);
      }
    } else {
      membrane(panda?'dark':'shell',[[.17,y+.14*height,0],[-.17,y+.42*height*S.fins,.01],[-.27,y+.14*height,0]],[0,y+.20*height,.02],fixed,panda?0:.14);
    }
    for(const s of [-1,1]) {
      const fin=[JOINT.paddle,.15,y,s*.105*girth,s];
      membrane('accent',[[.16,y,s*.10*girth],[-.11,y-.09*height,s*.34*girth*S.fins],[-.08,y-.11*height,s*.14*girth]],
        [-.02,y-.05*height,s*.18*girth],fin,.30);
      const pairs=panda ? 2 : parts.has('barbels') ? 3 : form==='catfish' ? 1 : 0;
      for(let j=0;j<pairs;j++)
        segment('shell',[.44*S.snout,y-.03,s*.03],[.6*S.snout,y-.10-j*.02,s*(.19-j*.05)],.012,true);
    }
  }
  function gastropod() {
    const amber=species.id==='amberSnail', banded=species.id==='bandedSnail';
    oval('belly',-.09,.102,0,.55*S.length,.095,.15,[JOINT.sole,0,0,0,0]);
    oval('body',.34*S.length,.182,0,.176,.144,.139,[JOINT.fixed,0,0,0,2]);
    zone=REGION.shell;
    const shellSize=S.shell, spire=S.spire;
    // A tall spire grows upwards from the same base.
    if(amber) {
      oval('skin',-.12,.313,0,.37,.197,.191,fixed,[0,0,-.23]);
      oval('skin',-.39,.391,0,.116,.106,.112);
      oval('dark',.093,.228,0,.118,.123,.179);
    } else oval('skin',-.12,.324*shellSize+.284*shellSize*Math.max(0,spire-1),0,.294*shellSize*(spire>1.2?.8:1),.284*shellSize*spire,.227*shellSize);
    if(spire>1.2) for(let j=1;j<=3;j++) oval('skin',-.15-j*.04,.324*shellSize+.18*j*spire*.35,0,.2*shellSize*(1-j*.2),.13*shellSize*(1-j*.18),.17*shellSize*(1-j*.2));
    if(banded || amber) {
      const rim=amber ? 'shell' : 'accent';
      let prev;
      for(let j=0;j<=12;j++) {
        const t=j*Math.PI/6, point=[.108+.045*Math.cos(t),.242+.142*Math.cos(t),.194*Math.sin(t)];
        if(prev) segment(rim,prev,point,amber?.012:.022);
        prev=point;
      }
    } else if(parts.has('lip')) oval('accent',-.02,.2,0,.06,.16*shellSize,.2*shellSize);
    for(const s of [-1,1]) {
      if(banded || amber) continue;
      let last=[-.075,.32*shellSize,s*.232*shellSize];
      for(let j=1;j<=14;j++) {
        const a=j*.51,r=(.018+j*.012)*shellSize,next=[-.12+Math.cos(a)*r,.322*shellSize+Math.sin(a)*r,s*(.235-r*.22)*shellSize];
        segment('accent',last,next,.016,false,fixed,.22); last=next;
      }
    }
    zone=null;
    for(const s of [-1,1]) {
      const feeler=[JOINT.feeler,.39,.25,s*.07,s];
      segment('body',[.38,.253,s*.073],[.51,.445*S.antennae,s*.155],.025,false,feeler);
      oval('eye',.51,.444*S.antennae,s*.155,.031,.031,.031,feeler,null,.16);
    }
  }
  function alienWalker() {
    const tall=form==='strider',spire=form==='spire',hopper=form==='hopper',grazer=form==='grazer';
    const h=(tall?.88:spire?.59:hopper?.38:.44)*S.height;
    const breadth=(grazer?.29:hopper?.184:.214)*S.width;
    const facets=parts.has('facets') ? 6 : undefined;
    body('skin',[[-.52*S.length,h+.014,.013,.022],[-.39*S.length,h+.037,.162*S.girth,breadth*.82],[-.19*S.length,h+.044,(spire?.294:.216)*S.girth,breadth],
      [.018,h+.075,(spire?.322:hopper?.169:.217)*S.girth,breadth*.89],[.17,h+.048,.152,breadth*.65],
      [.31,h+.106*S.neck,.142*S.head,.159*S.head],[.438,h+.16*S.neck,.109*S.head,.147*S.head],[.506,h+.115*S.neck,.062,.105],[.53,h+.09*S.neck,.017,.041]],fixed,facets);
    // Tall parts on the back (crests, the spire's crown, turret, needles, salt cubes, shield, blades) are
    // hinged at their base: the carriage leans them against the body's accelerations.
    const crown=Math.round((spire?3:grazer?6:2)*S.crownCount);
    for(let j=0;j<crown;j++) {
      const x=-.35+(j+.50)*.7/crown,lift=(spire?.484:grazer?.19:.23)*S.crown;
      segment('accent',[x,h+.14,0],[x-.111,h+lift+.13+.054*Math.sin(j),0],(spire?.105:.084)*S.crownWidth,true,hinged(x,h+.14,0),.82);
    }
    if(parts.has('turret')) {
      const mount=hinged(-.05,h+.2,0);
      oval('shell',-.05,h+.3,0,.13,.12,.13,mount); segment('accent',[-.05,h+.36,0],[.15,h+.4,0],.035,false,mount,.6);
      oval('accent',.16,h+.4,0,.04,.04,.04,mount,null,.95);
    }
    if(parts.has('needles')) for(let j=0;j<16;j++) { const a=j*2.4, e=(j%4)*.3+.2;
      segment('accent',[-.1,h+.08,0],[-.1+Math.cos(a)*.18,h+.08+e*.35,Math.sin(a)*.22],.014,true,hinged(-.1,h+.08,0),.5); }
    // The salt spire's crown is a column of salt cubes on its back, each smaller and turned a little on the
    // one below, hinged where it stands on the shell. In a heap the cubes lay inside the shell's curve and
    // the panel saw one or two at most.
    if(parts.has('cubes')) for(let j=0,y=h+.33;j<6;j++) {
      const side=.11-.01*j;
      box('accent',-.12+(j%2)*.014,y+side*.5,((j%3)-1)*.012,side,side,side,hinged(-.12,h+.33,0),[(j%2)*.12,j*.55,((j%3)-1)*.08],.4);
      y+=side*.94;
    }
    if(parts.has('sac')) oval('accent',-.25,h-.02,0,.16,.12,.14,fixed,null,.55);
    if(parts.has('shield')) oval('shell',-.1,h+.17,0,.42,.05,breadth*1.25,hinged(-.1,h+.12,0));
    if(parts.has('blades')) for(let j=0;j<6;j++) membrane('accent',[[-.3+j*.11,h+.15,0],[-.34+j*.11,h+.5,0],[-.4+j*.11,h+.16,0]],[-.35+j*.11,h+.25,.005],hinged(-.35+j*.11,h+.15,0),.8);
    if(parts.has('cracks')) for(let j=0;j<8;j++) segment('accent',[-.35+j*.09,h+.17,(j%2-.5)*.1],[-.31+j*.09,h+.19,(j%2-.5)*.18],.01,false,fixed,1.1);
    if(parts.has('gills')) for(const s of [-1,1]) oval('accent',-.05,h,s*breadth*.9,.12,.1,.06,fixed,null,.5);
    if(parts.has('proboscis')) segment('skin',[.5,h+.1,0],[.7,h-.05,0],.03,true);
    if(parts.has('lanternTop')) { const stalk=hinged(.45,h+.15,0);
      segment('shell',[.45,h+.15,0],[.65,h+.35,0],.02,false,stalk); oval('accent',.67,h+.37,0,.05,.05,.05,stalk,null,1); }
    if(parts.has('spiral')) for(let j=0;j<10;j++) { const a=j*1.1; oval('accent',-.05+Math.cos(a)*.05,h+.2+j*.05,Math.sin(a)*.05,.05,.025,.05,hinged(-.05,h+.15,0),null,.4); }
    if(parts.has('moss')) for(let j=0;j<12;j++) oval('accent',-.25+(j%6)*.08,h+.15+(j%3)*.01,(Math.floor(j/6)-.5)*.1,.05,.03,.05);
    if(parts.has('puffs')) for(let j=0;j<6;j++) oval('accent',-.25+j*.09,h+.16,(j%2-.5)*.12,.06,.06,.06,fixed,null,.3);
    if(parts.has('plasmaTail')) segment('accent',[-.5,h,0],[-.95,h+.15,0],.02,true,[JOINT.tail,-.5,h,0,0],1);
    if(parts.has('prisms')) for(let j=0;j<4;j++) box('accent',-.2+j*.15,h-.05,0,.04,.04,.04,fixed,[.7,.7,0],.6);
    if(parts.has('resin')) oval('accent',-.3,h-.05,0,.15,.12,.12,fixed,null,.35);
    if(parts.has('frost')) for(let j=0;j<5;j++) segment('accent',[.27-j*.13,h-.06,0],[.27-j*.13,h-.15,0],.02,true,fixed,.4);
    for(const s of [-1,1]) {
      // Narrow coloured seams follow the edges of overlapping lateral gill covers.
      for(let j=0;j<3;j++) {
        const x=-.275+j*.132, z=s*breadth*(.83+.07*Math.sin(j));
        oval('shell',x,h+.01,z,.111,.109,.044,fixed,[s*.25,0,-.31]);
        oval('accent',x-.053,h+.014,z+s*.025,.026,.076,.022,fixed,[s*.25,0,-.31],.49);
      }
      const tripod=parts.has('tripod'), legCount=tripod ? (s>0 ? 2 : 1) : hopper?2:3;
      for(let j=0;j<legCount;j++) {
        // Three legs move one at a time: front right, then the left one, then rear right. The single left
        // leg stands between the two right ones, so the three feet enclose the body's weight.
        const single=legCount===1, x=single ? .08 : .27-j*(hopper?.52:.26);
        const spread=S.spread, foot=[single ? .02 : x+(j===0?.19:-.20),.059,(tall?.47:.42)*S.legs*spread];
        const phase=tripod ? (single ? 2*Math.PI/3-Math.PI : j*4*Math.PI/3) : j*Math.PI;
        limb(s,[x,h-.055,.13],[single ? .06 : x+(j===0?.12:-.15),h*(hopper?1.35:.65),.37*S.legs*spread],foot,(hopper&&j===1?.108:.059)*S.limbGirth,phase);
        if(parts.has('racketFeet')) oval('shell',foot[0],.03,s*foot[2],.09,.012,.07);
      }
      const stalk=[.24,h+.12,s*.115],tip=[.46,h+.28*S.stalks,s*.213];
      segment('shell',stalk,tip,.045);
      oval('accent',...tip,.086,.084,.085,fixed,null,.92);
      oval('eye',tip[0]+.052,tip[1],tip[2],.053,.052,.054);
    }
  }
  function alienFlier() {
    const orb=form==='orb',petal=form==='petal',h=.43;
    const facets=parts.has('facets') ? 6 : undefined;
    if(orb) {
      body('skin',[[-.316,h,.016,.029],[-.283,h+.028,.127,.144],[-.135,h+.05,.243,.254],
        [.018,h+.066,.296,.302],[.139,h+.05,.252,.269],[.256,h+.014,.164,.158],[.316,h,.016,.027]].map(([x,y,a,b])=>[x*S.width,y,a*S.height,b*S.width]),fixed,facets);
      if(parts.has('ribs')) for(let j=0;j<8;j++) { const a=j*Math.PI/4;
        segment('accent',[Math.cos(a)*.3*S.width,h-.15,Math.sin(a)*.3*S.width],[Math.cos(a)*.3*S.width,h+.25,Math.sin(a)*.3*S.width],.018,false,fixed,.8); }
      if(parts.has('crystals')) for(let j=0;j<7;j++) { const a=j*.9, b=j*1.7;
        segment('accent',[Math.cos(a)*.2,h+.07+Math.sin(b)*.15,Math.sin(a)*.2],[Math.cos(a)*.38,h+.1+Math.sin(b)*.3,Math.sin(a)*.38],.05,true,fixed,.6); }
    } else {
      body('skin',[[-.505*S.length,h+.024,.012,.020],[-.32*S.length,h+.014,.078,.103],[-.14,h+.023,.122,.18*S.width],
        [.057,h+.054,.152,.19*S.width],[.23,h+.077,.115,.14],[.369,h+.054,.060,.094],[.421,h+.024,.011,.021]]);
    }
    if(orb) {
      const tentacles=Math.round(7*S.tentacles);
      for(let j=0;j<tentacles;j++) {
        const a=j*Math.PI*2/tentacles,x=Math.cos(a)*.23*S.width,z=Math.sin(a)*.22*S.width,rig=[JOINT.feeler,x,h-.14,z,j];
        segment('shell',[x,h-.14,z],[x-.05,h-.38*S.tentacleLength,z+.044],.036,false,rig);
        const tip=[x-.14-.028*Math.sin(a),h-(.49+(S.tentacleLength-1)*.6)-.09*Math.cos(a*2),z+.073];
        segment('accent',[x-.05,h-.38*S.tentacleLength,z+.044],tip,.023,true,rig,.27+.16*Math.cos(a));
      }
    } else for(const s of [-1,1]) {
      const rig=[JOINT.wing,0,h,s*.10,s];
      if(petal) {
        const count=Math.round(3*S.petals);
        for(let j=0;j<count;j++) {
          // The orchid ray's fins are finely divided along their length, for the wave that runs out along them.
          oval(j===1?'accent':'skin',.20-j*.22*3/count,h+.053,s*(.43+.06*Math.sin(j))*S.wings,.145*S.chord,.044,.39*S.wings*(parts.has('ribbonPetals')?1.5:1),rig,
            [s*.11,s*(.28-j*.21*3/count),0],.44+j*.097,parts.has('rayFins') ? 'fin' : quality);
          if(parts.has('pointedPetals')) segment('accent',[.2-j*.22*3/count,h+.06,s*.6*S.wings],[.2-j*.22*3/count,h+.06,s*.95*S.wings],.03,true,rig,.5);
        }
      } else {
        const span=S.wings, delta=parts.has('delta');
        membrane('skin',[[.40,h,s*.07],[.15,h+.07,s*.46*span],[-.29,h+.21,s*1.06*span],[-.41,h+.08,s*.84*span],
          [delta?-.6:-.29,h-.03,s*(delta?.55:.39)*span],[-.56,h-.10,s*.13]],[-.04,h+.15,s*.41*span],rig,.29);
        segment('accent',[.22,h+.04,s*.14],[-.29,h+.21,s*1.06*span],.025,true,rig,.96);
        if(parts.has('panels')) for(let j=0;j<3;j++) segment('shell',[.1-j*.15,h+.1,s*.15],[-.05-j*.15,h+.15,s*.9*span],.008,false,rig);
      }
    }
    eyes(.25,h+.069,orb?.21*S.width:.143,.057);
    if(!orb) {
      const tailLength=S.tail;
      segment('accent',[-.36,h,0],[-.36-.6*tailLength,h+.02,0],.063,true,[JOINT.tail,-.36,h,0,0],.81);
      if(parts.has('forkTail')) for(const s of [-1,1]) segment('accent',[-.36-.6*tailLength,h+.02,0],[-.5-.7*tailLength,h+.03,s*.12],.03,true,[JOINT.tail,-.36,h,0,0],.81);
    }
  }
  const builders={reptile,serpent,chelonian,anuran,mammal,avian,shrimp,arthropod,wingedInsect,fish,gastropod,alienWalker,alienFlier};
  builders[builderName]();
  const geometry=new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  const span=Math.max(.001,nose-tip);
  for(let i=0,j=0;i<joints.length;i+=4,j+=3) {
    const phase=details[i/2];
    const x=joints[i]===JOINT.tail ? joints[i+1]-(phase<=-1 ? -1-phase : Math.hypot(positions[j]-joints[i+1],
      positions[j+1]-joints[i+2],positions[j+2]-joints[i+3])) : positions[j];
    const distance=Math.round(1023*THREE.MathUtils.clamp((nose-x)/span,0,1));
    pigments[i+3]=pigments[i+3]*1024+distance;
  }
  geometry.setAttribute('habitatPigment',new THREE.Float32BufferAttribute(pigments,4));
  geometry.setAttribute('habitatSurface',new THREE.Uint8BufferAttribute(surfaces,4));
  geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setAttribute('habitatJoint',new THREE.Float32BufferAttribute(joints,4));
  geometry.setAttribute('habitatDetail',new THREE.Float32BufferAttribute(details,2));
  geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  return geometry;
}

// Most vertices one species may have at each quality. The many-legged millipedes are the largest today
// (7.3, 11.6 and 17.2 thousand); a habitat of forty animals stays within a few hundred thousand vertices.
// A test holds every species to it.
export const VERTEX_BUDGET=Object.freeze({ eco:7500, balanced:12000, high:18000 });

export function makeHabitatAnimalGeometry(resources,species,quality='balanced') {
  return resources.keep(buildModel(species,quality));
}
