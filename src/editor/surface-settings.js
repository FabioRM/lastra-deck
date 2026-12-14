'use strict';

{
  const {t}=window.LastraI18n;
  const dialog=document.getElementById('surfaces');
  const get=id=>document.getElementById('surfaces-'+id);
  const list=get('devices-list'),status=get('status'),devices=get('devices');
  let session=0,refresh;
  const labels={off:'Off',ready:'Connected',starting:'Connecting…',failed:'Unavailable'};
  async function load(command={action:'list'}) {
    const current=++session;
    clearTimeout(refresh);
    status.textContent=t('Please wait…');
    try {
      const result=await window.lastraEditor.surfaces(command);
      if (current!==session || !dialog.open) return;
      if (result.hardware) {
        const example={version:1,devices:[{kind:'midi',name:'Deck',input:result.hardware.inputs[0]??'USB MIDI',channel:1,
          bindings:[{type:'note',number:36,mode:'tap',key:result.keys?.[0]?.id??'key-id'}]}]};
        devices.textContent=JSON.stringify({...result.hardware,microphones:result.microphones,keys:result.keys},null,2)+
          '\n\n'+t('Example mapping')+'\n'+JSON.stringify(example,null,2);
      }
      if (!result.ok) throw Error();
      if (command.action==='configure') {status.textContent=t('Save the mappings and refresh.');return;}
      list.replaceChildren();
      status.textContent=!result.allowed?t('Available in panel mode.'):result.items.length?'':t('No external controls configured.');
      for (const item of result.items) {
        const node=document.createElement('article');
        const title=document.createElement('strong');
        title.textContent=item.name+' · '+t(labels[item.status]);
        const details=document.createElement('pre');
        details.textContent=JSON.stringify(item.config,null,2);
        const toggle=document.createElement('button');
        const enabled=['starting','ready'].includes(item.status);
        toggle.disabled=!enabled && !result.allowed;
        toggle.textContent=enabled?t('Release device'):t('Enable for this session');
        toggle.onclick=()=>{
          toggle.disabled=true;
          void load({action:enabled?'disable':'enable',name:item.name,revision:result.revision});
        };
        node.append(title,details,toggle);
        list.append(node);
      }
      if (result.items.some(item=>item.status==='starting')) refresh=setTimeout(()=>load(),600);
    } catch {
      if (current===session) {
        list.replaceChildren();
        status.textContent=t('Check the mapping file and refresh.');
      }
    }
  }
  for (const action of ['list','configure','scan']) get(action).onclick=()=>void load({action});
  document.getElementById('settings-surfaces').onclick=()=>{dialog.showModal();void load();};
  get('close').onclick=()=>dialog.close();
  dialog.onclose=()=>{session++;clearTimeout(refresh);devices.replaceChildren();list.replaceChildren();};
}
