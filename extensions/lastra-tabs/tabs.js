'use strict';

function site(tab) {
  if (!tab || tab.incognito || tab.pendingUrl || tab.status === 'unloaded') return;
  try {
    const url = new URL(tab.url);
    if (url.protocol === 'https:' && !url.username && !url.password && url.origin.length <= 256) return url.origin;
  } catch { /* Internal tabs have no shareable origin. */ }
}

function tabBridge(api,allowed,alive) {
  let previous,revision,used;
  async function scan() {
    const tabs = await api.tabs.query({windowType:'normal'});
    const focused = await api.windows.getLastFocused({windowTypes:['normal']});
    const active = tabs.find(tab => tab.active && tab.windowId === focused.id);
    const shared = tabs.filter(tab => allowed.has(site(tab))).map(tab => ({
      id:tab.id,windowId:tab.windowId,origin:site(tab),title:(tab.title || '').slice(0,120),active:tab === active,
      pinned:!!tab.pinned,audible:!!tab.audible,muted:!!tab.mutedInfo?.muted,
    })).sort((a,b) => Number(b.active)-Number(a.active) || Number(b.audible)-Number(a.audible) ||
      Number(b.pinned)-Number(a.pinned) || a.id-b.id).slice(0,100);
    // Even an unshared active tab invalidates a previous selection. Never send its details.
    const signature = JSON.stringify([focused.id,active?.id,active?.url,active?.pendingUrl,shared]);
    if (signature !== previous) {
      previous = signature;
      revision = crypto.randomUUID();
    }
    return {revision,tabs:shared};
  }

  async function apply({action,id,revision:expected}) {
    const state = await scan();
    if (!alive() || !expected || state.revision !== expected || expected === used) return false;
    const target = state.tabs.find(tab => tab.id === id);
    if (!target || !allowed.has(target.origin)) return false;
    used = expected;
    previous = null;
    if (action === 'open') await api.tabs.create({url:target.origin + '/'});
    else if (action === 'mute') await api.tabs.update(id,{muted:!target.muted});
    else if (action === 'switch') {
      const updated = await api.tabs.update(id,{active:true});
      if (!alive() || updated?.windowId !== target.windowId || site(updated) !== target.origin) return false;
      await api.windows.update(target.windowId,{focused:true});
    } else return false;
    return true;
  }
  return {scan,apply};
}

if (typeof module !== 'undefined') module.exports = {site,tabBridge};
