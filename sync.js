// Private sign-in: keeps one person's settings, shortlist, homes and RealtyAPI key the same on all their devices.
// The password never leaves the device. It is turned into a sign-in token and an encryption key; everything is encrypted here
// before it goes to api/sync.mjs, and only the encrypted form is stored. Without a sign-in nothing is sent.
window.SYNC=(()=>{
const SK='ahm-sync',get=k=>{try{return localStorage.getItem(k)}catch(e){return null}},put=(k,v)=>{if(v==null)localStorage.removeItem(k);else localStorage.setItem(k,v)};
let S=null;try{S=JSON.parse(get(SK))}catch(e){} // {a: token, k: key, rev, b: what was last in step, at}
const keep=()=>{try{put(SK,S&&JSON.stringify(S))}catch(e){}};
const hex=b=>[...b].map(x=>x.toString(16).padStart(2,'0')).join(''),b64=b=>{let s='';for(let i=0;i<b.length;i+=32768)s+=String.fromCharCode(...b.subarray(i,i+32768));return btoa(s)},un64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function derive(pw){const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(pw.normalize('NFKC')),'PBKDF2',false,['deriveBits']);
  const b=new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt:new TextEncoder().encode('atlanta-heat-map sync v1')},k,512));return {a:hex(b.subarray(0,32)),k:b64(b.subarray(32))}}
const aes=()=>crypto.subtle.importKey('raw',un64(S.k),'AES-GCM',false,['encrypt','decrypt']);
const pipe=async(b,T,kind)=>new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new T(kind))).arrayBuffer());
// first byte says whether the text was compressed; older Safari can't
async function seal(text){let b=new TextEncoder().encode(text),z=0;if(window.CompressionStream){b=await pipe(b,CompressionStream,'gzip');z=1}
  const p=new Uint8Array(b.length+1);p[0]=z;p.set(b,1);const iv=crypto.getRandomValues(new Uint8Array(12)),c=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},await aes(),p)),o=new Uint8Array(12+c.length);o.set(iv);o.set(c,12);return b64(o)}
async function unseal(s){const o=un64(s),p=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:o.subarray(0,12)},await aes(),o.subarray(12))),b=p.subarray(1);return new TextDecoder().decode(p[0]?await pipe(b,DecompressionStream,'gzip'):b)}
async function call(op,x={},o={}){const c=new AbortController(),t=setTimeout(()=>c.abort(),x.d&&x.d.length>1e5||op==='homes-get'?45000:12000);
  try{const body=JSON.stringify({op,token:S&&S.a,...x}),r=await fetch('/api/sync',{method:'POST',headers:{'content-type':'application/json'},body,signal:c.signal,keepalive:!!o.last&&body.length<60000}),d=await r.json().catch(()=>({}));
    if(!r.ok)throw Object.assign(new Error(d.error||'server '+r.status),{code:d.error||'server'});return d}finally{clearTimeout(t)}}

