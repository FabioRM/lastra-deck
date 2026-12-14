// @ts-check
'use strict';

const { knownActivity } = require('./activity-profiles');
const { randomUUID } = require('node:crypto');
const { LIVE_OPERATIONS } = require('./mcp-catalog');

const scheme = 'lastra-deck';
const client = {id:'DeckLink'};
const commands = {page:['id'],view:['id'],activity:['id'],widget:['id'],banner:['id'],action:['page','id','gesture']};

function registration(app,executable,root) {
  const args = app.isPackaged ? [] : [root];
  const enabled = () => app.isDefaultProtocolClient(scheme,executable,args);
  return {
    enabled,
    set(value) {
      if (value === enabled()) return;
      const changed = value ? app.setAsDefaultProtocolClient(scheme,executable,args)
        : app.removeAsDefaultProtocolClient(scheme,executable,args);
      if (!changed || value !== enabled()) throw Error('Windows could not change deck links.');
    },
  };
}

function linkArgument(argv) {
  const args = argv.filter(arg => typeof arg === 'string' && /^lastra-deck:/i.test(arg));
  return args.length > 1 ? 'lastra-deck:invalid' : args[0];
}

function parseLink(raw,revision) {
  const found = typeof raw === 'string' && raw.length <= 256 &&
    /^lastra-deck:\/\/v1\/([a-z]+)\?([a-zA-Z0-9_:&=-]+)$/.exec(raw);
  if (!found || !Object.hasOwn(commands,found[1])) throw Error('Unknown deck link.');
  const [,kind,query] = found;
  const fields = commands[kind];
  const items = query.split('&').map(pair => pair.split('='));
  if (items.length !== fields.length || items.some(([key,val,...extra]) =>
    extra.length || !fields.includes(key) || !val || !/^(?:bar:)?[a-zA-Z0-9_-]{1,40}$/.test(val))
    || new Set(items.map(([key]) => key)).size !== fields.length) throw Error('Invalid link parameters.');
  const {id,page,gesture} = Object.fromEntries(items);
  if (kind === 'action') return {kind,params:LIVE_OPERATIONS.registered_action.parameters({
    command:'run',id,page,gesture,revision,idempotencyKey:randomUUID(),
  })};
  if (kind === 'view' || kind === 'page') return {kind,id,params:LIVE_OPERATIONS.deck_navigation.parameters({command:kind,[kind]:id})};
  if (kind === 'activity' && !knownActivity(id)) throw Error('Unavailable.');
  if (kind === 'widget' && id.includes(':')) throw Error('Unknown widget.');
  if (kind === 'banner' && !['focus','break','clear','live','muted'].includes(id)) throw Error('Unknown banner.');
  return {kind,id};
}

class DeckLinks {
  constructor({history,ready,current,approve,activity,actions,navigate,surface}) {
    this.history=history;
    this.ready=ready;
    this.current=current;
    this.approve=approve;
    this.activity=activity;
    this.actions=actions;
    this.navigate=navigate;
    this.surface=surface;
  }

  async handle(raw) {
    return this.history.run({origin:'app',label:'Deck link',context:'External request'},async () => {
      const unavailable = {ok:false,message:'Deck link unavailable.'};
      try {
        if (!this.ready() || this.approve.isOpen?.()) return unavailable;
        const {revision,owner,profile} = this.current();
        const valid = () => {
          if (!this.ready()) return false;
          const state = this.current();
          return owner === state.owner && profile === state.profile && revision === state.revision;
        };
        const {kind,id,params} = parseLink(raw,revision);
        if (kind === 'action') {
          this.actions.change(client,params,valid);
          return {ok:true,message:'Action submitted for local review.'};
        }
        if (kind === 'activity') {
          const {choices} = this.activity.change(client,{command:'inspect'},valid);
          const target = choices.find(choice => choice.id === id);
          if (!target) return unavailable;
          const request = LIVE_OPERATIONS.profile_activity.parameters({command:'switch',activity:id,revision:target.revision});
          this.activity.change(client,request,valid);
          return {ok:true,message:'Activity submitted for local review.'};
        }
        const controller = new AbortController();
        const timer = setTimeout(()=>controller.abort(),30000).unref();
        let accepted;
        try {
          accepted = await this.approve({caller:client.id,kind:'action',operation:'External deck link',target:kind + ' · ' + id,
            details:[{field:'Source',value:'Unverified external link'}],signal:controller.signal});
        } finally { clearTimeout(timer); }
        if (!accepted || controller.signal.aborted || !valid()) return unavailable;
        if (params) this.navigate(params);
        else if (!await this.surface(kind,id,revision)) return unavailable;
        return {ok:true};
      } catch { return unavailable; }
    });
  }
}

module.exports = {DeckLinks,registration,linkArgument,parseLink};
