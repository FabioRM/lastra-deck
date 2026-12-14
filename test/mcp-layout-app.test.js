'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createSession}=require('../extensions/lastra-mcp/stdio');
const {TOOLS}=require('../src/main/mcp-catalog');

const uri='ui://lastra/layout';
const mimeType='text/html;profile=mcp-app';
async function session(capabilities={}) {
  const results=[];
  const bridge=createSession({send:response=>results.push(response)});
  let request=0;
  async function send(method,params={}) {
    await bridge.receive({jsonrpc:'2.0',id:++request,method,params});
    return results.pop();
  }
  await send('initialize',{protocolVersion:'2025-06-18',capabilities});
  async function list(name) {
    const rows=[];
    let cursor;
    do {
      const {result}=await send(name+'/list',{cursor});
      rows.push(...result[name]);
      cursor=result.nextCursor;
    } while (cursor);
    return rows;
  }
  return {send,list};
}

test('layout app resource and tool metadata require the MCP Apps content type on this session',async()=>{
  for (const enabled of [true,false]) {
    const {list,send}=await session({extensions:{'io.modelcontextprotocol/ui':{mimeTypes:[enabled?mimeType:'text/plain']}}});
    const rows=await list('tools');
    for (const tool of rows) {
      const supported=enabled && ['preview_profile','profile_layout'].includes(tool.name);
      assert.equal(tool._meta?.ui?.resourceUri,supported?uri:undefined);
    }
    const resources=await list('resources');
    assert.equal(resources.some(item=>item.uri===uri && item.mimeType===mimeType),enabled);
    const response=await send('resources/read',{uri});
    if (enabled) {
      const [item]=response.result.contents;
      assert.equal(item.mimeType,mimeType);
      assert.match(item.text,/ui\/notifications\/tool-result/);
      assert.doesNotMatch(item.text,/innerHTML|tools\/call|fetch\(|https?:\/\//);
    } else assert.ok(response.error);
    const example=TOOLS.find(tool=>tool.name==='preview_profile').example;
    const {result}=await send('tools/call',{name:'preview_profile',arguments:example});
    assert.ok(result.structuredContent.sheets.length);
    assert.deepEqual(result.structuredContent,JSON.parse(result.content[0].text));
  }
});
