// A plant is registered when its geometry is emitted, in the same coordinates
// used by stems and contact animation. Nearby animals query only adjacent cells.
export function paludariumPlants() {
  const cells=new Map(),cellSize=3;
  const key=(x,z)=>x+','+z;
  function add(x,y,z,height) {
    const id=key(Math.floor(x/cellSize),Math.floor(z/cellSize));
    if(!cells.has(id)) cells.set(id,[]);
    const site={x,y,z,top:y+height};
    cells.get(id).push(site);
    return site;
  }
  function nearby(x,z,radius,visit) {
    const r2=radius*radius;
    for(let i=Math.floor((x-radius)/cellSize);i<=Math.floor((x+radius)/cellSize);i++) {
      for(let j=Math.floor((z-radius)/cellSize);j<=Math.floor((z+radius)/cellSize);j++) {
        const sites=cells.get(key(i,j));
        if(!sites) continue;
        for(const site of sites) {
          const d2=(site.x-x)**2+(site.z-z)**2;
          if(d2<=r2) visit(site,d2);
        }
      }
    }
  }
  return {add,nearby};
}

// Turn into the quieter water flanking the plunge pool. Sample ahead, so a
// swimmer follows an arc instead of striking an invisible wall at the lip.
export function deflectFromCascade(actor,heading,impact,strength) {
  if(!impact || !strength) return heading;
  const ahead=.62+actor.velocity*.46;
  const dx=actor.x+ahead*Math.cos(heading)-impact.x, dz=actor.z-ahead*Math.sin(heading)-impact.y;
  const distance=Math.hypot(dx,dz), range=2.2+actor.radius;
  if(distance>=range) return heading;
  const across=-Math.sin(heading)*dx-Math.cos(heading)*dz;
  const side=Math.abs(across)>.09?Math.sign(across):(actor.index%2?-1:1);
  return heading+side*strength*(1-distance/range)**2*1.35;
}
