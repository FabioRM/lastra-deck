// WebGL2's sixteen attribute slots are already in use. The idle variant
// has room for 24 exact bits: two 6-bit pigments, a 4-bit ID and 8 bits of motion.
const RESPONSE={
  turretWalker:1,dawnSpire:2,needleWalker:3,iceKite:4,pearlOrb:5,sunSail:6,
  ribbonWorm:7,coralRibbon:8,duskStrider:9,crownback:10,cinderback:11,
  nebulaSail:12,carbonOrb:13,mirrorTrilobe:14,nightStalker:15,
};

export function alienVariant(a) {
  const type=RESPONSE[a.info.id] ?? 0;
  let value=a.signal ?? 0;
  if(type===1) value=Math.atan2(Math.sin(value),Math.cos(value))/Math.PI;
  if(type===7) value=value/Math.PI-1;
  return ((a.variant>>10)*64+((a.variant>>2)&63)) + 4096*type + 65536*(127+Math.round(127*value));
}

export const RESPONSE_GLSL=`
  varying vec2 response;
  vec2 alienResponse() {
    float type=mod(floor(habitatIdle.w/4096.),16.);
    float value=floor(habitatIdle.w/65536.)/127.-1.;
    if(type==1.) value*=3.14159265;
    if(type==7.) value=(value+1.)*3.14159265;
    return vec2(type,value);
  }
  vec3 respond(vec3 q,bool normalOnly) {
    vec2 motion=alienResponse();
    float type=motion.x, amount=motion.y, joint=habitatJoint.x;
    vec3 root=normalOnly ? vec3(0.) : habitatJoint.yzw;
    if(joint==0. && habitatJoint.z>0.) {
      if(type==1.) q.xz=root.xz+habitatTurn(-amount)*(q.xz-root.xz);
      if(type==2. && !normalOnly) {
        float open=amount*smoothstep(.72,1.22,position.y);
        q.xz+=(position.xz-root.xz)*open*2.7;
        q.y-=.14*open;
      }
      if(type==3. && !normalOnly) {
        q.y+=amount*max(0.,position.y-root.y)*.87;
        q.xz-=(position.xz-root.xz)*amount*.45;
      }
    }
    if(type==4. && joint==3.) q.xz=root.xz+habitatTurn(.65*amount)*(q.xz-root.xz);
    if(type==5. && joint==5.) q.yz=root.yz+habitatTurn(.48*amount)*(q.yz-root.yz);
    if(type==6. && joint==2.) q.zy=root.zy+habitatTurn(.28*amount)*(q.zy-root.zy);
    if(!normalOnly && joint==4.) {
      if(type==7. && habitatDetail.y>.6) q.x+=.10*sin(amount+7.*position.x)*smoothstep(.16,.33,position.y);
      if(type==8. && habitatDetail.y>.35) q.y-=.10*amount;
    }
    return q;
  }
`;

export const PIGMENT_GLSL=`
  float signalType=response.x, amount=response.y;
  if(signalType==9. || signalType==10. || signalType==11.) {
    // The brow lantern, blades and seams have stronger masks than the gills.
    float lit=smoothstep(.57,.78,animalGlowMask);
    totalEmissiveRadiance+=luminousPigment*lit*amount*(signalType==10.?4.:2.2);
  } else if(signalType==12.) {
    float stars=pow(max(0.,sin(coatPoint.x*78.)*cos(coatPoint.z*92.)),14.);
    totalEmissiveRadiance+=vec3(.62,.85,1.)*stars*amount*2.;
  } else if(signalType==13.) {
    totalEmissiveRadiance+=vec3(1.,.34,.09)*animalGlowMask*amount*2.;
  } else if(signalType==14.) {
    float shine=pow(max(0.,dot(normal,normalize(vec3(response.y-.5,.65,1.)))),12.);
    totalEmissiveRadiance+=vec3(.54,.91,1.)*shine*amount*2.;
  } else if(signalType==15.) {
    float iris=smoothstep(1.45,1.65,animalGlowMask);
    totalEmissiveRadiance*=1.-amount;
    totalEmissiveRadiance+=vec3(.36,1.,.78)*iris*amount*1.6;
  }
`;
