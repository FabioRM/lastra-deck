'use strict';

{
  const {element,button}=window.LastraDom;
  const t=label=>window.LastraI18n.t(label);
  function mount(container,read,dispatch) {
    const root=element('section','desktop-tools');
    container.replaceChildren(root);
    let timer,signature,visible,busy=false,epoch=0;
    function control(label,action,target) {
      return button(label,async ()=>{
        if (!visible || busy) return;
        busy=true;
        clearTimeout(timer);
        ++epoch;
        try {await dispatch({action,...target});}
        finally {busy=false;if (visible) void refresh(++epoch);}
      });
    }
    function level(parent,gain,target) {
      parent.append(control('−1 dB','down',target),element('strong','',gain+' dB'),control('+1 dB','up',target));
    }
    function render(state) {
      root.replaceChildren();
      if (state.status!=='ready') {
        root.append(element('p','app-view-secondary',state.status==='missing' ?
          t('Voicemeeter Remote was not found in Program Files.') :
          t('Start Voicemeeter and connect. Check that A1 is your monitor and B1 feeds your stream.')),
        control(t('Connect'),'connect'));
        return;
      }
      const top=element('div','desktop-actions');
      top.append(element('strong','',state.edition),control(t('Disconnect'),'disconnect'));
      root.append(top);
      for (const mix of state.mixes) {
        const bar=element('div','desktop-actions');
        const target={mix:mix.id,revision:state.revision};
        bar.append(element('strong','',mix.id+' · '+(mix.id==='A1'?t('Monitor mix'):t('Stream mix'))));
        level(bar,mix.gain,target);
        const mute=control(mix.mute?t('Unmute'):t('Mute'),'mute',target);
        mute.setAttribute('aria-pressed',String(mix.mute));
        bar.append(mute);
        const strips=element('div','desktop-actions');
        for (const strip of mix.strips) {
          const channel={...target,index:strip.index};
          const group=element('div','desktop-actions');
          const route=control(t('Input')+' '+(strip.index+1)+' → '+mix.id+' · '+(strip.routed?t('On'):t('Off')),'route',channel);
          route.setAttribute('aria-pressed',String(strip.routed));
          group.append(route);
          if (strip.gain!==undefined) level(group,strip.gain,channel);
          strips.append(group);
        }
        root.append(bar,strips);
      }
    }
    async function refresh(version) {
      let state;
      try {state=await read();} catch {state=null;}
      if (version!==epoch || !visible) return;
      const next=JSON.stringify(state);
      if (next!==signature) {
        signature=next;
        render(state || {status:'unavailable'});
      }
      if (state?.status==='ready') timer=setTimeout(()=>refresh(version),600);
    }
    function setVisible(value) {
      if (visible===value) return;
      visible=value;
      clearTimeout(timer);
      ++epoch;
      signature=undefined;
      root.replaceChildren();
      if (visible) void refresh(epoch);
      else void dispatch({action:'disconnect'},true);
    }
    return {setVisible,destroy:()=>setVisible(false)};
  }
  window.LastraSubmixes={mount};
}
