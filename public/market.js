/* Ghostline: Global Overwatch Demo — bay 4, the market: Crash Watch folded into the deck.
   Data: this artifact's own data store (collection "series", optional doc config/thresholds), read live through claude.use("db").
   Until the store answers, and wherever it cannot (signed-out viewers, the downloaded file), the bay draws from window.CRASH
   (crash.js), a copy the hourly refresh keeps. Threshold crossings are derived from the readings, so they need no stored log.
   Scoring is the Crash Watch page's own: 0 at the calm baseline, 50 at the warning line, 100 at the critical line;
   margin debt and the S&P 500 are scored on % decline from the trailing peak; the composite is the plain average. */
(function(){
'use strict';
let C=window.CRASH||null;const COPY=C,X=window.DRILL;
const DEFS=[
 {id:'hy_spread',code:'HY-OAS',short:'HY SPREAD',name:'High-yield credit spread',unit:'%',mode:'level',calm:3.0,warn:4.0,crit:5.0,why:'The best real-time stress gauge. Sustained moves above 4-5% mark regime change.',src:'https://fred.stlouisfed.org/series/BAMLH0A0HYM2'},
 {id:'claims',code:'IC4WSA',short:'CLAIMS 4WK',name:'Initial jobless claims, 4-wk avg',unit:'K',mode:'level',calm:210,warn:230,crit:250,why:'Layoffs starting is the classic recession-onset signal.',src:'https://www.dol.gov/ui/data.pdf'},
 {id:'unemployment',code:'U-3',short:'UNEMPLOYMENT',name:'Unemployment rate',unit:'%',mode:'level',calm:4.2,warn:4.5,crit:4.8,why:'A 0.5-pt rise from the 12-month low triggers the Sahm rule.',src:'https://www.bls.gov/news.release/empsit.nr0.htm'},
 {id:'us10y',code:'DGS10',short:'10Y YIELD',name:'10-year Treasury yield',unit:'%',mode:'level',calm:4.75,warn:5.25,crit:5.5,why:'A decisive break toward 5.5% pressures equity multiples directly.',src:'https://fred.stlouisfed.org/series/DGS10'},
 {id:'vix',code:'VIX',short:'VIX',name:'VIX',unit:'',mode:'level',calm:18,warn:25,crit:30,why:'Sustained readings above 30 mean forced de-risking is underway.',src:'https://www.cboe.com/tradable_products/vix/'},
 {id:'cape',code:'CAPE',short:'SHILLER CAPE',name:'Shiller CAPE',unit:'x',mode:'level',calm:30,warn:38,crit:42,why:'Near the dot-com peak of 44.2. Predicts long-run returns, not timing.',src:'https://www.multpl.com/shiller-pe'},
 {id:'margin_debt',code:'FINRA',short:'MARGIN DEBT',name:'FINRA margin debt',unit:'$T',mode:'drawdown',calm:0,warn:5,crit:10,why:'Scored on % decline from the trailing peak. In 2000, 2007 and 2021 the market topped 0-3 months after margin debt peaked.',src:'https://www.finra.org/finra-data/browse-catalog/margin-statistics'},
 {id:'brent',code:'BRENT',short:'BRENT CRUDE',name:'Brent crude',unit:'$/bbl',mode:'level',calm:85,warn:110,crit:125,why:'A renewed spike above the spring peak (~$112) would hit consumers and inflation together.',src:'https://www.eia.gov/dnav/pet/pet_pri_spt_s1_d.htm'},
 {id:'cpi',code:'CPI-U',short:'CPI Y/Y',name:'CPI inflation, y/y',unit:'%',mode:'level',calm:3.0,warn:4.0,crit:5.0,why:'Headline above 4% would push the Fed into more hikes into a slowing economy.',src:'https://www.bls.gov/cpi/'},
 {id:'sp500',code:'SPX',short:'S&P 500',name:'S&P 500',unit:'',mode:'drawdown',calm:0,warn:10,crit:20,why:'Scored on % decline from the trailing high. 10% is a correction, 20% a bear market.',src:'https://fred.stlouisfed.org/series/SP500'}];
const WORD={ok:'CALM',warn:'WARNING',crit:'CRITICAL',na:'NO DATA'};
const nz=(a,b)=>{const n=Number(a);return a==null||a===''||isNaN(n)?b:n};
const thr=d=>{const o=(C&&C.thr&&C.thr[d.id])||{};return{calm:nz(o.calm,d.calm),warn:nz(o.warn,d.warn),crit:nz(o.crit,d.crit)}};
const fmt=(v,u)=>v==null||isNaN(v)?'--':u==='K'?num(v):Math.abs(v)>=1000?num(v):u==='$T'?v.toFixed(3):v.toFixed(2);
const nice=x=>{if(!(x>0))return 1;const p=Math.pow(10,Math.floor(Math.log10(x))-1);return+(Math.ceil(x/p-1e-9)*p).toPrecision(6)};
function metric(d){const raw=(C&&C.series&&C.series[d.id])||[],out=[];let peak=-Infinity,pd='';
  raw.filter(p=>p&&p[0]&&isFinite(+p[1])).map(p=>({d:String(p[0]),v:+p[1]})).sort((a,b)=>a.d<b.d?-1:a.d>b.d?1:0)
    .forEach(p=>{if(p.v>peak){peak=p.v;pd=p.d}out.push({d:p.d,v:p.v,peak,pd,m:d.mode==='drawdown'?(peak>0?(peak-p.v)/peak*100:0):p.v})});return out}
function score(d,m){const t=thr(d);if(m==null)return null;const cl=x=>Math.max(0,Math.min(100,x));
  if(d.mode==='drawdown')return cl(m<=t.warn?m/t.warn*50:50+(m-t.warn)/(t.crit-t.warn)*50);
  if(m<=t.calm)return 0;if(m<=t.warn)return(m-t.calm)/(t.warn-t.calm)*50;return cl(50+(m-t.warn)/(t.crit-t.warn)*50)}
const stOf=sc=>sc==null?'na':sc>=100?'crit':sc>=50?'warn':'ok';
/* the whole model, recomputed whenever the data changes (page load from the copy, then each store snapshot) */
let M=[],have=[],comp=null,counts={ok:0,warn:0,crit:0},latest='',TREND={labels:[],vals:[]},ALERTS=[];
function compute(){
  M=DEFS.map(d=>{const ms=metric(d),last=ms[ms.length-1]||null,sc=last?score(d,last.m):null;return{d,ms,last,sc,st:stOf(sc),t:thr(d)}});
  have=M.filter(x=>x.sc!=null);comp=have.length?have.reduce((a,x)=>a+x.sc,0)/have.length:null;counts={ok:0,warn:0,crit:0};have.forEach(x=>counts[x.st]++);
  latest=M.reduce((a,x)=>x.last&&x.last.d>a?x.last.d:a,'');
  /* composite on every date any indicator reported; each indicator carries its last score forward */
  const ds={};M.forEach(x=>x.ms.forEach(p=>ds[p.d]=1));const labels=Object.keys(ds).sort(),vals=[],j=M.map(()=>0),ls=M.map(()=>null);
  labels.forEach(dt=>{let s=0,n=0;M.forEach((x,k)=>{while(j[k]<x.ms.length&&x.ms[j[k]].d<=dt){ls[k]=score(x.d,x.ms[j[k]].m);j[k]++}if(ls[k]!=null){s+=ls[k];n++}});vals.push(n?s/n:0)});TREND={labels,vals};
  /* threshold crossings: every change of state between one reading and the next, newest first */
  ALERTS=[];M.forEach(x=>{let prev=null;x.ms.forEach(p=>{const st=stOf(score(x.d,p.m));if(prev!=null&&st!==prev)ALERTS.push({id:x.d.id,from:prev,to:st,value:p.v,date:p.d});prev=st})});
  ALERTS.sort((a,b)=>a.date<b.date?1:a.date>b.date?-1:0)}
compute();
const by=id=>M.find(x=>x.d.id===id);
const cls=st=>st==='crit'?'crit':st==='warn'?'warn':'';
function trendSvg(vals,h){if(vals.length<2)return'';const W=600,H=h,x=i=>(i/(vals.length-1)*W).toFixed(1),y=v=>(H-4-Math.min(110,v)/110*(H-8)).toFixed(1),pts=vals.map((v,i)=>x(i)+','+y(v)).join(' ');
  return`<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Composite stress trend"><polygon points="0,${H} ${pts} ${W},${H}" fill="var(--hud-halo)" opacity=".14"/>
    <line x1="0" x2="${W}" y1="${y(100)}" y2="${y(100)}" stroke="var(--hud-crit)" stroke-dasharray="5 4" vector-effect="non-scaling-stroke" opacity=".8"/><line x1="0" x2="${W}" y1="${y(50)}" y2="${y(50)}" stroke="var(--hud-warn)" stroke-dasharray="5 4" vector-effect="non-scaling-stroke" opacity=".8"/>
    <polyline points="${pts}" fill="none" stroke="var(--hud-halo)" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>`}

/* ---------- the bay ---------- */
function build(){const bay=$('bay4');if(!bay)return;
  if(!C||!have.length){$('cw_tiles').innerHTML='<div class="k" style="padding:20px">No Crash Watch data in this copy.</div>';return}
  const st=stOf(comp);
  $('cw_comp').innerHTML=`<hud-dial id="cw_dial" data-d="crash" label="COMPOSITE / 100" max="100" warn="0.5" crit="1" style="--hud-mark-max:76px"></hud-dial><hud-status id="cw_stat" data-d="crash" label="${WORD[st]}" state="${st}" meta="AVG OF ${have.length}"></hud-status>`;
  $('cw_trend').innerHTML=trendSvg(TREND.vals,100)+`<span class="rl crit" style="top:${(1-100/110)*92+4}%">CRIT 100</span><span class="rl warn" style="top:${(1-50/110)*92+4}%">WARN 50</span><div class="ax"><span>${esc(TREND.labels[0])}</span><span>${TREND.labels.length} READING DATES</span><span>${esc(TREND.labels[TREND.labels.length-1])}</span></div>`;
  $('p_cwtrend').setAttribute('tag','NOW '+Math.round(comp)+' · PEAK '+Math.round(Math.max.apply(0,TREND.vals)));
  const n=have.length;
  $('cw_counts').innerHTML=`<hud-meter id="cw_mc" data-d="crash" label="CRITICAL" unit="/ ${n}" max="${n}" warn="0.0001" crit="0.0001"></hud-meter><hud-meter id="cw_mw" data-d="crash" label="WARNING" unit="/ ${n}" max="${n}" warn="0.0001" crit="2"></hud-meter><hud-meter id="cw_mo" data-d="crash" label="CALM" unit="/ ${n}" max="${n}" warn="2" crit="2"></hud-meter>`;
  $('cw_tiles').innerHTML=M.map(x=>{const d=x.d,dd=d.mode==='drawdown';if(!x.last)return`<hud-panel class="tile" label="${esc(d.short)}" tag="${esc(d.code)}" data-st="na" data-d="ind:${d.id}"><div class="k">No readings</div></hud-panel>`;
    const plot=x.ms.map(p=>dd?p.m:p.v),top=nice(Math.max(x.t.crit,Math.max.apply(0,plot))*1.15),pk=Math.max.apply(0,x.ms.map(p=>Math.abs(p.v))),rMax=pk*1.5<=100?100:Math.max(1000,Math.pow(10,Math.ceil(Math.log10(pk*1.5))));
    return`<hud-panel class="tile" label="${esc(d.short)}" tag="${esc(d.code)}" data-st="${x.st}" data-d="ind:${d.id}">
      <hud-status label="${WORD[x.st]}" state="${x.st}" meta="SCORE ${Math.round(x.sc)}"></hud-status>
      <hud-readout id="cwr_${d.id}" label="NOW" unit="${esc(d.unit)}" max="${rMax}" warn="2" crit="2"></hud-readout>
      <hud-sparkline id="cws_${d.id}" label="${dd?'OFF PEAK':'LEVEL'}" unit="${dd?'%':esc(d.unit)}" max="${top}" capacity="${Math.max(2,plot.length)}" warn="${x.t.warn/top}" crit="${x.t.crit/top}" style="--hud-mark-max:56px"></hud-sparkline>
      <div class="k th">${dd?'WARN '+x.t.warn+'% OFF PEAK · CRIT '+x.t.crit+'%':'WARN ≥ '+x.t.warn+' · CRIT ≥ '+x.t.crit}</div>
      <div class="k th">AS OF ${esc(x.last.d)}${dd?' · '+x.last.m.toFixed(1)+'% OFF':''}</div></hud-panel>`}).join('');
  feed('cw_dial',comp);feed('cw_mc',counts.crit);feed('cw_mw',counts.warn);feed('cw_mo',counts.ok);
  M.forEach(x=>{if(!x.last)return;const dd=x.d.mode==='drawdown',r=$('cwr_'+x.d.id),plot=x.ms.map(p=>dd?p.m:p.v);
    if(r&&r.push){const prev=x.ms[x.ms.length-2]||x.last;r.push(prev.v/r.max);r.push(x.last.v/r.max);r._fed=1}   /* previous then latest: the delta is the last move */
    feedSeries('cws_'+x.d.id,plot.length>1?plot:[plot[0],plot[0]])});
  const f=$('foot'),note=f&&f.querySelector('.note');
  if(f&&!$('f_crash')){const chip=document.createElement('hud-status');chip.id='f_crash';chip.dataset.d='crash';chip.setAttribute('label','CRASH STORE');chip.setAttribute('state','warn');chip.setAttribute('meta','--');f.insertBefore(chip,note||null)}
  stamp()}
function stamp(){const e=$('f_crash');if(!e||!C)return;
  const lag=latest?Date.now()-Date.parse(latest+'T00:00:00Z'):0,stale=lag>6*864e5,oldCopy=!C.live&&Date.now()-C.at>4*864e5;   /* readings arrive each weekday: 6 days without one means the refresh task has stopped */
  e.setAttribute('state',stale||oldCopy?'crit':C.live?'ok':'warn');e.setAttribute('meta',C.live?'LIVE':'COPY '+age(Date.now()-C.at));
  const t=$('p_cwcomp');if(t)t.setAttribute('tag',stale?'READINGS STALE':oldCopy?'COPY STALE':'TO '+latest.slice(5)+(C.live?' · LIVE':''))}

/* ---------- live store: redraw the moment a reading lands ---------- */
function live(){if(!(window.claude&&window.claude.use))return;
  Promise.resolve(window.claude.use('db')).then(db=>{if(!db)return;let ser=null,thrDoc=null;
    const apply=()=>{if(!ser||!Object.keys(ser).length)return;   /* an empty store never blanks the bay: the copy stays up */
      C={at:Date.now(),live:true,series:Object.assign({},(COPY&&COPY.series)||{},ser),thr:thrDoc};compute();build();try{renderLog()}catch(e){}};
    db.collection('series').onSnapshot(snap=>{const s={};snap.docs.forEach(doc=>{if(!doc.exists||!DEFS.some(d=>d.id===doc.id))return;const p=(doc.data()||{}).points;
        if(Array.isArray(p)&&p.length)s[doc.id]=p.filter(q=>q&&q.d&&isFinite(Number(q.v))).map(q=>[String(q.d),Number(q.v)])});ser=s;apply()},()=>{});
    db.doc('config/thresholds').onSnapshot(doc=>{thrDoc=doc.exists?(doc.data()||null):null;apply()},()=>{})},()=>{})}

/* threshold crossings join the deck's merged event stream */
window.crashEvents=()=>ALERTS.slice(0,12).map(a=>{const x=by(a.id);if(!x)return null;
  return{t:Date.parse(a.date+'T00:00:00Z'),day:1,lv:a.to==='ok'?null:a.to,tx:'MARKET  '+x.d.name+' → '+WORD[a.to]+(a.value!=null?' at '+fmt(a.value,x.d.unit)+x.d.unit:''),d:'ind:'+a.id}}).filter(Boolean);

/* ---------- drill-down sheets ---------- */
if(X){const S=X.S,note='The Ghostline server fetches these readings from FRED, multpl and FINRA every few hours and keeps them in crash.js. Nothing here is investment advice.';
  const boardRows=()=>M.slice().sort((a,b)=>(b.sc==null?-1:b.sc)-(a.sc==null?-1:a.sc)).map(x=>({d:'ind:'+x.d.id,c:[{t:x.d.short,cls:'halo',n:1},x.last?fmt(x.last.v,x.d.unit)+(x.d.unit?' '+x.d.unit:''):'--',x.last&&x.d.mode==='drawdown'?x.last.m.toFixed(1)+'% off peak':'',{t:x.last?x.last.d:'',n:1},{t:x.sc==null?'--':String(Math.round(x.sc)),cls:cls(x.st)},{t:WORD[x.st],cls:cls(x.st),n:1}]}));
  S.crash=()=>{if(!C||comp==null)return null;const st=stOf(comp),al=ALERTS.slice(0,25);
    return{t:'Crash Watch · composite '+Math.round(comp)+' / 100',tag:'U.S. EQUITY STRESS · '+have.length+' INDICATORS',feeds:[],
      h:X.kv([['Composite',X.num1(comp)+' / 100',cls(st)||'halo'],['State',WORD[st],cls(st)],['Critical',String(counts.crit),counts.crit?'crit':''],['Warning',String(counts.warn),counts.warn?'warn':''],['Calm',String(counts.ok)],['Latest reading',latest],['Data',C.live?'LIVE FROM THE STORE':'COPY · '+age(Date.now()-C.at)+' OLD',C.live?'halo':'']])+
        X.para('Each indicator scores 0 at its calm baseline, 50 at its warning line and 100 at its critical line. The composite is the plain average, so 50 means every indicator is at its warning line.',1)+
        X.h3('Composite on every reading date')+`<div class="ch">${trendSvg(TREND.vals,120)}<div class="ax"><span>${esc(TREND.labels[0])}</span><span>DASHED: WARN 50 · CRIT 100</span><span>${esc(TREND.labels[TREND.labels.length-1])}</span></div></div>`+
        X.para(TREND.labels.length+' reading dates, evenly spaced. Each indicator carries its last score forward between its own readings.',1)+
        X.h3('Score board, most stressed first')+X.tbl([['Indicator'],['Latest'],[''],['As of'],['Score',1],['State']],boardRows())+
        X.h3('Threshold crossings, newest first')+(al.length?X.tbl([['Reading date'],['Indicator'],['Crossed'],['At',1]],al.map(a=>{const x=by(a.id);return{d:'ind:'+a.id,c:[{t:a.date,n:1},x?x.d.name:a.id,{t:WORD[a.from]+' → '+WORD[a.to],cls:cls(a.to),n:1},x&&a.value!=null?fmt(a.value,x.d.unit)+x.d.unit:'']}})):X.para('None in the readings held.',1))+X.para('Crossings are worked out from the readings: each change of state between one reading and the next.',1)+
        X.para(note+' Adding a reading by hand, editing thresholds and browser alerts stay on the Crash Watch page itself.',1),
      src:[['FRED (Federal Reserve Bank of St. Louis)','https://fred.stlouisfed.org/']]}};
  S.ind=id=>{const x=by(id);if(!x||!x.last)return null;const d=x.d,dd=d.mode==='drawdown',u=d.unit?' '+d.unit:'',prev=x.ms[x.ms.length-2],plot=x.ms.map(p=>dd?p.m:p.v),ch=prev?x.last.v-prev.v:null;
    return{t:d.name,tag:'CRASH WATCH · '+d.code,feeds:[],
      h:X.kv([['Latest',fmt(x.last.v,d.unit)+u,'halo'],['As of',x.last.d],['State',WORD[x.st],cls(x.st)],['Stress score',Math.round(x.sc)+' / 100',cls(x.st)],prev?['Change from '+prev.d,(ch>0?'+':'')+fmt(ch,d.unit)+u]:null,
          dd?['Off trailing peak',x.last.m.toFixed(2)+'%',cls(x.st)]:null,dd?['Peak',fmt(x.last.peak,d.unit)+u+' · '+x.last.pd]:null])+X.para(d.why)+
        X.h3('Scoring lines')+X.kv(dd?[['Warning at',x.t.warn+'% OFF PEAK','warn'],['Critical at',x.t.crit+'% OFF PEAK','crit']]:[['Calm at or below',x.t.calm+u],['Warning at',x.t.warn+u,'warn'],['Critical at',x.t.crit+u,'crit'],['Room to warning',x.last.v<x.t.warn?fmt(x.t.warn-x.last.v,d.unit)+u:'PAST IT',x.last.v<x.t.warn?'':'warn']])+
        X.h3(dd?'% off trailing peak, by reading':'Level, by reading')+X.line(plot,{dp:2,l:x.ms[0].d,r:x.last.d,unit:dd?'%':d.unit,label:d.name})+X.para(x.ms.length+' readings, evenly spaced; gaps between dates are not to scale.',1)+
        X.h3('Readings, newest first')+X.tbl([['Date'],['Value',1],dd?['Off peak',1]:['',1],['Score',1]],x.ms.slice(-20).reverse().map(p=>{const sc=score(d,p.m);return{c:[{t:p.d,n:1},fmt(p.v,d.unit)+u,dd?p.m.toFixed(1)+'%':'',{t:String(Math.round(sc)),cls:cls(stOf(sc))}]}}))+
        X.go([['Crash Watch board','crash']])+X.para(note,1),
      src:[['Primary source',d.src]]}};
}
build();try{renderLog()}catch(e){}
setInterval(stamp,30000);live();
})();
