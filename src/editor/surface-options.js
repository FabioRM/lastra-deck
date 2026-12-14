'use strict';

{
  const {element,button} = window.LastraDom;
  const t = label => window.LastraI18n.t(label);
  const api = window.lastraEditor;
  const dialog = document.getElementById('surface-options');
  const content = document.getElementById('surface-form');
  const status = document.getElementById('surface-status');
  const heading = document.getElementById('surface-heading');
  let ticket = 0,expiry,mode;
  function action(text,onClick) { return button(t(text),onClick); }
  function text(parent,label) { parent.append(element('p','muted',t(label))); }
  function row(parent) {
    const group = element('div','surface-row');
    parent.append(group);
    return group;
  }
  function field(parent,label,input) {
    const wrap = element('label','field',t(label));
    wrap.append(input);
    parent.append(wrap);
    return input;
  }
  function select(parent,label,values,current) {
    const input = element('select');
    for (const value of values) input.append(new Option(String(value),String(value),false,value === current));
    return field(parent,label,input);
  }
  function toggle(parent,label,on) {
    const wrap = element('label','surface-toggle');
    const input = element('input');
    input.type = 'checkbox';
    input.checked = on;
    wrap.append(input,document.createTextNode(t(label)));
    parent.append(wrap);
    return input;
  }

  function device(parent,old) {
    const group = element('fieldset');
    group.append(element('legend','',old ? old.name : t('New device')));
    if (old) text(group,[old.activity,t(!old.enabled ? 'Disabled' : old.connected ? 'Connected' : 'Offline'),
      t('Expires') + ' ' + new Date(old.expires).toLocaleDateString()].join(' · '));
    const top = row(group);
    const name = field(top,'Device name',element('input'));
    name.maxLength = 36;
    name.value = old?.name ?? '';
    const columns = select(top,'Columns',[2,3,4,5,6],old?.columns ?? 3);
    const choices = row(group);
    const grants = old?.grants ?? ['playback'];
    const review=toggle(choices,'Confirm each command on this PC',old?.review===true);
    const capabilities = [['playback','Playback'],['volume','Output volume'],['timers','Timers'],['files','File transfers']];
    if (old) {
      capabilities.push(['mcp','MCP read-only shared page']);
      if (grants.includes('mcp') || old.mcpConfigured) {
        text(group,old.mcpConfigured ? 'MCP requires the connected device and an access token.' :
          'MCP is off until you configure the issuer and device ID on the PC.');
        group.append(element('code','',old.id));
      }
    }
    const entries = capabilities.map(([key,label]) =>
      [key,toggle(choices,label,grants.includes(key))]);
    const buttons = row(group);
    buttons.append(action(old ? 'Save device' : 'Create pairing code',() => void update({
      action:old ? 'update' : 'invite',id:old?.id,name:name.value,columns:Number(columns.value),
      review:review.checked,grants:entries.filter(([,input]) => input.checked).map(([key]) => key),
    })));
    if (old) {
      buttons.append(action(old.enabled ? 'Disable' : 'Enable',() => void update({action:'toggle',id:old.id})));
      const revoke = action('Revoke',() => {
        if (revoke.dataset.confirm) void update({action:'revoke',id:old.id});
        else { revoke.dataset.confirm = '1'; revoke.textContent = t('Confirm revocation'); }
      });
      buttons.append(revoke);
      if (old.enabled && old.grants.includes('files')) {
        const file = old.transfer;
        const request = action => void update({action, id:old.id, token:file?.token});
        const line = row(group);
        if (!file) {
          line.append(action('Send a file',()=>request('send-file')),action('Receive a file',()=>request('receive-file')));
          text(group,'One photo, document, audio or video up to 16 MiB. Transfers expire in two minutes.');
        } else {
          line.append(element('strong','',file.name ? file.name+' · '+Math.ceil(file.size/1024)+' KiB' : t('Waiting for phone')));
          if (file.state === 'received') line.append(action('Save received file',()=>request('save-file')));
          line.append(action('Discard transfer',()=>request('discard-file')));
          text(group,'Refresh to check the transfer. Received files stay in memory until you save them.');
        }
      }
    }
    parent.append(group);
  }

  function devices(state) {
    const group = row(content);
    if (!state.origin) {
      const address = select(group,'Local IPv4 address',state.addresses,state.addresses[0]);
      group.append(action('Start HTTPS',() => void update({action:'start',address:address.value})));
      text(content,'127.0.0.1 only works on this computer. Use a private LAN address for other devices.');
    } else {
      group.append(element('strong','',state.origin),action('Stop HTTPS',() => void update({action:'stop'})));
      text(content,'Compare the SHA-256 certificate fingerprint on the other device before entering a code. Do not pair if it differs.');
      content.append(element('code','',state.fingerprint));
      text(content,t('Activity') + ' · ' + state.activity);
      text(content,'Only unbound pages with single-tap media or timer keys are shared. Timers may trigger local completion rules.');
      if (state.code) {
        const panel = row(content);
        panel.append(element('output','',state.code),element('span','',t('Expires') + ' ' + new Date(state.expires).toLocaleTimeString()),
          action('Cancel code',() => void update({action:'cancel'})));
        expiry = setTimeout(() => { if (dialog.open) void update({action:'status'}); },Math.max(1,state.expires-Date.now()));
      } else if (state.devices.length < 8) device(content);
    }
    content.append(action('Refresh',() => void update({action:'status'})));
    for (const saved of state.devices) device(content,saved);
    const peer=element('fieldset');
    peer.append(element('legend','',t('Another Lastra PC')));
    content.append(peer);
    if (state.peer) {
      text(peer,state.peer.address??'Unavailable');
      if (state.peer.fingerprint) peer.append(element('code','',state.peer.fingerprint));
      text(peer,'Open Apps → Another Lastra PC. Revoke this device on the other PC to end its grant.');
      peer.append(action('Forget this PC',()=>void update({action:'peer-forget'})));
    } else {
      text(peer,'Copy the other PC’s private IPv4 address, certificate fingerprint and one-time code from Manage devices.');
      const inputs=row(peer);
      const address=field(inputs,'Local IPv4 address',element('input'));
      const fingerprint=field(inputs,'SHA-256',element('input'));
      const code=field(inputs,'Pairing code',element('input'));
      code.type='password';
      code.autocomplete='off';
      code.maxLength=10;
      inputs.append(action('Pair PC',()=>{
        const value=code.value;
        code.value='';
        void update({action:'peer-pair',address:address.value.trim(),fingerprint:fingerprint.value.trim(),code:value});
      }));
    }
  }

  function schedule(state) {
    const enabled = toggle(content,'Enable night schedule',state.enabled);
    const group = row(content);
    const hours = Array.from({length:24},(_,index) => index);
    const start = select(group,'Start hour',hours,state.start);
    const end = select(group,'End hour',hours,state.end);
    const dim = select(group,'Screen level (%)',[35,55,80,100],state.dim);
    const hardware = toggle(content,'Also dim the XENEON EDGE backlight',state.hardware);
    text(content,'Only verified displays are adjusted. The previous level returns at dawn unless changed manually.');
    const line = row(content);
    const percent = field(line,'Night backlight (%)',element('input'));
    percent.type = 'number';
    percent.min = 10;
    percent.max = 100;
    percent.value = state.percent;
    line.append(action('Save schedule',() => void update({enabled:enabled.checked,start:Number(start.value),end:Number(end.value),
      dim:Number(dim.value),hardware:hardware.checked,percent:Number(percent.value)})));
    status.textContent = [t(state.night ? 'Night' : 'Day'),state.message && t(state.message)].filter(Boolean).join(' · ');
  }
  async function update(command) {
    const request = ++ticket;
    content.inert = true;
    status.textContent = '…';
    try {
      const result = await (mode === 'devices' ? api.companion(command) : api.nightSchedule(command));
      if (request !== ticket || !dialog.open) return;
      if (!result.ok) throw Error(result.message);
      clearTimeout(expiry);
      status.textContent = '';
      content.replaceChildren();
      if (mode === 'devices') devices(result.state);
      else schedule(result.state);
    } catch (error) {
      if (request === ticket) status.textContent = t(error.message);
    } finally { if (request === ticket) content.inert = false; }
  }
  function open(next) {
    mode = next;
    heading.textContent = t(mode === 'devices' ? 'Phones and tablets' : 'Automatic night mode');
    content.replaceChildren();
    dialog.showModal();
    void update(mode === 'devices' ? {action:'status'} : undefined);
  }
  dialog.addEventListener('close',() => {
    if (dialog.open) return;
    clearTimeout(expiry);
    ticket++;
    content.replaceChildren();
    if (mode === 'devices') void api.companion({action:'cancel'});
  });
  document.getElementById('surface-close').onclick = () => dialog.close();
  document.getElementById('companion-open').onclick = () => open('devices');
  document.getElementById('schedule-open').onclick = () => open('night');
}
