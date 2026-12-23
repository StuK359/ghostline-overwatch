// Ghostline: Global Overwatch Demo — snapshot refresher.
// Usage: node refresh.js <previous snapshot.js or -> <output snapshot.js>
// v1.8: adds the Apocalypse Early Warning System (ews, ewsh): business jets airborne against a forecast.
// v1.7: records the count of red conflict hotspots (hist.cred) and the weighted count the heat index uses (hist.credw: US, Russia, India, Israel, China twice).
// v1.6: adds confirmed outages from Cloudflare Radar (token from CF_RADAR_TOKEN or radar-token.txt; never written out).
// v1.5: Hacker News feed replaced by the net-outage feed (IODA country outage events and alerts).
// v1.4: adds the conflict feed (GDELT event exports, 24 h, filtered to armed actors and heavy-weapons events). Needs unzip.
// v1.3: adds the World Wire feed (nine RSS feeds, read with the World Wire server's own rules).
// v1.2: also captures the extra fields the deck's drill-down sheets show, and a rolling history (SNAP.hist).
// Fetches every public feed with curl, parses it exactly as the page does, and writes window.SNAP.
// A feed that fails keeps its previous reading and timestamp, and its failure streak is counted in SNAP.fails.
// Exit 0 = safe to publish. Exit 2 (too few feeds) or 3 (bad output) = nothing written, do not publish.
const fs=require('fs'),cp=require('child_process'),path=require('path');

// Optional free NASA API key (https://api.nasa.gov/) from NASA_API_KEY or nasa-key.txt beside this script; else the shared, rate-limited DEMO_KEY.
const NASA_KEY=(()=>{let k=process.env.NASA_API_KEY||'';if(!k)try{k=fs.readFileSync(path.join(__dirname,'nasa-key.txt'),'utf8')}catch(e){}k=k.trim().replace(/[^A-Za-z0-9]/g,'');return k||'DEMO_KEY'})();
const CORPS=[['Cloudflare','www.cloudflarestatus.com'],['GitHub','www.githubstatus.com'],['OpenAI','status.openai.com'],['Discord','discordstatus.com'],['Reddit','www.redditstatus.com'],['Dropbox','status.dropbox.com'],['DigitalOcean','status.digitalocean.com'],['Twilio','status.twilio.com'],['npm','status.npmjs.org'],['Atlassian','status.atlassian.com']];
const parseCE=(html,day)=>{const out=[];let cat='';const re=/<p>\s*<b>([^<]+)<\/b>|<li>((?:(?!<li>|<ul>|<\/li>)[\s\S])*)<\/li>/g;let m;
  const txt=h=>h.replace(/<[^>]+>/g,'').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#0?39;|&apos;/g,"'").replace(/&nbsp;|&#160;/g,' ').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/\s+/g,' ').trim();
  while((m=re.exec(html))){if(m[1]){cat=txt(m[1]);continue}const t=txt(m[2]).replace(/\s*(\([^()]*\)\s*)+$/,'').trim();if(t.length>30)out.push({cat,t:t.length>240?t.slice(0,239)+'…':t,day})}return out};
