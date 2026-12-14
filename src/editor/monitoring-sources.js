'use strict';

{
  const {t}=window.LastraI18n;
  const get=id=>document.getElementById('monitoring-'+id);
  const api=window.lastraEditor;
  const source=get('source'),batteries=get('batteries'),save=get('apply'),refresh=get('refresh'),report=get('report');
  const descriptions={off:'Off',waiting:'Waiting for a reading',available:'Receiving sensor data',missing:'Shared memory unavailable',
    empty:'No matching sensors',denied:'Access denied',invalid:'Unsupported sensor data',stale:'Updates stopped',
    ready:'Devices with battery readings',unavailable:'Device readings unavailable'};
  let ticket=0;
  async function update(settings,initial=false) {
    const id=++ticket;
    save.disabled=refresh.disabled=source.disabled=batteries.disabled=true;
    try {
      const current=await api.monitoringSources(settings);
      if (id!==ticket) return;
      if (initial || settings) {
        source.value=current.source;
        batteries.checked=current.batteries;
      }
      if (!current.supported) { report.textContent=t('Available in Windows panel mode.');return; }
      report.textContent=[source.querySelector('[value="'+current.source+'"]').textContent,t(descriptions[current.state]),
        t('Peripheral batteries'),t(descriptions[current.batteryStatus]),current.count].join(' · ');
      save.disabled=source.disabled=batteries.disabled=false;
    } catch { report.textContent=t('Could not update monitoring settings.'); }
    finally { if (id===ticket) refresh.disabled=false; }
  }
  save.onclick=()=>void update({source:source.value,batteries:batteries.checked});
  refresh.onclick=()=>void update(undefined,source.disabled);
  document.addEventListener('lastra-language',()=>void update());
  void update(undefined,true);
}
