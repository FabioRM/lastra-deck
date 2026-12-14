'use strict';

const {release}=require('node:os');

const applications=[
  ['word','Word','Microsoft.Office.WINWORD.EXE.15'],
  ['excel','Excel','Microsoft.Office.EXCEL.EXE.15'],
  ['powerpoint','PowerPoint','Microsoft.Office.POWERPNT.EXE.15'],
  ['outlook','Outlook','Microsoft.OutlookForWindows_8wekyb3d8bbwe!Microsoft.OutlookforWindows'],
  ['outlook-classic','Outlook (classic)','Microsoft.Office.OUTLOOK.EXE.15'],
  ['teams','Microsoft Teams','MSTeams_8wekyb3d8bbwe!MSTeams'],
  ['phone','Phone Link','Microsoft.YourPhone_8wekyb3d8bbwe!App'],
];

function windowsCommands(build=Number(release().split('.')[2])) {
  const commands=[
    ['settings','Windows Settings','win+i'],['run','Run dialog','win+r'],['tasks','Task View','win+tab'],
    ['snap-left','Snap left','win+left'],['snap-right','Snap right','win+right'],
  ];
  if (build>=22000) commands.push(['layouts','Snap layouts','win+z']);
  if (build>=22621) commands.push(['captions','Live captions','win+ctrl+l']);
  // Use only fixed Start app IDs. No executable, URL, arguments or keys come from the renderer.
  return [
    ...commands.map(([id,label,keys])=>({id,label,action:{type:'hotkey',keys}})),
    ...applications.map(([id,label,app])=>({id,label,action:{type:'launch',target:'%WINDIR%\\explorer.exe',
      args:['shell:AppsFolder\\'+app]}})),
  ];
}

module.exports={windowsCommands};
