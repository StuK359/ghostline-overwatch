/* Ghostline: Global Overwatch Demo — drill-down sheets.
   Any element carrying data-d="type" or data-d="type:key" opens a detail sheet built from the same feed state the deck
   draws from (state / D() in index.html). Nothing here fetches: a sheet shows what the feed already delivered, plus
   links out to the source. Fields the snapshot does not carry are simply left out. */
(function(){
'use strict';
const HIST=(window.SNAP&&window.SNAP.hist)||{};
const dtm=t=>t&&isFinite(t)?new Date(t).toISOString().slice(0,16).replace('T',' ')+' UTC':'--';
const ago=t=>t&&isFinite(t)?age(Date.now()-t)+' AGO':'--';
const ll=(lat,lon)=>Math.abs(lat).toFixed(2)+'° '+(lat<0?'S':'N')+' · '+Math.abs(lon).toFixed(2)+'° '+(lon<0?'W':'E');
const up=s=>String(s==null?'':s).toUpperCase();
const has=v=>v!=null&&v!==''&&!(typeof v==='number'&&isNaN(v));

/* ---------- building blocks (every string that came from a feed goes through esc) ---------- */
const kv=a=>'<div class="kv">'+a.filter(x=>x&&has(x[1])).map(x=>`<div><span>${esc(x[0])}</span><b class="${x[2]||''}">${esc(x[1])}</b></div>`).join('')+'</div>';
const h3=t=>`<h3>${esc(t)}</h3>`;
const para=(t,m)=>has(t)?`<p${m?' class="m"':''}>${esc(t)}</p>`:'';
const ext=(label,url)=>/^https:\/\/[^\s"'<>]+$/.test(String(url||''))?`<a class="ext" href="${esc(url)}" target="_blank" rel="noopener">${esc(label)} ↗</a>`:'';
const go=a=>'<div class="go">'+a.filter(Boolean).map(x=>`<span data-d="${esc(x[1])}">${esc(x[0])} ▸</span>`).join('')+'</div>';
/* rows: {d:'type:key' or null, c:[cell,...]}; a cell is a string (escaped here) or {h:html, r:1 right-aligned, n:1 nowrap, cls} */
function tbl(heads,rows){if(!rows.length)return para('Nothing to list.',1);
  const cell=(c,i)=>{const o=c!=null&&typeof c==='object'?c:{t:c},al=(heads[i]&&heads[i][1])||o.r;return`<td class="${al?'r ':''}${o.n?'n ':''}${o.cls||''}">${o.h!=null?o.h:esc(o.t==null?'':o.t)}</td>`};
  return'<table><thead><tr>'+heads.map(h=>`<th class="${h[1]?'r':''}">${esc(h[0])}</th>`).join('')+'</tr></thead><tbody>'+
    rows.map(r=>`<tr${r.d?` data-d="${esc(r.d)}"`:''}>${r.c.map(cell).join('')}</tr>`).join('')+'</tbody></table>'}
function line(vals,o){o=o||{};vals=(vals||[]).filter(v=>v!=null&&isFinite(v));if(vals.length<2)return'';
  const mn=Math.min.apply(0,vals),mx=Math.max.apply(0,vals),pad=(mx-mn)*.12||Math.abs(mx)*.05||1,lo=o.lo!=null?o.lo:mn-pad,hi=o.hi!=null?o.hi:mx+pad,W=600,H=120;
  const x=i=>(i/(vals.length-1)*W).toFixed(1),y=v=>(H-(v-lo)/(hi-lo)*H).toFixed(1),pts=vals.map((v,i)=>x(i)+','+y(v)).join(' ');
  const mean=vals.reduce((a,b)=>a+b,0)/vals.length,dp=o.dp||0;
  return`<div class="ch"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(o.label||'trend')}"><polygon points="0,${H} ${pts} ${W},${H}" fill="var(--hud-halo)" opacity=".12"/><polyline points="${pts}" fill="none" stroke="var(--hud-halo)" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>
    <div class="ax"><span>${esc(o.l||'')}</span><span>MIN ${num(mn,dp)} · MEAN ${num(mean,dp)} · MAX ${num(mx,dp)}${o.unit?' '+esc(o.unit):''}</span><span>${esc(o.r||'NOW')}</span></div></div>`}
function bars(vals,o){if(!vals||!vals.length)return'';
  return`<div class="ch"><div class="bars" role="img" aria-label="${esc(o.label||'bars')}">`+vals.map(v=>{const f=clamp(v/o.max);return`<i class="${f>=o.crit?'crit':f>=o.warn?'warn':''}" style="height:${Math.max(2,Math.round(f*100))}%"></i>`}).join('')+
    `</div><div class="ax"><span>${esc(o.l||'')}</span><span>${esc(o.mid||'')}</span><span>${esc(o.r||'NOW')}</span></div></div>`}
/* trend from the hourly snapshot history; says so plainly while it is still too short to draw */
function trend(key,title,unit,dp){const a=HIST[key]||[];
  if(a.length<3)return h3(title)+para('Trend not drawn yet: it is built from the hourly snapshots and has '+a.length+' point'+(a.length===1?'':'s')+' so far. It needs 3.',1);
  return h3(title)+line(a.map(p=>p[1]),{l:age(Date.now()-a[0][0])+' AGO',r:'LAST SNAPSHOT',unit,dp,label:title})+para(a.length+' hourly snapshot readings.',1)}

/* ---------- lookups ---------- */
const quakes=()=>D('quakes')||[],eonet=()=>D('eonet')||[];
const findQ=k=>quakes().find(q=>qkey(q)===k),findE=k=>eonet().find(e=>ekey(e)===k);
const magCls=m=>m>=6?'crit':m>=5?'warn':'';
const qRow=q=>({d:'quake:'+qkey(q),c:[{t:'M'+q.m.toFixed(1),cls:magCls(q.m),n:1},q.place,{t:num(q.depth)+' KM',r:1,n:1},{t:hhmm(q.t)+'Z',n:1},{t:age(Date.now()-q.t),r:1,n:1}]});
const QH=[['Mag'],['Where'],['Depth',1],['Time'],['Age',1]];
const eRow=e=>({d:'eo:'+ekey(e),c:[{t:cat(e.cat),n:1,cls:e.cat==='wildfires'?'warn':''},e.title,{t:has(e.mag)?num(e.mag)+' '+(e.mu||''):'',r:1,n:1},{t:age(Date.now()-e.t),r:1,n:1}]});
const EH=[['Type'],['Event'],['Size',1],['Last fix',1]];
const IND={none:['OPERATIONAL',''],minor:['DEGRADED','warn'],major:['MAJOR OUTAGE','crit'],critical:['CRITICAL OUTAGE','crit'],maintenance:['MAINTENANCE','warn']};
const PORTS={21:'FTP',22:'SSH',23:'Telnet',25:'SMTP',53:'DNS',80:'HTTP',81:'HTTP (alternate)',110:'POP3',123:'NTP',135:'Microsoft RPC',139:'NetBIOS',143:'IMAP',161:'SNMP',443:'HTTPS',445:'SMB',1433:'Microsoft SQL Server',1900:'SSDP',2222:'SSH (alternate)',2323:'Telnet (alternate)',2375:'Docker API',3306:'MySQL',3389:'Remote Desktop',5060:'SIP',5432:'PostgreSQL',5555:'Android Debug Bridge',5900:'VNC',6379:'Redis',7547:'TR-069 router management',8080:'HTTP (alternate)',8443:'HTTPS (alternate)',8728:'MikroTik RouterOS API',8888:'HTTP (alternate)',9200:'Elasticsearch',11211:'memcached',27017:'MongoDB'};
const AREAS={AL:'Alabama',AK:'Alaska',AZ:'Arizona',AR:'Arkansas',CA:'California',CO:'Colorado',CT:'Connecticut',DE:'Delaware',DC:'District of Columbia',FL:'Florida',GA:'Georgia',HI:'Hawaii',ID:'Idaho',IL:'Illinois',IN:'Indiana',IA:'Iowa',KS:'Kansas',KY:'Kentucky',LA:'Louisiana',ME:'Maine',MD:'Maryland',MA:'Massachusetts',MI:'Michigan',MN:'Minnesota',MS:'Mississippi',MO:'Missouri',MT:'Montana',NE:'Nebraska',NV:'Nevada',NH:'New Hampshire',NJ:'New Jersey',NM:'New Mexico',NY:'New York',NC:'North Carolina',ND:'North Dakota',OH:'Ohio',OK:'Oklahoma',OR:'Oregon',PA:'Pennsylvania',RI:'Rhode Island',SC:'South Carolina',SD:'South Dakota',TN:'Tennessee',TX:'Texas',UT:'Utah',VT:'Vermont',VA:'Virginia',WA:'Washington',WV:'West Virginia',WI:'Wisconsin',WY:'Wyoming',
  PR:'Puerto Rico',VI:'US Virgin Islands',GU:'Guam',AS:'American Samoa',MP:'Northern Mariana Islands',FM:'Micronesia',MH:'Marshall Islands',PW:'Palau',
  AM:'Atlantic waters, North Carolina to Florida + Caribbean',AN:'Atlantic waters, Maine to North Carolina',GM:'Gulf waters',LC:'Lake St. Clair',LE:'Lake Erie',LH:'Lake Huron',LM:'Lake Michigan',LO:'Lake Ontario',LS:'Lake Superior',PH:'Central Pacific waters incl. Hawaii',PK:'North Pacific waters incl. Alaska',PM:'Western Pacific waters incl. Marianas',PS:'South Pacific waters incl. American Samoa',PZ:'Pacific waters off the US West Coast',SL:'St. Lawrence River'};
const MARINE={AM:1,AN:1,GM:1,LC:1,LE:1,LH:1,LM:1,LO:1,LS:1,PH:1,PK:1,PM:1,PS:1,PZ:1,SL:1};
const REGIONS={AL:'Alaska',AT:'Atlantic',GL:'Great Lakes',GM:'Gulf',PA:'Pacific',PI:'Pacific Islands'};
const SCALE={R:{name:'Radio blackout',drive:'X-ray flares',lv:['R1 Minor · M1 flare','R2 Moderate · M5 flare','R3 Strong · X1 flare','R4 Severe · X10 flare','R5 Extreme · X20 flare'],
    what:'Solar flares flood the sunlit side of Earth with X-rays, which degrade or black out HF radio and low-frequency navigation there. The level follows the peak X-ray flux of the flare.'},
  S:{name:'Solar radiation storm',drive:'energetic protons',lv:['S1 Minor · 10 pfu','S2 Moderate · 100 pfu','S3 Strong · 1,000 pfu','S4 Severe · 10,000 pfu','S5 Extreme · 100,000 pfu'],
    what:'Protons accelerated by solar eruptions reach Earth and raise radiation at high altitude and latitude, affecting satellites, polar flights and polar HF radio. The level follows the flux of protons at 10 MeV and above.'},
  G:{name:'Geomagnetic storm',drive:'solar wind disturbances',lv:['G1 Minor · Kp 5','G2 Moderate · Kp 6','G3 Strong · Kp 7','G4 Severe · Kp 8','G5 Extreme · Kp 9'],
    what:'Disturbances in the solar wind shake Earth\'s magnetic field, which can induce currents in power grids, disturb satellite operations and push aurora toward lower latitudes. The level follows the planetary Kp index.'}};
const INFO={green:'Everything is normal. No significant new threat is known.',yellow:'A significant new threat is being tracked. Its impact is either unknown or expected to be minor to the infrastructure.',orange:'A major disruption in connectivity is imminent or in progress.',red:'Loss of connectivity across a large part of the internet.'};
const feedOf=id=>FEEDS.find(f=>f.id===id);
const feedUrl=f=>{try{const u=typeof f.url==='function'?f.url():f.url;return u?String(u).replace(/api_key=[^&]+/,'api_key=…'):''}catch(e){return''}};
const MODE={live:'LIVE',snap:'SNAPSHOT',stale:'LOST',down:'NO SIGNAL'};

/* ---------- the sheets: each returns {t:title, tag, h:html, feeds:[ids], src:[[label,url]]} or null ---------- */
const S={};

S.quake=k=>{const q=findQ(k);if(!q)return null;const near=quakes().filter(x=>x!==q&&Math.abs(x.lat-q.lat)<3&&Math.abs(x.lon-q.lon)<3).slice(0,8);
  return{t:'M'+q.m.toFixed(1)+' · '+q.place,tag:'USGS SEISMIC EVENT',feeds:['quakes'],
    h:kv([['Magnitude',q.m.toFixed(1)+(q.mt?' '+q.mt:''),magCls(q.m)],['Origin time',dtm(q.t)],['Age',ago(q.t)],['Depth',num(q.depth,1)+' KM'],['Epicentre',ll(q.lat,q.lon)],
      has(q.type)&&q.type!=='earthquake'?['Event type',up(q.type)]:null,has(q.sig)?['USGS significance',num(q.sig)+' / 1000+']:null,q.felt?['Felt reports',num(q.felt)]:null,
      q.alert?['PAGER alert',up(q.alert),q.alert==='red'?'crit':q.alert==='orange'||q.alert==='yellow'?'warn':'']:null,q.tsu?['Tsunami flag','SET','warn']:null])+
    (q.tsu?para('The tsunami flag means the event is in an oceanic region and has a tsunami information page. It does not mean a tsunami occurred.',1):'')+
    (has(q.sig)?para('Significance is a USGS number that combines magnitude, felt reports and estimated impact. Larger is more significant.',1):'')+
    (near.length?h3('Other events within about 3° in the last day')+tbl(QH,near.map(qRow)):'')+go([['All quakes','quakes'],['Global event surface','map']]),
    src:/^[a-z0-9]+$/i.test(q.id||'')?[['USGS event page','https://earthquake.usgs.gov/earthquakes/eventpage/'+q.id]]:[]}};
S.quakes=k=>{const q=quakes();if(!q.length)return null;const byMag=k==='mag',list=q.slice().sort((a,b)=>byMag?b.m-a.m||b.t-a.t:b.t-a.t),mx=q.reduce((a,b)=>b.m>a?b.m:a,0),bins=[0,0,0,0];
  q.forEach(x=>bins[x.m>=6?3:x.m>=5?2:x.m>=4?1:0]++);
  return{t:'Seismic wire',tag:q.length+' EVENTS · PAST DAY · M2.5+',feeds:['quakes'],
    h:kv([['Events',num(q.length)],['Strongest','M'+mx.toFixed(1),magCls(mx)],['M2.5–3.9',num(bins[0])],['M4.0–4.9',num(bins[1])],['M5.0–5.9',num(bins[2]),bins[2]?'warn':''],['M6.0+',num(bins[3]),bins[3]?'crit':'']])+
    h3('Magnitudes, oldest to newest')+line(q.slice().reverse().map(x=>x.m),{dp:1,lo:2,l:age(Date.now()-q[q.length-1].t)+' AGO',label:'Magnitude of each event'})+
    trend('quakes','Events in the trailing day, by snapshot','')+
    h3(byMag?'All events, strongest first':'All events, newest first')+go([byMag?['Sort by time','quakes']:['Sort by magnitude','quakes:mag']])+tbl(QH,list.map(qRow)),
    src:[['USGS latest earthquakes','https://earthquake.usgs.gov/earthquakes/map/']]}};
S.eo=k=>{const e=findE(k);if(!e)return null;
  return{t:e.title,tag:'NASA EONET · '+up(e.cn||cat(e.cat)),feeds:['eonet'],
    h:kv([['Category',up(e.cn||cat(e.cat)),e.cat==='wildfires'?'warn':''],['Latest position fix',dtm(e.t)],['Age of fix',ago(e.t)],['Position',ll(e.lat,e.lon)],has(e.mag)?['Reported size',num(e.mag)+' '+up(e.mu||'')]:null,
      e.n>1?['Track points',num(e.n)]:null,e.n>1&&e.t0?['First fix',dtm(e.t0)]:null,has(e.sid)?['Reporting source',e.sid]:null,has(e.id)?['EONET id',e.id]:null])+
    para('EONET lists natural events that its source agencies still mark as open. An open event is not necessarily active right now: the age above is the time of its latest reported position.',1)+
    go([[up(cat(e.cat))+' list','eos:'+e.cat],['All open events','eos:all']]),
    src:[['Source record',e.src],['NASA EONET','https://eonet.gsfc.nasa.gov/']]}};
S.eos=k=>{const all=eonet();if(!all.length)return null;const other=x=>x.cat!=='wildfires';
  const list=(k==='all'||!k?all:k==='other'?all.filter(other):all.filter(x=>x.cat===k)).slice().sort((a,b)=>b.t-a.t),c={};all.forEach(x=>c[x.cat]=(c[x.cat]||0)+1);
  return{t:k==='all'||!k?'Open natural events':k==='other'?'Storms, volcanoes and other events':up(cat(k))+' events',tag:'NASA EONET · '+list.length+' OF '+all.length+' OPEN',feeds:['eonet'],
    h:kv(Object.entries(c).sort((a,b)=>b[1]-a[1]).map(a=>[cat(a[0]),num(a[1]),a[0]==='wildfires'?'warn':'']))+
    go([['All','eos:all']].concat(Object.keys(c).map(x=>[cat(x),'eos:'+x])))+trend('eonet','Open events, by snapshot','')+h3('Events, latest fix first')+tbl(EH,list.map(eRow)),
    src:[['NASA EONET','https://eonet.gsfc.nasa.gov/']]}};
S.iss=()=>{const i=D('iss');if(!i)return null;const s=sun(Date.now());
  return{t:'International Space Station',tag:'NORAD 25544 · WHERETHEISS.AT',feeds:['iss'],
    h:kv([['Ground position',ll(i.lat,i.lon)],['Altitude',num(i.alt,1)+' KM'],['Speed',num(i.vel)+' KM/H'],['Lighting',up(i.vis),i.vis==='eclipsed'?'':'halo'],has(i.fp)?['Footprint diameter',num(i.fp)+' KM']:null,['Orbit period','~93 MIN']])+
    para('The footprint is the patch of ground from which the station is above the horizon. On the map the ring is the current ground position and the line behind it is the track recorded since this page was opened (live mode only).',1)+
    h3('Subsolar point')+kv([['Sun overhead at',ll(s.lat,s.lon)]])+para('The crosshair on the map. It is computed in the page from the clock, not fetched, and sets the day and night shading of the land dots.',1)+go([['Orbital panel','orbital'],['Global event surface','map']]),
    src:[['NASA Spot the Station','https://spotthestation.nasa.gov/'],['wheretheiss.at','https://wheretheiss.at/']]}};
S.air=()=>{const a=D('air');if(!a)return null;const priv='Positions are rounded to 0.1° and no callsigns or aircraft identifiers are kept, so there is no per-aircraft detail to open.';
  /* worldwide from OpenSky, or (a.src set) a sample around major hubs when OpenSky does not answer the server */
  if(!a.src)return{t:'Aircraft airborne',tag:'OPENSKY NETWORK · SNAPSHOT ONLY',feeds:['air'],
    h:kv([['Airborne now',num(a.count)],['Dots drawn',num(a.pts.length)],['Captured',dtm(state.air.at)]])+
    para('Each dim dot on the map is one aircraft position from the OpenSky state-vector feed, thinned to about 1,400 so the map stays readable. Coverage depends on volunteer receivers, so oceans and some regions are under-counted.')+
    para('This layer is a snapshot even in live mode: OpenSky only accepts browser requests from its own site. '+priv,1)+trend('air','Airborne count, by snapshot',''),
    src:[['OpenSky Network','https://opensky-network.org/']]};
  return{t:'Aircraft airborne',tag:(a.src==='adsb.lol'?'ADSB.LOL':'ADSB.FI')+' · MAJOR HUBS · SNAPSHOT ONLY',feeds:['air'],
    h:kv([['Airborne near major hubs',num(a.count)],['Hub regions answered',a.tiles+' of '+a.of],['Dots drawn',num(a.pts.length)],['Captured',dtm(state.air.at)]])+
    para('Partial coverage. OpenSky, the usual worldwide source, did not answer the server, so each dim dot is one aircraft position from the community ADS-B feed '+a.src+', collected as a 250 nautical mile circle around each of '+a.of+' major air-traffic hubs and thinned to about 1,400. Aircraft over open ocean or far from those hubs are not counted, so this is lower than a worldwide total.')+
    para('This layer is a snapshot even in live mode. The two sources keep separate trends because their counts are not comparable. '+priv,1)+trend('airhub','Airborne near hubs, by snapshot',''),
    src:[['adsb.fi open data','https://adsb.fi/'],['adsb.lol','https://adsb.lol/']]}};
S.ews=()=>{const e=D('ews'),h=D('ewsh');if(!e)return null;const ok=ewsOk(),days=h?Math.round(h.c.length*h.step/864e5):0;
  /* daily peaks of count minus forecast, newest day first */
  const by={};if(h)h.c.forEach((v,i)=>{const p=h.p[i];if(v==null||p==null)return;const t=h.t1-(h.c.length-1-i)*h.step,d=new Date(t).toISOString().slice(0,10),x=v-p;if(!by[d]||x>by[d].x)by[d]={x,v,p,t}});
  return{t:ok?'Jet early warning · level '+e.lv+' of 5':'Jet early warning · no current reading',tag:'APOCALYPSE EARLY WARNING SYSTEM · KYLE MCDONALD',feeds:['ews','ewsh'],
    h:kv([['Level',ok?e.lv+' / 5':'--',ok?ewsCls(e.lv):''],['Business jets airborne',num(e.n)],['Forecast for this half hour',num(e.exp)],['Difference',sgn(e.x)],['Level 5 starts at','+'+num(e.thr)],['Sampled',dtm(e.t),ok?'':'crit'],h&&h.fleet?['Jets tracked',num(h.fleet)]:null])+
    (ok?'':para('The latest sample is over 3 hours old or the source marks it as not ready, so the deck shows no level.'))+
    para('The idea: if something catastrophic were coming, people with private jets might hear first and leave. The system counts business jets in the air every half hour and compares the count with a forecast built from the time of week, season and holidays.')+
    para('Only an excess raises the level. Level 5 starts at the largest excess of the past year, and levels 1 to 4 divide the range below it. Fewer jets than forecast is always level 1.',1)+
    para('Treat it as an anomaly monitor, not a prediction. Holiday travel, big events and data faults can all raise it. It is not part of the deck\'s heat index. A level of 4 or 5 is written to the event stream.',1)+
    (h?h3('Last '+days+' days: count (solid) and forecast (dashed)')+'<div class="ch">'+ewsChart(h.c.length,120)+'<div class="ax"><span>'+days+' D AGO</span><span>EVERY 30 MIN · FROM ZERO</span><span>'+esc(dtm(h.t1))+'</span></div></div>'+
      h3('Largest excess each day (UTC)')+tbl([['Day'],['At'],['Airborne',1],['Forecast',1],['Difference',1]],Object.keys(by).sort().reverse().map(d=>({c:[{t:d,n:1},{t:hhmm(by[d].t)+'Z',n:1},num(by[d].v),num(by[d].p),{t:sgn(by[d].x),cls:by[d].x>=e.thr?'crit':by[d].x>=e.thr/2?'warn':''}]}))):para('The 7-day chart arrives with the next hourly snapshot.',1))+
    go([['Aircraft layer','air'],['Event stream','events'],['Heat index','heat']]),
    src:[['Apocalypse Early Warning System','https://ews.kylemcdonald.net/'],['Data and model on GitHub','https://github.com/kylemcdonald/ews'],['adsb.fi (flight data)','https://adsb.fi/']]}};
S.map=()=>{const q=quakes(),e=eonet(),big=q.filter(x=>x.m>=4.5).sort((a,b)=>b.m-a.m).slice(0,10),a=D('air');
  return{t:'Global event surface',tag:'USGS · NASA EONET · ISS · ADS-B',feeds:['quakes','eonet','iss','air'],
    h:para('Tap any mark on the map to open it. Where marks overlap, the sheet lists everything under the tap.')+
    kv([['Quakes, past day',num(q.length)],['M4.5 and up',num(q.filter(x=>x.m>=4.5).length)],['Open natural events',num(e.length)],['Wildfires',num(e.filter(x=>x.cat==='wildfires').length),'warn'],a?[a.src?'Aircraft near major hubs':'Aircraft airborne',num(a.count)]:null])+
    go([['All quakes','quakes'],['Natural events','eos:all'],['ISS','iss'],['Aircraft','air']])+(big.length?h3('Strongest quakes')+tbl(QH,big.map(qRow)):''),src:[]}};
let PICK=[];
S.pick=()=>PICK.length?{t:PICK.length+' marks under that tap',tag:'GLOBAL EVENT SURFACE',feeds:[],
  h:tbl([['Kind'],['What'],['Detail',1]],PICK.map(p=>({d:p.d,c:[{t:p.kind,n:1,cls:p.cls},p.label,{t:p.extra,r:1,n:1}]}))),src:[]}:null;

S.kev=k=>{const kev=D('kev'),x=kev&&kev.items.find(i=>i.cve===k);if(!x)return null;
  return{t:x.cve,tag:'CISA KNOWN EXPLOITED VULNERABILITY',feeds:['kev'],
    h:kv([['Vendor',x.vendor],['Product',x.product],['Added to catalog',x.added],has(x.due)?['Federal remediation due',x.due]:null,['Ransomware use',x.ransom?'KNOWN':'NOT RECORDED',x.ransom?'crit':''],x.cwes&&x.cwes.length?['Weakness class',x.cwes.join(' · ')]:null])+
    h3('Vulnerability')+para(x.name)+para(x.desc)+(has(x.act)?h3('Required action')+para(x.act):'')+
    para('Being in this catalog means CISA has evidence the flaw has been exploited in real attacks. The due date binds US federal civilian agencies; CISA recommends everyone else treat it as a priority too.',1)+go([['Latest additions','kevs']]),
    src:/^CVE-\d+-\d+$/.test(x.cve)?[['NVD record','https://nvd.nist.gov/vuln/detail/'+x.cve],['CISA catalog','https://www.cisa.gov/known-exploited-vulnerabilities-catalog']]:[]}};
S.kevs=()=>{const k=D('kev');if(!k)return null;
  return{t:'Exploited in the wild',tag:'CISA KEV · CATALOG '+(k.ver||''),feeds:['kev'],
    h:kv([['Vulnerabilities listed',num(k.count)],['Added in the latest 7 days',num(k.wk),k.wk>=10?'crit':k.wk>=4?'warn':''],['Ransomware-linked, latest '+k.items.length,num(k.items.filter(x=>x.ransom).length)]])+
    trend('kev','Catalog size, by snapshot','')+h3('Latest '+k.items.length+' additions')+
    tbl([['CVE'],['Vendor · product'],['Added'],['Due'],['']],k.items.map(x=>({d:'kev:'+x.cve,c:[{t:x.cve,n:1,cls:'halo'},x.vendor+' · '+x.product,{t:x.added,n:1},{t:x.due||'',n:1},{h:x.ransom?'<span class="tag crit">ransomware</span>':''}]}))),
    src:[['CISA catalog','https://www.cisa.gov/known-exploited-vulnerabilities-catalog']]}};

S.tor=()=>{const t=D('tor');if(!t)return null;
  return{t:'Tor network size',tag:'ONIONOO',feeds:['tor'],
    h:kv([['Relays running',num(t.relays)],['Bridges running',num(t.bridges)]])+
    para('Relays are the publicly listed nodes that carry Tor traffic. Bridges are unlisted entry points, used where connections to the public relays are blocked. Both counts are of nodes currently flagged as running.')+
    trend('relays','Relays, by snapshot','')+trend('bridges','Bridges, by snapshot','')+go([['Darknet + chain','dark']]),
    src:[['Tor Metrics: network size','https://metrics.torproject.org/networksize.html']]}};
S.fee=()=>{const f=D('fees'),m=D('mempool');if(!f)return null;
  return{t:'Bitcoin fee market',tag:'MEMPOOL.SPACE',feeds:['fees','mempool'],
    h:kv([['Next block',num(f.fast)+' SAT/VB','halo'],has(f.half)?['Within ~30 min',num(f.half)+' SAT/VB']:null,['Within ~1 hour',num(f.hour)+' SAT/VB'],['Economy',num(f.eco)+' SAT/VB'],has(f.min)?['Relay minimum',num(f.min)+' SAT/VB']:null])+
    para('Estimated fee rate needed for a transaction to confirm in each window, in satoshis per virtual byte.',1)+
    (m?h3('Unconfirmed backlog')+kv([['Transactions waiting',num(m.count)],['Backlog size',num(m.vsize/1e6,1)+' MVB'],['Roughly, in blocks',num(m.vsize/1e6,1)],['Fees waiting',num(m.fee/1e8,3)+' BTC']])+para('A block holds about 1 million virtual bytes, so the backlog size in MvB is roughly the number of blocks needed to clear it.',1):'')+
    trend('fee','Next-block fee, by snapshot','SAT/VB')+trend('backlog','Transactions waiting, by snapshot','')+go([['Chain tip + recent blocks','chain']]),
    src:[['mempool.space','https://mempool.space/']]}};
S.chain=()=>{const h=D('height'),b=D('blocks');if(!h)return null;const gaps=b&&b.length>1?b.slice(0,-1).map((x,i)=>(x.t-b[i+1].t)/6e4):[];
  return{t:'Bitcoin chain tip',tag:'MEMPOOL.SPACE',feeds:['height','blocks'],
    h:kv([['Block height',num(h.h),'halo'],b&&b[0]?['Tip mined',ago(b[0].t)]:null,gaps.length?['Mean gap, last '+b.length+' blocks',num(gaps.reduce((a,x)=>a+x,0)/gaps.length,1)+' MIN']:null,['Blocks to next halving',num(210000-h.h%210000)]])+
    para('Blocks are targeted at one every 10 minutes on average. The block subsidy halves every 210,000 blocks.',1)+
    (b&&b.length?h3('Recent blocks')+tbl([['Height'],['Mined'],['Age',1],['Transactions',1],['Size',1],['Median fee',1],['Pool']],b.map(x=>({c:[{t:num(x.h),cls:'halo',n:1},{t:dtm(x.t),n:1},{t:age(Date.now()-x.t),n:1},num(x.tx),{t:num(x.size/1e6,2)+' MB',n:1},{t:has(x.med)?num(x.med,2)+' sat/vB':'',n:1},x.pool||''] }))):'')+go([['Fee market','fee']]),
    src:[['mempool.space','https://mempool.space/']]}};
S.dark=()=>{const t=D('tor'),f=D('fees'),h=D('height'),m=D('mempool');
  return{t:'Darknet + chain',tag:'TOR · MEMPOOL',feeds:['tor','fees','height','mempool','blocks'],
    h:kv([t?['Tor relays running',num(t.relays)]:null,t?['Tor bridges running',num(t.bridges)]:null,h?['BTC block height',num(h.h)]:null,f?['Next-block fee',num(f.fast)+' SAT/VB']:null,m?['Transactions waiting',num(m.count)]:null])+
    go([['Tor network','tor'],['Fee market','fee'],['Chain tip + recent blocks','chain']]),src:[]}};

const ccAll=()=>{const d=D('dshield'),c={};if(!d)return[];d.pts.forEach(p=>{const x=c[p.cc]||(c[p.cc]={cc:p.cc,cn:p.cn||'',n:0,attacks:0,locs:0});x.n+=p.n;x.attacks+=p.attacks;x.locs++;if(!x.cn&&p.cn)x.cn=p.cn});return Object.values(c).sort((a,b)=>b.attacks-a.attacks)};
const DS_NOTE='These are the source addresses reporting the most attacks against the SANS DShield sensor network. Position comes from IP geolocation and is approximate. A source address is often a compromised or rented server, not where the operator sits. No IP addresses are shown or stored.';
S.globe=()=>{const d=D('dshield');if(!d)return null;const cc=ccAll(),tot=cc.reduce((a,c)=>a+c.attacks,0)||1,i=D('infocon');
  return{t:'Hacker activity globe',tag:'SANS DSHIELD · TOP '+d.n+' SOURCE IPS',feeds:['dshield','ports','infocon'],
    h:kv([['Source IPs located',num(d.n)],['Distinct locations',num(d.pts.length)],['Countries',num(cc.length)],['Attacks reported',num(tot)],i?['Infocon',up(i.status)]:null])+para(DS_NOTE,1)+
    go([['Most-probed ports','ports'],['Infocon','infocon']])+trend('attacks','Attacks reported by the top sources, by snapshot','')+
    h3('Source countries')+tbl([['Code'],['Country'],['IPs',1],['Locations',1],['Attacks',1],['Share',1]],cc.map(c=>({d:'cc:'+c.cc,c:[{t:c.cc,cls:'halo'},c.cn,num(c.n),num(c.locs),num(c.attacks),Math.round(c.attacks/tot*100)+'%']}))),
    src:[['SANS Internet Storm Center','https://isc.sans.edu/']]}};
S.cc=k=>{const d=D('dshield');if(!d)return null;const pts=d.pts.filter(p=>p.cc===k);if(!pts.length)return null;const c=ccAll(),me=c.find(x=>x.cc===k),tot=c.reduce((a,x)=>a+x.attacks,0)||1;
  return{t:(me.cn||k)+' · attack sources',tag:'SANS DSHIELD · '+k,feeds:['dshield'],
    h:kv([['Rank by attacks','#'+(c.indexOf(me)+1)+' OF '+c.length],['Source IPs',num(me.n)],['Attacks reported',num(me.attacks)],['Share of the top '+d.n,Math.round(me.attacks/tot*100)+'%'],['Distinct locations',num(pts.length)]])+
    h3('Locations (spikes on the globe)')+tbl([['Position'],['IPs',1],['Attacks',1]],pts.map(p=>({c:[ll(p.lat,p.lon),num(p.n),num(p.attacks)]})))+para(DS_NOTE,1)+go([['All countries','globe']]),
    src:[['SANS Internet Storm Center','https://isc.sans.edu/']]}};
S.ports=()=>{const p=D('ports');if(!p)return null;
  return{t:'Most-probed ports',tag:'SANS DSHIELD',feeds:['ports'],
    h:para('The destination ports that DShield sensors saw probed most. Records are individual reports, sources are distinct attacking addresses, targets are distinct sensors hit.')+
    tbl([['Port'],['Commonly used for'],['Records',1],['Sources',1],['Targets',1]],p.map(x=>({d:'port:'+x.port,c:[{t:String(x.port),cls:'halo'},PORTS[x.port]||'—',num(x.records),num(x.sources),has(x.targets)?num(x.targets):'']})))+go([['Globe overview','globe']]),
    src:[['SANS Internet Storm Center','https://isc.sans.edu/']]}};
S.port=k=>{const p=D('ports'),x=p&&p.find(y=>String(y.port)===String(k));if(!x)return null;
  return{t:'Port '+x.port+(PORTS[x.port]?' · '+PORTS[x.port]:''),tag:'SANS DSHIELD · RANK #'+(p.indexOf(x)+1),feeds:['ports'],
    h:kv([['Records',num(x.records)],['Distinct sources',num(x.sources)],has(x.targets)?['Distinct targets',num(x.targets)]:null,x.sources?['Records per source',num(x.records/x.sources,1)]:null])+
    para(PORTS[x.port]?'Port '+x.port+' is commonly used for '+PORTS[x.port]+'. Heavy probing of a port usually means automated scanning for exposed or weakly protected services of that kind.':'This deck has no service name on file for port '+x.port+'. The SANS page below has the registered use and recent history.')+
    para('Many records from few sources points to a handful of noisy scanners. Many sources points to a broad campaign or a botnet.',1)+go([['All top ports','ports']]),
    src:[['SANS port report','https://isc.sans.edu/data/port/'+(+x.port)]]}};
S.infocon=()=>{const i=D('infocon');if(!i)return null;const st=String(i.status||'').toLowerCase();
  return{t:'SANS Infocon · '+up(st||'unknown'),tag:'INTERNET STORM CENTER',feeds:['infocon'],
    h:para('Infocon is the Internet Storm Center\'s one-word reading of the state of the internet\'s infrastructure. It tracks change, so it returns to green once a threat becomes the new normal.')+
    tbl([['Level'],['Meaning']],Object.keys(INFO).map(k=>({c:[{t:up(k)+(k===st?' ◂ NOW':''),cls:k===st?(k==='red'?'crit':k==='green'?'halo':'warn'):'',n:1},INFO[k]]})))+go([['Globe overview','globe']]),
    src:[['SANS Infocon','https://isc.sans.edu/infocon.html']]}};

S.corp=k=>{const c=CORPS.find(x=>x[0]===k),s=c&&D('st_'+k);if(!c)return null;const i=IND[s&&s.ind]||['NO SIGNAL','crit'];
  return{t:k+' · service status',tag:'STATUS PAGE',feeds:['st_'+k],
    h:kv([['Indicator',i[0],i[1]],s?['Page says',s.desc]:null,s&&s.upd?['Page last changed',ago(s.upd)]:null])+
    (s&&s.inc&&s.inc.length?h3('Open incidents')+s.inc.map(x=>`<div style="margin:0 0 1.1em">`+para(x.name)+kv([['Impact',up(x.impact),x.impact==='minor'?'warn':x.impact==='none'?'':'crit'],['State',up(x.status)],['Started',dtm(x.started)],['Last update',ago(x.updated)]])+
        (x.comps&&x.comps.length?para('Affects: '+x.comps.join(', '),1):'')+para(x.body?'Latest update: '+x.body:'',1)+(ext('Incident page',x.link)?'<p>'+ext('Incident page',x.link)+'</p>':'')+'</div>').join('')
      :s&&s.ind!=='none'?para('The page reports a problem, but this reading carries no incident detail. Open the status page for it.',1):s?para('No open incidents reported.',1):para('No reading from this status page.',1))+
    para('The indicator is the company\'s own summary of its status page. It reflects what the company has chosen to post, which can lag a real outage.',1)+go([['All 10 status pages','corps']]),
    src:[[k+' status page','https://'+c[1]+'/']]}};
S.corps=()=>({t:'Corp ICE status',tag:corpBad()+' OF 10 IMPAIRED',feeds:CORPS.map(c=>'st_'+c[0]),
  h:tbl([['Service'],['Indicator'],['Page says'],['Open incidents',1],['Read',1]],CORPS.map(c=>{const s=D('st_'+c[0]),i=IND[s&&s.ind]||['NO SIGNAL','crit'];
      return{d:'corp:'+c[0],c:[{t:c[0],cls:'halo'},{t:i[0],cls:i[1],n:1},s?s.desc:'',s&&s.inc?num(s.inc.length):s&&s.ind==='none'?'0':'',{t:state['st_'+c[0]].at?age(Date.now()-state['st_'+c[0]].at):'--',n:1}]}}))+
    trend('corp','Impaired pages, by snapshot','')+para('"Impaired" counts every indicator other than operational or scheduled maintenance.',1),src:[]});

const OUTNOTE_IODA='These are measurements, not user reports. IODA (Georgia Tech) watches each country through independent signals: routed networks seen in BGP, Google search traffic, traffic reaching a network telescope, and active probing. It raises an alert when a signal falls below its own recent history. A small drop in routed networks is common and often passes unnoticed; a large drop in more than one signal is the mark of a real outage or shutdown. "Drop" is the deepest reading against history during the event.';
const OUTNOTE_CF='These are measurements, not user reports. IODA, the usual source, did not answer the server, so these are Cloudflare Radar traffic anomalies. Radar watches the traffic reaching Cloudflare from each country and each network, and flags an anomaly when it falls well below its usual pattern. A country anomaly covers the whole country; a network anomaly is one provider (AS) inside it. Radar does not give the size of the drop. "Verified" means Cloudflare\'s team has checked the anomaly; unverified ones are automatic and can be false alarms.';
const outNote=()=>D('outage')&&D('outage').by==='radar'?OUTNOTE_CF:OUTNOTE_IODA;
const ostate=x=>x.on?(x.ver!=null?(x.ver?['ONGOING · VERIFIED','crit']:['ONGOING · UNVERIFIED','warn']):x.drop>=.15?['ONGOING · MAJOR','crit']:['ONGOING','warn']):['ENDED',''];
const odur=x=>age(x.dur*1000)+(x.on?' SO FAR':'');
S.out=k=>{const o=D('outage'),x=o&&o.list.find(y=>y.cc===k);if(!x)return null;const st=ostate(x);
  return{t:x.name+' · network outage signal',tag:(x.ver!=null?'CF RADAR · ':'IODA · ')+x.cc,feeds:['outage'],
    h:kv([['State',st[0],st[1]],['Signal',osrc(x.src,1)],x.net?['Network',x.net]:null,x.drop!=null?['Drop',opct(x.drop),x.on?st[1]:'']:null,x.ver!=null?['Verified by Cloudflare',x.ver?'Yes':x.on?'Not yet':'No',x.ver?st[1]:'']:null,x.base?['Reading against history',num(x.val)+' of '+num(x.base)]:null,['Started',dtm(x.s)],['Duration',odur(x)],x.on?null:['Ended',ago(x.s+x.dur*1000)],['Events in 24 h',num(x.n)]])+
      (x.ev.length>1?h3('Events in the last 24 hours')+tbl([['Signal'],['State'],[x.ver!=null?'Verified':'Drop',1],['Started'],['Duration',1]],x.ev.map(e=>({c:[osrc(e.src,1)+(e.net?' · '+e.net:''),{t:e.on?'ONGOING':'ENDED',cls:e.on?olv(e):''},{t:e.ver!=null?(e.ver?'YES':'NO'):opct(e.drop),n:1},{t:dtm(e.s),n:1},{t:age(e.dur*1000),n:1}]}))):'')+
      para(outNote(),1)+go([['All outage signals','outs']]),
    src:[x.ver!=null?['Cloudflare Radar outage center','https://radar.cloudflare.com/outage-center']:['IODA · '+x.name,'https://ioda.inetintel.cc.gatech.edu/country/'+x.cc]]}};
const RTYPE={NATIONWIDE:'Nationwide',REGIONAL:'Regional',NETWORK:'One network',PLATFORM:'Platform'};
const rstate=x=>x.e==null?['OPEN','crit']:['ENDED',''];
const RADNOTE='Cloudflare Radar lists an outage here once its team has confirmed it, with a cause and a scope, so the list is short and can trail the event by hours. "Open" means no end time has been recorded yet, which is not always the same as still down.';
S.rad=k=>{const r=D('radar'),x=r&&r.items.find(y=>y.id===String(k));if(!x)return null;const st=rstate(x);
  return{t:x.who+' · confirmed outage',tag:'CLOUDFLARE RADAR'+(x.cc?' · '+x.cc:''),feeds:['radar'],
    h:para(x.desc)+(radFresh()?'':para('Last read '+ago(state.radar.at)+'; the state below may no longer hold.',1))+kv([['State',st[0],st[1]],['Cause',ocause(x.cause,1)],['Scope',RTYPE[x.type]||up(x.type)],['Started',dtm(x.s)],x.e==null?['Open for',age(Date.now()-x.s)]:['Ended',dtm(x.e)],x.e==null?null:['Lasted',age(x.e-x.s)],
        x.nets.length?['Networks',x.nets.join(', ')]:null,x.places.length?['Places',x.places.join(' · ')]:null,x.regions?['Cloud regions named',num(x.regions)]:null])+
      para(RADNOTE,1)+go([['All outages','outs'],x.cc&&D('outage')&&D('outage').list.some(y=>y.cc===x.cc)?['Measured signal for '+x.cc,'out:'+x.cc]:null]),
    src:[['Cloudflare Radar post',x.link],['Radar outage center','https://radar.cloudflare.com/outage-center']]}};
/* outages reported in the news (keyword watch in index.html): a story sheet and the board */
const REPNOTE='A keyword watch over headlines the deck already carries: the World Wire feeds, AP and Wikipedia. It is news, not measurement. Nothing here has been measured or confirmed; a headline can match and be about something else, and an outage that none of these publishers has written about will not appear. Headlines that share a distinctive acronym, or two keywords, are grouped as one story, which is approximate. The event stream lists the three most recently reported stories and always holds one of its six lines on the deck for the newest. A match is kept for 24 hours after publication (48 for Wikipedia, which gives a day and no time). Reported outages are not part of the heat index.';
const repRef=x=>{const w=D('wire'),i=w&&w.items?w.items.findIndex(y=>y.s+y.p===x.id):-1;if(i>=0)return'wi:'+i;const j=NEWS.findIndex(o=>(o.ap?'ap'+o.x.t:'wk'+repId(o.x.t))===x.id);return j>=0?'news:'+j:null};
const repWhen=x=>x.day?new Date(x.t).toISOString().slice(0,10):dtm(x.t);
const repRows=list=>list.map(c=>({d:'rep:'+c.id,c:[{t:c.day?repWhen(c):age(Date.now()-c.t)+' AGO',n:1},{t:up(c.src)+(c.srcs.length>1?' +'+(c.srcs.length-1):''),cls:'halo',n:1},c.tx,{t:String(c.items.length),n:1}]}));
const REPH=[['Latest report'],['Source'],['Headline'],['Reports',1]];
S.rep=k=>{const c=reported().find(y=>y.id===k);if(!c)return null;const first=c.items[c.items.length-1];
  return{t:'Reported outage',tag:'NEWS WATCH · '+c.srcs.length+' SOURCE'+(c.srcs.length>1?'S':'')+' · NOT MEASURED',feeds:['wire','ap','news'],
    h:para(c.tx)+kv([['State','REPORTED · UNCONFIRMED','warn'],['Sources',c.srcs.join(' · ')],['Headlines matched',num(c.items.length)],['First report',repWhen(first)],['Latest report',repWhen(c)]])+
      h3('Headlines, newest first')+tbl([['When'],['Source'],['Headline'],['Story']],c.items.map(x=>({d:repRef(x),c:[{t:repWhen(x).slice(5,16),n:1},{t:up(x.src),cls:'halo',n:1},x.tx,{h:ext('Open',x.l),n:1}]})))+
      para(REPNOTE,1)+go([['All reported outages','reps'],['Net outages','outs']]),src:[]}};
S.reps=()=>{const r=reported();
  return{t:'Reported outages',tag:'NEWS WATCH · '+r.length+' IN 24 H · NOT MEASURED',feeds:['wire','ap','news'],
    h:kv([['Stories in 24 h',num(r.length),r.length?'warn':''],['Headlines matched',num(r.reduce((a,c)=>a+c.items.length,0))],['In the event stream','LATEST 3 · 1 LINE HELD']])+
      (r.length?tbl(REPH,repRows(r)):para('No headline on the wire, AP or Wikipedia in the last 24 hours reads as an outage.',1))+
      trend('rep','Reported outage stories in 24 h, by snapshot','')+para(REPNOTE,1)+go([['Net outages','outs'],['Event stream','events'],['World Wire','wire']]),src:[]}};
S.outs=()=>{const o=D('outage')||{on:0,big:0,list:[]},r=D('radar'),rp=reported();if(!D('outage')&&!r)return null;
  return{t:'Net outages',tag:'NET · '+o.on+' ONGOING'+(r&&radFresh()?' · RADAR · '+r.open+' OPEN':'')+(rp.length?' · NEWS · '+rp.length+' REPORTED':''),feeds:['outage','radar'],
    h:kv([r?['Confirmed, still open',num(r.open),r.open?'crit':'']:null,r?['Confirmed in '+r.days+' days',num(r.items.length)]:null,['Signals ongoing now',num(o.on),o.on?'warn':''],[o.by==='radar'?'Ongoing, verified by Cloudflare':'Ongoing, drop of 15% or more',num(o.big),o.big?'crit':''],['Countries with a signal in 24 h',num(o.list.length)],['Reported in the news, 24 h',num(rp.length),rp.length?'warn':'']])+
      (r?h3('Confirmed outages · Cloudflare Radar · last '+r.days+' days')+tbl([['Where'],['Cause'],['Scope'],['State'],['Started'],['Length',1]],r.items.map(x=>{const st=rstate(x);return{d:'rad:'+x.id,c:[{t:x.who,cls:'halo'},ocause(x.cause,1),RTYPE[x.type]||up(x.type),{t:st[0],cls:st[1],n:1},{t:dtm(x.s),n:1},{t:age((x.e==null?Date.now():x.e)-x.s),n:1}]}}))+(radFresh()?'':para('This list was last read '+ago(state.radar.at)+' and is out of date: the Ghostline server has no Cloudflare token (bin/radar-token.txt), or Radar did not answer. States shown may no longer hold.'))+para(RADNOTE,1):'')+
      h3(o.by==='radar'?'Traffic anomalies · Cloudflare Radar · last 24 hours':'Measured signals · IODA · last 24 hours')+
      tbl([['Country'],['State'],['Signal'],[o.by==='radar'?'Verified':'Drop',1],['Started'],['Duration',1]],o.list.map(x=>{const st=ostate(x);return{d:'out:'+x.cc,c:[{t:x.name,cls:'halo'},{t:st[0],cls:st[1],n:1},osrc(x.src,1)+(x.net?' · '+x.net:''),{t:x.ver!=null?(x.ver?'YES':'NO'):opct(x.drop),cls:x.on?st[1]:'',n:1},{t:dtm(x.s),n:1},{t:odur(x),n:1}]}}))+
      trend('outs','Countries with an ongoing signal, by snapshot','')+para(outNote(),1)+
      h3('Reported in the news · last 24 hours · not measured')+(rp.length?tbl(REPH,repRows(rp)):para('No headline in the last 24 hours reads as an outage.',1))+para('Closed and classified networks, and failures inside one organisation, never show up in public internet measurements. They can only appear here, from headlines.',1)+go([['About the news watch','reps']])+
      para('For crowd-sourced reports on a named service (a bank, a carrier, a game), use Downdetector; it publishes no free data feed, so it is linked here, not shown.',1),
    src:[['IODA dashboard','https://ioda.inetintel.cc.gatech.edu/'],['Cloudflare Radar traffic anomalies','https://radar.cloudflare.com/outage-center#traffic-anomalies'],['Cloudflare Radar outage center','https://radar.cloudflare.com/outage-center'],['Downdetector','https://downdetector.com/']]}};

S.kp=()=>{const k=D('kp');if(!k||!k.length)return null;const now=k[k.length-1],mx=k.reduce((a,b)=>b.kp>a.kp?b:a,k[0]),g=v=>v>=5?'G'+Math.min(5,Math.floor(v)-4):'';const cls=v=>v>=7?'crit':v>=5?'warn':'';
  return{t:'Planetary Kp index',tag:'NOAA SWPC · 3-HOUR',feeds:['kp'],
    h:kv([['Latest',num(now.kp,2)+(g(now.kp)?' · '+g(now.kp):''),cls(now.kp)],['Interval starting',dtm(now.t)],['Peak in view',num(mx.kp,2)+(g(mx.kp)?' · '+g(mx.kp):''),cls(mx.kp)],['Peak at',dtm(mx.t)],['Intervals at storm level',num(k.filter(x=>x.kp>=5).length)+' OF '+k.length]])+
    h3('Last '+k.length+' three-hour intervals')+bars(k.map(x=>x.kp),{max:9,warn:5/9,crit:7/9,l:dtm(k[0].t),label:'Kp history'})+
    para('Kp runs from 0 to 9 and measures how disturbed Earth\'s magnetic field is, planet-wide, over three hours. 5 and above is a geomagnetic storm: Kp 5 is G1, Kp 9 is G5.',1)+
    h3('Latest 16 intervals')+tbl([['Interval start'],['Kp',1],['Storm level']],k.slice(-16).reverse().map(x=>({c:[dtm(x.t),{t:num(x.kp,2),cls:cls(x.kp)},g(x.kp)||'—']})))+go([['Geomagnetic storm scale','scale:G'],['Solar weather','solar']]),
    src:[['SWPC planetary K-index','https://www.swpc.noaa.gov/products/planetary-k-index']]}};
S.wind=()=>{const w=D('wind'),p=D('plasma');if(!w&&!p)return null;const band=v=>v>=800?['VERY FAST','crit']:v>=600?['FAST STREAM','warn']:v>=450?['ELEVATED','']:['AMBIENT',''];const b=w?band(w.speed):null;
  return{t:'Solar wind speed',tag:'NOAA SWPC · REAL-TIME SOLAR WIND',feeds:['wind','plasma'],
    h:(w?kv([['Speed now',num(w.speed)+' KM/S',b[1]],['Regime',b[0],b[1]]]):'')+
    (p&&p.length>1?h3('Last 24 hours')+line(p,{l:'24H AGO',unit:'KM/S',label:'Solar wind speed, 24 hours'})+para(p.length+' samples, evenly thinned from the 1-minute record.',1):'')+
    para('The solar wind usually flows past Earth at roughly 300 to 500 km/s. Streams from coronal holes and the shock fronts of eruptions push it higher; fast wind with a southward magnetic field is what drives geomagnetic storms.',1)+
    trend('wind','Speed, by snapshot','KM/S')+go([['Magnetic field','mag'],['Kp index','kp'],['Solar weather','solar']]),
    src:[['SWPC real-time solar wind','https://www.swpc.noaa.gov/products/real-time-solar-wind']]}};
S.mag=()=>{const m=D('mag');if(!m)return null;
  return{t:'Interplanetary magnetic field',tag:'NOAA SWPC',feeds:['mag'],
    h:kv([['Total field Bt',num(m.bt)+' NT',m.bt>=20?'crit':m.bt>=10?'warn':''],['North–south Bz',(m.bz>0?'+':'')+num(m.bz)+' NT',m.bz<=-10?'crit':m.bz<0?'warn':''],['Direction',m.bz<0?'SOUTHWARD':m.bz>0?'NORTHWARD':'NEUTRAL',m.bz<0?'warn':'']])+
    para('Bt is the strength of the magnetic field carried by the solar wind. Bz is its north–south part. When Bz points south (negative) it connects with Earth\'s field and lets energy in, so a strong, sustained southward Bz is the main trigger for geomagnetic storms.')+
    trend('bt','Bt, by snapshot','NT')+trend('bz','Bz, by snapshot','NT')+go([['Solar wind speed','wind'],['Kp index','kp']]),
    src:[['SWPC real-time solar wind','https://www.swpc.noaa.gov/products/real-time-solar-wind']]}};
const fcTbl=s=>s.fc&&s.fc.length?h3('NOAA 3-day outlook')+tbl([['Day'],['M-class flare (R1–R2)',1],['X-class flare (R3+)',1],['Proton event (S1+)',1],['Geomagnetic',1]],s.fc.map(f=>({c:[f.d,f.rm+'%',{t:f.rx+'%',cls:f.rx>=25?'warn':''},f.sp+'%',{t:f.g?'G'+f.g:'QUIET',cls:f.g>=3?'crit':f.g?'warn':''}]}))):'';
S.scale=k=>{const s=D('scales'),m=SCALE[k];if(!s||!m)return null;const v=s[k]||0;
  return{t:k+'-scale · '+m.name,tag:'NOAA SPACE WEATHER SCALES',feeds:['scales'],
    h:kv([['Level now',v?k+v:'NONE ('+k+'0)',v>=4?'crit':v>=2?'warn':''],['Driven by',up(m.drive)]])+para(m.what)+
    h3('Levels')+tbl([['Level · threshold'],['']],m.lv.map((t,i)=>({c:[{t,cls:i+1===v?(v>=4?'crit':'warn'):''},i+1===v?'◂ NOW':'']})))+fcTbl(s)+
    go([k==='G'?['Kp index','kp']:['Flare outlook','flare'],['Solar weather','solar']]),
    src:[['NOAA scales explained','https://www.swpc.noaa.gov/noaa-scales-explanation']]}};
S.flare=()=>{const s=D('scales');if(!s)return null;
  return{t:'Solar flare outlook',tag:'NOAA SWPC FORECAST',feeds:['scales'],
    h:kv([['M-class, next 24 h',s.flare+'%',s.flare>=50?'warn':''],['X-class, next 24 h',s.xflare+'%',s.xflare>=25?'warn':''],['Radio blackout now',s.R?'R'+s.R:'NONE',s.R>=2?'warn':'']])+
    para('Forecaster probability that at least one flare of that class erupts in the period. M-class flares cause R1–R2 radio blackouts on the sunlit side of Earth; X-class cause R3 and above.')+fcTbl(s)+go([['Radio blackout scale','scale:R'],['Solar weather','solar']]),
    src:[['SWPC 3-day forecast','https://www.swpc.noaa.gov/products/3-day-forecast']]}};
S.solar=()=>{const s=D('scales'),w=D('wind'),m=D('mag'),k=D('kp');
  return{t:'Solar weather',tag:'NOAA SWPC',feeds:['scales','wind','plasma','mag','kp'],
    h:kv([s?['Radio blackout',s.R?'R'+s.R:'NONE',s.R>=2?'warn':'']:null,s?['Radiation storm',s.S?'S'+s.S:'NONE',s.S>=2?'warn':'']:null,s?['Geomagnetic storm',s.G?'G'+s.G:'NONE',s.G>=2?'warn':'']:null,
      k&&k.length?['Kp now',num(k[k.length-1].kp,2)]:null,w?['Wind speed',num(w.speed)+' KM/S']:null,m?['IMF Bt',num(m.bt)+' NT']:null,m?['IMF Bz',(m.bz>0?'+':'')+num(m.bz)+' NT',m.bz<0?'warn':'']:null,s?['M-flare, 24 h',s.flare+'%']:null])+
    go([['R scale','scale:R'],['S scale','scale:S'],['G scale','scale:G'],['Solar wind','wind'],['Magnetic field','mag'],['Flare outlook','flare'],['Kp index','kp']])+(s?fcTbl(s):''),
    src:[['NOAA Space Weather Prediction Center','https://www.swpc.noaa.gov/']]}};

const findL=k=>(D('launch')||[]).find(l=>lkey(l)===k);
S.launch=k=>{const l=findL(k);if(!l)return null;const win=l.ws&&l.we&&l.we>l.ws;
  return{t:l.name,tag:'LAUNCH LIBRARY 2',feeds:['launch'],
    h:kv([['Countdown',{cd:l.net}],['NET (no earlier than)',dtm(l.net)],['Status',up(l.st||l.status),/fail/i.test(l.st||l.status||'')?'crit':/success|go/i.test(l.st||l.status||'')?'halo':''],['Provider',l.provider],has(l.rocket)?['Rocket',l.rocket]:null,
      has(l.orbit)?['Target orbit',l.orbit]:null,has(l.type)?['Mission type',l.type]:null,win?['Launch window',hhmm(l.ws)+'–'+hhmm(l.we)+' UTC']:null]).replace('[object Object]',`<span class="cd" data-net="${+l.net}"></span>`)+
    h3('Pad')+para(l.pad||'Not given.')+(has(l.desc)?h3('Mission')+para(l.desc):'')+para('NET is the earliest the launch can happen; slips are routine.',1)+go([['All listed launches','orbital']]),
    src:/^[0-9a-f-]{36}$/.test(l.id||'')?[['Launch Library record (raw data)','https://ll.thespacedevs.com/2.2.0/launch/'+l.id+'/']]:[]}};
S.neos=()=>{const n=D('neo');if(!n||!n.length)return null;const full=has(n[0].km);
  return{t:'Near-Earth objects today',tag:'NASA NEOWS'+(has(n[0].total)?' · '+n[0].total+' PASSING TODAY':''),feeds:['neo'],
    h:tbl([['Object'],['Miss distance',1],['',1],['Est. diameter',1],['Speed',1],['Closest',1],['']],n.map(o=>({c:[{h:ext(o.name,o.url)||esc(o.name)},{t:num(o.ld,1)+' LD',cls:o.ld<1?'crit':o.ld<5?'warn':'',n:1},{t:full?num(o.km/1e6,2)+' M KM':'',n:1},{t:(has(o.dmin)?num(o.dmin)+'–':'~')+num(o.dia)+' M',n:1},{t:has(o.kps)?num(o.kps,1)+' KM/S':'',n:1},{t:o.t?hhmm(o.t)+'Z':'',n:1},{h:o.haz?'<span class="tag warn">PHA</span>':''}]})))+
    para('LD is lunar distance: 1 LD is the average Earth–Moon distance, about 384,400 km. Closest '+n.length+' of today\'s passes are listed.',1)+
    para('PHA, "potentially hazardous asteroid", is a classification by size and by how near the orbit comes to Earth\'s. It is not a prediction of impact.',1)+
    (full?'':para('This reading is from an older snapshot and carries fewer fields; NASA\'s shared demo key is rate-limited and the latest fetch did not get through.',1))+go([['Orbital panel','orbital']]),
    src:[['NASA JPL close approaches','https://cneos.jpl.nasa.gov/ca/']]}};
S.orbital=()=>{const i=D('iss'),l=D('launch')||[],n=D('neo');
  return{t:'Orbital',tag:'ISS · LAUNCH LIBRARY · NEOWS',feeds:['iss','launch','neo'],
    h:(i?h3('Station')+kv([['ISS over',ll(i.lat,i.lon)],['Altitude',num(i.alt,1)+' KM'],['Speed',num(i.vel)+' KM/H']])+go([['ISS detail','iss']]):'')+
    (l.length?h3('Launch schedule')+tbl([['Launch'],['Provider'],['Status'],['NET'],['Countdown',1]],l.map(x=>({d:'launch:'+lkey(x),c:[x.name,x.provider||'',{t:up(x.status),n:1},{t:dtm(x.net),n:1},{h:`<span class="cd halo" data-net="${+x.net}"></span>`,n:1}]}))):'')+
    (n&&n.length?h3('Rocks')+go([['Near-Earth objects today · closest '+num(n[0].ld,1)+' LD','neos']]):''),src:[]}};

S.news=k=>{const o=NEWS[+k];if(!o)return null;const x=o.x;
  if(o.ap)return{t:'AP headline',tag:'ASSOCIATED PRESS VIA GOOGLE NEWS',feeds:['ap'],h:para(x.title)+kv([['Published',dtm(x.t)],['Age',ago(x.t)]])+
      para('Headline only: the feed carries no story text. The link opens Google News, which forwards to the AP story.',1)+go([['All headlines','newslist']]),src:[['Read the AP story',x.link]]};
  const c=NCAT[x.cat]||[up(x.cat||'news'),''],day=String(x.day||'').replace(/_/g,' ');
  return{t:'World event · '+c[0],tag:'WIKIPEDIA CURRENT EVENTS',feeds:['news'],h:para(x.t)+kv([['Category',up(x.cat||'—'),c[1]],['Listed under',day]])+
    para('Written and curated by Wikipedia editors, usually some hours behind breaking news. Text is CC BY-SA. Entries over 240 characters are cut short here.',1)+go([['All headlines','newslist']]),
    src:[['Wikipedia: '+day,'https://en.wikipedia.org/wiki/Portal:Current_events/'+encodeURIComponent(x.day)]]}};
S.newslist=()=>NEWS.length?{t:'Global headlines',tag:NEWS.length+' ITEMS · AP + WIKIPEDIA',feeds:['news','ap'],
  h:tbl([['Source'],['Headline'],['When',1]],NEWS.map((o,i)=>{const x=o.x,c=o.ap?['AP','halo']:(NCAT[x.cat]||[up(x.cat||'news').slice(0,9),'']);
    return{d:'news:'+i,c:[{t:c[0],cls:c[1],n:1},o.ap?x.title:x.t,{t:o.ap?age(Date.now()-x.t):String(x.day||'').split('_').slice(1).join(' '),n:1}]}})),src:[]}:null;

S.nws=()=>{const n=D('nws');if(!n)return null;const a=n.areas||n.top||[];
  return{t:'US weather alerts',tag:'NATIONAL WEATHER SERVICE · ACTIVE NOW',feeds:['nws'],
    h:kv([['Active alerts',num(n.total),'warn'],['Land',num(n.land),n.land>=300?'crit':n.land>=150?'warn':''],['Marine',num(n.marine)]])+
    para('Every watch, warning and advisory currently in force. Marine alerts cover coastal and offshore waters and usually outnumber land alerts; the heat index uses the land count only.',1)+
    trend('land','Land alerts, by snapshot','')+
    h3(n.areas?'By state and marine area':'Busiest areas')+tbl([['Code'],['Area'],['Kind'],['Alerts',1]],a.map(x=>({c:[{t:x[0],cls:'halo'},AREAS[x[0]]||'—',MARINE[x[0]]?'MARINE':'LAND',num(x[1])]})))+
    (n.regions&&n.regions.length?h3('By marine region')+tbl([['Code'],['Region'],['Alerts',1]],n.regions.map(x=>({c:[{t:x[0],cls:'halo'},REGIONS[x[0]]||'—',num(x[1])]}))):'')+go([['Hazard board','haz']]),
    src:[['NWS active alerts','https://www.weather.gov/alerts']]}};
S.haz=()=>{const n=D('nws'),e=eonet(),c={};e.forEach(x=>c[x.cat]=(c[x.cat]||0)+1);
  return{t:'Hazard board',tag:'NWS · NASA EONET',feeds:['nws','eonet'],
    h:(n?h3('US weather alerts')+kv([['Active',num(n.total)],['Land',num(n.land)],['Marine',num(n.marine)]])+go([['Alerts by area','nws']]):'')+
    (e.length?h3('Open natural events worldwide')+kv(Object.entries(c).sort((a,b)=>b[1]-a[1]).map(a=>[cat(a[0]),num(a[1]),a[0]==='wildfires'?'warn':'']))+go([['All','eos:all']].concat(Object.keys(c).map(x=>[cat(x),'eos:'+x]))):''),src:[]}};

S.heat=()=>{const p=heatParts(),tot=p.reduce((a,x)=>a+x[1]*x[2],0);
  return{t:'Heat index · '+Math.round(tot*100)+' / 100',tag:'HOME-BREW COMPOSITE',feeds:['quakes','kp','scales','conflict','kev','nws'].concat(CORPS.map(c=>'st_'+c[0])),
    h:para('One number for "how loud is the world right now". It is this deck\'s own formula, not an official scale: six terms, each clamped to 0–1, multiplied by a weight and added up.')+
    tbl([['Term'],['Reading'],['How it is scored'],['Score',1],['Weight',1],['Adds',1]],p.map(x=>({d:x[4],c:[{t:x[0],cls:'halo',n:1},x[3],x[5],{t:Math.round(x[1]*100)+'%',cls:x[1]>=.66?'crit':x[1]>=.33?'warn':''},Math.round(x[2]*100)+'%',num(x[1]*x[2]*100,1)]})))+
    kv([['Total',num(tot*100,1)+' / 100',tot>=.75?'crit':tot>=.5?'warn':'halo'],['Largest contributor',p.slice().sort((a,b)=>b[1]*b[2]-a[1]*a[2])[0][0]]])+
    para('The ring turns amber at 50 and red at 75. Each row opens the readings behind that term.',1)+(()=>{const cf=conflictHeat(),c=D('conflict'),two=c&&c.spots?c.spots.filter(x=>(x.heavy&&x.a>=4||x.a>=12)&&HEAT2X[x.cc]):[];return para('The conflict term counts hotspots the conflict globe draws red: heavy weapons with at least 4 reports, or at least 12 reports of any kind, in the last 24 hours. A red hotspot in the United States, Russia, India, Israel or China counts twice. Now: '+cf.red+' red, '+cf.dbl+' of them counted twice'+(two.length?' ('+two.map(x=>x.name.split(',')[0]).join(', ')+')':'')+', so '+cf.w+' ÷ 120 (it was ÷ 60 at first, which kept the term near its ceiling).',1)+para('This measures news reporting of armed conflict, not verified incidents. Hotspots in the United States are often statements made in Washington or New York about wars elsewhere, so doubling them weights talk as well as fighting. Gaza and the West Bank are doubled only where GDELT codes the place to Israel. With wars under way the term rarely falls low, so it lifts the floor of the index. The ÷ 120 scale was set on 2026-11-21 from four days of hourly readings (32 to 56 weighted) and is still provisional.',1)})(),src:[]}};
S.events=()=>{const ev=events().reverse();
  return{t:'Event stream',tag:ev.length+' EVENTS · ALL FEEDS MERGED',feeds:['quakes','eonet','kev'].concat(CORPS.map(c=>'st_'+c[0])),
    h:para('The deck shows the latest six. This is the full merged list, newest first: quakes of M4.5 and up, open natural events, the five newest exploited-vulnerability listings, any status page that is not all-clear, a jet early-warning level of 4 or 5, confirmed and measured network outages, the three latest outage stories reported in the news, and Crash Watch threshold crossings.',1)+
    tbl([['UTC'],['Event']],ev.map(x=>({d:x.d,c:[{t:evStamp(x).trim(),n:1},{t:x.tx.replace(/\s+/g,' '),cls:x.lv||''}]}))),src:[]}};

const feedRows=list=>tbl([['Feed'],['State'],['Reading age',1],['Polled',1],['Misses',1],['Endpoint']],list.map(f=>{const s=state[f.id],fails=(window.SNAP&&window.SNAP.fails&&window.SNAP.fails[f.id])||0,u=feedUrl(f);
  return{c:[{t:f.name,cls:'halo',n:1},{t:MODE[s.mode]||s.mode,cls:s.mode==='live'?'halo':s.mode==='snap'?'':'crit',n:1},{t:s.at?age(Date.now()-s.at):'--',n:1},{t:f.snapOnly||!f.every?'HOURLY SNAP':f.every>=3600?f.every/3600+' H':f.every>=60?f.every/60+' MIN':f.every+' S',n:1},{t:fails?String(fails):'',cls:fails>=6?'crit':fails?'warn':''},{h:u?ext(u.replace(/^https:\/\//,'').slice(0,58)+(u.length>66?'…':''),u):'<span class="mute">several requests</span>'}]}}));
const FEED_NOTE='"Misses" is how many hourly snapshot runs in a row failed to read the feed; a feed that misses keeps its previous reading. "Polled" is the cadence in live mode. On the hosted copy every feed is replayed from the hourly snapshot.';
S.uplink=()=>{const live=FEEDS.filter(f=>state[f.id].mode==='live').length,snapAt=window.SNAP&&window.SNAP.at;
  return{t:'Uplink · feed health',tag:FEEDS.length+' FEEDS',feeds:[],
    h:kv([['Mode',live?'LIVE POLLING':'SNAPSHOT REPLAY',live?'halo':'warn'],['Feeds live',live+' OF '+FEEDS.length],snapAt?['Snapshot captured',dtm(snapAt)]:null,snapAt?['Snapshot age',ago(snapAt),Date.now()-snapAt>9e6?'crit':'']:null])+
    para('The page polls every feed directly from the viewer\'s browser. The Ghostline server also rewrites a snapshot of every feed each hour, which the deck draws first and falls back to when a feed cannot be reached from the browser; aircraft, AP headlines, World Wire, Global Conflict and Cloudflare Radar outages come only from that snapshot.')+feedRows(FEEDS)+para(FEED_NOTE,1),src:[]}};
S.feed=k=>{const list=FEEDS.filter(f=>(f.group||f.id)===k);if(!list.length)return null;
  return{t:(GROUPS[k]||list[0].name)+' · feed',tag:'UPLINK',feeds:[],h:feedRows(list)+para(FEED_NOTE,1)+go([['All feeds','uplink']]),src:[]}};
S.chrono=()=>{const now=new Date(),s=sun(+now),z=(tz,l)=>[l,now.toLocaleString('en-GB',{timeZone:tz,weekday:'short',hour:'2-digit',minute:'2-digit'})];
  return{t:'Deck chrono',tag:'CLOCKS',feeds:[],
    h:kv([['Deck date (fiction)',(now.getUTCFullYear()+51)+'-'+String(now.getUTCMonth()+1).padStart(2,'0')+'-'+String(now.getUTCDate()).padStart(2,'0'),'halo'],['Real date, UTC',now.toISOString().slice(0,10)],['UTC',now.toISOString().slice(11,19)]])+
    para('The year on the deck is the only invented number here: the real date plus 51 years. Every other reading is real and current as of its feed.',1)+
    h3('World clocks')+kv([z('America/Los_Angeles','Pacific'),z('America/New_York','New York'),z('Europe/London','London'),z('Europe/Berlin','Berlin'),z('Asia/Dubai','Dubai'),z('Asia/Kolkata','India'),z('Asia/Shanghai','Shanghai'),z('Asia/Tokyo','Tokyo'),z('Australia/Sydney','Sydney')])+
    h3('Sun')+kv([['Overhead at',ll(s.lat,s.lon)]])+para('The subsolar point, marked by the crosshair on the map.',1),src:[]}};
S.about=()=>({t:'Ghostline // Global Overwatch',tag:'ABOUT THIS DECK',feeds:[],
  h:para('A 10000×1600 signals deck built on the ORBIT / HUD-KIT components. Every reading is a real public feed; only the year is fiction.')+
    h3('Drilling down')+para('Almost everything opens a detail sheet: any row, chip, meter, dial, readout or status light; marks on the world map; lines in the event stream; a panel\'s title bar for the full list behind that panel. Inside a sheet, rows marked ▸ open the next level, Back steps out, and Esc or a tap outside closes it.')+
    para('The globes are the exception: dragging turns them and a tap on empty sphere holds them. On the Global Conflict globe a tap on a spike opens that place; elsewhere a globe\'s detail is reached from the lists around it and the panel title.',1)+
    go([['Feed health','uplink'],['Heat index','heat'],['Crash Watch','crash'],['World Wire','wire'],['Event stream','events'],['Global event surface','map'],['Global Conflict','conflict'],['Jet early warning','ews'],['Clocks','chrono']]),src:[]});

/* ---------- the sheet itself ---------- */
const dr=$('dr'),box=$('drbox'),body=$('drb');let stack=[],opener=null,anchor=null;
function place(){const vw=innerWidth,vh=innerHeight,sc=(stage.getBoundingClientRect().width/((window.GHOSTLINE_W||10000)/2.5))||1;
  box.style.fontSize=Math.max(11.5,Math.min(sc*10*1.05,vh/46,vw/40))+'px';   /* tracks the deck's own scale, with a floor so it is always readable */
  const w=box.offsetWidth,h=box.offsetHeight,cx=anchor?anchor[0]:vw/2;
  box.style.left=Math.max(8,Math.min(vw-w-8,cx-w/2))+'px';box.style.top=Math.max(8,(vh-h)/2)+'px'}
function render(keep){const d=stack[stack.length-1];if(!d)return;const i=d.indexOf(':'),type=i<0?d:d.slice(0,i),arg=i<0?'':d.slice(i+1);let o=null;
  try{o=S[type]?S[type](arg):null}catch(e){console.warn('drill',d,e)}
  if(!o)o={t:'No longer available',tag:'',h:para('That item has dropped out of its feed since the deck drew it, or its feed has no reading.',1),feeds:[],src:[]};
  const st=keep?body.scrollTop:0;
  $('drt').textContent=o.t;$('drtag').textContent=o.tag||'';$('drback').hidden=stack.length<2;body.innerHTML=o.h;
  const seen={},fl=(o.feeds||[]).map(feedOf).filter(Boolean).filter(f=>{const k=f.group==='corp'?'corp':f.id;if(seen[k])return false;seen[k]=1;return true}).slice(0,5)
    .map(f=>{const s=state[f.id];return esc(f.group==='corp'&&o.feeds.length>1?'STATUS PAGES':up(f.name))+' · '+(MODE[s.mode]||'')+(s.at?' '+age(Date.now()-s.at):'')}).join(' &nbsp;·&nbsp; ');
  $('drf').innerHTML=(fl?`<span>${fl}</span>`:'')+(o.src||[]).map(x=>ext(x[0],x[1])).filter(Boolean).map(a=>a.replace('class="ext"','')).join('');
  $('drf').hidden=!$('drf').innerHTML;body.scrollTop=st;tabz();updCd();place()}
function open(d,from,pt){if(dr.hidden){opener=from||document.activeElement;stack=[];anchor=pt||null}
  if(stack[stack.length-1]!==d)stack.push(d);dr.hidden=false;render();$('drx').focus()}
function close(){dr.hidden=true;stack=[];if(opener&&opener.isConnected&&opener.focus)try{opener.focus()}catch(e){}opener=null}
function back(){if(stack.length>1){stack.pop();render()}else close()}
/* keyboard reach: everything drillable is a tab stop and answers Enter / Space */
function tabz(){document.querySelectorAll('[data-d]:not([tabindex])').forEach(e=>{e.tabIndex=0;if(!e.hasAttribute('role'))e.setAttribute('role','button')})}

$('drx').addEventListener('click',close);$('drback').addEventListener('click',back);
dr.addEventListener('click',e=>{if(e.target===dr)close()});
document.addEventListener('click',e=>{const t=e.target;if(!t.closest)return;
  if(t.closest('a,button,input,select,hud-globe'))return;                       /* links and buttons act as themselves; the globe keeps drag and tap-to-hold */
  if(t.closest('#mapwrap')&&!t.closest('.legend [data-d]'))return;   /* the map does its own hit-testing below */
  const el=t.closest('[data-d]');if(!el)return;open(el.dataset.d,el,[e.clientX,e.clientY])});
document.addEventListener('keydown',e=>{
  if(!dr.hidden){if(e.key==='Escape'){e.preventDefault();close();return}
    if(e.key==='Backspace'&&stack.length>1&&!/INPUT|TEXTAREA/.test(e.target.tagName)){e.preventDefault();back();return}
    if(e.key==='Tab'){const f=[...box.querySelectorAll('button:not([hidden]),a[href],[tabindex="0"]')].filter(x=>x.offsetParent);if(!f.length)return;const a=f[0],z=f[f.length-1];
      if(!box.contains(document.activeElement)){e.preventDefault();a.focus()}else if(e.shiftKey&&document.activeElement===a){e.preventDefault();z.focus()}else if(!e.shiftKey&&document.activeElement===z){e.preventDefault();a.focus()}}}
  if((e.key==='Enter'||e.key===' ')&&e.target.dataset&&e.target.dataset.d&&e.target.tagName!=='BUTTON'){e.preventDefault();const r=e.target.getBoundingClientRect();open(e.target.dataset.d,e.target,[r.left+r.width/2,r.top+r.height/2])}});

/* map: find what is under the tap, in the canvas's own pixel space so it works at any deck scale */
$('mapwrap').addEventListener('click',e=>{if(e.target.closest('.legend'))return;const r=B.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*MW,y=(e.clientY-r.top)/r.height*MH,hits=[];
  const reach=Math.max(12,14*MW/r.width);   /* about a fingertip on screen, whatever the deck's scale */
  quakes().forEach(q=>{if(q.lat>LAT_TOP||q.lat<LAT_BOT)return;const rr=5+Math.pow(Math.max(0,q.m-2.5),1.6)*4.5,d=Math.hypot(px(q.lon)-x,py(q.lat)-y);if(d<=rr+reach)hits.push({d:'quake:'+qkey(q),dist:d-rr,kind:'QUAKE',cls:magCls(q.m)||'',label:'M'+q.m.toFixed(1)+' · '+q.place,extra:age(Date.now()-q.t)+' AGO'})});
  eonet().forEach(v=>{if(v.lat>LAT_TOP||v.lat<LAT_BOT)return;const d=Math.hypot(px(v.lon)-x,py(v.lat)-y);if(d<=reach+8)hits.push({d:'eo:'+ekey(v),dist:d-8,kind:cat(v.cat),cls:v.cat==='wildfires'?'warn':'',label:v.title,extra:age(Date.now()-v.t)+' AGO'})});
  const i=D('iss');if(i){const d=Math.hypot(px(i.lon)-x,py(Math.max(LAT_BOT,Math.min(LAT_TOP,i.lat)))-y);if(d<=reach+14)hits.push({d:'iss',dist:d-14,kind:'ISS',cls:'halo',label:'International Space Station',extra:num(i.alt)+' KM UP'})}
  const s=sun(Date.now()),ds=Math.hypot(px(s.lon)-x,py(s.lat)-y);if(ds<=reach+18)hits.push({d:'chrono',dist:ds-18,kind:'SUN',cls:'halo',label:'Subsolar point',extra:''});
  hits.sort((a,b)=>a.dist-b.dist);const pt=[e.clientX,e.clientY];
  if(!hits.length)open('map',$('mapwrap'),pt);else if(hits.length===1)open(hits[0].d,$('mapwrap'),pt);else{PICK=hits.slice(0,14);open('pick',$('mapwrap'),pt)}});

window.DRILL={S,kv,h3,para,ext,go,tbl,line,bars,trend,dtm,ago,num1:v=>num(v,1),open};   /* market.js adds its own sheets through this */
addEventListener('resize',()=>{if(!dr.hidden)place()});
setInterval(tabz,2000);tabz();
/* keep an open sheet current in live mode, unless the reader is selecting text or has focus on a row inside it */
setInterval(()=>{if(dr.hidden||String(getSelection()))return;if(body.contains(document.activeElement))return;render(true)},30000);
})();
