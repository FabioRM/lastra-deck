'use strict';

const path = require('node:path');
const {read} = require('../shared/widget-packages');

function checkRequest({version, text, grants}) {
  if (version !== 1) throw Error('Incompatible package bridge.');
  const result = read(text);
  const permissions = result.manifest.capabilities;
  // Initial discovery cannot activate a widget. A second check requires the
  // exact grants shown in the editor, including after changing any defaults.
  if (grants !== undefined && (!Array.isArray(grants) || grants.length !== permissions.length ||
      permissions.some(scope => !grants.includes(scope)))) throw Error('Review widget permissions again.');
  return result;
}

class WidgetProvider {
  constructor(fork, timeout = 8000) {
    this.fork = fork;
    this.timeout = timeout;
    this.active = new Set();
  }

  inspect(text, grants) {
    if (typeof text !== 'string' || Buffer.byteLength(text) > 65536 ||
        (grants !== undefined && (!Array.isArray(grants) || grants.length > 4 ||
          grants.some(scope => typeof scope !== 'string' || scope.length > 32)))) {
      return Promise.resolve({error:'Invalid package request.'});
    }
    if (this.active.size >= 2) return Promise.resolve({error:'Widget provider busy. Retry shortly.'});
    return new Promise(resolve => {
      const crashed = {error:'Widget provider stopped. Retry to restart it.'};
      let worker, timer;
      const finish = result => {
        if (!this.active.delete(cancel)) return;
        clearTimeout(timer);
        try { worker?.kill(); } catch { /* already stopped */ }
        resolve(result);
      };
      const cancel = () => finish(crashed);
      this.active.add(cancel);
      try {
        worker = this.fork(path.join(__dirname,'widget-provider-worker.js'),[],{serviceName:'Lastra widget provider'});
        worker.once('exit',cancel);
        worker.once('error',cancel);
        worker.once('message', data => finish(data?.version === 1 ? data : {error:'Incompatible package bridge.'}));
        timer = setTimeout(cancel,this.timeout);
        worker.postMessage({version:1,text,grants});
      } catch { cancel(); }
    });
  }

  close() {
    for (const cancel of this.active) cancel();
  }
}

module.exports = {WidgetProvider,checkRequest};
