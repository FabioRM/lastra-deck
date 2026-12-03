import * as THREE from '../../node_modules/three/build/three.module.js';

const TAU=Math.PI*2;

// Keep matching vertices at the wrap so these meshes can also carry cylindrical bark and vein textures.
function rings(sides,levels,point) {
  const positions=[],indices=[],uv=[];
  for(let j=0;j<=levels;j++) for(let i=0;i<=sides;i++){
    const u=i/sides,v=j/levels;
    positions.push(...point(TAU*u,v));
    uv.push(u,v);
    if(i&&j){
      const d=j*(sides+1)+i,a=d-sides-2;
      indices.push(a,d-1,d,a,d,a+1);
    }
  }
  const shape=new THREE.BufferGeometry();
  shape.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  shape.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  shape.setIndex(indices);shape.computeVertexNormals();
  // Average the duplicate seam normals as well as positions.
  const normal=shape.attributes.normal;
  for(let j=0;j<=levels;j++){
    const a=j*(sides+1),b=a+sides;
    const x=(normal.getX(a)+normal.getX(b))*.5,y=(normal.getY(a)+normal.getY(b))*.5,z=(normal.getZ(a)+normal.getZ(b))*.5;
    normal.setXYZ(a,x,y,z);normal.setXYZ(b,x,y,z);
  }
  return shape;
}

export function erodedStone(kind='boulder') {
  const small=kind==='chip',mesa=kind==='mesa',slate=kind==='slate',chimney=kind==='chimney';
  return rings(small ? 10 : 30, small ? 6 : 20,(a,t)=>{
    const y=2*t-1;
    const bevel=Math.max(.005,Math.sqrt(Math.max(0,1-Math.pow(Math.abs(y),mesa||slate ? 6 : 3.25))));
    const facet=(.61+.39*Math.cos(a*3+1.5))*.11+.09*Math.sin(a*5.0-.76)+.051*Math.cos(a*8+.4);
    let profile=1;
    if(mesa) profile=1.08-.32*t+.19*Math.exp(-((t-.12)**2)/.022)+.14*Math.exp(-((t-.80)**2)/.018);
    if(chimney) profile=.97-.67*t+.24*Math.cos(t*7.6)*Math.sin(Math.PI*t)+.079*Math.sin(t*21.);
    if(slate) profile=1.13-.19*t+.092*Math.cos(t*15.3+a*.0);
    const erosion=.071*Math.sin(t*22.2+Math.sin(a*3.0)*.62)+.047*Math.sin(t*42.1+Math.cos(a*2.0))+facet;
    const radius=bevel*(profile+erosion);
    const lean=(chimney ? .39 : .12)*Math.sin(t*3.1-.4)+.097*t;
    const top=.055*Math.sin(a*3.0+.45)*bevel+.085*Math.cos(a*1.0)*bevel;
    return [lean+Math.cos(a)*radius,y+top,Math.sin(a)*radius*(.89+.083*Math.cos(a*3.0-.76))+.076*Math.sin(t*6.1)];
  });
}

export function woodGeometry(kind) {
  const hollow=kind==='tube',buttress=kind==='buttress',twig=kind==='twig',long=kind==='stem';
  const sides=twig?6:buttress?17:18,levels=twig?3:12;
  const result=rings(sides,levels,(a,t)=>{
    const knot=Math.exp(-((t-.44)**2)/.007)*(.48+.52*Math.cos(a-1.42))**3;
    const flare=buttress?(1-t)**3*(.38+.64*(.5+.5*Math.cos(a*4.0+.51))**3):0;
    const flute=.088*Math.sin(a*4.0+t*.92)+.065*Math.cos(a*7.0-t*1.72)+.031*Math.sin(a*11.0+t);
    let radius=(hollow ? 1-.17*t:long ? .98-.70*t:1-.49*t)*(1+flute)+.19*knot+flare;
    if(!hollow && (t===0||t===1))radius*=.96;
    const curl=(twig ? .18:long ? .44:.25)*Math.sin(t*Math.PI)*(Math.sin(t*5.0)+.20);
    const y=t-.5+.010*Math.cos(a*3.0+.88)*Math.abs(t*2-1)**5;
    return [Math.cos(a)*radius+curl,y,Math.sin(a)*radius+.20*Math.sin(t*3.9)*Math.sin(Math.PI*t)];
  });
  if(hollow)return result;
  // Close the occasional exposed tip without bright polygons at the branching joints.
  const ix=Array.from(result.index.array),last=levels*(sides+1);
  for(let i=1;i<sides-1;i++){ix.push(0,i,i+1,last,last+i+1,last+i);}
  result.setIndex(ix);
  return result;
}

