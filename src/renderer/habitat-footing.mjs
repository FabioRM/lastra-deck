// The forward stride alone cannot account for lateral avoidance or a sudden
// change of speed in a turn. Remember the centre of each diagonal pair at
// touchdown in world space. Apply a bounded residual to the sole in the body
// frame and release it along the airborne arc. No change to navigation.
export function plantFeet(a) {
  const {footOffsets:buffer,footIndex:index,renderPosition:p,shownYaw:yaw,shownBeat:beat,scale,stride}=a;
  if(!a.visible || a.onSupport || a.stemClimb || a.web || a.buzz || a.facingOffset ||
      a.velocity<=.02 || a.info.movement==='creep' || (a.swims && !a.amphibious) ||
      ((a.amphibious || a.surfaceSwimmer) && (a.paddle ?? 1)>.05)) {
    if(a.soles) {
      a.soles=null;
      buffer.fill(0,index*6,index*6+6);
    }
    return;
  }
  const soles=a.soles ??= [{step:-Infinity,x:0,z:0,dx:0,dz:0,yaw:0,turn:0},{step:-Infinity,x:0,z:0,dx:0,dz:0,yaw:0,turn:0}];
  const cos=Math.cos(yaw), sin=Math.sin(yaw);
  for(let i=0;i<2;i++) {
    const foot=soles[i], phase=beat/(2*Math.PI)+i*.5, step=Math.floor(phase), cycle=phase-step;
    const k=6*index+i*3;
    if(cycle<.62) {
      const along=stride*(.31-cycle)*a.shownSteps[1];
      if(step!==foot.step) {
        foot.step=step;
        foot.x=p.x+cos*along*scale;
        foot.z=p.z-sin*along*scale;
        foot.dx=foot.dz=foot.turn=0;
        foot.yaw=yaw-a.shownSteps[0]*cycle;
      } else {
        const x=(foot.x-p.x)/scale,z=(foot.z-p.z)/scale;
        const dx=cos*x-sin*z-along, dz=sin*x+cos*z;
        // A short slip is preferable to a stretched limb after a collision.
        const limit=.24*stride, d2=dx*dx+dz*dz;
        const gain=d2>limit*limit ? limit/Math.sqrt(d2) : 1;
        foot.dx=dx*gain;
        foot.dz=dz*gain;
        const turn=yaw-foot.yaw-a.shownSteps[0]*cycle;
        // Undo the real change in heading, including wrap at +/- pi.
        const wrapped=turn-2*Math.PI*Math.round(turn/(2*Math.PI));
        foot.turn=Math.max(-.36,Math.min(.36,wrapped));
      }
    }
    const t=Math.max(0,(cycle-.62)/.38);
    const weight=step===foot.step ? 1-t*t*(3-2*t) : 0;
    buffer[k]=foot.dx*weight;
    buffer[k+1]=foot.dz*weight;
    buffer[k+2]=foot.turn*weight;
  }
}
