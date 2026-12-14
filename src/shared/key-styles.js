'use strict';

{
  function validate(style,validImage) {
    const allowed = ['start','end','position','size','attention','backdrop'];
    const color = value => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);
    if (!style || typeof style !== 'object' || Array.isArray(style) ||
        Object.keys(style).some(key=>!allowed.includes(key)) || !color(style.start) ||
        (style.end !== undefined && !color(style.end)) ||
        !['top','bottom'].includes(style.position) || !['small','normal','large'].includes(style.size) ||
        !['none','blink','pulse'].includes(style.attention) ||
        (style.backdrop !== undefined && (typeof style.backdrop !== 'string' ||
          !/^data:image\/png;base64,[a-zA-Z0-9+/]+=*$/.test(style.backdrop) || !validImage(style.backdrop)))) {
      throw Error('Invalid key style.');
    }
    return style;
  }

  function presets(value,validImage) {
    if (value === undefined) return [];
    if (!Array.isArray(value) || value.length > 16) throw Error('Save up to 16 key styles.');
    const used = new Set();
    return value.map(item=>{
      if (typeof item?.name !== 'string' || !/^\P{Cc}{1,32}$/u.test(item.name) ||
          !item.name.trim() || used.has(item.name.trim().toLowerCase())) throw Error('Use a unique style name.');
      used.add(item.name.trim().toLowerCase());
      return {name:item.name.trim(),style:validate(item.style,validImage)};
    });
  }

  const rgb = color => color.slice(1).match(/../g).map(channel=>parseInt(channel,16));
  // Use the deck inspector's relative luminance and contrast formula. Check
  // intermediate stops too, as the darkest part may be inside the gradient.
  function contrast(style) {
    const a=rgb(style.start), b=rgb(style.end ?? style.start);
    let dark=21, light=21;
    for (let i=0;i<=32;i++) {
      const luminance = a.map((v,j)=>(v+(b[j]-v)*i/32)/255)
        .map(v=>v<=0.04045 ? v/12.92 : ((v+0.055)/1.055)**2.4)
        .reduce((sum,v,j)=>sum+v*[0.2126,0.7152,0.0722][j],0);
      dark=Math.min(dark,(luminance+0.05)/0.05);
      light=Math.min(light,1.05/(luminance+0.05));
    }
    const plate=Boolean(style.backdrop) || Math.max(dark,light)<4.5;
    return {plate,ink:plate || light>=dark ? '#ffffff' : '#000000', ratio:plate ? 21 : Math.max(dark,light)};
  }

  function paint(node,style) {
    if (!style) return;
    const {plate,ink}=contrast(style);
    node.dataset.keyStylePosition=style.position;
    node.dataset.keyAttention=style.attention;
    node.toggleAttribute('data-key-plate',plate);
    node.style.setProperty('--style-ink',ink);
    node.style.setProperty('--style-size',String({small:0.85,normal:1,large:1.2}[style.size]));
    node.style.setProperty('--style-fill',style.end ? 'linear-gradient(145deg, '+style.start+', '+style.end+')' : style.start);
    if (style.backdrop) {
      const image=document.createElement('img');
      image.className='key-style-backdrop';
      image.alt='';
      image.src=style.backdrop;
      node.prepend(image);
    }
  }

  function copy(keys,style) {
    for (const key of keys) {
      if (!key) continue;
      if (style) key.surfaceStyle={...style};
      else delete key.surfaceStyle;
    }
  }

  const api={validate,presets,contrast,paint,copy};
  if (typeof module === 'object') module.exports=api;
  else window.LastraKeyStyles=api;
}
