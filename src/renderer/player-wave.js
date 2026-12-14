'use strict';

{
  function mount(button, canvas, api, t) {
    if (!api.getPlayerPeak || !button || !canvas) return;
    const context = canvas.getContext('2d');
    const points = [];
    let enabled = false, inView = false, saving = false, gaming = false;
    let selected, current, generation = 0, timer;
    button.hidden = false;
    const caption = button.querySelector('span');

    function draw(level) {
      points.push(Number.isFinite(level) ? Math.min(1,Math.max(0,level)) : null);
      if (points.length > 32) points.shift();
      canvas.hidden = !points.some(Number.isFinite);
      caption.hidden = !canvas.hidden;
      if (canvas.hidden) {
        caption.textContent = t('No app meter');
        return;
      }
      context.clearRect(0,0,canvas.width,canvas.height);
      context.fillStyle = getComputedStyle(button).color;
      points.forEach((value,i) => {
        if (value === null) return;
        const height = Math.max(2,Math.round(Math.sqrt(value) * 58));
        context.fillRect((32 - points.length + i) * 6,(60 - height)/2,4,height);
      });
    }

    async function sample(token) {
      let level;
      try { level = await api.getPlayerPeak(current); } catch { level = null; }
      if (token !== generation) return;
      draw(level);
      timer = setTimeout(() => sample(token),saving ? 400 : 150);
    }

    function refresh() {
      const session = enabled && inView && !gaming && !document.hidden && selected?.status === 'ready'
        && selected.playback === 'playing' ? selected.sessionId : null;
      button.setAttribute('aria-pressed',String(enabled));
      if (session && session === current) return;
      generation++;
      clearTimeout(timer);
      current = session;
      points.length = 0;
      canvas.hidden = true;
      caption.hidden = false;
      caption.textContent = t(!enabled ? 'Waveform' : !session ? 'Waiting' : 'Reading…');
      if (session) void sample(generation);
    }

    const observer = new IntersectionObserver(entries => {
      inView = entries.at(-1)?.isIntersecting;
      refresh();
    });
    observer.observe(button);
    api.onDeckAppearance?.(settings => {
      saving = settings.powerSaver === true;
      gaming = settings.gamePowerActive === true;
      refresh();
    });
    button.addEventListener('click',() => { enabled = !enabled; refresh(); });
    window.addEventListener('pagehide',() => { observer.disconnect(); inView = false; refresh(); });
    refresh();
    return state => { selected = state; refresh(); };
  }
  window.LastraPlayerWave = { mount };
}
