/* Ghostline: Global Overwatch — conflict globe.
   Data: SNAP.data.conflict, built by refresh.js from GDELT 2.0 event exports for the latest 24 hours, kept to armed
   actors and heavy-weapons events, one spot per place that at least two different articles report.
   The globe is the kit's <hud-globe>. Drag turns it and a tap on empty sphere holds it, as on the hacker globe;
   a tap on a spike opens that place's sheet. Hit-testing repeats the kit's own projection, in the globe's CSS pixels. */
(function(){
'use strict';
const X=window.DRILL,G=$('cglobe');if(!G)return;
const KL={CLASH:['ARMED CLASH','warn'],AIR:['AIR / DRONE STRIKE','crit'],ARTY:['ARTILLERY','crit'],BOMB:['BOMBING','crit'],MASS:['MASS VIOLENCE','crit'],CEASEFIRE:['CEASEFIRE BREACH','crit'],ASSASSIN:['ASSASSINATION','warn'],ASSAULT:['ASSAULT','']};
const CAMEO={180:'Unconventional violence',181:'Abduction or hostage-taking',182:'Physical assault',1821:'Sexual assault',1822:'Torture',1823:'Killing by physical assault',183:'Bombing',1831:'Suicide bombing',1832:'Vehicle bombing',1833:'Roadside bombing',1834:'Location bombing',184:'Use as human shield',185:'Assassination attempt',186:'Assassination',190:'Conventional military force',191:'Blockade or movement restriction',192:'Occupation of territory',193:'Small arms and light weapons',194:'Artillery and tanks',195:'Aerial weapons (air or drone strikes)',196:'Ceasefire violation',200:'Unconventional mass violence',201:'Mass expulsion',202:'Mass killing',203:'Ethnic cleansing',204:'Weapons of mass destruction'};
const NOTE='GDELT reads world news in many languages and codes each reported action automatically. Coding misfires (a "fight" in a sports report, a place named in passing), so this layer keeps only assaults, fights and mass violence that involve an armed actor or a heavy-weapons code, and shows a place only once two different articles report it. A spot means "reported in the news here", not a verified incident or a casualty count. Places coded only to a country sit at that country\'s centre.';
const short=n=>String(n||'').split(',')[0].trim();
const where=s=>{const p=String(s.name||'').split(',').map(x=>x.trim()).filter(Boolean);return p.length>1?p[p.length-1]:''};
const sev=s=>s.heavy&&s.a>=4||s.a>=12?'crit':s.a>=4||s.heavy?'warn':'ok';
const main=s=>{const e=Object.entries(s.k||{}).sort((a,b)=>b[1]-a[1])[0];return e?(KL[e[0]]||[e[0]])[0]:'—'};
const link=(t,u)=>/^https?:\/\/[^\s"'<>]+$/.test(String(u||''))?`<a class="ext" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(t)} ↗</a>`:esc(t);
const C=()=>D('conflict');
const spot=id=>{const c=C();return c&&c.spots.find(s=>s.id===id)};
let aimed=false;

/* ---------- panel ---------- */
R.conflict=function(){const c=C();if(!c||!c.spots||!c.spots.length){$('c_sum').textContent='NO SIGNAL';return}
  const s=c.spots,mx=s[0].a||1;
  $('p_conf').setAttribute('tag','GDELT · '+s.length+' HOTSPOTS · 24H · TAP A SPIKE');
  $('c_top').innerHTML=s.slice(0,5).map(x=>`<div class="cr" data-d="cspot:${esc(x.id)}"><i class="${sev(x)==='crit'?'crit':sev(x)==='warn'?'warn':'halo'}">■</i><span>${esc(short(x.name).slice(0,16))}</span><b>${num(x.a)}</b></div>`).join('');
  $("c_sum").innerHTML=`<span class="num">${num(c.articles)}</span><span class="k"> REPORTS · ${num(c.countries)} COUNTRIES · 24H</span>`;
  if(G.setPoints)G.setPoints(s.map(x=>({lon:x.lon,lat:x.lat,value:Math.sqrt(x.a/mx),size:Math.min(1,x.n/40),label:short(x.name).toUpperCase().slice(0,14),state:sev(x)})));
  if(!aimed&&(still||!G.spin)){aimed=true;G.rotateTo(s[0].lon)}};

/* ---------- tap a spike ---------- */
let px=null;
function hit(cx,cy){const c=C();if(!c||!G.clientWidth)return null;
  const box=G.getBoundingClientRect(),sc=G.offsetWidth?box.width/G.offsetWidth:1,x=(cx-box.left)/sc,y=(cy-box.top)/sc;
  const w=G.clientWidth,h=G.clientHeight,num0=(a,d)=>{const v=parseFloat(G.getAttribute(a));return isFinite(v)?v:d};
  const fx=num0('cx',.5),fy=num0('cy',.5),Rc=Math.min(1,Math.max(.05,num0('r',.33)))*Math.min(w,h),CX=fx*w,CY=fy*h;
  const RAD=Math.PI/180,cl=Math.cos(G.lon*RAD),sl=Math.sin(G.lon*RAD),cT=Math.cos(G.tilt*RAD),sT=Math.sin(G.tilt*RAD),mx=c.spots[0].a||1;
  let best=null,bd=Math.max(9,12/sc);   /* about a fingertip, whatever the deck's scale */
  c.spots.forEach(s=>{const l=s.lon*RAD,p=s.lat*RAD,cp=Math.cos(p),q=[cp*Math.sin(l),cp*Math.cos(l),Math.sin(p)];
    const xx=q[0]*cl-q[1]*sl,dd=q[1]*cl+q[0]*sl,Z=sT*q[2]+cT*dd;if(Z<=0)return;
    [0,.05+.4*Math.sqrt(s.a/mx)].forEach(lift=>{const k=Rc*(1+lift),sx=CX+xx*k,sy=CY-(cT*q[2]-sT*dd)*k,d=Math.hypot(sx-x,sy-y);if(d<bd){bd=d;best=s}})});
  return best}
G.addEventListener('pointerdown',e=>{px=[e.clientX,e.clientY]});
G.addEventListener('pointermove',e=>{if(e.buttons)return;G.style.cursor=hit(e.clientX,e.clientY)?'pointer':''});
G.addEventListener('rotate',e=>{if(!e.detail||e.detail.source!=='tap'||!px)return;const s=hit(px[0],px[1]);if(!s)return;
  G.toggle();   /* the kit already held or released the spin on this tap; a tap on a spike is a selection, so undo that */
  if(X&&X.open)X.open('cspot:'+s.id,G,px)});

/* ---------- event stream ---------- */
window.conflictEvents=()=>{const c=C();if(!c)return[];return c.spots.slice(0,5).map(s=>({t:s.last,lv:sev(s)==='crit'?'crit':'warn',tx:'CONFLICT  '+short(s.name)+(where(s)&&where(s)!==short(s.name)?', '+where(s):'')+' · '+s.a+' reports · '+main(s),d:'cspot:'+s.id}))};

/* ---------- sheets ---------- */
if(X){const S=X.S;
  S.conflict=()=>{const c=C();if(!c)return null;const k=Object.entries(c.kinds||{}).sort((a,b)=>b[1]-a[1]);
    return{t:'Global Conflict',tag:'GDELT · LAST 24 HOURS',feeds:['conflict'],
      h:X.kv([['Hotspots',num(c.spots.length)],['Countries',num(c.countries)],['Distinct articles',num(c.articles)],['Coded events',num(c.events)],['Window ends',X.dtm(c.end)],['15-minute files read',c.files+' / '+c.expected,c.files<c.expected*.9?'warn':'']])+
        X.para(NOTE,1)+X.trend('cspots','Hotspots, by snapshot','')+
        X.h3('Event types')+X.tbl([['Type'],['Coded events',1],['Share',1]],k.map(([n,v])=>({c:[{t:(KL[n]||[n])[0],cls:(KL[n]||[])[1]||'',n:1},num(v),Math.round(v/(c.events||1)*100)+'%']})))+
        X.h3('Hotspots (spikes on the globe)')+X.tbl([['#',1],['Place'],['Located to'],['Main type'],['Reports',1],['Events',1]],c.spots.map((s,i)=>({d:'cspot:'+s.id,c:[String(i+1),{t:s.name,cls:sev(s)==='crit'?'crit':sev(s)==='warn'?'warn':''},s.prec.toUpperCase(),{t:main(s),n:1},num(s.a),num(s.n)]}))),
      src:[['GDELT Project','https://www.gdeltproject.org/'],['CAMEO event codes','https://www.gdeltproject.org/data.html#documentation']]}};
  S.cspot=id=>{const s=spot(id),c=C();if(!s)return null;const rank=c.spots.indexOf(s)+1,mxh=Math.max(1,...s.h);
    const kinds=Object.entries(s.k).sort((a,b)=>b[1]-a[1]);
    return{t:s.name,tag:'CONFLICT · #'+rank+' OF '+c.spots.length+' · '+sev(s).replace('ok','LOW').toUpperCase(),feeds:['conflict'],
      h:X.kv([['Distinct articles',num(s.a),sev(s)==='crit'?'crit':sev(s)==='warn'?'warn':''],['Coded events',num(s.n)],['Mentions',num(s.m)],['Main type',main(s)],['First report',X.ago(s.first)],['Latest report',X.ago(s.last)],['Position',(Math.abs(s.lat).toFixed(2)+'° '+(s.lat<0?'S':'N')+' · '+Math.abs(s.lon).toFixed(2)+'° '+(s.lon<0?'W':'E'))],['Located to',s.prec==='country'?'COUNTRY (centre point)':s.prec.toUpperCase()]])+
        X.h3('Reports per hour, last 24 hours')+X.bars(s.h,{max:mxh,warn:2,crit:2,l:'24H AGO',mid:'PEAK '+mxh+' / H',r:'NOW',label:'Coded events per hour'})+
        X.h3('What was reported')+X.tbl([['Type'],['Events',1]],kinds.map(([n,v])=>({c:[{t:(KL[n]||[n])[0],cls:(KL[n]||[])[1]||'',n:1},num(v)]})))+
        X.tbl([['CAMEO code'],['Meaning'],['Events',1]],s.codes.map(([k,v])=>({c:[{t:k,cls:'halo'},CAMEO[k]||'—',num(v)]})))+
        (s.actors.length?X.h3('Actors named')+X.para(s.actors.map(a=>a[0]+' ('+a[1]+')').join(' · ')):'')+
        X.h3('Coverage')+`<div class="clinks">${s.links.map(l=>`<div>${link(l.t||l.h||'Article',l.u)}<span>${esc(l.h)} · ${esc(X.ago(l.at))}</span></div>`).join('')}</div>`+
        X.para('Titles are rebuilt from each link\'s address; open a link for the story itself. '+NOTE,1)+X.go([['All hotspots','conflict']]),
      src:[['GDELT Project','https://www.gdeltproject.org/']]}};
}
try{R.conflict()}catch(e){console.warn('conflict',e)}
})();
