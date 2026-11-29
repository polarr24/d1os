(() => {
  'use strict';
  const C = window.DuoCore;
  const S = window.DuoStore;
  const main = document.getElementById('main');
  const notice = document.getElementById('notice');
  const saveStatus = document.getElementById('save-status');
  const store = S.createStore();
  let state, pendingDraft = null, draftTimer, toastTimer, backupPreview = null;
  let queue = Promise.resolve(), busy = false, installPrompt = null;
  const days = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const icons = {
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    play: '<path d="m8 5 11 7-11 7z"/>',
    activity: '<path d="M2 12h5l3-8 4 16 3-8h5"/>',
    save: '<path d="M12 3v12m-4-4 4 4 4-4M5 16v5h14v-5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>'
  };
  const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[name] || icons.check}</svg>`;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const clone = value => structuredClone(value);
  const today = () => C.localDate();
  const dateLabel = (date, short = false) => new Date(`${date}T12:00:00`).toLocaleDateString(undefined, short ? {month:'short',day:'numeric'} : {weekday:'long',month:'long',day:'numeric'});
  const route = () => (location.hash.slice(1) || 'today').split('/');
  const opt = (value, label, selected) => `<option value="${esc(value)}" ${String(value) === String(selected) ? 'selected' : ''}>${esc(label)}</option>`;
  const select = (name,label,values,value,extra='') => `<div class="field"><label for="${name}">${label}</label><select id="${name}" name="${name}" ${extra}>${values.map(v => opt(v[0],v[1],value)).join('')}</select></div>`;
  const field = (name,label,value='',type='text',extra='') => `<div class="field"><label for="${name}">${label}</label><input id="${name}" name="${name}" type="${type}" value="${esc(value)}" ${extra}></div>`;
  const area = (name,label,value='',extra='') => `<div class="field"><label for="${name}">${label}</label><textarea id="${name}" name="${name}" ${extra}>${esc(value)}</textarea></div>`;
  const button = (text,action,style='secondary',extra='') => `<button type="button" class="button ${style}" data-action="${action}" ${extra}>${text}</button>`;
  const submit = text => `<button type="submit" class="button">${text}</button>`;
  const link = (text,to,style='secondary') => `<a class="button ${style}" href="#${to}">${text}</a>`;
  const check = (name,label,checked=false) => `<label class="checkline"><input type="checkbox" name="${name}" ${checked?'checked':''}><span>${label}</span></label>`;
  const isNum = value => value !== '' && value != null && Number.isFinite(Number(value));
  const plural = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
  const num = value => isNum(value) ? Number(value) : null;
  const formData = form => Object.fromEntries(new FormData(form));
  const duration = seconds => `${Math.floor(seconds/60)}:${String(Math.ceil(seconds%60)).padStart(2,'0')}`;
  const templateTitle = id => id === 'rest' ? 'Recovery' : id === 'team' ? 'Team training' : state.templates.find(t => t.id === id)?.title || 'Unplanned';
  function error(message) {
    notice.textContent = message;
    notice.hidden = false;
    notice.scrollIntoView({behavior:'instant',block:'nearest'});
  }
  function toast(message) {
    const el = document.getElementById('toast');
    el.textContent = message; el.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.hidden = true, 4000);
  }
  function persist(mutator) {
    const task = queue.then(async () => {
      saveStatus.textContent = 'Saving on this device…';
      try {
        state = await store.update(state.revision, mutator);
        saveStatus.textContent = 'Saved on this device';
        window.dispatchEvent(new CustomEvent('duo:saved'));
        return state;
      } catch (err) {
        saveStatus.textContent = 'Changes not saved';
        error(err.message);
        throw err;
      }
    });
    queue = task.catch(() => {});
    return task;
  }
  async function flushDraft() {
    clearTimeout(draftTimer);
    if (!pendingDraft) return queue;
    const pending = pendingDraft; pendingDraft = null;
    try {
      await persist(s => {
        if (!s.active || s.active.id !== pending.id) throw new Error('This session changed in another view. Reload before logging more work.');
        s.active.draft = pending.values;
        return s;
      });
    } catch (err) { pendingDraft = pending; throw err; }
  }
  function header(title,subtitle='',action='') {
    return `<div class="page-head"><div><h1>${title}</h1>${subtitle?`<p>${subtitle}</p>`:''}</div>${action || `<time class="date" datetime="${today()}">${dateLabel(today())}</time>`}</div>`;
  }
  function profileForm(onboarding=false) {
    const p = state.profile || {name:'',sport:'',goal:'',equipment:'gym',experience:'',unit:'lb',minutes:45};
    return `<form data-form="profile"><div class="form-grid">
      ${field('name','What should DUO call you?',p.name,'text','required maxlength="40" autocomplete="given-name"')}
      ${field('sport','Sport / position',p.sport,'text','required maxlength="80" placeholder="Football, running back"')}
      ${select('goal','Main training priority',[['','Choose a priority'],['strength','Build strength'],['speed','Improve acceleration'],['consistent','Train consistently']],p.goal,'required')}
      ${select('experience','Lifting experience',[['','Choose your experience'],['new','Learning the movements'],['experienced','Comfortable with the basics']],p.experience,'required')}
      ${select('equipment','Available equipment',[['gym','Full gym + field'],['home','Home + field']],p.equipment)}
      ${select('minutes','Usual session length',[[20,'20 minutes'],[30,'30 minutes'],[45,'45 minutes'],[60,'60 minutes']],p.minutes)}
      ${select('unit','Weight unit',[['lb','Pounds (lb)'],['kg','Kilograms (kg)']],p.unit)}
    </div><div class="actions">${submit(onboarding?'Build my week':'Save my setup')}</div><p class="small muted">${onboarding?'Starts with editable sessions. Working weights come from what you actually log.':'Changes apply to new sessions. Saved sessions keep their original prescriptions.'}</p></form>`;
  }
  function onboarding() {
    return `<div class="onboard"><div class="onboard-intro"><h1>Make the work count.</h1><p>A clear plan. A focused session. A record you can trust.</p><div class="feature"><h2>Built around your next rep.</h2><p>Set up once. Then open DUO, do the work, and leave with something useful for next time.</p></div><p class="small">Your training stays in this browser. Export a backup to keep a separate copy.</p></div><div><h2>Your training, your way.</h2>${profileForm(true)}<details><summary>Already have a DUO Personal backup?</summary>${importControl()}</details></div></div>`;
  }
  function weekStrip() {
    const start = new Date(); start.setHours(12,0,0,0); start.setDate(start.getDate()-((start.getDay()+6)%7));
    return `<div class="week-strip" aria-label="Your week">${Array.from({length:7},(_,i) => {
      const d = new Date(start); d.setDate(d.getDate()+i); const date = C.localDate(d.getTime());
      const done = state.sessions.some(s=>s.date===date && s.status==='completed');
      const tid = state.schedule[d.getDay()];
      const label = done?'Done':tid==='rest'?'Rest':tid==='team'?'Team':state.templates.find(t=>t.id===tid)?.kind==='sprint'?'Run':tid==='recovery'?'Easy':'Lift';
      return `<div class="day ${date===today()?'today':''} ${done?'done':''}" ${date===today()?'aria-current="date"':''}><span class="weekday">${days[d.getDay()].slice(0,3)}</span><span class="day-number">${d.getDate()}</span><span class="day-type">${label}</span></div>`;
    }).join('')}</div>`;
  }
  function outline(t) {
    return `<ol class="session-outline">${t.exercises.map((e,i)=>`<li><span class="order">${i+1}</span><div class="exercise-line"><strong>${esc(e.name)}</strong><small>${esc(e.cue)}</small></div><span class="dose">${e.sets} × ${e.kind==='sprint'?'1 run':e.kind==='recovery'?`${e.repsMax} min`:e.repsMin===e.repsMax?e.repsMax:`${e.repsMin}–${e.repsMax}`}</span></li>`).join('')}</ol>`;
  }
  function todayView() {
    const planned = state.schedule[new Date().getDay()];
    const t = state.templates.find(t=>t.id=== (['rest','team'].includes(planned)?'recovery':planned)) || state.templates[0];
    const recent = [...state.sessions].sort((a,b)=>b.startedAt-a.startedAt).slice(0,3);
    const workloads = state.workloads.filter(w=>w.date===today());
    const completedToday = state.sessions.filter(s=>s.date===today());
    let feature;
    if (state.active) {
      const step=C.nextStep(state.active);
      feature=`<h2>${esc(state.active.title)}</h2><p>${state.active.hold?'Session on hold. Review what happened before ending.':step?`Next: ${esc(step.exercise.name)}, set ${step.set}.`:'Your prescribed work is logged. Finish your session.'}</p><div class="actions">${link('Resume session','session','')}</div><div class="feature-details"><span>${icon('save')}Saved as you go</span><span>${plural(state.active.logs.filter(l=>l.status==='done').length,'set')} logged</span></div>`;
    } else if (completedToday.length) {
      feature=`<h2>Today’s work is saved.</h2><p>${completedToday.length} ${completedToday.length===1?'session':'sessions'} recorded. Review the work before planning more.</p><div class="actions">${link('Review session',`history/${completedToday[completedToday.length-1].id}`,'')}${link('See my plan','plan','secondary')}</div>`;
    } else {
      feature=`<h2>${planned==='rest'?'Leave room to recover.':planned==='team'?'Team work comes first.':esc(t.title)}</h2><p>${planned==='rest'?'An easy day in your week. Keep movement comfortable.':planned==='team'?'Record practice so today’s extra work reflects what you did.':'Your saved prescription, adjusted after a quick check-in.'}</p><div class="actions">${link(planned==='team'?'Log team training':'Review & start',planned==='team'?'workload':`start/${t.id}`,'')}</div><div class="feature-details"><span>${icon('clock')}${t.minutes} min starting plan</span><span>${icon('activity')}${t.exercises.length} ${t.exercises.length===1?'movement':'movements'}</span></div>`;
    }
    return `${header(`${esc(state.profile.name)}’s training.`, 'One session at a time.')}${weekStrip()}<div class="layout"><div><section class="feature">${feature}</section><section class="section"><div class="section-head"><h2>${state.active?'Your session':'The session ahead'}</h2><a href="#plan">Edit plan</a></div>${outline(state.active || t)}</section><section class="section"><div class="section-head"><h2>Recent work</h2><a href="#progress">View all</a></div>${recent.length?recent.map(historyRow).join(''):'<div class="empty"><h3>Your first session starts the record.</h3><p>Completed work and partial sessions will appear here.</p></div>'}</section></div><aside class="stack"><section class="side-block"><h2>Your focus</h2><p>${{strength:'Build a repeatable strength base.',speed:'Improve acceleration with comparable timed runs.',consistent:'Build a week you can repeat.'}[state.profile.goal]}</p><p>${esc(state.profile.sport)}</p><a href="#settings">Adjust my setup</a></section><section class="side-block"><h2>Other training today</h2>${workloads.length?workloads.map(w=>`<p><strong>${esc(w.title)}</strong><br>${w.minutes} min, ${esc(w.intensity)}</p>`).join(''):'<p>No practice or outside training logged.</p>'}<a href="#workload">Add practice or sport</a></section><section class="side-block"><h2>Next-session decisions</h2><p>Finish comparable sessions and record effort to earn a useful load review.</p><a href="#progress">See the evidence</a></section></aside></div>`;
  }
  function startView(id) {
    if(state.active) return `${header('A session is already open.')}<p>Resume it or finish it before starting another.</p>${link('Resume session','session','')}`;
    const t=state.templates.find(t=>t.id===id);
    if(!t) return notFound();
    const hard=state.workloads.some(w=>w.date===today()&&w.intensity==='hard');
    return `${header(t.title,'A quick check before you start.',link('Back to today','today'))}<div class="layout"><div><form data-form="start" data-template="${esc(t.id)}"><div class="form-grid">
      ${select('minutes','Time available',[[20,'20 minutes'],[30,'30 minutes'],[45,'45 minutes'],[60,'60 minutes']],state.profile.minutes)}
      ${select('energy','How does today feel?',[['','Choose how you feel'],['normal','Normal for me'],['low','Lower energy than usual']],'','required')}
      ${select('pain','Pain or altered movement?',[['','Choose an answer'],['no','No'],['yes','Yes, or a concern to check']],'','required')}
      ${select('hardToday','Hard practice or training today?',[['','Choose an answer'],['no','No'],['yes','Yes']],hard?'yes':'','required')}
      ${t.kind==='sprint'?`<div class="span-all">${select('protocolId','Timing protocol',[['','Choose a saved protocol'],...state.protocols.map(p=>[p.id,p.name])],'','required')}<a href="#protocol">Create a timing protocol</a></div>`:''}
    </div><p class="small muted">${t.kind==='sprint'?'Use a clear, measured lane and adequate run-off space. This app records your timing device’s result; it is not a stopwatch.':'Use movements you can perform with control. Enter working weights during the session.'}</p><div class="actions">${submit('Start session')}</div><p class="inline-status" id="start-explanation">Short time or lower energy reduces the saved dose. Hard training calls for recovery.</p></form><section class="section"><h2>What’s planned</h2>${outline(t)}</section></div><aside class="side-block"><h2>Why this session?</h2><p>It’s from your editable weekly plan, with adjustments from today’s answers.</p><p>Starter doses are app starting points. They are not a measurement of your individual capacity.</p><a href="#plan">Change the prescription</a></aside></div>`;
  }
  function runner() {
    const s=state.active;
    if(!s) return `${header('No session in progress.')}<p>Your next session starts from today’s plan.</p>${link('Go to today','today','')}`;
    const step=C.nextStep(s), done=s.logs.filter(l=>l.status==='done').length;
    const track=`<aside><div class="section-head"><h2>Session track</h2></div><ol class="track">${s.exercises.map((e,i)=>{
      const n=s.logs.filter(l=>l.exerciseId===e.id&&l.status==='done').length;
      return `<li class="${step?.exercise.id===e.id?'current':''} ${n===e.sets?'complete':''}"><span class="track-mark">${n===e.sets?icon('check'):i+1}</span><div>${esc(e.name)}<small>${n} of ${plural(e.sets,'set')} saved</small></div></li>`;
    }).join('')}</ol><p class="small muted">${esc(s.reason)}</p><details><summary>Finish or end early</summary><form data-form="finish">${area('notes','One note for next time',s.notes,'maxlength="1000" placeholder="What worked? What needs adjusting?"')}<div class="actions">${submit(step||s.hold?'Save partial session':'Finish session')}</div><p class="small muted">Skipped or unfinished work stays partial.</p></form></details></aside>`;
    let body;
    if(s.hold) {
      body=`<div class="callout error"><h2>Session on hold.</h2><p>${s.hold==='pain'?'You recorded pain. Stop physical work and check with an athletic trainer or appropriate health professional.':'You recorded a technique concern. Stop this session and review the movement with a qualified coach.'}</p><p>A rest timer cannot clear this hold.</p></div><div class="section"><h3>Keep the useful record.</h3><form data-form="finish">${area('notes','What happened?',s.notes,'maxlength="1000"')}<div class="actions">${submit('Save partial session')}</div></form></div>`;
    } else if(!s.warmupDone) {
      body=`<div class="step-heading"><h2>Start with preparation.</h2><span class="set-indicator">Warm-up</span></div><p class="cue">${esc(s.warmup)}</p><p class="muted">Use familiar, controlled movements. Work up gradually before your working sets.</p><div class="actions">${button('Warm-up completed','warmup','')}${button('Pain / movement concern','hold','danger')}</div>`;
    } else if(!step) {
      body=`<div class="callout success"><h2>Prescribed work logged.</h2><p>Save your note and close the session.</p></div><form class="section" data-form="finish">${area('notes','One note for next time',s.notes,'maxlength="1000"')}<div class="actions">${submit('Finish session')}</div></form>`;
    } else {
      const e=step.exercise,d=s.draft||{},rec=C.recommendation(state,e);
      const seconds=Math.max(0,Math.ceil((s.restUntil-Date.now())/1000));
      body=`<div id="rest-bar" class="rest-bar" ${seconds?'':'hidden'}><div><strong>Recover before the next set.</strong><p>Time is saved even if you close the app.</p></div><span id="rest-clock" class="rest-clock" aria-label="Recovery time remaining">${duration(seconds)}</span></div><div class="step-heading"><h2>${esc(e.name)}</h2><span class="set-indicator">Set ${step.set} / ${e.sets}</span></div><p class="cue">${esc(e.cue)}</p><details><summary>Setup & prescription</summary><p>${esc(e.setup)}</p><p>${e.kind==='strength'?`${e.sets} sets of ${e.repsMin} to ${e.repsMax} reps. `:e.kind==='recovery'?`${e.repsMax} minutes at a comfortable pace. `:''}Rest ${e.rest} seconds after each set.</p>${s.protocol?`<p>${esc(s.protocol.name)}: ${s.protocol.distance} ${s.protocol.distanceUnit}, ${esc(s.protocol.method)}. ${esc(s.protocol.start)}.</p>`:''}</details>${e.kind==='strength'?`<p class="small muted"><strong>${esc(rec.label)}</strong> ${esc(rec.detail)}</p>`:''}<form data-form="log" id="log-form"><div class="form-grid three log-fields">
      ${e.kind==='strength'?`${field('load',`Weight (${e.unit})`,d.load??'','number','min="0" max="1500" step="0.25" inputmode="decimal" required placeholder="Enter load"')}${field('reps','Reps completed',d.reps??'','number','min="0" max="100" step="1" inputmode="numeric" required placeholder="Actual reps"')}${select('rir','Reps left in reserve',[['','Unknown'],[0,'0, none'],[1,'1 rep'],[2,'2 reps'],[3,'3 reps'],[4,'4+ reps']],d.rir??'')}`:e.kind==='sprint'?`${field('time','Recorded time (s)',d.time??'','number','min="0.1" max="120" step="0.001" inputmode="decimal" placeholder="From timing device"')}${select('valid','Attempt quality',[['','Choose a result'],['true','Valid attempt'],['false','Invalid attempt']],d.valid??'','required')}${field('invalidReason','Reason if invalid',d.invalidReason??'','text','maxlength="160" placeholder="e.g. slipped at start"')}`:`${field('time',`Duration completed (${e.unit})`,d.time??'','number','required min="0.1" max="600" step="0.1" inputmode="decimal" placeholder="Actual duration"')}<p class="small muted">Target: ${e.repsMax} ${e.unit}, comfortably. Record what you actually did.</p>`}
      <div class="span-all">${select('quality','Movement quality',[['','Choose how it went'],['good','Controlled, no pain'],['technique','Technique broke down'],['pain','Pain or altered movement']],d.quality??'','required')}</div>
    </div><div class="actions">${submit(seconds?'Rest before saving':'Save set')}${button('Pain / concern','hold','danger')}</div><p id="rest-help" class="inline-status">${seconds?'Complete recovery, then reassess before working.':'Ready when you are. A timer is not clearance to train.'}</p></form><details><summary>Skip this set</summary><form data-form="skip">${field('reason','Why skip?', '', 'text','required maxlength="160" placeholder="Equipment unavailable, time, or another reason"')}<div class="actions">${submit('Record skipped set')}</div></form></details>`;
    }
    return `<div class="runner-title"><h1>${esc(s.title)}</h1><span class="runner-count">${plural(done,'set')} logged</span></div><div class="runner-layout"><div class="runner-main">${body}${s.logs.length?`<section class="section"><div class="section-head"><h2>Last saved set</h2><button type="button" class="text-button" data-action="undo">Undo last entry</button></div>${logRow(s,s.logs[s.logs.length-1])}</section>`:''}</div>${track}</div>`;
  }
  function logRow(s,l) {
    const e=s.exercises.find(e=>e.id===l.exerciseId);
    let detail=l.status==='skipped'?`Skipped: ${l.invalidReason||'Not completed'}`:e?.kind==='strength'?`${l.load} ${e.unit} × ${l.reps} reps${l.rir==null?'':`, ${l.rir} reps in reserve`}`:e?.kind==='sprint'?`${l.time==null?'No time':`${l.time.toFixed(3)} s`}${l.valid?'':' (invalid)'}`:`${l.time??l.reps} ${e?.unit||'min'} recorded`;
    return `<div class="record"><div><strong>${esc(e?.name||'Exercise')}, set ${l.set}</strong><p>${esc(detail)}</p>${l.quality!=='good'&&l.status==='done'?`<p>${esc(l.quality)} concern recorded</p>`:''}${l.invalidReason?`<p>${esc(l.invalidReason)}</p>`:''}</div></div>`;
  }
  function planView(editId) {
    const editable=state.templates.find(t=>t.id===editId);
    return `${header('A week you can repeat.','Edit the plan around the work you actually do.')}${state.active?'<p class="callout">Your active session keeps its original prescription. Edits affect future sessions.</p>':''}<section><form data-form="schedule"><div class="schedule-list">${days.map((d,i)=>`<label for="day-${i}">${d}<select name="day-${i}" id="day-${i}">${[['rest','Recovery day'],['team','Team training'],...state.templates.filter(t=>t.id!=='recovery').map(t=>[t.id,t.title])].map(v=>opt(v[0],v[1],state.schedule[i])).join('')}</select></label>`).join('')}</div><div class="actions">${submit('Save my week')}</div></form></section><section class="section"><div class="section-head"><h2>Your sessions</h2><a href="#protocol">Timing protocols</a></div><p class="small muted">Starter prescriptions are editable app policies. Select loads you can control; no max test is required.</p>${state.templates.map(t=>`<article class="template"><div class="template-head"><div><h3>${esc(t.title)}</h3><p>${plural(t.minutes,'minute')}, ${plural(t.exercises.length,'movement')}</p></div>${editable?.id===t.id?link('Close','plan'):link('Edit',`plan/${t.id}`)}</div>${editable?.id===t.id?templateEditor(t):outline(t)}<div class="actions">${link('Use this session',`start/${t.id}`)}</div></article>`).join('')}</section>`;
  }
  function templateEditor(t) {
    return `<form data-form="template" data-template="${esc(t.id)}" class="template-editor"><div class="form-grid">${field('title','Session name',t.title,'text','required maxlength="80"')}${field('minutes','Planned minutes',t.minutes,'number','required min="10" max="120" step="5"') }<div class="span-all">${area('warmup','Preparation',t.warmup,'required maxlength="800"')}</div></div>${t.exercises.map((e,i)=>`<div class="exercise-editor"><h3>Movement ${i+1}</h3><div class="form-grid">${field(`e${i}-name`,'Movement',e.name,'text','required maxlength="80"')}${field(`e${i}-equipment`,'Equipment / variation',e.equipment,'text','required maxlength="100"')}${field(`e${i}-sets`,'Sets',e.sets,'number','required min="1" max="8" step="1"')}${field(`e${i}-rest`,'Rest (seconds)',e.rest,'number','required min="0" max="600" step="5"')}${field(`e${i}-repsMin`,e.kind==='recovery'?'Minimum minutes':'Minimum reps',e.repsMin,'number','required min="1" max="60" step="1"')}${field(`e${i}-repsMax`,e.kind==='recovery'?'Minutes':'Target reps',e.repsMax,'number','required min="1" max="60" step="1"')}<div class="span-all">${field(`e${i}-cue`,'One useful cue',e.cue,'text','required maxlength="200"')}</div><div class="span-all">${area(`e${i}-setup`,'Setup',e.setup,'required maxlength="800"')}</div></div></div>`).join('')}<div class="actions">${submit('Save prescription')}</div></form>`;
  }
  function protocolView() {
    return `${header('Make the times comparable.','Save the exact setup before your first timed session.')}<div class="layout"><div><form data-form="protocol"><div class="form-grid">${field('name','Protocol name','','text','required maxlength="80" placeholder="10-yard acceleration, track"')}${select('summary','Session result',[['best','Best valid attempt'],['median','Median valid attempt']],'best')}${field('distance','Distance','','number','required min="1" max="400" step="0.1"')}${select('distanceUnit','Distance unit',[['yd','Yards'],['m','Meters']],'yd')}${select('method','Timing method',[['','Select timing method'],['gates','Electronic timing gates'],['stopwatch','Handheld stopwatch'],['video','Reviewed video timing']],'','required')}${field('device','Device / timer','','text','required maxlength="120" placeholder="Timing device or stopwatch operator"')}${field('start','Start event & stance','','text','required maxlength="160" placeholder="First movement, two-point stance"')}${field('finish','Finish definition','','text','required maxlength="160" placeholder="Torso crosses finish line"')}${field('runIn','Run-in distance (same unit)',0,'number','required min="0" max="100" step="0.1"')}${field('surface','Surface','','text','required maxlength="100" placeholder="Dry synthetic track"')}${field('footwear','Footwear','','text','required maxlength="100" placeholder="Training shoes"')}<div class="span-all">${field('conditions','Conditions for comparison','','text','required maxlength="160" placeholder="Dry, calm wind, same lane and setup"')}</div></div><div class="actions">${submit('Save timing protocol')}</div></form></div><aside><h2>Saved protocols</h2>${state.protocols.length?state.protocols.map(p=>`<div class="record"><div><strong>${esc(p.name)}</strong><p>${p.distance} ${p.distanceUnit}, ${esc(p.method)}, ${esc(p.summary)}</p></div></div>`).join(''):'<p class="muted">Your saved setups will appear here.</p>'}<p class="small muted">Changed distance, conditions, surface, start, or timing method? Create a new protocol. A numerical best alone does not confirm improvement beyond measurement error.</p></aside></div>`;
  }
  function workloadView() {
    return `${header('Count the other work.','Practice and sport affect the rest of your day.')}<div class="layout"><form data-form="workload"><div class="form-grid">${field('date','Date',today(),'date','required')}${field('title','Training or practice','','text','required maxlength="100" placeholder="Wrestling practice"')}${field('minutes','Minutes','','number','required min="1" max="480" inputmode="numeric"')}${select('intensity','How demanding?',[['easy','Easy'],['moderate','Moderate'],['hard','Hard']],'moderate')}<div class="span-all">${area('notes','What did you do?','','maxlength="1000" placeholder="Useful context for your next session"')}</div></div><div class="actions">${submit('Save training')}</div></form><aside><h2>Recent outside work</h2>${[...state.workloads].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,8).map(w=>`<div class="record"><div><strong>${esc(w.title)}</strong><p>${dateLabel(w.date,true)}, ${w.minutes} min, ${esc(w.intensity)}</p><button type="button" class="text-button" data-action="remove-workload" data-id="${w.id}">Remove entry</button></div></div>`).join('')||'<p class="muted">No outside training logged yet.</p>'}</aside></div>`;
  }
  function historyRow(s) {
    return `<div class="record"><div><strong><a href="#history/${s.id}">${esc(s.title)}</a></strong><p>${dateLabel(s.date,true)}, ${plural(s.logs.filter(l=>l.status==='done').length,'set')} saved</p></div><span class="tag ${s.status==='partial'?'partial':''}">${s.status==='completed'?'Completed':'Partial'}</span></div>`;
  }
  function historyView(id,logId) {
    const s=state.sessions.find(s=>s.id===id); if(!s)return notFound();
    const edit=s.logs.find(l=>l.id===logId),e=edit&&s.exercises.find(e=>e.id===edit.exerciseId);
    return `${header(s.title,`${dateLabel(s.date)}. ${s.status==='completed'?'Completed as prescribed.':'Partial work, kept honestly.'}`,link('All progress','progress'))}<div class="layout"><div>${edit?`<section class="well"><h2>Correct a saved entry</h2><p>Changes keep the original entry in the edit history.</p><form data-form="correct" data-session="${s.id}" data-log="${edit.id}"><div class="form-grid">${e.kind==='strength'?`${field('load',`Weight (${e.unit})`,edit.load,'number','required min="0" max="1500" step="0.25"')}${field('reps','Reps',edit.reps,'number','required min="1" max="100"')}${select('rir','Reps left in reserve',[['','Unknown'],[0,'0'],[1,'1'],[2,'2'],[3,'3'],[4,'4+']],edit.rir??'')}`:e.kind==='sprint'?`${field('time','Time (seconds)',edit.time??'','number','min="0.1" max="120" step="0.001"')}${select('valid','Validity',[['true','Valid'],['false','Invalid']],String(edit.valid))}${field('invalidReason','Invalid reason',edit.invalidReason,'text','maxlength="160"')}`:'<p>Correct movement quality below.</p>'}${select('quality','Movement quality',[['good','Controlled, no pain'],['technique','Technique concern'],['pain','Pain']],edit.quality)}</div><div class="actions">${submit('Save correction')}${link('Cancel',`history/${s.id}`)}</div></form></section>`:''}${s.logs.map(l=>`${logRow(s,l)}${l.status==='done'?`<a class="text-button" href="#history/${s.id}/${l.id}">Correct this entry</a>`:''}`).join('')||'<p>No sets were recorded in this session.</p>'}</div><aside class="stack"><section class="side-block"><h2>For next time</h2><p>${esc(s.notes||'No session note recorded.')}</p></section><section class="side-block"><h2>Saved prescription</h2><p>${esc(s.reason)}</p><p>${s.minutes} planned minutes. ${s.exercises.reduce((a,e)=>a+e.sets,0)} prescribed sets.</p><p>${s.edits?.length||0} recorded corrections.</p></section></aside></div>`;
  }
  function chart(points,unit) {
    if(points.length<2)return '<p class="muted">Log another comparable session to see a trend.</p>';
    const data=points.slice(-12),values=data.map(p=>p.value),min=Math.min(...values),max=Math.max(...values),range=max-min||Math.max(1,max*.05),low=min-range*.15,high=max+range*.15;
    const x=i=>55+i*(560/(data.length-1)); const y=v=>185-(v-low)/(high-low)*155;
    return `<svg class="chart" viewBox="0 0 650 230" role="img" aria-label="${esc(`${unit} across ${data.length} comparable sessions. Exact values are in the table below.`)}"><line class="gridline" x1="55" y1="185" x2="615" y2="185"/><line class="gridline" x1="55" y1="30" x2="615" y2="30"/><text x="0" y="35">${high.toFixed(unit==='s'?2:0)}</text><text x="0" y="190">${low.toFixed(unit==='s'?2:0)}</text><polyline class="line" points="${data.map((p,i)=>`${x(i)},${y(p.value)}`).join(' ')}"/>${data.map((p,i)=>`<circle class="point" cx="${x(i)}" cy="${y(p.value)}" r="5"><title>${dateLabel(p.date,true)}: ${p.value} ${unit}</title></circle>`).join('')}<text x="55" y="220">${dateLabel(data[0].date,true)}</text><text x="615" y="220" text-anchor="end">${dateLabel(data[data.length-1].date,true)}</text></svg>`;
  }
  function progressView(selection='') {
    const sessions=[...state.sessions].sort((a,b)=>b.startedAt-a.startedAt);
    const comparisonKey=e=>'lift:'+encodeURIComponent([e.id,e.name,e.equipment,e.unit,e.sets,e.repsMin,e.repsMax].join('|'));
    const allExercises=[...new Map([...state.templates.flatMap(t=>t.exercises),...sessions.flatMap(s=>s.exercises)].filter(e=>e.kind==='strength').map(e=>[comparisonKey(e),e])).values()];
    const options=[...allExercises.map(e=>[comparisonKey(e),`${e.name}, ${e.unit}, ${e.sets} × ${e.repsMin}–${e.repsMax}`]),...state.protocols.map(p=>[`sprint:${p.id}`,p.name])];
    const selected=options.some(x=>x[0]===selection)?selection:options[0]?.[0];
    let visual='';
    if(selected?.startsWith('sprint:')){
      const id=selected.slice(7),p=state.protocols.find(p=>p.id===id),series=C.sprintSeries(state,id);
      visual=`<h2>${esc(p.name)}</h2><p class="small muted">${p.distance} ${p.distanceUnit}, ${esc(p.method)}. ${p.summary==='best'?'Best':'Median'} valid attempt per completed session.</p>${series.length?`${chart(series,'s')}<p class="callout">Numerical results, not confirmed change. Measurement error is unknown.</p><table class="data-table"><thead><tr><th>Date</th><th>Time (s)</th><th>Invalid attempts</th></tr></thead><tbody>${[...series].reverse().map(r=>`<tr><td><a href="#history/${r.sessionId}">${dateLabel(r.date,true)}</a></td><td>${r.value.toFixed(3)}</td><td>${r.invalid}</td></tr>`).join('')}</tbody></table>`:'<div class="empty"><h3>A matched first result goes here.</h3><p>Complete a timed session with this protocol.</p></div>'}`;
    } else if(selected) {
      const e=allExercises.find(e=>comparisonKey(e)===selected),all=C.strengthSeries(state,e.id);
      const series=all.filter(r=>r.unit===e.unit&&r.equipment===e.equipment&&r.name===e.name&&r.sets===e.sets&&r.repsMin===e.repsMin&&r.repsMax===e.repsMax);
      const rec=C.recommendation(state,e);
      visual=`<h2>${esc(e.name)}</h2><p class="small muted">${esc(e.equipment)}, ${esc(e.unit)}. Completed sessions only; loads and reps shown together.</p>${series.length?`${chart(series.map(r=>({...r,value:r.load})),e.unit)}<table class="data-table"><thead><tr><th>Date</th><th>Load (${e.unit})</th><th>Reps</th></tr></thead><tbody>${[...series].reverse().slice(0,12).map(r=>`<tr><td><a href="#history/${r.sessionId}">${dateLabel(r.date,true)}</a></td><td>${r.load}</td><td>${r.reps}</td></tr>`).join('')}</tbody></table>`:'<div class="empty"><h3>Start with a real baseline.</h3><p>Complete your first session. Your working weights and actual reps will appear here.</p></div>'}<div class="section callout"><strong>${esc(rec.label)}</strong><p>${esc(rec.detail)}</p>${rec.sourceId?`<a href="#history/${rec.sourceId}">Inspect the source session</a>`:''}</div>`;
    }
    return `${header('Progress you can inspect.','Same movement. Same setup. Actual work.') }<div class="layout"><div>${select('progress-filter','Compare a movement or protocol',options,selected)}<section class="section" id="progress-results">${visual||'<p>Set up your plan to begin tracking.</p>'}</section></div><aside><div class="section-head"><h2>Training history</h2></div>${sessions.length?sessions.slice(0,30).map(historyRow).join(''):'<div class="empty"><p>Your completed and partial sessions will appear here.</p></div>'}${sessions.length>30?'<p class="small muted">Showing the latest 30 sessions. A backup contains your complete history.</p>':''}</aside></div>`;
  }
  function importControl() {
    return `<div class="field"><label for="backup-file">DUO Personal backup (.json)</label><input type="file" id="backup-file" accept=".json,application/json"></div><p class="small muted">Preview before importing. Existing records are never silently overwritten.</p><div id="import-preview">${backupPreview?`<div class="callout"><strong>${backupPreview.mode==='restore'?'Restore this backup':'Merge matching records'}</strong><p>${backupPreview.addedSessions} sessions, ${backupPreview.addedWorkloads} outside-training records to add.</p><p>${backupPreview.conflicts.length} conflicts.</p></div><div class="actions">${button('Import backup','import','',backupPreview.conflicts.length?'disabled':'')}${button('Cancel','cancel-import')}</div>${backupPreview.conflicts.length?'<p class="small">This backup has conflicting records. Keep both export files and resolve the differences before restoring.</p>':''}`:''}</div>`;
  }
  function settingsView() {
    return `${header('Your setup.','The details that make the plan yours.')}<div class="layout"><div>${profileForm()}<section class="section"><h2>Keep a separate copy.</h2><p>Training is stored in this browser, without cloud sync. Browser storage is not encrypted. Export before clearing storage or switching devices.</p><div class="actions">${button(`${icon('save')}Export backup`,'export','')}</div><details><summary>Import a DUO Personal backup</summary>${importControl()}</details><p class="small muted">Older D1OS data remains in its original browser storage. This app does not reinterpret it as new completed training.</p></section></div><aside class="stack"><section class="side-block"><h2>Install on your phone</h2><p>On iPhone, open this site in Safari, tap Share, then Add to Home Screen. On Android, use your browser’s Install app option.</p><p id="offline-state">Checking offline availability…</p></section><section class="side-block"><h2>What drives the plan?</h2><p>Your saved week, time, energy, symptoms, and outside training. These are explicit app rules.</p><p>There is no D1 probability score. The record helps you and your coach review controllable training decisions.</p></section><section class="side-block"><h2>Storage changed elsewhere?</h2><p>Reload the latest saved state before editing from another tab.</p>${button('Reload saved state','reload')}</section></aside></div>`;
  }
  function notFound(){return `${header('That record isn’t here.')}<p>Open your saved plan or choose a session from progress.</p>${link('Go to today','today','')}`;}
  function render(focus=false) {
    if(!state)return;
    const [page,a,b]=route();
    document.querySelectorAll('[data-route]').forEach(el=>{
      const active=el.dataset.route===(['start','session','workload'].includes(page)?'today':['protocol'].includes(page)?'plan':['history'].includes(page)?'progress':page);
      if(active)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current');
    });
    document.getElementById('profile-name').textContent=state.profile?.name||'Your setup';
    main.innerHTML=!state.profile?onboarding():page==='today'?todayView():page==='plan'?planView(a):page==='start'?startView(a):page==='session'?runner():page==='protocol'?protocolView():page==='workload'?workloadView():page==='progress'?progressView(a):page==='history'?historyView(a,b):page==='settings'?settingsView():notFound();
    document.title=`DUO | ${state.profile?({today:'Today',plan:'My plan',start:'Start session',session:'Training',protocol:'Timing protocols',progress:'Progress',history:'Session record',settings:'Your setup',workload:'Outside training'}[page]||'Your training'):'Your training'}`;
    tick(); updateOffline();
    if(focus){main.focus({preventScroll:true});window.scrollTo({top:0,behavior:'instant'});}
  }
  function tick(){
    if(!state?.active)return;
    const seconds=Math.max(0,Math.ceil((state.active.restUntil-Date.now())/1000));
    const bar=document.getElementById('rest-bar'),clock=document.getElementById('rest-clock'),form=document.getElementById('log-form');
    if(bar)bar.hidden=!seconds;
    if(clock)clock.textContent=duration(seconds);
    if(form){const b=form.querySelector('[type="submit"]'); b.disabled=!!seconds||busy;b.textContent=seconds?'Rest before saving':'Save set';}
    const help=document.getElementById('rest-help');if(help)help.textContent=seconds?'Complete recovery, then reassess before working.':'Ready when you are. Reassess how you feel before working.';
  }
  async function updateOffline(){
    const el=document.getElementById('offline-state');if(!el)return;
    if(!('serviceWorker' in navigator)){el.textContent='Offline install is unavailable in this browser.';return;}
    const reg=await navigator.serviceWorker.getRegistration();
    if(el.isConnected)el.textContent=reg?.active?'Offline app shell is installed on this browser.':'Open on HTTPS or localhost to enable offline installation.';
  }
  async function handleSubmit(form) {
    const f=formData(form),type=form.dataset.form;
    if(type==='profile') {
      await persist(s=>{
        const initial=!s.profile;
        s.profile={name:f.name.trim(),sport:f.sport.trim(),goal:f.goal,equipment:f.equipment,experience:f.experience,unit:f.unit,minutes:Number(f.minutes)};
        s.templates.forEach(t=>t.exercises.forEach(e=>{if(e.kind==='strength')e.unit=f.unit;}));
        if(initial)s.schedule=['rest','strength-a','rest','speed','rest','strength-b','rest'];
        return s;
      });
      location.hash='today';render(true);toast('Your setup is saved.');
    } else if(type==='schedule') {
      await persist(s=>{s.schedule=days.map((_,i)=>f[`day-${i}`]);return s;});toast('Your week is saved.');
    } else if(type==='template') {
      await persist(s=>{
        const t=s.templates.find(t=>t.id===form.dataset.template);t.title=f.title.trim();t.minutes=Number(f.minutes);t.warmup=f.warmup.trim();
        t.exercises.forEach((e,i)=>{
          for(const name of ['name','equipment','cue','setup'])e[name]=f[`e${i}-${name}`].trim();
          for(const name of ['sets','rest','repsMin','repsMax'])e[name]=Number(f[`e${i}-${name}`]);
          if(e.repsMin>e.repsMax)throw new Error('Minimum reps must not exceed target reps.');
        });return s;
      });location.hash='plan';render();toast('Prescription saved for future sessions.');
    } else if(type==='start') {
      const hard=f.hardToday==='yes'||state.workloads.some(w=>w.date===today()&&w.intensity==='hard');
      if(f.pain==='yes')throw new Error('Physical training is on hold. Check the concern with an athletic trainer or appropriate health professional before starting.');
      const options={minutes:Number(f.minutes),energy:f.energy,pain:false,hardToday:hard};
      if(f.protocolId)options.protocolId=f.protocolId;
      await persist(s=>{s.active=C.buildSession(s,form.dataset.template,options);return s;});
      location.hash='session';render(true);
    } else if(type==='log') {
      const current=C.nextStep(state.active).exercise;
      const values=current.kind==='strength'?{reps:num(f.reps),load:num(f.load),rir:num(f.rir),quality:f.quality}:current.kind==='sprint'?{quality:f.quality,time:num(f.time),valid:f.valid==='true',invalidReason:f.invalidReason?.trim()||''}:{quality:f.quality,time:num(f.time)};
      await persist(s=>{s.active=C.recordSet(s.active,values);s.active.draft={};return s;});render();
      main.querySelector('.step-heading h2')?.scrollIntoView({block:'nearest'});
    } else if(type==='skip') {
      await persist(s=>{s.active=C.skipSet(s.active,f.reason.trim());s.active.draft={};return s;});render();
    } else if(type==='finish') {
      let id;
      await persist(s=>{const finished=C.finishSession(s.active,f.notes?.trim()||'');id=finished.id;s.sessions.push(finished);s.active=null;return s;});
      location.hash=`history/${id}`;render(true);
    } else if(type==='protocol') {
      await persist(s=>{s.protocols.push({id:C.uid(),name:f.name.trim(),distance:Number(f.distance),distanceUnit:f.distanceUnit,start:f.start.trim(),finish:f.finish.trim(),method:f.method,device:f.device.trim(),surface:f.surface.trim(),footwear:f.footwear.trim(),conditions:f.conditions.trim(),runIn:Number(f.runIn),summary:f.summary});return s;});
      render();toast('Protocol saved. You can now use it for speed sessions.');
    } else if(type==='workload') {
      await persist(s=>{
        s.workloads.push({id:C.uid(),date:f.date,title:f.title.trim(),minutes:Number(f.minutes),intensity:f.intensity,notes:f.notes.trim()});
        if(s.active&&f.date===s.active.date&&f.intensity==='hard'&&s.active.kind!=='recovery'){
          const ended=C.finishSession(s.active,'Ended after hard outside training was added. Review the total workload before further training.');
          s.sessions.push(ended);s.active=null;
        }
        return s;
      });location.hash='today';render();toast('Outside training saved.');
    } else if(type==='correct') {
      await persist(s=>{
        const index=s.sessions.findIndex(s=>s.id===form.dataset.session),session=s.sessions[index],l=session.logs.find(l=>l.id===form.dataset.log),e=session.exercises.find(e=>e.id===l.exerciseId);
        const patch={quality:f.quality};
        if(e.kind==='strength')Object.assign(patch,{load:num(f.load),reps:num(f.reps),rir:num(f.rir)});
        if(e.kind==='sprint')Object.assign(patch,{time:num(f.time),valid:f.valid==='true',invalidReason:f.invalidReason.trim()});
        s.sessions[index]=C.correctLog(session,l.id,patch);return s;
      });location.hash=`history/${form.dataset.session}`;render();
    }
  }
  async function act(el) {
    const action=el.dataset.action;
    if(action==='warmup'){await persist(s=>{if(s.active.hold)throw new Error('This session is on hold.');s.active.warmupDone=true;return s;});render();}
    if(action==='hold'){await persist(s=>{s.active.hold='pain';return s;});render();}
    if(action==='undo'){await persist(s=>{s.active=C.undoLast(s.active);s.active.draft={};return s;});render();}
    if(action==='export'){
      const text=await S.exportBackup(state),blob=new Blob([text],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`duo-personal-${today()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      toast('Backup download requested. Keep the file somewhere safe.');
    }
    if(action==='import'){
      if(!backupPreview)throw new Error('Choose a backup first.');
      const preview=backupPreview;
      await persist(s=>S.applyBackup(s,preview));backupPreview=null;location.hash='today';render(true);toast('Backup imported.');
    }
    if(action==='cancel-import'){backupPreview=null;render();}
    if(action==='reload'){state=await store.read();notice.hidden=true;pendingDraft=null;render();saveStatus.textContent='Latest saved state loaded';}
    if(action==='remove-workload'){
      if(!confirm('Remove this outside-training entry?'))return;
      await persist(s=>{s.workloads=s.workloads.filter(w=>w.id!==el.dataset.id);return s;});render();
    }
  }
  async function run(task) {
    if(busy)return;
    busy=true;notice.hidden=true;
    const controls=[...main.querySelectorAll('button[type="submit"],button[data-action]')];
    controls.forEach(b=>{b.dataset.wasDisabled=String(b.disabled);b.disabled=true;b.setAttribute('aria-busy','true');});
    try{await flushDraft();await task();}catch(err){error(err.message||'The change could not be saved. Retry before leaving this page.');}
    finally{busy=false;controls.forEach(b=>{b.disabled=b.dataset.wasDisabled==='true';b.removeAttribute('aria-busy');});tick();}
  }
  main.addEventListener('submit',event=>{event.preventDefault();if(event.target.reportValidity())run(()=>handleSubmit(event.target));});
  main.addEventListener('click',event=>{const el=event.target.closest('[data-action]');if(el)run(()=>act(el));});
  main.addEventListener('input',event=>{
    const form=event.target.closest('#log-form');if(!form||!state.active)return;
    pendingDraft={id:state.active.id,values:formData(form)};saveStatus.textContent='Saving draft…';clearTimeout(draftTimer);
    draftTimer=setTimeout(()=>flushDraft().catch(()=>{}),250);
  });
  main.addEventListener('change',event=>{
    if(event.target.id==='progress-filter')location.hash=`progress/${event.target.value}`;
    if(event.target.id==='backup-file')run(async()=>{
      const file=event.target.files[0];if(!file)return;if(file.size>S.MAX_BACKUP_BYTES)throw new Error(`Backup is larger than ${S.MAX_BACKUP_BYTES/1024/1024} MiB. Choose a DUO Personal export within that limit.`);
      backupPreview=await S.inspectBackup(await file.text(),state);
      const el=document.getElementById('import-preview');
      const template=document.createElement('div');template.innerHTML=importControl();el.innerHTML=template.querySelector('#import-preview').innerHTML;
    });
  });
  window.addEventListener('hashchange',async()=>{try{await flushDraft();notice.hidden=true;render(true);}catch(err){error(err.message);}});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)flushDraft().catch(()=>{});else tick();});
  window.addEventListener('beforeunload',event=>{if(pendingDraft||busy){event.preventDefault();event.returnValue='';}});
  window.addEventListener('online',()=>{saveStatus.textContent='Online. Records stay on this device.';});
  window.addEventListener('offline',()=>{saveStatus.textContent='Offline. Records save on this device.';});
  window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installPrompt=event;document.getElementById('install-button').hidden=false;});
  document.getElementById('install-button').addEventListener('click',async()=>{if(!installPrompt)return;await installPrompt.prompt();installPrompt=null;document.getElementById('install-button').hidden=true;});
  setInterval(tick,1000);
  store.open().then(s=>{state=s;render();saveStatus.textContent='Saved on this device';}).catch(err=>{main.innerHTML=`${header('Your storage didn’t open.')}<p>${esc(err.message)}</p><p>Enable browser storage and reload. Existing records have not been replaced.</p><button class="button" type="button" onclick="location.reload()">Reload app</button>`;error('DUO cannot save until local storage is available.');});
  if('serviceWorker' in navigator&&/^https?:$/.test(location.protocol))navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(()=>updateOffline()).catch(()=>{saveStatus.textContent='Local records available. Offline shell not installed.';});
})();
