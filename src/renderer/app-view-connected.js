'use strict';

{
  const {element}=window.LastraWidgetComponents;
  const {t}=window.LastraI18n;
  function button(label,click) {
    const node=element('button','',label);
    node.type='button';
    node.onclick=click;
    return node;
  }
  function mount(root,read,change) {
    let visible=false,serial=0,timer;
    const box=element('section','linked-account');
    root.append(box);
    async function update(command) {
      const current=++serial;
      const active=()=>visible && current===serial;
      clearTimeout(timer);
      box.replaceChildren(element('p','',t('Please wait…')));
      try {
        if (command) {
          const success=await change(command,true);
          if (!active()) return;
          if (!success) throw Error();
          if (command.action==='control') return update({action:'read',account:command.account});
        }
        const data=await read();
        if (!active()) return;
        if (data.status==='setup') {
          box.replaceChildren(element('p','',t('Add an account in Settings → Connected accounts.')));
          return;
        }
        if (data.status!=='ready') throw Error();
        const header=element('header','');
        for (const {id,name} of data.accounts) {
          const load=button(name,()=>update({action:'read',account:id}));
          load.setAttribute('aria-pressed',String(id===data.selected));
          header.append(load);
        }
        box.replaceChildren(header);
        if (!data.selected) {
          box.append(element('p','',t('Select an account to load data for 90 seconds.')));
          return;
        }
        header.append(button(t('Clear'),()=>update({action:'clear'})));
        timer=setTimeout(()=>update({action:'clear'}),Math.max(0,90000-(Date.now()-data.at)));
        if (data.account) box.append(element('p','',data.account));
        if (data.limited) box.append(element('p','',t('Some data is unavailable. Check access and permissions.')));
        if (Number.isInteger(data.unread)) box.append(element('strong','',t('Unread')+' · '+data.unread));
        if (!data.items.length && !data.limited) box.append(element('p','',t('No current items.')));
        if (data.broadcast) {
          const chatStates={off:'Chat off',connected:'Chat connected',unavailable:'Chat unavailable'};
          box.append(element('strong','',[t(data.live?'Live':'Offline'),t(chatStates[data.chat])].join(' · ')));
          const preview=element('img','linked-preview');
          preview.hidden=true;
          preview.alt=t('OBS preview');
          const capture=button(t('OBS preview'),async()=>{
            capture.disabled=true;
            const result=await change({action:'preview',account:data.selected},true);
            if (!active()) return;
            preview.hidden=!result?.image;
            if (result?.image) preview.src=result.image;
            capture.textContent=result?.image?t('Refresh preview'):t('OBS unavailable');
            capture.disabled=false;
          });
          header.append(capture,button('OBS',()=>document.getElementById('obs-tab')?.click()));
          box.append(preview);
        }
        const grid=element('div','linked-items');
        for (const item of data.items) {
          const row=element('article','');
          const run=action=>update({action,account:data.selected,item:item.id});
          const open=button(item.name==='Next meeting'?t('Next meeting'):item.name,()=>run('open'));
          if (item.time) open.append(element('small','',new Date(item.time).toLocaleString(window.LastraI18n.language)));
          if (item.detail) open.append(element('small','',item.detail));
          row.append(open);
          if (item.player) row.append(button(t('Open YouTube player'),()=>run('player')));
          if (item.marker) {
            let confirm;
            const mark=button(t('Add marker'),async()=>{
              mark.disabled=true;
              const result=await change({action:'marker',account:data.selected,item:item.id,confirm},true);
              if (!active()) return;
              if (result?.confirm) {
                confirm=result.confirm;
                mark.textContent=t('Confirm marker');
                mark.disabled=false;
              } else mark.textContent=result?.ok?t('Marker added'):t('Refresh to check markers');
            });
            row.append(mark);
          }
          if (item.control) row.append(button(t(item.control),()=>run('control')));
          grid.append(row);
        }
        box.append(grid);
      } catch {
        if (active()) box.replaceChildren(element('p','',t('Connection unavailable. Check the account and permissions.')),
          button(t('Back'),()=>update({action:'clear'})));
      }
    }
    function setVisible(value) {
      if (visible===value) return;
      visible=value;
      if (visible) return void update();
      serial++;
      clearTimeout(timer);
      box.replaceChildren();
      void change({action:'clear'},true);
    }
    return {setVisible,destroy(){setVisible(false);box.remove();}};
  }
  window.LastraLinkedAccounts={mount};
}
