'use strict';

const { parentPort, workerData } = require('node:worker_threads');
const { ProfileStore } = require('./profile');

try {
  const { file, defaultFile, operation, value, token } = workerData;
  const store = new ProfileStore({ file, defaultFile });
  const snapshot = operation === 'restore' ? store.restoreBackup(value, token) : store.save(value, token);
  parentPort.postMessage({ snapshot, text: store.text, historyWarning:store.historyWarning });
} catch (error) {
  parentPort.postMessage({ error:error.message, code:error.code });
}
