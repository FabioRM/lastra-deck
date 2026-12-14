'use strict';

// Only this bundled entry point runs. A package is data, never a module path.
const {checkRequest} = require('./widget-provider');
const port = process.parentPort;
port.once('message', ({data}) => {
  try {
    port.postMessage({version:1,review:checkRequest(data)});
  } catch (error) {
    port.postMessage({version:1,error:error instanceof SyntaxError ? 'Invalid package JSON.' : error.message});
  }
});
