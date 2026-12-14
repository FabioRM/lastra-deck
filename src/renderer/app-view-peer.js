'use strict';

{
  const {element,button}=window.LastraDom;
  const {t}=window.LastraI18n;
  function mount(root,read,change) {
    const status=element('p','app-view-secondary');
    const tabs=element('div','satellite-link');
    const grid=element('div','satellite-grid');
    root.append(status,tabs,grid);
    let visible=false,last,waiting;
    function render(view) {
      const ready=view?.status==='ready';
      status.textContent=[view?.host,ready?t('Connected'):view?.status==='off'
        ? t('Pair the other PC in Settings → Manage devices.') : t('Offline')].filter(Boolean).join(' · ');
      const identity=ready?view.session+view.revision:null;
      if (identity===last) return;
      last=identity;
      tabs.replaceChildren();
      grid.replaceChildren();
      if (!ready) return;
      const run=async (command,outcome)=>{
        if (!visible || waiting || last!==identity) return;
        const token=waiting={};
        if (outcome) outcome.textContent='…';
        const reply=await change({...command,session:view.session,revision:view.revision},true);
        if (waiting!==token) return;
        waiting=null;
        if (!visible || last!==identity) return;
        if (outcome) outcome.textContent=reply?.ok?t('Completed'):t('Not confirmed');
        feed.reload();
      };
      for (const page of view.pages) {
        const tab=button(page.name,()=>void run({action:'page',page:page.id}));
        tab.disabled=page.id===view.selected;
        tabs.append(tab);
      }
      if (!view.buttons.length) grid.append(element('p','',t('No compatible keys here.')));
      view.buttons.forEach((text,index)=>{
        const tile=element('article','satellite-tile');
        const outcome=element('output','satellite-caption');
        const key=button('',()=>void run({action:'press',index},outcome),{className:'satellite-tap'});
        key.append(element('span','satellite-caption',view.host),element('span','',text),outcome);
        tile.append(key);
        grid.append(tile);
      });
    }
    const feed=window.createVisibleFeed(read,render,{interval:state=>state?.status==='ready'?3000:10000});
    function setVisible(next) {
      if (visible===next) return;
      visible=next;
      feed.setVisible(next);
      if (!next) {
        waiting=null;
        render(null);
        void change({action:'leave'},true);
      }
    }
    return {setVisible,destroy(){setVisible(false);feed.destroy();}};
  }
  window.LastraPeerDeck={mount};
}
