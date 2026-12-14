'use strict';

const { open } = require('./simconnect');
const port = process.parentPort;
let client;
let busy = false;
let decision;
function authorize() {
  return new Promise(resolve => {
    decision = resolve;
    port.postMessage({ authorize: true });
  });
}
function shutdown() {
  client?.close();
  client = null;
}
port.on('message', async ({ data }) => {
  if (data.stop) { shutdown(); process.exit(0); }
  if (decision && typeof data.authorized === 'boolean') {
    decision(data.authorized);
    decision = undefined;
    return;
  }
  if (busy) return;
  busy = true;
  try {
    client ??= open(process.env.LASTRA_SIMCONNECT_DLL);
    const result = data.action ? await client.change(data.action, data.revision, authorize) : { state: await client.sample() };
    port.postMessage(result);
  } catch {
    shutdown();
    port.postMessage({ offline: true });
  } finally { busy = false; }
});
