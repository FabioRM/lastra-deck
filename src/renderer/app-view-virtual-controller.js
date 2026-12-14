'use strict';

{
  const {element,button}=window.LastraDom;
  const {t}=window.LastraI18n;
  function mount(root,read,dispatch) {
    const view=element('section','ha-view');
    const status=element('p','app-view-secondary');
    const start=button(t('Connect'),()=>connect());
    const pad=element('section','ha-cards flight-panel');
    const hold=element('button','ha-card flight-key');
    const axis=element('button','ha-card flight-key');
    const meter=element('meter','');
    meter.min=-1; meter.max=1; meter.value=0;
    meter.style.width='100%';
    pad.append(hold,axis);
    view.append(status,start,pad);
    root.replaceChildren(view);
    let visible=false, token, timer, epoch=0, pending=false, retry=false, value=0, config;
    const pointers=new Map();
    function draw() {
      hold.disabled=axis.disabled=!token;
      hold.setAttribute('aria-pressed',String(pointers.has(hold)));
      meter.value=value;
      axis.replaceChildren(t('Axis')+' '+(config?.axis ?? '')+' · '+Math.round(value*100)+'%',meter);
      hold.textContent=t('Hold button')+' '+(config?.button ?? '');
      start.textContent=token?t('Disconnect'):t('Connect');
    }
    function stop() {
      epoch++;
      clearInterval(timer);
      pointers.clear();
      value=0;
      pending=retry=false;
      const previous=token;
      token=undefined;
      if(previous) void dispatch({action:'stop',token:previous},true);
      start.disabled=false;
      status.textContent=t('Disconnected');
      draw();
    }
    async function send() {
      if(!visible || !token) return;
      if(pending) { retry=true; return; }
      const current=epoch;
      pending=true;
      const result=await dispatch({action:'input',token,axis:value,pressed:pointers.has(hold)},true);
      if(current!==epoch) return;
      pending=false;
      if(!result?.ok) return stop();
      if(retry) { retry=false; void send(); }
    }
    async function connect() {
      if(token) return stop();
      if(!visible || start.disabled) return;
      const current=++epoch;
      start.disabled=true;
      const result=await dispatch({action:'connect'});
      if(current!==epoch) {
        if(result?.token) void dispatch({action:'stop',token:result.token},true);
        return;
      }
      start.disabled=false;
      if(!result?.token) {status.textContent=t('Check the driver and foreground simulator.');return;}
      token=result.token;
      status.textContent=config.game+' · vJoy '+config.device+' · '+result.range.join(' … ')+' · '+t('Dead zone')+' '+config.dead+'%';
      draw();
      timer=setInterval(send,150);
    }
    function update(event) {
      const control=event.currentTarget;
      if(pointers.get(control)!==event.pointerId) return;
      if(control===axis) {
        const rect=axis.getBoundingClientRect();
        value=Math.max(-1,Math.min(1,2*(event.clientX-rect.left)/Math.max(1,rect.width)-1));
      }
      draw();
      void send();
    }
    function release(event) {
      const control=event.currentTarget;
      if(pointers.get(control)!==event.pointerId) return;
      pointers.delete(control);
      if(control===axis) value=0;
      draw();
      void send();
    }
    for(const control of [axis,hold]) {
      control.type='button';
      control.style.touchAction='none';
      control.onpointerdown=event=>{
        if(!visible || !token || event.button!==0 || pointers.has(control)) return;
        control.setPointerCapture(event.pointerId);
        pointers.set(control,event.pointerId);
        update(event);
      };
      if(control===axis) control.onpointermove=update;
      control.onpointerup=control.onpointercancel=control.onlostpointercapture=release;
    }
    const hide=()=>{if(document.hidden) stop();};
    document.addEventListener('visibilitychange',hide);
    function setVisible(next) {
      if(next===visible) return;
      visible=next;
      if(!visible) return stop();
      const current=++epoch;
      start.disabled=true;
      draw();
      read().then(state=>{
        if(current!==epoch) return;
        config=state;
        start.disabled=!config?.game;
        status.textContent=config?.game ? t('Keep the simulator in the foreground.')+' '+config.game
          : t('Configure vJoy and a simulator before connecting.');
        draw();
      }).catch(()=>{if(current===epoch) status.textContent=t('Unavailable');});
    }
    return {setVisible,destroy(){setVisible(false);document.removeEventListener('visibilitychange',hide);}};
  }
  window.LastraVirtualController={mount};
}
