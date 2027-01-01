// Homes for sale: a private, optional layer. index.html loads this file only in a browser where it was switched
// on by opening the map once with #homes=1. The person's own RealtyAPI key, the listings and saved homes stay in
// that browser's storage; nothing here belongs in the repository. Shares index.html's functions and variables.
(()=>{
const LS={get(k,d){try{return JSON.parse(localStorage.getItem('ahm-fs-'+k))??d}catch(e){return d}},set(k,v){try{localStorage.setItem('ahm-fs-'+k,JSON.stringify(v));return true}catch(e){return false}}};
const API='https://zillow.realtyapi.io/search/bymapbounds',KEEP=10,on=()=>MODE==='score'&&HTAB,TYPES={singleFamily:'House',townhome:'Townhome',condo:'Condo',multiFamily:'Multi-family',manufactured:'Manufactured',land:'Land',lot:'Land'};
LS.set('on',1);if(window.SYNC&&ST.homes==='1')SYNC.homesOnAgain();
let KEY=LS.get('key',''),L0=LS.get('load',null),STAR=LS.get('star',{}),SEEN=LS.get('seen',{}),H=[],SEL=null,SHOWN=[],MORE=25,BUSY=false,left=LS.get('left',null),msg='',layer=L.layerGroup();
map.createPane('homes').style.zIndex=610;

// ---- panel
const css=document.createElement('style');css.textContent=`
#hs-list{list-style:none;margin:8px 0 0;padding:0;background:var(--panel);border-radius:12px;overflow:hidden}
#hs-list li{display:flex;gap:10px;align-items:center;padding:9px 12px;cursor:pointer;border-top:.5px solid var(--line)}#hs-list li:first-child{border-top:0}#hs-list li:hover{background:var(--fill)}#hs-list li.sel{background:color-mix(in srgb,var(--acc) 10%,transparent)}
#hs-list .nm{flex:1;min-width:0}#hs-list .nm b{display:block;font-size:15px;font-weight:600}#hs-list .nm span{display:block;font-size:13px;color:var(--mute);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#hs-list .sc{font-weight:600;font-size:15px;color:var(--acc)}
.hs-tag{display:inline-block;font-style:normal;font-size:11px;font-weight:600;border-radius:5px;padding:1px 5px;margin-left:5px;background:rgba(52,168,83,.16);color:#1f7a41}.hs-tag.gone{background:rgba(142,142,147,.25);color:var(--mute)}
body:not(.hs-tab) #hs,body:not(.hs-tab) #hs-where,body.hs-tab #rankbox,body.hs-tab:not(.hs-edit) #mhbox,body.hs-tab #mhbox>.mhn,body.hs-tab #match{display:none}
body.hs-tab #card.idle{display:none}#hs .two select{max-width:92px}#hs-ctl>.group{margin-bottom:0}#hs-lh{align-items:center}#hs-sort{max-width:150px}#hs-key{display:flex;gap:6px;padding:10px 0}#hs-key input{flex:1;min-width:0;border:0;border-radius:9px;background:var(--fill);color:var(--ink);font:inherit;font-size:13px;padding:7px 11px}
#hs-load,#hs-area{width:100%;border:0;border-radius:10px;padding:9px;margin:10px 0;font-weight:600;background:var(--acc);color:#fff}#hs-load:disabled,#hs-area:disabled{opacity:.5}#hs-area:not([hidden])+#hs-load{margin-top:0;background:var(--fill);color:var(--acc)}
#hs-main{display:flex;flex-direction:column}#hs-lh{order:3}#hs-list{order:4}#hs-ld{order:2}#hs-msg{order:2}#hs.calm:not(.open) #hs-ld{order:5}#hs.calm #hs-msg{order:6}#hs-main>p{order:7}
#hs-where{margin-top:10px}.hs-sum{display:flex;align-items:center;gap:12px;background:var(--panel);border-radius:12px;padding:10px 14px;font-size:13px;line-height:1.35;margin:0 0 6px}.hs-sum>div{flex:1;min-width:0}.hs-sum .link{flex:none}body:not(.hs-edit) #hs-fg{display:none}#hs-ft{font-weight:600;font-size:15px}#hs-wt{color:var(--mute)}#hs-lh{margin-top:12px}
.hs-cl span{display:flex;align-items:center;justify-content:center;transform:translate(-50%,-50%);border-radius:50%;background:#1d1d1f;color:#fff;border:2px solid #fff;box-shadow:0 1px 5px rgba(0,0,0,.45);font:600 12px/1 -apple-system,system-ui,sans-serif;box-sizing:border-box}.hs-cl.top span,.hs-pin.top span{background:#15803d;color:#fff;border-color:#fff}
.hero .hs-cm{margin-left:auto;text-align:right}.hero .hs-cm b{display:block;font-size:17px;font-weight:600;color:var(--ink);letter-spacing:0}
.hs-act{display:flex;gap:8px;margin:0 0 12px}.hs-act .hs-go{flex:1;margin:0}.card .hs-act .save{flex:none;width:auto;margin:0;padding:8px 16px}@media (max-width:820px){.hero.hs-hero{margin:6px 0 9px}.hero.hs-hero b{font-size:44px}.hero .hs-cm b{font-size:17px!important}}
.card details .why{margin:8px 0 0}.card details .why>b{display:none}.hs-key10{display:flex;align-items:center;gap:6px;margin:0 14px 2px;order:3;font-size:13px;color:var(--mute)}.hs-key10 i{width:10px;height:10px;border-radius:50%;background:#15803d;border:1.5px solid #fff;box-shadow:0 0 0 .5px var(--line)}
.hs-pin span{display:inline-block;transform:translate(-50%,-50%);background:#fff;color:#1d1d1f;font:600 11.5px/1 -apple-system,system-ui,sans-serif;padding:5px 7px;border-radius:999px;border:2px solid var(--c,#8e8e93);box-shadow:0 1px 4px rgba(0,0,0,.35);white-space:nowrap}
@media (pointer:coarse){.hs-pin span::before{content:'';position:absolute;inset:-9px -5px}}
.hs-tag.vw{background:rgba(142,142,147,.2);color:var(--mute)}.hs-pin.seen span{background:#dcdce1;color:#55555a}.hs-pin.top.seen span{background:#d3e9da;color:#14532d;border-color:#15803d}.hs-cl.seen span{background:#dcdce1;color:#55555a}.hs-cl.top.seen span{background:#d3e9da;color:#14532d;border-color:#15803d}.dark .hs-tag.vw{color:var(--mute)}
.hs-pin.on span,.hs-pin.on.seen span{background:#1d1d1f;color:#fff}.hs-pin{z-index:1}.hs-pin.on{z-index:9999!important}
.hs-facts{font-size:15px;margin:4px 0 0}.hs-ph{position:relative;margin:0 0 10px;border-radius:12px;overflow:hidden;background:var(--fill)}.hs-ph[hidden],.sl[hidden]{display:none!important}.hs-ph .tr{display:flex;overflow-x:auto;overflow-y:hidden;scroll-snap-type:x mandatory;overscroll-behavior-x:contain;scrollbar-width:none;aspect-ratio:3/2}.hs-ph .tr::-webkit-scrollbar{display:none}.hs-ph .sl{flex:0 0 100%;height:100%;scroll-snap-align:start;scroll-snap-stop:always;display:flex;align-items:center;justify-content:center}.hs-ph img{width:100%;height:100%;object-fit:cover;cursor:zoom-in;display:block}.hs-ph .sl a{font-size:15px;font-weight:600;padding:20px;text-align:center}
.hs-ph::after{content:attr(data-n);position:absolute;right:8px;bottom:8px;background:rgba(0,0,0,.6);color:#fff;font-size:13px;font-weight:600;border-radius:999px;padding:3px 8px;pointer-events:none}.hs-ph[data-n=""]::after{display:none}.hs-ph button{position:absolute;top:50%;transform:translateY(-50%);width:32px;height:32px;border:0;border-radius:50%;background:rgba(0,0,0,.5);color:#fff;font:600 20px/1 system-ui;cursor:pointer;padding:0 0 3px}.hs-ph .pv{left:8px}.hs-ph .nx{right:8px}.hs-ph.a .pv,.hs-ph.z .nx{display:none}@media (pointer:coarse){.hs-ph:not(.big) button{display:none}}
#hs-pd{width:100vw;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;border:0;border-radius:0;background:#000;overflow:hidden}#hs-pd .hs-ph{height:100%;margin:0;border-radius:0;background:#000}#hs-pd .tr{height:100%;aspect-ratio:auto}#hs-pd img{object-fit:contain;cursor:default}#hs-pd .sl a{color:#fff}#hs-pd .hs-ph::after{right:auto;left:50%;transform:translateX(-50%);bottom:calc(16px + env(safe-area-inset-bottom));font-size:15px}#hs-pd .x{position:absolute;z-index:1;top:calc(12px + env(safe-area-inset-top));right:12px;width:40px;height:40px;border:0;border-radius:50%;background:rgba(60,60,60,.8);color:#fff;font-size:17px;cursor:pointer}
.hs-go{display:block;text-align:center;border-radius:10px;padding:9px;font-weight:600;font-size:15px;background:var(--acc);color:#fff;text-decoration:none;margin:0 0 8px}
.hs-row{display:flex;justify-content:space-between;gap:12px;font-size:13px;padding:5px 0;border-top:.5px solid var(--line)}.hs-row span{color:var(--mute)}.hs-row b{font-weight:600;text-align:right}
.dark .hs-tag{color:#6fdc93}@media (max-width:820px){#hs-key input{font-size:16px}}
#hs-fg .sel select{width:176px}#hs-fg .two{width:176px}#hs-fg .two select{width:85px;max-width:none;padding:0 21px 0 9px;background-position:right 7px center}.hrow #hs-sort{width:150px}
#hs-list li:not([data-h]) .nm span{white-space:normal;line-height:1.4}.hrow>span{white-space:nowrap}
.hs-mo{display:block;border:0;background:none;padding:3px 0 2px;margin:0;font:inherit;font-size:15px;color:var(--acc);cursor:pointer;text-align:left}.hs-mine{margin:0 0 12px}.hs-st{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}.hs-st button{border:0;border-radius:var(--cr);min-height:var(--ch);padding:0 4px;background:var(--fill);color:var(--ink);font:inherit;font-size:13px;font-weight:500;cursor:pointer}.hs-st button[aria-pressed=true]{background:var(--ink);color:var(--panel);font-weight:600}
#hs-note{display:block;width:100%;box-sizing:border-box;margin:8px 0 0;border:0;border-radius:var(--cr);padding:9px 11px;min-height:60px;max-height:180px;resize:none;field-sizing:content;background:var(--fill);color:var(--ink);font:inherit;font-size:15px;line-height:1.35}#hs-note:focus{outline:none;box-shadow:0 0 0 2px var(--acc)}.hs-mine p{font-size:13px;color:var(--mute);margin:8px 0 0}
.hs-tag.st{background:color-mix(in srgb,var(--acc) 14%,transparent);color:var(--acc)}.dark .hs-tag.st{color:#6cb2ff}#hs-list .nm .nt{font-style:italic}#hs-sv{order:3;margin:0 14px 4px;font-size:13px;color:var(--mute)}#hs-sv .link{font-size:13px;font-weight:500;padding:6px 0}#hs-list .nm b small{font-size:13px;font-weight:500;color:var(--mute)}#hs-list .nm b{display:flex;flex-wrap:wrap;align-items:center;gap:0 6px}#hs-list .nm b .hs-tag{margin:0}
#hs-loan{max-width:420px}#hs-loan .tot{font-size:20px;font-weight:600;margin:2px 0 8px}#hs-loan .sel{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:46px;border-bottom:.5px solid var(--line);font-size:15px}#hs-loan .sel>span{display:flex;gap:6px;align-items:center}#hs-loan input,#hs-loan select{width:92px;box-sizing:border-box;height:var(--ch);border:0;border-radius:var(--cr);background-color:var(--fill);color:var(--ink);font:inherit;font-size:16px;padding:0 10px}#hs-loan select{width:auto;padding-right:30px;background-position:right 10px center}#hs-loan p{margin:12px 0 0;color:var(--mute)}#hs-loan-b{min-height:150px}
#hs-cmp{width:fit-content;min-width:min(420px,calc(100% - 32px));max-width:min(1100px,calc(100% - 32px))}#hs-cmp thead img{display:block;width:100%;height:84px;object-fit:cover;border-radius:8px;background:var(--fill)}@media (max-width:820px){#hs-cmp thead img{height:56px}}@media (max-height:500px){#hs-cmp thead img{display:none}}#hs-cmp td .nt{white-space:pre-wrap;overflow-wrap:anywhere}
#hs-list .th{position:relative;flex:none;width:76px;height:76px;border-radius:10px;overflow:hidden;background:var(--fill) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%238e8e93' stroke-width='1.6' stroke-linejoin='round'%3E%3Cpath d='M4 11l8-7 8 7v9H4z'/%3E%3C/svg%3E") 50%/24px no-repeat}#hs-list .th img{width:100%;height:100%;object-fit:cover;display:block}#hs-list .th i{position:absolute;left:0;right:0;bottom:0;padding:2px 0 3px;text-align:center;font-style:normal;font-size:11px;line-height:1.2;font-weight:600;background:rgba(0,0,0,.58);color:#fff}#hs-list li.seen .th img{opacity:.72}
.hs-row{flex-wrap:wrap;gap:0 12px;padding:7px 0}.hs-row span{white-space:nowrap}.hs-row b{flex:1}.hs-row b span{white-space:normal;color:inherit}.hs-row small{flex:0 0 100%;text-align:right;font-size:11px;color:var(--mute)}
@media (max-width:820px){#hs-fg .sel select,#hs-fg .two{width:200px}#hs-fg .two select{width:97px}}@media (max-width:820px){.hrow #hs-sort{width:178px;max-width:none}}@media (max-width:389px){#hs-fg .sel select,#hs-fg .two{width:174px}#hs-fg .two select{width:84px;font-size:13px}}`;document.head.appendChild(css);
// The card stays out of the way until it holds something to act on. A class does this, not :has(): Safari can miss that :has()
// has changed, which left an opened home hidden on iPad.
const idle=()=>$('card').classList.toggle('idle',!$('card').querySelector('button'));idle();new MutationObserver(idle).observe($('card'),{childList:true,subtree:true});
// what the home itself must have: [key, label, smallest choices, largest choices, value, how to show a choice]
const num=n=>n.toLocaleString(),ac=v=>v===.25?'¼ acre':v===.5?'½ acre':v===.75?'¾ acre':v+(v===1?' acre':' acres');
const FD=[['beds','Bedrooms',[1,2,3,4,5,6],[1,2,3,4,5,6],h=>h.b,String],['baths','Bathrooms',[1,2,3,4,5],null,h=>h.ba,String],['sf','Square feet',[750,1000,1250,1500,1750,2000,2500,3000,3500,4000,5000],[1000,1250,1500,1750,2000,2500,3000,3500,4000,5000,7500],h=>h.sf,num],
  ['ac','Lot size',[.1,.25,.5,.75,1,2,5,10],[.25,.5,.75,1,2,5,10],h=>h.ac,ac],['yr','Year built',[1950,1960,1970,1980,1990,2000,2010,2015,2020,2025],null,h=>h.y,String]];
const opt=(v,t)=>`<option value="${v}">${t}</option>`,box=document.createElement('div');box.id='hs';
box.innerHTML=`<div id="hs-where"><div class="hs-sum"><div><div id="hs-ft"></div><div id="hs-wt"></div></div><button type="button" class="link" id="hs-clear" hidden>Clear</button><button type="button" class="link" id="hs-fo" aria-expanded="false" aria-controls="hs-fg mhbox">Change</button></div><div class="group" id="hs-fg">
${FD.map(([k,n,lo,hi,,f])=>`<div class="sel"><label for="hs-${k}">${n}</label>${hi?`<span class="two"><select id="hs-${k}" aria-label="${n}, at least">${opt('','No min')}${lo.map(v=>opt(v,f(v)+(k==='beds'?'+':''))).join('')}</select><select id="hs-${k}x" aria-label="${n}, at most">${opt('','No max')}${hi.map(v=>opt(v,f(v))).join('')}</select></span>`:`<select id="hs-${k}">${opt('','Any')}${lo.map(v=>opt(v,k==='yr'?v+' or newer':v+'+')).join('')}</select>`}</div>`).join('')}
<div class="sel"><label for="hs-type">Type</label><select id="hs-type">${opt('','Any')}${opt('singleFamily','Houses')}${opt('townhome','Townhomes')}${opt('condo','Condos')}</select></div></div></div>
<div id="hs-main"><form id="hs-key"><input id="hs-k" type="password" placeholder="Paste your RealtyAPI key" aria-label="RealtyAPI key" autocomplete="off"><button class="primary">Save</button></form>
<div id="hs-ld"><button type="button" id="hs-area">Load homes in matching areas</button><button type="button" id="hs-load">Load homes in this view</button></div>
<div class="hint" id="hs-msg" style="margin:6px 14px 0" aria-live="polite"></div>
<h2 class="hrow" id="hs-lh"><span>Homes <span id="hs-n"></span></span><select id="hs-sort" aria-label="Sort homes by">${opt('fit','Best score')}${opt('new','Newest')}${opt('price','Lowest price')}${opt('value','Best $ per sq ft')}${opt('sf','Largest')}${opt('ac','Biggest lot')}${opt('star','Saved homes only')}${opt('out','Ruled-out homes')}</select></h2><div id="hs-sv" hidden><button type="button" class="link" id="hs-cmp-open"></button></div><div class="hs-key10" id="hs-k10"><i></i>Green on the map: the first ten in this list</div><ol id="hs-list"></ol>
<p class="hint" style="margin:14px 14px 0"><button type="button" class="link" id="hs-off">Turn off homes for sale</button></p></div>`;
$('mhbox').before(box.firstChild);$('mhbox').after(box);let FOPEN=false;$('hs-fo').addEventListener('click',()=>{FOPEN=!FOPEN;ui()});
const tab=document.createElement('button');tab.dataset.mode='homes';tab.setAttribute('role','tab');tab.setAttribute('aria-selected','false');tab.tabIndex=-1;tab.textContent='Homes';
{const n=document.querySelector('.tabs [data-mode=score]');n.textContent='Areas';const w=document.querySelector('.tabs .hold');if(w)w.remove();n.after(tab)}
tab.addEventListener('click',()=>{setMode('homes');if(PHONE.matches&&SHEET==='peek')setSheet('half')});
// the price limit is one setting shown in both tabs: with the home's own filters here, with the must-haves in Areas
const priceRow=$('pr'),mhG=priceRow.parentNode,seat=()=>{const g=on()?$('hs-fg'):mhG;if(priceRow.parentNode!==g)g.prepend(priceRow)};
// ---- filters. They go to the service too, so a tighter search uses fewer requests; a looser one needs a new load
const FK=FD.flatMap(d=>d[3]?[d[0],d[0]+'x']:[d[0]]).concat('type'),F=LS.get('f',{}),flt=()=>Object.fromEntries(FK.map(k=>[k,$('hs-'+k).value]));
FK.concat('sort').forEach(k=>{const e=$('hs-'+k);e.value=F[k]&&[...e.options].some(o=>o.value===F[k])?F[k]:e.options[0].value;e.addEventListener('change',()=>{
  const p=k.endsWith('x')?k.slice(0,-1):k+'x',q=FK.includes(p)&&$('hs-'+p),[lo,hi]=k.endsWith('x')?[q,e]:[e,q];if(q&&lo.value&&hi.value&&+lo.value>+hi.value)q.value='';keepF()})});
function keepF(){FK.concat('sort').forEach(k=>F[k]=$('hs-'+k).value);LS.set('f',F);MORE=25;ui();render()}
$('hs-clear').addEventListener('click',()=>{FK.forEach(k=>$('hs-'+k).value='');const p=$('mh-pmin').value||$('mh-pmax').value;$('mh-pmin').value=$('mh-pmax').value='';keepF();if(p)draw()});
// a home whose listing leaves a figure out does not pass a filter on it
const fits=(h,f)=>FD.every(([k,,,hi,get])=>{const v=get(h),a=+f[k]||0,b=hi&&+f[k+'x']||0;return !a&&!b||v!=null&&v>0&&(!a||v>=a-1e-3)&&(!b||v<=b+1e-3)})&&(!f.type||h.k===f.type);
const covers=(was,now)=>FD.every(([k,,,hi])=>(!+was[k]||+now[k]>=+was[k])&&(!hi||!+was[k+'x']||+now[k+'x']&&+now[k+'x']<=+was[k+'x']))&&(!was.type||was.type===now.type);
const rg=r=>['min','max'].map(k=>+(new RegExp(k+':(\\d+)').exec(r||'')||[])[1]||0),coversR=(was,now)=>{const [a,b]=rg(was),[c,d]=rg(now);return (!a||c>=a)&&(!b||d&&d<=b)};
// the same filters in the service's words
function fq(f){const q={homeType:{singleFamily:'Houses',townhome:'Townhomes',condo:'Condos/Co-ops'}[f.type]||'Houses, Townhomes, Condos/Co-ops'},r=(a,b,m)=>[+a&&'min:'+Math.floor(a*m),+b&&'max:'+Math.ceil(b*m)].filter(Boolean).join(', ');
  if(+f.beds)q.bed_min=Math.min(5,f.beds);if(+f.bedsx&&+f.bedsx<5)q.bed_max=f.bedsx;if(+f.baths)q.bathrooms=['','OnePlus','TwoPlus','ThreePlus','FourPlus'][Math.min(4,f.baths)];
  if(+f.sf||+f.sfx)q.squareFeetRange=r(f.sf,f.sfx,1);if(+f.ac||+f.acx)q.lotSizeRange=r(f.ac,f.acx,43560);if(+f.yr)q.yearBuiltRange='min:'+f.yr;return q}

// ---- loading listings: only when asked, plus once a day for the last view loaded
// Photos stay on Zillow's servers. Only their ids are kept, 22 characters each and packed together. Every id goes in the
// browser's file storage (FULL); the list itself, which has far less room, carries the first few in case that storage is cleared.
let FULL={};const PH=15,packPh=u=>u.map(x=>(/\/fp\/([0-9a-f]{32})-/.exec(x)||[])[1]).filter(Boolean).map(x=>btoa(String.fromCharCode(...x.match(/../g).map(y=>parseInt(y,16)))).slice(0,22)).join(''),
  photos=h=>(FULL[h.id]||h.ph||'').match(/.{22}/g)?.map(x=>'https://photos.zillowstatic.com/fp/'+[...atob(x+'==')].map(c=>c.charCodeAt(0).toString(16).padStart(2,'0')).join('')+'-p_f.jpg')||[],
  slimPh=(A,n)=>A.forEach(h=>{if(h.ph)h.ph=h.ph.slice(0,22*n)});
const trim=r=>{const p=r.property;if(!p||!p.location||!p.price||!p.price.value)return null;const t=TYPES[p.propertyType]||'Home',lot=p.lotSizeWithUnit;if(t==='Land')return null;
  return {id:p.zpid,la:p.location.latitude,lo:p.location.longitude,a:p.address.streetAddress,c:p.address.city,zipc:p.address.zipcode,$:p.price.value,ch:p.price.priceChange||0,b:p.bedrooms,ba:p.bathrooms,sf:p.livingArea,y:p.yearBuilt,
    ac:lot?lot.lotSizeUnit==='acres'?lot.lotSize:lot.lotSize/43560:null,k:p.propertyType,...(u=>u.length?{ph:packPh(u),pn:u.length}:{})(p.media&&p.media.allPropertyPhotos&&p.media.allPropertyPhotos.highResolution||[]),on:p.listingDateTimeOnZillow||null,d:p.daysOnZillow,ze:p.estimates&&p.estimates.zestimate,st:p.listing&&p.listing.marketingStatus,nc:!!(p.listing&&p.listing.listingSubType&&p.listing.listingSubType.isNewConstruction)}};
// one page of results for a box; throws with a message people can read
let cost=0;const NONE='No areas match. Loosen a must-have.';
async function ask(b,range,page,f){if(low())throw Object.assign(new Error(`Stopped with ${left} of your free monthly requests left.`),{floor:true});
  const q=new URLSearchParams({northLatitude:b[2],southLatitude:b[0],eastLongitude:b[3],westLongitude:b[1],listingStatus:'For_Sale',sortOrder:'Price_Low_to_High',...fq(f),page});if(range)q.set('listPriceRange',range);
  const r=await fetch(API+'?'+q,{headers:{'x-realtyapi-key':KEY}}),c=r.headers.get('x-credits-remaining');cost++;if(c!=null&&c!==''){left=+c;LS.set('left',left);LS.set('leftAt',Date.now())}
  if(r.status===401||r.status===403)throw Object.assign(new Error('RealtyAPI did not accept this key.'),{lockout:true});
  if(r.status===402||r.status===429)throw new Error('Your free requests for this month are used up.');if(!r.ok)throw new Error('RealtyAPI had a problem ('+r.status+'). Try again later.');
  const d=await r.json().catch(()=>null);if(!d||typeof d!=='object')throw new Error('RealtyAPI sent back something unreadable. Try again later.');return {total:(d.resultsCount&&d.resultsCount.totalMatchingCount)||0,pages:Math.min(5,(d.pagesInfo&&d.pagesInfo.totalPages)||1),raw:d.searchResults||[]}}
// a count saved over a month ago says nothing about this month
const low=()=>{if(left!=null&&Date.now()-LS.get('leftAt',Date.now())>31*864e5)left=null;return left!=null&&left<=KEEP};
// the rest of a box after its first page. One search stops at 1,000 homes, so a fuller box goes on from the last price reached
async function rest(b,range,d,add,f){const hi=(/max:(\d+)/.exec(range)||[])[1];let from=+(/min:(\d+)/.exec(range)||[])[1]||0;
  for(let n=0;n<12;n++){let last=d;for(let p=2;p<=d.pages;p++){last=await ask(b,range,p,f);add(last)}
    if(d.total<=1000)return true;const top=Math.max(0,...last.raw.map(x=>+(x.property&&x.property.price&&x.property.price.value)||0));if(top<=from)return false;
    from=top;range='min:'+top+(hi?', max:'+hi:'');d=await ask(b,range,1,f);add(d)}
  return false}
async function load(what,range,auto,f=flt()){if(BUSY||!KEY)return;BUSY=true;msg='';cost=0;ui();
  const out=new Map(),{boxes,keep}=what,add=d=>d.raw.forEach(x=>{const h=trim(x);if(h&&fits(h,f)&&(!keep||keep(h)))out.set(h.id,h)});let stop='',full=true,went=false;
  const step=(i,n)=>{BUSY=n>1?`Loading… ${i} of ${n}`:true;ui()};
  try{const F=[];for(const b of boxes){step(F.length+1,boxes.length);const d=await ask(b,range,1,f);went=true;add(d);F.push([b,d])}
    const more=F.reduce((a,[,d])=>a+Math.max(0,Math.ceil(d.total/200)-1),0),homes=F.reduce((a,[,d])=>a+d.total,0);
    if(left!=null&&more&&more>left-KEEP)throw Object.assign(new Error(`Loading all of these would take about ${more} more requests and you have ${left} left. Tighten your filters or set a price limit.`),{cancel:true});
    if(!auto&&more>15&&!confirm(`This search covers about ${homes.toLocaleString()} homes${keep?', before leaving out those outside your matching areas':''}. Loading it takes about ${more} more requests${left!=null?` of the ${left} you have left this month`:''}. Load them all?\n\nTighter filters or a price limit make it cheaper.`))throw Object.assign(new Error('Not loaded. Tighten your filters or set a price limit to use fewer requests.'),{cancel:true});
    let i=0;for(const [b,d] of F){step(++i,F.length);if(!await rest(b,range,d,add,f))full=false}}
  catch(e){full=false;stop=e instanceof TypeError?'Could not reach RealtyAPI. Check your connection.':e.message;if(e.lockout){KEY='';LS.set('key','')}if(e.cancel||e.lockout)went=false}
  if(went){L0={at:Date.now(),...what.save,range,flt:f,homes:[...out.values()],full,cost};
    {const F={};for(const id in STAR)if(FULL[id])F[id]=FULL[id];L0.homes.forEach(h=>{if(h.ph)F[h.id]=h.ph});FULL=F;await Promise.race([stash.put('homes-ph',JSON.stringify(F)),new Promise(r=>setTimeout(r,4000))])} // before the list, which starts a sync
    slimPh(L0.homes,Math.max(1,Math.min(PH,Math.floor(3e4/L0.homes.length))));let fit=LS.set('load',L0);if(!fit){slimPh(L0.homes,1);fit=LS.set('load',L0)}await build();if(!fit){LS.set('load',null);stop=(stop?stop+' ':'')+'This browser has no room to keep a list this big, so it will be gone when you close the page.'}if(!stop&&!full)stop='Some homes in the busiest places could not be loaded. Zoom in there to load them.';else if(stop&&!full)stop+=' This list is incomplete.'}
  msg=stop;BUSY=false;ui();render()}
const viewOf=b=>({boxes:[b],save:{b}});
// ---- homes in the areas that pass the must-haves. The service only searches boxes, so cover the areas with a few
// tight ones, sized by how many people live there, and keep only homes inside a matching area.
const SETS=()=>({sch:SA,hex:HX,bg:BGS,tract:TR}),areaKey=()=>['pmin','pmax','sch','cr','cm'].map(k=>k==='cm'&&!WORK.ready?'':$('mh-'+k).value).concat(WORK.ready&&$('mh-cm').value?[WORK.peak,...WORK.places.map(p=>p.la.toFixed(4)+','+p.lo.toFixed(4))].join(' '):'',$('cty').value,$('minscore').value,'').join('|');
const cmNow=()=>WORK.ready&&+$('mh-cm').value?{m:+$('mh-cm').value,w:[WORK.peak,...WORK.places.map(p=>p.la.toFixed(4)+','+p.lo.toFixed(4))].join(' ')}:null;
// does the last load already hold every home the current settings could show?
let idS=null,idF=null;function covered(){if(!coversR(L0.range,range())||!covers(L0.flt||{},flt()))return false;if(!L0.ids)return true;if(areaKey()===L0.key)return true;
  if(!musts().length||L0.unit!==$('unit').value)return false;const c=cmNow();if(L0.cm&&!(c&&c.w===L0.cm.w&&c.m<=L0.cm.m))return false;
  if(idF!==L0){idF=L0;idS=new Set(L0.ids)}return T.every(t=>t.hidden||idS.has(t.g))}
function areasOf(unit,ids,boxes){const S=SETS()[unit];if(!S)return null;const I=new Set(ids),A=S.filter(t=>I.has(t.g));if(!A.length)return null;
  const C=.01,X0=-85.7,Y0=32.7,W=270,H1=230,g=new Uint8Array(W*H1),put=(x,y)=>{const i=Math.floor((x-X0)/C),j=Math.floor((y-Y0)/C);if(i>=0&&j>=0&&i<W&&j<H1)g[j*W+i]=1},B=[];
  for(const t of A){let bb=[9e9,9e9,-9e9,-9e9];for(const p of t.geo){for(const r of p)for(let i=0,j=r.length-1;i<r.length;j=i++){const [x,y]=r[i],[u,v]=r[j],n=Math.ceil(Math.max(Math.abs(x-u),Math.abs(y-v))/C*3)||1;for(let k=0;k<n;k++)put(x+(u-x)*k/n,y+(v-y)*k/n);
        bb=[Math.min(bb[0],x),Math.min(bb[1],y),Math.max(bb[2],x),Math.max(bb[3],y)]}}
    for(let x=X0+(Math.floor((bb[0]-X0)/C)+.5)*C;x<bb[2];x+=C)for(let y=Y0+(Math.floor((bb[1]-Y0)/C)+.5)*C;y<bb[3];y+=C)if(t.geo.some(p=>pip(p,x,y)))put(x,y);B.push([bb,t])}
  // a commute limit also skips the parts of those areas that are too far
  const cm=WORK.ready?+$('mh-cm').value:0;if(cm&&!boxes)for(let j=0;j<H1;j++)for(let i=0;i<W;i++)if(g[j*W+i]){let hit=false;for(let a=0;a<6&&!hit;a++)for(let b=0;b<6&&!hit;b++){const x=Math.floor((X0+(i+a/5)*C-DT_BOX[0])/DT_DX),y=Math.floor((Y0+(j+b/5)*C-DT_BOX[1])/DT_DY);hit=x>=0&&y>=0&&x<DT_W&&y<DT_H&&inReach(y*DT_W+x,cm)}if(!hit)g[j*W+i]=0}
  const S2=new Float64Array((W+1)*(H1+1)),pop=new Float64Array(W*H1);(HX||TR).forEach(t=>{const i=Math.floor((t.lo-X0)/C),j=Math.floor((t.la-Y0)/C);if(i>=0&&j>=0&&i<W&&j<H1)pop[j*W+i]+=t.p||0});
  for(let j=0;j<H1;j++)for(let i=0;i<W;i++)S2[(j+1)*(W+1)+i+1]=pop[j*W+i]+S2[j*(W+1)+i+1]+S2[(j+1)*(W+1)+i]-S2[j*(W+1)+i];
  const fit=(a,b,c,d)=>{let x0=W,y0=H1,x1=-1,y1=-1;for(let j=b;j<=d;j++)for(let i=a;i<=c;i++)if(g[j*W+i]){if(i<x0)x0=i;if(i>x1)x1=i;if(j<y0)y0=j;if(j>y1)y1=j}return x1<0?null:[x0,y0,x1,y1]};
  // about one request per 50,000 people (more people when the filters rule out many homes), plus a half-empty last page for every box
  const f=flt(),per=5e4/((f.type==='singleFamily'?.6:f.type?.25:1)*(+f.beds>=5?.25:+f.beds===4?.6:1)*(+$('mh-pmax').value?.6:1));
  const price=q=>.5+(S2[(q[3]+1)*(W+1)+q[2]+1]-S2[q[1]*(W+1)+q[2]+1]-S2[(q[3]+1)*(W+1)+q[0]]+S2[q[1]*(W+1)+q[0]])/per;
  // split a box where it saves the most, trying the few best cuts at each level
  const memo=new Map(),t0=performance.now(),cut=(q,n)=>{const own=price(q),key=n+':'+q;if(!n||own<1)return [own,[q]];if(memo.has(key))return memo.get(key);const T2=[],t=(a,b)=>{if(a&&b)T2.push([price(a)+price(b),a,b])};
    for(let x=q[0];x<q[2];x++)t(fit(q[0],q[1],x,q[3]),fit(x+1,q[1],q[2],q[3]));for(let y=q[1];y<q[3];y++)t(fit(q[0],q[1],q[2],y),fit(q[0],y+1,q[2],q[3]));
    let r=[own,[q]];T2.sort((a,b)=>a[0]-b[0]).slice(0,performance.now()-t0>300?1:n>4?4:2).forEach(([,a,b])=>{const l=cut(a,n-1),m=cut(b,n-1);if(l[0]+m[0]<r[0])r=[l[0]+m[0],l[1].concat(m[1])]});memo.set(key,r);return r};
  const q=fit(0,0,W-1,H1-1);if(!q)return null;if(!boxes)boxes=cut(q,7)[1].map(q=>[Y0+q[1]*C,X0+q[0]*C,Y0+(q[3]+1)*C,X0+(q[2]+1)*C].map(v=>+v.toFixed(4)));
  return {boxes,keep:h=>boxes.some(b=>inB(h,b))&&B.some(([b,t])=>h.lo>=b[0]&&h.lo<=b[2]&&h.la>=b[1]&&h.la<=b[3]&&t.geo.some(p=>pip(p,h.lo,h.la))),save:{unit,ids,boxes,key:areaKey(),cm:cmNow()}}}
$('hs-area').addEventListener('click',async()=>{if(BUSY)return;BUSY=true;msg='';ui();let w=null,none=false;
  // the page may still be downloading the chosen kind of area
  try{await hexLoad();for(let i=0;i<100&&(!T.length||SETS()[$('unit').value]!==T||WORK.places.length&&!WORK.ready);i++)await new Promise(r=>setTimeout(r,200));
    const ids=T.filter(t=>!t.hidden).map(t=>t.g);none=!ids.length;w=areasOf($('unit').value,ids)}catch(e){}
  BUSY=false;if(w)load(w,range());else{msg=none?NONE:'The map is still loading. Try again in a moment.';ui()}});
const range=()=>{const a=+$('mh-pmin').value,b=+$('mh-pmax').value;return [a&&'min:'+a*1000,b&&'max:'+b*1000].filter(Boolean).join(', ')};
$('hs-load').addEventListener('click',()=>{const b=map.getBounds();load(viewOf([b.getSouth(),b.getWest(),b.getNorth(),b.getEast()].map(v=>+v.toFixed(5))),range())});
$('hs-key').addEventListener('submit',e=>{e.preventDefault();KEY=$('hs-k').value.trim();$('hs-k').value='';LS.set('key',KEY);msg='';ui()});
$('hs-off').addEventListener('click',async()=>{if(!confirm('Turn off homes for sale and erase your key, listings, saved homes and notes from this browser?'))return;
  if(window.SYNC)SYNC.homesOff();L0=null;SEL=null;await Promise.race([stash.drop('homes-'),new Promise(r=>setTimeout(r,1500))]);try{sessionStorage.removeItem('ahm-open')}catch(e){}Object.keys(localStorage).filter(k=>k.startsWith('ahm-fs-')).forEach(k=>localStorage.removeItem(k));location.hash='';location.reload()});

// ---- each home scored like an area, but at its exact spot and with its own price
let RK={},rkFor=null;
function rank(k,v){if(v==null)return null;if(!RK[k]){const A=T.filter(t=>t[k]!=null&&t['r_'+k]!=null).map(t=>[t[k],t['r_'+k]]).sort((a,b)=>a[0]-b[0]);RK[k]=A}
  const A=RK[k];if(!A.length)return null;if(v<=A[0][0])return v<A[0][0]?0:A[0][1];if(v>=A[A.length-1][0])return v>A[A.length-1][0]?100:A[A.length-1][1];
  let lo=0,hi=A.length-1;while(hi-lo>1){const m=(lo+hi)>>1;A[m][0]<=v?lo=m:hi=m}const [a,ra]=A[lo],[b,rb]=A[hi];return b===a?ra:ra+(rb-ra)*(v-a)/(b-a)}
const near=(L,la,lo)=>{let b=null,d=9;for(const t of L){const x=Math.hypot((t.lo-lo)*.83,t.la-la);if(x<d){d=x;b=t}}return d<.03?b:null};
let LA=null; // the matching areas behind the current list
// What a home takes from the hexagon it sits in. Kept in this browser with the list, so reopening the page doesn't need the
// whole hexagon file (5 MB, and a lot of memory on a phone)
const CK=['cr','tx','txr','txj','am','cv','c','inc','pov','ba','own','sch','z'];let PEND=!!L0;
const boxOf=t=>{if(!t._bx){let a=9e9,b=9e9,c=-9e9,d=-9e9;for(const p of t.geo)for(const [x,y] of p[0]){if(x<a)a=x;if(x>c)c=x;if(y<b)b=y;if(y>d)d=y}t._bx=[a,b,c,d]}return t._bx};
const areaAt=h=>SA.find(t=>{const b=boxOf(t);return h.lo>=b[0]&&h.lo<=b[2]&&h.la>=b[1]&&h.la<=b[3]&&t.geo.some(p=>pip(p,h.lo,h.la))});
async function saved(L){try{const r=await stash.get('homes-cells',60),d=r&&await soon(r.json(),4000);return d&&d.ar&&d.at===L.at&&d.of.length===L.homes.length?d:null}catch(e){return null}}
async function cells(L){await hexLoad();if(!HX)return null;
  const list=[],ix=new Map(),of=L.homes.map(h=>{const C=HX.filter(t=>Math.abs(t.la-h.la)<.012&&Math.abs(t.lo-h.lo)<.014),inn=C.find(t=>t.geo.some(p=>pip(p,h.lo,h.la))),pc=inn||near(C.length?C:HX,h.la,h.lo);if(!pc)return -1;
    if(!ix.has(pc)){ix.set(pc,list.length);list.push(Object.fromEntries(CK.map(k=>[k,pc[k]])))}return ix.get(pc)*2+(inn?1:0)});
  if($('unit').value!=='hex'){HX=null;HXP=null}return {at:L.at,of,list}}
// Put the list together. With nothing saved, show it at once with each home's area figures, then swap in the finer ones when the
// hexagons have loaded; if they never do, the list still works.
let bN=0;
async function build(){const run=++bN,L=L0;if(!L){H=[];return}if(!SA){PEND=true;return}
  try{LA=L.ids?areasOf(L.unit,L.ids,L.boxes):null;if(LA)Object.assign(LA.save,{key:L.key,cm:L.cm});
    const byG=new Map(SA.map(t=>[t.g,t]));let D=await saved(L);if(run!==bN)return;let AR=D?D.ar.map(g=>g?byG.get(g):undefined):null;
    if(!D){AR=L.homes.map(areaAt);make(L,AR,i=>AR[i]||near(SA,L.homes[i].la,L.homes[i].lo),()=>true);stats();PEND=false;ui();render();
      D=await cells(L).catch(e=>{console.warn('finer figures not loaded',e);return null});if(!D||run!==bN)return}
    make(L,AR,i=>D.of[i]<0?null:D.list[D.of[i]>>1],i=>D.of[i]&1);
    if(D.v){const V=new Map(D.v);H.forEach(h=>{const v=V.get(h.id);h.vs=v?v[0]:null;if(v)h.vn=v[1]})}
    else{stats();D.ar=AR.map(t=>t?t.g:0);D.v=H.filter(h=>h.vs!=null).map(h=>[h.id,[h.vs,h.vn]]);stash.put('homes-cells',JSON.stringify(D))}
  }catch(e){console.error('homes list',e)}finally{if(run===bN)PEND=false}}
function make(L,AR,cell,inside){H=L.homes.map((h,i)=>{const pc=cell(i);if(!pc)return null; // outside the 15 counties
    const ar=AR[i],s=inside(i)||!ar?pc:ar;return {...h,area:ar,hv:h.$,sch:s.sch,z:s.z,cr:pc.cr,tx:pc.tx,txr:pc.txr,txj:pc.txj,am:pc.am,cv:pc.cv,c0:pc.c,inc:pc.inc,pov:pc.pov,ba0:pc.ba,own:pc.own,home:1,c:pc.c,city:h.c}}).filter(Boolean)}
// price per square foot against similar homes nearby in what was loaded
function stats(){H.forEach(h=>{h.vs=null;if(!h.sf)return;const N=H.filter(x=>x!==h&&x.sf&&x.k===h.k&&x.sf>h.sf*.7&&x.sf<h.sf*1.4).map(x=>[miles(h,x),x.$/x.sf]).filter(x=>x[0]<=3).sort((a,b)=>a[0]-b[0]).slice(0,12).map(x=>x[1]).sort((a,b)=>a-b);
    if(N.length>=5){const m=N.length>>1,med=N.length%2?N[m]:(N[m-1]+N[m])/2;h.vs=h.$/h.sf/med-1;h.vn=N.length}})}
function scoreAll(){RK={};const ws=weights(),all=ws.reduce((a,x)=>a+x.w,0);H.forEach(h=>{h.cmp=WORK.ready?WORK.grids.map(G=>gridAt(G,h.la,h.lo)):null;h.cm=h.cmp?h.cmp.reduce((a,m)=>a+(m==null?150:m),0):null;
  const P=PARTS.map(p=>[p,rank(p.k,p.k==='ba'?h.ba0:h[p.k])]).filter(x=>x[1]!=null).map(([p,r])=>p.up?r:100-r);h.ec=P.length>1?P.reduce((a,b)=>a+b)/P.length:null;
  let s=0,w=0;ws.forEach(x=>{h['r_'+x.F.k]=rank(x.F.k,h[x.F.k]);const g=goodness(h,x);if(g!=null){s+=g*x.w;w+=x.w}});h.s=w&&w>=.6*all?s/w:null})}

// ---- drawing
const k$=v=>v>=1e6?'$'+(v/1e6).toFixed(2).replace(/0$/,'')+'M':'$'+Math.round(v/1000)+'k',full$=v=>'$'+Math.round(v).toLocaleString();
const facts=h=>[h.b!=null&&h.b+' bd',h.ba!=null&&h.ba+' ba',h.sf&&h.sf.toLocaleString()+' sq ft'].filter(Boolean).join(' · ');
// days listed keep counting between loads
// Most listing dates arrive as midnight UTC, meaning that calendar day; read in Atlanta's time they would fall a day early. The few
// with a time of day are real moments. dayOf gives the day either way, as midnight UTC.
const ET=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'numeric',day:'numeric'}),dayET=t=>{const [m,d,y]=ET.format(t).split('/');return Date.UTC(y,m-1,d)},
  dayOf=t=>t%864e5?dayET(t):t,listed=h=>h.on?new Date(dayOf(h.on)).toLocaleDateString('en-US',{timeZone:'UTC',month:'short',day:'numeric',year:'numeric'}):'';
