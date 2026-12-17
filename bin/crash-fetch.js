// Ghostline: Global Overwatch — market-data fetcher (replaces the Claude task that copied the Crash Watch store).
// Usage: node crash-fetch.js <current crash.js> <output crash-in.json>
// Fetches the ten Crash Watch indicators straight from their public sources, appends only readings dated after
// the newest one already held, and writes crash-in.json for crash-build.js to check and repackage.
// It never estimates a value. A source that fails leaves its series exactly as it was.
// Exit 0 = crash-in.json written with new readings. Exit 3 = nothing new (nothing written). Exit 2 = crash.js exists but cannot be read. A missing crash.js starts an empty history.
'use strict';
const fs=require('fs'),cp=require('child_process'),path=require('path');
const UA='Mozilla/5.0 GhostlineOverwatchDeck/2.0 (self-hosted dashboard)';
const FIX=process.env.GHOSTLINE_FIXTURES;   // test hook: read "<key>.txt" from this folder instead of the network
const get=(key,url)=>{if(FIX)return fs.readFileSync(path.join(FIX,key+'.txt'),'utf8');
  return cp.execFileSync('curl',['-sS','-f','-m','45','--retry','2','--retry-delay','5','--compressed','-L','-A',UA,url],{encoding:'utf8',maxBuffer:32*1024*1024,stdio:['ignore','pipe','pipe']})};

const since=new Date(Date.now()-420*864e5).toISOString().slice(0,10);
const fredURL=id=>'https://fred.stlouisfed.org/graph/fredgraph.csv?id='+id+'&cosd='+since;
// FRED CSV: a header line, then "YYYY-MM-DD,value" rows; "." marks a day with no reading.
const fred=id=>{const rows=get(id,fredURL(id)).trim().split(/\r?\n/);if(!/date/i.test(rows[0]))throw new Error(id+': unexpected CSV header');
  const out=[];for(const r of rows.slice(1)){const [d,v]=r.split(',');if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||v==null||v.trim()==='.'||v.trim()==='')continue;const n=+v;if(isFinite(n))out.push([d,n])}
  if(!out.length)throw new Error(id+': no readings');return out};
const monthEnd=d=>{const [y,m]=d.split('-').map(Number);return new Date(Date.UTC(y,m,0)).toISOString().slice(0,10)};
const r2=x=>Math.round(x*100)/100;

const MON={Jan:1,Feb:2,Mar:3,Apr:4,May:5,Jun:6,Jul:7,Aug:8,Sep:9,Oct:10,Nov:11,Dec:12};
const SOURCES={
  hy_spread:()=>fred('BAMLH0A0HYM2'),
  us10y:()=>fred('DGS10'),
  vix:()=>fred('VIXCLS'),
  brent:()=>fred('DCOILBRENTEU'),
  sp500:()=>fred('SP500'),
  claims:()=>fred('IC4WSA').map(([d,v])=>[d,r2(v/1000)]),                    // thousands, dated by week ending
  unemployment:()=>fred('UNRATE').map(([d,v])=>[monthEnd(d),v]),             // dated by the last day of the month
  cpi:()=>{const a=fred('CPIAUCNS'),by={};a.forEach(([d,v])=>{by[d.slice(0,7)]=v});   // y/y % from the unadjusted index, as BLS reports it
    return a.map(([d,v])=>{const [y,m]=d.split('-');const p=by[(+y-1)+'-'+m];return p?[monthEnd(d),Math.round((v/p-1)*1000)/10]:null}).filter(Boolean)},
  cape:()=>{const h=get('cape','https://www.multpl.com/shiller-pe/table/by-month');   // newest row carries the latest close
    const rows=[...h.matchAll(/<tr[^>]*>\s*<td[^>]*>\s*([A-Z][a-z]{2}) (\d{1,2}), (\d{4})\s*<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>/g)];
    if(!rows.length)throw new Error('cape: table not found');const m=rows[0],v=+m[4].replace(/<[^>]+>|&#x2002;|&[a-z]+;/g,'').trim();
    if(!MON[m[1]]||!isFinite(v))throw new Error('cape: unreadable row');
    return[[m[3]+'-'+String(MON[m[1]]).padStart(2,'0')+'-'+m[2].padStart(2,'0'),v]]},
  margin_debt:()=>{const h=get('margin_debt','https://www.finra.org/rules-guidance/key-topics/margin-accounts/margin-statistics');
    const rows=[...h.matchAll(/<tr>\s*<td>([A-Z][a-z]{2})-(\d{2})<\/td>\s*<td>([\d,]+)<\/td>/g)];if(!rows.length)throw new Error('margin_debt: table not found');
    return rows.map(m=>[monthEnd('20'+m[2]+'-'+String(MON[m[1]]).padStart(2,'0')+'-01'),Math.round(+m[3].replace(/,/g,'')/1000)/1000]).sort((a,b)=>a[0]<b[0]?-1:1)}   // $ millions -> $ trillions
};

const [prevPath,outPath]=process.argv.slice(2);
let prev;try{if(!fs.existsSync(prevPath)){prev={series:{}};console.log('no '+prevPath+' yet: starting the market history from the sources')}
  else{const t=fs.readFileSync(prevPath,'utf8');prev=JSON.parse(t.slice(t.indexOf('{'),t.lastIndexOf('}')+1))}}catch(e){console.log('ERROR cannot read '+prevPath+': '+e.message);process.exit(2)}
const series={},added=[],failed=[];
for(const id of Object.keys(SOURCES)){const have=(prev.series&&prev.series[id]||[]).map(p=>[p[0],p[1]]);series[id]=have;
  const last=have.length?have[have.length-1][0]:'';
  try{const fresh=SOURCES[id]().filter(p=>p[0]>last).sort((a,b)=>a[0]<b[0]?-1:1);
    if(fresh.length){series[id]=have.concat(fresh).slice(-400);added.push(id+' +'+fresh.length+' (last '+fresh[fresh.length-1].join('=')+')')}}
  catch(e){failed.push(id+': '+String(e.message||e).split('\n')[0].slice(0,120))}}
console.log(added.length?'ADDED '+added.join(', '):'NO NEW readings');
console.log('FAILED '+failed.length+(failed.length?': '+failed.join(' | '):''));
if(!added.length)process.exit(3);
// Thresholds and the alert log carry over unchanged; crash-build.js re-checks everything before crash.js is replaced.
fs.writeFileSync(outPath,JSON.stringify({upd:new Date().toISOString(),series,thr:prev.thr||null,alerts:prev.alerts||[]}));
console.log('WROTE '+outPath);
