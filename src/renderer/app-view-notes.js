'use strict';

{
  const { element, button } = window.LastraDom;

  function mount(container, read, dispatch) {
    const root = element('section', 'notes-view');
    const toolbar = element('div', 'notes-toolbar');
    const readPane = element('article', 'notes-card');
    const editPane = element('section', 'notes-form');
    const pager = element('div', 'notes-pager');
    const notice = element('p', 'app-view-secondary notes-message');
    notice.setAttribute('role', 'status');
    const keyboardPanel = element('div', 'notes-keyboard-panel');
    keyboardPanel.setAttribute('aria-label', 'Touch keyboard');
    const keyboard = element('div', 'notes-keyboard');
    const newline = button('New line', () => { if (keyboardTarget) applyKeyboard(keyboardTarget.value + '\n'); });
    keyboardPanel.append(keyboard, newline);
    keyboardPanel.hidden = true;
    const tabs = {};
    const actions = element('div', 'notes-toolbar-actions');
    const page = { notes: 0, lists: 0, counters: 0 };
    let collection = 'notes';
    let state;
    let draft;
    let keyboardTarget;
    let visible = false;
    let pending = false;
    let epoch = 0;

    function items() { return (draft ?? state?.document)?.[collection] ?? []; }
    function current() { return items()[page[collection]]; }
    const isNote = () => collection === 'notes';
    const type = () => isNote() ? 'note' : collection === 'counters' ? 'counter' : 'checklist';

    const priority = { high: 'High', normal: 'Normal', low: 'Low' };
    const rank = { high: 0, normal: 1, low: 2 };
    const cadence = days => !days ? 'Once' : days === 1 ? 'Daily' : days === 7 ? 'Weekly' : 'Every ' + days + ' days';
    let refresh;
    let activeClock;
    function scheduleRefresh() {
      clearTimeout(refresh);
      if (!visible || pending || draft || document.hidden) return;
      if (collection === 'counters' && activeClock) {
        const tick = () => {
          const now = Date.now();
          let running = false;
          for (const { counter, clock } of activeClock) {
            const ms = counter.elapsed + (counter.started === null ? 0 : Math.max(0, now - counter.started));
            const secs = Math.floor(ms / 1000);
            const time = [Math.floor(secs / 3600), Math.floor(secs / 60) % 60, secs % 60]
              .map(v => String(v).padStart(2, '0')).join(':');
            if (clock.textContent !== time) clock.textContent = time;
            running ||= counter.started !== null;
          }
          if (running) refresh = setTimeout(tick, 1000);
        };
        tick();
      } else if (collection === 'lists' && items().some(list => list.items.some(task => task.resetDay))) {
        const next = new Date();
        next.setHours(24,0,0,50);
        refresh = setTimeout(() => { if (!draft && !pending) void load(); }, Math.max(100, next.getTime() - Date.now()));
      }
    }

    async function applyOne(update) {
      if (pending || draft || !visible) return;
      const copy = structuredClone(state.document);
      update(copy);
      pending = true;
      readPane.inert = true;
      edit.disabled = true;
      clearTimeout(refresh);
      const request = ++epoch;
      try {
        const result = await dispatch({ action:'save', revision:state.revision, document:copy });
        if (result?.snapshot) {
          state = result.snapshot;
          notice.textContent = '';
        } else if (visible && request === epoch) await load();
      } catch {
        notice.textContent = 'Could not save. Reopen this view to reload.';
      } finally {
        pending = false;
        readPane.inert = false;
        render();
      }
    }

    function renderCounters() {
      activeClock = [];
      const cards = element('div','notes-counters');
      for (const [index,counter] of items().entries()) {
        const card = element('article','notes-counter');
        const update = change => applyOne(copy => change(copy.counters[index]));
        const clock = element('span','notes-clock');
        activeClock.push({counter,clock});
        const controls = element('div','notes-toolbar');
        const running = counter.started !== null;
        controls.append(button('−1', () => update(c => c.value--), { disabled:counter.value <= -999999 }),
          element('strong','notes-count',String(counter.value)),
          button('+1', () => update(c => c.value++), { disabled:counter.value >= 999999 }));
        const times = element('div','notes-toolbar');
        times.append(button(running ? 'Pause' : 'Start', () => update(c => {
          if (c.started === null) c.started = Date.now();
          else {
            c.elapsed += Math.max(0, Date.now() - c.started);
            c.started = null;
          }
        })), button('Reset', () => update(c => {
          c.value = c.elapsed = 0;
          c.started = null;
        }), { disabled:running }));
        card.append(element('h4','notes-title',counter.title), controls, clock, times);
        cards.append(card);
      }
      readPane.replaceChildren(items().length ? cards : element('p','app-view-secondary','Add a counter for each round, stint or resource.'));
    }

    function taskOptions(task) {
      const row = element('div', 'notes-toolbar notes-options');
      const cycle = button('', () => {
        task.priority = ({ normal:'high', high:'low', low:'normal' })[task.priority ?? 'normal'];
        display();
      });
      const repeat = button('', () => {
        setDays(!task.repeatDays ? 1 : task.repeatDays === 1 ? 7 : 0);
      });
      const less = button('−1 day', () => setDays(task.repeatDays - 1));
      const more = button('+1 day', () => setDays((task.repeatDays ?? 0) + 1));
      function setDays(days) {
        task.repeatDays = Math.min(365, Math.max(0, days));
        delete task.resetDay;
        display();
      }
      function display() {
        cycle.textContent = 'Priority · ' + priority[task.priority ?? 'normal'];
        repeat.textContent = cadence(task.repeatDays);
        less.disabled = !task.repeatDays;
        more.disabled = task.repeatDays >= 365;
      }
      display();
      row.append(cycle, repeat, less, more);
      return row;
    }


    function showKeyboard(target) {
      keyboardTarget = target;
      keyboardPanel.hidden = !target;
      newline.hidden = target?.tagName !== 'TEXTAREA';
      if (target) target.closest('label').after(keyboardPanel);
    }

    function applyKeyboard(value) {
      if (!keyboardTarget?.isConnected || pending) return;
      if (value.length > keyboardTarget.maxLength) return;
      keyboardTarget.value = value;
      keyboardTarget.dispatchEvent(new Event('input'));
    }

    window.mountLastraTouchKeyboard(keyboard, { extended: true, extraLetters: 'àèéìòù',
      getValue: () => keyboardTarget?.value ?? '', setValue: applyKeyboard, done: () => showKeyboard(null) });

    function field(label, value, limit, change, multiline = false) {
      const wrapper = element('label', 'notes-field', label);
      const input = element(multiline ? 'textarea' : 'input', '');
      if (!multiline) input.type = 'text';
      input.value = value;
      input.maxLength = limit;
      input.autocomplete = 'off';
      input.inputMode = 'none';
      input.addEventListener('click', () => showKeyboard(input));
      input.addEventListener('input', () => change(input.value));
      wrapper.append(input);
      return wrapper;
    }

    function renderReading(entry) {
      if (collection === 'counters') return renderCounters();
      if (!entry) {
        readPane.replaceChildren(element('p', 'app-view-secondary', isNote() ? 'No notes yet.' : 'No checklists yet.'));
        return;
      }
      const heading = element('h4', 'notes-title', entry.title);
      if (isNote()) {
        readPane.replaceChildren(heading, element('p', 'notes-text', entry.body));
        return;
      }
      const completed = entry.items.filter(({ done }) => done).length;
      readPane.replaceChildren(heading, element('p', 'app-view-secondary', `${completed} / ${entry.items.length} done`));
      for (const done of [false,true]) {
        const group = entry.items.filter(task => task.done === done)
          .sort((a,b) => rank[a.priority ?? 'normal'] - rank[b.priority ?? 'normal']);
        if (!group.length) continue;
        const tasks = element('ul', 'notes-tasks');
        for (const task of group) {
          const row = element('li', '', '');
          row.dataset.done = String(done);
          const toggle = button(done ? '✓' : '○', () => applyOne(copy => {
            const item = copy.lists[page.lists].items.find(t => t.id === task.id);
            item.done = !item.done;
            delete item.resetDay;
          }), { pressed:done, label:task.label });
          const line = element('div','');
          const meta = [priority[task.priority], task.repeatDays && cadence(task.repeatDays)].filter(Boolean);
          if (meta.length) line.append(element('small','app-view-secondary',meta.join(' · ')));
          line.append(element('span','notes-label',task.label));
          row.append(toggle,line);
          tasks.append(row);
        }
        readPane.append(element('h5','notes-group',done ? 'Completed' : 'Open'),tasks);
      }
    }

    function renderEditor(entry) {
      if (!entry) {
        editPane.replaceChildren(element('p', 'app-view-secondary', `Add a ${type()} to get started.`));
        return;
      }
      const { limits } = state;
      const title = field('Title', entry.title, limits.title, (value) => { entry.title = value; });
      const remove = button(`Remove ${type()}`, () => {
        items().splice(page[collection], 1);
        render();
      });
      if (isNote()) {
        const body = field('Note', entry.body, limits.note, (value) => { entry.body = value; }, true);
        editPane.replaceChildren(title, body, remove);
        return;
      }
      if (collection === 'counters') {
        editPane.replaceChildren(title, remove);
        return;
      }
      const tasks = entry.items.map((task, index) => {
        const line = element('div', 'notes-task-edit');
        const title = field(`Task ${index + 1}`, task.label, limits.task, (value) => { task.label = value; });
        const done = button('Done', () => {
          task.done = !task.done;
          delete task.resetDay;
          done.setAttribute('aria-pressed', String(task.done));
        });
        done.setAttribute('aria-label', `Task ${index + 1} done`);
        done.setAttribute('aria-pressed', String(task.done));
        const deleteTask = button('Remove task', () => {
          entry.items.splice(index, 1);
          render();
        });
        line.append(title, done, deleteTask, taskOptions(task));
        return line;
      });
      const add = button('Add task', () => {
        entry.items.push({ id: crypto.randomUUID(), label: '', done: false });
        render();
        editPane.querySelector('.notes-task-edit:last-of-type input')?.focus();
      });
      add.disabled = entry.items.length >= limits.items;
      editPane.replaceChildren(title, ...tasks, add, remove);
    }

    function render() {
      showKeyboard(null);
      const group = items();
      const total = group.length;
      page[collection] = Math.min(page[collection], Math.max(0, total - 1));
      for (const [name, tab] of Object.entries(tabs)) {
        tab.setAttribute('aria-pressed', String(name === collection));
        tab.disabled = pending;
      }
      previous.disabled = pending || page[collection] === 0;
      next.disabled = pending || page[collection] >= total - 1;
      position.textContent = `${page[collection] + 1} / ${total}`;
      pager.hidden = total <= 1 || (!draft && collection === 'counters');
      readPane.hidden = Boolean(draft) || state?.status !== 'ready';
      editPane.hidden = !draft;
      editPane.inert = pending;
      edit.hidden = Boolean(draft);
      edit.disabled = pending || state?.status !== 'ready';
      edit.textContent = isNote() ? 'Edit notes' : collection === 'counters' ? 'Edit counters' : 'Edit checklists';
      addEntry.hidden = save.hidden = cancel.hidden = !draft;
      addEntry.textContent = `New ${type()}`;
      addEntry.disabled = pending || total >= (state?.limits?.entries ?? 0);
      save.disabled = cancel.disabled = pending;
      if (draft) renderEditor(current());
      else if (state?.status === 'ready') renderReading(current());
      scheduleRefresh();
    }

    async function saveDraft() {
      pending = true;
      render();
      try {
        const result = await dispatch({ action: 'save', revision: state.revision, document: draft });
        if (result?.snapshot) {
          state = result.snapshot;
          draft = undefined;
          notice.textContent = 'Saved locally.';
        }
      } finally {
        pending = false;
        render();
        if (!draft) edit.focus({ preventScroll: true });
      }
    }

    async function load() {
      const request = ++epoch;
      notice.textContent = 'Reading local notes…';
      try {
        const next = await read();
        if (!visible || request !== epoch) return;
        state = next;
        notice.textContent = next.error ?? '';
      } catch {
        if (!visible || request !== epoch) return;
        state = undefined;
        notice.textContent = 'The local notes could not be read.';
      }
      render();
    }

    for (const [id, label] of [['notes', 'Notes'], ['lists', 'Checklists'], ['counters', 'Game counters']]) {
      tabs[id] = button(label, () => {
        collection = id;
        render();
      });
    }
    const edit = button('Edit notes', () => {
      draft = structuredClone(state.document);
      notice.textContent = '';
      render();
      (editPane.querySelector('input') ?? addEntry).focus({ preventScroll: true });
    });
    const addEntry = button('New note', () => {
      const id = crypto.randomUUID();
      if (collection === 'counters') {
        draft.counters ??= [];
        draft.counters.push({ id, title:'New counter', value:0, elapsed:0, started:null });
      } else items().push(isNote() ? { id, title: 'New note', body: '' } : { id, title: 'New checklist', items: [] });
      page[collection] = items().length - 1;
      render();
      editPane.querySelector('input')?.focus({ preventScroll: true });
    });
    const cancel = button('Cancel edits', () => {
      draft = undefined;
      notice.textContent = '';
      render();
      edit.focus({ preventScroll: true });
      if (visible) void load();
    });
    cancel.classList.add('notes-cancel');
    const save = button('Save changes', () => { if (!pending) void saveDraft(); });
    const previous = button('Previous', () => { page[collection]--; render(); });
    const next = button('Next', () => { page[collection]++; render(); });
    const position = element('span', 'app-view-secondary');
    actions.append(edit, addEntry, save, cancel);
    toolbar.append(tabs.notes, tabs.lists, tabs.counters, actions);
    pager.append(previous, position, next);
    root.append(toolbar, notice, pager, readPane, editPane, keyboardPanel);
    container.append(root);
    render();

    function setVisible(active) {
      if (visible === active) return;
      visible = active;
      epoch++;
      if (active && !draft) void load();
      if (!active) {
        clearTimeout(refresh);
        showKeyboard(null);
      }
    }
    function onVisibility() {
      if (!document.hidden && visible && !draft && !pending && collection === 'lists') void load();
      else scheduleRefresh();
    }
    document.addEventListener('visibilitychange', onVisibility);
    return { setVisible, destroy() {
      setVisible(false);
      document.removeEventListener('visibilitychange', onVisibility);
    } };
  }

  window.LastraNotesView = { mount };
}