let today=0,todayAt=0;const now=()=>{if(Date.now()-todayAt>6e4){todayAt=Date.now();today=dayET(todayAt)}return today};
const age=h=>h.on?Math.max(0,Math.round((now()-dayOf(h.on))/864e5)):h.d;
const tags=h=>(STAR[h.id]&&STAR[h.id].sx?`<i class="hs-tag ${STAR[h.id].sx==='out'?'gone':'st'}">${STX[STAR[h.id].sx]}</i>`:'')+(age(h)<=3?'<i class="hs-tag">New</i>':'')+(h.ch<0?`<i class="hs-tag">−${k$(-h.ch)}</i>`:'')+(h.gone?'<i class="hs-tag gone">Not in latest load</i>':'');
const inB=(h,b)=>h.la>=b[0]&&h.la<=b[2]&&h.lo>=b[1]&&h.lo<=b[3];
// Saved homes carry what the person added: sx is 'see', 'tour' or 'out' (ruled out), nt a note, sv when it was saved. at moves with every
// change, which is how the other devices tell that something is new.
const STX={see:'Want to see',tour:'Toured',out:'Ruled out'},isOut=id=>!!STAR[id]&&STAR[id].sx==='out',isSaved=id=>!!STAR[id]&&!STAR[id].ro,kept=()=>Object.keys(STAR).filter(isSaved);
function mine(ids){const M=new Map(H.map(h=>[String(h.id),h]));return ids.sort((a,b)=>(STAR[b].sv||STAR[b].at)-(STAR[a].sv||STAR[a].at)).map(id=>{const h=STAR[id];return M.get(id)||{...h,gone:!!(L0&&L0.full&&!L0.range&&fits(h,L0.flt||{})&&L0.at>(h.sv||h.at)&&(L0.b?inB(h,L0.b):L0.homes.length&&LA&&LA.keep(h)))}})}
// a saved or ruled-out home stays in that view while it is open, even once it no longer belongs there, so the arrows keep their place
function pick(){const so=$('hs-sort').value;
  if(so==='star'||so==='out')return mine(Object.keys(STAR).filter(id=>(so==='out'?isOut(id):isSaved(id))||id===SEL));
  const f=flt(),M=musts(),R=H.filter(h=>fits(h,f)&&M.every(m=>m.ok(h)));
  return R.sort(so==='price'?(a,b)=>a.$-b.$:so==='new'?(a,b)=>age(a)-age(b):so==='value'?(a,b)=>(a.vs??9)-(b.vs??9):so==='sf'?(a,b)=>(b.sf||0)-(a.sf||0):so==='ac'?(a,b)=>(b.ac||0)-(a.ac||0):(a,b)=>(b.s??-1)-(a.s??-1))}
