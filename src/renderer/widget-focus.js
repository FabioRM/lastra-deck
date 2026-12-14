'use strict';

{
  const { element, button } = window.LastraDom;
  const labels = { muted: 'MIC MUTED', live: 'ON AIR', recording: 'RECORDING' };
  const t = value => window.LastraI18n?.t(value) ?? value;
  const watches = new Map();
  const flags = new Set();
  const dismissed = new Set();
  let active;
  let strip;
  let expiry;
  let mutedUntil = 0;

  let external = '';
  let externalTimer;
  const externalLabels = {focus:'Focus',break:'Break',live:'ON AIR',muted:'MIC MUTED'};

  function externalBanner(id) {
    clearTimeout(externalTimer);
    external = id === 'clear' ? '' : id;
    if (external) externalTimer = setTimeout(() => externalBanner('clear'),60000);
    paint();
    return true;
  }

  function link(kind,id) {
    if (document.hidden) return false;
    if (kind === 'banner' && (id === 'clear' || Object.hasOwn(externalLabels,id))) return externalBanner(id);
    if (kind !== 'widget' || active) return false;
    const matches = [...document.querySelectorAll('.widget-expandable[data-widget-id]')]
      .filter(root => root.dataset.widgetId === id && root.getClientRects().length &&
        !root.closest('[hidden], [inert]') && getComputedStyle(root).visibility === 'visible');
    if (matches.length !== 1) return false;
    matches[0].querySelector(':scope > .widget-expand')?.click();
    return active?.wrapper === matches[0];
  }

  function paint() {
    const enabled = new Set(watches.values());
    const signals = Object.keys(labels).filter(key => enabled.has(key) && flags.has(key) && !dismissed.has(key));
    if ((!signals.length && !external) || document.hidden) {
      strip?.remove();
      strip = null;
      return;
    }
    const host = active?.dialog ?? document.getElementById('stage');
    if (!host) return;
    if (!strip) {
      strip = button('', () => {
        for (const signal of strip.dataset.signals.split(' ')) dismissed.add(signal);
        externalBanner('clear');
      }, { className: 'widget-status-strip', title: t('Dismiss until the status changes') });
      strip.setAttribute('aria-live', 'polite');
    }
    const key = signals.join(' ');
    if (strip.dataset.signals !== key || strip.dataset.external !== external) {
      strip.dataset.external = external;
      strip.dataset.signals = key;
      const messages = signals.map(signal => t(labels[signal]));
      if (external) messages.push(t('Deck link') + ' · ' + t(externalLabels[external]));
      strip.textContent = messages.join('  ·  ');
    }
    if (strip.parentNode !== host) host.append(strip);
  }

  function flag(key, value) {
    if (value === flags.has(key)) return;
    if (value) flags.add(key);
    else { flags.delete(key); dismissed.delete(key); }
    paint();
  }

  function expire() {
    expiry = undefined;
    if (!watches.size) return;
    const remaining = mutedUntil - Date.now();
    if (remaining > 0) expiry = setTimeout(expire, Math.min(3000, remaining));
    else flag('muted', false);
  }

  function audio(sample) {
    const inputs = sample?.inputs ?? [];
    const muted = inputs.length ? inputs.every(input => input.muted === true) : sample?.microphone?.muted === true;
    const now = Date.now();
    mutedUntil = muted && Number.isFinite(sample?.sampledAt) && sample.sampledAt <= now ? sample.sampledAt + 3000 : 0;
    if (!watches.size) return;
    flag('muted', mutedUntil > now);
    if (!expiry && mutedUntil > now) expire();
  }

  function obs(sample) {
    const connected = sample?.status === 'connected';
    flag('live', connected && sample.streaming?.active === true);
    flag('recording', connected && sample.recording?.active === true);
  }

  function restore() {
    if (!active) return;
    const { dialog, tile, wrapper, expand } = active;
    active = undefined;
    wrapper.prepend(tile);
    if (dialog.open) dialog.close();
    dialog.remove();
    paint();
    if (expand.isConnected) expand.focus({ preventScroll: true });
    queueMicrotask(() => document.dispatchEvent(new Event('lastra:widget-focus')));
  }

  function show(tile, wrapper, expand, name) {
    if (active || document.hidden || !wrapper.isConnected || document.querySelector('dialog[open]')) return;
    const dialog = element('dialog', 'widget-focus');
    dialog.setAttribute('aria-label', name);
    const toolbar = element('header', 'widget-focus-tools');
    toolbar.append(button(t('Back to layout'), restore), element('strong', '', name));
    for (const [id,label] of [['page-directory-open','Pages'],['home-page','Home'],['quick-tools-open','Tools']]) {
      const target = document.getElementById(id);
      if (!target || target.disabled || target.hidden || !target.checkVisibility()) continue;
      toolbar.append(button(t(label), () => { restore(); target.click(); }));
    }
    dialog.append(toolbar, tile);
    dialog.addEventListener('cancel', event => { event.preventDefault(); restore(); });
    dialog.addEventListener('close', () => { if (active?.dialog === dialog) restore(); });
    document.body.append(dialog);
    active = { dialog, tile, wrapper, expand };
    dialog.showModal();
    paint();
    document.dispatchEvent(new Event('lastra:widget-focus'));
  }

  function decorate(widget, instance, name) {
    const { expandable, banner } = instance;
    if (!expandable && !banner) return widget;
    const tile = widget.root;
    const root = expandable ? element('div', 'widget-expandable') : tile;
    if (expandable) {
      const expand = button('⛶', () => show(tile, root, expand, name), {
        className: 'widget-expand', title: t('Expand widget'), label: t('Expand widget') + ' · ' + name,
      });
      root.append(tile, expand);
    }
    return {
      root,
      setVisible(value) {
        if (!value && active?.tile === tile) restore();
        if (banner) {
          if (value) watches.set(tile, banner);
          else watches.delete(tile);
          if (!watches.size) {
            clearTimeout(expiry);
            expiry = undefined;
            dismissed.clear();
          } else if (banner === 'muted') {
            flag('muted', mutedUntil > Date.now());
            if (!expiry && flags.has('muted')) expire();
          }
          paint();
        }
        widget.setVisible(value);
      },
    };
  }

  document.addEventListener('visibilitychange', () => { if (document.hidden) restore(); paint(); });
  document.addEventListener('lastra:session-blocked', event => { if (event.detail) { restore(); externalBanner('clear'); } });
  window.LastraWidgetFocus = { audio, obs, decorate, restore, link, includes: node => !active || active.wrapper === node || node.contains(active.wrapper) };
}
