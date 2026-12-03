import * as THREE from '../../node_modules/three/build/three.module.js';
import { makeHabitatAnimalGeometry } from './habitat-animal-geometry.mjs';
import { shadeAnimalSurface } from './habitat-animal-surface.mjs';
import { bodyFootprint, habitatLocomotion } from './habitat-locomotion.mjs';

function animalMaterial(resources) {
  const night={value:0};
  const material=resources.keep(new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,
    roughness:.74,metalness:.035}));
  material.onBeforeCompile=(shader)=>{
    shader.uniforms.habitatGlow=night;
    shader.vertexShader=shader.vertexShader.replace('#include <common>', /* glsl */`
      #include <common>
      attribute vec4 habitatJoint;
      attribute vec2 habitatDetail;
      attribute vec2 habitatBeat;
      attribute vec3 habitatKnee;
      varying float animalGlowMask;
      mat2 habitatTurn(float a) { return mat2(cos(a),sin(a),-sin(a),cos(a)); }
      vec3 poseAnimal(vec3 p, vec3 origin, bool normalOnly) {
        float kind=habitatJoint.x;
        float beat=habitatBeat.x;
        float gait=habitatBeat.y;
        float phase=habitatDetail.x;
        vec3 q=p-origin;
        if(kind==1. || kind==7.) {
          float stride=beat+phase;
          if(kind==7.) {
            vec3 knee=normalOnly ? vec3(0.) : habitatKnee-origin;
            q.xy=knee.xy+habitatTurn(-.48*smoothstep(-.16,.93,cos(stride))*gait)*(q.xy-knee.xy);
          }
          q.xy=habitatTurn(sin(stride)*gait*.35)*q.xy;
          if (!normalOnly) {
            float ankle=1.-smoothstep(.07,.22,position.y);
            float lift=.065*smoothstep(.04,.93,cos(stride))*gait;
            q.y=max(q.y,ankle*lift+.008-origin.y);
          }
        } else if(kind==2.) {
          // The wingtip lags the shoulder and cups on the recovery stroke.
          float outer=smoothstep(.16,.88,abs(position.z-habitatJoint.w));
          float stroke=phase*(.13+.85*sin(beat-outer*.52)-.13*outer*cos(beat));
          q.zy=habitatTurn(stroke)*q.zy;
        } else if(kind==3.) {
          float distal=smoothstep(.01,.63,abs(position.x-habitatJoint.y));
          q.xz=habitatTurn(.27*distal*sin(beat*.66-distal*.62)*gait)*q.xz;
        } else if(kind==4.) {
          float amplitude=(.025+.075*(1.-smoothstep(-1.1,.98,position.x)))*gait;
          float wave=beat+4.35*position.x;
          if(normalOnly) q.x-=amplitude*4.35*cos(wave)*q.z;
          else q.z+=amplitude*sin(wave);
        } else if(kind==5.) {
          q.yz=habitatTurn(.16*sin(beat*.81+phase))*q.yz;
        } else if(kind==6.) {
          q.xz=habitatTurn(.39*sin(beat+phase))*q.xz;
        }
        return q+origin;
      }
    `).replace('#include <beginnormal_vertex>', /* glsl */`
      #include <beginnormal_vertex>
      objectNormal=poseAnimal(objectNormal,vec3(0.),true);
    `).replace('#include <begin_vertex>', /* glsl */`
      #include <begin_vertex>
      transformed=poseAnimal(transformed,habitatJoint.yzw,false);
      animalGlowMask=habitatDetail.y*(.90+.10*sin(habitatBeat.x*.42+position.x*2.7));
    `);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>', /* glsl */`
      #include <common>
      uniform float habitatGlow;
      varying float animalGlowMask;
    `).replace('#include <emissivemap_fragment>', /* glsl */`
      #include <emissivemap_fragment>
      vec3 luminousPigment=mix(vec3(.25,.79,.64),sqrt(max(diffuseColor.rgb,vec3(0.))),.72);
      totalEmissiveRadiance+=luminousPigment*animalGlowMask*habitatGlow*2.3;
    `);
    shadeAnimalSurface(shader);
  };
  return {material,night};
}

function contactShadows(scene,resources,actors) {
  const grounded=actors.filter(actor=>!actor.flies && actor.movement!=='swim');
  if(!grounded.length) return null;
  const quad=resources.keep(new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2));
  const material=resources.keep(new THREE.MeshBasicMaterial({color:'#272026',transparent:true,opacity:.32,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));
  material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 shadowUv;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nshadowUv=uv*2.-1.;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 shadowUv;')
      .replace('#include <alphamap_fragment>','#include <alphamap_fragment>\ndiffuseColor.a*=pow(max(0.,1.-dot(shadowUv,shadowUv)),2.);');
  };
  const shadows=new THREE.InstancedMesh(quad,material,grounded.length);
  shadows.name='Ground contact shadows'; shadows.frustumCulled=false;
  shadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  grounded.forEach((actor,i)=>{actor.shadowSlot=i;});
  scene.add(shadows);
  return shadows;
}

export function makeHabitatFauna({scene,resources,habitat,species=globalThis.LastraHabitatFauna?.SPECIES[habitat],
  stock,width,visibleWidth=(z)=>width*THREE.MathUtils.clamp((17.5-z)/17.5,.57,1.65),floorAt,random,
  quality='balanced',channelZ,waterLevel=.38,decorations=[],staticObstacles=[]}) {
  const {material,night}=animalMaterial(resources);
  const actors=[],batches=[],pose=new THREE.Object3D();
  const movement=habitatLocomotion({actors,random,width,visibleWidth,habitat,channelZ,waterLevel,floorAt,decorations,staticObstacles});
  const total=Object.values(stock).reduce((sum,n)=>sum+(Number.isInteger(n) && n>0?n:0),0);
  // Stratify the initial population across the panorama; species still share the full territory.
  const territories=Array.from({length:total},(_,i)=>(i+.12+random()*.76)/total);
  for(let i=territories.length-1;i>0;i--) {
    const j=Math.floor(random()*(i+1));
    [territories[i],territories[j]]=[territories[j],territories[i]];
  }
  for(const [id,count] of Object.entries(stock)) {
    const info=species?.[id];
    if(!info || !Number.isInteger(count) || count<=0) continue;
    const n=Math.min(count,info.max), geometry=makeHabitatAnimalGeometry(resources,info,quality);
    const shape=bodyFootprint(geometry);
    const beats=new THREE.InstancedBufferAttribute(new Float32Array(n*2),2);
    beats.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('habitatBeat',beats);
    const mesh=new THREE.InstancedMesh(geometry,material,n);
    mesh.name=info.label;
    mesh.receiveShadow=true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled=false;
    scene.add(mesh); batches.push({mesh,beats});
    for(let i=0;i<n;i++) {
      const z=THREE.MathUtils.lerp(-8.3,6.0,random());
      const x=(territories[actors.length]*2-1)*visibleWidth(z)*.89;
      const bank=random()<.51?1:-1, heading=random()*Math.PI*2, scale=info.size*(.90+.18*random());
      movement.start({mesh,beats,index:i,info,movement:info.movement,x,z,bank,heading,scale},shape);
    }
  }
  const shadows=contactShadows(scene,resources,actors);
  const {lerp,clamp}=THREE.MathUtils;

  function update(_time,delta,day,glow) {
    night.value=glow;
    const blend=movement.update(delta,day);
    // A convex quadratic spline reconstructs continuous velocity at any render rate.
    // It stays inside the last three accepted positions, including a complete stop.
    const w0=.5*(1-blend)**2,w2=.5*blend*blend,w1=1-w0-w2;
    for(const a of actors) {
      const x=w0*a.olderX+w1*a.oldX+w2*a.x,z=w0*a.olderZ+w1*a.oldZ+w2*a.z;
      const yaw=lerp(a.oldYaw,a.heading,blend),pitch=lerp(a.oldPitch,a.pitch,blend);
      pose.position.set(x,w0*a.olderY+w1*a.oldY+w2*a.y,z);
      pose.rotation.set(lerp(a.oldRoll,a.roll,blend),yaw,pitch,'YXZ');
      pose.scale.setScalar(a.visible?a.scale:0); pose.updateMatrix();
      a.mesh.setMatrixAt(a.index,pose.matrix);
      a.beats.setXY(a.index,lerp(a.oldBeat,a.beat,blend),lerp(a.oldAmplitude,a.amplitude,blend));
      if(a.shadowSlot!==undefined) {
        const floor=lerp(a.oldFloor,a.floor,blend);
        const across=floorAt(x+Math.sin(yaw)*.27,z+Math.cos(yaw)*.27);
        pose.position.y=floor+.031;
        pose.rotation.set(clamp(-Math.atan2(across-floor,.27),-.52,.52),yaw,pitch,'YXZ');
        const size=a.visible?a.scale:0;
        pose.scale.set(size*1.52,1,size*.87); pose.updateMatrix();
        shadows.setMatrixAt(a.shadowSlot,pose.matrix);
      }
    }
    for(const {mesh,beats} of batches) { mesh.instanceMatrix.needsUpdate=true; beats.needsUpdate=true; }
    if(shadows) shadows.instanceMatrix.needsUpdate=true;
  }
  update(0,0,1,0);
  return {update,isAttracted:movement.isAttracted,attract:movement.attract};
}