// the home filters in one line: "Under $900k · 4+ bd · 2+ ba · Houses"
function filterText(){const f=flt(),r=(a,b,u)=>a&&b?(+a===+b?a:a+'–'+b)+u:a?a+'+'+u:b?'up to '+b+u:'',n=v=>v&&num(+v),p=prTxt(),A=[p?p[0].toUpperCase()+p.slice(1):'Any price',r(f.beds,f.bedsx,' bd'),f.baths&&f.baths+'+ ba',r(n(f.sf),n(f.sfx),' sq ft'),
    f.ac||f.acx?(f.ac&&f.acx?ac(+f.ac)+' to '+ac(+f.acx):f.ac?ac(+f.ac)+'+':'up to '+ac(+f.acx)):'',f.yr&&'built '+f.yr+'+',{singleFamily:'houses',townhome:'townhomes',condo:'condos'}[f.type]].filter(Boolean);return A.length>1||p?A.join(' · '):'Any price, size and type'}
const ago=(v,u)=>Math.round(v)+' '+u+(Math.round(v)===1?'':'s')+' ago';
// days between automatic refreshes: daily for a small search, less often for a big one, to stay near 150 requests a month
const every=()=>Math.max(20/24,(L0&&L0.cost||1)/5);
function ui(){low();if(msg===NONE&&T.some(t=>!t.hidden))msg='';document.body.classList.toggle('hs-edit',FOPEN&&on());$('hs-key').hidden=!!KEY;$('hs-ld').hidden=!KEY;const any=musts().length>0,nA=any&&T.length&&MODE==='score'?T.filter(t=>!t.hidden).length:0;
  seat();$('hs-fo').textContent=FOPEN?'Done':'Change';$('hs-fo').setAttribute('aria-expanded',FOPEN);$('hs-ft').textContent=filterText();$('hs-clear').hidden=!FOPEN||!FK.some(k=>$('hs-'+k).value)&&!range();
  // once homes are loaded and nothing needs attention, the list comes first and the loading buttons go below it
  box.classList.toggle('open',FOPEN);box.classList.toggle('calm',!!(KEY&&L0&&!msg&&!BUSY&&(PEND||WORK.places.length&&!WORK.ready||covered())));{const o=i=>{const e=$(i);return e.value?e.options[e.selectedIndex].text:''};
    const w=[prTxt(),o('mh-sch')&&'schools '+o('mh-sch'),o('mh-cr')&&'crime '+o('mh-cr'),cmNow()&&'commute '+o('mh-cm'),ctyL().join(', ')+(ctyL().length>1?' counties':ctyL().length?' County':''),+$('minscore').value&&'score '+$('minscore').value+'+'].filter(Boolean).join(', ');
    $('hs-wt').textContent=any?`${nA?nA.toLocaleString()+' area'+(nA===1?'':'s')+' match':'No areas match'}${w?': '+w:''}.`:'Anywhere in the metro'}
  $('hs-area').hidden=!any;$('hs-area').disabled=$('hs-load').disabled=!!BUSY;$('hs-load').textContent=BUSY?BUSY===true?'Loading…':BUSY:'Load homes in this view';$('hs-area').textContent=nA===1?'Load homes in the matching area':`Load homes in ${nA?'all '+nA.toLocaleString():'the'} matching areas`;
  const bits=[msg];if(!KEY)bits.push('Your key stays in this browser. It is sent only to RealtyAPI.');
  else if(L0){const h=(Date.now()-L0.at)/36e5;bits.push(`Loaded ${h<1?'just now':h<24?ago(h,'hour'):ago(h/24,'day')}.`);if(!BUSY&&!PEND&&!(WORK.places.length&&!WORK.ready)&&!covered())bits.push('Your limits are wider now, so load again to catch every match.');if(L0.ids)bits.push(`Homes cover ${L0.ids.length===1?'the area':'the '+L0.ids.length.toLocaleString()+' areas'} that matched.${every()>1.5?` Refreshes itself about every ${Math.round(every())} days when you open the map.`:''}`)}
  if(KEY&&left!=null)bits.push(`${left} free requests left this month.`);$('hs-msg').textContent=bits.filter(Boolean).join(' ')}
