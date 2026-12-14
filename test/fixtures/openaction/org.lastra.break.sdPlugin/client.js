/* global window, document */
'use strict';

// This MIT example keeps one independent toggle for each visible placement.
window.connectOpenActionSocket = function connect(port,uuid,registerEvent) {
  const socket = new WebSocket('ws://127.0.0.1:'+port);
  const items = new Map();
  const input = document.getElementById('label');
  const save = document.getElementById('save');
  const send = packet => socket.send(JSON.stringify(packet));
  socket.onopen = () => send({event:registerEvent,uuid});
  socket.onmessage = message => {
    const {event,context,payload} = JSON.parse(message.data);
    if (input) {
      if (event!=='didReceiveSettings') return;
      input.value=payload.settings.label||'Break';
      save.disabled=false;
      save.onclick=()=>send({event:'setSettings',context:uuid,payload:{label:input.value}});
      return;
    }
    if (event==='willDisappear') { items.delete(context);return; }
    if (event==='willAppear') items.set(context,{on:false,held:false,label:payload.settings.label||'Break'});
    const item = items.get(context);
    if (!item) return;
    if (event==='didReceiveSettings') item.label=payload.settings.label||'Break';
    else if (event==='keyDown' && !item.held) {
      item.held=true;
      item.on=!item.on;
      send({event:'setState',context,payload:{state:Number(item.on)}});
    } else if (event==='keyUp') item.held=false;
    else if (event!=='willAppear') return;
    const title=(item.on?item.label:'Focus')+(item.held?' …':'');
    send({event:'setTitle',context,payload:{title,target:0}});
  };
  socket.onclose=()=>{items.clear();if (save) save.disabled=true;};
};
window.connectElgatoStreamDeckSocket=window.connectOpenActionSocket;
