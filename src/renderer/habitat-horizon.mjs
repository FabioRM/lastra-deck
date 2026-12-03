// The far terrain and the sky must look up the same light along a camera ray.
// Blending towards this panorama avoids a uniform fog wall at the end of the ground mesh.
export const horizonSampling=/* glsl */`
  uniform sampler2D habitatHorizon;
  uniform float habitatTwilight,habitatExposure;
  vec2 horizonUv(vec3 dir){
    float u=.5+atan(dir.x,-dir.z)*.48;
    return vec2(1.-abs(mod(u,2.)-1.),clamp((dir.y+.125)/.417,.001,.999));
  }
  vec3 horizonRadiance(vec3 terrain,float daylight){
    float luma=dot(terrain,vec3(.2126,.7152,.0722));
    vec3 moonlight=vec3(.074,.151,.23)*pow(max(luma,.0001),.84)+terrain*.040;
    return (mix(moonlight,terrain,daylight)+habitatTwilight*vec3(.12,.044,.024)*luma)*habitatExposure;
  }
`;
