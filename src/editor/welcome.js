'use strict';

{
  const {element,button} = window.LastraDom;
  const api = window.lastraEditor;
  const t = (label,values) => window.LastraI18n.t(label,values);
  const dialog = document.getElementById('welcome');
  const body = document.getElementById('welcome-body');
  const heading = document.getElementById('welcome-title');
  const status = document.getElementById('welcome-status');
  const controls = document.getElementById('welcome-buttons');
  const cancel = document.getElementById('welcome-close');
  const tab = name => document.querySelector('[data-desktop-tab="'+name+'"]').click();
  let active = false;
  function show(title) {
    heading.textContent = t(title);
    body.replaceChildren();
    controls.replaceChildren();
    status.textContent = '';
    if (!dialog.open) dialog.showModal();
    heading.focus();
  }
  function add(label,fn) {
    controls.append(button(t(label),fn));
  }
  function explain(text) {
    body.append(element('p','muted',t(text)));
  }
  function selection(label,choices) {
    const field = element('label','field',t(label));
    const input = element('select');
    for (const [id,name] of choices) input.append(new Option(name,id));
    field.append(input);
    body.append(field);
    return input;
  }

  const tour = [
    ['Choose your display','Display settings let you select the deck, change text size and save power.','appearance-settings'],
    ['Choose what stays on the deck','Deck behavior controls activity switching, favorite pages, paired screens and night hours.','behavior-settings'],
    ['Make a page your own','Choose a key or widget to edit it. Preview the layout before saving. Undo keeps experiments in your draft.',null],
    ['Keep a backup','Use Settings to export your configuration before making large changes. Review the included files before restoring.','general-settings'],
  ];
  function step(index) {
    const [title,detail,section] = tour[index];
    tab(section ? 'settings' : 'profile');
    if (section) document.querySelector('[data-settings-section="'+section+'"]')?.click();
    show(title);
    explain(detail);
    status.textContent = (index+1)+' / '+tour.length;
    if (index) add('Back',()=>step(index-1));
    if (index < tour.length-1) add('Next',()=>step(index+1));
    else add('Finish',()=>dialog.close());
  }

  function setup(info) {
    show('Welcome to Lastra');
    explain('Select a screen and choose a starting point. You can change these later in Settings.');
    const choices = [['',t('Detect automatically')],...info.displays.map(display=>[
      display.id,display.label+(display.id===info.recommended?' · '+t('Recommended'):''),
    ])];
    const display = selection('Deck display',choices);
    const initial = info.display || info.recommended || '';
    display.value = choices.some(([id])=>id===initial) ? initial : '';
    display.disabled = info.windowed;
    if (!info.recommended && !info.windowed) explain('No XENEON EDGE detected. Reconnect the panel or continue in the editor.');
    const use = selection('How will you use the panel?',[
      ['work','Work'],['meetings','Meetings'],['vscode','VS Code'],['streaming','Streaming'],
      ['editing','Video and image editing'],['sim-racing','Sim racing'],
    ].map(([id,name])=>[id,t(name)]));
    explain('Review the matching template to copy pages into your draft. Your saved layout stays intact until you save.');
    async function proceed(review) {
      if (active) return;
      active = true;
      cancel.disabled = controls.inert = body.inert = true;
      try {
        if (!info.windowed && display.value !== initial) {
          const result = await api.setDeckBehavior({type:'display',id:display.value});
          if (!result.displaySaved) throw Error();
        }
        dialog.close();
        if (review) {
          tab('profile');
          await window.reviewStarterTemplate(use.value);
        }
      } catch {
        if (!dialog.open) dialog.showModal();
        status.textContent = t('Could not apply setup. Recheck the display in Settings.');
      } finally { active = cancel.disabled = controls.inert = body.inert = false; }
    }
    add('Review starter layout',()=>void proceed(true));
    add('Keep current layout',()=>void proceed(false));
    add('Take a tour',()=>step(0));
  }
  function notes(info) {
    show('What changed');
    body.append(element('strong','',t('Installed version {version}',{version:info.version})));
    const list = element('ul');
    for (const text of info.notes) list.append(element('li','',t(text)));
    body.append(list);
    if (!info.notes.length) explain('Open the release history under About to see changes for this version.');
    add('Take a tour',()=>step(0));
  }
  async function open(mode) {
    const info = await api.welcome();
    const page = mode || info.pending;
    if (!page || dialog.open || document.querySelector('dialog[open]')) return;
    if (page === 'setup') setup(info);
    else notes(info);
    if (page === info.pending) await api.welcome('seen');
  }
  function launch(mode) {
    open(mode).catch(()=>{ if (dialog.open) status.textContent = t('Could not save your preference.'); });
  }
  dialog.addEventListener('cancel',event=>{ if (active) event.preventDefault(); });
  cancel.onclick = ()=>dialog.close();
  document.getElementById('welcome-setup').onclick = ()=>launch('setup');
  document.getElementById('welcome-notes').onclick = ()=>launch('notes');
  document.getElementById('welcome-tour').onclick = ()=>step(0);
  window.startLastraWelcome = ()=>launch();
}
