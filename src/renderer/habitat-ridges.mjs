import * as THREE from '../../node_modules/three/build/three.module.js';

// Relative elevation, depth and mineral tint from the foot to the far slope.
const CROSS_SECTION = [[0,1.05,.10],[.32,.49,.30],[.70,.30,.15],[.78,.26,.56],
  [1,0,.26],[.46,-.63,.18],[0,-1,.12]];

// Each band has a foot, scree slope, exposed cliff, crest and back slope.
// Adjacent layers share vertices so the silhouette holds up to a camera orbit.
export function habitatRidge(scene,resources,{width,z,height,depth,opening,color,accent,random,quality,lift=0}) {
  const segments=quality==='eco'?52:80, positions=[], colors=[], indices=[];
  const stone=new THREE.Color(color), strata=new THREE.Color(accent), tint=new THREE.Color();
  const phase=random()*Math.PI*2;
  for(let i=0;i<=segments;i++) {
    const u=i/segments*2-1;
    const gap=THREE.MathUtils.smoothstep(Math.abs(u-opening),.055,.33);
    const wave=.5+.5*Math.sin(u*11+phase)*Math.cos(u*4-phase);
    const crest=height*(.13+.87*gap)*(.55+.46*wave+.15*random());
    const line=z+depth*(.30*Math.sin(u*8+phase)+.15*random());
    const x=u*width;
    for(const [j,[rise,offset,band]] of CROSS_SECTION.entries()) {
      positions.push(x+.25*depth*Math.sin(u*18+j*.23),lift-1+crest*rise,line+depth*offset);
      tint.copy(stone).lerp(strata,band+.045*random());
      colors.push(tint.r,tint.g,tint.b);
      if(i && j) {
        const current=i*CROSS_SECTION.length+j, previous=current-CROSS_SECTION.length;
        indices.push(previous-1,current-1,current,previous-1,current,previous);
      }
    }
  }
  const geometry=resources.keep(new THREE.BufferGeometry());
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  const material=resources.keep(new THREE.MeshStandardMaterial({vertexColors:true,
    roughness:.92,metalness:0,flatShading:true,side:THREE.DoubleSide}));
  material.userData.habitatFinish='stone';
  const ridge=new THREE.Mesh(geometry,material);
  ridge.castShadow=true;
  ridge.receiveShadow=true;
  scene.add(ridge);
  return ridge;
}

// An impact crater on the far plain: a raised rim with exposed strata on its steep inner wall and a
// long outer apron, so its near rim reads as a low ridge and the lit far wall rises behind it.
export function habitatCrater(scene,resources,{x,z,radius,height,floorAt,color,accent,random,quality,roughness=.62}) {
  const sectors=quality==='eco'?48:72, rings=quality==='eco'?12:18, positions=[], colors=[], indices=[];
  const stone=new THREE.Color(color), strata=new THREE.Color(accent), tint=new THREE.Color();
  const phase=random()*Math.PI*2, inner=.42, outer=1.62;
  for(let i=0;i<=sectors;i++) {
    const a=i/sectors*Math.PI*2;
    const lobe=1+.24*Math.sin(3*a+phase)+.13*Math.sin(7*a-phase*.6)+.06*Math.sin(13*a+phase*1.7);
    for(let j=0;j<=rings;j++) {
      const r=inner+(outer-inner)*j/rings;
      // Steep inner wall up to the crest, then a long apron that fades into the plain.
      const rise=r<1 ? Math.pow(Math.max(0,(r-inner)/(1-inner)),2.6) : Math.exp(-(((r-1)/.30)**2));
      const px=x+Math.cos(a)*r*radius, pz=z+Math.sin(a)*r*radius;
      const h=height*lobe*rise*(.92+.16*random());
      positions.push(px,floorAt(px,pz)+h-.04,pz);
      const wall=r<1 ? .5+.5*Math.sin(h*5.3+a*.4) : .12;
      tint.copy(stone).lerp(strata,wall*.55+.05*random()).multiplyScalar(.9+.18*rise);
      colors.push(tint.r,tint.g,tint.b);
      if(i && j) {
        const current=i*(rings+1)+j, previous=current-(rings+1);
        indices.push(previous-1,current-1,current,previous-1,current,previous);
      }
    }
  }
  const geometry=resources.keep(new THREE.BufferGeometry());
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  const material=resources.keep(new THREE.MeshStandardMaterial({vertexColors:true,roughness,metalness:0,flatShading:true,side:THREE.DoubleSide}));
  material.userData.habitatFinish='stone';
  const crater=new THREE.Mesh(geometry,material);
  crater.castShadow=true;
  crater.receiveShadow=true;
  scene.add(crater);
  return crater;
}
