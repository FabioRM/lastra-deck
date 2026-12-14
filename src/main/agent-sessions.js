'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const {readMonitorConfig,openMonitorConfig} = require('./monitoring-config');
const {inspectThreads} = require('./codex-status');

const valid = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/;
const safe = value => typeof value === 'string' && value.trim().length && value.length <= 90 &&
  !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(value);

function normalize(config) {
  const {port,sessions} = config ?? {};
  if (config?.version !== 1 || !Array.isArray(sessions) || sessions.length > 8 ||
      (port !== undefined && (!Number.isInteger(port) || port < 1024 || port > 65535))) {
    throw Error('Use version 1 with up to eight agent sessions and an optional local port.');
  }
  const seen = new Set();
  return {port,sessions:sessions.map(row => {
    const {id,name,activity,project,url,directory,threadId} = row ?? {};
    if (!safe(id) || !valid.test(id) || id.length > 64 || seen.has(id) || !safe(name) ||
        !safe(activity) || !valid.test(activity) || !safe(project) ||
        (threadId !== undefined && (!port || !safe(threadId) || !valid.test(threadId))) ||
        !(url || directory || threadId)) throw Error('Check the saved session name, project, activity and ID.');
    seen.add(id);
    let href;
    if (url !== undefined) {
      const parsed = new URL(url);
      if (typeof url !== 'string' || url.length > 2048 || parsed.protocol !== 'https:' ||
          parsed.username || parsed.password || parsed.search || parsed.hash) throw Error('Use a saved HTTPS link without credentials or parameters.');
      href = parsed.href;
    }
    if (directory !== undefined && (typeof directory !== 'string' || directory.length > 1024 ||
        !/^[a-z]:\\[^<>:"|?*\x00-\x1f]+$/i.test(directory) || path.win32.normalize(directory) !== directory)) {
      throw Error('Choose a local Windows project folder.');
    }
    return {id,name,activity,project,url:href,directory,threadId};
  })};
}

class AgentSessions {
  constructor(userData,{activity,available,openConfig,shell,claude,runs,workflows,probe = inspectThreads}) {
    this.file = path.join(userData,'agent-sessions.json');
    Object.assign(this,{activity,available,openConfig,shell,claude,runs,workflows,probe});
  }

  config() {
    const data = readMonitorConfig(this.file,'agent sessions',normalize);
    return {port:data.port,sessions:(data.sessions ?? []).filter(row => row.activity === this.activity())};
  }

  async snapshot(codex = false) {
    if (!this.available(codex)) return {status:'unavailable'};
    const activity = this.activity();
    let config, error;
    try { config = this.config(); }
    catch (err) {
      config = {sessions:[]};
      error = err.message;
    }
    const ids = [...new Set(config.sessions.map(row => row.threadId).filter(Boolean))];
    let states = {}, usage=[];
    if (ids.length) {
      const signature = JSON.stringify([activity,config.port,ids]);
      if (this.last?.signature !== signature || this.last.until <= Date.now()) {
        const windows=[];
        const options=codex ? {onUsage:rows=>windows.push(...rows)} : {};
        this.last = {signature,until:Date.now()+5000,usage:windows,read:this.probe(config.port,ids,options).catch(() => ({}))};
      }
      const pending=this.last;
      states = await pending.read;
      usage=pending.usage;
    }
    if (this.activity() !== activity || !this.available(codex)) return {status:'unavailable'};
    const saved = config.sessions.map(({id,name,project,threadId,directory,url}) => ({
      id,name,project,folder:Boolean(directory),host:url && new URL(url).hostname,
      state:threadId ? (Object.hasOwn(states,threadId) ? states[threadId] : 'offline') : 'saved',
    }));
    if (codex) return {status:'ready',codex:true,saved,error,usage};
    const live = this.runs.snapshot();
    const claude = this.claude().snapshot();
    return {...live,saved,error,...(this.workflows && {workflows:this.workflows.preview()}),claude:claude.sessions.map(({session,state,project,terminalAvailable}) =>
      ({session,state,project,terminalAvailable})), chats:claude.links};
  }

  async change(command,codex = false) {
    if (!this.available(codex)) throw Error('Open the agent view again.');
    const {action,id} = command;
    if (action === 'edit-sessions') return openMonitorConfig(this.file,'agent sessions','sessions',this.openConfig);
    if (!codex && action?.startsWith('workflow-')) return this.workflows.control(command);
    if (!codex && action === 'pin') return this.runs.changeFromDeck(command);
    if (!codex && action === 'claude-terminal') return this.claude().change({action:'focus-terminal',session:id});
    if (!codex && action === 'claude-chat') return this.claude().change({action:'open-link',id});
    const find = () => this.config().sessions.find(row => row.id === id);
    const entry = find();
    if (!entry) throw Error('Unknown saved session.');
    if (command.runId !== undefined) {
      const run = !codex && this.runs.snapshot().runs.find(item => item.id === command.runId);
      if (!run || run.revision !== command.revision || run.linkId !== id) throw Error('The run changed.');
    }
    if (action === 'session-link' && entry.url) await this.shell.openExternal(entry.url);
    else if (action === 'project-folder' && entry.directory && process.platform === 'win32') {
      const stat = await fs.lstat(entry.directory).catch(() => null);
      if (!stat?.isDirectory() || stat.isSymbolicLink() || !this.available(codex) ||
          entry.activity !== this.activity() || entry.directory !== find()?.directory ||
          await this.shell.openPath(entry.directory)) throw Error('Project folder unavailable.');
    } else throw Error('Session action unavailable.');
    return {ok:true};
  }
}

module.exports = {normalize,AgentSessions};
