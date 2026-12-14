// The terrarium's regular routes. Sites are chosen only when a resident needs
// another destination, and the same intent survives detours around furniture.
import * as THREE from '../../node_modules/three/build/three.module.js';

const {clamp}=THREE.MathUtils;
const ROOMS={
  leopardGecko:['cork','burrow'], jerboa:['burrow'], desertHairy:['sunShelf'],
  blondTarantula:['burrow'], redKnee:['burrow'], desertTortoise:['burrow'],
  rockScorpion:['sunShelf','mesa','talus'], pancakeTortoise:['sunShelf','talus'],
};
const FOOD={
  desertIguana:['pricklyPear','brittlebush'], starTortoise:['grama','pricklyPear','stoneplant'],
  desertLocust:['grama'], kangarooRat:['grama'], finch:['grama'],
};
const VISITS={
  helmetGecko:['sunShelf','ribCage'], chuckwalla:['talus','mesa'], spinyAgama:['talus','roadstone'],
  whiptail:['brushwood','brittlebush','ocotillo'], jackrabbit:['mesa','saguaro','brushwood'],
  kingSnake:['talus','sandArch'], gerbil:['burrow','sandNest'], desertTortoise:['clayBowl'],
  beardedDragon:['sunShelf'], redAgama:['mesa'], desertIguana:['sandArch'],
};
const TO_COVER=new Set(['rockScorpion','pancakeTortoise','chuckwalla']);
// Secondary daytime refuges are approached at their opening, never spawned inside solid rocks.
const DAY_ROOMS={
  leopardGecko:['sandArch','talus'], desertHairy:['burrow','talus'], barkScorpion:['cork','talus'],
  rockScorpion:['sandArch','burrow'], sandBoa:['sandArch','burrow','cork'],
  jerboa:['sandArch'], kangarooRat:['burrow','cork'], gerbil:['burrow','cork'],
  redKnee:['cork','sandArch'], blondTarantula:['cork','sandArch'],
};
const HUNTERS=new Set(['leopardGecko','knobtail','spinyAgama','kingSnake']);
const distance=(a,p)=>Math.hypot(a.x-p.x,a.z-p.z);