// The list: a row stays the same element while its contents do, so photos don't blink and Safari doesn't drop a tap.
// Zillow also has each photo 192 pixels wide (about 8 KB); only rows near the screen ask for theirs.
const thumb=h=>{const u=photos(h)[0];return u?u.replace('p_f.jpg','cc_ft_192.webp'):''},ROW=new Map(),BADPH=new Set();
function rows(A,end){const L=$('hs-list'),pics=H.some(h=>h.ph||FULL[h.id]),keep=new Set(),E=A.map(h=>{const id=String(h.id),seen=!!SEEN[id],u=pics?thumb(h):'';keep.add(id);
    const html=(pics?`<div class="th">${u&&!BADPH.has(u)?`<img src="${u}" alt="" width="76" height="76" loading="lazy" decoding="async" referrerpolicy="no-referrer" draggable="false">`:''}${seen?'<i>✓ Viewed</i>':''}</div>`:'')+`<div class="nm"><b>${full$(h.$)}${(x=>x?`<small>${x}</small>`:'')(mo$(h))}${seen&&!pics?'<i class="hs-tag vw">✓ Viewed</i>':''}${tags(h)}</b><span>${esc(facts(h))}</span><span>${esc(h.a||'Address not shown')}, ${esc(h.city||h.c||'')}</span>${listed(h)?`<span>Listed ${listed(h)}</span>`:''}${STAR[id]&&STAR[id].nt?`<span class="nt">“${esc(STAR[id].nt)}”</span>`:''}</div><div class="sc">${h.s==null?'—':Math.round(h.s)}</div>`;
    let r=ROW.get(id);if(!r){r={el:document.createElement('li')};r.el.dataset.h=id;r.el.tabIndex=0;r.el.setAttribute('role','button');ROW.set(id,r)}
    if(r.html!==html){const was=r.el.querySelector('img');r.el.innerHTML=r.html=html;const now=r.el.querySelector('img');if(was&&now&&was.src===now.src)now.replaceWith(was)}
    r.el.className=(SEL===id?'sel':'')+(seen?' seen':'');return r.el});
  ROW.forEach((r,id)=>{if(!keep.has(id))ROW.delete(id)});const t=document.createElement('ol');t.innerHTML=end;E.push(...t.children);
  const C=[...L.children];if(C.length!==E.length||E.some((e,i)=>e!==C[i]&&!(e.isEqualNode(C[i])&&!e.dataset.h)))L.replaceChildren(...E)}
