const sdkCache=new Map();
function script(url){
 if(!sdkCache.has(url))sdkCache.set(url,new Promise((resolve,reject)=>{
  const s=document.createElement("script");s.src=url;s.onload=resolve;s.onerror=()=>{s.remove();sdkCache.delete(url);reject(Error("SDK 加载失败"))};document.head.append(s)
 }));return sdkCache.get(url);
}
function stylesheet(url){if([...document.styleSheets].some(s=>s.href===url))return;const link=document.createElement("link");link.rel="stylesheet";link.href=url;document.head.append(link)}
// GCJ offsets apply on the mainland rendering boundary, never to stored coordinates.
function gcj([lon,lat]){
 if(lon<72.004||lon>137.8347||lat<.8293||lat>55.8271)return [lon,lat];
 const x=lon-105,y=lat-35,pi=Math.PI,s=Math.sin;
 const waves=(a,b,t)=>(a*s(t*pi)+b*s(t*pi/3))*2/3;
 const common=(20*s(6*x*pi)+20*s(2*x*pi))*2/3;
 const dy=-100+2*x+3*y+.2*y*y+.1*x*y+.2*Math.sqrt(Math.abs(x))+common+waves(20,40,y)+waves(160,320,y/12);
 const dx=300+x+2*y+.1*x*x+.1*x*y+.1*Math.sqrt(Math.abs(x))+common+waves(20,40,x)+waves(150,300,x/12);
 const magic=1-.00669342162296594323*s(lat*rad)**2,root=Math.sqrt(magic);
 return [lon+dx*180/(6378245/root*Math.cos(lat*rad)*pi),lat+dy*180/(6378245*(1-.00669342162296594323)/(magic*root)*pi)];
}
function fromGcj([x,y]){let p=[x,y];for(let i=0;i<3;i++){const q=gcj(p);p=[p[0]+x-q[0],p[1]+y-q[1]]}return p}
function polygons(g){return !g?[]:g.type==="Polygon"?[g.coordinates]:g.coordinates}
function bounds(g){const pts=polygons(g).flat(2);return pts.reduce(([a,b,c,d],[x,y])=>[Math.min(a,x),Math.min(b,y),Math.max(c,x),Math.max(d,y)],[180,90,-180,-90])}
const adapters={
 async mapbox(host,center,level,changed,fail){
  const base="https://api.mapbox.com/mapbox-gl-js/v3.15.0/mapbox-gl";stylesheet(base+".css");await script(base+".js");
  const m=new mapboxgl.Map({container:host,accessToken:mapConfig.mapboxToken,style:"mapbox://styles/mapbox/standard",projection:"mercator",pitch:48,language:"zh-Hans",center,zoom:level-1,config:{basemap:{lightPreset:"night"}}});
  m.on("move",changed);m.on("resize",changed);m.on("error",e=>{if(!m.isStyleLoaded()||[401,403].includes(e.error?.status))fail()});
  return {ready:new Promise(r=>m.once("load",r)),destroy:()=>m.remove(),project:p=>{if(m.isPointOnSurface && !m.isPointOnSurface(m.project(p)))return null;const pt=m.project(p),rev=m.unproject(pt);return Math.abs(wrap(rev.lng-p[0]))>.1?null:[pt.x,pt.y]},read:()=>[m.getCenter().toArray(),m.getZoom()+1],focus:(p,z)=>m.jumpTo({center:p,zoom:z-1}),zoom:k=>m.setZoom(m.getZoom()+Math.log2(k)),boundary:g=>{if(m.getLayer("outline"))m.removeLayer("outline");if(m.getSource("outline"))m.removeSource("outline");if(!g)return;m.addSource("outline",{type:"geojson",data:{type:"Feature",properties:{},geometry:g}});m.addLayer({id:"outline",type:"line",source:"outline",paint:{"line-color":"#82e4df","line-width":3}});const [w,s,e,n]=bounds(g);m.fitBounds([[w,s],[e,n]],{padding:48,duration:0})}};
 },
 async amap(host,center,level,changed,fail){
  if(mapConfig.amapTileUrl)return createScene("amap",host,center,level,changed,fail);
  return createStreetMap(center,level,changed,fail);
 },
 async esri(host,center,level,changed,fail){
  return createScene("esri",host,center,level,changed,fail);
 }
};