export function desertLife({actors,ecology,decorations,visibleWidth,inBounds,feedingEdge,floorAt,frighten}) {
  const plants=[];
  ecology?.plants.nearby(0,0,50,p=>{
    if(p.species && Math.abs(p.x)<visibleWidth(p.z)*.89 && p.z<6 && p.z> -14) plants.push(p);
  });

  function nearest(a,names,last) {
    let best,score=30;
    function inspect(p,name,node) {
      if(!names.includes(name)) return;
      const d=distance(a,p)+(last===name?8:0);
      if(d<score) { score=d; best={p,name,node}; }
    }
    for(const n of decorations) inspect(n.position,n.name,n);
    for(const p of plants) inspect(p,p.species);
    return best;
  }
  function field(nest) {
    let best,score=14;
    for(const p of plants) {
      if(p.species!=='grama') continue;
      const d=distance(nest.position,p);
      if(d>2.6 && d<score) { score=d; best=p; }
    }
    return best;
  }
  function hunt(a,id,clock,day) {
    if(!HUNTERS.has(id) || (id==='leopardGecko' || id==='knobtail') && day>.48 || clock<(a.desertHuntAt ?? 0)) return false;
    a.desertHuntAt=clock+2;
    let prey,score=10;
    for(const b of actors) {
      if(!b.visible || b.flies || b.onSupport || a===b) continue;
      if(id==='kingSnake' ? !['snake','viper'].includes(b.info.form) || b.info.id===id :
        id==='spinyAgama' ? b.info.id!=='harvesterAnt' : b.info.group!=='insects') continue;
      const d=distance(a,b);
      if(d<score) { prey=b; score=d; }
    }
    if(!prey) return false;
    const reach=id==='kingSnake'?a.halfX+prey.halfX+.6:a.front+.18;
    const yaw=Math.atan2(a.z-prey.z,a.x-prey.x);
    const goal=inBounds(a,prey.x+reach*Math.cos(yaw),prey.z+reach*Math.sin(yaw));
    a.quarry=prey; a.goalX=goal.x; a.goalZ=goal.y; a.intent='track';
    a.thinkAt=clock+3+score/a.gait[0]; a.desertHuntAt=clock+8;
    a.gesturePending={name:id==='knobtail'?'knob':id==='leopardGecko'?'wag':'look',free:true};
    return true;
  }
  function destination(a,clock,day) {
    if(a.onSupport || a.afraid || a.flies || !a.cargo && (a.rest || clock<(a.desertAt ?? 0))) return false;
    const id=a.info.id;
    if(dew(a,clock,day) || hunt(a,id,clock,day)) return true;
    const sleep=id==='pancakeTortoise' ? day<.32 : id==='desertTortoise' ? day<.27 || day>.87 : day>.56;
    let place,action;
    const loaded=a.cargo;
    if(loaded) {
      place=nearest(a,[id==='finch'?'sandNest':'burrow']);
      if(place) action='deliver';
    }
    if(!place && ROOMS[id] && sleep && (id!=='desertTortoise' || a.lastDesert!=='burrow')) {
      place=nearest(a,ROOMS[id],a.lastDesert);
      if(place) action=TO_COVER.has(id)?'crevice':'den';
    }
    if(!place && day>.56 && DAY_ROOMS[id] && !loaded && clock>=(a.shelterUntil ?? 0)) {
      place=nearest(a,DAY_ROOMS[id],a.lastDesert);
      if(place) action='shelter';
    }
    if(!place && FOOD[id] && !loaded && (id!=='desertIguana' || a.index%2===0 || a.lastDesert==='sandArch')) {
      place=nearest(a,FOOD[id],a.lastDesert);
      if(place) action=id==='kangarooRat'||id==='finch'?'collect':'crop';
    }
    if(!place && (VISITS[id] || id==='finch') && (id!=='jackrabbit' || day>.45)) {
      place=nearest(a,VISITS[id] ?? ['clayBowl'],a.lastDesert);
      if(place) action=place.name==='clayBowl'?'drink':id==='jackrabbit'?'shade':id==='helmetGecko'?'camouflage':
        id==='chuckwalla'?'crevice':id==='whiptail'||id==='gerbil'?'dig':id==='kingSnake'?'passage':'bask';
    }
    if(!place) return false;
    const {p,node}=place;
    const yaw=action==='shade'?Math.PI*.78:Math.atan2(a.z-p.z,a.x-p.x);
    const reach=a.front+(place.name==='pricklyPear'?.68:.14);
    const goal=node?feedingEdge(a,node,yaw):inBounds(a,p.x+reach*Math.cos(yaw),p.z+reach*Math.sin(yaw));
    if(!goal) return false;
    a.goalX=goal.x; a.goalZ=goal.y;
    a.thinkAt=clock+6+2*Math.hypot(a.x-goal.x,a.z-goal.y)/a.gait[0];
    a.desertAt=clock+8+a.phase; a.intent='desert';
    a.visit={x:goal.x,z:goal.y,intent:a.intent,until:a.thinkAt,place,action};
    return true;
  }
  function arrive(a,clock) {
    const {action,place}=a.visit, id=a.info.id;
    a.lastDesert=place.name; a.desertAction=action;
    if(action==='shelter') a.shelterUntil=clock+32;
    a.rest=action==='den'||action==='shelter'?7.5:action==='passage'?.2:3.6;
    if(action==='collect') {
      a.cargo=place.name; a.desertAt=clock+1;
    } else if(action==='deliver') a.cargo=null;
    if(action==='crop') a.grazingUntil=clock+a.rest;
    if(action==='den') a.refuge=place.node;
    if(action==='passage' && place.name==='sandArch') {
      const {node,p}=place;
      const dx=Math.sin(node.rotation.y),dz=Math.cos(node.rotation.y);
      const side=(a.x-p.x)*dx+(a.z-p.z)*dz>0 ? -1 : 1;
      const goal=inBounds(a,p.x+side*dx*node.scale.x,p.z+side*dz*node.scale.x);
      a.crossing={x:goal.x,z:goal.y,until:clock+8};
    }
    const gesture=action==='drink'?'drink':action==='crevice'?'wedge':
      action==='dig'||id==='desertHairy'?'dig':action==='camouflage'?'breathe':action==='shade'?'listen':
      action==='collect'||action==='crop'?'tap':id==='kangarooRat'?'roll':id==='redAgama'?'bob':null;
    if(gesture) a.gesturePending={name:gesture,free:true};
  }
  // A short round trip from the ground to a branch, a bloom or a stone.
  // Reuse the beetle's smooth flight arc. Each landing reserves its own point.
  function flight(a,clock,day) {
    const id=a.info.id, bird=id==='finch' || id==='wheatear';
    if(!bird && id!=='jewelBeetle' || a.rest || a.jumpPhase<1 || a.onSupport || a.cargo ||
      clock<(a.sortieAt ?? 3+a.phase)) return false;
    a.sortieAt=clock+4;
    const bowl=bird && day>.45 && clock>=(a.bathAt ?? 0) && nearest(a,['clayBowl']);
    const site=bowl && distance(a,bowl.p)<=12 && !actors.some(b=>b.buzz?.pad?.dish===bowl.node) ? bowl :
      nearest(a,id==='wheatear'?['mesa','roadstone']:bird?
      ['brushwood','ocotillo','saguaro','yucca','cholla']:['brittlebush','brushwood'],a.lastFlight);
    if(!site || distance(a,site.p)>12) return false;
    const {node,name}=site;
    let p=site.p.bloom ?? site.p;
    if(name==='clayBowl') {
      // The water disc is centred 0.255 model units above the dish's origin.
      const center=node.localToWorld(new THREE.Vector3(0,.255,0));
      p={x:center.x,z:center.z,top:center.y,center,dish:node};
    } else if(node) {
      // Sample the highest solid point along the user's actual model.
      node.updateWorldMatrix(true,true);
      const box=new THREE.Box3().setFromObject(node);
      const ray=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0));
      let highest;
      for(let i=0;i<25;i++) {
        ray.ray.origin.set(node.position.x+((i%5)-2)*node.scale.x*.24,box.max.y+.3,
          node.position.z+(Math.floor(i/5)-2)*node.scale.z*.24);
        const hit=ray.intersectObject(node,true)[0];
        if(hit && (!highest || hit.point.y>highest.y)) highest=hit.point;
      }
      if(!highest) return false;
      p={x:highest.x,z:highest.z,top:highest.y};
    }
    if(actors.some(b=>b.buzz?.pad && Math.hypot(p.x-b.buzz.x1,p.z-b.buzz.z1)<.45)) return false;
    const span=distance(a,p);
    a.lastFlight=name;
    if(p.dish) a.bathAt=clock+45;
    a.buzz={pad:p,x0:a.x,z0:a.z,b0:a.y,x1:p.x,z1:p.z,b1:p.top-a.sole,u:0,time:1.05+span*.43,
      yaw:Math.atan2(a.z-p.z,p.x-a.x),height:.45+span*.12,pitch0:a.pitch};
    if(!bird) a.gesturePending={name:'elytra',free:true};
    a.sortieAt=clock+15+a.phase;
    return true;
  }
  function swoop(a,f) {
    if(a.info.id!=='wheatear' || f.pad.dish) return;
    let insect,score=7;
    for(const b of actors) {
      if(!b.visible || b.info.group!=='insects' || b.flies || b.onSupport) continue;
      const d=distance(a,b);
      if(d<score) { insect=b; score=d; }
    }
    if(!insect) return;
    const reach=(a.front+.28)/Math.max(score,.01);
    f.x0=insect.x+(a.x-insect.x)*reach; f.z0=insect.z+(a.z-insect.z)*reach;
    f.b0=floorAt(f.x0,f.z0)-a.sole;
    f.yaw=Math.atan2(f.z0-a.z,a.x-f.x0);
    f.time=.75+score*.35; a.lastCatch=insect.info.id; frighten(insect,.45);
  }
  function dew(a,clock,day) {
    if(a.info.id!=='duneBeetle' || day<.16 || day>.65 || clock<(a.dewAt ?? 0)) return false;
    a.dewAt=clock+15;
    let high=-Infinity;
    for(let i=0;i<24;i++) {
      const angle=i*2.4,r=1.1+i*.12;
      const p=inBounds(a,a.x+Math.cos(angle)*r,a.z+Math.sin(angle)*r);
      const h=floorAt(p.x,p.y);
      if(h>high) { high=h; a.goalX=p.x; a.goalZ=p.y; }
    }
    a.intent='dew'; a.thinkAt=clock+12;
    a.visit={x:a.goalX,z:a.goalZ,intent:'dew',until:a.thinkAt};
    return true;
  }
  function step(a,clock,day,dt) {
    const id=a.info.id;
    if(!a.visible) return;
    if(a.buzz?.pad?.dish && a.buzz.u===1) {
      const pulse=Math.sin(Math.PI*clamp(a.rest/3,0,1));
      a.pitch=-.22*pulse*(1+Math.sin(7*clock));
      a.roll=.19*pulse*Math.sin(13*clock);
      a.fold=1-.55*pulse;
      a.beat+=a.wingRate*dt;
      a.thirst=0;
    }
    if(a.intent==='track' && a.quarry) {
      const prey=a.quarry;
      if(!prey.visible || clock>a.thinkAt) a.quarry=null;
      else if(id!=='kingSnake' && distance(a,prey)<a.front+.7) {
        a.lastCatch=prey.info.id;
        a.gesturePending={name:'tap',free:true};
        frighten(prey,.5); a.quarry=null;
      }
    }
    if(id==='hornedViper' && a.burying) a.roll+=.15*Math.sin(clock*31)*Math.sin(Math.PI*a.buried);
    if(id==='knobtail' && day>.6 && a.rest>0 && a.buried) a.pitch=clamp(a.pitch+.015*a.buried,-.3,.28);
    if(id==='zebraTail' && a.dashing && a.velocity<a.gait[0]*.5) {
      a.dashing=false; a.gesturePending={name:'wag',free:true};
    }
    if(id==='zebraTail' && a.velocity>a.gait[0]*1.18) a.dashing=true;
  }
  return {destination,arrive,step,field,flight,swoop,nearest,rooms:ROOMS};
}

// One fine mat on the local ground at the occupied burrow. Follow the
// furniture transform without adding a mesh to the collision geometry.
export function burrowSilk(scene,resources,actors) {
  const spider=actors.find(a=>a.silkDen);
  if(!spider) return null;
  const vertices=[];
  for(let i=0;i<42;i++) {
    const r=.18+.24*(i%7)/6, phi=i*2.4;
    for(const angle of [phi,phi+2.25]) vertices.push(r*Math.cos(angle),.045+.004*(i%3),.38+.75*r*Math.sin(angle));
  }
  const strands=resources.keep(new THREE.BufferGeometry());
  strands.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  const web=new THREE.LineSegments(strands,resources.keep(new THREE.LineBasicMaterial({
    color:0xffeed9,transparent:true,opacity:.46,depthWrite:false,
  })));
  web.matrixAutoUpdate=false;
  scene.add(web);
  return ()=>{
    const node=spider.silkDen;
    web.visible=Boolean(node.parent);
    if(web.visible) { web.matrix.copy(node.matrixWorld); web.matrixWorldNeedsUpdate=true; }
  };
}
