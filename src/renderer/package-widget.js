'use strict';

{
  const {element,button} = window.LastraDom;
  const t = text => window.LastraI18n?.t(text) ?? text;
  const location = new URL('package-frame.html',document.currentScript.src).href;
  const failures = new Map();

  // Project only display values from the built-in adapter. Never forward a
  // raw feed, session handle, artwork URL, IPC method or arbitrary DOM.
  function display(root, media) {
    const read = selector => [...root.querySelectorAll(selector)].filter(n=>!n.hidden)
      .map(n=>n.textContent.slice(0,200)).slice(0,8);
    const gauge = root.querySelector('meter:not([hidden])');
    const line = root.querySelector('.widget-graph-line')?.getAttribute('d');
    return {
      heading:read('.widget-title').join(' '),
      value:read('.widget-info-value,.widget-stat').join(' '),
      lines:read('.widget-list li,.widget-info-row').join('\n'),
      note:read('.widget-source,.widget-badge').filter(Boolean).join(' · '),
      gauge:gauge && {max:gauge.max,value:gauge.value},
      line:line?.length < 32768 ? line : undefined,
      buttons:media ? [...root.querySelectorAll('.widget-actions button')].map(control=>({
        label:control.getAttribute('aria-label'),disabled:control.disabled,icon:control.textContent,
      })) : undefined,
    };
  }

  function create(instance, build) {
    const {id,type,isolation} = instance;
    const root = element('article','lastra-widget package-widget');
    const slot = element('div','package-slot');
    root.append(slot);
    const media = type === 'now-playing';
    const compatible = isolation.version === 1 && Object.hasOwn(window.LastraWidgetPackages.capabilities,type) &&
      isolation.scope === window.LastraWidgetPackages.capabilities[type];
    let visible = false, release, retry;

    function stop() {
      clearTimeout(retry);
      release?.();
      release = undefined;
      slot.replaceChildren();
    }
    function failed() {
      stop();
      if (!visible) return;
      const count = (failures.get(id) ?? 0) + 1;
      if (failures.size >= 256) failures.delete(failures.keys().next().value);
      failures.set(id,count);
      if (compatible && count < 2) {
        retry = setTimeout(start,500);
        return;
      }
      const restart = button(t('Restart widget'),()=>{
        failures.delete(id);
        start();
      });
      const remove = button(t('Hide widget'),()=>{
        stop();
        slot.append(element('span','',t('Remove permanently in the widget editor.')),restart);
      });
      slot.append(element('span','',compatible ? t('Widget stopped') : t('Incompatible package bridge.')),restart,remove);
    }
    function start() {
      stop();
      if (!visible) return;
      if (!compatible || failures.get(id) >= 2) return failed();
      const frame = document.createElement('iframe');
      frame.title = t(window.LastraWidgetLayout.catalog[type].name);
      frame.setAttribute('sandbox','allow-scripts');
      frame.referrerPolicy = 'no-referrer';
      frame.src = location;
      let adapter, observer, port, deadline, sending, dirty, revision = 0, target;
      const dispose = () => {
        clearTimeout(deadline);
        frame.onload = null;
        frame.remove();
        observer?.disconnect();
        port?.close();
        adapter?.setVisible(false);
      };
      release = dispose;
      function watch() {
        clearTimeout(deadline);
        deadline = setTimeout(failed,5000);
      }
      function publish() {
        if (release !== dispose) return;
        if (sending) { dirty = true; return; }
        sending = true;
        dirty = false;
        watch();
        try {
          target = adapter.mediaRevision?.();
          port.postMessage({...display(adapter.root,media),version:1,type:'display',revision:++revision});
        } catch { failed(); }
      }
      frame.onload = () => {
        // Moving an expandable tile into its dialog reloads the iframe.
        port?.close();
        observer?.disconnect();
        adapter?.setVisible(false);
        adapter = undefined;
        sending = false;
        const channel = new MessageChannel();
        port = channel.port1;
        watch();
        port.onmessage = ({data}) => {
          if (port !== channel.port1 || release !== dispose) return;
          if (data?.version !== 1) return failed();
          if (data.type === 'ready' && !adapter) {
            try {
              adapter = build();
              adapter.setVisible(true);
              observer = new MutationObserver(publish);
              observer.observe(adapter.root,{childList:true,subtree:true,characterData:true,attributes:true});
              publish();
            } catch { failed(); }
          } else if (data.type === 'shown' && revision === data.revision && sending) {
            clearTimeout(deadline);
            sending = false;
            frame.dataset.ready = 'true';
            if (dirty) publish();
          } else if (media && data.type === 'media' && revision === data.revision && !sending && adapter &&
                     !document.hidden && frame.isConnected && !frame.closest('[hidden],[inert]') &&
                     target === adapter.mediaRevision() && [0,1,2].includes(data.index)) {
            const control = adapter.root.querySelectorAll('.widget-actions button')[data.index];
            if (control && !control.disabled) control.click();
          }
        };
        frame.contentWindow.postMessage('lastra-widget-v1','*',[channel.port2]);
      };
      watch();
      slot.append(frame);
    }
    return {root,setVisible(value) {
      if (visible === value) return;
      visible = value;
      if (value) start();
      else stop();
    }};
  }
  window.LastraPackageWidget = {create};
}