async function createScene(kind,host,center,level,changed,fail){
 const street=kind==="amap";
 const base="https://js.arcgis.com/4.32/";
 stylesheet(base+"esri/themes/dark/main.css");
 await script(base);
 const modules=["config","Map","views/SceneView","geometry/Point","Graphic","layers/TileLayer",
  "layers/WebTileLayer","Basemap","layers/SceneLayer","core/reactiveUtils"];
 const [config,MapClass,SceneView,Point,Graphic,TileLayer,WebTileLayer,Basemap,SceneLayer,reactive]=
  await new Promise((resolve,reject)=>window.require(modules.map(name=>"esri/"+name),(...loaded)=>resolve(loaded),reject));
 if(!street)config.apiKey=mapConfig.esriApiKey;

 // AMap imagery may use GCJ-02. Transform business geometries only at the display boundary.
 const shifted=street&&mapConfig.amapCoordinates==="gcj02";
 const toDisplay=p=>shifted?gcj(p):p;
 const toWorld=p=>shifted?fromGcj(p):p;
 let basemap,overlay;
 if(street){
  const urlTemplate=mapConfig.amapTileUrl.replaceAll("{z}","{level}").replaceAll("{x}","{col}").replaceAll("{y}","{row}");
  const tiles=new WebTileLayer({urlTemplate,copyright:mapConfig.amapAttribution||""});
  basemap=new Basemap({baseLayers:[tiles]});
  if(mapConfig.amapBuildingsUrl)overlay=new SceneLayer({url:mapConfig.amapBuildingsUrl});
 }else{
  basemap=new Basemap({style:{id:"arcgis/imagery/standard"}});
  overlay=new TileLayer({url:"https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer"});
 }
 const map=new MapClass({basemap,layers:overlay?[overlay]:[]});
 const view=new SceneView({container:host,map,viewingMode:"local",spatialReference:{wkid:3857},center:toDisplay(center),zoom:level,
  environment:{starsEnabled:false,atmosphereEnabled:false,background:{type:"color",color:street?"#96bcdc":"#75796e"}},ui:{components:["attribution"]}});
 const ready=view.when().then(async()=>{
  await view.goTo({center:toDisplay(center),zoom:level,tilt:48},{animate:false});
  await map.basemap.loadAll();
  await Promise.all(map.basemap.baseLayers.toArray().map(layer=>view.whenLayerView(layer)));
 });
 const handles=[reactive.watch(()=>view.camera,changed),reactive.watch(()=>view.fatalError,e=>{if(e)fail()})];
 return {
  ready,
  destroy(){handles.forEach(h=>h.remove());view.destroy()},
  project(p){
   const [longitude,latitude]=toDisplay(p);
   const q=view.toScreen(new Point({longitude,latitude}));
   if(!q||!Number.isFinite(q.x)||!Number.isFinite(q.y))return null;
   const hit=view.toMap(q);
   if(!hit||Math.abs(wrap(hit.longitude-longitude))>1||Math.abs(hit.latitude-latitude)>1)return null;
   return [q.x,q.y];
  },
  read:()=>[toWorld([view.center.longitude,view.center.latitude]),view.zoom],
  focus:(p,z)=>view.goTo({center:toDisplay(p),zoom:z},{animate:false}),
  zoom:k=>view.goTo({zoom:view.zoom+Math.log2(k)},{animate:false}),
  toggle:overlay?()=>overlay.visible=!overlay.visible:undefined,
  boundary(g){
   view.graphics.removeAll();
   if(!g)return;
   const rings=polygons(g).flat().map(r=>r.map(toDisplay).reverse());
   const graphic=new Graphic({geometry:{type:"polygon",rings,spatialReference:{wkid:4326}},
    symbol:{type:"simple-fill",color:[150,175,130,.12],outline:{color:street?"#107950":"#efcb82",width:2}}});
   view.graphics.add(graphic);view.goTo(graphic,{animate:false});
  }
 };
}

