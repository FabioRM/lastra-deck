'use strict';

const {randomUUID}=require('node:crypto');

const kinds=['slack','microsoft365','jellyfin','twitch','youtube-live','sunshine'];
const line=(text,max=140)=>typeof text==='string'?text.replace(/[\x00-\x1f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').trim().slice(0,max):'';
const guid=value=>typeof value==='string' && /^(?:[0-9a-f]{32}|[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/i.test(value);
function checked(value) { if (!value) throw Error('Invalid connection.'); }

function configuration(kind,data) {
  if (kind==='sunshine') {
    checked(typeof data?.username==='string' && /^[^:\x00-\x1f\x7f]{1,128}$/.test(data.username));
    checked(typeof data.token==='string' && /^[^\x00-\x1f\x7f]{1,512}$/.test(data.token));
    checked(typeof data.fingerprint==='string' && /^(?:[0-9a-f]{2}:){31}[0-9a-f]{2}$/i.test(data.fingerprint));
    return {username:data.username,token:data.token,fingerprint:data.fingerprint.toUpperCase()};
  }
  checked(kinds.includes(kind) && typeof data?.token==='string' && /^[a-z0-9._~+/=-]{8,8192}$/i.test(data.token));
  const result={token:data.token};
  if (kind==='twitch') return {...result,chat:data.chat===true,markers:data.markers===true};
  if (kind==='youtube-live') {
    checked(typeof data.video==='string' && /^[a-zA-Z0-9_-]{11}$/.test(data.video));
    return {...result,video:data.video,chat:data.chat===true};
  }
  if (kind==='slack') {
    const channels=Array.isArray(data.channels)?data.channels:data.channels?.split(/[,\s]+/).filter(Boolean)??[];
    checked(channels.length<=12 && channels.every(channel=>typeof channel==='string' && /^[CG][A-Z0-9]{6,19}$/.test(channel)));
    const query=line(data.search??data.query,180);
    return {...result,channels:[...new Set(channels)],query};
  }
  if (kind==='jellyfin') {
    const url=new URL(data.server);
    checked(url.protocol==='https:' && url.pathname==='/' && !url.search && !url.hash && !url.username && !url.password);
    return {...result,server:url.origin,controls:data.controls===true};
  }
  const calendars=data.calendars??[];
  checked(Array.isArray(calendars) && calendars.length<=4 && calendars.every(id=>typeof id==='string' && /^[a-z0-9+_/=-]{1,512}$/i.test(id)));
  return {...result,mail:data.mail===true,subjects:data.subjects===true,calendars:[...new Set(calendars)]};
}

function link(value,known) {
  try {
    const url=new URL(value);
    if (url.protocol==='https:' && !url.username && !url.password && !url.port && known.test(url.hostname)) return url.href;
  } catch { /* Leave unrecognised destinations disabled. */ }
}

async function request(fetcher,kind,config,route,signal,method='GET',body=undefined) {
  const jelly=kind==='jellyfin';
  const base=jelly?config.server:kind==='twitch'?(config.client?'https://api.twitch.tv/helix':'https://id.twitch.tv'):
    kind==='youtube-live'?'https://www.googleapis.com/youtube/v3':kind==='slack'?'https://slack.com/api':'https://graph.microsoft.com/v1.0';
  const authorization=jelly?'MediaBrowser Client="Lastra", Device="Lastra", DeviceId="lastra-deck", Version="1", Token="'+config.token+'"':'Bearer '+config.token;
  const response=await fetcher(base+route,{method,signal:AbortSignal.any([signal,AbortSignal.timeout(9000)]),redirect:'error',
    cache:'no-store',credentials:'omit',body:body?JSON.stringify(body):undefined,
    headers:{Authorization:authorization,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{}),
      ...(kind==='twitch'&&config.client?{'Client-Id':config.client}:{})}});
  if (!response.ok) throw Error('Provider unavailable.');
  if (response.status===204) return {};
  const chunks=[];
  let size=0;
  for await (const chunk of response.body) {
    size+=chunk.length;
    if (size>2*1024*1024) throw Error('Response too large.');
    chunks.push(chunk);
  }
  const data=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (kind==='slack') {
    checked(data?.ok===true);
    data.scopes=line(response.headers.get('x-oauth-scopes'),512);
  }
  return data;
}

async function slack(config,get,card) {
  const auth=await get('/auth.test','POST');
  checked(/^T[A-Z0-9]{5,19}$/.test(auth.team_id) && /^[UW][A-Z0-9]{5,19}$/.test(auth.user_id));
  const workspace='https://app.slack.com/client/'+auth.team_id;
  card(line(auth.team)||auth.team_id,'',workspace);
  for (const id of config.channels) card('#'+id,'',workspace+'/'+id);
  const account=[line(auth.team),line(auth.user)||auth.user_id,auth.scopes||'—'].join(' · ');
  const query=config.query||'<@'+auth.user_id+'>';
  let response;
  try {response=await get('/search.messages?'+new URLSearchParams({query,sort:'timestamp',sort_dir:'desc',count:'8'}));}
  catch {return {account,limited:true};}
  for (const item of response.messages?.matches?.slice(0,8)??[]) {
    const href=link(item.permalink,/^[a-z0-9-]+\.slack\.com$/);
    if (href && new URL(href).pathname.startsWith('/archives/')) card(line(item.username)||line(item.channel?.name)||'Slack',line(item.text,260),href);
  }
  return {account};
}

async function listCalendars(get) {
  const data=await get('/me/calendars?$select=id,name&$top=100');
  return data.value.filter(item=>typeof item.id==='string' && /^[a-z0-9+_/=-]{1,512}$/i.test(item.id)).slice(0,100).map(row=>({id:row.id,name:line(row.name)}));
}

async function outlook(config,get,card,now) {
  const start=new Date(now).toISOString(),end=new Date(now+7*86400000).toISOString();
  const select='start,end,isCancelled,webLink,onlineMeeting'+(config.subjects?',subject':'');
  const params=new URLSearchParams({startDateTime:start,endDateTime:end,$select:select,$orderby:'start/dateTime',$top:'20'});
  let limited=false;
  const events=[];
  for (const id of config.calendars.length?config.calendars:['']) {
    const path=id?'/me/calendars/'+encodeURIComponent(id)+'/calendarView':'/me/calendarView';
    try {
      const reading=await get(path+'?'+params);
      for (const event of reading.value) {
        const utc=key=>Date.parse(String(event[key]?.dateTime).replace(/Z$/,'')+'Z');
        if (event.isCancelled || !(utc('end')>now) || !Number.isFinite(utc('start'))) continue;
        events.push({time:utc('start'),event});
      }
    } catch { limited=true; }
  }
  const next=events.sort((a,b)=>a.time-b.time)[0];
  if (next) {
    const {time,event}=next;
    const join=link(event.onlineMeeting?.joinUrl,/^(?:teams\.(?:microsoft|live)\.com|teams\.cloud\.microsoft)$/);
    const calendar=link(event.webLink,/^outlook\.(?:office(?:365)?\.com|live\.com|cloud\.microsoft)$/);
    card(config.subjects&&line(event.subject)||'Next meeting','',join||calendar||'https://outlook.office.com/calendar/',{time});
  }
  let unread;
  if (config.mail) {
    try {
      const folder=await get('/me/mailFolders/inbox?$select=unreadItemCount');
      if (Number.isSafeInteger(folder.unreadItemCount) && folder.unreadItemCount>=0) unread=folder.unreadItemCount;
      else limited=true;
    } catch {limited=true;}
  }
  return {limited,unread};
}

async function sessions(config,get) {
  const user=await get('/Users/Me');
  checked(guid(user.Id));
  const viewer=await get('/Sessions'+(config.controls?'?controllableByUserId='+user.Id:''));
  return viewer.filter(s=>guid(s.Id)&&guid(s.NowPlayingItem?.Id)).slice(0,16);
}

async function jellyfin(config,get,card) {
  for (const session of await sessions(config,get)) {
    const item=session.NowPlayingItem;
    const progress=session.PlayState?.PositionTicks;
    const percent=Number.isFinite(progress) && item.RunTimeTicks>0 ? Math.max(0,Math.min(100,Math.round(progress*100/item.RunTimeTicks))) : null;
    const target=config.controls && session.SupportsRemoteControl===true && typeof session.PlayState?.IsPaused==='boolean'
      ? {session:session.Id,item:item.Id,paused:session.PlayState.IsPaused} : null;
    card(line(item.Name)||'Jellyfin',[line(session.Client),line(session.DeviceName),percent===null?'':percent+'%'].filter(Boolean).join(' · '),
      config.server+'/web/#/details?id='+item.Id,{target});
  }
  return {};
}

async function control(config,get,target) {
  const current=(await sessions(config,get)).find(item=>item.Id===target.session);
  checked(config.controls && current?.SupportsRemoteControl===true && current.NowPlayingItem.Id===target.item &&
    current.PlayState?.IsPaused===target.paused);
  await get('/Sessions/'+target.session+'/Playing/'+(target.paused?'Unpause':'Pause'),'POST');
}

function cards() {
  const items=[],targets=new Map();
  function add(name,detail,url,{time,target,marker,player}={}) {
    const id=randomUUID();
    items.push({id,name,detail,time,marker:Boolean(marker),player:Boolean(player),control:target?(target.paused?'Resume':'Pause'):undefined});
    targets.set(id,{url,target,marker,player});
  }
  return {items,targets,add};
}

module.exports={line,configuration,request,slack,outlook,jellyfin,control,cards,listCalendars,kinds};
