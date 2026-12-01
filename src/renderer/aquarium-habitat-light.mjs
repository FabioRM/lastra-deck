// Coordinates belong to the unbent model. The same leaf veins and polyp mouths
// follow their geometry in the current and in the decoration editor.
const colonyColour = /* glsl */`
  float colonyHue = sin(tankWorld.x*.67 + tankWorld.z*.41 + sin(tankWorld.z*.72)*1.3);
  vec3 tissue = mix(vec3(.016,.86,.61), vec3(.035,.40,1.10), smoothstep(-.91,.37,colonyHue));
  tissue = mix(tissue,vec3(.69,.055,.94),smoothstep(.48,.94,colonyHue));
  tissue *= .90+.10*sin(tankTime*.57 + tankWorld.x*.43-tankWorld.y*.87+tankWorld.z*.34);
`;

export const HABITAT_LIGHT = {
  // Dinoflagellate colonies gather in sinuous bands between the sand ripples.
  sand: /* glsl */`
    vec2 p = tankLocal.xz;
    float shoal = sin(p.y*1.15 + p.x*.38 + 2.2*sin(p.x*.62) + .61*sin(p.y*.82-p.x*.28));
    float tidePool = smoothstep(-.53,.81,sin(p.x*.43+p.y*.19)*cos(p.y*.37));
    vec2 sampleCell = p*3.1;
    vec2 cell = floor(sampleCell);
    vec2 seed = fract(sin(vec2(dot(cell,vec2(19.31,73.17)),dot(cell,vec2(51.37,27.23))))*4375.41);
    float radius = length(fract(sampleCell) - (.18+.64*seed));
    float pin = (1.-smoothstep(.039,.155,radius)) * (.29+seed.y);
    float shoalLight = smoothstep(.20,.93,shoal)*tidePool;
    float glint = .81+.19*sin(seed.x*6.28+tankTime*(.44+seed.y*.36));
    totalEmissiveRadiance += vec3(.014,.57,.79)*shoalLight*(.042 + pin*glint*2.2);
  `,

  // Thin, interrupted crusts grow around exposed stone and along its fissures.
  stone: /* glsl */`
    vec3 p = tankLocal;
    float fold = p.x*2.8 + p.z*2.3 + p.y*3.9 + sin(p.z*4.9-p.y*1.7)
      + .48*sin(p.x*7.4+p.z*3.1);
    float strata = sin(fold*3.6);
    float seam = 1.-smoothstep(.048,.22,abs(strata));
    float crust = smoothstep(.35,.91,sin(p.x*4.3+p.z*2.2+sin(p.y*4.1))
      * .7 + cos(p.y*4.8+p.z*3.6)*.52);
    vec3 lichen = mix(vec3(.016,.50,.66),vec3(.16,.29,.88),.5+.5*sin(tankWorld.x*.68));
    totalEmissiveRadiance += lichen*crust*(.075 + seam*1.35);
  `,

  wood: /* glsl */`
    vec3 p = tankLocal;
    float fibre = sin(p.x*7.3 + p.z*8.6 + p.y*.69 + 1.7*sin(p.y*1.2+p.x*.72));
    float strand = 1.-smoothstep(.064,.27,abs(fibre));
    float growth = smoothstep(-.29,.82,sin(p.y*3.8+p.z*1.9) + .38*sin(p.x*4.1+p.y*.6));
    totalEmissiveRadiance += vec3(.016,.77,.57)*growth*(strand*1.15 + .014);
  `,

  leaf: /* glsl */`
    float across = abs(tankUv.x*2.-1.);
    float along = tankUv.y;
    float blade = smoothstep(.025,.43,along);
    float rib = (1.-smoothstep(.027,.16,across))*(1.-along*.33);
    float rim = smoothstep(.82,.99,across)*smoothstep(.34,.96,along);
    float ribs = abs(sin((along - .13*sqrt(across+.006))*27.));
    float vein = (1.-smoothstep(.060,.28,ribs))*smoothstep(.02,.18,across)*(1.-across);
    vec3 leafColour = mix(vec3(.012,.67,.40),vec3(.013,.65,1.0),
      smoothstep(-.33,.75,sin(tankWorld.x*.53+tankWorld.z*.43)));
    leafColour = mix(leafColour,vec3(.72,.064,1.04),smoothstep(.065,.24,diffuseColor.r-diffuseColor.g));
    leafColour *= .90+.10*sin(along*4.8-tankTime*.68+tankWorld.z*.45);
    totalEmissiveRadiance += blade*leafColour*(.047 + 1.50*rib + .69*vein + 1.67*rim);
  `,

  tentacle: /* glsl */`
    ${colonyColour}
    float tip = smoothstep(.64,.94,tankUv.y);
    float core = smoothstep(.86,.99,tankUv.y);
    float filament = 1.-smoothstep(.09,.38,abs(tankUv.x*2.-1.));
    totalEmissiveRadiance += tissue*(.06 + filament*tankUv.y*.65 + 1.65*tip)
      + vec3(.39,.64,.65)*core;
  `,

  branch: /* glsl */`
    ${colonyColour}
    float ridge = .5+.5*cos(tankUv.x*18.85 + tankUv.y*1.8);
    totalEmissiveRadiance += tissue*(.11 + .52*ridge*ridge);
  `,

  polyp: /* glsl */`
    ${colonyColour}
    float crown = smoothstep(-.29,.74,tankLocal.y);
    float mouth = 1.-smoothstep(.07,.31,abs(length(tankLocal.xz)-.57));
    totalEmissiveRadiance += tissue*(.21 + crown*.77 + crown*mouth*1.84)
      + vec3(.30,.39,.45)*crown*mouth;
  `,

  brain: /* glsl */`
    ${colonyColour}
    vec3 p = tankLocal*6.;
    float maze = sin(p.x+p.z + 1.31*sin(p.y*1.76-p.z) + 1.22*sin(p.x*1.41+p.z*.7));
    float ridge = 1.-smoothstep(.09,.36,abs(maze));
    totalEmissiveRadiance += tissue*(.074 + ridge*1.79);
  `,

  plate: /* glsl */`
    ${colonyColour}
    // The lathe UV follows the scalloped outline, including its rolled lip.
    float lip = 1.-smoothstep(.035,.094,abs(tankUv.y-.54));
    float ribs = .5+.5*cos(tankUv.x*100.53 + 1.7*sin(tankUv.x*31.42));
    totalEmissiveRadiance += tissue*(.08 + 2.07*lip + ribs*ribs*.30);
  `,

  sponge: /* glsl */`
    ${colonyColour}
    float lip = smoothstep(.95,1.21,tankLocal.y);
    float folds = .5+.5*cos(tankUv.x*43.98+sin(tankLocal.y*5.7));
    float pores = .5+.5*cos(tankUv.x*87.96+sin(tankLocal.y*14.));
    pores *= .5+.5*sin(tankLocal.y*29.+tankUv.x*25.13);
    totalEmissiveRadiance += tissue*(.06 + .29*folds*folds + lip*1.82 + smoothstep(.69,.94,pores)*.72)
      + vec3(.16,.25,.19)*lip;
  `,

  pottery: /* glsl */`
    float lip = smoothstep(1.23,1.35,tankLocal.y);
    float shoulder = 1.-smoothstep(.013,.052,abs(tankLocal.y-.91-.044*sin(tankUv.x*37.70)));
    float strands = smoothstep(-.55,.64,sin(tankUv.x*18.85+.9)+.56*cos(tankLocal.y*15.3));
    totalEmissiveRadiance += vec3(.025,.68,.85)*strands*(1.38*lip+.98*shoulder);
  `,
};
