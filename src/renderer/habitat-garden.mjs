import * as THREE from '../../node_modules/three/build/three.module.js';

// A complete stem is instanced as one mesh, including each leaf's folded midrib.
export function stemGeometry(form) {
  const pos=[], uv=[], colors=[], faces=[];
  function vertex(x,y,z,u,v,light) {
    pos.push(x,y,z); uv.push(u,v); colors.push(light*.92,light,light*.80);
  }
  const winding=form==='ribbon', paired=form==='pairedStem', curled=form==='crozier';
  const tiers=winding?17:curled?13:paired?8:11;
  function spine(t) {
    if(curled && t>.67) {
      const turn=(t-.67)*14, r=.14*(1-(t-.67)*1.6);
      return [.073+r*(1-Math.cos(turn)),.67+r*Math.sin(turn),.04*t];
    }
    return [.12*t*t+.029*Math.sin(5*t),t,.045*t*t];
  }
  let previous=0;
  for(let i=0;i<=tiers;i++) {
    const t=i/tiers,[x,y,z]=spine(t), yaw=winding?t*5.3:0;
    const w=winding?.093*Math.sin(Math.PI*t)**.66+.004:.008+(1-t)*.007;
    const dx=Math.cos(yaw)*w,dz=Math.sin(yaw)*w,k=pos.length/3;
    vertex(x-dx,y,z+dz,0,t,.69); vertex(x,y,z+.23*w,.5,t,.97); vertex(x+dx,y,z-dz,1,t,.79);
    if(i) faces.push(previous,k,previous+1,previous+1,k,k+1,previous+1,k+1,previous+2,previous+2,k+1,k+2);
    previous=k;
    if(winding || i===0 || (curled && t>.64)) continue;
    const leaves=paired || curled?2:6;
    for(let j=0;j<leaves;j++) {
      const a=i*(curled?.03:paired?1.57:.77)+j*2*Math.PI/leaves;
      const length=(paired?.26:curled?.32:.22)*(.22+.78*Math.sin(t**.66*Math.PI));
      const breadth=length*(paired?.35:curled?.13:.10), s=Math.sin(a), c=Math.cos(a);
      const n=pos.length/3, forward=length*.51;
      vertex(x,y,z,.5,0,.52);
      vertex(x+c*forward-s*breadth,y+length*.21,z+s*forward+c*breadth,0,.48,.78);
      vertex(x+c*forward,y+length*.29,z+s*forward,.5,.5,.98);
      vertex(x+c*forward+s*breadth,y+length*.21,z+s*forward-c*breadth,1,.48,.76);
      vertex(x+c*length,y+length*(paired?.48:.35),z+s*length,.5,1,1.03);
      faces.push(n,n+2,n+1,n,n+3,n+2,n+1,n+2,n+4,n+2,n+3,n+4);
    }
  }
  const mesh=new THREE.BufferGeometry();
  mesh.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  mesh.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  mesh.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  mesh.setIndex(faces); mesh.computeVertexNormals();
  return mesh;
}

const plantings={
  aquarium:['ribbon','whorl','pairedStem','ribbon'],
  paludarium:['whorl','pairedStem','ribbon','heart'],
  terrarium:['crozier','pairedStem','fern','heart'],
  vivarium:['pairedStem','crozier','heart','fan'],
  rainforest:['fan','pairedStem','crozier','heart'],
  alien:['whorl','fan','ribbon','pairedStem'],
};
const foliage={
  aquarium:['#4c8444','#64973c','#9c6545','#81a64c'], paludarium:['#61904c','#a26a43','#809c41','#37683d'],
  terrarium:['#8caf49','#53804b','#709c43','#426e3c'], vivarium:['#6d9557','#91ad4c','#45754a','#679644'],
  rainforest:['#40784e','#7c9e55','#638d40','#397450'], alien:['#64ada4','#a078ae','#748cb0','#9c716b'],
};

