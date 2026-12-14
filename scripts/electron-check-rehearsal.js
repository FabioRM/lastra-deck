/* global window */
'use strict';

// The temporary second page contains the real example key. It changes only test timers.
async function exercise() {
  const {lastra:api}=window;
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  async function until(predicate) {
    for (let i=0;i<120;i++) {
      if (predicate()) return;
      await wait(25);
    }
    throw Error('Rehearsal did not reach the expected step');
  }
  let prompt,step;
  const offPrompt=api.onMacroChoice(value=>{prompt=value;});
  const offStep=api.onFlowProgress(value=>{if (value?.id==='rounds') step=value.progress;});
  const start=async ()=>{
    prompt=step=null;
    const {revision}=await api.getProfile();
    const result=api.press('rounds','tap',revision);
    await until(()=>prompt?.choices?.length===2);
    return {result,revision,token:prompt.token};
  };
  try {
    await api.selectPage('second');
    const cancel=await start();
    await api.answerMacroChoice(cancel.token,null);
    if (!(await cancel.result).cancelled) throw Error('Expected prompt cancellation');

    const stale=await start();
    await api.selectPage('home');
    if (await api.answerMacroChoice(stale.token,'quick') || (await stale.result).ok) throw Error('Stale answer was accepted');
    if ((await api.readTimers()).state.timers.some(timer=>timer.id==='take')) throw Error('Cancelled choice changed a timer');

    await api.selectPage('second');
    const slow=await start();
    await api.answerMacroChoice(slow.token,'slow');
    await until(()=>step?.type==='delay');
    if (!await api.stopFlow('rounds',slow.revision) || !(await slow.result).cancelled) throw Error('Could not cancel the active round');
    const before=(await api.readTimers()).state.revision;
    const quick=await start();
    await api.answerMacroChoice(quick.token,'quick');
    const result=await quick.result;
    if (!result.ok || result.steps?.filter(item=>item.type==='timer').length!==2) throw Error('Incomplete rehearsal '+JSON.stringify(result));
    const {state:after}=await api.readTimers();
    const take=after.timers.find(timer=>timer.id==='take');
    if (after.revision<=before || take?.status!=='complete' || take.durationMs!==1000) throw Error('Countdown did not complete');
    await api.changeTimers({type:'remove',id:'take'});
  } finally {
    offPrompt();
    offStep();
    await api.selectPage('home');
  }
}

module.exports=async deck=>{
  await deck.webContents.executeJavaScript('('+exercise.toString()+')()');
  console.log('Rehearsal choice, page invalidation, stop during a round and two completed timer cues verified.');
};
