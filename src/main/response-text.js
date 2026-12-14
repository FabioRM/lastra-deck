// @ts-check
'use strict';

async function readResponseText(response, limit) {
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw Error('Source unavailable');
  }
  const reader = response.body.getReader();
  const chunks = [];
  let size=0;
  try {
    for (;;) {
      const {value,done} = await reader.read();
      if (done) return Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/,'');
      size += value.byteLength;
      if (size > limit) throw Error('Response too large');
      chunks.push(Buffer.from(value));
    }
  } finally { await reader.cancel().catch(()=>{}); reader.releaseLock(); }
}

module.exports = { readResponseText };
