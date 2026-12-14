'use strict';

{
  const {element}=window.LastraWidgetComponents;
  const {t}=window.LastraI18n;
  function mount(root,read,change) {
    const rows=new Map();
    const grid=element('section','power-content');
    const status=element('p','app-view-secondary');
    root.append(status,grid);
    function make(item) {
      const node=element('article','power-card');
      const detail=element('output','');
      const feedback=element('p','');
      node.append(element('strong','',item.name+' · '+item.kind.toUpperCase()),detail,feedback);
      const slider=element('input','');
      slider.type='range';
      slider.min='0';
      slider.max='127';
      slider.setAttribute('aria-label',item.name);
      slider.className='surface-fader';
      let sending=false,next,dragging=false,until=0;
      async function send() {
        if (sending || next===undefined || !node.isConnected) return;
        const value=next;
        next=undefined;
        sending=true;
        const ok=await change({name:item.name,value},true);
        if (!ok) feedback.textContent=t('Unavailable');
        sending=false;
        if (next!==undefined) setTimeout(send,32);
      }
      slider.onpointerdown=()=>{dragging=true;};
      slider.onpointerup=slider.onpointercancel=slider.onblur=()=>{dragging=false;};
      slider.oninput=()=>{
        next=slider.valueAsNumber;
        until=Date.now()+400;
        void send();
      };
      node.append(slider);
      grid.append(node);
      return {node,update(data) {
        slider.hidden=!data.fader;
        slider.disabled=data.status!=='ready';
        if (Number.isInteger(data.value) && !dragging && Date.now()>until) slider.value=String(data.value);
        detail.textContent=slider.disabled?t('Connecting…'):data.fader?
          (Number.isInteger(data.value)?t('Feedback')+' · '+data.value+' / 127':t('Waiting for feedback')):t('Connected');
        feedback.textContent=data.rejected?t('Last input unavailable on this page.'):'';
      }};
    }
    function render(data) {
      const items=data?.items??[];
      for (const [name,row] of rows) if (!items.some(item=>item.name===name)) {
        row.node.remove();rows.delete(name);
      }
      for (const item of items) {
        if (!rows.has(item.name)) rows.set(item.name,make(item));
        rows.get(item.name).update(item);
      }
      status.textContent=items.length?'':t('Enable devices in Settings → External controls.');
    }
    const feed=window.createVisibleFeed(read,render,{interval:data=>data.items?.some(row=>row.fader)?250:1500});
    return {setVisible(value){feed.setVisible(value);if (!value) render({});},destroy(){feed.destroy();render({});}};
  }
  window.LastraSurfaces={mount};
}
