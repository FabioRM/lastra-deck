'use strict';

const { ReviewedViews, specs, check } = require('./mcp-reviewed-views');

const sources = ['spotify', 'twitch', 'youtube-live', 'jellyfin', 'streaming-watchlist'];
const actions = ['next', 'previous', 'seek', 'queue', 'playlist', 'marker', 'open', 'player', 'pause', 'resume'];
const { viewSpec, actionSpec } = specs(sources, actions);
const parse = actionSpec.parameters;
actionSpec.inputSchema.properties.positionMs = { type: 'integer', minimum: 0, maximum: 604800000 };
actionSpec.parameters = args => {
  if (args?.command !== 'request' || args.action !== 'seek') return parse(args);
  const { positionMs, ...base } = args;
  check(Number.isSafeInteger(positionMs) && positionMs >= 0 && positionMs <= 604800000);
  return { ...parse(base), positionMs };
};

async function spotify(provider) {
  const snapshot = await provider.account.snapshot({ refresh: true, includeControl: true });
  const control = snapshot.controlTarget;
  if (!control || snapshot.stale) return { status: snapshot.status === 'connected' ? 'unavailable' : snapshot.status, rows: [] };
  const { position, ...identity } = control;
  const review = { device: control.deviceName, item: control.itemName };
  const transport = ['next', 'previous', 'seek', 'queue'].filter(action => control[action] &&
    (action !== 'queue' || snapshot.canQueue));
  const rows = [{ control, identity: [identity, transport], review, actions: transport, duration: control.duration,
    display: { kind: 'playback', durationMs: control.duration, positionMs: position, playing: control.playing } }];
  if (control.playlist && provider.playlistSnapshot().status === 'ready') {
    for (const entry of provider.playlists) {
      rows.push({ control, identity: [identity, entry], review: { ...review, playlist: entry.name, url: entry.url },
        actions: ['playlist'], playlist: 'spotify:playlist:' + entry.url.split('/').at(-1),
        display: { kind: 'playlist', name: entry.name } });
    }
  }
  return { status: 'ready', rows };
}

async function cards(source, provider) {
  const state = await provider.snapshot();
  if (source === 'streaming-watchlist') {
    if (state.message) return { status: 'invalid', rows: [] };
    return { status: 'ready', rows: provider.titles.map(title => ({
      identity: title, review: { title: title.name, url: title.url, browser: title.browser }, title,
      actions: ['open'], display: { kind: 'title', name: title.name },
    })) };
  }
  if (state.status !== 'ready' || !state.selected || !state.items?.length) {
    return { status: state.status === 'ready' ? 'empty' : state.status, rows: [] };
  }
  // Broadcast cards after the first two can include chat messages. Never expose them.
  const entries = source === 'jellyfin' ? state.items : state.items.slice(0, 2);
  const rows = entries.map((item, index) => {
    const actions = ['open'];
    if (source === 'twitch' && item.marker && state.live) actions.push('marker');
    if (source === 'youtube-live' && item.player) actions.push('player');
    if (source === 'jellyfin' && ['Pause', 'Resume'].includes(item.control)) actions.push(item.control.toLowerCase());
    const command = { account: state.selected, item: item.id };
    const display = source === 'jellyfin' ? { kind: 'session', name: item.name, state: item.control === 'Resume' ? 'paused' :
      item.control === 'Pause' ? 'playing' : 'unknown' } : { kind: index ? 'channel' : 'broadcast', name: item.name, live: state.live };
    return { command, identity: [command, actions, display], display, actions, review: { name: item.name, detail: item.detail } };
  });
  return { status: 'ready', rows, sampledAt: state.at };
}

class Production extends ReviewedViews {
  audit = 'Review production request';
  operation = 'Approve media or production action';
  constructor(options) { super(options); this.visible = options.visible; }
  async inspect({ source }, client, authorized) {
    check(authorized() && !client.project && sources.includes(source));
    const provider = this.providers[source];
    if (!provider || !this.visible(source)) return { source, status: provider ? 'hidden' : 'unsupported', rows: [], items: [] };
    const result = await (source === 'spotify' ? spotify(provider) : cards(source, provider));
    check(authorized() && this.visible(source));
    const rows = result.rows.map(row => ({ ...row, target: this.alias(client, source, row.identity) }));
    return { ...result, source, rows, items: rows.map(({ display, actions, target }) => ({ ...display, actions, target })) };
  }
  checkPending() {
    super.checkPending();
    if (this.pending && !this.visible(this.pending.source)) this.finish(this.pending, 'cancelled');
  }
  async apply(source, row, action, current, item) {
    check(current());
    const provider = this.providers[source];
    if (source === 'spotify') {
      const lease = provider.account.holdPlaybackControl(row.control);
      check(lease);
      try {
        return { confirmed: await lease.transport({ action, position: item.positionMs, playlist: row.playlist },
          current, item.controller.signal) };
      } finally { lease.release(); }
    }
    if (source === 'streaming-watchlist') return provider.openTitle(row.title);
    if (action === 'marker') {
      const command = { ...row.command, action };
      const challenge = await provider.change(command, current);
      check(current() && challenge.ok && challenge.confirm);
      const result = await provider.change({ ...command, confirm: challenge.confirm }, current);
      return { confirmed: result.ok };
    }
    return provider.change({ ...row.command, action: action === 'pause' || action === 'resume' ? 'control' : action }, current);
  }
}

module.exports = { Production, viewSpec, actionSpec };
