import * as THREE from '../../node_modules/three/build/three.module.js';

// Relative elevation, depth and mineral tint from the foot to the far slope.
const CROSS_SECTION = [[0,1.05,.10],[.32,.49,.30],[.70,.30,.15],[.78,.26,.56],
  [1,0,.26],[.46,-.63,.18],[0,-1,.12]];

// Each band has a foot, scree slope, exposed cliff, crest and back slope.
// Adjacent layers share vertices so the silhouette holds up to a camera orbit.
export function habitatRidge(scene,resources,{width,z,height,depth,opening,color,accent,random,quality}) {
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
      positions.push(x+.25*depth*Math.sin(u*18+j*.23),-1+crest*rise,line+depth*offset);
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