$('hs-list').addEventListener('error',e=>{if(e.target.matches('.th img')){BADPH.add(e.target.src);e.target.remove()}},true);
function render(){if(!on()){SEL=null;if(map.hasLayer(layer))map.removeLayer(layer);return}if(!map.hasLayer(layer))layer.addTo(map);
  if(H.length&&SA)scoreAll();SHOWN=pick();$('hs-n').textContent=H.length||SHOWN.length?'('+SHOWN.length+($('hs-sort').value==='star'?' saved':$('hs-sort').value==='out'?' ruled out':H.length!==SHOWN.length?' of '+H.length:'')+')':'';
  rows(SHOWN.slice(0,MORE),(SHOWN.length>MORE?`<li data-more="1" role="button" tabindex="0"><div class="nm"><span>Show more</span></div></li>`:!SHOWN.length&&(L0||/star|out/.test($('hs-sort').value))?`<li><div class="nm"><span>${SAX?'Your homes are saved, but the map data did not finish loading. Check your connection, then reload the page.':PEND?'Loading your homes…':$('hs-sort').value==='star'?'No saved homes yet. Open a home and tap ☆ to save it.':$('hs-sort').value==='out'?'No homes ruled out.':H.length?'No homes pass your limits.':'No homes for sale found there with these limits.'}</span></div></li>`:''));
  $('hs-k10').hidden=SHOWN.length<11;{const n=kept().length;$('hs-sv').hidden=n<2;$('hs-cmp-open').textContent='Compare '+n+' saved homes'}pins();if(SEL&&!sel){const h=find(SEL);if(h)homeCard(h);else SEL=null}}