// ---- what is kept the same. Homes parts only take part while homes for sale are on in this browser
const homesOn=()=>get('ahm-fs-on')!=null,J=(k,d)=>{try{return JSON.parse(get(k))??d}catch(e){return d}},loadAt=()=>+(/^\{"at":(\d+)/.exec((get('ahm-fs-load')||'').slice(0,40))||[])[1]||0;
const favMap=s=>Object.fromEntries(favParse(s).map(f=>[f.la.toFixed(5)+','+f.lo.toFixed(5),f.n||'']));
function snap(){const o={set:get('ahm-set')||'',fav:favMap(get('ahm-shortlist'))};if(homesOn())Object.assign(o,{key:J('ahm-fs-key',''),f:J('ahm-fs-f',{}),star:J('ahm-fs-star',{}),seen:J('ahm-fs-seen',{}),la:loadAt()});return o}
const can=x=>x&&typeof x==='object'?'{'+Object.keys(x).filter(k=>x[k]!==undefined).sort().map(k=>k+':'+can(x[k])).join()+'}':JSON.stringify(x);
const eq=(a,b)=>can(a)===can(b),brief=o=>({...o,star:o.star&&Object.fromEntries(Object.entries(o.star).map(([k,h])=>[k,h.at||1]))});
// Three-way: what changed here since the devices were last in step wins, otherwise the stored one. On a device's first sign-in there is
// nothing to compare with, so the stored settings win and lists are joined.
function merge(L,R,B){const M={...R},one=k=>{if(L[k]===undefined)return;M[k]=R[k]===undefined?L[k]:B[k]===undefined||eq(L[k],B[k])?R[k]:L[k]},
    map=(k,id)=>{if(L[k]===undefined)return;const l=L[k],r=R[k]||{},b=B[k],o={};for(const i of new Set([...Object.keys(r),...Object.keys(l)])){const at=x=>x[i]===undefined?undefined:id(x[i]);
      const mine=R[k]===undefined?true:b===undefined?r[i]===undefined:at(l)!==(b[i]);const v=mine?l[i]:r[i];if(v!==undefined)o[i]=v}M[k]=o};
  if(L.seen!==undefined){const o={...R.seen};for(const i in L.seen)o[i]=Math.max(o[i]||0,L.seen[i]);M.seen=Object.fromEntries(Object.entries(o).sort((a,b)=>b[1]-a[1]).slice(0,600))} // homes viewed on any device
  one('set');one('f');map('fav',x=>x);map('star',x=>x.at||1);
  M.fav=Object.fromEntries(Object.entries(M.fav||{}).slice(0,8));
  if(L.key!==undefined)M.key=L.key&&(!R.key||B.key!==undefined&&L.key!==B.key)?L.key:R.key||''; // a key refused on one device isn't erased from the others
  return M}
// what this device should hold: a key that was cleared here stays cleared until a different one arrives
const here=(M,L,B)=>{const o={set:M.set||'',fav:M.fav||{}};if(L.la!==undefined)Object.assign(o,{key:!L.key&&B.key!==undefined&&M.key===B.key?'':M.key||'',f:M.f||{},star:M.star||{},seen:M.seen||{}});return o};

// The homes list travels with all of its photo ids when they fit in one message, otherwise with the few it carries itself
async function pack(){const t=get('ahm-fs-load');try{const r=await stash.get('homes-ph',90),F=r&&await soon(r.json(),4000);if(F){const L=JSON.parse(t),P={};L.homes.forEach(h=>{if(F[h.id])P[h.id]=F[h.id]});const s=await seal(JSON.stringify({...L,photos:P}));if(s.length<3.4e6)return s}}catch(e){}return seal(t)}
const unpack=t=>{try{const {photos,...L}=JSON.parse(t);return photos?[JSON.stringify(L),photos]:[t]}catch(e){return [t]}};

let going=null,again=false,late=0,lastPull=0,err='',touch=0,free;const first=new Promise(r=>free=r);
addEventListener('pointerdown',()=>touch=Date.now(),true);addEventListener('keydown',()=>touch=Date.now(),true);
// don't swap things out from under a finger, an open dialog, someone typing, or a load that is using requests
const engaged=()=>Date.now()-touch<2500||document.querySelector('dialog[open]:not(#acct)')||document.activeElement&&document.activeElement.matches('input:not([type=range]):not([type=checkbox]),textarea')&&!document.activeElement.closest('#acct')||DRV.pick||window.HOMES&&HOMES.busy&&HOMES.busy();
function run(o={}){if(!S)return Promise.resolve();if(going){again=true;return going}return going=step(o).then(()=>{err=''},e=>{err=e.code||'offline';if(e.code==='password'){S=null;keep()}}).finally(()=>{going=null;ui();if(again){again=false;if(S&&dirty())setTimeout(run,300)}})}
const dirty=()=>{const L=snap(),B=S.b||{};if(L.key==='')L.key=B.key;return !S.b||!eq(brief(L),{...pick(B,L)})},pick=(B,L)=>Object.fromEntries(Object.keys(L).map(k=>[k,B[k]]));
async function step(o){for(let n=0;n<4;n++){lastPull=Date.now();let r;
    try{r=await call('get',{},o)}catch(e){if(e.code!=='unclaimed')throw e;await call('claim');S.rev=0;r={rev:0,d:null}} // the storage was emptied: start it again from this device
    const R=r.d?JSON.parse(await unseal(r.d)):{},L=snap(),B=S.b||{},M=merge(L,R,B),H=here(M,L,B);let list=null,photos=null;
    if(L.la!==undefined){const skip=+sessionStorage.getItem('ahm-sync-skip')||0;M.la=R.la||0;
      if((R.la||0)>L.la&&R.la!==skip){const h=await call('homes-get',{},o);if(h.d){const t=await unseal(h.d);if(+(/^\{"at":(\d+)/.exec(t)||[])[1]===R.la)[list,photos]=unpack(t)}}
      else if(L.la>(R.la||0)&&!o.last){await call('homes-put',{d:await pack()});M.la=L.la}}
    if(!eq(M,R)){try{S.rev=(await call('put',{rev:r.rev,d:await seal(JSON.stringify(M))},o)).rev}catch(e){if(e.code==='changed')continue;throw e}}else S.rev=r.rev;
    const now=snap();if(!eq(now,L))continue; // changed meanwhile: go again with that included
    // viewed marks are taken over in place, with no need to start the page again
    if(L.seen!==undefined&&!eq(H.seen,L.seen)){put('ahm-fs-seen',JSON.stringify(H.seen));L.seen=H.seen;if(window.HOMES&&HOMES.seen)HOMES.seen()}
    const turnOn=M.key&&!homesOn()&&!S.off,news=list||turnOn||!eq(H,{...L,la:undefined});
    if(news){if(engaged()||Date.now()-(+sessionStorage.getItem('ahm-sync-r')||0)<15000&&!o.fresh){late=1;return}
      if(photos)await Promise.race([stash.put('homes-ph',JSON.stringify(photos)),new Promise(r=>setTimeout(r,4000))]);
      return adopt(M,H,L,list,turnOn)}
    late=0;S.b=brief({...M,...H,la:undefined});if(L.la!==undefined){S.b.la=L.la;S.b.key=M.key}S.at=Date.now();keep();free();return}
  throw Object.assign(new Error('busy'),{code:'busy'})}
// Take over what another device changed: store it, then start the page again in the same place
function adopt(M,H,L,list,turnOn){flush();clearTimeout(saveT);READY=false;const parts={'ahm-set':H.set,'ahm-shortlist':Object.entries(H.fav).map(([k,n])=>k+(n?','+n:'')).join(';')};
  if(L.la!==undefined||turnOn){const Q=turnOn?M:H;Object.assign(parts,{'ahm-fs-on':'1','ahm-fs-key':JSON.stringify(Q.key||''),'ahm-fs-f':JSON.stringify(Q.f||{}),'ahm-fs-star':JSON.stringify(Q.star||{}),'ahm-fs-seen':JSON.stringify(Q.seen||{})})}
  for(const k in parts)put(k,parts[k]);let la=L.la||0;
  if(list)try{put('ahm-fs-load',list);la=M.la}catch(e){sessionStorage.setItem('ahm-sync-skip',M.la)}
  S.b=brief({set:H.set,fav:H.fav,...(L.la!==undefined||turnOn?{key:M.key||'',f:(turnOn?M:H).f||{},star:(turnOn?M:H).star||{},seen:(turnOn?M:H).seen||{},la}:{})});S.at=Date.now();keep();
  sessionStorage.setItem('ahm-sync-r',turnOn?0:Date.now());history.replaceState(history.state,'',location.pathname+location.hash.replace(/([#&])homes=1&?/,'$1'));location.reload();return new Promise(()=>{})}

setInterval(()=>{if(!S||document.hidden||going)return;if(late&&!engaged()||!err&&dirty()||err&&Date.now()-lastPull>30000)run()},4000);
document.addEventListener('visibilitychange',()=>{if(!S)return;if(document.hidden){if(dirty())run({last:true})}else if(late||Date.now()-lastPull>20000)run()});
addEventListener('online',()=>run());

// ---- the sign-in box
const css=document.createElement('style');css.textContent=`#acct{max-width:400px}#acct p{font-size:15px;line-height:1.45;margin:0 0 12px}#acct input[type=password]{display:block;width:100%;box-sizing:border-box;border:0;border-radius:10px;background:var(--fill);color:var(--ink);font:inherit;font-size:16px;padding:11px 13px;margin:0 0 10px}
#acct input:focus{outline:none;box-shadow:0 0 0 3px color-mix(in srgb,var(--acc) 30%,transparent)}#acct .go{display:block;width:100%;border:0;border-radius:10px;padding:11px;font:inherit;font-size:15px;font-weight:600;background:var(--acc);color:#fff;cursor:pointer}#acct .go:disabled{opacity:.5}#acct .go.q{background:var(--fill);color:var(--ink);margin-top:8px}#acct .er{color:#c2410c;font-size:13px;min-height:1.3em;margin:0 0 6px}.dark #acct .er{color:#ff9f6b}#acct .fine{font-size:13px;color:var(--mute);margin:12px 0 0}`;document.head.append(css);
const D=document.createElement('dialog');D.id='acct';D.setAttribute('aria-labelledby','acct-h');document.body.append(D);D.addEventListener('click',e=>{if(e.target===D)D.close()});D.addEventListener('close',()=>{D.querySelectorAll('input[type=password]').forEach(i=>i.value='');saveSoon()});
const say={password:'That password isn\'t right.',tries:'Too many wrong tries. Wait an hour, then try again.',storage:'The storage isn\'t answering. Try again in a minute.',offline:'Couldn\'t connect. Check your connection.',busy:'Another device is saving. Trying again shortly.',size:'There is too much to store. Remove some saved homes.'};
const X='<form method="dialog"><button class="x" aria-label="Close">Close</button></form>';let view='';
function show(v,x=''){view=v;const pw=(id,l,a)=>`<input type="password" id="${id}" placeholder="${l}" aria-label="${l}" autocomplete="${a}" required minlength="10">`,user='<input type="text" name="username" autocomplete="username" value="atlanta-heat-map" hidden>';
  D.innerHTML=X+(v==='wait'?'<h2 id="acct-h">Sign in</h2><p>Checking…</p>':v==='none'?`<h2 id="acct-h">Sign in</h2><p>${x||'Private sign-in isn\'t set up yet.'}</p>`:
   v==='new'?`<h2 id="acct-h">Choose a password</h2><p>Use it on each of your devices to keep your sliders, work location, shortlist, homes and RealtyAPI key the same everywhere. Start on the device that is set up the way you like it.</p><form id="acct-f">${user}${pw('acct-p','Password, at least 10 characters','new-password')}${pw('acct-p2','Same password again','new-password')}<div class="er" role="alert"></div><button class="go">Create and sign in</button></form><p class="fine">Everything is locked with this password before it leaves your device, so nobody can reset or recover it. Let your device save it.</p>`:
   v==='in'?`<h2 id="acct-h">Sign in</h2><p>For the owner of this map. Your settings and homes will replace the ones on this device.</p><form id="acct-f">${user}${pw('acct-p','Password','current-password')}<div class="er" role="alert"></div><button class="go">Sign in</button></form>`:
   `<h2 id="acct-h">Signed in</h2><p id="acct-s"></p><button type="button" class="go" id="acct-now">Sync now</button><button type="button" class="go q" id="acct-out">Sign out on this device</button><p class="fine">Changes sync by themselves. Signing out removes your key, homes, shortlist and settings from this device. They stay on your others.</p>`);ui();
  const f=D.querySelector('#acct-f');if(f)f.addEventListener('submit',e=>{e.preventDefault();signIn(v==='new')})}
function ui(){B0.querySelector('.tx-l').textContent=S?'Signed in':'Sign in';B0.querySelector('.tx-s').textContent=S?'Synced':'Sign in';const s=D.querySelector('#acct-s');if(!s)return;if(!S&&view==='on'){show('in');D.querySelector('.er').textContent='The password was changed. Sign in again.';return}
  const m=S&&S.at?Math.round((Date.now()-S.at)/6e4):null;s.textContent=going?'Syncing…':err?(say[err]||'Something went wrong. It will try again.')+' Your changes are safe on this device.':late?'Changes from another device are ready. They will load when you close this.':m==null?'Not synced yet.':'Last synced '+(m<1?'just now':m<60?m+' min ago':new Date(S.at).toLocaleString([],{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}))+'.'}
async function signIn(fresh){const p=D.querySelector('#acct-p').value,p2=D.querySelector('#acct-p2'),er=D.querySelector('.er'),b=D.querySelector('.go');er.textContent='';
  if(p.length<10){er.textContent='Use at least 10 characters.';return}if(p2&&p2.value!==p){er.textContent='The two passwords don\'t match.';return}
  b.disabled=true;const was=b.textContent;b.textContent='Signing in…';if(typeof flush==='function')flush();
  try{S={...await derive(p),rev:0,b:null,at:0};if(fresh)await call('claim');else await call('get');keep();touch=0;await step({fresh:true});err='';show('on')}
  catch(e){const c=e.code||'offline';if(!(S&&S.at)&&!get(SK))S=null;if(c==='claimed'){show('in');D.querySelector('.er').textContent='A password was already chosen. Enter it here.';return}if(S){err=c;show('on');return}er.textContent=say[c]||'Something went wrong. Try again.';b.disabled=false;b.textContent=was}ui()}
D.addEventListener('click',async e=>{if(e.target.id==='acct-now'){touch=0;const r=run();ui();await r}
  if(e.target.id==='acct-out'){if(!confirm('Sign out and remove your key, homes, shortlist and settings from this device?'))return;await run();if(S&&(err||dirty()&&!late)&&!confirm('Your latest changes couldn\'t be saved to your account. Sign out anyway and lose them?'))return;await wipe()}});
async function wipe(){S=null;READY=false;clearTimeout(saveT);await Promise.race([stash.drop(''),new Promise(r=>setTimeout(r,1500))]);try{sessionStorage.clear();Object.keys(localStorage).filter(k=>k.startsWith('ahm-')).forEach(k=>localStorage.removeItem(k))}catch(e){}history.replaceState(null,'',location.pathname);location.reload()}
const B0=document.getElementById('acct-open');B0.hidden=false;B0.addEventListener('click',async()=>{if(S){show('on');D.showModal();return}show('wait');D.showModal();
  if(!window.crypto||!crypto.subtle){show('none','This browser can\'t do a private sign-in.');return}
  try{const r=await call('status');if(D.open)show(!r.ready?'none':r.claimed?'in':'new')}catch(e){if(D.open)show('none',say.offline)}});
if(S)run();else free();ui();setTimeout(free,6000);
return {first,on:()=>!!S,homesOff(){if(S){S.off=1;if(S.b)for(const k of ['key','f','star','seen','la'])delete S.b[k];keep()}},homesOnAgain(){if(S&&S.off){delete S.off;keep()}},_s:()=>({S,err,late,going:!!going}),run}})();
