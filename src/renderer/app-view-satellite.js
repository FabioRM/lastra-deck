'use strict';

{
  const {element,button} = window.LastraDom;
  const {t} = window.LastraI18n;
  const messages = {
    off:'Disconnected',connecting:'Connecting…',capabilities:'Checking capabilities…',
    registering:'Registering surface…',ready:'Connected',retry:'Reconnecting…',
    invalid:'Invalid satellite message',incompatible:'Satellite API 1.6 or newer required',rejected:'Surface rejected',
  };
  function mount(root,read,change) {
    const form=element('div','satellite-link');
    const address=Object.assign(element('input',{label:t('Companion IPv4 address')}),{value:'127.0.0.1',maxLength:15,inputMode:'decimal'});
    const port=Object.assign(element('input',{label:t('Satellite port')}),{value:'16622',maxLength:5,inputMode:'numeric'});
    const status=element('output','app-view-secondary');
    const grid=element('div','satellite-grid');
    const note=element('p','app-view-secondary',t('Use a trusted local network. Satellite traffic is unencrypted.'));
    let live=false,session,pending=false,visible=false;
    const toggle=button(t('Connect'),async()=>{
      if (pending) return;
      pending=toggle.disabled=true;
      const ok=await change(live ? {action:'disconnect'} : {action:'connect',host:address.value.trim(),port:Number(port.value)});
      pending=toggle.disabled=false;
      if (ok && visible) feed.reload();
    });
    form.append(address,port,toggle,status);
    root.append(form,note,grid);
    const cards=Array.from({length:8},(_,key)=>{
      const tile=element('article','satellite-tile');
      const label=element('span');
      const name=element('span','satellite-caption');
      let current,active=false;
      const controls=[];
      for (const [amount,text] of [[0,''],[-1,'−'],[1,'+']]) {
        let start;
        const control=button(text,async event=>{
          if (!visible || !session || !current || active || (event.detail && start!==current.revision)) return;
          const request={session,key,revision:current.revision,action:amount?'rotate':'tap',amount};
          active=true;
          const reply=await change(request,true);
          active=false;
          if (!visible || request.session!==session) return;
          if (!reply) status.textContent=t('Control changed or disconnected');
          feed.reload();
        },{className:amount?'satellite-turn':'satellite-tap'});
        control.onpointerdown=()=>{ start=current?.revision; };
        if (!amount) control.append(name,label);
        tile.append(control);
        controls.push(control);
      }
      grid.append(tile);
      return value=>{
        if (value?.revision===current?.revision && current!==undefined) return;
        current=value;
        const [tap,left,right]=controls;
        name.textContent=value?.location || '#'+(key+1);
        label.textContent=value?.text || '—';
        tap.style.backgroundColor=value?.color || '';
        tap.style.color=value?.ink || '';
        tap.setAttribute('aria-pressed',String(value?.pressed===true));
        left.setAttribute('aria-label',t('Turn left')+' '+(key+1));
        right.setAttribute('aria-label',t('Turn right')+' '+(key+1));
        for (const control of controls) control.disabled=!value || value.pressed;
      };
    });
    function render(state) {
      session=state.status==='ready'?state.session:null;
      live=!!state.host;
      if (live) { address.value=state.host; port.value=String(state.port); }
      address.disabled=port.disabled=live;
      toggle.textContent=live?t('Disconnect'):t('Connect');
      status.textContent=[t(messages[state.status]??'Unavailable'),state.version].filter(Boolean).join(' · ');
      grid.hidden=!session;
      note.hidden=!!session;
      cards.forEach((card,key)=>card(session?state.keys?.[key]:null));
    }
    const feed=window.createVisibleFeed(read,render,{interval:state=>state.status==='ready'?250:1000});
    function setVisible(next) {
      if (visible===next) return;
      visible=next;
      feed.setVisible(next);
      if (!next) {
        if (live || pending) void change({action:'disconnect'},true);
        render({status:'off'});
      }
    }
    return {setVisible,destroy(){setVisible(false);feed.destroy();}};
  }
  window.LastraSatellite={mount};
}
