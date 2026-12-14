import * as THREE from '../../node_modules/three/build/three.module.js';

// The colour attachment and the depth attachment must accept the same sample count.
// Ask only when the user requests AA. Float targets need not support multisampling.
export function habitatSamples(gl, floating, quality) {
  if (!gl?.getInternalformatParameter) return 0;
  const samples = format => gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) ?? [];
  const depth = samples(gl.DEPTH_COMPONENT24);
  const supported = Array.from(samples(floating ? gl.RGBA16F : gl.RGBA8))
    .filter(n => n > 1 && n <= 4 && depth.includes(n)).sort((a,b) => a-b);
  return (quality === 'high' ? supported.at(-1) : supported[0]) ?? 0;
}

// Scatter only the brightest parts of the underwater scene. Two small light buffers
// keep the coloured fringe of a fin distinct from the soft halo around a coral colony.
export function makeAquariumBloom(renderer, resources, quality) {
  const type = renderer.extensions.has('EXT_color_buffer_float') ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const target = (depthBuffer) => resources.keep(new THREE.WebGLRenderTarget(1, 1, {
    type, depthBuffer, stencilBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
  }));
  let supportedSamples;
  const frame = target(true), near = target(false), far = target(false);
  const quad = resources.keep(new THREE.BufferGeometry());
  quad.setAttribute('position', new THREE.Float32BufferAttribute([-1,-1,0, 3,-1,0, -1,3,0], 3));
  const vertexShader = /* glsl */`
    varying vec2 coord;
    void main() {
      coord=position.xy*.5+.5;
      gl_Position=vec4(position.xy,0.,1.);
    }
  `;
  const material = (uniforms, fragmentShader) => resources.keep(new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader: 'varying vec2 coord;\n' + fragmentShader,
    depthWrite: false, depthTest: false, blending: THREE.NoBlending,
  }));
  const footprint = { value: new THREE.Vector2() };
  // Vivid glow scatters everything bright into wide halos. Realistic light keeps the glare to the
  // light sources themselves, tight around them, the way an eye or a lens sees it.
  const threshold = { value: new THREE.Vector2(.32, .93) };
  const glare = { value: new THREE.Vector2(.40, .32) };
  const extract = material({ source: { value: frame.texture }, footprint, threshold }, /* glsl */`
    uniform sampler2D source;
    uniform vec2 footprint, threshold;
    vec3 bright(vec2 offset) {
      vec3 c=texture2D(source,coord+offset).rgb;
      float peak=max(max(c.r,c.g),c.b);
      return c*smoothstep(threshold.x,threshold.y,peak)*min(1.,3./max(.001,peak));
    }
    void main() {
      gl_FragColor=vec4(.25*(bright(footprint)+bright(-footprint)
                        +bright(vec2(footprint.x,-footprint.y))+bright(vec2(-footprint.x,footprint.y))),1.);
    }
  `);
  // A separable Gaussian integrates a continuous footprint, including along the axes.
  // Never magnify a handful of diagonal bright texels into a rectangular halo.
  const blurAxis = {value:new THREE.Vector2()};
  const blur = material({ source:{value:null}, blurAxis }, /* glsl */`
    uniform sampler2D source;
    uniform vec2 blurAxis;
    void main() {
      vec3 sum=texture2D(source,coord).rgb*.227027;
      sum+=(texture2D(source,coord+blurAxis*1.384615).rgb+texture2D(source,coord-blurAxis*1.384615).rgb)*.316216;
      sum+=(texture2D(source,coord+blurAxis*3.230769).rgb+texture2D(source,coord-blurAxis*3.230769).rgb)*.070270;
      gl_FragColor=vec4(sum,1.);
    }
  `);
  const scratch = target(false);
  const amount = { value: 0 };
  const scotopic = { value: 0 };
  const inverseGamma = { value: 1 };
  const composite = material({
    source: { value: frame.texture }, nearGlow: { value: near.texture }, farGlow: { value: far.texture }, amount, inverseGamma, glare, scotopic,
    occlusion:{value:false}, sceneDepth:{value:null}, invProjection:{value:new THREE.Matrix4()}, focal:{value:new THREE.Vector2()},
  }, /* glsl */`
    uniform sampler2D source, nearGlow, farGlow, sceneDepth;
    uniform float amount,inverseGamma,scotopic;
    uniform vec2 glare;
    uniform bool occlusion;
    uniform mat4 invProjection;
    uniform vec2 focal;
    vec3 surfacePoint(vec2 uv) {
      vec4 p=invProjection*vec4(uv*2.-1.,texture2D(sceneDepth,uv).r*2.-1.,1.);
      return p.xyz/p.w;
    }
    float visibility() {
      vec3 p=surfacePoint(coord);
      vec3 normal=cross(dFdx(p),dFdy(p));
      if(dot(normal,normal)<1.e-12 || texture2D(sceneDepth,coord).r>=.99999) return 1.;
      normal=normalize(normal);
      float blocked=0.;
      const float radius=.78;
      for(int i=0;i<12;i++) {
        float angle=float(i)*2.399963;
        vec2 uv=coord+vec2(cos(angle),sin(angle))*sqrt((float(i)+.5)/12.)*radius*focal/max(.15,-p.z);
        if(any(lessThan(uv,vec2(0.))) || any(greaterThan(uv,vec2(1.)))) continue;
        vec3 delta=surfacePoint(uv)-p;
        float len=max(.001,length(delta));
        blocked+=max(0.,dot(normal,delta)/len-.10)*(1.-smoothstep(.10,radius,len));
      }
      return 1.-min(.46,blocked*.16);
    }
    void main() {
      vec3 sceneColour=texture2D(source,coord).rgb;
      if(occlusion) {
        float peak=max(sceneColour.r,max(sceneColour.g,sceneColour.b));
        sceneColour*=mix(visibility(),1.,smoothstep(.60,1.8,peak));
      }
      // Away from the lights, night vision runs on the rods: dim surfaces lose their colour and turn blue,
      // while anything bright enough keeps its own.
      if(scotopic>0.) {
        float luminance=dot(sceneColour,vec3(.2126,.7152,.0722));
        float rods=scotopic*(1.-smoothstep(.035,.38,luminance));
        sceneColour=mix(sceneColour,luminance*vec3(.62,.80,1.18),rods*.82);
      }
      if(amount>0.) sceneColour+=amount*(glare.x*texture2D(nearGlow,coord).rgb+glare.y*texture2D(farGlow,coord).rgb);
      gl_FragColor=vec4(sceneColour,1.);
      #include <tonemapping_fragment>
      if(inverseGamma!=1.) gl_FragColor.rgb=pow(clamp(gl_FragColor.rgb,0.,1.),vec3(inverseGamma));
      #include <colorspace_fragment>
    }
  `);
  const screen = new THREE.Mesh(quad, extract);
  screen.frustumCulled = false;
  const camera = new THREE.Camera();
  function blurPass(input,output,x,y) {
    blur.uniforms.source.value=input.texture;
    blurAxis.value.set(x/input.width,y/input.height);
    renderer.setRenderTarget(output);
    screen.material=blur;
    renderer.render(screen,camera);
  }
  return {
    setAntialias(enabled) {
      if (enabled && supportedSamples === undefined) {
        supportedSamples = habitatSamples(renderer.getContext(), type === THREE.HalfFloatType, quality);
      }
      const samples = enabled ? supportedSamples : 0;
      if (frame.samples === samples) return;
      // Free the original attachments before changing the sample count, also on a live preview.
      frame.dispose();
      frame.samples = samples;
    },
    resize(w, h, powerSaver = false) {
      const step = powerSaver ? 6 : quality === 'eco' ? 4 : 3;
      const nw = Math.max(1, Math.ceil(w/step)), nh = Math.max(1, Math.ceil(h/step));
      frame.setSize(w,h);
      near.setSize(nw,nh);
      far.setSize(nw,nh);
      scratch.setSize(nw,nh);
      footprint.value.set(.25/nw,.25/nh);
    },
    // style: 'vivid' or 'realistic'; night: 0 by day to 1 at night, for the shift to night vision.
    setStyle(style, night = 0) {
      const realistic = style === 'realistic';
      threshold.value.set(realistic ? .52 : .32, realistic ? 1.25 : .93);
      glare.value.set(realistic ? .36 : .40, realistic ? .11 : .32);
      scotopic.value = realistic ? Math.min(1, Math.max(0, night)) : 0;
    },
    draw(scene, view, strength, gamma=1, measuring=false, occlusion=false) {
      amount.value = Math.min(1, strength);
      inverseGamma.value=1/gamma;
      if(occlusion && !frame.depthTexture) {
        frame.dispose();
        frame.depthTexture=new THREE.DepthTexture(frame.width,frame.height,THREE.UnsignedIntType);
      }
      composite.uniforms.occlusion.value=occlusion;
      composite.uniforms.sceneDepth.value=frame.depthTexture;
      if(occlusion) {
        composite.uniforms.invProjection.value.copy(view.projectionMatrixInverse);
        const projection=view.projectionMatrix.elements;
        composite.uniforms.focal.value.set(projection[0]*.5,projection[5]*.5);
      }
      if(measuring) {renderer.info.autoReset=false;renderer.info.reset();}
      if (!frame.samples && strength<=0 && gamma===1 && !occlusion && scotopic.value<=0) renderer.render(scene,view);
      else {
        renderer.setRenderTarget(frame);
        renderer.render(scene,view);
        if(strength>0) {
          renderer.setRenderTarget(near);
          screen.material = extract;
          renderer.render(screen,camera);
          blurPass(near,scratch,1,0);
          blurPass(scratch,near,0,1);
          blurPass(near,scratch,2.6,0);
          blurPass(scratch,far,0,2.6);
        }
        renderer.setRenderTarget(null);
        screen.material = composite;
        renderer.render(screen,camera);
      }
      if(measuring) {
        renderer.info.autoReset=true;
        return {calls:renderer.info.render.calls,triangles:renderer.info.render.triangles};
      }
    },
  };
}
