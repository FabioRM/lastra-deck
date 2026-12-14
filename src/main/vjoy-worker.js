'use strict';

const { connect } = require('./vjoy');
const port=process.parentPort;
let client,timer;
function close() {
  clearTimeout(timer);
  try { client?.close(); }
  finally { client=null; process.exit(0); }
}
port.on('close',close);
port.on('message',({data})=>{
  try {
    if (data.stop) return close();
    if (data.config && !client) {
      client=connect(data.config);
      port.postMessage({ready:true,range:client.range,version:client.version});
    } else {
      if (!client || Math.abs(Date.now()-data.at)>350) return close();
      client.update(data.axis,data.pressed);
      port.postMessage({ack:true});
    }
    clearTimeout(timer);
    timer=setTimeout(close,500);
  } catch { close(); }
});