const find=id=>SHOWN.find(h=>String(h.id)===id)||H.find(h=>String(h.id)===id)||(STAR[id]?mine([id])[0]:undefined);
// Homes close together on screen share a bubble with a count. The first ten in the list are green, and so is any bubble holding one.
let CL=[],clFor=null,clZ=0;
function clusters(){const z=map.getZoom();if(clFor===SHOWN&&clZ===z)return CL;clFor=SHOWN;clZ=z;CL=[];const D=z>=15?0:PHONE.matches?46:52,G=new Map(),key=(x,y)=>x+','+y;
  SHOWN.forEach((h,i)=>{if(h.gone)return;const p=map.project([h.la,h.lo],z),gx=D?Math.floor(p.x/D):0,gy=D?Math.floor(p.y/D):0;let best=null,d=D*D;
    if(D)for(let a=-1;a<2;a++)for(let b=-1;b<2;b++)for(const c of G.get(key(gx+a,gy+b))||[]){const v=(c.p.x-p.x)**2+(c.p.y-p.y)**2;if(v<d){d=v;best=c}}
    if(best){best.H.push(h);if(i<10)best.top=true;return}
    const c={p,H:[h],top:i<10};CL.push(c);if(D){const k=key(gx,gy);G.has(k)?G.get(k).push(c):G.set(k,[c])}});return CL}
// Tags that haven't changed stay in place: Safari on iPhone and iPad drops a tap if what is under the finger gets replaced.
const MK=new Map();let NOW=null;
const put=(key,at,opt,html,cls,click)=>{const sig=[cls,html,opt.title,opt.zIndexOffset,at].join('|');NOW.add(key);const o=MK.get(key);if(o&&o.sig===sig){o.click=click;return}if(o)layer.removeLayer(o.m);
  const r={sig,click,m:L.marker(at,{pane:'homes',icon:L.divIcon({className:cls,html,iconSize:[0,0]}),...opt})};r.m.on('click',e=>{L.DomEvent.stop(e);if(!dtTake(e))r.click()}).addTo(layer);MK.set(key,r)};
function pins(){NOW=new Set();if(on())putAll();MK.forEach((o,k)=>{if(!NOW.has(k)){layer.removeLayer(o.m);MK.delete(k)}});refCull()}
// where the homes are on screen, so that highway signs keep clear of them
const spots=()=>on()?[...MK.values()].map(o=>{const c=/width:(\d+)px/.exec(o.sig);return [o.m,c?+c[1]+4:62,c?+c[1]+4:26]}):[];
function putAll(){const b=map.getBounds().pad(.05),lone=SEL&&!SHOWN.some(h=>String(h.id)===SEL)&&find(SEL);
  const pill=(h,top)=>{const sel=SEL===String(h.id),col=stepC(h.s==null?null:Math.round(h.s),SBR)||'#8e8e93';const seen=!!SEEN[h.id];
    put('h'+h.id,[h.la,h.lo],{title:(h.a||'')+(isOut(h.id)?' (ruled out)':seen?' (viewed)':''),riseOnHover:HOVER,zIndexOffset:sel?1000:top?500:0},`<span style="--c:${col}">${isOut(h.id)?'✕ ':seen?'✓ ':''}${k$(h.$)}</span>`,'hs-pin'+(top?' top':'')+(seen?' seen':'')+(sel?' on':''),()=>open(String(h.id)))};
  if(lone)pill(lone,false); // opened from the comparison while the list shows something else
  clusters().forEach(c=>{const rest=c.H.filter(h=>SEL!==String(h.id));if(rest.length<c.H.length){const h=find(SEL);if(h&&b.contains([h.la,h.lo]))pill(h,c.top)}if(!rest.length)return;
    if(rest.length===1){if(b.contains([rest[0].la,rest[0].lo]))pill(rest[0],c.top);return}
    const n=rest.length,at=[rest.reduce((a,h)=>a+h.la,0)/n,rest.reduce((a,h)=>a+h.lo,0)/n];if(!b.contains(at))return;const w=n<10?28:n<100?33:40;
    const all=rest.every(h=>SEEN[h.id]);put('c'+rest[0].id,at,{title:n+' homes'+(c.top?', including some of your top ten':'')+(all?', all viewed':''),zIndexOffset:c.top?500:0},`<span style="width:${w}px;height:${w}px">${num(n)}</span>`,'hs-cl'+(c.top?' top':'')+(all?' seen':''),()=>{const B=L.latLngBounds(rest.map(h=>[h.la,h.lo])),z=map.getBoundsZoom(B.pad(.15));map.setView(B.getCenter(),Math.min(17,Math.max(z,map.getZoom()+1)))})})}
map.on('moveend',()=>{if(on()&&H.length)pins()});
function open(id,fly){const h=find(id);if(!h)return;act();SEL=id;SEEN[id]=Date.now();SEEN=Object.fromEntries(Object.entries(SEEN).sort((a,b)=>b[1]-a[1]).slice(0,600));LS.set('seen',SEEN);sel=null;draw();if(fly)map.setView([h.la,h.lo],Math.max(14,map.getZoom()));$('card').scrollTop=0}
// ---- photos: a strip to swipe in the card, and the same strip across the whole screen. The count is an attribute because changing
// text inside the card moves the sheet on phones.
let PHI={id:null,i:0};
const strip=(h,big)=>{const P=photos(h),n=Math.max(h.pn||0,P.length),z='https://www.zillow.com/homedetails/'+encodeURIComponent(h.id)+'_zpid/';if(!P.length)return '';
  return `<div class="hs-ph${big?' big':''}" data-n="1 of ${n}"><div class="tr"${big?'':' tabindex="0" role="group" aria-label="Photos"'}>${P.map((u,i)=>`<div class="sl"><img src="${u}" alt="Photo ${i+1} of ${n}" ${i?'loading="lazy"':''} decoding="async" referrerpolicy="no-referrer" draggable="false"></div>`).join('')}${n>P.length?`<div class="sl"><a href="${z}" target="_blank" rel="noopener">See all ${n} photos on Zillow ↗</a></div>`:''}</div><button type="button" class="pv" aria-label="Previous photo">‹</button><button type="button" class="nx" aria-label="Next photo">›</button></div>`};
const slides=b=>[...b.querySelectorAll('.sl')].filter(s=>!s.hidden),spot=b=>{const t=b.querySelector('.tr');return Math.round(t.scrollLeft/Math.max(1,t.clientWidth))};
const mark=b=>{const i=spot(b),S=slides(b);PHI={id:SEL,i};b.dataset.n=S[i]&&S[i].firstElementChild.alt?S[i].firstElementChild.alt.slice(6):'';b.classList.toggle('a',i<=0);b.classList.toggle('z',i>=S.length-1)};
const stripAt=(b,i)=>{if(!b)return;const t=b.querySelector('.tr');t.scrollTo({left:i*t.clientWidth,behavior:'instant'});mark(b);if(b.dataset.w)return;b.dataset.w=1;t.addEventListener('scroll',()=>mark(b),{passive:true});
  t.querySelectorAll('img').forEach(m=>m.addEventListener('error',()=>{m.parentNode.hidden=true;if(!b.querySelector('.sl:not([hidden]) img'))b.hidden=true;else mark(b)}));
  b.addEventListener('click',e=>{const c=e.target.closest('.pv,.nx');if(c)t.scrollBy({left:(c.className==='pv'?-1:1)*t.clientWidth,behavior:'smooth'});else if(e.target.matches('img')&&!b.matches('.big'))bigPh()})};
