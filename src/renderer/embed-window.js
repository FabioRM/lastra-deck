'use strict';

window.lastraEmbed.onState(({ title, status, youtube, playing, language }) => {
  const italian=language==='it';
  document.documentElement.lang=italian?'it':'en';
  document.getElementById('embed-external').textContent=youtube
    ? (italian?'Guarda su YouTube':'Watch on YouTube') : (italian?'Apri nel browser':'Open in browser');
  document.getElementById('embed-close').textContent=italian?'Chiudi':'Close';
  const state=document.getElementById('embed-playback');
  state.hidden=!youtube || playing===undefined;
  state.textContent=playing?(italian?'In riproduzione':'Playing'):(italian?'In pausa':'Paused');
  document.getElementById('embed-title').textContent = title;
  document.getElementById('embed-status').textContent = status;
});
document.getElementById('embed-external').addEventListener('click', () => window.lastraEmbed.openExternal());
document.getElementById('embed-close').addEventListener('click', () => window.lastraEmbed.close());
