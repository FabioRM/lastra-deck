'use strict';
/* global document, Image, requestAnimationFrame, cancelAnimationFrame, matchMedia */
{
  const subjects=document.querySelector('#species');
  const step=document.querySelector('#step');
  const toggle=document.querySelector('#toggle');
  const speed=document.querySelector('#speed');
  const output=document.querySelector('output');
  const status=document.querySelector('[role=status]');
  const details=document.querySelector('#details');
  const contexts=Array.from(document.querySelectorAll('canvas'),canvas=>canvas.getContext('2d'));
  const seeds={fennec:101101,fireSkink:40275,waterDragon:4211,iceStilt:32356,harlequinFrog:32356};
  let pair,revision=0,request,previous,position=0;
  function show(frame) {
    step.value=String(frame);
    output.textContent=(frame+1)+' / 12  ·  '+((frame+1)/15).toFixed(3).replace('.',',')+' s';
    contexts.forEach((ctx,i)=>ctx.drawImage(pair[i],frame%4*480,Math.floor(frame/4)*270,480,270,0,0,480,270));
  }
  function stop() {
    cancelAnimationFrame(request);
    request=previous=undefined;
    toggle.textContent='Riproduci';
  }
  function play(time) {
    const before=Math.floor(position);
    position=(position+(time-(previous ?? time))*.015*Number(speed.value))%12;
    previous=time;
    if(Math.floor(position)!==before) show(Math.floor(position));
    request=requestAnimationFrame(play);
  }
  function start() {
    toggle.textContent='Pausa';
    request=requestAnimationFrame(play);
  }
  async function select() {
    stop();
    const id=++revision, subject=subjects.value;
    status.textContent='Caricamento…';
    details.hidden=toggle.disabled=step.disabled=true;
    for(const ctx of contexts) ctx.clearRect(0,0,480,270);
    const images=['before','after'].map(file=>{
      const image=new Image();
      image.src=subject+'/'+file+'.webp';
      return image;
    });
    try {
      await Promise.all(images.map(image=>image.decode()));
      if(id!==revision) return;
      pair=images;
      status.textContent='Seme '+seeds[subject]+' · Camera fissa · 30 Hz · Un campione ogni due fotogrammi · Texture spente';
      details.href=subject+'/timing.json';
      details.hidden=toggle.disabled=step.disabled=false;
      position=0;
      show(0);
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches) start();
    } catch {
      if(id===revision) status.textContent='Ripresa non disponibile. Controlla i file della cartella '+subject+'.';
    }
  }
  toggle.addEventListener('click',()=>request===undefined ? start() : stop());
  step.addEventListener('input',()=>{stop();position=Number(step.value);show(position);});
  subjects.addEventListener('change',select);
  document.addEventListener('visibilitychange',()=>{if(document.hidden) stop();});
  select();
}
