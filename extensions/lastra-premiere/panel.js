/* global document, window */
'use strict';

const host=require('premierepro');
const storage=require('uxp').storage.localFileSystem;
const start=document.getElementById('start');
const stop=document.getElementById('stop');
const status=document.getElementById('status');
let session;

async function update(active) {
  try {
    const project=await host.Project.getActiveProject();
    const sequence=await project?.getActiveSequence();
    const position=await sequence?.getPlayerPosition();
    if (session!==active) return;
    if (project && sequence && Number.isFinite(position?.seconds)) {
      await active.file.write(JSON.stringify({version:1,at:Date.now(),project:project.name,sequence:sequence.name,seconds:position.seconds}));
      if (session===active) status.textContent='Sharing with Lastra';
    } else {
      await active.file.write('{}');
      if (session===active) status.textContent='Waiting for a sequence';
    }
  } catch {
    if (session===active) status.textContent='Could not read the sequence or write the file';
  }
  if (session===active) active.timer=setTimeout(()=>{active.pending=update(active);},1000);
}
async function finish() {
  const active=session;
  if (!active) return;
  session=null;
  stop.disabled=true;
  clearTimeout(active.timer);
  await active.pending;
  try {await active.file.write('{}');status.textContent='Off';}
  catch {status.textContent='Clear lastra-premiere.json manually';}
  start.disabled=false;
}
start.onclick=async()=>{
  if (session) return;
  start.disabled=true;
  try {
    const file=await storage.getFileForSaving('lastra-premiere.json',{types:['json']});
    if (file?.name!=='lastra-premiere.json') {start.disabled=false;return;}
    const active=session={file};
    stop.disabled=false;
    active.pending=update(active);
  } catch {start.disabled=false;status.textContent='No file selected';}
};
stop.onclick=finish;
window.addEventListener('beforeunload',()=>void finish());
