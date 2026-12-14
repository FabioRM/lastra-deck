'use strict';

window.createCommunityCatalog = function createCommunityCatalog(api) {
  const {t}=window.LastraI18n;
  const {element}=window.LastraDom;
  const dialog=document.getElementById('community');
  const get=id=>document.getElementById('community-'+id);
  const search=get('search'), list=get('list'),files=get('files'),add=get('add'),review=get('review'),status=get('status');
  let session=0, revision=0, rows=[], owner, apply, accept;
  function clear() {
    add.disabled=true;
    accept=null;
    status.textContent='';
    review.replaceChildren();
    return ++revision;
  }
  function show(label,values) {
    if (values?.length) review.append(element('p','',label+' · '+values.join(', ')));
  }
  async function select() {
    const ticket=clear();
    const row=rows[Number(list.value)];
    if (!list.value || !row) return;
    try {
      const result=await api.community(row.request);
      if (ticket!==revision) return;
      const {name,summary,report,fingerprint}=result;
      review.append(element('h3','',name));
      if (row.request.source==='file') {
        review.append(element('p','',fingerprint
          ? t('Valid signature. Check this SHA-256 fingerprint with the publisher.')+' '+fingerprint
          : t('Unsigned file. Verify the source and inspect all actions before adding.')));
      } else review.append(element('p','muted',t('Included with Lastra')));
      let plan;
      if (result.review) {
        plan=window.LastraPageBuilder.packagePages(owner,name,result.review);
        for (const item of plan.requirements) if (item!=='Unsigned local package') review.append(element('p','',t(item)));
      } else {
        for (const item of report.requirements??[]) review.append(element('p','',t(item)));
        show(t('Omitted commands'), report.unsupported);
        show(t('Required integrations'),summary.dependencies.providers);
        show(t('Required apps'),summary.dependencies.applications);
        show(t('OBS scenes'),summary.dependencies.obsScenes);
        show(t('Workspaces'),summary.dependencies.workspaces);
        show(t('Programs and links'),[...summary.dependencies.programs,...summary.dependencies.links]);
        if (summary.removedImages) review.append(element('p','',t('Linked images omitted')));
        plan=window.LastraProfileTemplateImport.prepareTemplatePages(owner,{pages:result.pages});
        show(t('Manual page'),plan.collisions.map(item=>item.value));
      }
      show(t('Missing or disabled'),result.missing);
      show(t('Not detected or offline'),result.unknown);
      review.append(element('p','muted',t('Only pages are added. Check apps, links and accounts separately.')));
      for (const page of plan.pages) {
        const details=element('details');
        details.append(element('summary','',page.name+' · '+page.grid.cols+' × '+page.grid.rows),
          element('pre','',JSON.stringify(page,(key,value)=>key==='image'?'…':value,2)));
        review.append(details);
      }
      const checked=await api.checkPageDraft(window.LastraPageBuilder.candidate(owner,plan));
      if (ticket!==revision) return;
      if (!checked.ok) throw Error(checked.message);
      add.disabled=false;
      accept=async ()=>{
        if (result.review) {
          const approved=await api.community({...row.request,grants:result.review.manifest.capabilities});
          if (JSON.stringify(approved.review)!==JSON.stringify(result.review)) throw Error('Review widget permissions again.');
        }
        if (ticket!==revision) return;
        if (!apply(plan)) throw Error('The draft changed. Reopen the catalog.');
        dialog.close();
      };
    } catch (error) {
      if (ticket===revision) status.textContent=error.message;
    }
  }
  function filter() {
    const words=search.value.toLowerCase().trim().split(/\s+/);
    const options=[];
    rows.forEach(({label},index)=>{
      if (words.every(word=>label.toLowerCase().includes(word))) options.push(new Option(label,String(index)));
    });
    list.replaceChildren(...options);
    get('count').textContent=options.length+' / '+rows.length;
    clear();
    if (options.length===1) { list.selectedIndex=0; void select(); }
  }
  search.addEventListener('input',filter);
  list.addEventListener('change',select);
  files.addEventListener('change',async ()=>{
    const id=++session;
    clear();
    const chosen=Array.from(files.files);
    files.value='';
    if (!chosen.length) return;
    if (chosen.length>24 || chosen.reduce((n,file)=>n+file.size,0)>4*1024*1024) {
      status.textContent=t('Choose up to 24 files and 4 MiB in total.');
      return;
    }
    const local=[],errors=[];
    for (const file of chosen) {
      if (id!==session) return;
      try {
        if (file.size>1024*1024) throw Error(t('Choose a catalog file up to 1 MiB.'));
        const request={source:'file',text:await file.text()};
        if (id!==session) return;
        const entry=await api.community(request);
        local.push({request,label:[t('Local'),entry.name,file.name].join(' · ')});
      } catch (error) { errors.push(file.name+' · '+error.message); }
    }
    if (id!==session) return;
    rows=[...local,...rows.filter(row=>row.request.source!=='file')];
    search.value='';
    filter();
    status.textContent=errors.join(' · ');
  });
  add.addEventListener('click',async ()=>{
    const ticket=revision;
    add.disabled=true;
    try { await accept?.(); }
    catch (error) { if (ticket===revision) status.textContent=t(error.message); }
  });
  get('close').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',()=>{
    if (dialog.open) return;
    session++;
    clear();
    rows=[];
    list.replaceChildren();
    files.value=search.value='';
    owner=apply=null;
  });
  return async (draft,commit)=>{
    const id=++session;
    owner=draft;
    apply=commit;
    rows=[];
    search.value='';
    filter();
    files.disabled=true;
    dialog.showModal();
    search.focus();
    try {
      const language=draft.shortcutLanguage??'en-US';
      const source=await api.community({source:'catalog',language});
      if (id!==session) return;
      for (const [kind,label] of [['template',t('Template')],['pack',t('Shortcut pack')]]) {
        for (const item of source[kind+'s']) rows.push({label:label+' · '+item.name,request:{source:kind,language,id:item.id}});
      }
      filter();
    } catch (error) { if (id===session) status.textContent=error.message; }
    finally { if (id===session) files.disabled=false; }
  };
};
