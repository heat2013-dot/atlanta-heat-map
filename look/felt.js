// The Street background: drawn on the device from one file (look/bg.pmtiles, OpenStreetMap data by way of
// Overture Maps) instead of picture tiles. It sits above the area colors, so roads, water and names stay crisp on top of them.
const FELT=(()=>{
const C={light:{land:'#f5f2ea',water:'#b7d3dc',wline:'#a5c7d2',wtext:'#4f7f90',park:'#8fb08a',ptext:'#4d7350',road:'#ffffff',case:'#6f6a5d',big:'#fffdf8',bigcase:'#57534a',text:'#34322d',soft:'#6a665c',halo:'rgba(255,253,247,.9)'},
  dark:{land:'#202327',water:'#101a21',wline:'#16242d',wtext:'#6d9db1',park:'#3f6b4c',ptext:'#8dba93',road:'#0e1013',case:'#000000',big:'#c9c4b6',bigcase:'#0b0c0e',text:'#f3f0e8',soft:'#bdb8ac',halo:'rgba(12,14,17,.85)'}};
const z=(...a)=>['interpolate',['exponential',1.5],['zoom'],...a],is=(...k)=>['in',['get','k'],['literal',k]];
function style(night){const c=C[night?'dark':'light'],src='bg',l=(id,type,sl,o)=>({id,type,source:src,'source-layer':sl,...o}),F=['Noto Sans Medium'],R=['Noto Sans Regular'],I=['Noto Sans Italic'],hl={'text-halo-color':c.halo,'text-halo-width':1.4,'text-halo-blur':.4};
  const road=(id,f,min,w,o={})=>[l(id+'-c','line','road',{minzoom:min,filter:f,layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':o.big?c.bigcase:c.case,'line-opacity':o.co??(night?.5:.22),'line-width':z(...w.map((v,i)=>i%2?v+(o.cw??1.4):v))}}),
    l(id,'line','road',{minzoom:min,filter:f,layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':o.big?c.big:c.road,'line-opacity':o.o??(night?.75:.85),'line-width':z(...w)}})];
  return {version:8,glyphs:new URL('look/fonts/',location.href.split('#')[0]).href+'{fontstack}/{range}.pbf',
    sources:{bld:{type:'vector',url:'pmtiles://'+new URL('look/buildings.pmtiles',location.href.split('#')[0]).href},hills:{type:'raster',tileSize:512,url:'pmtiles://'+new URL('look/hills.pmtiles',location.href.split('#')[0]).href,attribution:'Elevation: USGS'},bg:{type:'vector',url:'pmtiles://'+new URL('look/bg.pmtiles',location.href.split('#')[0]).href,attribution:'<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>, Overture Maps'},
      county:{type:'geojson',data:county},keep:{type:'geojson',data:keep}},
    layers:[{id:'hills',type:'raster',source:'hills',layout:{visibility:hillsOn()?'visible':'none'},paint:{'raster-opacity':['interpolate',['linear'],['zoom'],9,night?.95:.8,11,night?.75:.62,16,night?.65:.5],'raster-fade-duration':0}},l('park','fill','park',{filter:['==',['geometry-type'],'Polygon'],paint:{'fill-color':c.park,'fill-opacity':night?.3:.32}}),
      l('stream','line','water',{filter:['==',['geometry-type'],'LineString'],paint:{'line-color':c.wline,'line-width':z(8,['case',['==',['get','s'],1],.6,0],14,['case',['==',['get','s'],1],4,1.6])}}),
      l('water','fill','water',{filter:['==',['geometry-type'],'Polygon'],paint:{'fill-color':c.water}}),
      // building outlines, close up only
      {id:'bld',type:'fill',source:'bld','source-layer':'b',minzoom:14,paint:{'fill-color':night?'#fff':'#fffdf7','fill-opacity':night?.07:.38}},
      {id:'bld-l',type:'line',source:'bld','source-layer':'b',minzoom:14,paint:{'line-color':night?'#ece7da':'#4a463d','line-opacity':['interpolate',['linear'],['zoom'],14,night?.4:.45,16,night?.6:.7],'line-width':z(14,.5,17,1.3)}},
      ...road('minor',['all',is(6),['!',['has','l']]],12,[12,.35,14,2,17,13],{co:night?.35:.14}),
      ...road('link',['all',['has','l']],11,[11,.5,14,2.6,17,12]),
      ...road('mid',['all',is(5),['!',['has','l']]],10.5,[10.5,.4,13,2,17,16]),
      ...road('main',['all',is(3,4),['!',['has','l']]],8.5,[8.5,.4,11,1.2,14,5,17,20]),
      ...road('trunk',['all',is(2),['!',['has','l']]],8.4,[8.4,.9,10,1.8,13,4.6,17,22],{big:1,co:night?.9:.6,o:night?.8:1}),
      ...road('big',['all',is(1),['!',['has','l']]],7,[7,1,10,2.2,13,5,17,24],{big:1,co:night?.9:.75,o:night?.85:1,cw:1.8}),
      l('t-road','symbol','road',{minzoom:11.5,filter:['has','n'],layout:{'symbol-placement':'line','text-field':['get','n'],'text-font':R,'text-size':z(12,10,17,14),'symbol-spacing':340,'text-max-angle':32,'symbol-sort-key':['get','k'],'text-padding':6},paint:{'text-color':c.soft,...hl}}),
      l('t-water','symbol','water',{minzoom:10,filter:['all',['has','n'],['==',['geometry-type'],'Polygon']],layout:{'text-field':['get','n'],'text-font':I,'text-size':11.5,'text-max-width':7},paint:{'text-color':c.wtext,...hl}}),
      l('t-river','symbol','water',{minzoom:10.5,filter:['all',['has','n'],['==',['get','s'],1]],layout:{'symbol-placement':'line','text-field':['get','n'],'text-font':I,'text-size':11.5,'text-letter-spacing':.06,'symbol-spacing':420},paint:{'text-color':c.wtext,...hl}}),
      l('t-park','symbol','park',{minzoom:11.5,filter:['has','n'],layout:{'text-field':['get','n'],'text-font':R,'text-size':11,'text-max-width':7,'text-padding':10},paint:{'text-color':c.ptext,...hl}}),
      l('t-hood','symbol','place',{minzoom:12,maxzoom:15.5,filter:['==',['get','k'],4],layout:{'text-field':['get','n'],'text-font':R,'text-size':12,'text-max-width':7,'text-letter-spacing':.03,'text-padding':8,'text-variable-anchor':['center','top','bottom','left','right'],'text-radial-offset':.9},paint:{'text-color':c.soft,...hl}}),
      {id:'t-county',type:'symbol',source:'county',maxzoom:9.6,layout:{'text-field':['get','n'],'text-font':F,'text-size':10.5,'text-transform':'uppercase','text-letter-spacing':.16,'text-variable-anchor':['center','top','bottom'],'text-radial-offset':1},paint:{'text-color':c.soft,...hl}},
      l('t-small','symbol','place',{minzoom:9.5,maxzoom:15,filter:['==',['get','k'],3],layout:{'text-field':['get','n'],'text-font':R,'text-size':z(9,10.5,14,14),'text-max-width':8,'symbol-sort-key':['-',0,['get','p']],'text-padding':8},paint:{'text-color':c.text,...hl}}),
      l('t-town','symbol','place',{minzoom:7,maxzoom:15,filter:['<=',['get','k'],2],layout:{'text-field':['get','n'],'text-font':F,'text-size':z(7.5,['case',['>',['get','p'],3e5],14,11],12,['case',['>',['get','p'],3e5],20,15]),'text-max-width':8,'symbol-sort-key':['-',0,['get','p']],'text-padding':5,'text-variable-anchor':['center','top','bottom','left','right'],'text-radial-offset':.9},paint:{'text-color':c.text,...hl}}),
      // clear boxes under the road signs, school markers, homes and pins the page draws itself, so names keep out of their way
      {id:'keep',type:'symbol',source:'keep',layout:{'icon-image':['get','n'],'icon-allow-overlap':true}}]}}
const hillsOn=()=>$('hl').value==='on';
const none={type:'FeatureCollection',features:[]};let county=none,keep=none,kt=0,kid='',layer=null,night=null;
const pts=A=>({type:'FeatureCollection',features:A.map(([la,lo,n])=>({type:'Feature',properties:{n:n||''},geometry:{type:'Point',coordinates:[lo,la]}}))});
// see-through images the size of each marker; they must be in place before the names are laid out
const boxes=()=>{const m=gl();if(m&&m.style)for(const f of keep.features){const n=f.properties.n,q=/^k(\d+)x(\d+)$/.exec(n);if(q&&!m.hasImage(n))m.addImage(n,{width:+q[1],height:+q[2],data:new Uint8Array(q[1]*q[2]*4)})}};
const gl=()=>layer&&layer._map&&layer.getMaplibreMap(),put=(k,d)=>{const m=gl(),s=m&&m.getSource(k);if(s)s.setData(d)};
// the drawing library loads after the page, so the map's colors and controls never wait for it
const lib=(async()=>{const m=await import(new URL('look/maplibre-gl.mjs',location.href.split('#')[0]).href);window.maplibregl=m;m.setWorkerUrl(new URL('look/maplibre-gl-worker.mjs',location.href.split('#')[0]).href);
  const tag=s=>new Promise((ok,no)=>{const e=document.createElement('script');e.src=s;e.onload=ok;e.onerror=no;document.head.append(e)});await Promise.all([tag('look/pmtiles.js'),tag('look/leaflet-maplibre-gl.js')]);m.addProtocol('pmtiles',new pmtiles.Protocol().tile)})();
lib.catch(()=>{}); // show() deals with a failed load
let want=false;
return {land:n=>C[n?'dark':'light'].land,failed:false,
  async show(on,n){want=on;if(!on){if(layer&&layer._map)map.removeLayer(layer);return}
    try{await lib;if(!want)return;if(!map.getPane('glp'))map.createPane('glp').style.cssText='z-index:445;pointer-events:none';
      if(layer&&layer._map){if(n!==night){night=n;gl().setStyle(style(n),{diff:false})}return}
      night=n;layer=L.maplibreGL({pane:'glp',style:style(n),padding:.08,interactive:false,fadeDuration:0,pixelRatio:Math.min(2,devicePixelRatio||1),maxTileCacheSize:40,attributionControl:{customAttribution:'<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>, Overture Maps. Elevation: USGS'}});layer.addTo(map);
      map.on('moveend',FELT.keep);const see=new MutationObserver(FELT.keep);for(const n of ['markerPane','homes','refm']){const e=map.getPane(n);if(e)see.observe(e,{childList:true})}
      const m=gl();m.on('styledata',boxes);m.on('style.load',()=>{boxes();put('keep',keep);put('county',county);kid='';FELT.keep()}); // markers and counties may have come before the style was ready
      m.on('error',e=>console.warn('background',e.error&&e.error.message));
    }catch(e){console.warn('background map not available',e);FELT.failed=true;if(want)setBG()}},
  county(d){county=pts(d);put('county',county)},keep(){clearTimeout(kt);kt=setTimeout(()=>{if(!gl())return;const A=[],q=map.getContainer().getBoundingClientRect(),up=(v,n)=>Math.ceil(v/n)*n;
    document.querySelectorAll('.shd,.sbm,.hs-pin span,.hs-cl span,.favm,.wkm,.hsl,.me,.pin').forEach(e=>{const r=e.getBoundingClientRect();if(!r.width||r.right<q.left||r.left>q.right||r.bottom<q.top||r.top>q.bottom||getComputedStyle(e).visibility==='hidden')return;
      const p=map.containerPointToLatLng([r.x+r.width/2-q.x,r.y+r.height/2-q.y]);A.push([+p.lat.toFixed(5),+p.lng.toFixed(5),`k${up(r.width,8)}x${up(r.height,8)}`])});
    const id=JSON.stringify(A);if(id===kid)return;kid=id;keep=pts(A);boxes();put('keep',keep)},80)},hills(){const m=gl();if(m&&m.getLayer('hills'))m.setLayoutProperty('hills','visibility',hillsOn()?'visible':'none')},_gl:gl}})();
