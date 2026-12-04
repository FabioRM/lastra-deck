'use strict';

{
  function bind(list) {
    const tabs = [...list.querySelectorAll('[role="tab"]')];
    function select(tab) {
      for (const item of tabs) {
        const active = item === tab;
        item.setAttribute('aria-selected', String(active));
        item.tabIndex = active ? 0 : -1;
        document.getElementById(item.getAttribute('aria-controls')).hidden = !active;
      }
    }
    for (const tab of tabs) {
      const pane = document.getElementById(tab.getAttribute('aria-controls'));
      pane.addEventListener('settings:reveal', () => { if (!tab.hidden) select(tab); });
      tab.addEventListener('click', () => select(tab));
      tab.addEventListener('keydown', event => {
        const visible = tabs.filter(item => !item.hidden);
        const index = visible.indexOf(tab);
        const next = { ArrowRight: (index + 1) % visible.length, ArrowLeft: (index + visible.length - 1) % visible.length,
          Home: 0, End: visible.length - 1 }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        select(visible[next]);
        visible[next].focus();
      });
    }
    select(tabs[0]);
    return select;
  }

  window.LastraSettingsTabs = Object.freeze({ bind });
  const { t } = window.LastraI18n;
  for (const container of document.querySelectorAll('[data-settings-panes]')) {
    const panes = [...container.querySelectorAll(':scope > [data-settings-pane]')];
    const section = container.closest('[data-settings-panel]');
    const list = document.createElement('div');
    list.className = 'settings-tabs';
    list.setAttribute('role', 'tablist');
    list.setAttribute('aria-labelledby', section.getAttribute('aria-labelledby'));
    for (const [index, pane] of panes.entries()) {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.id = section.id + '-tab-' + index;
      tab.setAttribute('role', 'tab');
      pane.id ||= tab.id + '-panel';
      pane.setAttribute('role', 'tabpanel');
      pane.setAttribute('aria-labelledby', tab.id);
      tab.setAttribute('aria-controls', pane.id);
      list.append(tab);
    }
    function localize() {
      panes.forEach((pane, index) => { list.children[index].textContent = t(pane.dataset.settingsPane); });
    }
    localize();
    document.addEventListener('lastra-language', localize);
    panes[0].before(list);
    bind(list);
  }
}
