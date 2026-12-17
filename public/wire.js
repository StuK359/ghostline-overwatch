/* Ghostline: Global Overwatch Demo — bay 5, World Wire, after wire2.html (the World Wire front end rebuilt on HUD-KIT).
   Same parts as that page: headline tape, filter and source chips, the wire log grouped by hour, and the instrument rail:
   wire rate (<hud-arc> + <hud-bars>, 44 five-minute bins), origin (<hud-globe>, publisher desks), sources (<hud-status>),
   and sync (<hud-readout>, <hud-meter>). wire2.html talks to the World Wire server; this bay has no server to talk to, so it
   draws from the deck's `wire` feed, which reads the same nine feeds once an hour by the server's own rules. What needs the
   server (12-month archive search, Wire Brief, feed management, refresh-now, archive/db/uptime readouts) is left out, and
   the rate instruments are measured to the moment the feeds were read, not to now. */
(function(){
'use strict';
const X=window.DRILL,W=()=>D('wire'),AT=()=>state.wire.at||Date.now();
const FEEDURL={bbc:'https://feeds.bbci.co.uk/news/world/rss.xml',grd:'https://www.theguardian.com/world/rss',ajz:'https://www.aljazeera.com/xml/rss/all.xml',npr:'https://feeds.npr.org/1004/rss.xml',dw:'https://rss.dw.com/rdf/rss-en-world',f24:'https://www.france24.com/en/rss',abc:'https://www.abc.net.au/news/feed/51120/rss.xml',cbc:'https://www.cbc.ca/webfeed/rss/rss-world'};
/* where each seed publisher's news desk sits (from wire2.html) */
const DESKS={bbc:[-0.14,51.52],grd:[-0.12,51.53],ajz:[51.53,25.29],npr:[-77.01,38.90],dw:[7.10,50.73],f24:[2.27,48.82],cnn:[-84.39,33.76],abc:[151.20,-33.88],cbc:[-79.39,43.64]};
const BINS=44,BIN_MS=5*60000;
const srcOf=(w,slug)=>(w.src||[]).find(s=>s.slug===slug)||{slug,name:slug.toUpperCase(),ok:0,status:'unknown',n:0,newest:0};
/* a feed that answers but has published nothing for two days is stale, not healthy */
const srcState=s=>!s.ok?'crit':AT()-s.newest>2*864e5?'warn':'ok';
const d24=(w,s)=>s.d24!=null?s.d24:w.items.filter(x=>x.s===s.slug&&x.p>AT()-864e5).length;
const hm=t=>new Date(t).toISOString().slice(11,16);
const agoS=t=>{const s=Math.max(0,(Date.now()-t)/1000);return s<3600?Math.floor(s/60)+'M AGO':s<86400?Math.floor(s/3600)+'H '+Math.floor(s%3600/60)+'M AGO':Math.floor(s/86400)+'D AGO'};
const DOW=['SUN','MON','TUE','WED','THU','FRI','SAT'],MON=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
const hourKey=t=>{const d=new Date(t);return DOW[d.getUTCDay()]+' '+d.getUTCDate()+' '+MON[d.getUTCMonth()]+' · '+String(d.getUTCHours()).padStart(2,'0')+':00 UTC'};
const at=(e,k,v)=>{v=String(v);if(e&&e.getAttribute(k)!==v)e.setAttribute(k,v)};
/* rate figures, measured back from the moment the feeds were read */
function stats(w){const now=AT(),bins=new Array(BINS).fill(0),per={};let c60=0;
  for(const it of w.items){const a=Math.max(0,now-it.p),b=BINS-1-Math.floor(a/BIN_MS);if(b>=0)bins[b]++;if(a<36e5){c60++;per[it.s]=(per[it.s]||0)+1}}
  return{bins,per,c60}}

/* ---------- filter state: source chips and the search box, as in wire2 ---------- */
let enabled=null,query='';
try{const v=JSON.parse(localStorage.getItem('ww.chips')||'null');if(Array.isArray(v)&&v.length)enabled=new Set(v)}catch(e){}
const visible=w=>{const q=query.toLowerCase();return w.items.filter(it=>enabled.has(it.s)&&(!q||it.t.toLowerCase().includes(q)||(it.d||'').toLowerCase().includes(q)))};

function renderChips(w){const box=$('ww_chips');
  box.innerHTML=w.src.map(s=>`<button type="button" class="chip ${enabled.has(s.slug)?'on':''}" data-id="${esc(s.slug)}" aria-pressed="${enabled.has(s.slug)}" title="${esc(s.name)}">${esc(s.slug)}</button>`).join('')}
function renderLog(w){const list=visible(w),box=$('ww_log'),pw=$('p_wire');
  at(pw,'tag',list.length+(list.length===w.items.length?'':' OF '+w.items.length)+' HEADLINES · NEWEST FIRST');
  if(!list.length){box.innerHTML='<div class="ww_empty">No headlines match the current filters.</div>';return}
  const perHour={};for(const it of list){const k=hourKey(it.p);perHour[k]=(perHour[k]||0)+1}
  const freshCut=AT()-30*60000;let html='',last='';
  for(const it of list.slice(0,16)){const hk=hourKey(it.p);
    if(hk!==last){html+=`<div class="hour"><span>${hk}</span><span class="rule"></span><span class="id">${perHour[hk]} HDL</span></div>`;last=hk}
    html+=`<article class="item ${it.p>freshCut?'fresh':''}" data-d="wi:${w.items.indexOf(it)}"><div class="when">${hm(it.p)}<span class="ago" data-p="${+it.p}">${agoS(it.p)}</span></div><div><span class="src">${esc(srcOf(w,it.s).name)}</span><h3>${esc(it.t)}</h3>${it.d?`<p>${esc(it.d)}</p>`:''}</div></article>`}
  box.innerHTML=html;
  /* show only whole entries: drop from the end until the log fits its panel, and never leave an hour rule with nothing under it */
  const room=()=>pw.clientHeight-box.offsetTop-12;   /* hud-panel is the offset parent */
  while(box.lastElementChild&&(box.scrollHeight>room()||box.lastElementChild.classList.contains('hour')))box.lastElementChild.remove()}
function renderTape(w){$('ww_tape').innerHTML=w.items.slice(0,12).map(it=>`<s>${esc(srcOf(w,it.s).name)} ›</s>${esc(it.t)}`).join('')}
function renderRail(w){const st=stats(w),ok=w.src.filter(s=>s.ok).length;
  const arc=$('ww_arc');at(arc,'max',[100,200,400,800].find(m=>m>=st.c60)||1600);feed('ww_arc',st.c60);
  const bars=$('ww_bars');at(bars,'max',Math.max(10,Math.ceil(Math.max.apply(0,st.bins)/5)*5));feedSeries('ww_bars',st.bins);   /* capacity is 44, so the buffer is exactly the real bins */
  at($('p_wrate'),'tag','ALL SOURCES · TO '+hm(AT())+'Z');
  $('ww_src').innerHTML=w.src.map(s=>{const state=srcState(s);return`<hud-status data-d="ws:${esc(s.slug)}" label="${esc(s.name)}" state="${state}" meta="${s.ok?(state==='warn'?'STALE':d24(w,s)):'DOWN'}" title="${esc(s.name)}: ${esc(s.status)} · ${d24(w,s)} items/24h"></hud-status>`}).join('');
  at($('ww_rf'),'unit','/ '+w.src.length);feed('ww_rf',ok);feed('ww_r24',w.day);feed('ww_rh',w.items.length);
  /* origin: co-located desks (BBC + Guardian) share one spike; a quiet desk still shows as a stub */
  const g=$('ww_globe');if(g&&g.setPoints){const spots=new Map();
    for(const s of w.src){const dk=DESKS[s.slug];if(!dk)continue;const k=Math.round(dk[0])+','+Math.round(dk[1]),p=spots.get(k)||{lon:dk[0],lat:dk[1],n:0,names:[],st:'ok'};
      p.n+=st.per[s.slug]||0;p.names.push(s.slug.toUpperCase());const ss=srcState(s);if(ss==='crit'||(ss==='warn'&&p.st!=='crit'))p.st=ss;spots.set(k,p)}
    const pts=[...spots.values()].sort((a,b)=>b.n-a.n),max=Math.max(1,...pts.map(p=>p.n));
    g.setPoints(pts.map(p=>({lon:p.lon,lat:p.lat,value:.12+.88*Math.sqrt(p.n/max),size:.45,state:p.st,label:p.names.join('+')+' ×'+p.n})));
    if(still&&!g._aimed){g._aimed=1;g.rotateTo(pts[0].lon)}}}
function clock(){const w=W();if(!w)return;const mins=Math.round((Date.now()-AT())/6e4),live=state.wire.mode==='live',late=mins>150;
  at($('ww_link'),'state',live?'ok':late?'crit':'warn');at($('ww_link'),'meta',live?'LIVE FEEDS':late?'SNAPSHOT STALE':'SNAPSHOT');
  at($('ww_mode'),'meta','READ '+hm(AT())+'Z');feed('ww_ra',mins);feed('ww_sync',Math.max(0,60-mins));
  document.querySelectorAll('#ww_log .ago').forEach(e=>{const t=agoS(+e.dataset.p);if(e.textContent!==t)e.textContent=t})}
let key='';
function build(){const w=W();if(!w||!w.items)return;
  if(!enabled)enabled=new Set(w.src.map(s=>s.slug));
  const k=AT()+'|'+w.items.length;if(k!==key){key=k;renderTape(w);renderChips(w);renderLog(w);renderRail(w)}
  clock()}
R.wire=build;

$('ww_chips').addEventListener('click',e=>{const c=e.target.closest('.chip'),w=W();if(!c||!w)return;const id=c.dataset.id;
  enabled.has(id)?enabled.delete(id):enabled.add(id);try{localStorage.setItem('ww.chips',JSON.stringify([...enabled]))}catch(err){}
  renderChips(w);renderLog(w)});
$('ww_q').addEventListener('input',e=>{query=e.target.value;const w=W();if(w)renderLog(w)});
$('ww_q').addEventListener('keydown',e=>{if(e.key==='Escape'){e.target.value='';query='';const w=W();if(w)renderLog(w);e.target.blur()}});

/* ---------- drill-down sheets ---------- */
if(X){const S=X.S,ABOUT='This bay follows wire2.html, the World Wire front end, part for part, but without the World Wire server behind it. The same nine seed feeds are read once an hour by the deck\'s snapshot, by the server\'s own rules (up to 50 entries a feed, undated entries skipped, a link already carried by another source dropped), and shown in strict time order with no ranking. The 12-month archive search, the Claude-written Wire Brief, feed management and refresh-now all need the server and are not here.';
  const rows=(w,list)=>list.map(x=>({d:'wi:'+w.items.indexOf(x),c:[{t:X.dtm(x.p).slice(5,16),n:1},{t:x.s.toUpperCase(),cls:'halo',n:1},x.t,{t:age(Date.now()-x.p),r:1,n:1}]}));
  const WH=[['UTC'],['Src'],['Headline'],['Age',1]];
  S.wire=()=>{const w=W();if(!w)return null;const ok=w.src.filter(s=>s.ok).length,st=stats(w),vis=enabled?visible(w):w.items,f=vis.length!==w.items.length;
    return{t:'World Wire',tag:'LIVE · CHRONOLOGICAL · NO ALGORITHM',feeds:['wire'],
      h:X.kv([['On the wire',String(w.items.length)],['Read this run',String(w.total)],['Last 60 min',String(st.c60)],['Last 24 h',String(w.day)],['Feeds answering',ok+' OF '+w.src.length,ok<w.src.length?'warn':''],['Newest item',X.ago(w.items[0].p)]])+
        X.go([['Wire rate','wrate'],['Origin','worigin'],['Sources','wsrc']].concat(w.src.map(s=>[s.slug.toUpperCase(),'ws:'+s.slug])))+
        X.h3(f?'Wire log, as filtered on the deck: '+vis.length+' of '+w.items.length:'Wire log, newest first')+X.tbl(WH,rows(w,vis))+X.para(ABOUT,1),src:[]}};
  S.wi=i=>{const w=W(),x=w&&w.items[+i];if(!x)return null;const s=srcOf(w,x.s);
    return{t:x.t,tag:'WORLD WIRE · '+s.name.toUpperCase(),feeds:['wire'],
      h:X.kv([['Source',s.name,'halo'],['Published',X.dtm(x.p)],['Age',X.ago(x.p)],['Position on the wire','#'+(+i+1)+' OF '+w.items.length]])+(x.d?X.para(x.d):X.para('The feed carried no summary for this item.',1))+
        X.para('Headline and summary are the publisher\'s own, from its public feed; summaries are cut at 200 characters.',1)+X.go([['More from '+s.name,'ws:'+x.s],['Wire log','wire']]),
      src:[['Read at '+s.name,x.l]]}};
  S.ws=slug=>{const w=W();if(!w)return null;const s=srcOf(w,slug),st=srcState(s),list=w.items.filter(x=>x.s===slug),dk=DESKS[slug];
    return{t:s.name,tag:'WORLD WIRE SOURCE · '+slug.toUpperCase(),feeds:['wire'],
      h:X.kv([['Feed',s.ok?(st==='warn'?'ANSWERING · STALE':'ANSWERING'):'DOWN · '+String(s.status||'').toUpperCase(),st==='ok'?'halo':st],['Entries read',String(s.n)],['Items, last 24 h',String(d24(w,s))],['On the wire now',String(list.length)],s.newest?['Newest entry',X.ago(s.newest)]:null,dk?['News desk',Math.abs(dk[1]).toFixed(1)+'° '+(dk[1]<0?'S':'N')+' · '+Math.abs(dk[0]).toFixed(1)+'° '+(dk[0]<0?'W':'E')]:null])+
        (st==='warn'?X.para('This feed still answers but its newest entry is over two days old, so nothing from it reaches the top of a time-ordered wire.',1):'')+
        (list.length?X.h3('From this source, newest first')+X.tbl(WH,rows(w,list)):X.para('Nothing from this source is among the newest '+w.items.length+' items.',1))+X.go([['All sources','wsrc'],['Wire log','wire']]),
      src:FEEDURL[slug]?[['Feed',FEEDURL[slug]]]:[]}};
  S.wsrc=()=>{const w=W();if(!w)return null;const st=stats(w);
    return{t:'World Wire sources',tag:w.src.length+' SEED FEEDS · ITEMS / 24H',feeds:['wire'],
      h:X.tbl([['Slug'],['Source'],['State'],['Last 60 min',1],['Last 24 h',1],['Entries read',1],['Newest entry',1]],w.src.map(s=>{const ss=srcState(s);return{d:'ws:'+s.slug,c:[{t:s.slug.toUpperCase(),cls:'halo'},s.name,{t:s.ok?(ss==='warn'?'STALE':'OK'):String(s.status||'down').toUpperCase(),cls:ss==='ok'?'':ss,n:1},String(st.per[s.slug]||0),String(d24(w,s)),String(s.n),{t:s.newest?age(Date.now()-s.newest):'--',n:1}]}}))+
        X.para('Each feed is asked first as an honest feed reader and once more with a browser user-agent, because some publishers refuse one or the other. The wire2 page turns a source red after 5 straight failed polls; with one read an hour, a feed here is red as soon as a read fails.',1)+X.go([['Wire log','wire']]),src:[]}};
  S.wrate=()=>{const w=W();if(!w)return null;const st=stats(w),mx=Math.max.apply(0,st.bins);
    return{t:'Wire rate',tag:'ALL SOURCES · TO '+hm(AT())+'Z',feeds:['wire'],
      h:X.kv([['Headlines, last 60 min',String(st.c60),'halo'],['Busiest 5 minutes',String(mx)],['Last 3 h 40',String(st.bins.reduce((a,b)=>a+b,0))],['Last 24 h',String(w.day)]])+
        X.h3('Ingest, 44 five-minute bins, oldest to newest')+X.bars(st.bins,{max:Math.max(10,Math.ceil(mx/5)*5),warn:2,crit:2,l:'3H40 BEFORE THE READ',r:'READ '+hm(AT())+'Z',label:'Items per five minutes'})+
        X.para('Counted by each item\'s own publication time and measured back from the moment the feeds were read, so the chart does not drain between hourly reads.',1)+
        (w.hours?X.h3('Items per hour, 24 hours to the read')+X.bars(w.hours,{max:Math.max(10,Math.ceil(Math.max.apply(0,w.hours)/5)*5),warn:2,crit:2,l:'24H BEFORE',r:'READ',label:'Items per hour'})+X.para('Feeds list only their latest entries, so hours further back are undercounted.',1):'')+
        X.trend('wire','Items in the latest hour, by snapshot','')+X.go([['Wire log','wire'],['Origin','worigin']]),src:[]}};
  S.worigin=()=>{const w=W();if(!w)return null;const st=stats(w);
    return{t:'Origin · publisher desks',tag:'LAST 60 MIN',feeds:['wire'],
      h:X.para('Each spike on the globe is a publisher\'s news desk, as tall as that publisher\'s share of the last hour\'s headlines. It marks where the newsroom sits, not where the stories happened. BBC and Guardian are both in London and share one spike.')+
        X.tbl([['Desk'],['Source'],['Position'],['Last 60 min',1]],w.src.slice().sort((a,b)=>(st.per[b.slug]||0)-(st.per[a.slug]||0)).map(s=>{const dk=DESKS[s.slug];return{d:'ws:'+s.slug,c:[{t:s.slug.toUpperCase(),cls:'halo'},s.name,dk?Math.abs(dk[1]).toFixed(1)+'° '+(dk[1]<0?'S':'N')+' · '+Math.abs(dk[0]).toFixed(1)+'° '+(dk[0]<0?'W':'E'):'—',String(st.per[s.slug]||0)]}}))+
        X.para('The globe itself turns on drag and holds on tap, so its detail is here.',1)+X.go([['Wire rate','wrate'],['Sources','wsrc']]),src:[]}};
}
build();setInterval(clock,20000);
})();
