'use strict';

const { app, BrowserWindow, ipcMain }=require('electron');
const {setTimeout:wait}=require('node:timers/promises');
const {once}=require('node:events');
const assert=require('node:assert/strict');
const {createAgentReview}=require('../src/main/mcp-review-window');
const {permissionParams}=require('../src/main/agent-permission');

// Isolated fixture. No link to a client, no tool execution and no credential.
app.setPath('userData',process.argv[2]);
app.whenReady().then(async()=>{
  const approve=createAgentReview({BrowserWindow,ipcMain,bounds:()=>({width:840,height:600})});
  const payload=permissionParams({command:'request',session:'test',source:'Claude Code',directory:'C:\\fixture',tool:'Edit',
    input:JSON.stringify({file_path:'example.md',old_string:'text',new_string:'<button>demo</button>'})});
  const controller=new AbortController();
  const response=approve({...payload,caller:'fixture',kind:'choice',operation:'Review a terminal permission',signal:controller.signal});
  const [dialog]=BrowserWindow.getAllWindows();
  try {
    await once(dialog.webContents,'did-finish-load');
    const js=source=>dialog.webContents.executeJavaScript(source);
    for(let i=0;i<60 && !(await js('document.querySelectorAll(".choice-option button").length===2'));i++) await wait(50);
    assert.equal(await js('document.querySelector("#changes pre").textContent'),payload.permission);
    assert.equal(await js('document.querySelector("#changes pre button")'),null);
    assert.equal(dialog.isFocused(),false);
    await js('document.querySelectorAll(".choice-option button")[1].click()');
    await wait(100);
    assert.ok(approve.isOpen());
    await js('document.querySelector(".choice-option button").click()');
    assert.deepEqual(await response,{choice:'deny'});
    assert.equal(approve.isOpen(),false);
    console.log('Isolated permission review renders literal changes, rejects clicks on Allow and accepts Deny.');
  } finally {controller.abort();}
}).then(()=>app.exit(0),error=>{console.error(error);app.exit(1);});
