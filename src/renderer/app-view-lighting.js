'use strict';

{
  const {element}=window.LastraWidgetComponents;
  const {t}=window.LastraI18n;
  const events={cpu:'CPU temperature',album:'Album cover',timer:'Timer finished',alert:'Alert'};
  function mount(root,read,change) {
    const box=element('section','linked-account');
    const status=element('p','');
    status.setAttribute('role','status');
    root.append(box,status);
    let version=0,timer;
    function button(label,run) {
      const control=element('button','',label);
      control.type='button';
      control.onclick=run;
      return control;
    }
    const fail=()=>{status.textContent=t('Check the devices and settings. Some steps may have run.');};
    async function show(message='') {
      clearTimeout(timer);
      const ticket=++version;
      box.replaceChildren();
      status.textContent=message;
      let state;
      try {state=await read();} catch {if(ticket===version) fail();return;}
      if (ticket!==version) return;
      async function send(action,extra={}) {
        if (ticket!==version) return;
        for (const control of box.querySelectorAll('button')) control.disabled=true;
        status.textContent=t('Please wait…');
        const result=await change({action,revision:state.revision,...extra},true);
        if (ticket!==version) return;
        if (!result?.ok) return show(t('Check the devices and settings. Some steps may have run.'));
        if (action==='review') {
          const info=element('article','power-card');
          info.append(element('strong','',extra.name),element('span','',result.devices.join(' · ')));
          for (const row of result.channels??[]) info.append(element('span','',row.name+' · '+row.current+'% → '+row.saved+'%'));
          if (result.workspace) info.append(element('span','',[result.workspace,...(result.apps??[])].join(' · ')));
          const controls=element('header','');
          info.append(element('span','',extra.color));
          const apply=button(t('Apply scene'),()=>{
            clearTimeout(timer);
            void send('apply',{name:extra.name,color:extra.color,token:result.token});
          });
          controls.append(apply,button(t('Cancel'),()=>show()));
          info.append(controls);
          box.replaceChildren(info);
          status.textContent=t('Confirm within 15 seconds.');
          timer=setTimeout(()=>show(),15000);
          return;
        }
        return show(action==='apply'?t('Scene applied.'):'');
      }
      const header=element('header','');
      header.append(button(t('Edit scenes'),()=>send('configure')),button(t('Refresh'),()=>show()));
      if (state.port) header.append(button(t('Scan OpenRGB')+' · '+state.port,()=>send('scan')));
      if (state.enabled || state.effects?.some(rule=>rule.enabled)) {
        header.append(button(state.enabled?t('Stop effects'):t('Enable effects'),()=>send(state.enabled?'disable':'enable')));
      }
      box.append(header);
      if (state.status==='invalid' || (!message && state.status==='failed')) fail();
      if (state.status==='paused') status.textContent=t('Lighting paused during games.');
      const grid=element('div','linked-items');
      for (const preset of state.presets??[]) {
        const card=element('article','');
        const color=element('input','');
        color.type='color';
        color.value=preset.color;
        color.setAttribute('aria-label',preset.name);
        const key=button(preset.name,()=>send('review',{name:preset.name,color:color.value}));
        key.append(element('small','',[preset.color,...preset.devices,preset.audio,preset.workspace].filter(Boolean).join(' · ')));
        card.append(key,color);
        grid.append(card);
      }
      box.append(grid);
      for (const rule of state.effects??[]) {
        const toggle=button([t(events[rule.id]),t(rule.enabled?'On':'Off'),rule.color,rule.seconds+' s',...rule.devices].join(' · '),
          ()=>send('toggle',{name:rule.id}));
        toggle.setAttribute('aria-pressed',String(rule.enabled));
        box.append(toggle);
      }
      for (const item of state.devices??[]) box.append(element('span','',[item.name,item.id,item.direct?t('Per-LED colour'):t('Read only')].join(' · ')));
      if (!state.presets?.length) box.append(element('p','',t('Scan devices, then add their IDs to desk-lighting.json.')));
    }
    function hide() {version++;clearTimeout(timer);box.replaceChildren();status.textContent='';}
    return {setVisible(value){if(value) void show();else hide();},destroy:hide};
  }
  window.LastraDeskLighting={mount};
}
