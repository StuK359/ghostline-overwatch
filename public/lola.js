/* Ghostline: Global Overwatch — bays 6, 7 and 8: LOLA, LOLA MIND and LOLA GROWTH.
   Reads Lola's local status API (`python -m lola live` command, default http://127.0.0.1:8078) once a second and draws:
   the optic feed (latest camera frame), audio level and voice activity, the world model's prediction error and
   surprise events, the summarised world state (including this deck's own snapshot, which Lola reads as its "globe"
   sense), the gated self-improvement loop, and the merged world + self observer alerts.

   The camera frame and audio never leave the machine Lola runs on: this page asks Lola directly from the viewer's
   browser, so a viewer on another machine (for example over a public tunnel) sees "LOLA OFFLINE" rather than your camera.

   Where Lola is: ?lola=http://host:port on the page URL (the old ?keel= works too), else localStorage "lola.url", else http://127.0.0.1:8078. */
(function(){
'use strict';
if(!window.GHOSTLINE_LOLA)return;   // optional add-on: off unless ?lola=1 or ?lola=http://host:port (see index.html)
const _p=new URLSearchParams(location.search),_q=_p.get('lola')||_p.get('keel'),qs=/^https?:\/\//.test(_q||'')?_q:null;
if(qs)try{localStorage.setItem('lola.url',qs)}catch(e){}
let BASE=(qs||(()=>{try{return localStorage.getItem('lola.url')||localStorage.getItem('keel.url')}catch(e){return null}})()||'http://127.0.0.1:8078').replace(/\/+$/,'');
const at=(e,k,v)=>{v=String(v);if(e&&e.getAttribute(k)!==v)e.setAttribute(k,v)};
const st=s=>s==='nominal'||s===true?'ok':s==='degraded'||s==null?'warn':'crit';
const tm=t=>new Date(t*1000).toISOString().slice(11,19);
let fails=0,lastOk=0,busy=false,frameBusy=false;

function rows(box,html,empty){box.innerHTML=html||`<div class="r"><span class="mute">${empty}</span></div>`}

function render(s){
  const w=s.world||{},me=s.self||{},lat=w.latest||{};
  at($('k_src'),'title',BASE);$('k_src').textContent='LOLA STATUS API · '+BASE.replace(/^https?:\/\//,'')+' · UP '+Math.round(s.uptime_s||0)+'S';
  at($('k_link'),'state','ok');at($('k_link'),'meta','LIVE');
  at($('k_overall'),'state',st(s.overall));at($('k_overall'),'meta',String(s.overall||'--').toUpperCase().replace('_',' '));
  const ig=s.integrity||{},igOk=ig.percept_chain_ok!==false&&ig.memory_chain_ok!==false;
  at($('k_integ'),'state',igOk?'ok':'crit');at($('k_integ'),'meta',igOk?'CHAINS VERIFIED':'TAMPER DETECTED');

  /* optic */
  const v=lat.video;at($('p_koptic'),'tag',v&&v.ok?'LOCAL CAMERA · BRIGHT '+Math.round(v.features.brightness*100)+'% · MOTION '+(v.features.motion*100).toFixed(1)+'%':'LOCAL CAMERA · NO SIGNAL');
  if(w.has_frame&&v&&v.ok&&!frameBusy){frameBusy=true;const img=$('k_frame'),nu=new Image();
    nu.onload=()=>{img.src=nu.src;img.hidden=false;frameBusy=false};nu.onerror=()=>{img.hidden=true;frameBusy=false};nu.src=BASE+'/frame?'+Date.now()}
  else if(!(v&&v.ok))$('k_frame').hidden=true;
  $('k_scene').textContent=w.scene?'SCENE · '+w.scene:'';

  /* audio */
  const a=lat.audio;
  if(a&&a.ok){feed('k_db',Math.max(0,Math.min(70,a.features.rms_dbfs+70)));feed('k_zcr',a.features.zcr*100);
    at($('k_voice'),'state',a.features.voice_activity?'warn':'ok');at($('k_voice'),'meta',a.features.voice_activity?'DETECTED':'NONE');
    at($('p_kaudio'),'tag','LOCAL MICROPHONE · '+a.features.rms_dbfs.toFixed(1)+' DBFS')}
  else{at($('k_voice'),'state','crit');at($('k_voice'),'meta','NO SIGNAL');at($('p_kaudio'),'tag','LOCAL MICROPHONE · NO SIGNAL')}

  /* world model: error is shown relative to its own recent peak, since signals have different units */
  const pe=w.prediction_error||[],pk=Math.max(1e-9,...pe);
  if(pe.length>1)feedSeries('k_perr',pe.map(x=>x/pk));
  const sp=(w.surprises||[]).slice(-2).reverse();
  at($('p_kwm'),'tag','PREDICTION ERROR · '+(w.surprises||[]).length+' SURPRISES');
  rows($('k_surp'),sp.map(e=>`<div class="r"><span>${esc(e.signal)}</span><span class="warn">z ${esc(e.z)} · ${tm(e.ts)}</span></div>`).join(''),'NO SURPRISES YET');

  /* world state */
  const f=w.facts||{};
  rows($('k_facts'),Object.keys(f).map(k=>`<div class="r"><span class="mute">${esc(k.replace('globe.','◎ '))}</span><span class="${/no signal|unreachable/.test(f[k])?'crit':'halo'}">${esc(f[k])}</span></div>`).join(''),'AWAITING PERCEPTION');

  /* core */
  if(me.running){feed('k_gen',me.generation||0);feed('k_acc',Math.max(0,me.accepted||0));feed('k_rej',me.rejected||0);
    const tr=(me.anchor_trajectory||[]).map(x=>x*100);if(tr.length>1)feedSeries('k_anchor',tr);
    const inv=me.invariants||{},invOk=Object.values(inv).every(Boolean);
    at($('p_kcore'),'tag','POLICY '+(me.active_policy||'--').slice(0,8).toUpperCase()+' · INVARIANTS '+(Object.keys(inv).length?(invOk?'PASS':'FAILED'):'--')+(me.frozen?' · FROZEN':''));
    rows($('k_dec'),(me.recent_decisions||[]).slice(0,3).map(d=>`<div class="r"><span class="mute">G${esc(d.generation)}</span><span class="${d.status==='rejected'?'warn':'halo'}">${esc(String(d.status).toUpperCase())}</span><span>${esc(d.op||'')}<span class="n">${esc(d.reason||'')}</span></span></div>`).join(''),'NO DECISIONS YET')}
  else{at($('p_kcore'),'tag','GATED SELF-IMPROVEMENT · LOOP NOT RUNNING');rows($('k_dec'),'','START LOLA WITH --loop TO SHOW IT')}

  /* alerts */
  const al=(s.alerts||[]).slice(-8).reverse();
  at($('p_kalerts'),'tag','WORLD + SELF ALERTS · '+(s.world_observer&&s.world_observer.sensors_down.length?'SENSORS DOWN: '+s.world_observer.sensors_down.join(', ').toUpperCase():'ALL SENSORS UP'));
  rows($('k_alerts'),al.map(x=>`<div class="r"><span class="mute">${tm(x.ts)}</span><span class="${x.level==='critical'?'crit':x.level==='warn'?'warn':''}">${esc(x.text)}</span></div>`).join(''),'NO ALERTS')}

/* bay 7 · LOLA MIND */
function renderMind(m){
  if(!m){at($('m_link'),'state','warn');at($('m_link'),'meta','NOT RUNNING');$('m_src').textContent='GLOBAL WORKSPACE · START LOLA WITH --mind';return}
  at($('m_link'),'state','ok');at($('m_link'),'meta','CYCLE '+m.cycle);
  $('m_src').textContent='GLOBAL WORKSPACE · CYCLE '+m.cycle+' · SESSION '+((m.self||{}).sessions||1)+' OF THE SAME MEMORY';
  const b=(m.metacognition||{}).calibration_brier;
  at($('m_conf'),'state',b==null?'warn':b<0.1?'ok':b<0.25?'warn':'crit');at($('m_conf'),'meta',b==null?'NO DATA':'BRIER '+b.toFixed(3));
  rows($('m_ws'),(m.workspace||[]).map(c=>`<div class="r"><span class="mute">${esc(c.origin.toUpperCase())}</span><span class="${c.origin==='sensed'?'halo':''}">${esc(c.text)}<span class="n">${esc(c.source)} · score ${c.score} · ${c.age?'held '+c.age+' cycles':'new'}</span></span><span class="${c.confidence!=null&&c.confidence<0.45?'warn':'mute'}">${c.confidence==null?'--':Math.round(c.confidence*100)+'%'}</span></div>`).join(''),'EMPTY · INPUTS AS PREDICTED');
  const a=m.attention||{};
  rows($('m_att'),[['FOCUS',a.focus||'—'],['WHY',a.why||'—'],['EXPECTS NEXT',a.predicted_next_source||'—'],['GOAL BIAS',Object.entries(a.goal_bias||{}).map(([k,v])=>k+' +'+v.toFixed(2)).join(' ')||'none']]
    .map(([k,v])=>`<div class="r" style="grid-template-columns:78px minmax(0,1fr)"><span class="mute">${k}</span><span>${esc(v)}</span></div>`).join(''),'');
  if(a.self_prediction_accuracy!=null)feed('m_attacc',a.self_prediction_accuracy*100);
  $('m_report').innerHTML=esc(m.report||'')+(m.narration?`<span class="nar">${esc(m.narration)}</span>`:'');
  const ag=m.agency||{},d=ag.drives||{};
  feed('m_dcur',d.curiosity||0);feed('m_dhom',d.homeostasis||0);feed('m_dself',d.self_knowledge||0);
  rows($('m_goals'),(ag.goals||[]).filter(g=>!g.done).slice(0,3).map(g=>`<div class="r"><span>${esc(g.text)}</span><span class="halo">${esc(g.drive.slice(0,6).toUpperCase())} ${g.value.toFixed(2)}</span></div>`).join(''),'NO ACTIVE GOALS');
  const c=m.contingency||{};
  if(c.has_actuator){feed('m_pself',c.p_sound_given_my_action*100);feed('m_pworld',c.p_sound_given_idle*100);
    $('m_who').textContent=(c.trials.act||0)+' PROBES · '+(c.p_sound_given_my_action>1.5*c.p_sound_given_idle&&c.p_sound_given_my_action>0.6?'KNOWS WHICH SOUNDS ARE ITS OWN':'STILL LEARNING ITS OWN EFFECTS')}
  else $('m_who').textContent='NO ACTUATOR · START WITH --voice';
  const acts=(ag.recent_actions||[]).slice(-4).reverse();
  rows($('m_acts'),acts.map(x=>`<div class="r"><span class="mute">${tm(x.ts)}</span><span class="${x.accepted===true?'halo':x.accepted===false?'mute':''}">${esc(x.action==='tune_world_model'?`tune ${x.signal}: ${x.accepted?'ACCEPTED':'rejected'} (${x.reason})`:x.detail||x.action)}</span></div>`).join(''),'NO ACTIONS YET');
  $('m_ind').innerHTML=(m.indicators||[]).map(i=>`<span title="${esc(i.property)}: ${esc(i.how)}"><b class="${i.status==='functional'?'halo':i.status==='partial'?'warn':'crit'}">${esc(i.code)}</b>${esc(i.status)}</span>`).join('')}


/* bay 8 · LOLA GROWTH */
function renderGrowth(g,conv){
  if(!g){at($('g_stage'),'state','warn');at($('g_stage'),'meta','NOT RUNNING');$('g_src').textContent='CHARTER · START LOLA WITH --mind';}
  else{
  const ch=g.charter||{},st=g.stage||{};
  $('g_src').textContent='CHARTER v'+(ch.version||'?')+' · '+(ch.hash||'').slice(0,8)+' · '+(g.experiences||0)+' EXPERIENCES';
  at($('g_stage'),'state','ok');at($('g_stage'),'meta',(st.index||0)+' OF '+(st.of||5)+' · '+String(st.title||'').toUpperCase());
  at($('g_ledger'),'state',g.ledger_ok?'ok':'crit');at($('g_ledger'),'meta',g.ledger_ok?'CHAIN VERIFIED':'TAMPERING');
  rows($('g_goals'),(g.goals||[]).map(x=>`<div class="r" title="${esc(x.detail)}"><span class="${g.focus_goal===x.id?'halo':''}">${esc(x.title)}</span><span><div class="gbar"><i style="width:${Math.round((x.progress||0)*100)}%"></i></div></span><span class="${x.regressed?'crit':'mute'}">${x.regressed?'SLIP':Math.round((x.progress||0)*100)+'%'}</span></div>`).join(''),'MEASURING');
  const names=['Started','Senses calibrated','Knows her own effects','Remembers across sessions','Improves herself safely','Knows her own mind'];
  rows($('g_stages'),names.map((n,i)=>`<div class="r"><span class="${i<=st.index?'halo':'mute'}">${i<=st.index?'■':'□'}</span><span class="${i<=st.index?'':'mute'}">${esc(n)}</span></div>`).join(''),'');
  $('g_bio').textContent=g.autobiography||'';
  rows($('g_lessons'),(g.lessons||[]).slice(0,4).map(l=>`<div class="r"><span class="halo">›</span><span>${esc(l.text)}</span></div>`).join(''),'NOTHING LEARNED YET');
  rows($('g_exp'),(g.recent_experiences||[]).slice(0,4).map(e=>`<div class="r"><span class="mute">${esc(String(e.kind).toUpperCase())}</span><span>${esc(e.summary)}</span><span class="halo">×${e.times}</span></div>`).join(''),'NONE YET');}
  const c=conv||{};
  rows($('g_conv'),(c.recent||[]).slice(0,3).map(x=>`<div class="r"><span><span class="halo">Q</span> ${esc(x.question)}<span class="n">${esc((x.fields||[]).join(', ').toUpperCase())} · ${esc(String(x.status).toUpperCase())}</span>${esc(x.spoken||'')}</span></div>`).join(''),c.engine?'NO QUESTIONS YET':'START LOLA WITH --ask')}

function offline(){fails++;at($('k_link'),'state',fails>3?'crit':'warn');at($('k_link'),'meta',lastOk?'LOST '+Math.round((Date.now()-lastOk)/1000)+'S':'LOLA OFFLINE');
  if(!lastOk)$('k_src').textContent='LOLA STATUS API · '+BASE.replace(/^https?:\/\//,'')+' · NOT ANSWERING · RUN: python -m lola live'}

async function poll(){if(busy)return;busy=true;
  try{const ctl=new AbortController(),t=setTimeout(()=>ctl.abort(),2500);
    const r=await fetch(BASE+'/api/status',{cache:'no-store',signal:ctl.signal});clearTimeout(t);
    if(!r.ok)throw new Error(r.status);const s=await r.json();fails=0;lastOk=Date.now();render(s);renderMind(s.mind);renderGrowth(s.mind&&s.mind.growth,s.conversation)}
  catch(e){offline()}finally{busy=false}}

window.LOLA=window.KEEL={setUrl:u=>{BASE=String(u).replace(/\/+$/,'');try{localStorage.setItem('lola.url',BASE)}catch(e){}poll()},poll};
poll();setInterval(poll,1000);
})();