stash.get('homes-ph',90).then(r=>r&&r.json()).then(F=>{if(!F)return;FULL={...F,...FULL};if(on()&&H.length)render()}).catch(()=>{});
const PD=document.createElement('dialog');PD.id='hs-pd';PD.setAttribute('aria-label','Photos');document.body.append(PD);
function bigPh(){const h=SEL&&find(SEL);if(!h)return;const i=PHI.i;PD.innerHTML='<button type="button" class="x" aria-label="Close photos">✕</button>'+strip(h,1);PD.showModal();stripAt(PD.querySelector('.hs-ph'),i)}
PD.addEventListener('click',e=>{if(e.target.closest('.x')||e.target.matches('.sl'))PD.close()});
PD.addEventListener('keydown',e=>{e.stopPropagation();const c={ArrowLeft:'.pv',ArrowRight:'.nx'}[e.key];if(c){e.preventDefault();PD.querySelector(c).click()}});
PD.addEventListener('close',()=>{const i=PHI.i;PD.innerHTML='';stripAt($('card').querySelector('.hs-ph'),i)});
// ‹ 3 of 192 ›: through the homes in the order of the list
const arr=(d,off)=>`<button type="button" class="st" data-d="${d}" aria-label="${d<0?'Previous':'Next'} home"${off?' disabled':''}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d<0?'M15 5l-7 7 7 7':'M9 5l7 7-7 7'}"/></svg></button>`;
function step(d){const i=SHOWN.findIndex(h=>String(h.id)===SEL),h=i<0?null:SHOWN[i+d];if(!h)return;if(i+d>=MORE)MORE+=50;const id=String(h.id);open(id,true);
  if(!PHONE.matches){const li=rowNow(id),r=li&&li.getBoundingClientRect(),q=SIDE.getBoundingClientRect();if(r&&(r.top<q.top||r.bottom>q.bottom))SIDE.scrollTop+=r.top-q.top-q.height/3}
  const b=$('card').querySelector(`.st[data-d="${d}"]:not(:disabled)`);if(b)b.focus({preventScroll:true})}
$('card').addEventListener('click',e=>{const b=e.target.closest('.st');if(b)step(+b.dataset.d)});
// ---- monthly cost: loan, tax, home insurance and, under 20% down, mortgage insurance. The loan details are the person's own, entered once.
// Home insurance: Georgia averages run about $2,000 to $2,500 a year per $300,000 of rebuilding cost, close to 0.6% of a typical price.
// Mortgage insurance: Freddie Mac puts it at $30 to $70 a month per $100,000 borrowed; this uses the middle.
const INS=.006,PMI=.0005,nm=v=>{const n=parseFloat(String(v??'').replace(/[$,%\s]/g,''));return isFinite(n)&&n>=0?n:null};
function monthly(h){const d=nm(F.dn),r=nm(F.rt),y=+F.yr$||30;if(d==null||r==null||r>25||!(h.$>0)||F.du!=='$'&&d>100)return null;
  const down=Math.min(h.$,F.du==='$'?d:h.$*d/100),loan=h.$-down,q=r/1200,n=y*12,o={down,loan,pi:!loan?0:q?loan*q/(1-(1+q)**-n):loan/n,tax:h.txr?taxOn(h,h.$)/12:null,ins:h.$*INS/12,mi:down<h.$*.2-1?loan*PMI:0};
  o.sum=o.pi+(o.tax||0)+o.ins+o.mi;return o}
const r10=v=>full$(Math.round(v/10)*10),mo$=h=>{const m=monthly(h);return m?r10(m.sum)+'/mo':''};
const LD=document.createElement('dialog');LD.id='hs-loan';LD.setAttribute('aria-labelledby','hs-loan-h');document.body.append(LD);let LH=null;
LD.innerHTML=`<form method="dialog"><button class="x" aria-label="Done">Done</button></form><h2 id="hs-loan-h">Monthly cost</h2><div class="sel"><label for="hs-dn">Down payment</label><span><input id="hs-dn" inputmode="decimal" autocomplete="off" placeholder="20"><select id="hs-du" aria-label="Down payment in">${opt('%','%')}${opt('$','$')}</select></span></div><div class="sel"><label for="hs-rt">Interest rate, %</label><input id="hs-rt" inputmode="decimal" autocomplete="off" placeholder="Rate"></div><div class="sel"><label for="hs-yr$">Loan length</label><select id="hs-yr$">${[30,20,15,10].map(v=>opt(v,v+' years')).join('')}</select></div><div id="hs-loan-b" aria-live="polite"></div>`;
const LF={dn:'hs-dn',du:'hs-du',rt:'hs-rt',yr$:'hs-yr$'};
function loanUI(){const m=LH&&monthly(LH),row=(a,b)=>`<div class="hs-row"><span>${a}</span><b>${b}</b></div>`;
  $('hs-loan-b').innerHTML=m?`<div class="tot" style="margin-top:14px">About ${r10(m.sum)} a month</div>${row('Loan payment',r10(m.pi))}${row('Property tax',m.tax==null?'not known here':r10(m.tax))}${row('Home insurance (rough)',r10(m.ins))}${m.mi?row('Mortgage insurance (rough)',r10(m.mi)):''}${row('Borrowed',full$(m.loan))}${row('Down payment',full$(m.down))}<p>HOA fees are not included, because the listings don't carry them. Check the home's Zillow page. Tax is before local exemptions. These are estimates, not a quote.</p>`
    :`<p>${nm(F.rt)>25?'That rate looks too high. Enter it as a percent, like 6.5.':F.du!=='$'&&nm(F.dn)>100?'That is more than 100%. Choose $ to enter an amount.':'Enter the rate a lender has quoted you, or today\'s average. It is used for every home.'}</p>`}
LD.addEventListener('input',()=>{for(const k in LF)F[k]=$(LF[k]).value.trim();LS.set('f',F);loanUI()});
LD.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Enter'&&e.target.matches('input')){e.preventDefault();e.target.blur()}});LD.addEventListener('click',e=>{if(e.target===LD)LD.close()});LD.addEventListener('close',()=>{LH=null;render()});
function loanOpen(h){LH=h;if(F.dn==null)F.dn='20';for(const k in LF)$(LF[k]).value=F[k]??(k==='du'?'%':k==='yr$'?'30':'');loanUI();LD.showModal()}
// ---- status and notes
function keepStar(id){const s=STAR[id];if(s)s.at=Date.now();if(!LS.set('star',STAR))alert('This browser has no room left to save that. Remove some saved homes.')}
function starOn(h,x={}){const {area,z,vs,vn,cmp,gone,...y}=h;STAR[h.id]={...y,z,at:Date.now(),sv:Date.now(),...x};slimPh([STAR[h.id]],5)}
function setSx(h,v){const id=String(h.id),s=STAR[id];
  if(!s)starOn(h,{sx:v,...(v==='out'?{ro:1}:{})});else if(s.sx!==v){s.sx=v;if(v!=='out')delete s.ro}
  else if(s.ro&&!s.nt)delete STAR[id];else{delete s.sx;delete s.ro} // ro: it was never saved, only ruled out
  keepStar(id)}
function unstar(h){const s=STAR[h.id];if(!s)return false;if(s.nt&&!confirm('Remove this home from your saved homes? Your note will be deleted too.'))return false;delete STAR[h.id];keepStar(h.id);return true}
const mineBox=h=>{const s=STAR[h.id];return `<div class="hs-mine"><div class="hs-st" role="group" aria-label="Where this home stands">${Object.entries(STX).map(([k,n])=>`<button type="button" data-sx="${k}" aria-pressed="${!!s&&s.sx===k}">${n}</button>`).join('')}</div>${s?`<textarea id="hs-note" data-id="${h.id}" rows="2" maxlength="2000" placeholder="Add a note" aria-label="Your note about this home">${esc(s.nt||'')}</textarea>`:''}</div>`};
let noteT=0;const noteNow=()=>{if(noteT){clearTimeout(noteT);noteT=0;LS.set('star',STAR)}};
$('card').addEventListener('input',e=>{if(e.target.id!=='hs-note')return;const id=e.target.dataset.id,s=STAR[id];if(!s)return;const t=e.target.value;if(t.trim())s.nt=t;else delete s.nt;s.at=Date.now();clearTimeout(noteT);noteT=setTimeout(()=>{noteT=0;keepStar(id)},400)});
$('card').addEventListener('focusout',e=>{if(e.target.id==='hs-note'){noteNow();setTimeout(()=>{if(on()&&!typing())render()},350)}});addEventListener('pagehide',noteNow);document.addEventListener('visibilitychange',()=>{if(document.hidden)noteNow()});
$('card').addEventListener('keydown',e=>{if(e.target.id!=='hs-note')return;e.stopPropagation();if(e.key==='Escape')e.target.blur()});
const typing=()=>{const a=document.activeElement;return !!a&&a.id==='hs-note'&&a.dataset.id===SEL};
$('card').addEventListener('click',e=>{const h=SEL&&find(SEL);if(!h)return;if(e.target.closest('.hs-mo')){loanOpen(h);return}const b=e.target.closest('[data-sx]');if(!b)return;const v=b.dataset.sx;setSx(h,v);render();const n=$('card').querySelector(`[data-sx="${v}"]`);if(n)n.focus({preventScroll:true})});
// ---- saved homes side by side
const CD=document.createElement('dialog');CD.id='hs-cmp';CD.setAttribute('aria-labelledby','hs-cmp-h');document.body.append(CD);CD.innerHTML='<form method="dialog"><button class="x" aria-label="Close">Close</button></form><h2 id="hs-cmp-h">Compare saved homes</h2><div id="hs-cmp-b"></div>';
function cmpHomes(){const all=mine(kept()).sort((a,b)=>isOut(a.id)-isOut(b.id)),A=all.slice(0,8).map(h=>WORK.ready&&!h.cmp?{...h,cmp:WORK.grids.map(G=>gridAt(G,h.la,h.lo))}:h),C=A.map(t=>({t})),M=musts(),any=f=>A.some(f),st=h=>STAR[h.id]||{};
  const R=[['Score',t=>t.s,v=>Math.round(v),1],['Price',t=>t.$,full$,-1,t=>t.ch?(t.ch<0?'−':'+')+full$(Math.abs(t.ch))+' last change':''],...(any(monthly)?[['Monthly cost',t=>(m=>m&&m.sum)(monthly(t)),r10,-1]]:[]),
    ...(any(t=>st(t).sx)?[['Status',t=>STX[st(t).sx]||null,String,0]]:[]),...(any(t=>st(t).nt)?[['Your note',t=>st(t).nt||null,v=>`<span class="nt">${esc(v)}</span>`,0]]:[]),
    ...(M.length?[['Must-haves',t=>M.filter(m=>m.ok(t)).length,v=>v+' of '+M.length,1,t=>M.filter(m=>!m.ok(t)).map(m=>m.n==='price'?'price is '+full$(t.$):m.why(t)).join('; ')]]:[]),
    ['Bedrooms',t=>t.b,String,1],['Bathrooms',t=>t.ba,String,1],['Square feet',t=>t.sf||null,num,1],['Price per sq ft',t=>t.sf?t.$/t.sf:null,full$,-1],['Lot, acres',t=>t.ac||null,v=>v<.995?v.toFixed(2):v.toFixed(1),1],['Built',t=>t.y||null,String,0],
    ['Schools, average',t=>t.sch,v=>Math.round(v),1],cmpLv('e','Elementary'),cmpLv('m','Middle'),cmpLv('h','High'),['Crime per 1,000',t=>t.cr,v=>v.toFixed(1),-1],...cmpWork(),
    ['Property tax',t=>t.txr?Math.round(taxOn(t,t.$)/50)*50:null,v=>full$(v)+'/yr',-1],['FEMA flood zone',t=>t.id,id=>`<span data-fl="${id}">checking…</span>`,0],['First listed',t=>listed(t)||null,String,0,t=>ago1(t)]];
  $('hs-cmp-b').innerHTML=A.length?cmpTable(A.map(h=>{const u=thumb(h);return `<th scope="col">${u&&!BADPH.has(u)?`<img src="${u}" alt="" referrerpolicy="no-referrer">`:''}<b>${esc(h.a||'Address not shown')}</b><small>${esc(h.city||h.c||'')}${h.gone?' · not in latest load':''}</small><div><button type="button" class="link" data-go="${h.id}">Open</button> · <button type="button" class="link" data-out="${h.id}">${isOut(h.id)?'Undo':'Rule out'}</button></div></th>`}),R,C)+`<p class="hint">Green marks the best in each row. ${all.length>8?`Showing 8 of your ${all.length} saved homes. `:''}${any(monthly)?'Monthly cost leaves out HOA fees.':'Add your down payment and rate on any home\'s card to compare monthly cost.'}</p>`:'<p>No saved homes left to compare.</p>';
  A.forEach(async h=>{const t=await floodAt(h),e=CD.querySelector(`[data-fl="${h.id}"]`);if(e)e.innerHTML=t})}