// Stagger each independent depth band across the full width, including the center.
function beds(count, range, width, random, place) {
  for(let i=0;i<count;i++) {
    const row=i%3, columns=Math.ceil((count-row)/3);
    const z=range[0]+(row+.08+.84*random())/3*(range[1]-range[0]);
    const x=((Math.floor(i/3)+.12+.76*random())/columns*2-1)*width(z);
    place(x,z,row,i);
  }
}

export function growGarden(b,settings,width,floor,random,waterline,selectedPlant) {
  const id=settings.environment, botanical=settings.plantsOnly, tank=id==='terrarium', pool=id==='paludarium';
  const aquatic=pool || id==='aquarium', alien=id==='alien';
  const plants=botanical?settings.botanicalPlants:settings.plants;
  const rocks=botanical?settings.botanicalRocks:tank?settings.rocks:0;
  const detail=settings.quality==='eco'?.65:settings.quality==='high'?1.12:1;
  const range=pool?[-.65,7.6]:[-17,7.8], scale=Math.max(.55,Math.min(1.55,width(0)/19));
  const plots=Math.ceil(plants*detail*scale*(botanical?.73:tank?.8:.27));
  const mixed=!settings.plant || settings.plant==='mixed';
  beds(plots,range,width,random,(x,z,row,i)=>{
    const y=floor(x,z), type=i%4, shape=plantings[id][type];
    const headroom=aquatic?Math.max(.09,waterline-y-.25):Infinity;
    const tall=botanical || tank ? [7.6,4.0,1.23][row] : [2.4,1.6,.9][row];
    const h=Math.min(headroom,tall*(.48+.65*random()));
    b.at(x,y-.025,z,1,random()*6.28);
    if(tank) {
      const r=(.8+random())*(row===0?1.9:1);
      b.piece('moss','moss',i%3?'#718c3d':'#94ad50',0,.015,0,r,.63+.45*r,r*.83,.04,random());
    }
    if(!mixed && selectedPlant) {
      selectedPlant(x,y,z,Math.min(h,3.8)*.70,random);
      return;
    }
    b.bend(aquatic?.13:.065);
    for(let j=0;j<4;j++) {
      const a=j*2.4+random()*.42,leaf=h*(.66+.33*random()), r=Math.min(.57,leaf*.16);
      b.piece(shape,'leaf',foliage[id][type],Math.cos(a)*r,.01,Math.sin(a)*r,
        leaf*(shape==='heart'?.79:.90),leaf,leaf,.12+.18*j,a,.12*(random()-.5));
    }
  });
  beds(Math.ceil(rocks*.48*detail*scale),range,width,random,(x,z,row,i)=>{
    const r=(.26+random()**1.4*1.52)*(1.13-row*.17);
    b.at(x,floor(x,z),z,r,random()*6.28);
    b.piece(['stone','slate','chip'][i%3],'stone',alien?'#816d85':aquatic?'#51594e':'#636955',0,0,0,1.35,.43+random()*.51,1.08,.14,random(),.22*(random()-.5));
  });
  if(!botanical) return;
  beds(settings.botanicalObjects,range,width,random,(x,z,row,i)=>{
    const radius=.56+random()*.69;
    b.at(x,floor(x,z)-.06,z,radius,random()*6.28);
    const wood=alien?'#655875':'#62513b';
    if(i%3===0) {
      b.line([-.96,.17,0],[.94,.45,.22],.22,wood,'wood','tube');
      b.line([-.25,.27,.11],[.32,.93,-.21],.09,wood);
    } else {
      const h=i%3===1?.83:1.75;
      b.line([-.18,0,0],[.05,h,.08],.21,wood,'wood','limb');
      for(let j=0;j<3;j++) {
        const a=j*2.1,dx=Math.sin(a),dz=Math.cos(a),end=[dx*.7,h*.52,dz*.56];
        b.line([0,h*.84,0],end,.083,wood);
        b.line(end,[dx*1.28,i%3===1?.01:h*.71,dz*.80],.049,wood);
      }
    }
  });
}
