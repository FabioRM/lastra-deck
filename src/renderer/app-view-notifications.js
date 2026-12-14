'use strict';

{
  const {element,button} = window.LastraDom;
  const t = label => window.LastraI18n.t(label);
  function mount(container,read,dispatch) {
    const root = element('section','desktop-tools');
    container.replaceChildren(root);
    let timer,signature,visible,busy=false,epoch=0;
    function control(label,action,id,token) {
      return button(label,async () => {
        if (busy || !visible) return;
        busy=true;
        clearTimeout(timer);
        ++epoch;
        root.replaceChildren(element('p','app-view-secondary',t('Please wait…')));
        signature=undefined;
        try { await dispatch({action,id,token}); }
        finally {
          busy=false;
          if (visible) void refresh(++epoch);
        }
      });
    }
    function render(state) {
      root.replaceChildren();
      if (state.status!=='ready') {
        root.append(element('p','app-view-secondary',state.status==='denied' ?
          t('Windows denied notification access. Check notification privacy settings.') :
          state.status==='unsupported' ? t('Windows notification access is unavailable in this configuration.') :
          t('Show recent Windows notifications while this view is open. Only app names are shown until you tap.')));
        root.append(control(t('Enable for this session'),'enable'));
        return;
      }
      const bar=element('div','desktop-actions');
      bar.append(control(t('Disable and clear'),'disable'),control(state.private?t('Show details'):t('Hide details'),'privacy'));
      for (const item of state.muted) bar.append(control(t('Unmute') + ' · ' + item.name,'unmute',item.id));
      root.append(bar);
      if (!state.rows.length) root.append(element('p','app-view-secondary',t('No recent notifications.')));
      for (const row of [...state.rows].sort((a,b)=>Number(!!b.caller)-Number(!!a.caller))) {
        const card=element('article','app-view-capability desktop-card');
        const text=element('div');
        card.append(text);
        if (row.hidden) {
          text.append(control(row.name,'reveal',row.key));
        } else {
          if (row.icon) {
            const icon=element('img');
            icon.width=icon.height=32;
            icon.src=row.icon;
            icon.alt='';
            card.prepend(icon);
          }
          text.append(element('strong','',row.name + ' · ' + new Date(row.at).toLocaleTimeString()));
          if (row.caller) {
            text.append(element('p','',t('Incoming call') + ' · ' + row.caller));
            if (row.token) card.append(control(t('Answer'),'answer',row.key,row.token),control(t('Decline'),'decline',row.key,row.token));
          } else {
            text.append(element('p','',row.sender),element('p','app-view-secondary',row.text));
          }
        }
        card.append(control(t('Mute app'),'mute',row.key));
        root.append(card);
      }
    }
    async function refresh(version) {
      let state;
      try {state=await read();} catch {state=null;}
      if (!visible || epoch!==version) return;
      const next=JSON.stringify(state);
      if (signature!==next) {
        signature=next;
        render(state || {status:'unsupported'});
      }
      if (state?.status==='ready') timer=setTimeout(()=>refresh(version),1500);
    }
    function setVisible(value) {
      if (visible===value) return;
      visible=value;
      ++epoch;
      clearTimeout(timer);
      root.replaceChildren();
      signature=undefined;
      if (visible) void refresh(epoch);
      else void dispatch({action:'pause'},true);
    }
    return {setVisible,destroy:()=>setVisible(false)};
  }
  window.LastraNotifications={mount};
}
