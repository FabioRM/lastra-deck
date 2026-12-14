'use strict';

{
  const {element}=window.LastraWidgetComponents;
  const {t}=window.LastraI18n;
  function button(label,run,available=true) {
    const node=element('button','',label);
    node.type='button';
    node.disabled=!available;
    node.onclick=run;
    return node;
  }
  function mount(root,read,change) {
    const page=element('section','linked-account');
    const config=button(t('Edit tool mappings'),()=>change({action:'configure'}));
    const refresh=button(t('Refresh'),()=>feed.reload());
    const header=element('header','');
    header.append(config,refresh);
    const title=element('strong','');
    const notice=element('output','');
    const controls=element('div','linked-account');
    page.append(header,title,notice,controls);
    root.append(page);
    let current,dial,clock,serial=0;
    function updateClock(context) {
      if (!clock) return;
      clock.hidden=!context?.timecode;
      clock.textContent=context?.timecode??'';
    }
    function stop() {
      serial++;
      current=null;
      dial?.cancel();
      controls.replaceChildren();
      notice.textContent=title.textContent='';
      void change({action:'stop'},true);
    }
    function render(data) {
      if (data.status==='loading') return;
      if (data.status!=='ready') {
        if (current) stop();
        title.textContent=data.status==='invalid'?t('Check the mapping file and refresh.'):
          t('Focus Premiere Pro, Resolve, Photoshop, Illustrator or Blender.');
        return;
      }
      const context=data.context;
      const position=context?.timecode ? [context.timecode,context.motion==='changed'?t('Playhead moved'):
        context.motion==='still'?t('Position unchanged'):null].filter(Boolean).join(' · ') :
        Number.isFinite(context?.seconds)?context.seconds.toFixed(3)+' s':'';
      title.textContent=[data.app,context?.project,context?.sequence,position].filter(Boolean).join(' · ');
      updateClock(context);
      if (current===data.token) return;
      if (current) {
        const label=title.textContent;
        stop();
        title.textContent=label;
      }
      current=data.token;
      const version=serial;
      let tool=-1,amount=0,waiting=false,turning=false;
      const toolBar=element('header','');
      const panel=element('section','creative-controls');
      const steps=element('div','');
      const value=element('output','');
      const slider=element('input','');
      slider.type='range';slider.min='-10';slider.max='10';slider.step='1';
      dial=window.LastraVirtualDial.createDial({step:2,defaultLevel:50},t('Relative steps'));
      clock=element('span','creative-timecode');
      dial.axis.querySelector('.widget-dial-face').append(clock);
      updateClock(context);
      function show(delta) {
        amount=Math.max(-10,Math.min(10,delta));
        slider.value=String(amount);
        value.textContent=t('Relative steps')+' · '+(amount>0?'+':'')+amount;
        dial.show(50+amount*5,value.textContent);
      }
      async function send(command) {
        if (waiting || version!==serial) return;
        waiting=true;
        const result=await change({...command,token:data.token},true);
        if (version!==serial) return;
        waiting=false;
        notice.textContent=result?.ok?t('Steps sent')+' · '+result.sent:t('Stopped. Check the target window and key bindings.');
      }
      function submit(delta) {
        show(0);
        if (delta && tool>=0) void send({action:'step',index:tool,delta});
      }
      dial.bind({
        begin(){turning=true;show(0);},
        step(delta){if (turning) show(amount+delta);else submit(delta);},
        tap(){show(0);},
        set(level){submit(Math.round((level-50)/5));},
        cancel(){turning=false;show(0);},
        release(){turning=false;submit(amount);},
      });
      slider.oninput=()=>show(slider.valueAsNumber);
      slider.onchange=()=>submit(amount);
      slider.onpointercancel=()=>show(0);
      steps.append(value,slider,element('p','',t('Release to send up to ten steps.')));
      panel.append(dial.axis,steps);
      function select(index) {
        dial.cancel();show(0);
        tool=index;
        panel.hidden=index<0;
        if (index<0) return;
        const name=t(data.tools[index].name);
        slider.setAttribute('aria-label',name);
        dial.setLabel(name);
        [...toolBar.children].forEach((item,i)=>item.setAttribute('aria-pressed',String(i===index)));
      }
      data.tools.forEach((item,index)=>{
        const node=button(t(item.name),()=>select(index),item.enabled);
        node.title=item.down+' / '+item.up;
        toolBar.append(node);
      });
      select(data.tools.findIndex(item=>item.enabled));
      controls.append(toolBar,panel);
      for (const group of data.groups) {
        const row=element('header','');
        row.append(element('strong','',t(group.name)));
        for (const key of group.keys) row.append(button(key.name,()=>send({action:'tap',id:key.id}),key.enabled));
        controls.append(row);
      }
      const ids=element('details','');
      ids.append(element('summary','',t('Available key IDs')));
      for (const key of data.keys) ids.append(element('p','',key.id+' · '+key.label));
      controls.append(ids);
    }
    const feed=window.createVisibleFeed(read,render,{interval:data=>data.context?.timecode?400:data.context?650:1500});
    return {setVisible(value){feed.setVisible(value);if (!value) stop();},destroy(){feed.destroy();stop();page.remove();}};
  }
  window.LastraCreativeWorkspace={mount};
}