$('hs-cmp-open').addEventListener('click',()=>{cmpHomes();CD.showModal()});
CD.addEventListener('error',e=>{if(e.target.matches('img'))e.target.remove()},true);
CD.addEventListener('click',e=>{if(e.target===CD){CD.close();return}const g=e.target.closest('[data-go]'),o=e.target.closest('[data-out]');if(g){CD.close();FROM=null;open(g.dataset.go,true)}else if(o){const h=find(o.dataset.out);if(h){setSx(h,'out');const w=CD.querySelector('.cmpw').scrollLeft;cmpHomes();const n=CD.querySelector('.cmpw');if(n)n.scrollLeft=w;render()}}});
const ago1=h=>age(h)==null?null:age(h)===0?'today':age(h)+' day'+(age(h)===1?'':'s')+' ago';
function homeCard(h){if(typing()&&String(h.id)===SEL)return; // not while a note is being written
  const at=SHOWN.indexOf(h),nav=at<0||SHOWN.length<2?'':arr(-1,!at)+`<span>${num(at+1)} of ${num(SHOWN.length)}</span>`+arr(1,at===SHOWN.length-1);const star=isSaved(h.id),row=(a,b,c)=>b==null||b===''?'':`<div class="hs-row"><span>${a}</span><b>${b}</b>${c?`<small>${c}</small>`:''}</div>`,miss=musts().filter(m=>!m.ok(h));
  const ask=h.ze?h.$/h.ze-1:null,cw=h.cmp&&h.cmp.map(m=>m==null?'2+ hours':m+' min').join(' + ');
  $('card').hidden=false;$('card').innerHTML=`<div class="hbar">${nav}<button type="button" class="cx" aria-label="Close this home" title="Close (Esc)">✕</button></div>${strip(h)}<h3>${full$(h.$)}${tags(h)}</h3><button type="button" class="hs-mo">${(m=>m?'About '+r10(m.sum)+' a month':'Estimate the monthly cost')(monthly(h))} ›</button><div class="hs-facts">${esc(facts(h))}</div><div class="c">${esc(h.a||'Address not shown')}, ${esc(h.city||'')} ${esc(h.zipc||'')}</div>
  <div class="hero hs-hero"><i style="background:${stepC(h.s==null?null:Math.round(h.s),SBR)||'#8e8e93'}"></i><b>${h.s==null?'—':Math.round(h.s)}</b><span>score at<br>this address</span>${cw?`<span class="hs-cm"><b>${cw}</b>${WORK.peak?'rush-hour':'off-peak'} commute</span>`:''}</div>
  <div class="vert hs-sch">${[['e','Elementary'],['m','Middle'],['h','High']].map(([k,n])=>{const z=h.z&&h.z[k]||[];return `<div><span>${n}</span><b>${z.length?z.map(x=>x[1]??'—').join(' / '):'—'}</b><small>${z.map(x=>esc(shortName(x[0]))).join('<br>')||'no zone data'}</small></div>`}).join('')}</div>
  <div class="hs-act"><a class="hs-go" href="https://www.zillow.com/homedetails/${encodeURIComponent(h.id)}_zpid/" target="_blank" rel="noopener">${h.ph?'Open':'Photos'} on Zillow ↗</a><button type="button" class="save${star?' on':''}" id="hs-star" aria-pressed="${star}" aria-label="Save this home">${star?'★ Saved':'☆ Save'}</button></div>${mineBox(h)}
  ${miss.length?`<div class="miss"><b>Misses ${miss.length===1?'a must-have':miss.length+' must-haves'}</b>${miss.map(m=>`<div>${m.n==='price'?'price is '+full$(h.$):m.why(h)}</div>`).join('')}</div>`:''}${sec('hwhy',h.s==null?'':'What makes up the '+Math.round(h.s),whyBox(h))}
  ${row('First listed',listed(h)||ago1(h),listed(h)&&ago1(h))}${row('Price per sq ft',h.sf?full$(h.$/h.sf):null,h.vs==null?'':`${Math.abs(h.vs)<.02?'about the same as':Math.round(Math.abs(h.vs)*100)+'% '+(h.vs<0?'below':'above')} ${h.vn} similar listings nearby`)}
  ${row('Zestimate',h.ze?full$(h.ze):null,ask==null||Math.abs(ask)<.005?'':`asking ${Math.abs(ask*100).toFixed(1)}% ${ask<0?'below':'above'}`)}${row('Property tax (est.)',h.txr?full$(Math.round(taxOn(h,h.$)/50)*50)+' a year':null)}
  ${row('Crime per 1,000',h.cr==null?null:h.cr.toFixed(1))}${row('FEMA flood zone','<span id="hs-fl">checking…</span>')}
  ${row('Last price change',h.ch?(h.ch<0?'−':'+')+full$(Math.abs(h.ch)):null)}${row('Built',h.y?h.y+(h.nc?' (new construction)':''):null)}${row('Lot',h.ac?h.ac<.995?h.ac.toFixed(2)+' acres':h.ac.toFixed(1)+' acres':null)}${row('Type',TYPES[h.k]||null)}
  <p class="hint" style="margin:8px 0 0">The score uses this home's own price. Tax is before local exemptions. Confirm schools with the district and the flood zone with your lender.</p>`;idle();cardIn('h'+h.id);stripAt($('card').querySelector('.hs-ph'),PHI.id===String(h.id)?PHI.i:0);flood(h)}
const FL=new Map();
async function floodAt(h){const id=String(h.id);if(!FL.has(id))FL.set(id,fetch('https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer/28/query?'+new URLSearchParams({geometry:h.lo+','+h.la,geometryType:'esriGeometryPoint',inSR:4326,spatialRel:'esriSpatialRelIntersects',outFields:'FLD_ZONE,ZONE_SUBTY',returnGeometry:false,f:'json'})).then(r=>r.json()).then(d=>{
    if(!d.features)throw 0;const a=d.features.map(f=>f.attributes),hi=a.find(x=>/^[AV]/.test(x.FLD_ZONE));if(!a.length)return 'not mapped';return hi?`<b style="color:#d8632b">High risk (${esc(hi.FLD_ZONE)})</b>`:a.some(x=>/0\.2 PCT/i.test(x.ZONE_SUBTY||''))?'Moderate risk':a.some(x=>x.FLD_ZONE==='D')?'undetermined':'Low risk'}).catch(()=>{FL.delete(id);return 'unavailable right now'}));
  return FL.get(id)}
async function flood(h){const id=String(h.id),t=await floodAt(h);if(SEL===id&&$('hs-fl'))$('hs-fl').innerHTML=t}
$('hs-list').addEventListener('click',e=>{const li=e.target.closest('li');if(!li)return;if(li.dataset.more){MORE+=50;render()}else if(li.dataset.h)open(li.dataset.h,true)});
$('hs-list').addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.target.click()}});
$('card').addEventListener('click',e=>{if(!e.target.closest('#hs-star')||!SEL)return;const h=find(SEL);if(!h)return;const s=STAR[h.id];if(isOut(h.id)){if(s.ro){delete s.ro;s.sv=Date.now()}else s.ro=1;keepStar(h.id)}else if(s)unstar(h);else{starOn(h);keepStar(h.id)}render()});
// after a reload, open the home that was open before
let OPEN=null;try{OPEN=sessionStorage.getItem('ahm-open')}catch(e){}
{const keepOpen=()=>{try{SEL?sessionStorage.setItem('ahm-open',SEL):sessionStorage.removeItem('ahm-open')}catch(e){}};addEventListener('pagehide',keepOpen);document.addEventListener('visibilitychange',()=>{if(document.hidden)keepOpen()})}
window.HOMES={spots,seen(){SEEN=LS.get('seen',{});if(on()&&H.length)render()},redraw(){if(sel)SEL=null;ui();render()},close(){if(!SEL)return false;SEL=null;cardIn('');$('card').innerHTML=pinBox(null)+CARD0;render();sbSoon();return true},opened:()=>SEL?find(SEL):null,busy:()=>!!BUSY,_t:()=>({H,SHOWN,left,L0,areasOf})};
// a set-up link can carry the home filters too: hs=beds:4,baths:2,type:singleFamily
if(ST.hs){const S=Object.fromEntries(ST.hs.split(',').map(x=>x.split(':')));FK.forEach(k=>{const e=$('hs-'+k),v=S[k]||'';e.value=[...e.options].some(o=>o.value===v)?v:''});FK.forEach(k=>F[k]=$('hs-'+k).value);LS.set('f',F)}
if(ST.tab==='homes'||ST.homes==='1')setMode('homes');ui();const reopen=()=>{if(OPEN&&HTAB&&!sel&&!SEL&&find(OPEN)){const id=OPEN;OPEN=null;open(id)}};const ready=setInterval(async()=>{if(!SA)return;clearInterval(ready);if(L0){const b=build();const soonOpen=setInterval(()=>{if(H.length){clearInterval(soonOpen);reopen()}},100);await b;clearInterval(soonOpen);ui();render();low();reopen();if(window.SYNC)await SYNC.first;const w=L0.ids?LA:L0.b&&viewOf(L0.b);if(w&&KEY&&Date.now()-L0.at>every()*864e5&&(left==null||left-(L0.cost||1)>50))load(w,L0.range,true,L0.flt||{})}},200);
})();