export function crystalGeometry() {
  const face=6,profile=[[0,.37],[.06,.82],[.70,.96],[.82,.81],[1,.015]],xyz=[],uv=[];
  const sample=(j,i)=>{
    const [t,r]=profile[j],angle=i*TAU/face+.22,phase=Math.cos(angle*2.0+.32);
    return [Math.cos(angle)*r+.19*t,t-.5+phase*.025*Math.sin(Math.PI*t),Math.sin(angle)*r*(.87+.08*Math.sin(angle))-.13*t];
  };
  for(let j=0;j<profile.length-1;j++)for(let i=0;i<face;i++){
    const a=sample(j,i),b=sample(j,i+1),c=sample(j+1,i+1),d=sample(j+1,i);
    xyz.push(...a,...d,...c,...a,...c,...b);uv.push(0,0,0,1,1,1,0,0,1,1,1,0);
  }
  const shape=new THREE.BufferGeometry();
  shape.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  shape.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  shape.computeVertexNormals();return shape;
}

export function cactusGeometry(column) {
  return rings(48,18,(a,t)=>{
    const y=t*2-1;
    const cap=column ? Math.sqrt(Math.max(.003,1-Math.abs(y)**7.2)) : Math.sqrt(Math.max(.003,1-y*y));
    const radius=cap*(.94+.072*Math.cos((column?12:15)*a+.14*Math.sin(t*4.1)));
    return [Math.cos(a)*radius,y,Math.sin(a)*radius];
  });
}

// A heliconia bract is a pointed waxy boat, open on top and wrapped around its stalk.
export function bractGeometry() {
  const points=[],indices=[],uv=[];
  for(let i=0;i<=14;i++){
    const t=i/14,envelope=Math.sin(Math.PI*t)**.68;
    for(let j=0;j<=8;j++){
      const side=j/4-1,angle=side*1.72;
      points.push(.70*t,.26*t+.54*t**3+envelope*(1-Math.cos(angle))*.24,
        Math.sin(angle)*envelope*.26);
      uv.push(t,(side+1)*.5);
      if(i&&j){const k=i*9+j;indices.push(k-10,k-1,k-9,k-9,k-1,k);}
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);geometry.computeVertexNormals();return geometry;
}

// Three non-coplanar sprays produce a porous crown from any camera direction. Each cell has
// a distinct leaf silhouette and internal gaps in the RGBA image, including its shadow pass.
export function foliageSpray() {
  const positions=[],uv=[],indices=[];
  const branches=[[-.90,.82, .18,1.52, .31],[.92,.94,-.09,1.34,.66],[.12,1.35,.72,1.42,1.84],[-.12,.98,-.84,1.47,2.38]];
  for(const [x,y,z,span,yaw] of branches){
    const start=positions.length/3,dx=Math.cos(yaw)*span*.50,dz=Math.sin(yaw)*span*.50;
    for(let i=0;i<4;i++){
      const t=i/3,bend=Math.sin(Math.PI*t);
      for(const sign of [-1,1]){
        positions.push(x*t+dx*sign,y*t+.19*bend,z*t+dz*sign+.15*bend);
        uv.push(sign<0?0:1,t);
      }
      if(i){
        const k=start+i*2;
        indices.push(k-2,k-1,k,k,k-1,k+1);
      }
    }
  }
  const shape=new THREE.BufferGeometry();
  shape.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  shape.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  shape.setIndex(indices);shape.computeVertexNormals();return shape;
}
