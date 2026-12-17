#!/usr/bin/env node
// Ghostline: Global Overwatch — self-hosted server.
// Serves the deck from ./public and keeps its data current on its own schedule. No dependencies beyond Node 18+ and curl.
//
//   node server.js                     start (defaults below)
//   PORT=8077 HOST=0.0.0.0 node server.js
//   node server.js --once              run both refresh jobs once, print the result, exit (for testing)
//
// Environment (all optional):
//   PORT              port to listen on (default 8077)
//   HOST              address to bind (default 127.0.0.1 = this computer only; use 0.0.0.0 to accept LAN / port-forwarded / Docker traffic)
//   REFRESH_MINUTES   feed snapshot interval (default 60; the deck's history charts assume roughly hourly)
//   CRASH_HOURS       market-data interval (default 6)
'use strict';
const http=require('http'),fs=require('fs'),path=require('path'),cp=require('child_process');

const ROOT=__dirname,PUB=path.join(ROOT,'public'),BIN=path.join(ROOT,'bin'),DATA=path.join(ROOT,'data');
const PORT=+process.env.PORT||8077,HOST=process.env.HOST||'127.0.0.1';
const REFRESH_MS=Math.max(10,+process.env.REFRESH_MINUTES||60)*60e3;
const CRASH_MS=Math.max(1,+process.env.CRASH_HOURS||6)*3600e3;
fs.mkdirSync(DATA,{recursive:true});
// First run from a fresh clone: public/crash.js (market history) is generated, so it is not in git. Start it from the
// seed copy in seed/; the market job then keeps it current. public/snapshot.js is built by the first refresh (~1-3 min).
for(const f of ['crash.js']){const live=path.join(PUB,f),seed=path.join(ROOT,'seed',f);
  if(!fs.existsSync(live)&&fs.existsSync(seed)){fs.copyFileSync(seed,live);console.log(new Date().toISOString(),'seeded public/'+f+' from seed/'+f)}}

const log=(...a)=>console.log(new Date().toISOString(),...a);

/* ---------- jobs ---------- */
const status={started:new Date().toISOString(),snapshot:{},crash:{}};
function run(file,args,timeoutMs){return new Promise(res=>{
  const ch=cp.spawn(process.execPath,[path.join(BIN,file),...args],{cwd:BIN,stdio:['ignore','pipe','pipe']});
  let out='';ch.stdout.on('data',d=>{out+=d});ch.stderr.on('data',d=>{out+=d});
  const t=setTimeout(()=>{out+='\nTIMED OUT after '+Math.round(timeoutMs/1000)+' s';ch.kill('SIGKILL')},timeoutMs);
  ch.on('close',code=>{clearTimeout(t);res({code:code==null?-1:code,out:out.trim()})})})}
const lines=(out,re)=>out.split('\n').filter(l=>re.test(l)).map(l=>l.slice(0,300));

let snapBusy=false,crashBusy=false;
async function refreshSnapshot(){if(snapBusy)return;snapBusy=true;const t0=Date.now();
  try{const snap=path.join(PUB,'snapshot.js');
    // refresh.js reads the previous snapshot first, then writes the new one through a temp file and a rename,
    // so the file the server is handing out is never half-written. Exit 2/3 = it wrote nothing.
    const r=await run('refresh.js',[fs.existsSync(snap)?snap:'-',snap],8*60e3);
    const summary=lines(r.out,/^(OK|FAILED|WROTE|TOO FEW|BAD OUTPUT)/);
    status.snapshot={at:new Date().toISOString(),ok:r.code===0,code:r.code,secs:Math.round((Date.now()-t0)/1000),summary};
    log('snapshot',r.code===0?'updated':'NOT updated (exit '+r.code+')',summary.join(' / '));
    if(r.code!==0)fs.writeFileSync(path.join(DATA,'last-snapshot-failure.log'),r.out);
  }catch(e){status.snapshot={at:new Date().toISOString(),ok:false,error:String(e)};log('snapshot error',e)}
  finally{snapBusy=false}}

