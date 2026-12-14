'use strict';

const {line,request}=require('./connected-data');
const {normalizeEntry}=require('./web-embed-config');

function check(ok) { if (!ok) throw Error('Broadcast unavailable.'); }

async function twitch(fetcher,config,signal) {
  const identity=await request(fetcher,'twitch',config,'/oauth2/validate',signal);
  const {client_id:client,user_id:user,login,scopes}=identity;
  check(typeof client==='string' && /^[a-z0-9]{3,80}$/i.test(client) &&
    typeof user==='string' && /^\d{1,24}$/.test(user) && typeof login==='string' &&
    /^[a-z0-9_]{1,25}$/.test(login) && Array.isArray(scopes));
  const helix=(route,body)=>request(fetcher,'twitch',{token:config.token,client},route,signal,body?'POST':'GET',body);
  const stream=(await helix('/streams?user_id='+user)).data[0];
  if (stream) check(stream.user_id===user && typeof stream.id==='string' && /^\d+$/.test(stream.id));
  return {login,user,stream,helix,scopes};
}

// Receive only a short sample of the signed-in broadcaster's own channel.
// The only outbound IRC lines are authentication, joining that channel and keepalive.
function chat(Socket,login,token,signal,seconds=5) {
  return new Promise((resolve,reject)=>{
    signal.throwIfAborted();
    const socket=new Socket('wss://irc-ws.chat.twitch.tv:443/');
    let joined=false,closed=false;
    const rows=[];
    const timer=setTimeout(()=>finish(joined),seconds*1000);
    function cancel() {finish(false);}
    function finish(ok) {
      if (closed) return;
      closed=true;
      clearTimeout(timer);
      signal.removeEventListener('abort',cancel);
      socket.close();
      if (ok) resolve(rows);else reject(Error('Chat unavailable.'));
    }
    signal.addEventListener('abort',cancel,{once:true});
    socket.onopen=()=>{
      if (closed) return;
      socket.send('PASS oauth:'+token+'\r\n');
      socket.send('NICK '+login+'\r\n');
      socket.send('JOIN #'+login+'\r\n');
    };
    socket.onclose=socket.onerror=cancel;
    socket.onmessage=event=>{
      if (closed || typeof event.data!=='string' || event.data.length>65536) return;
      for (const raw of event.data.split('\r\n')) {
        if (raw.startsWith('PING ')) socket.send('PONG :tmi.twitch.tv\r\n');
        if (raw.includes(' 366 '+login+' #'+login+' ') || raw.endsWith(' JOIN #'+login)) joined=true;
        const match=/^:([a-z0-9_]+)![^ ]+ PRIVMSG #([a-z0-9_]+) :(.+)$/.exec(raw);
        if (!match || match[2]!==login) continue;
        joined=true;
        rows.push({name:line(match[1]),text:line(match[3],240)});
        if (rows.length>=8) return finish(true);
      }
    };
  });
}

async function twitchCards(fetcher,config,signal,card,Socket) {
  const {login,user,stream,helix,scopes}=await twitch(fetcher,config,signal);
  const url='https://www.twitch.tv/'+login;
  const summary={broadcast:true,account:login,live:Boolean(stream),chat:'off'};
  const mayMark=config.markers && stream && (scopes.includes('channel:manage:broadcast') || scopes.includes('user:edit:broadcast'));
  card(login,stream?line(stream.title):'',url,{marker:mayMark?{user,stream:stream.id}:undefined});
  card('Mod View','', 'https://www.twitch.tv/moderator/'+login);
  if (scopes.includes('user:read:broadcast') || scopes.includes('channel:manage:broadcast')) {
    try {
      const result=await helix('/streams/markers?user_id='+user+'&first=8');
      for (const video of result.data[0]?.videos?.slice(0,1)??[]) {
        if (!/^\d+$/.test(video.video_id)) continue;
        for (const mark of video.markers.slice(-8)) {
          const seconds=Number(mark.position_seconds);
          if (!Number.isSafeInteger(seconds) || seconds<0) continue;
          card('⚑ '+seconds+' s',line(mark.description),'https://www.twitch.tv/videos/'+video.video_id+'?t='+seconds+'s');
        }
      }
    } catch {summary.limited=true;}
  }
  if (config.chat) {
    summary.chat='unavailable';
    if (scopes.includes('chat:read')) {
      try {
        const messages=await chat(Socket,login,config.token,signal);
        summary.chat='connected';
        for (const message of messages) card(message.name,message.text,url+'/chat');
      } catch {summary.limited=true;}
    }
  }
  return summary;
}

async function createMarker(fetcher,config,signal,target,authorized=()=>true) {
  const {user,stream,helix,scopes}=await twitch(fetcher,config,signal);
  check(config.markers && user===target.user && stream?.id===target.stream &&
    (scopes.includes('channel:manage:broadcast') || scopes.includes('user:edit:broadcast')));
  signal.throwIfAborted();
  check(authorized());
  const result=await helix('/streams/markers',{user_id:user,description:'Lastra'});
  check(result.data?.[0]?.id);
}

async function youtubeCards(fetcher,config,signal,card,throttle) {
  const get=route=>request(fetcher,'youtube-live',config,route,signal);
  const video=(await get('/videos?part=snippet,liveStreamingDetails&id='+config.video)).items[0];
  check(video?.id===config.video && typeof video.snippet?.channelId==='string' && /^[A-Za-z0-9_-]{1,64}$/.test(video.snippet.channelId));
  const {snippet,liveStreamingDetails}=video;
  const url='https://www.youtube.com/watch?v='+config.video;
  const name=line(snippet.title,80)||'YouTube Live';
  const player=normalizeEntry({kind:'youtube',name,id:'live',url});
  card(name,line(snippet.channelTitle),url,{player});
  card(line(snippet.channelTitle)||'YouTube','', 'https://www.youtube.com/channel/'+snippet.channelId);
  const summary={broadcast:true,live:snippet.liveBroadcastContent==='live',chat:'off'};
  const chatId=liveStreamingDetails?.activeLiveChatId;
  if (config.chat && typeof chatId==='string' && chatId.length<=512) {
    summary.chat='unavailable';
    try {
      check(throttle());
      const page=await get('/liveChat/messages?'+new URLSearchParams({liveChatId:chatId,part:'snippet,authorDetails',maxResults:'200'}));
      throttle(page.pollingIntervalMillis??5000);
      summary.chat='connected';
      for (const row of page.items.filter(item=>item.snippet?.type==='textMessageEvent').slice(-8)) {
        card(line(row.authorDetails?.displayName)||'YouTube',line(row.snippet.displayMessage,240),url);
      }
    } catch {summary.limited=true;}
  }
  return summary;
}

module.exports={twitchCards,youtubeCards,createMarker,chat};
