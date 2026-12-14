'use strict';

const {categories,review,recycle,scan} = require('./storage-map');
const {disks,models,dockerUsage,prune} = require('./developer-storage');

function storageTools({owner,allowed,t,dialog,trash,docker,wsl}) {
  let job,plan;
  function cancel() {
    job?.abort();
    plan=null;
  }
  async function run(command) {
    if (command?.action==='cancel') { cancel(); return {ok:true}; }
    if (command?.action==='list') return {ok:true,items:categories().map(({id,older})=>({id,older}))};
    if (job || !allowed()) return {ok:false};
    const window=owner();
    const controller=job=new AbortController();
    const {signal}=controller;
    const valid=()=>!signal.aborted && window===owner() && !window.isDestroyed() && allowed();
    async function confirm(message,detail,label) {
      if (!valid()) return false;
      const reply=await dialog.showMessageBox(window,{type:'warning',message,detail,
        buttons:[t('Cancel'),t(label)],defaultId:0,cancelId:0,noLink:true});
      return valid() && reply.response===1;
    }
    const previous=plan;
    plan=null;
    try {
      if (command?.action==='scan') {
        const picked=await dialog.showOpenDialog(window,{title:t('Choose a local folder'),properties:['openDirectory']});
        if (!valid() || picked.canceled || picked.filePaths.length!==1) return {canceled:true};
        const data=await scan(picked.filePaths[0],{signal,progress:count=>{
          if (!valid()) controller.abort();
          else window.webContents.send('storage:progress',count);
        }});
        return {ok:true,data};
      }
      if (command?.action==='review') {
        const base=categories().find(item=>item.id===command.category);
        if (!base) return {ok:false};
        const next=await review(base,signal);
        if (!valid()) return {canceled:true};
        plan=next;
        return {ok:true,token:next.token,data:{folder:base.folder,count:next.files.length,bytes:next.bytes,
          partial:next.partial,skipped:next.skipped,files:next.files.map(({relative,bytes})=>({relative,bytes}))}};
      }
      if (command?.action==='developer') {
        const [engine,virtual,local]=await Promise.all([dockerUsage(docker),disks(wsl,signal),models(signal)]);
        if (!valid()) return {canceled:true};
        plan=engine;
        return {ok:true,token:engine.token,data:{engine:engine.view,virtual,local}};
      }
      if (!previous?.token || previous.token!==command?.token || previous.expires<=Date.now()) return {ok:false};
      if (command.action==='recycle' && previous.files?.length) {
        const detail=[previous.base.folder,t('Files')+' · '+previous.files.length,
          t('Size')+' · '+previous.bytes.toLocaleString()+' B',t('Changed files will be skipped.')].join('\n');
        if (!await confirm(t('Move the reviewed files to the Recycle Bin?'),detail,'Move to Recycle Bin')) return {canceled:true};
        return {ok:true,data:await recycle(previous,{trash,allowed:valid})};
      }
      const kind=command.kind;
      if (command.action==='prune' && previous.view?.controls && ['images','cache'].includes(kind) && previous.view[kind].count) {
        const group=previous.view[kind];
        const detail=[t('Local Docker context')+' · '+previous.view.context,
          t('Total inventory before cleanup')+' · '+group.count+' · '+group.bytes.toLocaleString()+' B',
          t('Docker decides which items are unused. This cannot be undone. Containers and volumes are excluded.')].join('\n');
        const message=kind==='images'?'Prune all unused Docker images, including tagged images?':'Prune all unused Docker build cache?';
        if (!await confirm(t(message),detail,'Prune unused items')) return {canceled:true};
        return {ok:true,data:await prune(docker,previous,kind,valid)};
      }
      return {ok:false};
    } catch { return signal.aborted?{canceled:true}:{ok:false}; }
    finally { job=null; }
  }
  return {run,cancel};
}

module.exports={storageTools};