async function refreshCrash(){if(crashBusy)return;crashBusy=true;
  try{const crash=path.join(PUB,'crash.js'),inp=path.join(DATA,'crash-in.json');
    const f=await run('crash-fetch.js',[crash,inp],5*60e3);
    const fsum=lines(f.out,/^(ADDED|UNCHANGED|FAILED|NO NEW|WROTE|ERROR)/);
    if(f.code===3){status.crash={at:new Date().toISOString(),ok:true,changed:false,summary:fsum};log('crash: no new readings');return}
    if(f.code!==0){status.crash={at:new Date().toISOString(),ok:false,code:f.code,summary:fsum};log('crash fetch failed (exit '+f.code+')',fsum.join(' / '));return}
    const b=await run('crash-build.js',[crash,inp,crash],60e3);
    const bsum=lines(b.out,/^(OK|REJECTED|alerts)/);
    status.crash={at:new Date().toISOString(),ok:b.code===0,changed:b.code===0,code:b.code,summary:fsum.concat(bsum)};
    log('crash',b.code===0?'updated':'REJECTED (exit '+b.code+')',fsum.concat(bsum).join(' / '));
  }catch(e){status.crash={at:new Date().toISOString(),ok:false,error:String(e)};log('crash error',e)}
  finally{crashBusy=false}}

/* ---------- static files ---------- */
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.woff2':'font/woff2'};
const LIVE=new Set(['snapshot.js','crash.js']);   // rewritten by the jobs: never cached
function fileAge(f){try{return Date.now()-fs.statSync(path.join(PUB,f)).mtimeMs}catch(e){return null}}
function send(res,code,type,body,extra){res.writeHead(code,Object.assign({'Content-Type':type,'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'SAMEORIGIN'},extra||{}));res.end(body)}

const server=http.createServer((req,res)=>{
  if(req.method!=='GET'&&req.method!=='HEAD')return send(res,405,'text/plain','method not allowed',{Allow:'GET, HEAD'});
  let p;try{p=decodeURIComponent(new URL(req.url,'http://x').pathname)}catch(e){return send(res,400,'text/plain','bad request')}
  if(p==='/healthz'){const s=fileAge('snapshot.js'),c=fileAge('crash.js');
    const healthy=s!=null&&s<REFRESH_MS*2.5;
    return send(res,healthy?200:503,'application/json',JSON.stringify({healthy,snapshotAgeMin:s==null?null:Math.round(s/60e3),crashAgeHours:c==null?null:Math.round(c/36e5*10)/10,refreshMinutes:REFRESH_MS/60e3,last:status},null,1),{'Cache-Control':'no-store'})}
  if(p==='/')p='/index.html';
  const name=p.slice(1);
  // Only plain file names directly inside public/: no folders, no dot-files, so nothing outside public/ can be reached.
  if(!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name))return send(res,404,'text/plain','not found');
  const full=path.join(PUB,name);let st;
  try{st=fs.statSync(full);if(!st.isFile())throw 0}catch(e){
    // Before the first refresh has written them, the two data files answer as empty so the page starts cleanly on its live feeds.
    if(name==='snapshot.js')return send(res,200,TYPES['.js'],'window.SNAP=null;\n',{'Cache-Control':'no-store'});
    if(name==='crash.js')return send(res,200,TYPES['.js'],'window.CRASH=null;\n',{'Cache-Control':'no-store'});
    return send(res,404,'text/plain','not found')}
  const type=TYPES[path.extname(name).toLowerCase()]||'application/octet-stream';
  const tag='"'+st.size.toString(36)+'-'+Math.floor(st.mtimeMs).toString(36)+'"';
  const cache=LIVE.has(name)||name==='index.html'?'no-store':'public, max-age=300';
  if(!LIVE.has(name)&&req.headers['if-none-match']===tag)return send(res,304,type,'',{ETag:tag,'Cache-Control':cache});
  fs.readFile(full,(err,buf)=>{if(err)return send(res,500,'text/plain','read error');
    send(res,200,type,req.method==='HEAD'?'':buf,{'Content-Length':buf.length,ETag:tag,'Cache-Control':cache})})});

/* ---------- start ---------- */
if(process.argv.includes('--once')){
  (async()=>{await refreshSnapshot();await refreshCrash();console.log(JSON.stringify(status,null,1));process.exit(status.snapshot.ok?0:1)})();
}else{
  server.listen(PORT,HOST,()=>log('Ghostline serving http://'+(HOST==='0.0.0.0'?'localhost':HOST)+':'+PORT+'/  (snapshot every '+REFRESH_MS/60e3+' min, market data every '+CRASH_MS/36e5+' h)'));
  server.on('error',e=>{log('server error',e.message);process.exit(1)});
  // First runs shortly after start, then on the interval. setTimeout chains, so a slow run never overlaps the next.
  const loop=(fn,ms,first)=>setTimeout(async()=>{await fn();loop(fn,ms,ms)},first);
  loop(refreshSnapshot,REFRESH_MS,15e3);
  loop(refreshCrash,CRASH_MS,60e3);
  const stop=()=>{log('stopping');server.close(()=>process.exit(0));setTimeout(()=>process.exit(0),3000)};
  process.on('SIGTERM',stop);process.on('SIGINT',stop);
}
