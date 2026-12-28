// Homes for sale: a private, optional layer. index.html loads this file only in a browser where it was switched
// on by opening the map once with #homes=1. The person's own RealtyAPI key, the listings and saved homes stay in
// that browser's storage; nothing here belongs in the repository. Shares index.html's functions and variables.
(()=>{
const LS={get(k,d){try{return JSON.parse(localStorage.getItem('ahm-fs-'+k))??d}catch(e){return d}},set(k,v){try{localStorage.setItem('ahm-fs-'+k,JSON.stringify(v))}catch(e){}}};
const API='https://zillow.realtyapi.io/search/bymapbounds',KEEP=10,TYPES={singleFamily:'House',townhome:'Townhome',condo:'Condo',multiFamily:'Multi-family',manufactured:'Manufactured',land:'Land',lot:'Land'};
LS.set('on',1);
let KEY=LS.get('key',''),L0=LS.get('load',null),STAR=LS.get('star',{}),H=[],SEL=null,SHOWN=[],MORE=25,BUSY=false,left=LS.get('left',null),msg='',layer=L.layerGroup();
map.createPane('homes').style.zIndex=460;const canvas=L.canvas({pane:'homes',padding:.3});

// ---- panel
const css=document.createElement('style');css.textContent=`
#hs-list{list-style:none;margin:8px 0 0;padding:0;background:var(--panel);border-radius:12px;overflow:hidden}
#hs-list li{display:flex;gap:10px;align-items:center;padding:9px 12px;cursor:pointer;border-top:.5px solid var(--line)}#hs-list li:first-child{border-top:0}#hs-list li:hover{background:var(--fill)}#hs-list li.sel{background:color-mix(in srgb,var(--acc) 10%,transparent)}
#hs-list .nm{flex:1;min-width:0}#hs-list .nm b{display:block;font-size:14.5px;font-weight:600}#hs-list .nm span{display:block;font-size:12.5px;color:var(--mute);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#hs-list .sc{font-weight:600;font-size:14px;color:var(--acc)}
.hs-tag{display:inline-block;font-style:normal;font-size:11px;font-weight:600;border-radius:5px;padding:1px 5px;margin-left:5px;background:rgba(52,168,83,.16);color:#1f7a41}.hs-tag.gone{background:rgba(142,142,147,.25);color:var(--mute)}
#hs-key{display:flex;gap:6px;padding:10px 0}#hs-key input{flex:1;min-width:0;border:0;border-radius:9px;background:var(--fill);color:var(--ink);font:inherit;font-size:13.5px;padding:7px 11px}
#hs-load{width:100%;border:0;border-radius:10px;padding:9px;margin:10px 0;font-weight:600;background:var(--acc);color:#fff}#hs-load:disabled{opacity:.5}
.hs-pin span{display:inline-block;transform:translate(-50%,-50%);background:#fff;color:#1d1d1f;font:600 11.5px/1 -apple-system,system-ui,sans-serif;padding:5px 7px;border-radius:999px;border:2px solid var(--c,#8e8e93);box-shadow:0 1px 4px rgba(0,0,0,.35);white-space:nowrap}
.hs-pin.on span{background:#1d1d1f;color:#fff}.hs-pin{z-index:1}.hs-pin.on{z-index:9999!important}
.hs-facts{font-size:14px;margin:4px 0 0}.hs-go{display:block;text-align:center;border-radius:10px;padding:9px;font-weight:600;font-size:14px;background:var(--acc);color:#fff;text-decoration:none;margin:0 0 8px}
.hs-row{display:flex;justify-content:space-between;gap:12px;font-size:13px;padding:5px 0;border-top:.5px solid var(--line)}.hs-row span{color:var(--mute)}.hs-row b{font-weight:600;text-align:right}
@media (prefers-color-scheme:dark){.hs-tag{color:#6fdc93}}@media (max-width:820px){#hs-key input{font-size:16px}}`;document.head.appendChild(css);
const box=document.createElement('div');box.id='hs';
box.innerHTML=`<h2 class="hrow"><span>Homes for sale <span id="hs-n"></span></span><button type="button" class="link" id="hs-off">Turn off</button></h2>
<div class="group"><form id="hs-key"><input id="hs-k" type="password" placeholder="Paste your RealtyAPI key" aria-label="RealtyAPI key" autocomplete="off"><button class="primary">Save</button></form>
<div id="hs-ctl"><button type="button" id="hs-load">Load homes in this view</button>
<div class="sel"><label for="hs-beds">Bedrooms</label><select id="hs-beds"><option value="0">any</option>${[1,2,3,4,5].map(n=>`<option value="${n}">${n}+</option>`).join('')}</select></div>
<div class="sel"><label for="hs-type">Type</label><select id="hs-type"><option value="">any</option><option value="singleFamily">houses</option><option value="townhome">townhomes</option><option value="condo">condos</option></select></div>
<div class="sel"><label for="hs-sort">Sort by</label><select id="hs-sort"><option value="fit">best score</option><option value="new">newest</option><option value="price">lowest price</option><option value="value">lowest $/sq ft for its area</option><option value="star">saved homes only</option></select></div></div></div>
<div class="hint" id="hs-msg" style="margin:6px 14px 0" aria-live="polite"></div><ol id="hs-list"></ol>`;
$('favn').closest('h2').before(box);
const F=LS.get('f',{});['beds','type','sort'].forEach(k=>{const e=$('hs-'+k);if(F[k]!=null)e.value=F[k];e.addEventListener('change',()=>{F[k]=e.value;LS.set('f',F);MORE=25;render()})});

// ---- loading listings: only when asked, plus once a day for the last view loaded
const trim=r=>{const p=r.property;if(!p||!p.location||!p.price||!p.price.value)return null;const t=TYPES[p.propertyType]||'Home',lot=p.lotSizeWithUnit;if(t==='Land')return null;
  return {id:p.zpid,la:p.location.latitude,lo:p.location.longitude,a:p.address.streetAddress,c:p.address.city,zipc:p.address.zipcode,$:p.price.value,ch:p.price.priceChange||0,b:p.bedrooms,ba:p.bathrooms,sf:p.livingArea,y:p.yearBuilt,
    ac:lot?lot.lotSizeUnit==='acres'?lot.lotSize:lot.lotSize/43560:null,k:p.propertyType,on:p.listingDateTimeOnZillow||null,d:p.daysOnZillow,ze:p.estimates&&p.estimates.zestimate,st:p.listing&&p.listing.marketingStatus,nc:!!(p.listing&&p.listing.listingSubType&&p.listing.listingSubType.isNewConstruction)}};
async function load(b,range){if(BUSY||!KEY)return;BUSY=true;msg='Loading homes…';ui();
  const out=new Map();let page=1,pages=1,total=0,stop='',lockout=false;
  try{do{
    if(left!=null&&left<=KEEP){stop=`Stopped with ${left} of your free monthly requests left.`;break}
    const q=new URLSearchParams({northLatitude:b[2],southLatitude:b[0],eastLongitude:b[3],westLongitude:b[1],listingStatus:'For_Sale',sortOrder:'Newest',homeType:'Houses, Townhomes, Condos/Co-ops',page});if(range)q.set('listPriceRange',range);
    const r=await fetch(API+'?'+q,{headers:{'x-realtyapi-key':KEY}}),c=r.headers.get('x-credits-remaining');if(c!=null&&c!==''){left=+c;LS.set('left',left)}
    if(r.status===401||r.status===403){lockout=true;throw new Error('RealtyAPI did not accept this key.')}
    if(r.status===402||r.status===429)throw new Error('Your free requests for this month are used up.');if(!r.ok)throw new Error('RealtyAPI had a problem ('+r.status+'). Try again later.');
    const d=await r.json();total=(d.resultsCount&&d.resultsCount.totalMatchingCount)||0;pages=Math.min(5,(d.pagesInfo&&d.pagesInfo.totalPages)||1);
    (d.searchResults||[]).forEach(x=>{const h=trim(x);if(h)out.set(h.id,h)});page++}while(page<=pages);
    if(page>1){const full=!stop&&total<=1000;L0={at:Date.now(),b,range,homes:[...out.values()],total,full};LS.set('load',L0);await build();msg=stop||(total>1000?`This view has ${total.toLocaleString()} homes and only the newest 1,000 load. Zoom in or set a price limit for the rest.`:'')}else msg=stop}
  catch(e){msg=e instanceof TypeError?'Could not reach RealtyAPI. Check your connection.':e.message;if(lockout){KEY='';LS.set('key','')}}
  BUSY=false;ui();render()}
const range=()=>{const a=+$('mh-pmin').value,b=+$('mh-pmax').value;return [a&&'min:'+a*1000,b&&'max:'+b*1000].filter(Boolean).join(', ')};
$('hs-load').addEventListener('click',()=>{const b=map.getBounds();load([b.getSouth(),b.getWest(),b.getNorth(),b.getEast()].map(v=>+v.toFixed(5)),range())});
$('hs-key').addEventListener('submit',e=>{e.preventDefault();KEY=$('hs-k').value.trim();$('hs-k').value='';LS.set('key',KEY);msg='';ui()});
$('hs-off').addEventListener('click',()=>{if(!confirm('Turn off homes for sale and erase your key, listings and saved homes from this browser?'))return;
  Object.keys(localStorage).filter(k=>k.startsWith('ahm-fs-')).forEach(k=>localStorage.removeItem(k));location.hash='';location.reload()});

// ---- each home scored like an area, but at its exact spot and with its own price
let RK={},rkFor=null;
function rank(k,v){if(v==null)return null;if(!RK[k]){const A=T.filter(t=>t[k]!=null&&t['r_'+k]!=null).map(t=>[t[k],t['r_'+k]]).sort((a,b)=>a[0]-b[0]);RK[k]=A}
  const A=RK[k];if(!A.length)return null;if(v<=A[0][0])return v<A[0][0]?0:A[0][1];if(v>=A[A.length-1][0])return v>A[A.length-1][0]?100:A[A.length-1][1];
  let lo=0,hi=A.length-1;while(hi-lo>1){const m=(lo+hi)>>1;A[m][0]<=v?lo=m:hi=m}const [a,ra]=A[lo],[b,rb]=A[hi];return b===a?ra:ra+(rb-ra)*(v-a)/(b-a)}
const near=(L,la,lo)=>{let b=null,d=9;for(const t of L){const x=Math.hypot((t.lo-lo)*.83,t.la-la);if(x<d){d=x;b=t}}return d<.03?b:null};
async function build(){if(!L0){H=[];return}await hexLoad();if(!HX||!SA)return;
  H=L0.homes.map(h=>{const C=HX.filter(t=>Math.abs(t.la-h.la)<.012&&Math.abs(t.lo-h.lo)<.014),inn=C.find(t=>t.geo.some(p=>pip(p,h.lo,h.la))),pc=inn||near(C.length?C:HX,h.la,h.lo),ar=SA.find(t=>t.geo.some(p=>pip(p,h.lo,h.la)));
    if(!pc)return null; // outside the 15 counties
    const s=inn||!ar?pc:ar;return {...h,area:ar,hv:h.$,sch:s.sch,z:s.z,cr:pc.cr,tx:pc.tx,txr:pc.txr,txj:pc.txj,am:pc.am,cv:pc.cv,c0:pc.c,inc:pc.inc,pov:pc.pov,ba0:pc.ba,own:pc.own,home:1,c:pc.c,city:h.c}}).filter(Boolean);
  // price per square foot against similar homes nearby in what was loaded
  H.forEach(h=>{h.vs=null;if(!h.sf)return;const N=H.filter(x=>x!==h&&x.sf&&x.k===h.k&&x.sf>h.sf*.7&&x.sf<h.sf*1.4).map(x=>[miles(h,x),x.$/x.sf]).filter(x=>x[0]<=3).sort((a,b)=>a[0]-b[0]).slice(0,12).map(x=>x[1]).sort((a,b)=>a-b);
    if(N.length>=5){const m=N.length>>1,med=N.length%2?N[m]:(N[m-1]+N[m])/2;h.vs=h.$/h.sf/med-1;h.vn=N.length}})}
function scoreAll(){RK={};const ws=weights(),all=ws.reduce((a,x)=>a+x.w,0);H.forEach(h=>{h.cmp=WORK.ready?WORK.grids.map(G=>gridAt(G,h.la,h.lo)):null;h.cm=h.cmp?h.cmp.reduce((a,m)=>a+(m==null?150:m),0):null;
  const P=PARTS.map(p=>[p,rank(p.k,p.k==='ba'?h.ba0:h[p.k])]).filter(x=>x[1]!=null).map(([p,r])=>p.up?r:100-r);h.ec=P.length>1?P.reduce((a,b)=>a+b)/P.length:null;
  let s=0,w=0;ws.forEach(x=>{h['r_'+x.F.k]=rank(x.F.k,h[x.F.k]);const g=goodness(h,x);if(g!=null){s+=g*x.w;w+=x.w}});h.s=w&&w>=.6*all?s/w:null})}

// ---- drawing
const k$=v=>v>=1e6?'$'+(v/1e6).toFixed(2).replace(/0$/,'')+'M':'$'+Math.round(v/1000)+'k',full$=v=>'$'+Math.round(v).toLocaleString();
const facts=h=>[h.b!=null&&h.b+' bd',h.ba!=null&&h.ba+' ba',h.sf&&h.sf.toLocaleString()+' sq ft'].filter(Boolean).join(' · ');
// days listed keep counting between loads
const age=h=>h.on?Math.max(0,Math.floor((Date.now()-h.on)/864e5)):h.d;
const tags=h=>(age(h)<=3?'<i class="hs-tag">New</i>':'')+(h.ch<0?`<i class="hs-tag">−${k$(-h.ch)}</i>`:'')+(h.gone?'<i class="hs-tag gone">Not in latest load</i>':'');
const inB=(h,b)=>h.la>=b[0]&&h.la<=b[2]&&h.lo>=b[1]&&h.lo<=b[3];
function pick(){const so=$('hs-sort').value;
  if(so==='star'){const M=new Map(H.map(h=>[String(h.id),h]));return Object.entries(STAR).map(([id,h])=>M.get(id)||{...h,gone:!!(L0&&L0.full&&!L0.range&&inB(h,L0.b)&&L0.at>h.at)})}
  const mb=+$('hs-beds').value,ty=$('hs-type').value,M=musts();
  const R=H.filter(h=>(!mb||h.b>=mb)&&(!ty||h.k===ty)&&M.every(m=>m.ok(h)));
  return R.sort(so==='price'?(a,b)=>a.$-b.$:so==='new'?(a,b)=>age(a)-age(b):so==='value'?(a,b)=>(a.vs??9)-(b.vs??9):(a,b)=>(b.s??-1)-(a.s??-1))}
function ui(){$('hs-key').hidden=!!KEY;$('hs-ctl').hidden=!KEY;$('hs-load').disabled=BUSY;$('hs-load').textContent=BUSY?'Loading…':'Load homes in this view';
  const bits=[msg];if(!KEY)bits.push('Your key stays in this browser. It is sent only to RealtyAPI.');
  else if(L0){const h=(Date.now()-L0.at)/36e5,r=range();bits.push(`Loaded ${h<1?'just now':h<24?Math.round(h)+' hours ago':Math.round(h/24)+' days ago'}.`);if(r!==(L0.range||'')&&!BUSY)bits.push('Your price limits changed since then, so load again to catch every match.')}
  if(KEY&&left!=null)bits.push(`${left} free requests left this month.`);$('hs-msg').textContent=bits.filter(Boolean).join(' ')}
function render(){if(MODE!=='score'){if(map.hasLayer(layer))map.removeLayer(layer);return}if(!map.hasLayer(layer))layer.addTo(map);
  if(H.length&&SA)scoreAll();SHOWN=pick();$('hs-n').textContent=H.length||SHOWN.length?'('+SHOWN.length+($('hs-sort').value==='star'?' saved':H.length!==SHOWN.length?' of '+H.length:'')+')':'';
  $('hs-list').innerHTML=SHOWN.slice(0,MORE).map(h=>`<li data-h="${esc(String(h.id))}" tabindex="0" role="button" class="${SEL===String(h.id)?'sel':''}"><div class="nm"><b>${full$(h.$)}${tags(h)}</b><span>${esc(facts(h))}</span><span>${esc(h.a||'Address not shown')}, ${esc(h.city||h.c||'')}</span></div><div class="sc">${h.s==null?'—':Math.round(h.s)}</div></li>`).join('')+(SHOWN.length>MORE?`<li data-more="1" role="button" tabindex="0"><div class="nm"><span>Show more</span></div></li>`:H.length&&!SHOWN.length?'<li><div class="nm"><span>No homes pass your must-haves and filters.</span></div></li>':'');
  pins();if(SEL&&!sel){const h=find(SEL);if(h)homeCard(h);else SEL=null}}
const find=id=>SHOWN.find(h=>String(h.id)===id)||H.find(h=>String(h.id)===id);
function pins(){layer.clearLayers();if(MODE!=='score')return;const b=map.getBounds().pad(.05),V=SHOWN.filter(h=>!h.gone&&b.contains([h.la,h.lo])),big=V.length<=70||map.getZoom()>=15;
  V.forEach(h=>{const col=stepC(h.s==null?null:Math.round(h.s),SBR)||'#8e8e93',on=SEL===String(h.id),go=e=>{L.DomEvent.stop(e);if(!dtTake(e))open(String(h.id))};
    (big||on?L.marker([h.la,h.lo],{pane:'homes',icon:L.divIcon({className:'hs-pin'+(on?' on':''),html:`<span style="--c:${col}">${k$(h.$)}</span>`,iconSize:[0,0]}),title:h.a||'',riseOnHover:true,zIndexOffset:on?1000:0})
      :L.circleMarker([h.la,h.lo],{pane:'homes',renderer:canvas,radius:5,weight:1.5,color:'#fff',fillColor:'#1d1d1f',fillOpacity:.9})).on('click',go).addTo(layer)})}
map.on('moveend',()=>{if(MODE==='score'&&H.length)pins()});
function open(id,fly){const h=find(id);if(!h)return;act();SEL=id;sel=null;draw();if(fly)map.setView([h.la,h.lo],Math.max(14,map.getZoom()));$('card').scrollTop=0}
function homeCard(h){const star=!!STAR[h.id],row=(a,b)=>b==null||b===''?'':`<div class="hs-row"><span>${a}</span><b>${b}</b></div>`,sc=k=>(h.z&&h.z[k]||[]).map(x=>esc(shortName(x[0]))+' '+(x[1]??'—')).join('<br>'),miss=musts().filter(m=>!m.ok(h));
  const ask=h.ze?h.$/h.ze-1:null,cw=h.cmp&&h.cmp.map(m=>m==null?'2+ hours':m+' min').join(' + ');
  $('card').hidden=false;$('card').innerHTML=`<button type="button" class="cx" aria-label="Close this home" title="Close (Esc)">✕</button><h3>${full$(h.$)}${tags(h)}</h3><div class="hs-facts">${esc(facts(h))}</div><div class="c">${esc(h.a||'Address not shown')}, ${esc(h.city||'')} ${esc(h.zipc||'')}</div>
  <div class="hero"><i style="background:${stepC(h.s==null?null:Math.round(h.s),SBR)||'#8e8e93'}"></i><b>${h.s==null?'—':Math.round(h.s)}</b><span>score at this address,<br>using its own price</span></div>
  <a class="hs-go" href="https://www.zillow.com/homedetails/${encodeURIComponent(h.id)}_zpid/" target="_blank" rel="noopener">See photos on Zillow ↗</a><button type="button" class="save${star?' on':''}" id="hs-star" aria-pressed="${star}">${star?'★ Saved':'☆ Save this home'}</button>
  ${miss.length?`<div class="miss"><b>Misses ${miss.length===1?'a must-have':miss.length+' must-haves'}</b>${miss.map(m=>`<div>${m.n==='price'?'price is '+full$(h.$):m.why(h)}</div>`).join('')}</div>`:''}${whyBox(h)}
  ${row('Price per sq ft',h.sf?full$(h.$/h.sf)+(h.vs==null?'':`<br>${Math.abs(h.vs)<.02?'about the same as':Math.round(Math.abs(h.vs)*100)+'% '+(h.vs<0?'below':'above')} ${h.vn} similar listings nearby`):null)}
  ${row('Zestimate',h.ze?full$(h.ze)+(Math.abs(ask)<.005?'':`<br>asking ${Math.abs(ask*100).toFixed(1)}% ${ask<0?'below':'above'}`):null)}${row('Property tax estimate',h.txr?'about '+full$(Math.round(taxOn(h,h.$)/50)*50)+' a year':null)}
  ${row('Commute ('+(WORK.peak?'rush hour':'off-peak')+')',cw)}${row('Elementary',sc('e'))}${row('Middle',sc('m'))}${row('High',sc('h'))}${row('Crime per 1,000',h.cr==null?null:h.cr.toFixed(1))}${row('FEMA flood zone','<span id="hs-fl">checking…</span>')}
  ${row('Listed',age(h)==null?null:age(h)===0?'today':age(h)+' day'+(age(h)===1?'':'s')+' ago')}${row('Last price change',h.ch?(h.ch<0?'−':'+')+full$(Math.abs(h.ch)):null)}${row('Built',h.y?h.y+(h.nc?' (new construction)':''):null)}${row('Lot',h.ac?h.ac<.995?h.ac.toFixed(2)+' acres':h.ac.toFixed(1)+' acres':null)}${row('Type',TYPES[h.k]||null)}
  <p class="hint" style="margin:8px 0 0">Tax is before local exemptions. Confirm schools with the district and the flood zone with your lender.</p>`;flood(h)}
const FL=new Map();
async function flood(h){const id=String(h.id);if(!FL.has(id))FL.set(id,fetch('https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer/28/query?'+new URLSearchParams({geometry:h.lo+','+h.la,geometryType:'esriGeometryPoint',inSR:4326,spatialRel:'esriSpatialRelIntersects',outFields:'FLD_ZONE,ZONE_SUBTY',returnGeometry:false,f:'json'})).then(r=>r.json()).then(d=>{
    if(!d.features)throw 0;const a=d.features.map(f=>f.attributes),hi=a.find(x=>/^[AV]/.test(x.FLD_ZONE));if(!a.length)return 'not mapped';return hi?`<b style="color:#d8632b">High risk (${esc(hi.FLD_ZONE)})</b>`:a.some(x=>/0\.2 PCT/i.test(x.ZONE_SUBTY||''))?'Moderate risk':a.some(x=>x.FLD_ZONE==='D')?'undetermined':'Low risk'}).catch(()=>{FL.delete(id);return 'unavailable right now'}));
  const t=await FL.get(id);if(SEL===id&&$('hs-fl'))$('hs-fl').innerHTML=t}
$('hs-list').addEventListener('click',e=>{const li=e.target.closest('li');if(!li)return;if(li.dataset.more){MORE+=50;render()}else if(li.dataset.h)open(li.dataset.h,true)});
$('hs-list').addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.target.click()}});
$('card').addEventListener('click',e=>{if(!e.target.closest('#hs-star')||!SEL)return;const h=find(SEL);if(!h)return;if(STAR[h.id])delete STAR[h.id];else{const {area,z,vs,vn,cmp,...x}=h;STAR[h.id]={...x,z,at:Date.now()}}LS.set('star',STAR);render()});
new MutationObserver(render).observe(document.body,{attributes:true,attributeFilter:['class']});
window.HOMES={redraw(){if(sel)SEL=null;ui();render()},close(){if(!SEL)return false;SEL=null;$('card').innerHTML=pinBox(null)+CARD0;render();return true},_t:()=>({H,SHOWN,left,L0})};
ui();const ready=setInterval(async()=>{if(!SA||T===TR&&MODE==='score'&&$('unit').value!=='tract')return;clearInterval(ready);if(L0){await build();render();if(KEY&&Date.now()-L0.at>20*36e5&&(left==null||left>50))load(L0.b,L0.range)}},200);
})();
