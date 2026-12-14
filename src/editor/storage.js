'use strict';

{
  function treemap(items,x=0,y=0,width=900,height=300) {
    if (!items.length) return [];
    if (items.length===1) return [{item:items[0],x,y,width,height}];
    const total=items.reduce((sum,item)=>sum+item.bytes,0);
    if (!total) return [];
    let left=items[0].bytes,index=1;
    while (index<items.length-1 && left+items[index].bytes/2<total/2) left+=items[index++].bytes;
    const dx=width>=height ? width*left/total : 0;
    const dy=width>=height ? 0 : height*left/total;
    return [...treemap(items.slice(0,index),x,y,dx||width,dy||height),
      ...treemap(items.slice(index),x+dx,y+dy,width-dx,height-dy)];
  }
  if (typeof module==='object') module.exports={treemap};
  else {
    const {element,button}=window.LastraDom;
    const api=window.lastraEditor;
    const t=label=>window.LastraI18n.t(label);
    const byId=id=>document.getElementById('storage-'+id);
    const dialog=byId('dialog'),status=byId('status'),body=byId('body'),options=byId('options');
    const format=new Intl.NumberFormat(undefined,{maximumFractionDigits:2});
    const bytes=n=>{
      if (!Number.isFinite(n)) return '—';
      const unit=Math.max(0,Math.min(4,Math.floor(Math.log2(Math.abs(n)||1)/10)));
      return format.format(n/1024**unit)+' '+['B','KiB','MiB','GiB','TiB'][unit];
    };
    let revision=0;
    const title=text=>body.append(element('h3','',text));
    const note=text=>body.append(element('p','muted',text));
    function row(name,size) {
      const line=element('div','storage-row');
      line.append(element('span','',name),element('strong','',bytes(size)));
      body.append(line);
    }
    function summary(data) {
      note([data.partial?t('Partial scan'):t('Scan finished'),t('Skipped')+' '+data.skipped].join(' · '));
    }
    function displayScan(data) {
      title(data.root);
      row(t('Logical size')+' · '+data.files.toLocaleString()+' '+t('files'),data.bytes);
      summary(data);
      const items=data.children.slice();
      const rest=data.bytes-items.reduce((sum,item)=>sum+item.bytes,0);
      if (rest>0) items.push({name:t('Other'),bytes:rest});
      const svg=tag=>document.createElementNS('http://www.w3.org/2000/svg',tag);
      const map=svg('svg');
      map.setAttribute('viewBox','0 0 900 300');
      map.setAttribute('aria-label',t('Storage map'));
      const label=element('output','',t('Select a rectangle to see its size.'));
      const tiles=treemap(items);
      for (const [i,{item,x,y,width,height}] of tiles.entries()) {
        const name=item.name+' · '+bytes(item.bytes);
        const tile=svg('g'),rect=svg('rect'),tip=svg('title');
        tip.textContent=name;
        tile.setAttribute('role','button');
        tile.setAttribute('tabindex','0');
        tile.setAttribute('aria-label',name);
        const fill=['#17455e','#2a605b','#64528d','#34588e','#8d4936','#485367'][i%6];
        for (const [key,value] of Object.entries({x,y,width,height,fill})) rect.setAttribute(key,value);
        tile.append(tip,rect);
        if (width>55 && height>26) {
          const text=svg('text');
          text.setAttribute('x',x+6);
          text.setAttribute('y',y+19);
          const max=Math.floor((width-16)/12);
          text.textContent=item.name.length>max?item.name.slice(0,max-1)+'…':item.name;
          tile.append(text);
        }
        tile.onclick=tile.onfocus=()=>{ label.textContent=name; };
        tile.onkeydown=event=>{ if (['Enter',' '].includes(event.key)) {event.preventDefault();label.textContent=name;} };
        map.append(tile);
      }
      if (items.length) body.append(map,label);
      for (const [name,rows] of [['Largest folders',data.folders],['Largest files',data.largest]]) {
        if (rows.length) title(t(name));
        for (const item of rows) row(item.relative,item.bytes);
      }
    }
    function displayReview(data,token) {
      title(data.folder);
      row(t('Eligible files')+' · '+data.count,data.bytes);
      summary(data);
      if (data.count) {
        note(t('Items in the Recycle Bin can still occupy disk space.'));
        body.append(button(t('Review and recycle…'),()=>void run({action:'recycle',token})));
        for (const file of data.files) row(file.relative,file.bytes);
      }
    }
    function developer(data,token) {
      const {engine,virtual,local}=data;
      title('Docker'+(engine.context?' · '+engine.context:''));
      if (engine.status==='ready') {
        if (!engine.controls) note(t('To prune, enable controls in the Docker view and refresh this inventory.'));
        for (const kind of ['images','cache']) {
          const group=engine[kind];
          row(t(kind==='images'?'Docker images':'Build cache')+' · '+group.count,group.bytes);
          if (engine.controls && group.count) body.append(button(t(kind==='images'?'Review image cleanup…':'Review cache cleanup…'),
            ()=>void run({action:'prune',kind,token})));
        }
      } else note(t(engine.status==='remote'?'Remote Docker context excluded.':'Docker is stopped or unavailable.'));
      title(t('Virtual disks'));
      note(t('Logical disk file sizes. Virtual disks and models are read-only.'));
      if (!virtual.items.length || virtual.missing) note(t('Some virtual disk sizes are unavailable.'));
      for (const item of virtual.items) row(item.name+(item.state==='disk'?'':' · '+t(item.state)),item.bytes);
      title(t('Local model caches'));
      if (!local.length) note(t('No supported model cache found.'));
      for (const item of local) row(item.name+(item.partial?' · '+t('Partial scan'):''),item.bytes);
    }
    async function run(command) {
      const id=++revision;
      body.replaceChildren();
      options.inert=true;
      status.textContent=t('Working…');
      try {
        const reply=await api.storage(command);
        if (id!==revision || !dialog.open) return;
        status.textContent='';
        if (reply.canceled) { status.textContent=t('Canceled');return; }
        if (!reply.ok) throw Error();
        const {data,token}=reply;
        if (command.action==='scan') displayScan(data);
        if (command.action==='review') displayReview(data,token);
        if (command.action==='developer') developer(data,token);
        if (command.action==='recycle') {
          row(t('Moved to Recycle Bin')+' · '+data.moved,data.bytes);
          note(t('Skipped')+' · '+data.skipped);
          row(t('Change in free space'),data.freed);
        }
        if (command.action==='prune') row(t('Space reclaimed by Docker'),data.bytes);
      } catch {
        if (id===revision) status.textContent=t('Unavailable or changed. Refresh the inventory before retrying.');
      } finally { if (id===revision) options.inert=false; }
    }
    api.onStorageProgress(count=>{if (dialog.open) status.textContent=t('Scanning')+' · '+count.toLocaleString();});
    byId('open').onclick=async()=>{
      const id=++revision;
      dialog.showModal();
      status.textContent='';
      options.inert=false;
      options.replaceChildren(button(t('Scan a folder…'),()=>void run({action:'scan'})),
        button(t('Developer storage'),()=>void run({action:'developer'})));
      const reply=await api.storage({action:'list'});
      if (!dialog.open || id!==revision) return;
      for (const item of reply.items) {
        const label=t(item.id==='pip'?'pip cache':'Temporary files')+' · '+item.older+'+ '+t('days');
        options.append(button(label,()=>void run({action:'review',category:item.id})));
      }
    };
    byId('close').onclick=()=>dialog.close();
    dialog.onclose=()=>{
      if (dialog.open) return;
      revision++;
      body.replaceChildren();
      status.textContent='';
      void api.storage({action:'cancel'});
    };
  }
}
