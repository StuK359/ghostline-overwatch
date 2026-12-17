// Ghostline: Global Overwatch Demo — builds crash.js, the deck's copy of the Crash Watch readings.
// Usage: node crash-build.js <previous crash.js or -> <crash-in.json> <output crash.js>
// crash-in.json is written from the Crash Watch artifact's data store (collection "series", docs config/thresholds and config/alerts):
//   {"upd":"<newest updatedAt among the series docs>","series":{"<id>":[["YYYY-MM-DD",value],...],...},"thr":{...}|null,"alerts":[{id,from,to,value,date,at},...]}
// This script only checks and repackages; it never invents a value. Exit 0 = crash.js written, safe to publish. Exit 2 = input rejected, nothing written.
const fs=require('fs');
const IDS=['hy_spread','claims','unemployment','us10y','vix','cape','margin_debt','brent','cpi','sp500'];
const [prevPath,inPath,outPath]=process.argv.slice(2);
const die=m=>{console.log('REJECTED - DO NOT PUBLISH crash.js: '+m);process.exit(2)};
let inp;try{inp=JSON.parse(fs.readFileSync(inPath,'utf8'))}catch(e){die('crash-in.json is not valid JSON: '+e.message)}
let prev=null;try{if(prevPath&&prevPath!=='-'){const t=fs.readFileSync(prevPath,'utf8');prev=JSON.parse(t.slice(t.indexOf('{'),t.lastIndexOf('}')+1))}}catch(e){console.log('no usable previous crash.js: '+e.message)}
if(!inp||typeof inp.series!=='object')die('no series object');
const series={};
for(const id of Object.keys(inp.series))if(!IDS.includes(id))die('unknown series id '+id);
for(const id of IDS){const a=inp.series[id];if(!Array.isArray(a)||!a.length)die('series '+id+' is missing or empty');
  let last='';const out=[];
  for(const p of a){if(!Array.isArray(p)||p.length!==2)die(id+': a point is not [date,value]');const d=String(p[0]),v=p[1];
    if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||isNaN(Date.parse(d)))die(id+': bad date '+d);if(typeof v!=='number'||!isFinite(v))die(id+': bad value at '+d);
    if(d<=last)die(id+': dates not strictly ascending at '+d);last=d;out.push([d,v])}
  if(prev&&prev.series&&Array.isArray(prev.series[id])){const pv=prev.series[id];
    if(out.length<pv.length-5)die(id+': '+out.length+' points, previous copy had '+pv.length+' (a series should not shrink)');
    if(pv.length&&out[out.length-1][0]<pv[pv.length-1][0])die(id+': newest reading '+out[out.length-1][0]+' is older than the previous copy\'s '+pv[pv.length-1][0])}
  series[id]=out}
let thr=null;if(inp.thr&&typeof inp.thr==='object'){thr={};for(const id of Object.keys(inp.thr)){if(!IDS.includes(id))continue;const o=inp.thr[id]||{},t={};
  for(const k of ['calm','warn','crit'])if(typeof o[k]==='number'&&isFinite(o[k]))t[k]=o[k];if(Object.keys(t).length)thr[id]=t}if(!Object.keys(thr).length)thr=null}
const alerts=(Array.isArray(inp.alerts)?inp.alerts:[]).filter(a=>a&&IDS.includes(a.id)&&/^(ok|warn|crit)$/.test(a.to)&&/^\d{4}-\d{2}-\d{2}$/.test(String(a.date)))
  .slice(0,40).map(a=>({id:a.id,from:/^(ok|warn|crit)$/.test(a.from)?a.from:'ok',to:a.to,value:typeof a.value==='number'&&isFinite(a.value)?a.value:null,date:String(a.date),at:String(a.at||'').slice(0,24)}));
const upd=typeof inp.upd==='string'&&!isNaN(Date.parse(inp.upd))?inp.upd:'';
const out='window.CRASH='+JSON.stringify({at:Date.now(),upd,series,thr,alerts}).replace(/</g,'\\u003c')+';\n';
fs.writeFileSync(outPath+'.tmp',out);fs.renameSync(outPath+'.tmp',outPath);
console.log('OK crash.js: '+IDS.map(id=>id+' '+series[id].length+'pts last '+series[id][series[id].length-1].join('=')).join(' | '));
console.log('alerts '+alerts.length+', thresholds '+(thr?'custom for '+Object.keys(thr).join(','):'defaults')+', store stamp '+(upd||'none'));
