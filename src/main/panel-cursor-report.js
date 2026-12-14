'use strict';

// Passive analysis for opt-in panel measurements. Screen coordinates and window
// identities never leave this function and no pointer input is synthesized.
function releaseReport(groups,samples,displayChanged) {
  function analyze(group,next) {
    const {start,end}=group;
    if(displayChanged) return 'displayChanged';
    if(group.cancelled) return 'cancelled';
    if(group.mouse) return 'mouseActivity';
    if(end===undefined) return 'unfinished';
    if(next && next.start<end+225) return 'overlap';
    const before=samples.filter(row=>row.at>=start-175 && row.at<=start-35);
    const during=samples.filter(row=>row.at>=start && row.at<=end+225);
    const after=during.filter(row=>row.at>=end+100);
    if(before.length<3 || after.length<3 || after.at(-1).at<end+175) return 'incomplete';
    const base=before.at(-1);
    const seen=[...before,...during];
    if(seen.some(row=>!row.cursor || row.window==null || typeof row.onPanel!=='boolean')) return 'incomplete';
    if(seen.some(row=>row.window!==base.window)) return 'focusChanged';
    if(seen.some((row,i)=>i && row.at-seen[i-1].at>90)) return 'incomplete';
    const stable=rows=>rows.every(({cursor})=>Math.hypot(cursor.x-rows[0].cursor.x,cursor.y-rows[0].cursor.y)<=3);
    if(!stable(before) || !stable(after)) return 'unstable';
    if(before.some(row=>row.onPanel)) return 'startedOnPanel';
    if(!after.every(row=>row.onPanel)) return 'offPanel';
    return 'settledOnPanel';
  }
  const counts={};
  let multiple=0;
  groups.forEach((group,i)=>{
    const result=analyze(group,groups[i+1]);
    counts[result]=(counts[result]??0)+1;
    if(group.multiple) multiple++;
  });
  return {groups:groups.length,multiple,counts};
}
module.exports={releaseReport};
