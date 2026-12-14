'use strict';

{
  const { element, button } = window.LastraDom;
  const t = value => window.LastraI18n?.t(value) ?? value;

  function frame({type,settings}, api = window.lastra) {
    const camera = type === 'camera-snapshot';
    const idle = type === 'idle';
    const kind = idle ? 'idle' : camera ? 'camera' : 'frame';
    const root = element('article',idle ? 'frame-idle' : 'lastra-widget frame-widget');
    const status = element('span','frame-status');
    const layer = element('div','frame-layer');
    const refresh = button(t('Snapshot'),() => void load());
    let active = false, generation = 0, index = 0, timer, current, pending;
    root.append(layer);
    if (!idle) root.append(status);
    if (camera) {
      refresh.classList.add('frame-refresh');
      root.append(refresh);
    }
    function release(node) {
      if (!node) return;
      node.onload = node.onloadeddata = node.onerror = null;
      node.pause?.();
      URL.revokeObjectURL(node.src);
      node.removeAttribute('src');
      node.load?.();
      node.remove();
    }
    function later(ms) {
      if (!camera && active) timer = setTimeout(() => void load(),ms);
    }
    function failed(setup = false) {
      release(pending);
      pending = null;
      status.textContent = t(setup ? 'Configure this slot in widget sources' : current ? 'Refresh failed · previous image' : 'Media unavailable');
      refresh.disabled = false;
    }
    async function load() {
      if (!active || !api?.readFrame || pending) return;
      const request = ++generation;
      refresh.disabled = true;
      status.textContent = t('Loading…');
      clearTimeout(timer);
      try {
        const data = await api.readFrame(kind,settings.slot,index);
        if (!active || generation !== request) return;
        if (data?.status !== 'ready') {
          failed(data?.status === 'setup');
          if (data?.status === 'busy') later(2000);
          else if (data?.status !== 'setup') { index++; later(30000); }
          return;
        }
        const video = data.mime.startsWith('video/');
        const node = pending = document.createElement(video ? 'video' : 'img');
        node.className = (idle ? data.fit : settings.fit) === 'fit' ? 'frame-fit' : 'frame-fill';
        node.draggable = false;
        if (video) {
          node.loop = node.muted = node.defaultMuted = node.playsInline = true;
          node.preload = 'auto';
        } else node.alt = '';
        const ready = () => {
          if (pending !== node || request !== generation) return;
          release(current);
          pending = null;
          current = node;
          layer.replaceChildren(node);
          status.textContent = camera ? new Date().toLocaleTimeString() : '';
          refresh.disabled = false;
          if (video) void node.play().catch(() => {
            if (current === node) status.textContent = t('Playback unavailable');
          });
          if (data.total > 1) {
            index = (index + 1) % data.total;
            later((idle ? data.interval : settings.interval) * 1000);
          }
        };
        node.onerror = () => {
          if (pending !== node) return;
          failed();
          if (data.total > 1) { index++; later(5000); }
        };
        if (video) node.onloadeddata = ready;
        else node.onload = ready;
        node.src = URL.createObjectURL(new Blob([data.bytes],{type:data.mime}));
      } catch { if (request === generation) failed(); }
    }

    return {root,setVisible(visible) {
      if (active === visible) return;
      active = visible;
      generation++;
      clearTimeout(timer);
      if (!visible) {
        release(pending);
        release(current);
        current = pending = null;
        status.textContent = '';
        return;
      }
      refresh.disabled = !api?.readFrame;
      if (!api?.readFrame) status.textContent = t('Preview only');
      else if (!camera) void load();
    }};
  }

  window.LastraFrames = {frame,renderers:{'media-frame':frame,'camera-snapshot':frame}};
}
