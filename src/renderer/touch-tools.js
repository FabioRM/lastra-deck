'use strict';

{
  function radialLayout(width,height,x,y,count) {
    const size = Math.min(480,width - 16,height - 16);
    const clamp = (point,max) => Math.min(max - size / 2 - 8,Math.max(size / 2 + 8,point));
    const cx = clamp(x,width), cy = clamp(y,height);
    const points = Array.from({length:count},(_,i) => {
      const angle = -Math.PI / 2 + i * Math.PI * 2 / count;
      return {x:cx + Math.cos(angle) * size * 0.335,y:cy + Math.sin(angle) * size * 0.34};
    });
    function pick(px,py) {
      const r = Math.hypot(px - cx,py - cy);
      if (r < size * 0.17 || r > size * 0.5) return -1;
      let best = -1, distance = size * 0.24;
      points.forEach((point,i) => {
        const d = Math.hypot(px - point.x,py - point.y);
        if (d < distance) { best = i; distance = d; }
      });
      return best;
    }
    return {size,cx,cy,points,pick};
  }

  function normalized(bounds,event) {
    const clamp = value => Math.max(0,Math.min(1,value));
    return {x:clamp((event.clientX - bounds.left) / Math.max(1,bounds.width)),
      y:clamp(1 - (event.clientY - bounds.top) / Math.max(1,bounds.height))};
  }

  if (typeof module === 'object') module.exports = {radialLayout,normalized};
  else {
    const {element,button} = window.LastraDom;
    const t = value => window.LastraI18n.t(value);
    let controls, layer, menu;
    const contacts = new Set();
    function cancel() {
      for (const release of contacts) release();
      if (layer) {
        layer.owner.setAttribute('aria-pressed','false');
        for (const {key} of layer.keys) {
          delete key.dataset.layer;
          key.classList.remove('layer-muted');
        }
        layer = null;
      }
      if (menu) {
        menu.dialog.close();
        menu.dialog.remove();
        menu = null;
      }
    }
    window.addEventListener('pagehide',cancel);
    document.addEventListener('lastra-key-confirmation-open',cancel);
    window.addEventListener('blur',cancel);
    window.addEventListener('resize',cancel);
    document.addEventListener('visibilitychange',cancel);
    document.addEventListener('keydown',event => { if (event.key === 'Escape') cancel(); });

    function combo(key) {
      if (!layer) return null;
      const snapshot = layer;
      const match = snapshot.keys.find(item => item.key === key && item.label);
      return () => {
        if (match && snapshot === layer && snapshot.owner.isConnected) match.run();
      };
    }

    function modifier({settings}) {
      const root = element('article','lastra-widget touch-tool');
      const kind = settings.gesture;
      const pad = button(t(kind === 'double' ? 'Hold for double taps' : 'Hold for long presses'),() => {});
      pad.setAttribute('aria-pressed','false');
      root.append(pad);
      pad.addEventListener('pointerdown',event => {
        if (event.button !== 0 || layer || menu || !controls) return;
        const keys = controls(kind);
        if (!keys.length) return;
        pad.setPointerCapture(event.pointerId);
        layer = {owner:pad,pointer:event.pointerId,keys};
        pad.setAttribute('aria-pressed','true');
        for (const {key,label} of keys) {
          if (label) key.dataset.layer = label;
          else key.classList.add('layer-muted');
        }
      });
      for (const type of ['pointerup','pointercancel','lostpointercapture']) pad.addEventListener(type,event => {
        if (layer?.owner === pad && layer.pointer === event.pointerId) cancel();
      });
      return {root,setVisible(show) { if (!show && layer?.owner === pad) cancel(); }};
    }

    function radial({settings}) {
      const root = element('article','lastra-widget touch-tool');
      const pad = button(t('Quick menu'),event => {
        if (event.detail !== 0) return;
        const box = pad.getBoundingClientRect();
        open(box.left + box.width/2,box.top + box.height/2);
      });
      root.append(pad);
      function open(x,y,pointer = undefined) {
        if (layer || menu || !controls) return;
        const keys = controls('tap').filter(item => item.label).slice(settings.start - 1,settings.start + 5);
        const dialog = element('dialog','touch-wheel');
        dialog.setAttribute('aria-label',t('Quick menu'));
        const layout = radialLayout(innerWidth,innerHeight,x,y,keys.length);
        const {cx,cy,size} = layout;
        const left = cx - size/2, top = cy - size/2;
        Object.assign(dialog.style,{left:left+'px',top:top+'px',width:size+'px',height:size+'px'});
        const buttons = keys.map((item,i) => {
          const key = button(item.label,() => {
            if (menu?.dialog !== dialog) return;
            cancel();
            item.run();
          });
          key.style.left = layout.points[i].x - left + 'px';
          key.style.top = layout.points[i].y - top + 'px';
          return key;
        });
        const close = button(t(keys.length ? 'Cancel' : 'No keys'),cancel);
        close.className = 'wheel-close';
        dialog.append(...buttons,close);
        dialog.addEventListener('cancel',event => { event.preventDefault(); cancel(); });
        dialog.addEventListener('pointerdown',event => {
          if (event.target === dialog) cancel();
        });
        document.body.append(dialog);
        menu = {dialog,buttons,owner:pad,pointer,x,y,layout};
        dialog.showModal();
        close.focus();
      }
      pad.addEventListener('pointerdown',event => {
        if (event.button || layer || menu) return;
        pad.setPointerCapture(event.pointerId);
        open(event.clientX,event.clientY,event.pointerId);
      });
      function update(event) {
        if (menu?.owner !== pad || menu.pointer !== event.pointerId) return;
        if (Math.hypot(event.clientX - menu.x,event.clientY - menu.y) >= 16) menu.dragging = true;
        const index = menu.layout.pick(event.clientX,event.clientY);
        menu.buttons.forEach((key,i) => key.classList.toggle('wheel-selected',index === i && menu.dragging));
        return index;
      }
      pad.addEventListener('pointermove',update);
      pad.addEventListener('pointerup',event => {
        const index = update(event);
        if (index === undefined) return;
        menu.pointer = undefined;
        if (!menu.dragging) return;
        if (index < 0) cancel();
        else menu.buttons[index].click();
      });
      for (const type of ['pointercancel','lostpointercapture']) pad.addEventListener(type,event => {
        if (menu?.owner === pad && menu.pointer === event.pointerId) cancel();
      });
      return {root,setVisible(show) { if (!show && menu?.owner === pad) cancel(); }};
    }

    function nativeControl({id,type,settings}, send = window.lastra.touchControl) {
      const trackpad = type === 'trackpad';
      const root = element('article','lastra-widget touch-tool');
      if (trackpad) root.classList.add('touch-pointer');
      const held = new Set();
      const labels = trackpad ? {move:'Move',scroll:'Scroll',left:'Left click',right:'Right click'} : {key:settings.key};
      for (const [control,label] of Object.entries(labels)) {
        const pad = button(t(label),() => {});
        const motion = control === 'move' || control === 'scroll';
        pad.dataset.contact = control;
        pad.setAttribute('aria-pressed','false');
        root.append(pad);
        let current;
        function end() {
          if (!current) return;
          const {pointer,token,timer,frame} = current;
          current = null;
          clearInterval(timer);
          cancelAnimationFrame(frame);
          held.delete(end);
          contacts.delete(end);
          if (pad.hasPointerCapture(pointer)) pad.releasePointerCapture(pointer);
          pad.setAttribute('aria-pressed','false');
          void send('end',token).catch(() => {});
        }
        async function request(phase,...args) {
          const start = current;
          if (!start) return;
          try { if (await send(phase,start.token,...args)) return; } catch { /* show interruption */ }
          if (start !== current) return;
          end();
          pad.textContent = t('Input unavailable');
          setTimeout(() => { pad.textContent = t(label); },1400);
        }
        function flush() {
          if (!current) return;
          const {dx,dy} = current;
          current.frame = current.dx = current.dy = 0;
          if (dx || dy) void request('update',dx,dy);
        }
        pad.addEventListener('pointerdown',event => {
          if (current || event.button || (trackpad && event.pointerType === 'mouse')) return;
          event.preventDefault();
          pad.setPointerCapture(event.pointerId);
          current = {token:crypto.randomUUID(),pointer:event.pointerId,x:event.clientX,y:event.clientY,
            dx:0,dy:0,frame:0,timer:setInterval(() => void request('update'),300)};
          held.add(end);
          contacts.add(end);
          pad.setAttribute('aria-pressed','true');
          void request('begin',id,type,control);
        });
        pad.addEventListener('pointermove',event => {
          if (!motion || current?.pointer !== event.pointerId) return;
          current.dx += event.clientX - current.x;
          current.dy += event.clientY - current.y;
          current.x = event.clientX;
          current.y = event.clientY;
          if (!current.frame) current.frame = requestAnimationFrame(flush);
        });
        for (const name of ['pointerup','pointercancel','lostpointercapture']) {
          pad.addEventListener(name,event => {
            if (current?.pointer !== event.pointerId) return;
            if (name === 'pointerup' && current.frame) {
              cancelAnimationFrame(current.frame);
              flush();
            }
            end();
          });
        }
      }
      return {root,setVisible(show) { if (!show) for (const release of held) release(); }};
    }

    function multi({id}) {
      const root = element('article','lastra-widget touch-multi');
      const held = new Map();
      const values = {a:0,b:0,x:0.5,y:0.5};
      function emit(control,phase) {
        root.dispatchEvent(new CustomEvent('lastra:pad',{bubbles:true,detail:{id,control,phase,...values}}));
      }
      for (const name of ['a','b','xy']) {
        const pad = element('div','touch-axis');
        pad.dataset.axis = name;
        const display = element('output');
        pad.append(display);
        root.append(pad);
        const percent = value => Math.round(value * 100) + '%';
        function draw() {
          if (name === 'xy') {
            pad.style.setProperty('--pad-x',percent(values.x));
            pad.style.setProperty('--pad-y',percent(1 - values.y));
            display.textContent = 'X ' + percent(values.x) + ' · Y ' + percent(values.y);
          } else {
            pad.style.setProperty('--level',percent(values[name]));
            display.textContent = name.toUpperCase() + ' ' + percent(values[name]);
          }
        }
        function change(event,phase) {
          if (held.get(pad) !== event.pointerId) return;
          const point = normalized(pad.getBoundingClientRect(),event);
          if (name === 'xy') Object.assign(values,point);
          else values[name] = point.y;
          draw();
          emit(name,phase);
        }
        pad.addEventListener('pointerdown',event => {
          if (event.button || held.has(pad) || [...held.values()].includes(event.pointerId)) return;
          pad.setPointerCapture(event.pointerId);
          held.set(pad,event.pointerId);
          change(event,'start');
        });
        pad.addEventListener('pointermove',event => change(event,'move'));
        for (const type of ['pointerup','pointercancel','lostpointercapture']) pad.addEventListener(type,event => {
          if (held.get(pad) !== event.pointerId) return;
          held.delete(pad);
          emit(name,type === 'pointerup' ? 'end' : 'cancel');
        });
        draw();
      }
      return {root,setVisible(show) {
        if (show) return;
        for (const [pad,pointer] of held) {
          held.delete(pad);
          if (pad.hasPointerCapture(pointer)) pad.releasePointerCapture(pointer);
          emit(pad.dataset.axis,'cancel');
        }
      }};
    }

    window.LastraTouchTools = {attach:read => { const before = controls; controls = read; return before; },cancel,combo,
      renderers:{trackpad:nativeControl,'held-key':nativeControl,'touch-layer':modifier,'quick-wheel':radial,'multi-pad':multi}};
  }
}
