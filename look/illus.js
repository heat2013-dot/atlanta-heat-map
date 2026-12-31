// The illustrated trial map (illustrated.html): the Street background painted with the watercolor textures in look/art,
// for Milton and Alpharetta only (look/illus.pmtiles; built from OpenStreetMap, ESA WorldCover and building outlines by way of Overture Maps).
// Everything else works as in look/felt.js, which this file is a copy of.
const FELT=(()=>{
const C={light:{land:'#f5f2ea',water:'#b7d3dc',wline:'#a5c7d2',wtext:'#4f7f90',park:'#8fb08a',ptext:'#34553a',road:'#ffffff',case:'#6f6a5d',big:'#fffdf8',bigcase:'#57534a',text:'#34322d',soft:'#45413a',halo:'rgba(255,253,247,.9)'},
  dark:{land:'#202327',water:'#101a21',wline:'#16242d',wtext:'#6d9db1',park:'#3f6b4c',ptext:'#8dba93',road:'#0e1013',case:'#000000',big:'#c9c4b6',bigcase:'#0b0c0e',text:'#f3f0e8',soft:'#bdb8ac',halo:'rgba(12,14,17,.85)'}};
const ART=['paper','wood','woodfar','yard','town','golf','water','hedge','splash',...[0,1,2].map(i=>'past'+i),...[0,1,2,3].map(i=>'tree'+i),...['row0','row1','row2','mow'].flatMap(k=>[0,1,2,3,4,5].map(a=>k+a))],PIC={};
const URLB=location.href.split('#')[0],ready=Promise.all(ART.map(async k=>{PIC[k]=await createImageBitmap(await (await fetch(new URL('look/art/'+k+'.png',URLB))).blob())}));
const z=(...a)=>['interpolate',['exponential',1.5],['zoom'],...a],is=(...k)=>['in',['get','k'],['literal',k]];
function style(night){const c=C.light,src='bg',l=(id,type,sl,o)=>({id,type,source:src,'source-layer':sl,...o}),F=['Noto Sans Medium'],R=['Noto Sans Regular'],I=['Noto Sans Italic'],hl={'text-halo-color':c.halo,'text-halo-width':1.8,'text-halo-blur':.4};
  const road=(id,f,min,w,o={})=>[l(id+'-c','line','road',{minzoom:min,filter:f,layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':o.big?c.bigcase:c.case,'line-opacity':o.co??(0?.5:.22),'line-width':z(...w.map((v,i)=>i%2?v+(o.cw??1.4):v))}}),
    l(id,'line','road',{minzoom:min,filter:f,layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':o.big?c.big:c.road,'line-opacity':o.o??(0?.75:.85),'line-width':z(...w)}})];
  return {version:8,glyphs:new URL('look/fonts/',location.href.split('#')[0]).href+'{fontstack}/{range}.pbf',
    sources:{il:{type:'vector',url:'pmtiles://'+new URL('look/illus.pmtiles',URLB).href},bg:{type:'vector',url:'pmtiles://'+new URL('look/bg.pmtiles',location.href.split('#')[0]).href,attribution:'<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>, Overture Maps, ESA WorldCover'},
      county:{type:'geojson',data:county},keep:{type:'geojson',data:keep}},
    layers:(()=>{const i=(id,type,sl,o)=>({id,type,source:'il','source-layer':sl,...o}),t=(...k)=>['in',['get','t'],['literal',k]],pat=p=>({'fill-pattern':p,'fill-antialias':false}),ink='#5b5647',
      rd=(id,f,min,w,o={})=>[l(id+'-c','line','road',{minzoom:min,filter:f,layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':ink,'line-opacity':o.co??.6,'line-width':z(...w.map((v,n)=>n%2?v+(o.cw??1.5):v))}}),l(id,'line','road',{minzoom:min,filter:f,layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':o.c||'#e9e5da','line-width':z(...w)}})],nl=['!',['has','l']];
      return [{id:'bgp',type:'background',paint:{'background-pattern':'paper'}},
      i('base','fill','land',{filter:t('base'),paint:pat('past1')}),i('yard','fill','land',{filter:t('yard'),paint:pat('yard')}),i('town','fill','land',{filter:t('town'),paint:pat('town')}),
      i('pasture','fill','land',{filter:t('pasture'),paint:pat(['concat','past',['get','c']])}),i('park','fill','land',{filter:t('park'),paint:pat('golf')}),i('golf','fill','land',{filter:t('golf'),paint:pat('golf')}),
      i('field','fill','land',{filter:t('field'),paint:pat(['concat','row',['get','c'],['get','a']])}),
      i('fair','fill','land',{filter:t('fair','pitch'),paint:pat(['concat','mow',['to-string',['coalesce',['get','a'],0]]])}),
      i('green','fill','land',{filter:t('green','sand','lot'),paint:{'fill-color':['match',['get','t'],'green','#a9c088','sand','#f0dfb6','#d9d4c8']}}),
      i('fline','line','land',{minzoom:12.5,filter:t('golf','field','pasture','fair','pitch','green','sand','lot'),paint:{'line-color':ink,'line-opacity':.38,'line-width':.8}}),
      i('wood','fill','land',{filter:t('wood'),paint:pat(['step',['zoom'],'woodfar',13,'wood'])}),
      i('ragged','fill','paper',{paint:{'fill-pattern':'paper','fill-opacity':['match',['get','t'],0,1,1,.5,.42]}}),i('splash','line','paper',{filter:['==',['get','t'],1],paint:{'line-pattern':'splash','line-width':z(9,16,13,48),'line-opacity':.9}}),
      l('stream','line','water',{filter:['==',['geometry-type'],'LineString'],paint:{'line-color':'#8fb0ba','line-width':z(8,['case',['==',['get','s'],1],.8,0],14,['case',['==',['get','s'],1],5,2.2])}}),
      l('water','fill','water',{filter:['==',['geometry-type'],'Polygon'],paint:pat('water')}),l('bank','line','water',{minzoom:10,filter:['==',['geometry-type'],'Polygon'],paint:{'line-color':'#4c6b74','line-opacity':.75,'line-width':1}}),l('bank2','line','water',{minzoom:13,filter:['==',['geometry-type'],'Polygon'],paint:{'line-color':'#eef3ee','line-opacity':.6,'line-width':2,'line-offset':2.4,'line-blur':1.2}}),
      ...rd('minor',['all',is(6),nl],12,[12,.5,14,2.4,17,15],{co:.42,cw:1.2}),...rd('link',['has','l'],11,[11,.5,14,2.8,17,13]),...rd('mid',['all',is(5),nl],10.5,[10.5,.5,13,2.4,17,18]),...rd('main',['all',is(3,4),nl],8.5,[8.5,.5,11,1.4,14,5.5,17,22]),...rd('trunk',['all',is(2),nl],8.4,[8.4,.9,10,1.8,13,5,17,24],{co:.75}),...rd('big',['all',is(1),nl],7,[7,1,10,2.2,13,5.6,17,26],{co:.8,cw:1.8}),
      l('dash','line','road',{minzoom:13.5,filter:['all',is(1,2,3,4),nl],paint:{'line-color':'#8d8676','line-width':z(13.5,.5,17,1.6),'line-dasharray':[7,6]}}),
      i('bshade','fill','building',{minzoom:14,filter:t('b'),paint:{'fill-color':'#4a4638','fill-opacity':.3,'fill-translate':['interpolate',['linear'],['zoom'],14,['literal',[1,1.2]],17,['literal',[5,6]]]}}),
      i('roof','fill','building',{minzoom:13,filter:t('b'),paint:{'fill-color':['match',['get','c'],0,'#c0694d',1,'#8f8d88',2,'#a98a70',3,'#e9e4d8','#b9b5ab'],'fill-outline-color':ink}}),
      i('roof2','fill','building',{minzoom:14,filter:t('s'),paint:{'fill-color':'#3b2f28','fill-opacity':.24}}),
      i('rline','line','building',{minzoom:14.5,filter:t('b','r'),paint:{'line-color':'#453d33','line-opacity':.7,'line-width':z(14.5,.4,17,1.1)}}),
      i('hedge','line','edge',{minzoom:12.6,paint:{'line-pattern':'hedge','line-width':z(12.6,8,14,17,17,40)}}),
      i('tree','symbol','tree',{minzoom:14,layout:{'icon-image':['concat','tree',['get','i']],'icon-size':z(14,.3,17,.9),'icon-allow-overlap':true,'icon-ignore-placement':true}}),
      l('t-road','symbol','road',{minzoom:11.5,filter:['has','n'],layout:{'symbol-placement':'line','text-field':['get','n'],'text-font':R,'text-size':z(12,10,17,14),'symbol-spacing':340,'text-max-angle':32,'symbol-sort-key':['get','k'],'text-padding':6},paint:{'text-color':c.soft,...hl}}),
      l('t-water','symbol','water',{minzoom:10,filter:['all',['has','n'],['==',['geometry-type'],'Polygon']],layout:{'text-field':['get','n'],'text-font':I,'text-size':11.5,'text-max-width':7},paint:{'text-color':c.wtext,...hl}}),
      l('t-river','symbol','water',{minzoom:10.5,filter:['all',['has','n'],['==',['get','s'],1]],layout:{'symbol-placement':'line','text-field':['get','n'],'text-font':I,'text-size':11.5,'text-letter-spacing':.06,'symbol-spacing':420},paint:{'text-color':c.wtext,...hl}}),
      l('t-park','symbol','park',{minzoom:11.5,filter:['has','n'],layout:{'text-field':['get','n'],'text-font':R,'text-size':11,'text-max-width':7,'text-padding':10},paint:{'text-color':c.ptext,...hl}}),
      l('t-hood','symbol','place',{minzoom:12,maxzoom:15.5,filter:['==',['get','k'],4],layout:{'text-field':['get','n'],'text-font':R,'text-size':12,'text-max-width':7,'text-letter-spacing':.03,'text-padding':8,'text-variable-anchor':['center','top','bottom','left','right'],'text-radial-offset':.9},paint:{'text-color':c.soft,...hl}}),
      {id:'t-county',type:'symbol',source:'county',maxzoom:9.6,layout:{'text-field':['get','n'],'text-font':F,'text-size':10.5,'text-transform':'uppercase','text-letter-spacing':.16,'text-variable-anchor':['center','top','bottom'],'text-radial-offset':1},paint:{'text-color':c.soft,...hl}},
      l('t-small','symbol','place',{minzoom:9.5,maxzoom:15,filter:['==',['get','k'],3],layout:{'text-field':['get','n'],'text-font':R,'text-size':z(9,10.5,14,14),'text-max-width':8,'symbol-sort-key':['-',0,['get','p']],'text-padding':8},paint:{'text-color':c.text,...hl}}),
      l('t-town','symbol','place',{minzoom:7,maxzoom:15,filter:['<=',['get','k'],2],layout:{'text-field':['get','n'],'text-font':F,'text-size':z(7.5,['case',['>',['get','p'],3e5],14,11],12,['case',['>',['get','p'],3e5],20,15]),'text-max-width':8,'symbol-sort-key':['-',0,['get','p']],'text-padding':5,'text-variable-anchor':['center','top','bottom','left','right'],'text-radial-offset':.9},paint:{'text-color':c.text,...hl}}),
      // clear boxes under the road signs, school markers, homes and pins the page draws itself, so names keep out of their way
      {id:'keep',type:'symbol',source:'keep',layout:{'icon-image':['get','n'],'icon-allow-overlap':true}}]})()}}
const none={type:'FeatureCollection',features:[]};let county=none,keep=none,kt=0,kid='',layer=null,night=null;
const pts=A=>({type:'FeatureCollection',features:A.map(([la,lo,n])=>({type:'Feature',properties:{n:n||''},geometry:{type:'Point',coordinates:[lo,la]}}))});
// see-through images the size of each marker; they must be in place before the names are laid out
const boxes=()=>{const m=gl();if(m&&m.style)for(const k in PIC)if(!m.hasImage(k))m.addImage(k,PIC[k],{pixelRatio:/^tree/.test(k)?1:1.5});if(m&&m.style)for(const f of keep.features){const n=f.properties.n,q=/^k(\d+)x(\d+)$/.exec(n);if(q&&!m.hasImage(n))m.addImage(n,{width:+q[1],height:+q[2],data:new Uint8Array(q[1]*q[2]*4)})}};
const gl=()=>layer&&layer._map&&layer.getMaplibreMap(),put=(k,d)=>{const m=gl(),s=m&&m.getSource(k);if(s)s.setData(d)};
// the drawing library loads after the page, so the map's colors and controls never wait for it
const lib=(async()=>{const m=await import(new URL('look/maplibre-gl.mjs',location.href.split('#')[0]).href);window.maplibregl=m;m.setWorkerUrl(new URL('look/maplibre-gl-worker.mjs',location.href.split('#')[0]).href);
  const tag=s=>new Promise((ok,no)=>{const e=document.createElement('script');e.src=s;e.onload=ok;e.onerror=no;document.head.append(e)});await Promise.all([tag('look/pmtiles.js'),tag('look/leaflet-maplibre-gl.js')]);m.addProtocol('pmtiles',new pmtiles.Protocol().tile)})();
lib.catch(()=>{}); // show() deals with a failed load
let want=false;
return {land:n=>'#f4f1e7',failed:false,
  async show(on,n){want=on;if(!on){if(layer&&layer._map)map.removeLayer(layer);return}
    try{await lib;await ready;if(!want)return;if(!map.getPane('glp'))map.createPane('glp').style.cssText='z-index:390;pointer-events:none';
      if(layer&&layer._map){return}
      night=n;layer=L.maplibreGL({pane:'glp',style:style(n),padding:.08,interactive:false,fadeDuration:120,pixelRatio:Math.min(2,devicePixelRatio||1),maxTileCacheSize:40,attributionControl:{customAttribution:'<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>, Overture Maps, ESA WorldCover'}});layer.addTo(map);
      map.on('moveend',FELT.keep);const see=new MutationObserver(FELT.keep);for(const n of ['markerPane','homes','refm']){const e=map.getPane(n);if(e)see.observe(e,{childList:true})}
      const m=gl();m.on('styledata',boxes);m.on('style.load',()=>{boxes();put('keep',keep);put('county',county);kid='';FELT.keep()}); // markers and counties may have come before the style was ready
      m.on('error',e=>console.warn('background',e.error&&e.error.message));
    }catch(e){console.warn('background map not available',e);FELT.failed=true;if(want)setBG()}},
  county(d){county=pts(d);put('county',county)},keep(){clearTimeout(kt);kt=setTimeout(()=>{if(!gl())return;const A=[],q=map.getContainer().getBoundingClientRect(),up=(v,n)=>Math.ceil(v/n)*n;
    document.querySelectorAll('.shd,.sbm,.hs-pin span,.hs-cl span,.favm,.wkm,.hsl,.me,.pin').forEach(e=>{const r=e.getBoundingClientRect();if(!r.width||r.right<q.left||r.left>q.right||r.bottom<q.top||r.top>q.bottom||getComputedStyle(e).visibility==='hidden')return;
      const p=map.containerPointToLatLng([r.x+r.width/2-q.x,r.y+r.height/2-q.y]);A.push([+p.lat.toFixed(5),+p.lng.toFixed(5),`k${up(r.width,8)}x${up(r.height,8)}`])});
    const id=JSON.stringify(A);if(id===kid)return;kid=id;keep=pts(A);boxes();put('keep',keep)},80)},_gl:gl}})();
