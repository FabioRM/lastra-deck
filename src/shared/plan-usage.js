'use strict';

// Project only public window measurements. Never persist an account, price
// plan, balance or the raw status-line / app-server response.
function usage(minutes, percent, reset) {
  if (!Number.isSafeInteger(minutes) || minutes<1 || minutes>527040 ||
      !Number.isFinite(percent) || percent<0 || percent>100) return [];
  return [{minutes,percent:Math.round(percent*10)/10,
    ...(Number.isSafeInteger(reset) && reset>0 && reset<=253402300799 ? {reset} : {})}];
}

function claudeUsage(limits) {
  return [['five_hour',300],['seven_day',10080]].flatMap(([name,minutes])=>
    usage(minutes,limits?.[name]?.used_percentage,limits?.[name]?.resets_at));
}

function codexUsage(data) {
  const limits=data?.rateLimitsByLimitId?.codex ?? data?.rateLimits;
  if (limits?.limitId && limits.limitId!=='codex') return [];
  return [limits?.primary,limits?.secondary].flatMap(item=>
    usage(item?.windowDurationMins,item?.usedPercent,item?.resetsAt));
}

function storedUsage(rows) {
  return Array.isArray(rows) ? rows.slice(0,2).flatMap(item=>usage(item?.minutes,item?.percent,item?.reset)) : [];
}

module.exports={claudeUsage,codexUsage,storedUsage};
