'use strict';

{
  const {element,button}=window.LastraDom;
  const {t}=window.LastraI18n;
  function mount(root,read,change) {
    const list=element('section','desktop-cards'), result=element('p','app-view-secondary');
    root.append(list,result);
    let waiting=false,visible=false,previous;
    function render(view) {
      const signature=JSON.stringify(view);
      if (previous===signature) return;
      previous=signature;
      list.replaceChildren();
      if (view?.status!=='ready') {
        list.append(element('p','app-view-secondary',view?.status==='loading'?t('Please wait…'):t('Unavailable')));
        return;
      }
      for (const {id,state,monitor,revision} of view.rows) {
        const card=element('article','app-view-capability desktop-card');
        const text=element('div');
        const connected=state==='connected';
        const label=connected?(id==='sunshine'?t('Streaming'):t('Connected')):state==='offline'?t('Offline'):
          state==='unknown'?t('No recent session information'):t('Unavailable');
        text.append(element('strong','',id==='sunshine'?'Sunshine':'Tailscale'),
          element('p','app-view-secondary',[label,monitor].filter(Boolean).join(' · ')));
        card.append(text);
        if (revision) {
          const disconnect=button(t('Disconnect'),async()=>{
            if (!visible || waiting || previous!==signature) return;
            waiting=true;
            disconnect.disabled=true;
            try {
              const reply=await change({action:'disconnect',id,revision},true);
              if (visible) result.textContent=reply?.ok?t('Request sent. Checking connection…'):t('Not confirmed');
            } finally {
              waiting=false;
              disconnect.disabled=false;
              feed.reload();
            }
          });
          card.append(disconnect);
        } else if (connected) text.append(element('p','app-view-secondary',t('To disconnect, configure Sunshine in Connected accounts.')));
        list.append(card);
      }
    }
    const feed=window.createVisibleFeed(read,render,{interval:15000});
    function setVisible(next) {
      visible=next;
      feed.setVisible(next);
      if (!visible) {list.replaceChildren();result.textContent='';previous=undefined;}
    }
    return {setVisible,destroy(){setVisible(false);feed.destroy();}};
  }
  window.LastraRemoteAccess={mount};
}
