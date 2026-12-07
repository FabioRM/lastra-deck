import * as THREE from '../../node_modules/three/build/three.module.js';
import { makeHabitatAnimalGeometry } from './habitat-animal-geometry.mjs';
import { shadeAnimalSurface } from './habitat-animal-surface.mjs';
import { bodyFootprint, habitatBack, habitatLocomotion } from './habitat-locomotion.mjs';
import { furnitureSupports, habitatSupports } from './habitat-supports.mjs';
import { makeContactShadows } from './habitat-contact-shadows.mjs';
import { fannedFold, GESTURE_GLSL, GESTURE_KINDS, stepGesture } from './habitat-gestures.mjs';
import { makeHabitatTraces } from './habitat-traces.mjs';
import { makeHabitatWebs } from './habitat-webs.mjs';

const animationStyles={crab:1,turtle:2,newt:3,fish:4,catfish:4,shrimp:5,orb:6,petal:7,hummingbird:8,firefly:10};

// Night rim colour: a faint biofluorescence that lets every resident read in the dark.
const NIGHT_RIM={terrarium:'#9fd7a8',vivarium:'#8ff0c0',paludarium:'#86e3e6',alien:'#c49bff',rainforest:'#93f2ae'};

function animalMaterial(resources, habitat) {
  const night={value:0}, clock={value:0}, textured={value:1}, rim={value:new THREE.Color(NIGHT_RIM[habitat] ?? '#9fe3d0')};
  // 1 with vivid glow: a neon outline and glowing pale markings at night. 0 with realistic light.
  const neon={value:1};
  const material=resources.keep(new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,
    roughness:.74,metalness:.035}));
  material.userData.habitatFinish='animal';
  material.userData.habitatNeon=neon;
  material.defines = {HABITAT_VARIANT: 1, ...(habitat === 'alien' ? {ALIEN_PIGMENT: 1} : {})};
  material.onBeforeCompile=(shader)=>{
    shader.uniforms.habitatGlow=night;
    shader.uniforms.habitatClock=clock;
    shader.uniforms.habitatNightRim=rim;
    shader.uniforms.habitatNeon=neon;
    shader.vertexShader=shader.vertexShader.replace('#include <common>', /* glsl */`
      #include <common>
      uniform float habitatClock;
      attribute vec4 habitatJoint;
      attribute vec2 habitatDetail;
      attribute vec4 habitatBeat;
      attribute vec4 habitatAction;
      varying float animalGlowMask;
      mat2 habitatTurn(float a) { return mat2(cos(a),sin(a),-sin(a),cos(a)); }
      vec3 poseAnimal(vec3 p, vec3 origin, bool normalOnly) {
        float kind=habitatJoint.x;
        float beat=habitatBeat.x;
        float gait=habitatBeat.y;
        float phase=habitatDetail.x;
        vec3 q=p-origin;
        if(kind==0. && !normalOnly && habitatAction.x!=6.) {
          // Breathing: the ribcage widens and lifts a little, more visibly while the animal rests.
          float torso=(1.-smoothstep(.16,.62,abs(position.x+.04)))*smoothstep(.10,.30,position.y);
          float rest=1.-clamp(habitatBeat.y*2.4,0.,1.);
          float breath=sin(habitatClock*(2.0+fract(phase*1.37)*1.6)+phase*5.)*(.010+.020*rest)*torso;
          q.z*=1.+breath;
          q.y+=breath*max(0.,position.y-.18)*.55;
        }
        if(kind==1. || kind==7.) {
          // A linear stance cancels forward body travel at the sole. The foot
          // returns on a shorter lifted arc while the other feet bear the load.
          float cycle=fract((beat+phase)/6.2831853);
          float stance=.62, swing=clamp((cycle-stance)/(1.-stance),0.,1.);
          float stepX=cycle<stance ? stance*.5-cycle : stance*(smoothstep(0.,1.,swing)-.5);
          float lift=sin(3.14159265*swing);
          float reach=habitatBeat.z, hip=habitatJoint.z;
          float weight=1.-smoothstep(.055,max(.09,hip),position.y);
          if (reach<0.) {
            float flight=fract(beat/6.2831853);
            float hind=step(habitatJoint.y,0.);
            float extension=sin(3.14159265*min(1.,flight*1.7));
            float brace=sin(3.14159265*clamp((flight-.42)/.58,0.,1.));
            q.xy=habitatTurn(-hind*.92*extension+(1.-hind)*.39*brace)*q.xy;
            if(!normalOnly && kind==7.) q.x-=hind*.14*extension*weight;
          } else if (!normalOnly) {
            float contact=reach*stepX*weight;
            float immersed=habitatAction.y;
            if(habitatAction.x==1.) q.z+=contact;
            else q.x+=contact*(1.-immersed);
            q.y+=reach*.22*lift*lift*weight*min(1.,gait*3.)*(1.-immersed);
            if(immersed>0.) {
              float side=sign(habitatJoint.w);
              q.xz=habitatTurn(side*immersed*gait*.68*sin(beat+phase))*q.xz;
              q.y+=.04*weight*immersed*(1.+cos(beat+phase));
            }
          } else {
            q.y+=q.x*reach*stepX/max(.10,hip)*sin(3.14159*weight);
          }
        } else if(kind==2.) {
          // The wingtip lags the shoulder and cups on the recovery stroke.
          float outer=smoothstep(.16,.88,abs(position.z-habitatJoint.w));
          float power=habitatAction.w;
          float stroke=phase*(.10+power*(.90*sin(beat-outer*.52)-.13*outer*cos(beat)));
          if(habitatAction.x==7.) {
            // A flexible ray-like membrane carries an undulation to its trailing edge.
            stroke=phase*(.13+.48*sin(beat-1.6*outer+position.x*2.7));
          }
          if(habitatAction.x==8.) {
            // Hummingbird sweep lies largely in the horizontal plane. The
            // membrane pitches at reversal while the trunk can hold position.
            q.xz=habitatTurn(phase*.84*sin(beat-.18*outer))*q.xz;
            q.xy=habitatTurn(.39*cos(beat))*q.xy;
            stroke*=.32;
          }
          float fold=habitatAction.z;
          q.zy=habitatTurn(mix(stroke,.29*phase,fold))*q.zy;
          q.xz=habitatTurn(phase*1.14*fold)*q.xz;
          q.z*=1.-.41*fold;
        } else if(kind==3.) {
          float distal=smoothstep(.01,.63,abs(position.x-habitatJoint.y));
          float trail=-habitatBeat.w*.23*distal+.16*sin(beat-distal*1.7)*gait;
          q.xz=habitatTurn(distal*trail)*q.xz;
        } else if(kind==4.) {
          float amplitude=(.045+.15*(1.-smoothstep(-1.1,.98,position.x)))*gait;
          float wave=beat+4.35*position.x;
          if(habitatAction.x==9.) {
            // Sidewinding lifts successive sections out of contact with the sand.
            // In the contact phase the cross-body stroke opposes sideways travel.
            float width=.23*gait, rise=.15*gait;
            if(normalOnly) q.x-=4.35*(-width*cos(wave)*q.z+rise*sin(wave)*q.y);
            else {
              q.z-=width*sin(wave);
              q.y+=rise*max(0.,.77-cos(wave));
            }
          } else if(normalOnly) q.x-=amplitude*4.35*cos(wave)*q.z;
          else q.z+=amplitude*sin(wave);
          // Through a turn the whole body lies along the curve it travels, head and tail both towards the
          // inside, instead of swinging round its middle like a rigid stick. habitatAction.w carries the
          // curvature of the path for a serpent body.
          float arc=habitatAction.w*position.x;
          if(normalOnly) q.xz=habitatTurn(arc)*q.xz;
          else { q.x-=q.z*sin(arc); q.z=q.z*cos(arc)+.5*arc*position.x; }
        } else if(kind==5.) {
          q.yz=habitatTurn(.16*sin(beat*.81+phase))*q.yz;
        } else if(kind==6.) {
          q.xz=habitatTurn(.39*sin(beat+phase))*q.xz;
        } else if(kind==8. && !normalOnly) {
          // Contraction travels along the soft foot under a rigid gastropod shell.
          float sole=1.-smoothstep(.06,.21,position.y);
          q.x+=.028*sole*sin(beat*2.+position.x*11.)*gait;
          q.y+=.009*sole*(1.+cos(beat*2.+position.x*11.))*gait;
        } else if(kind==9.) {
          q.xy=habitatTurn(-1.03*(1.-habitatAction.z))*q.xy;
        }
        if(habitatAction.x==3. || habitatAction.x==4.) {
          // A moving wave bends the posterior body and its attached tail and fins together.
          float rear=1.-smoothstep(-.78,.24,position.x);
          float wave=beat+position.x*5.;
          float bend=rear*habitatAction.y*gait;
          if(normalOnly) q.x-=.60*bend*cos(wave)*q.z;
          else q.z+=.12*bend*sin(wave);
        }
        if(habitatAction.x==6.) {
          float pulse=.5+.5*cos(beat);
          if(!normalOnly) {
            vec3 center=vec3(0.,.43,0.);
            vec3 delta=position-center;
            q+=delta*vec3(.060,-.082,.060)*pulse;
          }
        }
        return q+origin;
      }
      ${GESTURE_GLSL}
    `).replace('#include <beginnormal_vertex>', /* glsl */`
      #include <beginnormal_vertex>
      objectNormal=idleGesture(poseAnimal(objectNormal,vec3(0.),true),true);
    `).replace('#include <begin_vertex>', /* glsl */`
      #include <begin_vertex>
      transformed=idleGesture(poseAnimal(transformed,habitatJoint.yzw,false),false);
      animalGlowMask=habitatDetail.y*(.90+.10*sin(habitatBeat.x*.42+position.x*2.7));
      if(habitatAction.x==10. || habitatAction.x==6.) animalGlowMask*=habitatAction.y;
    `);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>', /* glsl */`
      #include <common>
      uniform float habitatGlow, habitatNeon;
      uniform vec3 habitatNightRim;
      varying float animalGlowMask;
    `).replace('#include <emissivemap_fragment>', /* glsl */`
      #include <emissivemap_fragment>
      float nightEdge=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.4);
      vec3 coatLight=sqrt(max(diffuseColor.rgb,vec3(0.)));
      totalEmissiveRadiance+=habitatNightRim*habitatGlow*(.025+.2*nightEdge)*(.4+.6*coatLight)*(.4+.6*habitatNeon);
      // Vivid glow: a neon outline and glowing pale markings, like the reef fish at night.
      totalEmissiveRadiance+=habitatGlow*habitatNeon*(habitatNightRim*(.05+1.05*nightEdge)*(.55+.45*coatLight)
        +coatLight*smoothstep(.42,.86,max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b)))*.42);
      vec3 luminousPigment=mix(vec3(.25,.79,.64),sqrt(max(diffuseColor.rgb,vec3(0.))),.72);
      #ifdef ALIEN_PIGMENT
        // Photophores embedded in the tissue, with softer emission toward the limb.
        float grain=coatNoise(coatPoint.xy*18.+coatPoint.z*8.);
        float limb=abs(dot(normal,normalize(vViewPosition)));
        float tissueLight=(.62+.38*grain)*(.38+.62*sqrt(limb));
        totalEmissiveRadiance+=sqrt(max(diffuseColor.rgb,vec3(0.)))*animalGlowMask*habitatGlow*1.95*tissueLight;
      #else
        totalEmissiveRadiance+=luminousPigment*animalGlowMask*habitatGlow*2.3;
      #endif
    `);
    shadeAnimalSurface(shader,textured);
  };
  return {material,night,clock,textured};
}

export function makeHabitatFauna({scene,resources,habitat,species=globalThis.LastraHabitatFauna?.SPECIES[habitat],
  stock,width,visibleWidth=(z)=>width*THREE.MathUtils.clamp((17.5-z)/17.5,.57,1.65),floorAt,random,
  quality='balanced',channelZ,waterLevel=.38,decorations=[],staticObstacles=[],smart,onContact,foodRandom,ecology}) {
  const {material,night,clock,textured}=animalMaterial(resources,habitat);
  const actors=[],batches=[],pose=new THREE.Object3D();
  // Rocks and wood of the scenery and of the furniture the user adds become perches, ledges and branches.
  const supports=habitatSupports(staticObstacles,visibleWidth,floorAt);
  for(const path of furnitureSupports(decorations,visibleWidth,floorAt)) supports.push(path);
  const movement=habitatLocomotion({actors,random,width,visibleWidth,habitat,channelZ,waterLevel,floorAt,decorations,staticObstacles,onContact,foodRandom,supports,smart,ecology});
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
    const beats=new THREE.InstancedBufferAttribute(new Float32Array(n*4),4);
    const actions=new THREE.InstancedBufferAttribute(new Float32Array(n*4),4);
    actions.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('habitatAction',actions);
    // Gesture of a resting animal: kind, amount and its own clock.
    const idle=new THREE.InstancedBufferAttribute(new Float32Array(n*4),4);
    idle.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('habitatIdle',idle);
    beats.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('habitatBeat',beats);
    const mesh=new THREE.InstancedMesh(geometry,material,n);
    mesh.name=info.label;
    mesh.receiveShadow=true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled=false;
    scene.add(mesh); batches.push({mesh,beats,actions,idle});
    for(let i=0;i<n;i++) {
      // Half start in front of the middle of the floor and half behind it, however deep the floor runs.
      const depth=random(), z=depth<.5 ? THREE.MathUtils.lerp(habitatBack(habitat)+1.7,-1.15,depth*2) : THREE.MathUtils.lerp(-1.15,6.0,depth*2-1);
      const x=(territories[actors.length]*2-1)*visibleWidth(z)*.89;
      const bank=random()<.51?1:-1, heading=random()*Math.PI*2, scale=info.size*(.90+.18*random());
      const style=animationStyles[info.form] ?? 0;
      movement.start({mesh,beats,actions,idle,style,index:i,info,movement:info.movement,x,z,bank,heading,scale},shape);
    }
  }
  // Each individual differs a little in tint and in where its markings fall.
  for(const a of actors) a.variant=Math.floor(random()*256)*256+Math.floor(random()*256);
  const receivers=actors.map(actor=>(actor.renderPosition=new THREE.Vector3()));
  const emitters=[];
  for(const a of actors) {
    const orb=a.info.form==='orb', firefly=a.info.form==='firefly';
    const scorpion=habitat==='terrarium' && a.info.form==='scorpion';
    // Use the same fluorescent vertex mask as the skin shader. Species without
    // luminous tissue never occupy a light slot.
    const geometry=a.mesh.geometry;
    if (geometry.userData.emission === undefined) {
      const detail=geometry.getAttribute('habitatDetail');
      let sum=0;
      for(let i=0;i<detail.count;i++) sum+=detail.getY(i);
      geometry.userData.emission=sum/detail.count;
    }
    const emission=geometry.userData.emission;
    if(!orb && !firefly && !scorpion && emission<.008) continue;
    a.lightPosition=new THREE.Vector3();
    a.lightSource={position:a.lightPosition,visible:()=>a.visible,pulse:1,
      color:new THREE.Color(firefly?'#e4ff88':scorpion?'#88d7b3':a.info.accent),
      power:orb?5.8:firefly?1.1:scorpion?.48:Math.min(3,emission*7*a.scale),
      radius:orb?5.4:firefly?2.45:scorpion?1.55:1.6+a.scale};
    a.flashPhase=a.x*.47+a.z*.83;
    emitters.push(a.lightSource);
  }
  const {lerp,clamp}=THREE.MathUtils;
  const contact=makeContactShadows(scene,resources,actors.length);
  const traces=makeHabitatTraces(scene,resources,{habitat,floorAt,quality,waterLevel:habitat==='paludarium' ? waterLevel : undefined});
  // The golden silk spiders' webs.
  const webs=movement.webs().length ? makeHabitatWebs(scene,resources) : null;
  let rain=0;

  function update(time,delta,day,glow) {
    contact.setStrength(.2+.36*day);
    night.value=glow;
    clock.value=time%3600;
    const blend=movement.update(delta,day);
    // A convex quadratic spline reconstructs continuous velocity at any render rate.
    // It stays inside the last three accepted positions, including a complete stop.
    const w0=.5*(1-blend)**2,w2=.5*blend*blend,w1=1-w0-w2;
    for(const a of actors) {
      const x=w0*a.olderX+w1*a.oldX+w2*a.x,z=w0*a.olderZ+w1*a.oldZ+w2*a.z;
      const yaw=a.oldYaw+blend*Math.atan2(Math.sin(a.heading-a.oldYaw),Math.cos(a.heading-a.oldYaw)),pitch=lerp(a.oldPitch,a.pitch,blend);
      pose.position.set(x,w0*a.olderY+w1*a.oldY+w2*a.y,z);
      a.renderPosition.copy(pose.position);
      if(a.lightPosition) a.lightPosition.set(x,pose.position.y+.32*a.scale,z);
      pose.rotation.set(lerp(a.oldRoll,a.roll,blend),yaw,pitch,'YXZ');
      if(a.facingOffset) pose.rotateY(a.facingOffset);
      // An animal that finally finds room grows into view instead of popping up.
      const appear=a.appear ?? 1;
      pose.scale.setScalar(a.visible?a.scale*(appear<1 ? appear*appear*(3-2*appear) : 1):0); pose.updateMatrix();
      // The contact shadow stays on the ground and fades as the animal climbs or flies.
      const shadowIndex=actors.indexOf(a), ground=floorAt(x,z), lift=Math.max(0,pose.position.y-ground);
      if(a.visible) contact.set(shadowIndex,x,ground+.025,z,yaw+(a.facingOffset??0),a.halfX*.9*(1+lift*.18),a.halfZ*.8*(1+lift*.18),Math.exp(-lift*.75));
      else contact.hide(shadowIndex);
      a.mesh.setMatrixAt(a.index,pose.matrix);
      // The tail bends with a smoothed turn rate, so a turn that eases or stops never flicks it.
      a.shownBend=(a.shownBend ?? a.turnRate)+(a.turnRate-(a.shownBend ?? a.turnRate))*(1-Math.exp(-Math.max(0,delta)*7));
      a.beats.setXYZW(a.index,lerp(a.oldBeat,a.beat,blend),lerp(a.oldAmplitude,a.amplitude,blend),
        a.hops ? -1 : a.stride,clamp(a.shownBend,-1.7,1.7));
      // Flying fireflies use the immersion channel for their abdominal flash.
      // Drive both the pigment and the light on nearby leaves from this pulse.
      let actionLevel=a.immersion;
      if(a.style===animationStyles.orb) {
        const contraction=.5+.5*Math.cos(lerp(a.oldBeat,a.beat,blend)-.55);
        actionLevel=a.lightSource.pulse=.63+.37*contraction;
      } else if(a.style===animationStyles.firefly) {
        const flash=Math.max(0,Math.cos(time*(2.5+.23*Math.sin(a.flashPhase))+a.flashPhase));
        actionLevel=a.lightSource.pulse=.035+.965*flash**5;
      }
      // Resting animals bob, call, sit up, sway, preen or fan their wings; the gesture fades as soon as they move.
      const [gesture,amount,age]=stepGesture(a,time,delta,{night:1-day,rain});
      let fold=lerp(a.oldFold,a.fold,blend);
      if(gesture===GESTURE_KINDS.fan) fold=fannedFold(fold,amount,age);
      a.idle.setXYZW(a.index,gesture,amount,age,a.variant ?? 0);
      // A serpent body has no wings: its fourth action channel carries the curvature of its path.
      let fourth=lerp(a.oldWingPower,a.wingPower,blend);
      if(a.info.movement==='slither') {
        // Curvature of the path in model units, from the turn rate and the pace; turning on the spot,
        // the body coils as far as it can. The ends never bend more than about 80 degrees.
        // Coiled into a ball at a touch, the rosy boa bends its whole body as far as it goes.
        const curvature=a.coilLeft>0 ? -1.6 : -.7*a.shownBend/Math.max(.12,a.velocity)*a.scale;
        a.shownCurve=(a.shownCurve ?? 0)+(clamp(curvature,a.coilLeft>0 ? -1.6 : -1.2,1.2)-(a.shownCurve ?? 0))*(1-Math.exp(-Math.max(0,delta)*5));
        fourth=a.shownCurve;
      }
      a.actions.setXYZW(a.index,a.sidewinding?9:a.style,actionLevel,fold,fourth);
    }
    for(const {mesh,beats,actions,idle} of batches) {
      mesh.instanceMatrix.needsUpdate=true; beats.needsUpdate=true; actions.needsUpdate=true; idle.needsUpdate=true;
    }
    contact.commit();
    traces.update(actors,time);
    if(webs) {
      const hung=movement.webs();
      webs.set(hung.map(w=>w.site),movement.webVersion());
      webs.update(time,day,hung.map(w=>w.shake));
    }
  }
  // Showers send most animals to cover and bring the frogs out to call.
  function setWeather(level) {
    rain=clamp(level,0,1);
    movement.setWeather(rain);
  }
  update(0,0,1,0);
  // With surface textures off the animals keep their colours and identifying marks, without fine detail.
  function setTextures(enabled) { textured.value=enabled ? 1 : 0; }
  return {update,setWeather,setTextures,setPixelScale:traces.setScale,actors,emitters,receivers,contactShadows:contact,food:movement.food,
    meshes:batches.map(batch=>batch.mesh),isAttracted:movement.isAttracted,attract:movement.attract,probe:movement.probe,stateOf:movement.stateOf};
}
