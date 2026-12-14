// @ts-check
'use strict';

const text = value => typeof value === 'string' && /^\P{Cc}{1,60}$/u.test(value) && value === value.trim();
const number = value => Number.isSafeInteger(value) && value >= 0 && value <= 10000;

function follows(rows,sources) {
  if (!Array.isArray(rows) || rows.length > 12) throw Error('Use up to 12 sports subscriptions.');
  return rows.map(item => {
    const {slot,competition,club} = item ?? {};
    if (!sources.some(source => source.slot === slot && source.kind === 'json') ||
        !text(competition) || (club !== undefined && !text(club))) throw Error('Choose a JSON slot, competition and optional club.');
    return {slot,competition,club};
  });
}

function fixtures(follow,body,status,now) {
  const {competition,club} = follow;
  const matches = [];
  const table = [];
  if (status === 'ready' || status === 'stale') {
    for (const raw of Array.isArray(body?.fixtures) ? body.fixtures.slice(0,1000) : []) {
      if (raw?.competition !== competition) continue;
      const {home,away,phase,homeScore,awayScore} = raw;
      if (!text(home) || !text(away) || home === away || (club && home !== club && away !== club) ||
          !['scheduled','live','final'].includes(phase) || typeof raw.kickoff !== 'string' ||
          !/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/.test(raw.kickoff)) continue;
      const kickoff = Date.parse(raw.kickoff);
      if (!Number.isFinite(kickoff)) continue;
      if (phase === 'scheduled') {
        if (kickoff >= now) matches.push({home,away,kickoff,phase});
      } else if (kickoff <= now && number(homeScore) && number(awayScore)) {
        matches.push({home,away,kickoff,phase,homeScore,awayScore});
      }
    }
    for (const raw of Array.isArray(body?.standings) ? body.standings.slice(0,500) : []) {
      if (raw?.competition !== competition) continue;
      const {rank,team,played,points} = raw;
      if (text(team) && number(rank) && rank && number(played) && number(points)) table.push({rank,team,played,points});
    }
  }
  matches.sort((a,b) => a.kickoff - b.kickoff);
  table.sort((a,b) => a.rank - b.rank);
  const games = [matches.find(row => row.phase === 'live'),matches.find(row => row.phase === 'scheduled'),
    matches.filter(row => row.phase === 'final').at(-1)].filter(Boolean);
  return {competition,club,games,table:table.slice(0,64),status:games.length || table.length ? status : 'unavailable'};
}

module.exports = {follows,fixtures};
