'use strict';

{
  const {t}=window.LastraI18n;
  const dialog=document.getElementById('connections');
  const get=id=>document.getElementById('connections-'+id);
  const form=get('form'),kind=get('kind'),list=get('list'),status=get('status'),save=get('add');
  let sequence=0;
  function button(label,click) {
    const node=document.createElement('button');
    node.type='button';
    node.textContent=label;
    node.onclick=click;
    return node;
  }
  function field(label,type='text',parent=form) {
    const box=document.createElement('label'),input=document.createElement('input');
    input.type=type;
    input.autocomplete='off';
    if (type==='checkbox') box.append(input,' ',label);
    else box.append(label,input);
    parent.append(box);
    return input;
  }
  function busy(value) {
    for (const control of dialog.querySelectorAll('button:not(#connections-close),input,select')) control.disabled=value;
  }
  async function send(command,apply) {
    const current=++sequence;
    status.textContent=t('Please wait…');
    busy(true);
    try {
      const result=await window.lastraEditor.connections({...command,kind:kind.value});
      if (current!==sequence || !dialog.open) return;
      if (!result.ok) throw Error();
      status.textContent='';
      apply(result.items);
    } catch {
      if (current===sequence) status.textContent=t('Check the account name, token, permissions and protected storage.');
    } finally { if (current===sequence) busy(false); }
  }
  function accounts(items) {
    list.replaceChildren();
    for (const item of items) {
      const row=document.createElement('div');
      row.className='surface-row';
      let confirm=false;
      const remove=button(t('Remove'),()=>{
        if (confirm) return send({action:'remove',id:item.id},accounts);
        confirm=true;
        remove.textContent=t('Confirm removal');
      });
      row.append(item.name,remove);
      list.append(row);
    }
    save.hidden=items.length>=4;
    form.hidden=save.hidden;
  }
  function setup() {
    list.replaceChildren();
    form.replaceChildren();
    const slack=kind.value==='slack',jelly=kind.value==='jellyfin';
    const twitch=kind.value==='twitch',youtube=kind.value==='youtube-live';
    const sunshine=kind.value==='sunshine';
    const hint=document.createElement('p');
    hint.textContent=sunshine?t('Optional Sunshine disconnect on this PC. Verify the SHA-256 certificate fingerprint for localhost port 47990. Closing a stream can terminate the app.'):
      twitch?t('Use a broadcaster token. Chat uses chat:read and markers need channel:manage:broadcast.'):
      youtube?t('Use a YouTube OAuth token with youtube.readonly and enter the video ID.'):slack?t('Use a Slack user token with search:read. Leave search empty for mentions.'):
      jelly?t('Use a Jellyfin user token for this HTTPS server only.'):
        t('Use a delegated Graph token with Calendars.ReadBasic. Unread count needs Mail.ReadBasic.');
    form.append(hint);
    const name=field(t('Account label'));
    name.required=true;
    name.maxLength=36;
    const server=jelly?field(t('Server origin (HTTPS)'),'url'):null;
    const username=sunshine?field(t('Username')):null;
    const fingerprint=sunshine?field(t('Certificate SHA-256 (colon-separated)')):null;
    const token=field(sunshine?t('Sunshine password'):t('Access token'),'password');
    token.required=true;
    token.maxLength=8192;
    const channels=slack?field(t('Pinned channel IDs (comma separated)')):null;
    const search=slack?field(t('Saved search')):null;
    const controls=jelly?field(t('Allow pause and resume'),'checkbox'):null;
    const video=youtube?field(t('YouTube video ID')):null;
    if (video) {video.required=true;video.maxLength=11;}
    const chat=twitch||youtube?field(t('Read a sample of chat messages'),'checkbox'):null;
    const markers=twitch?field(t('Allow stream markers after confirmation'),'checkbox'):null;
    let subjects,mail;
    const choices=document.createElement('div');
    if (server) {
      server.required=true;
      server.oninput=()=>{token.value='';};
    } else if (kind.value==='microsoft365') {
      subjects=field(t('Show meeting subjects'),'checkbox');
      mail=field(t('Show unread inbox count'),'checkbox');
      token.oninput=()=>choices.replaceChildren();
      form.append(button(t('Choose up to four calendars (default if empty)'),()=>{
        void send({action:'calendars',token:token.value},items=>{
          choices.replaceChildren();
          for (const item of items) {
            const box=field(item.name,'checkbox',choices);
            box.value=item.id;
            box.onchange=()=>{
              if (choices.querySelectorAll(':checked').length>4) box.checked=false;
            };
          }
        });
      }),choices);
    }
    form.onsubmit=event=>{
      event.preventDefault();
      void send({action:'add',name:name.value,token:sunshine?token.value:token.value.trim(),
        username:username?.value,fingerprint:fingerprint?.value.trim(),channels:channels?.value,search:search?.value,
        video:video?.value,chat:chat?.checked,markers:markers?.checked,
        server:server?.value,controls:controls?.checked,subjects:subjects?.checked,mail:mail?.checked,
        calendars:Array.from(choices.querySelectorAll(':checked'),node=>node.value)},items=>{
        setupFieldsAfterSave();
        accounts(items);
        status.textContent=sunshine?t('Saved locally. Open Remote access on the deck.'):t('Saved locally. Select this account in App views to load data.');
      });
    };
    function setupFieldsAfterSave() {
      form.reset();
      choices.replaceChildren();
    }
    void send({action:'list'},accounts);
  }
  kind.onchange=setup;
  document.getElementById('settings-accounts').onclick=()=>{dialog.showModal();setup();};
  get('close').onclick=()=>dialog.close();
  dialog.onclose=()=>{
    sequence++;
    form.reset();
    form.onsubmit=null;
    form.replaceChildren();
    list.replaceChildren();
    status.textContent='';
    busy(false);
  };
}
