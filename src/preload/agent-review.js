'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lastraReview', {
  state: () => ipcRenderer.invoke('agent-review:state'),
  hold: (pressed) => ipcRenderer.send('agent-review:hold', pressed),
  answer: (approved) => ipcRenderer.send('agent-review:answer', approved),
});
