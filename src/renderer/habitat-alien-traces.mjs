// A single instanced quad batch for transient alien tracks, vapour and light.
// All ages are simulation seconds. No setTimeout, scene nodes or lights per puff.
import * as THREE from '../../node_modules/three/build/three.module.js';

const effects={
  prismStrider:'prism', sulphurGrazer:'steam', saltSpire:'salt', pulseHopper:'ring',
  pollenHopper:'pollen', plasmaHopper:'plasma', auroraPetal:'aurora',
  cinderRibbon:'spark', acidStalker:'acid',
};
// shape: soft disc, expanding circle, rainbow, streak. Ground marks lie flat.
const styles={
  prism:[.35,1.12,2,true,0xc0eaff], steam:[1.35,.39,0,false,0xd3efe7],
  salt:[.73,.065,0,false,0xffefd7], ring:[.85,1.9,1,true,0x44fff8],
  pollen:[1.3,.14,0,false,0xffc644], plasma:[.5,.23,0,false,0xff65da],
  aurora:[1.25,.4,3,false,0x64ffdc], spark:[.48,.105,0,false,0xff7226],
  acid:[3.5,.41,0,true,0x99ec38], smoke:[1.65,.21,0,false,0xbbfc93],
};

export function alienTraces(scene,resources,actors,quality,floorAt) {
  const sources=actors.filter(a=>effects[a.info.id]);
  if(!sources.length) return null;
  const capacity=quality==='eco'?144:quality==='high'?480:288;
  const slots=Array.from({length:capacity},()=>({end:-1}));
  const colors=Object.fromEntries(Object.entries(styles).map(([name,s])=>[name,new THREE.Color(s[4])]));
  const geometry=resources.keep(new THREE.PlaneGeometry(1,1));
  const state=new THREE.InstancedBufferAttribute(new Float32Array(2*capacity),2).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('effectState',state);
  const material=resources.keep(new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
    vertexShader:`
      attribute vec2 effectState;
      varying vec2 coord, fx;
      varying vec3 tint;
      void main() {
        coord=uv*2.-1.; fx=effectState; tint=instanceColor;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 coord, fx;
      varying vec3 tint;
      void main() {
        float age=fx.x, r=length(coord);
        vec3 col=tint;
        float alpha=1.-smoothstep(.0,1.,r);
        if(fx.y==1.) alpha=1.-smoothstep(.02,.14,abs(r-.82));
        if(fx.y==2.) col=.52+.48*cos(5.*coord.x+vec3(0.,2.,4.));
        if(fx.y==3.) col=mix(col,vec3(.39,.14,1.),smoothstep(-.4,.7,coord.y));
        gl_FragColor=vec4(col*1.35,alpha*(1.-age)*.86);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  const mesh=new THREE.InstancedMesh(geometry,material,capacity);
  mesh.name='Alien tracks and glows';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled=false; mesh.visible=false; mesh.renderOrder=2;
  scene.add(mesh);
  const pose=new THREE.Object3D();
  let head=0;
  function emit(time,name,x,y,z,size,drift=0,rise=0) {
    const slot=slots[head];
    head=(head+1)%capacity;
    const [life,width,shape,flat]=styles[name];
    Object.assign(slot,{end:time+life,x,y,z,life,shape,flat,size:size*width,drift,rise,color:colors[name]});
  }
  function trail(a,time) {
    if(!a.visible || a.onSupport) return;
    const kind=effects[a.info.id], airborne=a.jumpPhase<1;
    const landing=a.wasAirborne && !airborne;
    a.wasAirborne=airborne;
    if(time<(a.nextTrace ?? 0) && !landing) return;
    const {x,y,z}=a.renderPosition, s=a.scale;
    const ground=floorAt(x,z)+.035;
    const phase=time*13+a.phase;
    let interval=.075;
    if(kind==='ring' || kind==='pollen') {
      if(!landing) return;
      if(kind==='ring') emit(time,kind,x,ground,z,s);
      else for(let j=0;j<12;j++) {
        const theta=phase+j*2.4;
        emit(time,kind,x,ground,z+s*.23*Math.sin(theta),s,.67*Math.cos(theta),.25+.15*(j%4));
      }
    } else if(kind==='plasma' || kind==='aurora') {
      if(kind==='plasma'?!airborne:a.velocity<.1) return;
      emit(time,kind,x-a.cos*s*.45,y+s*.42,z+a.sin*s*.45,s,0,kind==='aurora'?.33:0);
      interval=.05;
    } else if(kind==='steam') {
      for(const side of [-1,1]) emit(time,kind,x+side*a.sin*s*.25,y+s*.46,z+side*a.cos*s*.25,s,.16*side,.62);
      interval=.29;
    } else if(kind==='prism') {
      const p=a.nearSource;
      if(!p || p.z>z+.3 || a.proximity<.05 || a.velocity<.04) return;
      emit(time,kind,x+(x-p.x)*.26,ground,z+.38,s*Math.sqrt(a.proximity));
    } else if(kind==='salt') {
      if(Math.abs(a.turnRate)<.6) return;
      emit(time,kind,x,y+.9*s,z,s,.39*Math.cos(phase),-.9*s);
    } else {
      if(a.velocity<.07) return;
      if(kind==='acid') {
        emit(time,kind,x,ground,z,s);
        emit(time,'smoke',x,ground,z,s,.08,.51);
        interval=.58;
      } else {
        emit(time,kind,x,ground,z,s,.23*Math.cos(phase),.15+.28*Math.abs(Math.sin(phase)));
        interval=.14;
      }
    }
    a.traceEffect=kind; a.nextTrace=time+interval;
  }
  return time=>{
    for(const a of sources) trail(a,time);
    let count=0;
    for(const slot of slots) {
      if(time>=slot.end) continue;
      const age=1-(slot.end-time)/slot.life;
      const span=slot.size*(slot.shape===1?.15+age:1+.45*age);
      pose.position.set(slot.x+slot.drift*age,slot.y+slot.rise*age,slot.z);
      pose.rotation.x=slot.flat?-Math.PI*.5:0;
      pose.scale.set(span,slot.shape===3?span*1.75:span,1); pose.updateMatrix();
      mesh.setMatrixAt(count,pose.matrix); mesh.setColorAt(count,slot.color);
      state.setXY(count++,age,slot.shape);
    }
    mesh.count=count; mesh.visible=count>0;
    if(count) mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=state.needsUpdate=true;
  };
}