const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
const utc=s=>Date.parse(/Z$|[+-]\d\d:?\d\d$/.test(s)?s:s.replace(' ','T')+'Z');
const clip=(s,n)=>{s=String(s==null?'':s).replace(/\s+/g,' ').trim();return s.length>n?s.slice(0,n-1)+'…':s};
const FEEDS=[
 {id:'quakes',name:'USGS',every:60,url:'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson',
  parse:j=>j.features.map(f=>({m:f.properties.mag,place:f.properties.place||'unknown',t:f.properties.time,lon:f.geometry.coordinates[0],lat:f.geometry.coordinates[1],depth:f.geometry.coordinates[2],id:f.id,mt:f.properties.magType,felt:f.properties.felt||0,tsu:f.properties.tsunami?1:0,alert:f.properties.alert||'',sig:f.properties.sig,type:f.properties.type})).filter(q=>q.m!=null).sort((a,b)=>b.t-a.t).slice(0,150)},
 {id:'kp',group:'noaa',name:'NOAA Kp',every:900,url:'https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json',
  parse:j=>j.slice(-44).map(r=>({t:utc(r.time_tag),kp:+r.Kp}))},
 {id:'scales',group:'noaa',name:'Scales',every:300,url:'https://services.swpc.noaa.gov/products/noaa-scales.json',
  parse:j=>({R:+j[0].R.Scale||0,S:+j[0].S.Scale||0,G:+j[0].G.Scale||0,flare:+(j[1]&&j[1].R.MinorProb)||0,xflare:+(j[1]&&j[1].R.MajorProb)||0,
   fc:[1,2,3].map(k=>j[k]).filter(Boolean).map(x=>({d:x.DateStamp,rm:+x.R.MinorProb||0,rx:+x.R.MajorProb||0,sp:+x.S.Prob||0,g:+x.G.Scale||0}))})},
 {id:'wind',group:'noaa',name:'Wind',every:120,url:'https://services.swpc.noaa.gov/products/summary/solar-wind-speed.json',
  parse:j=>({speed:+j[0].proton_speed})},
 {id:'plasma',group:'noaa',name:'Wind 24h',every:1800,url:'https://services.swpc.noaa.gov/json/rtsw/rtsw_wind_1m.json',
  parse:j=>{const a=j.filter(r=>r.active&&r.proton_speed>0).map(r=>[utc(r.time_tag),+r.proton_speed]).sort((x,y)=>x[0]-y[0]);if(!a.length)return null;const v=a.filter(r=>r[0]>=a[a.length-1][0]-864e5).map(r=>r[1]),k=Math.max(1,Math.floor(v.length/64)),o=[];for(let i=v.length-1;i>=0&&o.length<64;i-=k)o.unshift(Math.round(v[i]));return o}},
 {id:'mag',group:'noaa',name:'IMF',every:120,url:'https://services.swpc.noaa.gov/products/summary/solar-wind-mag-field.json',
  parse:j=>({bt:+j[0].bt,bz:+j[0].bz_gsm})},
 {id:'iss',name:'ISS',every:10,url:'https://api.wheretheiss.at/v1/satellites/25544',
  parse:j=>({lat:j.latitude,lon:j.longitude,alt:j.altitude,vel:j.velocity,vis:j.visibility,fp:j.footprint})},
 {id:'eonet',name:'EONET',every:1800,url:'https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=60',
  parse:j=>j.events.map(e=>{const g=e.geometry[e.geometry.length-1];return g&&g.type==='Point'?{title:e.title,cat:e.categories[0].id,t:utc(g.date),lon:g.coordinates[0],lat:g.coordinates[1],id:e.id,cn:e.categories[0].title,src:e.sources&&e.sources[0]&&e.sources[0].url,sid:e.sources&&e.sources[0]&&e.sources[0].id,mag:g.magnitudeValue,mu:g.magnitudeUnit,n:e.geometry.length,t0:utc(e.geometry[0].date)}:null}).filter(Boolean)},
 {id:'kev',name:'KEV',every:21600,url:'https://raw.githubusercontent.com/cisagov/kev-data/develop/known_exploited_vulnerabilities.json',
  parse:j=>{const v=j.vulnerabilities.slice().sort((a,b)=>a.dateAdded<b.dateAdded?1:-1);const cut=new Date(Date.parse(v[0].dateAdded)-6*864e5).toISOString().slice(0,10);
   return{count:j.count||v.length,ver:j.catalogVersion,wk:v.filter(x=>x.dateAdded>=cut).length,items:v.slice(0,12).map(x=>({cve:x.cveID,vendor:x.vendorProject,product:x.product,name:x.vulnerabilityName,added:x.dateAdded,ransom:x.knownRansomwareCampaignUse==='Known',desc:clip(x.shortDescription,420),act:clip(x.requiredAction,260),due:x.dueDate,cwes:(x.cwes||[]).slice(0,4)}))}}},
 {id:'fees',group:'chain',name:'mempool',every:60,url:'https://mempool.space/api/v1/fees/recommended',
  parse:j=>({fast:j.fastestFee,half:j.halfHourFee,hour:j.hourFee,eco:j.economyFee,min:j.minimumFee})},
 {id:'height',group:'chain',name:'BTC tip',every:60,text:true,url:'https://mempool.space/api/blocks/tip/height',parse:t=>({h:+t})},
 {id:'mempool',group:'chain',name:'Backlog',every:120,url:'https://mempool.space/api/mempool',parse:j=>({count:j.count,vsize:j.vsize,fee:j.total_fee})},
 {id:'blocks',group:'chain',name:'Blocks',every:300,url:'https://mempool.space/api/v1/blocks',
  parse:j=>j.slice(0,6).map(b=>({h:b.height,t:b.timestamp*1000,tx:b.tx_count,size:b.size,pool:b.extras&&b.extras.pool&&b.extras.pool.name,med:b.extras&&b.extras.medianFee}))},
 /* a status page that is not all-clear also has its open incidents read, for the drill-down */
 ...CORPS.map(c=>({id:'st_'+c[0],name:c[0],group:'corp',every:180,load:async get=>{const j=await get('https://'+c[1]+'/api/v2/status.json'),o={ind:j.status.indicator,desc:j.status.description,upd:j.page&&utc(j.page.updated_at)};
   if(o.ind!=='none')try{const u=await get('https://'+c[1]+'/api/v2/incidents/unresolved.json');
     o.inc=u.incidents.slice(0,4).map(i=>({name:clip(i.name,160),status:i.status,impact:i.impact,started:utc(i.started_at||i.created_at),updated:utc(i.updated_at),link:i.shortlink,body:clip(i.incident_updates&&i.incident_updates[0]&&i.incident_updates[0].body,380),comps:(i.components||[]).slice(0,6).map(x=>clip(x.name,40))}))}catch(e){}
   return o}})),
 {id:'nws',name:'NWS',every:300,url:'https://api.weather.gov/alerts/active/count',
  parse:j=>{const a=Object.entries(j.areas||{}).sort((a,b)=>b[1]-a[1]);return{total:j.total,land:j.land,marine:j.marine,top:a.slice(0,4),areas:a.slice(0,30),regions:Object.entries(j.regions||{}).sort((a,b)=>b[1]-a[1])}}},
 /* Net outages: IODA (Georgia Tech) country-level outage events for the last 24 h, and its alerts for the last 14 days, which give the size of each drop.
    An event is "on" when it runs to the end of the window. A country's lead event is its largest ongoing one, else its most recently ended one. */
 {id:'outage',name:'IODA',every:1800,load:async get=>{const u=Math.floor(Date.now()/1000),B='https://api.ioda.inetintel.cc.gatech.edu/v2/outages/',q=(d,e)=>'?from='+(u-d*86400)+'&until='+(u-(e||0)*86400)+'&entityType=country&limit=';
   const ev=(await get(B+'events'+q(1)+'400')).data,a1=(await get(B+'alerts'+q(7)+'5000')).data,a2=(await get(B+'alerts'+q(14,7)+'5000')).data;if(!Array.isArray(ev)||!Array.isArray(a1)||!Array.isArray(a2))throw new Error('no outage data');
   const al=a2.concat(a1);   /* two 7-day requests: IODA refuses a limit above 5000, and a cut-off answer would lose the newest alerts */
   const by={};
   ev.forEach(e=>{const cc=String(e.location||'').split('/')[1],s=+e.start,dur=+e.duration||0;if(!/^[A-Z]{2}$/.test(cc||'')||!isFinite(s))return;const en=s+dur,on=en>=u-1800?1:0;
     let drop=null,val=null,base=null;
     al.forEach(a=>{if(a.entity&&a.entity.code===cc&&a.datasource===e.datasource&&a.level!=='normal'&&a.time>=s-900&&a.time<=en+900&&a.historyValue>0){const x=Math.max(0,1-a.value/a.historyValue);if(drop==null||x>drop){drop=x;val=a.value;base=a.historyValue}}});
     const c=by[cc]||(by[cc]={cc,name:clip(e.location_name||cc,40),ev:[]});c.ev.push({src:String(e.datasource||''),s:s*1000,dur,on,drop:drop==null?null:+drop.toFixed(4),val,base})});
   const list=Object.values(by).map(c=>{c.ev.sort((a,b)=>b.on-a.on||(b.on?(b.drop||0)-(a.drop||0):(b.s+b.dur*1000)-(a.s+a.dur*1000)));const p=c.ev[0];
     return{cc:c.cc,name:c.name,on:p.on,src:p.src,s:p.s,dur:p.dur,drop:p.drop,val:p.val,base:p.base,n:c.ev.length,al:al.filter(a=>a.entity&&a.entity.code===c.cc&&a.level!=='normal'&&a.time>=u-86400).length,ev:c.ev.slice(0,6)}});
   list.sort((a,b)=>b.on-a.on||(b.on?(b.drop||0)-(a.drop||0):(b.s+b.dur*1000)-(a.s+a.dur*1000)));
   return{at:u*1000,on:list.filter(x=>x.on).length,big:list.filter(x=>x.on&&x.drop>=.15).length,list:list.slice(0,60)}}},
 {id:'launch',name:'Launches',every:1800,url:'https://ll.thespacedevs.com/2.2.0/launch/upcoming/?limit=6',
  parse:j=>j.results.map(l=>({name:l.name,net:utc(l.net),provider:l.launch_service_provider&&l.launch_service_provider.name,pad:l.pad&&l.pad.location&&l.pad.location.name,status:l.status&&l.status.abbrev,id:l.id,st:l.status&&l.status.name,rocket:l.rocket&&l.rocket.configuration&&l.rocket.configuration.full_name,mission:l.mission&&l.mission.name,type:l.mission&&l.mission.type,orbit:l.mission&&l.mission.orbit&&l.mission.orbit.name,desc:clip(l.mission&&l.mission.description,460),ws:l.window_start&&utc(l.window_start),we:l.window_end&&utc(l.window_end)}))},
 {id:'tor',name:'Tor',every:3600,url:'https://onionoo.torproject.org/summary?limit=1&running=true',
  parse:j=>({relays:(j.relays_truncated||0)+j.relays.length,bridges:(j.bridges_truncated||0)+j.bridges.length})},
 {id:'neo',name:'NeoWs',every:21600,url:()=>{const d=new Date().toISOString().slice(0,10);return'https://api.nasa.gov/neo/rest/v1/feed?start_date='+d+'&end_date='+d+'&api_key='+encodeURIComponent(NASA_KEY)},
  parse:j=>{const k=Object.keys(j.near_earth_objects)[0];return j.near_earth_objects[k].map(o=>{const c=o.close_approach_data[0];return{name:o.name,ld:+c.miss_distance.lunar,dia:o.estimated_diameter.meters.estimated_diameter_max,haz:o.is_potentially_hazardous_asteroid,dmin:o.estimated_diameter.meters.estimated_diameter_min,km:+c.miss_distance.kilometers,kps:+c.relative_velocity.kilometers_per_second,t:c.epoch_date_close_approach,h:o.absolute_magnitude_h,url:o.nasa_jpl_url,total:j.element_count}}).sort((a,b)=>a.ld-b.ld).slice(0,8)}},
 {id:'news',name:'Wiki news',every:900,load:async get=>{let out=[];
   for(let k=0;k<3&&out.length<18;k++){const d=new Date(Date.now()-k*864e5),pg=d.getUTCFullYear()+'_'+MONTHS[d.getUTCMonth()]+'_'+d.getUTCDate();
     try{const j=await get('https://en.wikipedia.org/w/api.php?action=parse&page=Portal:Current_events/'+pg+'&prop=text&format=json&formatversion=2&origin=*');if(j&&j.parse)out=out.concat(parseCE(j.parse.text,pg))}catch(e){}}
   if(!out.length)throw new Error('no news');return out.slice(0,18)}},
 {id:'ap',name:'AP via Google',every:3600,text:true,snapOnly:true,url:'https://news.google.com/rss/search?q=when:24h+site:apnews.com&hl=en-US&gl=US&ceid=US:en',
  parse:x=>{const un=h=>h.replace(/<!\[CDATA\[|\]\]>/g,'').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#0?39;|&apos;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/\s+/g,' ').trim(),o=[];
   x.split('<item>').slice(1).forEach(it=>{const g=k=>{const m=it.match(new RegExp('<'+k+'[^>]*>([\\s\\S]*?)</'+k+'>'));return m?un(m[1]):''};const title=g('title').replace(/\s+-\s+AP News$/,''),t=Date.parse(g('pubDate')),link=g('link');
     if(title&&isFinite(t)&&title.split(' ').length>=9&&!/\||Results|Scores/.test(title))o.push({title:title.length>200?title.slice(0,199)+'…':title,t,link:/^https:\/\/news\.google\.com\//.test(link)?link:''})});
   if(!o.length)throw new Error('no items');return o.sort((a,b)=>b.t-a.t).slice(0,9)}},
 {id:'dshield',name:'DShield',group:'dshield',every:1800,load:async get=>{
   const src=(await get('https://isc.sans.edu/api/sources/attacks/100?json')).filter(x=>x&&x.ip).slice(0,100),geo={};
   for(let i=0;i<src.length;i+=50){const g=await get('https://get.geojs.io/v1/ip/geo.json?ip='+src.slice(i,i+50).map(x=>x.ip).join(','));(Array.isArray(g)?g:[g]).forEach(x=>{geo[x.ip]=x})}
   const loc={},cc={};let n=0;
   src.forEach(s=>{const g=geo[s.ip];if(!g)return;const la=+g.latitude,lo=+g.longitude;if(!isFinite(la)||!isFinite(lo))return;n++;const c=g.country_code||'??',k=la.toFixed(1)+','+lo.toFixed(1);
     const L=loc[k]||(loc[k]={lat:+la.toFixed(2),lon:+lo.toFixed(2),cc:c,cn:clip(g.country||'',40),n:0,attacks:0});L.n++;L.attacks+=+s.attacks||0;
     const C=cc[c]||(cc[c]={cc:c,n:0,attacks:0});C.n++;C.attacks+=+s.attacks||0});
   if(!n)throw new Error('no geo');
   return{n,pts:Object.values(loc).sort((a,b)=>b.attacks-a.attacks),top:Object.values(cc).sort((a,b)=>b.attacks-a.attacks).slice(0,5)}}},
 {id:'ports',name:'Ports',group:'dshield',every:1800,url:'https://isc.sans.edu/api/topports/records/10?json',
  parse:j=>Object.values(j).filter(x=>x&&x.targetport!=null).slice(0,10).map(x=>({port:+x.targetport,records:+x.records,sources:+x.sources,targets:+x.targets}))},
 {id:'infocon',name:'Infocon',group:'dshield',every:1800,url:'https://isc.sans.edu/api/infocon?json',parse:j=>({status:String(j.status||'')})},
 /* World Wire (modelled on the author's separate self-hosted news wire, not included here): nine seed feeds, polled with its rules.
    Up to 50 entries a feed; entries with no date are skipped; a link already seen from another source is dropped;
    honest feed-reader user-agent first, one retry with a browser one (NPR refuses browser-shaped agents, CBC resets bot-shaped ones).
    RSS cannot be read from a browser page, so this feed is filled by the hourly snapshot only. */
 {id:'wire',name:'World Wire',every:3600,snapOnly:true,load:async(get,text)=>{
   const SRC=[['bbc','BBC World','https://feeds.bbci.co.uk/news/world/rss.xml'],['grd','Guardian','https://www.theguardian.com/world/rss'],['ajz','Al Jazeera','https://www.aljazeera.com/xml/rss/all.xml'],['npr','NPR World','https://feeds.npr.org/1004/rss.xml'],['dw','DW','https://rss.dw.com/rdf/rss-en-world'],['f24','France 24','https://www.france24.com/en/rss'],['cnn','CNN World','http://rss.cnn.com/rss/edition_world.rss'],['abc','ABC Australia','https://www.abc.net.au/news/feed/51120/rss.xml'],['cbc','CBC World','https://www.cbc.ca/webfeed/rss/rss-world']];
   const UAS=['world-wire/1.1 (+personal aggregator)','Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) world-wire/1.1'];
   const un=h=>String(h||'').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/<[^>]*>/g,' ').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/<[^>]*>/g,' ').replace(/&quot;|&#0?34;/g,'"').replace(/&#0?39;|&#x27;|&apos;/g,"'").replace(/&#8217;/g,'\u2019').replace(/&#8216;/g,'\u2018').replace(/&#8220;/g,'\u201c').replace(/&#8221;/g,'\u201d').replace(/&nbsp;|&#160;/g,' ').replace(/&#0?38;|&amp;/g,'&').replace(/\s+/g,' ').trim();
   const tag=(x,names)=>{for(const k of names){const m=x.match(new RegExp('<'+k+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+k+'>'));if(m&&m[1].trim())return m[1]}return''};
   const now=Date.now(),seen={},all=[],src=[];
   for(const [slug,name,url] of SRC){let xml=null,err='';
     for(const ua of UAS){try{xml=await text(url,ua);break}catch(e){const m=String((e&&e.stderr)||e||'').match(/error: (\d{3})/);err=m?'http '+m[1]:/timed out/i.test(String(e&&e.stderr))?'timeout':'fetch error';if(err==='http 429')break}}
     if(xml==null){src.push({slug,name,ok:0,status:err,n:0,newest:0});continue}
     const parts=xml.split(/<(?:item|entry)(?=[\s>])/).slice(1,51);let n=0,newest=0;
     if(!parts.length){src.push({slug,name,ok:0,status:'parse error',n:0,newest:0});continue}
     for(const it of parts){const title=un(tag(it,['title']));if(!title)continue;
       let link=un(tag(it,['link']));if(!link){const m=it.match(/<link[^>]*href="([^"]+)"/);link=m?un(m[1]):''}if(!link)continue;
       const t=Date.parse(un(tag(it,['pubDate','dc:date','published','updated'])));if(!isFinite(t))continue;   /* undated entries are skipped, as the server does: they are mostly injected ads */
       if(seen[link]&&seen[link]!==slug)continue;seen[link]=slug;
       if(t>now+6e5)continue;n++;if(t>newest)newest=t;
       all.push({s:slug,t:clip(title,200),l:/^https?:\/\/[^\s"'<>]+$/.test(link)?link:'',d:clip(un(tag(it,['description','summary','content:encoded'])),200),p:t})}
     src.push({slug,name,ok:1,status:'ok',n,newest,d24:all.filter(x=>x.s===slug&&x.p>now-864e5).length})}
   if(!all.length)throw new Error('no wire items');
   all.sort((a,b)=>b.p-a.p);const hours=[];for(let h=23;h>=0;h--)hours.push(all.filter(x=>x.p>now-(h+1)*36e5&&x.p<=now-h*36e5).length);
   return{items:all.slice(0,80),src,hours,total:all.length,day:all.filter(x=>x.p>now-864e5).length}}},
 /* Apocalypse Early Warning System (Kyle McDonald, MIT): business jets airborne against a forecast, every half hour.
    ews = the current reading, a few hundred bytes, made for other programs to read. ewsh = the last 7 days of counts and forecasts,
    cut from a file of about 230 KB, so only the hourly snapshot fetches it. Totals only: the file's individual aircraft are never kept. */
 {id:'ews',group:'ews',name:'Jet EWS',every:900,url:'https://pub-49bb6a6f314c47be9b481c25e5f6ca9e.r2.dev/signal.json',
  parse:j=>{const d={ready:j.ready===true,t:Date.parse(j.sampledAt),n:+j.count,exp:+j.expected,x:+j.excess,thr:+j.threshold,lv:+j.level};
   if(![d.t,d.n,d.exp,d.x,d.thr].every(isFinite)||!(d.lv>=1&&d.lv<=5))throw new Error('unexpected EWS answer');return d}},
 {id:'ewsh',group:'ews',name:'Jet EWS 7 d',every:3600,snapOnly:true,url:'https://pub-49bb6a6f314c47be9b481c25e5f6ca9e.r2.dev/dashboard.json',
  parse:j=>{const a=j.trends.archive,n=a.c.length,k=Math.min(336,n),r=v=>v==null||!isFinite(v)?null:Math.round(v);if(k<48||a.p.length!==n)throw new Error('unexpected EWS archive');
   return{t1:Date.parse(j.current.asOf),step:18e5,c:a.c.slice(n-k).map(r),p:a.p.slice(n-k).map(r),fleet:+j.cohort.trackedCount||null}}},
 {id:'air',name:'OpenSky',every:0,url:null,parse:x=>x}
];


/* ---------- conflicts (GDELT) ----------
   GDELT codes world news into events with the CAMEO scheme, located by place. Coding is automatic, so it misfires
   (a "fight" in a sports report); these rules keep only what is most likely to be armed conflict:
   - root codes 18 (assault), 19 (fight), 20 (mass violence), with a place to put it;
   - and either an armed actor on one side (military, rebels, insurgents, separatists, unidentified armed forces)
     or a heavy-weapons code (artillery, air strike, bombing, mass violence, ceasefire violation);
   - and a place shows only once at least two different articles report it. */
const CAMEO={180:'Unconventional violence',181:'Abduction or hostage-taking',182:'Physical assault',1821:'Sexual assault',1822:'Torture',1823:'Killing by physical assault',183:'Bombing',1831:'Suicide bombing',1832:'Vehicle bombing',1833:'Roadside bombing',1834:'Location bombing',184:'Use as human shield',185:'Assassination attempt',186:'Assassination',190:'Conventional military force',191:'Blockade or movement restriction',192:'Occupation of territory',193:'Small arms and light weapons',194:'Artillery and tanks',195:'Aerial weapons (air or drone strikes)',196:'Ceasefire violation',200:'Unconventional mass violence',201:'Mass expulsion',202:'Mass killing',203:'Ethnic cleansing',204:'Weapons of mass destruction'};
const KIND=c=>{c=String(c);if(c==='195')return'AIR';if(/^183/.test(c))return'BOMB';if(c==='194')return'ARTY';if(/^20/.test(c))return'MASS';if(c==='196')return'CEASEFIRE';if(c==='186'||c==='185')return'ASSASSIN';if(/^19/.test(c))return'CLASH';return'ASSAULT'};
const HEAVY=new Set(['194','195','183','1831','1832','1833','1834','196','200','201','202','203','204']);
const ARMED=/(MIL|REB|INS|SEP|UAF)/;
function linkTitle(u){try{const x=new URL(u),host=x.hostname.replace(/^www\./,'');const seg=x.pathname.split('/').filter(Boolean).map(s=>decodeURIComponent(s).replace(/\.(s?html?|php|aspx?|cms)$/i,''));
  let best='';for(const s of seg){const w=s.replace(/[-_+]+/g,' ').replace(/\b[0-9a-f]{8,}\b|\b\d{5,}\b/gi,'').replace(/\s+/g,' ').trim();if(w.split(' ').length>best.split(' ').length)best=w}
  return{host,t:best.split(' ').length>=3?best.charAt(0).toUpperCase()+best.slice(1,110):''}}catch(e){return{host:'',t:''}}}
function conflicts(){
  const dir=path.join(__dirname,'gdelt-cache');fs.mkdirSync(dir,{recursive:true});
  const lu=get('https://data.gdeltproject.org/gdeltv2/lastupdate.txt').match(/gdeltv2\/(\d{14})\.export\.CSV\.zip/);if(!lu)throw new Error('lastupdate.txt unreadable');
  const p=s=>Date.UTC(+s.slice(0,4),+s.slice(4,6)-1,+s.slice(6,8),+s.slice(8,10),+s.slice(10,12),+s.slice(12,14));
  const end=p(lu[1]),stamps=[];for(let i=0;i<96;i++){const d=new Date(end-i*9e5);stamps.push(d.toISOString().replace(/[-:T]/g,'').slice(0,14))}
  const keepSet=new Set(stamps.map(s=>s+'.zip'));for(const f of fs.readdirSync(dir))if(!keepSet.has(f))try{fs.unlinkSync(path.join(dir,f))}catch(e){}
  const need=stamps.filter(s=>!fs.existsSync(path.join(dir,s+'.zip')));
  for(let i=0;i<need.length;i+=24){const args=['-sS','-Z','--parallel-max','8','-m','60','--connect-timeout','10','-A',UA];
    need.slice(i,i+24).forEach(s=>args.push('-f','-o',path.join(dir,s+'.zip.part'),'https://data.gdeltproject.org/gdeltv2/'+s+'.export.CSV.zip'));
    try{cp.execFileSync('curl',args,{stdio:['ignore','ignore','pipe']})}catch(e){}   /* a missing file (GDELT skips some) fails alone; the rest are kept */
    need.slice(i,i+24).forEach(s=>{const f=path.join(dir,s+'.zip');try{if(fs.statSync(f+'.part').size>200)fs.renameSync(f+'.part',f);else fs.unlinkSync(f+'.part')}catch(e){}})}
  const have=stamps.filter(s=>fs.existsSync(path.join(dir,s+'.zip')));if(have.length<8)throw new Error('only '+have.length+' GDELT files');
  const seen=new Set(),spots=new Map(),kinds={},bins=24;let events=0;const urlsAll=new Set();
  for(const s of have){let txt;try{txt=cp.execFileSync('unzip',['-p',path.join(dir,s+'.zip')],{encoding:'utf8',maxBuffer:64*1024*1024,stdio:['ignore','pipe','ignore']})}catch(e){continue}
    for(const line of txt.split('\n')){const r=line.split('\t');if(r.length<61)continue;
      const root=r[28],code=r[26];if(root!=='18'&&root!=='19'&&root!=='20')continue;
      const lat=+r[56],lon=+r[57];if(!r[56]||!r[57]||!isFinite(lat)||!isFinite(lon)||(lat===0&&lon===0))continue;
      if(!(ARMED.test(r[5])||ARMED.test(r[15])||HEAVY.has(code)))continue;
      if(seen.has(r[0]))continue;seen.add(r[0]);
      const key=r[58]||r[52];let sp=spots.get(key);
      if(!sp){sp={name:r[52]||'Unnamed place',cc:r[53],gt:+r[51]||0,lat,lon,n:0,m:0,urls:new Map(),k:{},codes:{},act:{},h:new Array(bins).fill(0),first:Infinity,last:0};spots.set(key,sp)}
      const t=p(r[59]),men=+r[31]||0,kd=KIND(code);sp.n++;sp.m+=men;sp.k[kd]=(sp.k[kd]||0)+1;sp.codes[code]=(sp.codes[code]||0)+1;
      [r[6],r[16]].forEach(a=>{if(a)sp.act[a]=(sp.act[a]||0)+1});
      const b=Math.floor((end-t)/36e5);if(b>=0&&b<bins)sp.h[bins-1-b]++;if(t<sp.first)sp.first=t;if(t>sp.last)sp.last=t;
      const u=r[60];if(/^https?:\/\//.test(u)){const o=sp.urls.get(u)||{u,m:0,t};o.m+=men;sp.urls.set(u,o)}
      events++}}
  const top=(o,n)=>Object.entries(o).sort((a,b)=>b[1]-a[1]).slice(0,n);
  let out=[...spots.values()].filter(s=>s.urls.size>=2);
  out.forEach(s=>{s.a=s.urls.size;s.heavy=Object.keys(s.codes).some(c=>HEAVY.has(c))});
  out.sort((a,b)=>b.a-a.a||b.m-a.m);out=out.slice(0,60);
  const ids=new Set();
  const spotsOut=out.map(s=>{let id=(s.name.split(',')[0]||'x').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,24)||'place';while(ids.has(id))id+='-2';ids.add(id);
    Object.entries(s.k).forEach(([k,v])=>{kinds[k]=(kinds[k]||0)+v});s.urls.forEach(o=>urlsAll.add(o.u));
    const links=[...s.urls.values()].sort((a,b)=>b.m-a.m||b.t-a.t).slice(0,5).map(o=>{const lt=linkTitle(o.u);return{u:o.u,h:lt.host,t:lt.t,at:o.t}});
    return{id,name:s.name,cc:s.cc,prec:s.gt===1?'country':s.gt===2||s.gt===5?'region':'city',lat:+s.lat.toFixed(3),lon:+s.lon.toFixed(3),n:s.n,a:s.a,m:s.m,heavy:s.heavy,
      k:s.k,codes:top(s.codes,6),actors:top(s.act,6),h:s.h,first:s.first,last:s.last,links}});
  if(!spotsOut.length)throw new Error('no conflict spots');
  return{end,files:have.length,expected:96,events,articles:urlsAll.size,spots:spotsOut,kinds,countries:new Set(spotsOut.map(s=>s.cc).filter(Boolean)).size}}

/* ---------- confirmed outages (Cloudflare Radar) ----------
   Radar's outage annotations: outages Cloudflare's team has confirmed, each with a cause and a scope. Last 14 days.
   Needs a Cloudflare API token, read from the environment (CF_RADAR_TOKEN) or from radar-token.txt beside this script.
   The token goes to curl on stdin, so it is never in a command line, an error message or the snapshot. */
function radar(tok){
  const txt=cp.execFileSync('curl',['-sS','-f','-m','40','--connect-timeout','10','--compressed','-A',UA,'-K','-','https://api.cloudflare.com/client/v4/radar/annotations/outages?limit=100&dateRange=14d&format=json'],
    {input:'header = "Authorization: Bearer '+tok.replace(/[^A-Za-z0-9_.\-]/g,'')+'"\n',encoding:'utf8',maxBuffer:16*1024*1024,stdio:['pipe','pipe','pipe']});
  const j=JSON.parse(txt);if(!j.success||!j.result||!Array.isArray(j.result.annotations))throw new Error('unexpected Radar answer');
  const items=j.result.annotations.map(x=>{const en=x.entities||[],o=x.outage||{},nm=t=>en.filter(e=>e.entityType===t&&e.entityName).map(e=>e.entityName);
    const geo=nm('GEOLOCATION'),as=nm('AS'),loc=(x.locationsDetails||[]).map(l=>l.name).filter(Boolean),org=(x.originsDetails||[]).map(l=>l.name).filter(Boolean);
    const plat=org.length?org[0].split(' ').slice(0,-1).join(' ')||org[0]:'';
    const who=o.outageType==='PLATFORM'&&plat?plat:o.outageType==='NETWORK'&&as.length?as[0]:geo[0]||loc[0]||as[0]||plat||'Unnamed';
    const cc=(x.locations&&x.locations[0])||(en.find(e=>e.entityLocation)||{}).entityLocation||'',s=Date.parse(x.startDate),e=x.endDate?Date.parse(x.endDate):null,l=String(x.linkedUrl||'');
    return{id:String(x.id).replace(/[^A-Za-z0-9_-]/g,''),s,e:isFinite(e)?e:null,who:clip(who,48),cc:/^[A-Z]{2}$/.test(cc)?cc:'',cause:String(o.outageCause||'UNKNOWN'),type:String(o.outageType||''),
      nets:as.slice(0,4).map(a=>clip(a,40)),places:geo.concat(loc).slice(0,4).map(a=>clip(a,48)),regions:org.length,desc:clip(x.description,400),
      link:/^https:\/\/(x\.com|twitter\.com|radar\.cloudflare\.com|blog\.cloudflare\.com)\/[^\s"'<>]*$/.test(l)?l:''}}).filter(x=>x.id&&isFinite(x.s)).sort((a,b)=>b.s-a.s).slice(0,30);
  return{days:14,open:items.filter(x=>x.e==null).length,items}}

const [prevPath,outPath]=process.argv.slice(2);
let prev={at:0,ats:{},data:{},fails:{},hist:{}};
try{if(prevPath&&prevPath!=='-'){const t=fs.readFileSync(prevPath,'utf8');const p=JSON.parse(t.slice(t.indexOf('{'),t.lastIndexOf('}')+1));prev={at:p.at||0,ats:p.ats||{},data:p.data||{},fails:p.fails||{},hist:p.hist||{}}}}catch(e){console.log('no usable previous snapshot:',e.message)}
const T0=Date.now(),UA='GhostlineOverwatchDeck/1.3 (personal dashboard; hourly snapshot)';
const sleep=ms=>Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,ms);
// One request: 40 s cap. Rate limits (429), 5xx and network errors are retried up to twice, unless the whole run has passed 4 minutes.
const get=(u,ua)=>{let err;for(let i=0;i<3;i++){try{return cp.execFileSync('curl',['-sS','-f','-m','40','--connect-timeout','10','--compressed','-L','-A',ua||UA,u],{encoding:'utf8',maxBuffer:64*1024*1024,stdio:['ignore','pipe','pipe']})}
  catch(e){err=e;const m=String(e.stderr||'');if(i===2||Date.now()-T0>24e4||!/ 429| 5\d\d|timed out|resolve|reset|refused|empty reply/i.test(m))break;sleep(/ 429/.test(m)?9000:3000)}}throw err};
(async()=>{
const now=Date.now(),data={},ats={},ok=[],bad=[];
const keep=id=>{if(prev.data[id]!=null){data[id]=prev.data[id];ats[id]=prev.ats[id]||prev.at}};
for(const f of FEEDS){if(!f.url&&!f.load)continue;
  try{let d;if(f.load)d=await f.load(u=>JSON.parse(get(u)),(u,ua)=>get(u,ua));else{const t=get(typeof f.url==='function'?f.url():f.url);d=f.parse(f.text?t:JSON.parse(t))}
    if(d==null||(typeof d==='object'&&'h' in d&&!isFinite(d.h)))throw new Error('empty');data[f.id]=d;ats[f.id]=Date.now();ok.push(f.id)}
  catch(e){bad.push(f.id);keep(f.id)}}
try{const a=JSON.parse(get('https://opensky-network.org/api/states/all'));const up=a.states.filter(s=>s[5]!=null&&s[6]!=null&&!s[8]);const k=Math.ceil(up.length/1400);
  data.air={count:up.length,pts:up.filter((_,i)=>i%k===0).map(s=>[+s[5].toFixed(1),+s[6].toFixed(1)])};ats.air=Date.now();ok.push('air')}catch(e){bad.push('air');keep('air')}
// Conflicts: GDELT 2.0 event exports (one file per 15 minutes, machine-coded from world news), the latest 24 hours.
// Files are cached beside this script, so after the first run each refresh downloads only the few new ones.
try{data.conflict=conflicts();ats.conflict=Date.now();ok.push('conflict')}catch(e){console.log('conflict: '+String(e.message||e).split('\n')[0].slice(0,160));bad.push('conflict');keep('conflict')}
// Confirmed outages: Cloudflare Radar. With no token this feed is skipped, keeps its last reading and is not counted as a failure.
{let tok=process.env.CF_RADAR_TOKEN||'';if(!tok)try{tok=fs.readFileSync(path.join(__dirname,'radar-token.txt'),'utf8')}catch(e){}tok=tok.trim();
 if(!tok){keep('radar');console.log('radar: no token, skipped')}
 else try{data.radar=radar(tok);ats.radar=Date.now();ok.push('radar')}catch(e){console.log('radar: '+String(e.stderr||e.message||e).split(tok).join('***').split('\n')[0].slice(0,160));bad.push('radar');keep('radar')}}
const fails={};bad.forEach(id=>{fails[id]=(prev.fails[id]||0)+1});
console.log('OK '+ok.length+' feeds');console.log('FAILED '+bad.length+(bad.length?': '+bad.map(id=>id+(fails[id]>1?' (x'+fails[id]+' in a row)':'')).join(' '):''));
if(ok.length<10){console.log('TOO FEW FEEDS - DO NOT PUBLISH (nothing written)');process.exit(2)}
// Rolling history for the drill-down trend charts: one point per run for each scalar reading, newest 96 kept (4 days at hourly).
// A feed that failed this run adds no point. A run under 10 minutes after the last one replaces its point.
const hist=prev.hist||{},fresh=id=>ok.includes(id)&&data[id]!=null;
const put=(k,v)=>{if(v==null||!isFinite(v))return;const a=hist[k]||(hist[k]=[]);const pt=[now,Math.round(v*100)/100];if(a.length&&now-a[a.length-1][0]<6e5)a[a.length-1]=pt;else a.push(pt);if(a.length>96)hist[k]=a.slice(-96)};
if(fresh('tor')){put('relays',data.tor.relays);put('bridges',data.tor.bridges)}
if(fresh('fees'))put('fee',data.fees.fast);
if(fresh('mempool'))put('backlog',data.mempool.count);
if(fresh('wind'))put('wind',data.wind.speed);
if(fresh('mag')){put('bt',data.mag.bt);put('bz',data.mag.bz)}
if(fresh('nws')){put('land',data.nws.land);put('alerts',data.nws.total)}
if(fresh('quakes')){put('quakes',data.quakes.length);put('qmax',data.quakes.reduce((a,q)=>q.m>a?q.m:a,0))}
if(fresh('air'))put('air',data.air.count);
if(fresh('kev'))put('kev',data.kev.count);
if(fresh('eonet'))put('eonet',data.eonet.length);
if(fresh('outage')){put('outs',data.outage.on);put('outbig',data.outage.big)}
if(fresh('radar'))put('radopen',data.radar.open);
if(fresh('wire'))put('wire',data.wire.hours[data.wire.hours.length-1]);
if(fresh('conflict')){put('cspots',data.conflict.spots.length);put('carts',data.conflict.articles);{const r=data.conflict.spots.filter(s=>s.heavy&&s.a>=4||s.a>=12);put('cred',r.length);put('credw',r.length+r.filter(s=>['US','RS','IN','IS','CH'].includes(s.cc)).length)}}
if(fresh('dshield'))put('attacks',data.dshield.pts.reduce((a,p)=>a+p.attacks,0));
{const st=CORPS.map(c=>data['st_'+c[0]]).filter(Boolean);if(CORPS.some(c=>ok.includes('st_'+c[0])))put('corp',st.filter(s=>s.ind!=='none'&&s.ind!=='maintenance').length)}
const out='window.SNAP='+JSON.stringify({at:now,ats,data,fails,hist}).replace(/</g,'\\u003c')+';\n';
try{const chk=JSON.parse(out.slice(out.indexOf('{'),out.lastIndexOf('}')+1));if(out.length<5000||!chk.data||Object.keys(chk.data).length<10)throw new Error('snapshot failed self-check')}catch(e){console.log('BAD OUTPUT - DO NOT PUBLISH: '+e.message);process.exit(3)}
fs.writeFileSync(outPath+'.tmp',out);fs.renameSync(outPath+'.tmp',outPath);
console.log('WROTE '+out.length+' bytes in '+Math.round((Date.now()-T0)/1000)+' s');
})();
