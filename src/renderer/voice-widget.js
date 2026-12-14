'use strict';

{
  function create({settings}) {
    const {element}=window.LastraWidgetComponents;
    const {t}=window.LastraI18n;
    const api=window.lastra;
    const root=element('article','lastra-widget widget-voice');
    const status=element('output','widget-source');
    const controls=element('div','widget-actions');
    const hold=element('button','voice-hold',t('Hold to speak'));
    const apply=element('button','',t('Run'));
    hold.type=apply.type='button';
    apply.disabled=true;
    const hint=settings.language==='it'?'Mostra tasti · Pagina successiva · Tasto uno':'Show keys · Next page · Key one';
    status.textContent=hint;
    controls.append(hold,apply);
    root.append(status,controls);
    let active,pending,timer,visible=false;
    function clear() {
      pending=null;
      apply.disabled=true;
      clearTimeout(timer);
    }
    function finish(cancelled) {
      const session=active;
      active=null;
      hold.removeAttribute('aria-pressed');
      session?.unsubscribe?.();
      if (session) void api.voice({action:'stop',token:session.token}).catch(()=>{});
      if (session && !cancelled && session.choice) {
        pending=session.choice;
        apply.disabled=false;
        timer=setTimeout(()=>{clear();status.textContent=hint;},7000);
      } else {
        clear();
        if (cancelled || session && !session.done) status.textContent=hint;
      }
    }
    async function begin(pointer) {
      if (!visible || active || !api?.voice || !window.LastraVoiceTarget) return;
      clear();
      const session=active={pointer,token:crypto.randomUUID(),scope:window.LastraVoiceTarget.capture()};
      hold.setAttribute('aria-pressed','true');
      status.textContent=t('Preparing speech recognition…');
      session.unsubscribe=api.onVoiceReady(token=>{
        if (active===session && token===session.token) status.textContent=t('Listening…');
      });
      const result=await api.voice({action:'start',language:settings.language,token:session.token}).catch(()=>null);
      if (active!==session) return;
      session.done=true;
      if (result?.status==='recognized') {
        const target=window.LastraVoiceTarget.resolve(result.intent,session.scope);
        status.textContent=[result.label,target?target.label:t('Unavailable')].filter(Boolean).join(' · ');
        if (target) session.choice={intent:result.intent,scope:session.scope,label:target.label};
      } else status.textContent=result?.status==='missing'?t('Speech language not installed.'):
        result?.status==='empty'?t('No matching command.'):t('Speech recognition unavailable.');
    }
    hold.onpointerdown=event=>{
      if (active || event.button!==0 || !event.isPrimary || !event.isTrusted) return;
      event.preventDefault();
      hold.setPointerCapture(event.pointerId);
      void begin(event.pointerId);
    };
    hold.onpointerup=event=>{if (active?.pointer===event.pointerId) finish(false);};
    hold.onlostpointercapture=hold.onpointercancel=event=>{if (active?.pointer===event.pointerId) finish(true);};
    hold.onkeydown=event=>{
      if (!event.isTrusted || ![' ','Enter'].includes(event.key)) return;
      event.preventDefault();
      if (!event.repeat) void begin('key');
    };
    hold.onkeyup=event=>{if (active?.pointer==='key' && [' ','Enter'].includes(event.key)) finish(false);};
    hold.onblur=()=>{if (active) finish(true);};
    apply.onclick=()=>{
      const choice=pending;
      clear();
      if (!choice) return;
      const target=window.LastraVoiceTarget.resolve(choice.intent,choice.scope);
      if (!target || target.label!==choice.label) {status.textContent=t('Unavailable');return;}
      status.textContent=hint;
      void target.run();
    };
    function visibility() {if (document.hidden) finish(true);}
    return {root,setVisible(value) {
      if (value===visible) return;
      visible=value;
      if (visible) document.addEventListener('visibilitychange',visibility);
      else {document.removeEventListener('visibilitychange',visibility);finish(true);}
    }};
  }
  window.LastraVoiceWidget={create};
}
