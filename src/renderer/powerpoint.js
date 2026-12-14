'use strict';

{
  function zoomProvider(api) {
    if (!api?.powerPoint || !api.onPowerPointFocus) return;
    let active = false, timer, reading, blocked = false, revision = 0;
    const users = new Set();
    function publish(sample) { for (const user of users) user(sample); }
    function available() { return users.size && active && !blocked && !document.hidden; }
    async function refresh() {
      clearTimeout(timer);
      if (!available() || reading) return;
      const ticket = revision;
      try {
        reading = api.powerPoint({scope:'editor',action:'read'});
        const sample = await reading;
        if (ticket===revision && available()) publish(sample);
      } catch { publish(null); }
      finally {
        reading = null;
        if (available()) timer = setTimeout(refresh,1700);
      }
    }
    function sync() {
      revision++;
      clearTimeout(timer);
      if (!available()) publish(null);
      else void refresh();
    }
    api.onPowerPointFocus(value=>{ active = value; sync(); });
    document.addEventListener('visibilitychange',sync);
    document.addEventListener('lastra:session-blocked',event=>{blocked=event.detail; sync();});
    return {
      subscribe(listener) {
        users.add(listener);
        if (users.size===1) {
          const ticket = ++revision;
          api.powerPoint({scope:'editor',action:'active'}).then(value=>{
            if (ticket===revision) { active = value===true; sync(); }
          }).catch(()=>{});
        }
        return ()=>{ users.delete(listener); if (!users.size) sync(); };
      },
      async write(id,value) {
        const ticket = revision;
        if (reading) await reading;
        if (!available() || ticket!==revision) return null;
        clearTimeout(timer);
        try {
          const result = await api.powerPoint({scope:'editor',action:'zoom',id,value});
          if (available() && ticket===revision) { publish(result); return result; }
        } finally { if (available()) timer = setTimeout(refresh,1700); }
      },
    };
  }
  window.LastraPowerPoint = {zoomProvider};

  const dialog = document.getElementById('ppt-show');
  if (dialog && window.lastra?.powerPoint) {
    const byId = id=>document.getElementById('ppt-'+id);
    const t = label=>window.LastraI18n.t(label);
    const notes = byId('notes');
    const actions = ['previous','black','next'];
    let timer, snapshot, busy = false, generation = 0;
    function draw(sample) {
      snapshot = sample;
      byId('position').textContent = sample ? sample.index+' / '+sample.total : '—';
      byId('clock').textContent = sample ? Math.floor(sample.elapsed/60)+':'+String(sample.elapsed%60).padStart(2,'0') : '—';
      byId('status').textContent = !sample ? t('Start a single PowerPoint slide show to enable controls.')
        : sample.black ? t('Black screen') : t('Slide');
      byId('black').setAttribute('aria-pressed',String(Boolean(sample?.black)));
      byId('black').textContent = t(sample?.black?'Resume show':'Black screen');
      byId('previous').disabled = !sample || sample.black || sample.index<=1;
      byId('next').disabled = !sample || sample.black || sample.index>=sample.total;
      byId('black').disabled = !sample;
      const text = notes.checked && sample ? sample.notes || t('No speaker notes available.') : '';
      if (text!==byId('text').textContent) {
        byId('text').textContent = text;
        byId('text').scrollTop = 0;
      }
      byId('text').hidden = !text;
    }
    async function perform(action='read') {
      if (!dialog.open || document.hidden || busy || (action!=='read' && !snapshot)) return;
      const ticket = generation;
      busy = true;
      clearTimeout(timer);
      try {
        const sample = await window.lastra.powerPoint({scope:'show',action,id:snapshot?.id,notes:notes.checked});
        if (ticket===generation && dialog.open) draw(sample?.kind==='show'?sample:null);
      } catch { if (ticket===generation) draw(null); }
      finally {
        if (ticket===generation) {
          busy = false;
          if (dialog.open) timer = setTimeout(perform,snapshot?1000:2400);
        }
      }
    }
    for (const action of actions) byId(action).onclick = ()=>void perform(action);
    notes.onchange = ()=>{ draw(snapshot); void perform(); };
    byId('close').onclick = ()=>dialog.close();
    function reset() {
      generation++;
      busy = false;
      clearTimeout(timer);
      notes.checked = false;
      draw(null);
    }
    dialog.onclose = ()=>{ if (!dialog.open) reset(); };
    document.addEventListener('lastra:session-blocked',event=>{ if (event.detail) { reset(); dialog.close(); } });
    document.addEventListener('visibilitychange',()=>{ if (document.hidden) { reset(); dialog.close(); } });
    window.LastraPowerPoint.open = ()=>{ reset(); dialog.showModal(); void perform(); };
  }
}