// Use the official JS SDK for city outlines when the supplied key has a security proxy.
let amapSdkPromise;
function loadAmapSdk() {
 if(amapSdkPromise)return amapSdkPromise;
 // Isolate the provider loader from the ArcGIS AMD runtime on the main page.
 amapSdkPromise=new Promise((resolve,reject)=>{
  const frame=document.createElement("iframe");
  frame.title="高德三维建筑地图";
  document.querySelector("#amapHost").append(frame);
  const doc=frame.contentDocument;
  doc.documentElement.style.height="100%";
  doc.body.style.cssText="height:100%;margin:0";
  const container=doc.createElement("div");
  container.id="streetMap";
  container.style.height="100%";
  doc.body.append(container);
  const context=frame.contentWindow;
  if(mapConfig.amapServiceHost)context._AMapSecurityConfig={serviceHost:mapConfig.amapServiceHost};
  function failed(){
   clearTimeout(timer);frame.remove();amapSdkPromise=null;reject(Error("高德服务加载失败"));
  }
  const timer=setTimeout(failed,22000);
  context.amapReady=()=>{
   clearTimeout(timer);resolve(context.AMap);
  };
  const tag=frame.contentDocument.createElement("script");
  tag.onerror=failed;
  tag.src="https://webapi.amap.com/maps?v=2.0&callback=amapReady&key="+encodeURIComponent(mapConfig.amapJsKey);
  frame.contentDocument.head.append(tag);
 });
 return amapSdkPromise;
}
async function fetchAmapBoundary(city) {
 const AMap=await loadAmapSdk();
 const district=await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error("行政区查询超时")),15000);
  AMap.plugin("AMap.DistrictSearch",()=>{
   const service=new AMap.DistrictSearch({level:"city",subdistrict:0,extensions:"all"});
   service.search(city.name,(status,result)=>{
    clearTimeout(timer);
    const matches=(result?.districtList||[]).filter(row=>row.name===city.name||row.name===city.name+"市");
    if(status==="complete"&&matches.length===1&&matches[0].boundaries?.length)resolve(matches[0]);
    else reject(Error("暂无城市轮廓"));
   });
  });
 });
 const polygons=district.boundaries.map(path=>{
  const ring=path.map(p=>fromGcj([p.getLng(),p.getLat()]));
  if(ring.length<3)return [];
  const first=ring[0],last=ring.at(-1);
  if(first[0]!==last[0]||first[1]!==last[1])ring.push(first);
  return [ring];
 }).filter(p=>p.length);
 if(!polygons.length)throw Error("暂无城市轮廓");
 return {scope:district.name+"行政区 · 高德地图",geometry:{type:"MultiPolygon",coordinates:polygons}};
}

async function createStreetMap(center,level,changed,fail){
 const sdk=await loadAmapSdk();
 const mount=document.querySelector("#amapHost");
 const container=mount.querySelector("iframe").contentDocument.getElementById("streetMap");
 const buildings=new sdk.Buildings({zooms:[17,20],heightFactor:1,zIndex:10});
 mount.hidden=false;
 const m=new sdk.Map(container,{
  viewMode:"3D",center:gcj(center),zoom:Math.max(2,level),zooms:[2,20],pitch:60,rotation:0,
  skyColor:"#6799da",pitchEnable:true,rotateEnable:true,
  showBuildingBlock:false,showIndoorMap:false,resizeEnable:true
 });
 m.add(buildings);
 let visible=true, outlines=[];
 const ready=new Promise(resolve=>m.on("complete",resolve));
 m.on("zoomchange",changed);m.on("mapmove",changed);m.on("rotatechange",changed);m.on("pitchchange",changed);m.on("error",fail);
 return {
  ready,
  destroy(){m.off("error",fail);m.destroy();mount.hidden=true},
  project(p){const q=m.lngLatToContainer(gcj(p));return q?[q.x,q.y]:null},
  read(){const c=m.getCenter();return [fromGcj([c.lng,c.lat]),m.getZoom()]},
  focus(p,z){m.setZoomAndCenter(Math.max(2,Math.min(z,20)),gcj(p),true)},
  zoom(k){m.setZoom(m.getZoom()+Math.sign(Math.log2(k)))},
  toggle(){visible=!visible;if(visible)buildings.show();else buildings.hide();return visible},
  boundary(g){
   if(outlines.length)m.remove(outlines);
   outlines=polygons(g).map(rings=>new sdk.Polygon({path:rings.map(r=>r.map(gcj)),strokeColor:"#14794e",fillOpacity:.07}));
   if(outlines.length)m.add(outlines);
  }
 };
}
