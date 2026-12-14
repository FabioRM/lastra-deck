'use strict';

{
  const {element,button}=window.LastraDom;
  const t=label=>window.LastraI18n.t(label);
  const flag=value=>value===true?t('On'):value===false?t('Off'):t('Unavailable');
  const group=()=>element('div','desktop-actions');

  function mount(container,read,dispatch,mod) {
    const root=element('section','desktop-tools');
    container.replaceChildren(root);
    let timer,epoch=0,visible=false,busy=false,signature,held;

    async function send(command) {
      if (!visible || busy || held) return;
      clearTimeout(timer);
      ++epoch;
      busy=true;
      try { await dispatch(command); }
      finally {busy=false;if (visible) void refresh(++epoch);}
    }
    function release(event) {
      if (!held || (event?.pointerId!==undefined && event.pointerId!==held.pointer)) return;
      const {revision,node}=held;
      held=null;
      node.setAttribute('aria-pressed','false');
      void dispatch({action:'release',revision},true);
      signature=undefined;
      if (visible) void refresh(++epoch);
    }
    function hold(id,revision) {
      const node=button(t('Hold'),()=>{});
      node.style.touchAction='none';
      node.addEventListener('pointerdown',event=>{
        if (!event.isPrimary || event.button!==0 || !visible || held || busy) return;
        event.preventDefault();
        node.setPointerCapture(event.pointerId);
        held={node,revision,pointer:event.pointerId};
        node.setAttribute('aria-pressed','true');
        clearTimeout(timer);
        ++epoch;
        void dispatch({action:'press',id,revision}).then(result=>{if (!result && held?.node===node) release();});
      });
      for (const name of ['pointerup','pointercancel','lostpointercapture']) node.addEventListener(name,release);
      return node;
    }
    function voicemod(state) {
      const bar=group();
      root.append(bar);
      if (state.status==='setup') {
        root.append(element('p','app-view-secondary',t('Voicemod requires a partner client key. See the voice tools guide.')));
        return;
      }
      if (!['ready','connecting'].includes(state.status)) {
        if (state.status==='unconfirmed') bar.append(element('strong','',t('Check the current voice in Voicemod.')));
        if (state.status==='denied') bar.append(element('strong','',t('Voicemod denied access.')));
        bar.append(button(t('Connect'),()=>send({action:'connect'})));
        return;
      }
      bar.append(button(t('Disconnect'),()=>send({action:'disconnect'})));
      if (state.status==='connecting') {bar.append(element('strong','',t('Connecting…')));return;}
      const {revision}=state;
      for (const [action,label] of [['changer',t('Voice changer')],['hear',t('Hear myself')]]) {
        const key=button(label+' · '+flag(state[action]),()=>send({action,revision}));
        key.disabled=state.pending;
        key.setAttribute('aria-pressed',String(state[action]));
        bar.append(key);
      }
      const grid=element('div','desktop-actions');
      for (const {id,name} of state.voices) {
        const key=button((id===state.voice?'● ':'')+name,()=>send({action:'select',id,revision}));
        key.setAttribute('aria-pressed',String(id===state.voice));
        key.disabled=state.pending;
        const pair=element('div','desktop-pin');
        pair.append(key);
        if (!state.pending && id!==state.voice) pair.append(hold(id,revision));
        grid.append(pair);
      }
      root.append(grid);
    }
    function discord(state) {
      const bar=group(),links=group();
      bar.append(button(t('Edit channels and permissions'),()=>send({action:'edit'})));
      root.append(bar);
      if (state.status==='invalid') root.append(element('p','app-view-secondary',t('Check discord.json for invalid channels.')));
      const mixer=state.mixer;
      if (mixer) {
        bar.append(element('strong','',t('Discord volume')+' · '+mixer.level+'%'));
        if (mixer.token) for (const [label,action] of [['−5','down'],['+5','up']]) {
          bar.append(button(label,()=>send({action,token:mixer.token})));
        }
      }
      const signals=[
        [t('Windows microphone mute'),state.windowsMute],[t('Windows app mute'),mixer?.muted],
        [t('Discord mute'),state.voice?.mute],[t('Discord deafen'),state.voice?.deaf],
      ];
      for (const [label,value] of signals) root.append(element('strong','',label+' · '+flag(value)));
      if (!state.voice) root.append(element('p','app-view-secondary',state.enabled ?
        t('Bring Discord to the foreground with both voice controls visible.') :
        t('Set voice to true in discord.json to read visible Discord controls.')));
      for (const channel of state.channels??[]) links.append(button(channel.name,()=>send({action:'open',id:channel.id})));
      root.append(links);
    }
    async function refresh(version) {
      let state;
      try {state=await read();} catch {state=null;}
      if (!visible || version!==epoch || held) return;
      const next=JSON.stringify(state);
      if (next!==signature) {
        signature=next;
        root.replaceChildren();
        if (!state || state.status==='blocked') root.append(element('p','app-view-secondary',t('Unavailable')));
        else if (mod) voicemod(state);
        else discord(state);
      }
      if (mod && state && !['connecting','ready'].includes(state.status)) return;
      timer=setTimeout(()=>refresh(version),mod ? (state?.pending?200:850) : 2500);
    }
    function setVisible(value) {
      if (visible===value) return;
      visible=value;
      clearTimeout(timer);
      ++epoch;
      signature=undefined;
      if (!visible) {
        release();
        if (mod) void dispatch({action:'disconnect'},true);
        root.replaceChildren();
      } else void refresh(epoch);
    }
    window.addEventListener('blur',release);
    return {setVisible,destroy(){setVisible(false);window.removeEventListener('blur',release);}};
  }
  window.LastraDiscord={mount:(node,read,send)=>mount(node,read,send,false)};
  window.LastraVoicemod={mount:(node,read,send)=>mount(node,read,send,true)};
}
