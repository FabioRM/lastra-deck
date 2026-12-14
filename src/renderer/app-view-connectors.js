'use strict';

{
  const { element, button } = window.LastraDom;
  const { t } = window.LastraI18n;
  const labels = { ready:'Available', delayed:'Delayed', stale:'Stale', unavailable:'Unavailable', setup:'Edit connection to add sources, markets or commands.',
    invalid:'Check source settings', loading:'Loading…', stock:'Stock', index:'Index', fx:'Currency', crypto:'Crypto' };
  const caption = key => t(labels[key] ?? key);
  const number = new Intl.NumberFormat(undefined,{maximumSignificantDigits:9});
  const time = stamp => new Date(stamp).toLocaleString();

  function sparkline(points) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 300 48');
    svg.setAttribute('aria-hidden','true');
    svg.setAttribute('class','connector-chart');
    const line = document.createElementNS(svg.namespaceURI,'polyline');
    const min = Math.min(...points), max = Math.max(...points);
    line.setAttribute('points',points.map((value,i) =>
      [i * 300 / (points.length - 1), max === min ? 24 : 45 - (value - min) / (max - min) * 42].join(',')).join(' '));
    svg.append(line);
    return svg;
  }

  function market(row) {
    const card = element('article','ha-card');
    const heading = element('header','ha-bar ha-heading');
    heading.append(element('strong','',row.symbol + ' · ' + caption(row.kind)),element('span','app-view-badge',caption(row.status)));
    card.append(heading);
    if (row.at) {
      card.append(element('strong','ha-state',number.format(row.price) + ' ' + row.currency + '   ' + (row.change > 0 ? '+' : '') + number.format(row.change) + '%'),
        sparkline(row.points),element('small','',time(row.at) + (row.threshold ? ' · ' + t('Alert') + ' ±' + row.threshold + '%' : '')));
    }
    card.append(element('span','app-view-secondary',row.provider + ' · ' + row.host));
    return card;
  }

  function sportsCard(row,selected) {
    const card = element('article','ha-card sports-card');
    const heading = element('strong','',row.competition + (row.club ? ' · ' + row.club : ''));
    const tabs = element('div','ha-bar');
    const content = element('div','sports-content');
    const id = JSON.stringify([row.competition,row.club]);
    const games = button(t('Matches'),() => show(false));
    const table = button(t('Standings'),() => show(true));
    tabs.append(games,table);
    card.append(heading,tabs,content,element('small','app-view-secondary',caption(row.status) +
      (row.at ? ' · ' + time(row.at) : '')));
    function show(standings) {
      selected.set(id,standings);
      games.setAttribute('aria-pressed',String(!standings));
      table.setAttribute('aria-pressed',String(standings));
      content.replaceChildren();
      if (standings) {
        for (const team of row.table) {
          const line = element(team.team === row.club ? 'strong' : 'span','sports-line');
          line.append(element('span','',team.rank + '. ' + team.team),
            element('span','',team.played + ' ' + t('played') + ' · ' + team.points + ' ' + t('pts')));
          content.append(line);
        }
      } else {
        for (const game of row.games) {
          const labels = {live:'Live',scheduled:'Next kickoff',final:'Latest result'};
          content.append(element('small','app-view-secondary',t(labels[game.phase]) + ' · ' + time(game.kickoff)),
            element('strong','',game.home + (game.phase === 'scheduled' ? ' – ' :
              '  ' + game.homeScore + ' : ' + game.awayScore + '  ') + game.away));
        }
      }
      if (!content.childElementCount) content.append(element('p','',t('Unavailable')));
    }
    show(selected.get(id) === true);
    return card;
  }

  function mount(container,read,dispatch) {
    const sportsTabs = new Map();
    const root = element('section','ha-view connector-view');
    const bar = element('header','ha-bar');
    const status = element('p','app-view-secondary');
    const question = element('div','ha-bar ha-question');
    const result = element('p','connector-result');
    const cards = element('div','ha-cards');
    status.setAttribute('role','status');
    result.setAttribute('role','status');
    root.append(bar,status,question,result,cards);
    container.replaceChildren(root);
    let visible = false, generation = 0, signature, revision, timer, busy = false;

    function clear(cancel = false) {
      clearTimeout(timer);
      if (cancel && question.childElementCount) void dispatch({action:'cancel'},true);
      question.replaceChildren();
    }

    async function send(item,confirmation) {
      if (busy || !visible) return;
      const token = generation;
      const expected = revision;
      clear();
      busy = cards.inert = true;
      result.textContent = '';
      try {
        const response = await dispatch({action:'send',id:item.id,revision,confirmation});
        if (!visible || token !== generation || expected !== revision) return;
        if (response?.challenge) {
          question.append(element('strong','',item.label + ' · ' + item.destination),
            button(t('Confirm'),() => send(item,response.challenge)),button(t('Cancel'),() => clear(true)));
          timer = setTimeout(() => clear(true),11000);
        } else if (response?.reply) result.textContent = item.label + ' · ' + t(response.reply);
      } finally { busy = cards.inert = false; }
    }

    function render(state) {
      const next = JSON.stringify(state);
      if (next === signature) return;
      signature = next;
      if (revision !== state.revision) {
        clear(true);
        result.textContent = '';
        revision = state.revision;
        sportsTabs.clear();
      }
      status.textContent = state.message || state.error || caption(state.status);
      cards.replaceChildren();
      for (const command of state.commands ?? []) {
        const card = element('article','ha-card');
        card.append(element('small','app-view-secondary',command.kind.toUpperCase() + ' · ' + command.destination),
          button(command.label,() => send(command)));
        cards.append(card);
      }
      for (const row of state.competitions ?? []) cards.append(sportsCard(row,sportsTabs));
      for (const row of state.quotes ?? []) cards.append(market(row));
      for (const row of state.rows ?? []) {
        const card = element('article','ha-card');
        card.append(element('strong','',row.label + ' · ' + row.kind.toUpperCase()),
          element('span','ha-state',row.value ?? '—'), element('small','',caption(row.status) + (row.at ? ' · ' + time(row.at) : '')));
        cards.append(card);
      }
    }

    const feed = window.createVisibleFeed(read,render,{interval:30000,error:t('Source unavailable')});
    bar.append(button(t('Edit connection'),() => { clear(true); void dispatch({action:'configure'}); }),
      button(t('Refresh'),() => { clear(true); feed.reload(); }));
    function setVisible(value) {
      if (visible === value) return;
      generation++;
      visible = value;
      feed.setVisible(value);
      if (!visible) {
        clear();
        result.textContent = '';
        void dispatch({action:'stop'},true);
      }
    }
    return {setVisible,destroy:() => setVisible(false)};
  }
  window.LastraConnectors = {mount};
}
