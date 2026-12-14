'use strict';

const {ipcRenderer} = require('electron');

window.addEventListener('DOMContentLoaded',()=>{
  const italian = new URLSearchParams(location.search).get('language') === 'it';
  const button = document.querySelector('button');
  const meter = document.querySelector('progress');
  const message = document.querySelector('p');
  if (italian) {
    document.documentElement.lang='it';
    document.querySelector('h1').textContent='Ripristino di Lastra';
    button.textContent='Annulla e ripristina i file precedenti';
  }
  button.addEventListener('click',()=>window.close());
  ipcRenderer.on('restore:progress',(_event,{name,index,total})=>{
    meter.max=total;
    meter.value=index;
    message.textContent=(index+1)+' / '+total+' · '+name;
  });
});
