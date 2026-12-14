// @ts-check
'use strict';

// Default Windows keyboard bindings and reference links are in docs/driving.md.
function drivingPages() {
  const acc = ['AC2-Win64-Shipping.exe'];
  const ets = ['eurotrucks2.exe'];
  function command(targetApps,id,label,keys,icon = 'keyboard',alternate = undefined) {
    const hotkey = value => ({type:'hotkey',keys:value,targetApps});
    return {id,label,icon,action:hotkey(keys),...(alternate ? {hold:hotkey(alternate)} : {})};
  }
  const cockpit = command.bind(null,acc);
  const truck = command.bind(null,ets);
  const fader = {id:'radio-level',type:'audio-fader',settings:{device:'microphone'},layout:{column:0,row:1,cols:2,rows:1}};
  const volume = {id:'race-volume',type:'audio-fader',settings:{device:'output'},layout:{column:2,row:1,cols:2,rows:1}};
  const wheel = {id:'race-wheel',type:'quick-wheel',layout:{column:4,row:1,cols:1,rows:1}};
  const layer = {id:'race-layer',type:'touch-layer',layout:{column:5,row:1,cols:1,rows:1}};
  const lap = {id:'lap-time',type:'timers',layout:{column:6,row:1,cols:2,rows:1}};
  return [
    {id:'acc-pit',name:'ACC · Pit stop',folder:['Driving','ACC'],apps:acc,keys:[
      cockpit('limiter','Pit limiter','Alt+L','gauge'),
      cockpit('mfd','Pit menu · cycle','Insert','list'),
      cockpit('lights','Lights · hold to flash','L','lightbulb','Shift+L'),
      cockpit('rain','Rain lights','Ctrl+L','cloud-rain'),
      cockpit('wipers','Wipers','Alt+R','droplets'),
      cockpit('abs','ABS + · hold for −','Shift+A','sliders-horizontal','Ctrl+A'),
      cockpit('tc','TC + · hold for −','Shift+T','sliders-horizontal','Ctrl+T'),
      {id:'crew',label:'Crew mic · Windows',icon:'mic',action:{type:'audio',device:'microphone'}},
    ],widgets:[fader,volume,wheel,layer,lap]},
    {id:'acc-driver',name:'ACC · Driver setup',folder:['Driving','ACC'],keys:[
      cockpit('bias-up','Brake bias +','Shift+B','plus'),cockpit('bias-down','Brake bias −','Ctrl+B','minus'),
      cockpit('map-up','Engine map +','Shift+E','plus'),cockpit('map-down','Engine map −','Ctrl+E','minus'),
      cockpit('cam','Camera','F1','camera'),cockpit('onboard','Onboard','F6','video'),
      cockpit('hud','Cycle HUD','F2','monitor'),cockpit('timing','Racelogic','Alt+D','timer'),
    ],widgets:[{...wheel},{...lap}]},
    {id:'ets-haul',name:'ETS2 · Haul',folder:['Driving','ETS2'],apps:ets,keys:[
      truck('lights','Lights','L','lightbulb'),truck('wipers','Wipers','P','droplets'),
      truck('mirrors','Mirrors','F2','monitor'),truck('route','Route Advisor','F3','map'),
      truck('cab','Cab camera','1','camera'),truck('next-camera','Next camera','9','video'),
      truck('cruise','Cruise control','C','gauge'),truck('screenshot','Screenshot','F10','image'),
    ],widgets:[{...volume},{...wheel},{...lap}]},
  ];
}

module.exports = { drivingPages };
