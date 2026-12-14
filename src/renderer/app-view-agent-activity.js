'use strict';

{
  const { element } = window.LastraWidgetComponents;
  const t = label => window.LastraI18n.t(label);
  const labels = { offline:'Offline', idle:'Idle', saved:'Saved link', unknown:'Unknown', error:'Failed', approval:'Waiting', running: 'Running', waiting: 'Waiting', completed: 'Completed', failed: 'Failed' };
  const time = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });

  function mount(container, read, dispatch) {
    const root = element('section', 'agent-activity');
    const status = element('p', 'app-view-secondary');
    status.setAttribute('role', 'status');
    const result = element('p', 'app-view-secondary');
    result.setAttribute('role', 'status');
    const list = element('ul', 'agent-activity-list');
    const tools = element('div','agent-session-tools');
    const edit = element('button','',t('Edit saved sessions'));
    edit.type = 'button';
    edit.addEventListener('click',() => void dispatch({action:'edit-sessions'}));
    tools.append(edit);
    root.append(tools,status,result,list);
    container.replaceChildren(root);
    let previous;
    let pending;

    async function pin(run, button) {
      if (pending) return;
      pending = run.id;
      button.disabled = true;
      result.textContent = '';
      try {
        const outcome = await dispatch({ action: 'pin', id: run.id, revision: run.revision, pinned: !run.pinned }, true);
        result.textContent = outcome?.ok ? '' : 'The run changed or cannot be pinned. Check its latest status.';
      } finally {
        pending = undefined;
        button.disabled = false;
        feed.reload();
      }
    }

    function shortcut(item,label,command) {
      const button = element('button','',label);
      button.type = 'button';
      button.addEventListener('click',async () => {
        button.disabled = true;
        try { await dispatch(command); } finally { button.disabled = false; }
      });
      item.append(button);
    }

    function links(item,session,run) {
      const context = run ? {runId:run.id,revision:run.revision} : {};
      if (session.host) shortcut(item,t('Open') + ' · ' + session.name + ' · ' + session.host,
        {action:'session-link',id:session.id,...context});
      if (session.folder) shortcut(item,t('Open project folder') + ' · ' + session.project,
        {action:'project-folder',id:session.id,...context});
    }

    const editRules = element('button', '', t('Edit workflow rules'));
    editRules.type = 'button';
    editRules.hidden = true;
    editRules.addEventListener('click', () => void dispatch({ action: 'workflow-edit' }));
    tools.append(editRules);

    function workflowCard(rule) {
      const item = element('li', 'agent-activity-card');
      const { id, revision, page, agent, enabled, paused } = rule;
      const send = (label, action) => shortcut(item, label, { action: 'workflow-' + action, id, revision, page, agent });
      const names = { 'job-failed': t('Command failed'), alert: t('Alerts'), meeting: t('Meeting'),
        deck: t('Deck key'), manual: t('Manual') };
      item.append(element('h3', '', id + ' → ' + agent),
        element('p', '', rule.project + ' · ' + page),
        element('p', '', rule.prompt),
        element('p', 'app-view-secondary', rule.triggers.map(type => names[type]).join(' · ') +
          ' · ' + rule.cooldownSeconds + ' s · ' + t('Sent') + ' ' + rule.sent));
      if (!enabled) send(t('Enable for this session'), 'enable');
      else {
        if (!paused && rule.triggers.includes('manual')) {
          if (rule.retryAt > Date.now()) item.append(element('p', '', t('Ready at') + ' ' + time.format(rule.retryAt)));
          else send(t('Send handoff'), 'send');
        }
        send(paused ? t('Resume') : t('Pause'), paused ? 'resume' : 'pause');
        send(t('Disable'), 'disable');
      }
      return item;
    }

    function jobCard(job) {
      const item = element('li', 'agent-activity-card');
      item.append(element('h3', '', job.name), element('p', '', job.agent + ' · ' + job.status));
      const stop = element('button', '', t('Stop command'));
      stop.type = 'button';
      let until = 0;
      stop.addEventListener('click', async () => {
        if (Date.now() >= until) {
          until = Date.now() + 5000;
          stop.textContent = t('Confirm stop');
          setTimeout(() => { if (Date.now() >= until) stop.textContent = t('Stop command'); }, 5000);
          return;
        }
        until = 0;
        stop.disabled = true;
        try { await dispatch({ action: 'workflow-stop', id: job.id, revision: job.revision }); }
        finally { stop.disabled = false; stop.textContent = t('Stop command'); feed.reload(); }
      });
      item.append(stop);
      return item;
    }

    function sessionCard(session) {
      const item = element('li','agent-activity-card');
      const heading = element('header');
      heading.append(element('h3','',session.name),element('span','app-view-badge',t(labels[session.state] ?? 'Unknown')));
      item.append(heading,element('p','app-view-secondary',session.project));
      links(item,session);
      if (session.terminalAvailable) shortcut(item,t('Focus terminal'),{action:'claude-terminal',id:session.session});
      if (session.chat) shortcut(item,t('Open chat'),{action:'claude-chat',id:session.id});
      return item;
    }

    function card(run,saved) {
      const item = element('li', 'agent-activity-card');
      const heading = element('header');
      const label = element('span', 'app-view-badge', t(labels[run.state]));
      label.dataset.state = run.state;
      heading.append(element('h3', '', run.summary), label);
      const meta = element('p', 'app-view-secondary');
      const updated = element('time', '', time.format(run.updatedAt));
      updated.dateTime = new Date(run.updatedAt).toISOString();
      meta.append([run.project, `Agent ${run.agent}`].filter(Boolean).join(' · '), ' · ', updated);
      item.append(heading, meta);
      if (run.request) item.append(element('p','',t('Latest request') + ' · ' + run.request));
      const session = run.linkId && saved.find(row => row.id === run.linkId);
      if (session) links(item,session,run);
      if (run.step) item.append(element('p', '', run.step));
      if (run.waitReason) item.append(element('p', 'agent-wait-reason', run.waitReason));
      if (run.progress !== undefined) {
        const progress = element('progress');
        progress.max = 100;
        progress.value = run.progress;
        progress.setAttribute('aria-label', 'Run progress');
        const reading = element('div', 'agent-activity-progress');
        reading.append(progress, element('span', '', `${run.progress}%`));
        item.append(reading);
      }
      const button = element('button', 'agent-activity-pin', run.pinned ? 'Unpin' : 'Pin');
      button.type = 'button';
      button.dataset.runId = run.id;
      button.setAttribute('aria-pressed', String(run.pinned));
      button.disabled = pending === run.id;
      button.addEventListener('click', () => void pin(run, button));
      item.append(button);
      return item;
    }

    const feed = window.createVisibleFeed(read, (state) => {
      const routes = state.workflows?.routes ?? [];
      const signature = JSON.stringify([state, routes.map(rule => rule.retryAt > Date.now())]);
      if (signature === previous) return;
      previous = signature;
      editRules.hidden = !state.workflows;
      const jobs = state.workflows?.jobs ?? [];
      const runs = state.runs ?? [];
      const saved = state.saved ?? [];
      const cards = [
        ...saved,
        ...(state.claude ?? []).map(row => ({...row,name:'Claude Code'})),
        ...(state.chats ?? []).map(row => ({...row,project:'Claude',state:'saved',chat:true})),
      ];
      status.textContent = state.workflows?.error ?? state.error ?? (state.status === 'loading' ? t('Reading agent activity…')
        : routes.length || jobs.length || runs.length || cards.length ? '' : state.codex ? t('Add a local thread or a saved session link.')
          : state.status === 'unavailable' ? t('Grant Publish agent run activity in the Lastra tray to connect an agent.')
            : t('No agent runs in this activity.'));
      if (state.codex && state.usage?.length && !status.textContent)
        status.textContent=state.usage.map(item=>t('Plan usage')+' · '+item.percent+'% / '+item.minutes+' min'+
          (item.reset?' · '+t('Resets')+' '+new Date(item.reset*1000).toLocaleString():'')).join('   ·   ');
      const focused = document.activeElement?.dataset.runId;
      list.replaceChildren(...jobs.map(jobCard), ...routes.map(workflowCard), ...runs.map(run => card(run,saved)), ...cards.map(sessionCard));
      if (focused) [...list.querySelectorAll('.agent-activity-pin')].find((button) => button.dataset.runId === focused)?.focus({ preventScroll: true });
    }, { interval:state => state?.codex ? 5000 : 2000, error: 'Agent activity could not be read.' });
    return feed;
  }

  window.LastraAgentActivity = { mount };
}
