const $=s=>document.querySelector(s),db=window.publicCatalog;
const views={mapbox:["Mapbox","全球标注"],amap:["高德地图","街区路网"],esri:["Esri","卫星影像"]};
const unlocated={id:"unlocated",name:"未标注城市",time_zone:"Asia/Shanghai"};
const states={ongoing:"进行中",scheduled:"已定档",completed:"已结束",rescheduled:"已改期",cancelled:"已取消",postponed:"已延期"};
const types={concert:"音乐会",premiere:"首映",screening:"展映",meetup:"见面会",appearance:"公开活动",other_public:"其他活动",person:"艺人",group:"团体",work:"作品"};
const get=(table,id)=>db[table].find(v=>v.id===id);
function node(tag,txt,cls){const e=document.createElement(tag);if(txt!=null)e.textContent=txt;if(cls)e.className=cls;return e}
function button(txt,fn,cls){const b=node("button",txt,cls);b.onclick=fn;return b}
function safeUrl(v){try{const u=new URL(v);return ["https:","http:"].includes(u.protocol)?u.href:null}catch{return null}}
function imageFor(event){
 const img=node("img");
 img.alt=event.title+"封面";
 img.decoding="async";
 if(event.cover){
  // The shared preview sheet is loaded once, when the first poster is requested.
  const usePreview=()=>{img.src=window.activityCoverPreviews?.[event.cover] || event.cover};
  if(window.activityCoverPreviews)usePreview();
  else script("public/covers.js").then(usePreview,()=>{img.src=event.cover});
 }else{
  const url=event.image?.rights&&safeUrl(event.image.url);
  if(!url)return;
  img.src=url;
 }
 img.onerror=()=>img.remove();
 return img;
}
const normalize=s=>String(s||"").normalize("NFKC").trim().toLowerCase().replace(/\s+/g," ");
let subject="",chosen="",details=false,groups=[],pins=[],session=0,zoom=worldZoom(),loading=null,prior=null;
function todayIn(city){const parts=new Intl.DateTimeFormat("en",{timeZone:city.time_zone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts();const val=k=>parts.find(p=>p.type===k).value;return val("year")+"-"+val("month")+"-"+val("day")}
function matches(e,city){
 if(subject&&!e.subject_ids.includes(subject)||$("#status").value&&e.status!==$("#status").value)return false;
 const w=$("#window").value;if(w==="all")return true;
 const today=Date.parse(todayIn(e.time_zone?e:city));
 const days=(Date.parse(e.schedule.local_date)-today)/86400000;
 const last=(Date.parse(e.schedule.end_date||e.schedule.local_date)-today)/86400000;
 if(w==="default")return last>=-7&&days<=30;
 return w==="month"?last>=0&&days<=30:last>=-6&&days<=0;
}
function render(){
 groups=db.cities.map(c=>({c,events:db.events.filter(e=>e.city_id===c.id&&matches(e,c)).sort((a,b)=>(a.schedule.local_date||"9999").localeCompare(b.schedule.local_date||"9999"))})).filter(g=>g.events.length);
 $("#selected").replaceChildren();if(subject)$("#selected").append(button(get("subjects",subject).name+" ×",()=>{subject="";render()},"tag"));
 const list=$("#list");list.replaceChildren();
 const withoutCity=db.events.filter(e=>!e.city_id&&matches(e,unlocated));
 const selected=chosen===unlocated.id?unlocated:get("cities",chosen);
 if(selected){
  list.append(button("‹  全部城市",()=>{location.hash="";},"back"),node("h2",selected.name));
  const ev=selected===unlocated?withoutCity:groups.find(g=>g.c.id===chosen)?.events||[];
  if(!details&&selected!==unlocated){list.append(node("p",selected.boundary?.scope||"暂无城市轮廓","meta"),button("查看活动（"+ev.length+"）",()=>route(chosen,true),"action"))}
  else{
   const venues=new Map();for(const e of ev){const id=e.venue_id||"";if(!venues.has(id))venues.set(id,[]);venues.get(id).push(e)}
   if(!venues.size)list.append(node("p","没有匹配活动","meta"));
   for(const [id,events] of venues){if(selected!==unlocated)list.append(node("h3",get("venues",id)?.name||"场馆待公布"));for(const e of events){
    const a=node("article",null,"detail");a.append(node("small",[selected===unlocated?e.country:null,types[e.type]||e.type,states[e.status]].filter(Boolean).join(" · ")),node("h3",e.title),node("p",[[e.schedule.local_date||"日期待定",e.schedule.end_date].filter(Boolean).join(" 至 "),e.schedule.local_time||"时间待公布"].join("  ")),node("small",e.subject_ids.map(i=>get("subjects",i)?.name).filter(Boolean).join("、")));
    const img=imageFor(e);if(img)a.append(img);if(e.summary)a.append(node("p",e.summary));for(const i of e.source_record_ids||[]){const r=get("records",i),url=safeUrl(r?.source_url);if(url){const link=node("a",r.source_name);link.href=url;link.target="_blank";link.rel="noopener noreferrer";a.append(link)}}list.append(a)
   }}
  }
 }else{
  list.append(node("div",groups.length+" 座城市 · "+groups.reduce((n,g)=>n+g.events.length,0)+" 场活动","sectionlabel"));
  for(const {c,events} of groups){const row=button("",()=>route(c.id,false),"row"),names=node("span"),num=node("em",events.length+" 场");names.append(node("strong",c.name),node("span",[c.original_name,c.country||c.country_code].filter(Boolean).join(" / "),"meta"));num.append(node("b","›"));row.append(names,num);list.append(row)}
  if(withoutCity.length)list.append(button("未标注城市 · "+withoutCity.length+" 项",()=>route(unlocated.id,true),"row"));
  if(!groups.length&&!withoutCity.length)list.append(node("p","没有匹配活动","meta"));
 }
 $("#tip").hidden=true;$("#pins").replaceChildren();pins=[];
 for(const {c,events} of groups){
  const eligible=events.filter(e=>!["cancelled","postponed"].includes(e.status));if(!eligible.length)continue;
  const p=button("",()=>route(c.id,false),"pin");p.setAttribute("aria-label",c.name+"，"+eligible.length+" 场活动");
  p.onmouseenter=p.onfocus=()=>{const t=$("#tip"),today=todayIn(c),e=eligible.find(e=>e.status!=="completed"&&e.schedule.local_date>=today)||eligible.at(-1);t.replaceChildren();const im=imageFor(e);if(im)t.append(im);t.append(node("b",e.title),node("small",c.name+" · "+(e.schedule.local_date||"日期待定")),node("small",e.summary));t.hidden=false;t.style.left=Math.max(6,Math.min(p.offsetLeft+14,canvas.clientWidth-206))+"px";t.style.top=Math.max(6,Math.min(p.offsetTop+14,canvas.clientHeight-t.offsetHeight-8))+"px"};
  p.onmouseleave=p.onblur=()=>$("#tip").hidden=true;$("#pins").append(p);pins.push([p,c]);
 }invalidate()
}
function positionPins(){
 for(const [pin,c] of pins){const pt=liveMap?liveMap.project(c.coordinates):projection?.(c.coordinates);pin.hidden=!pt;pin.style.display=pt?"grid":"none";if(pt){pin.style.left=pt[0]+"px";pin.style.top=pt[1]+"px"}}
 $("#coords").textContent=Math.abs(camera.lat).toFixed(1)+"°"+(camera.lat<0?"S":"N")+"   "+Math.abs(camera.lon).toFixed(1)+"°"+(camera.lon<0?"W":"E")
}
function focusAt(p,z){[camera.lon,camera.lat]=p;zoom=z;camera.scale=Math.max(.65,Math.min(5,2**(z-worldZoom())));liveMap?.focus(p,z);invalidate()}
function route(id,full){location.hash=new URLSearchParams({city:id,...(full?{view:"events"}:{})}).toString()}
const boundaryRequests=new Map();
async function loadCityBoundary(){
 const city=get("cities",chosen);
 if(mode!=="amap"||!city||city.boundary?.geometry||!(city.country_code==="CN"||city.country==="中国")||
    !mapConfig.amapJsKey||!mapConfig.amapServiceHost)return;
 if(!boundaryRequests.has(city.id))boundaryRequests.set(city.id,fetchAmapBoundary(city));
 try{
  city.boundary=await boundaryRequests.get(city.id);
  if(chosen!==city.id||mode!=="amap")return;
  activeBoundary=city.boundary.geometry;liveMap?.boundary(activeBoundary);render();
 }catch{boundaryRequests.delete(city.id)}
}
function readRoute(){
 const params=new URLSearchParams(location.hash.slice(1)),c=get("cities",params.get("city"));
 const old=chosen;chosen=c?.id||(params.get("city")===unlocated.id?unlocated.id:"");details=params.get("view")==="events";
 if(chosen!==old){if(!old&&chosen)prior=[[camera.lon,camera.lat],liveMap?zoom:worldZoom()+Math.log2(camera.scale)];
  activeBoundary=c?.boundary?.geometry||null;if(c)focusAt(c.coordinates,12);else if(prior)focusAt(...prior);
  liveMap?.boundary(activeBoundary);
  if(!liveMap&&activeBoundary){
   const [w,s,e,n]=bounds(activeBoundary),extent=Math.max(e-w,n-s,1);
   focusAt([(w+e)/2,(s+n)/2],Math.max(1,Math.min(11,worldZoom()+Math.log2(100/extent))))
  }
 }render();loadCityBoundary();
 if(chosen&&matchMedia("(max-width:750px)").matches)document.querySelector("aside").scrollIntoView({block:"start"})
}
window.onhashchange=readRoute;
function search(){
 const q=normalize($("#query").value),box=$("#results");box.replaceChildren();if(!q)return;
 const found=db.subjects.map(s=>({s,n:[s.name,...(s.aliases||[]).map(a=>a.name)].map(normalize)})).filter(x=>x.n.some(n=>n.startsWith(q))).sort((a,b)=>Number(b.n.includes(q))-Number(a.n.includes(q))).slice(0,12);
 for(const {s} of found)box.append(button([s.name,types[s.type]||s.type,s.disambiguation].filter(Boolean).join(" · "),()=>{subject=s.id;$("#query").value="";box.replaceChildren();if(chosen)location.hash="";render()}));
 if(!found.length)box.append(node("small","没有匹配主体"))
}
$("#query").oninput=search;$("#query").onfocus=search;$("#query").onkeydown=e=>{if(e.key==="Escape")$("#results").replaceChildren();if(e.key==="ArrowDown")$("#results button")?.focus()};
document.addEventListener("click",e=>{if(!e.target.closest(".search"))$("#results").replaceChildren()});
$("#status").onchange=$("#window").onchange=render;
async function switchMode(next){
 const seq=++session;const hadLive=!!liveMap;
 if(liveMap){const [p,z]=liveMap.read();[camera.lon,camera.lat]=p;zoom=z;camera.scale=Math.max(.65,Math.min(5,2**(z-worldZoom())));liveMap.destroy();liveMap=null}
 if(loading){loading.destroy();loading=null}
 mode=next;document.body.dataset.mode=mode;$("#native").replaceChildren();$("#layer").hidden=true;
 document.querySelectorAll("[data-view]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.view===mode)));
 $("#provider").textContent=views[mode][0];$("#viewTitle").textContent=views[mode][1];$("#mapState").textContent=mode==="amap"?"全球概览":"离线预览";invalidate();
 if(mode==="amap")loadCityBoundary();
 if(!(mode==="amap"?(mapConfig.amapTileUrl||mapConfig.amapJsKey):mapConfig[mode==="mapbox"?"mapboxToken":"esriApiKey"]))return;
 const host=node("div");host.style.cssText="height:100%;width:100%";$("#native").append(host);$("#mapState").textContent="底图加载中";
 let instance,failed=false,timer;
 function fail(){if(seq!==session||failed)return;failed=true;clearTimeout(timer);session++;liveMap=null;loading=null;instance?.destroy();if(mode==="amap")$("#amapHost").hidden=true;host.remove();$("#layer").hidden=true;$("#mapState").textContent="底图加载失败 · 离线预览";invalidate()}
 timer=setTimeout(fail,22000);
 try{
  instance=await adapters[mode](host,[camera.lon,camera.lat],hadLive||chosen?zoom:worldZoom()+Math.log2(camera.scale),()=>{if(seq!==session||!liveMap)return;const [p,z]=liveMap.read();[camera.lon,camera.lat]=p;zoom=z;invalidate()},fail);
  if(seq!==session){instance.destroy();return}loading=instance;await instance.ready;if(seq!==session)return;clearTimeout(timer);loading=null;liveMap=instance;
  if(chosen)instance.focus([camera.lon,camera.lat],zoom);if(activeBoundary)instance.boundary(activeBoundary);$("#mapState").textContent="在线地图";
  if(instance.toggle){const btn=$("#layer"),label=mode==="amap"?"楼块":"地名";btn.hidden=false;btn.textContent=label+" · 开";btn.onclick=()=>btn.textContent=label+(instance.toggle()?" · 开":" · 关")}
  invalidate()
 }catch{fail()}finally{clearTimeout(timer)}
}
document.querySelectorAll("[data-view]").forEach(b=>b.onclick=()=>switchMode(b.dataset.view));
$("#plus").onclick=()=>zoomBy(1.5);$("#minus").onclick=()=>zoomBy(1/1.5);$("#reset").onclick=()=>{
 if(chosen){prior=[worldCenter,worldZoom()];location.hash=""}
 else focusAt(worldCenter,worldZoom());
};
$("#window").value="all";
$("#sample").textContent=db.demo?"示例活动":"公开活动";readRoute();
const requestedMode=new URLSearchParams(location.search).get("map");
switchMode(Object.hasOwn(views,requestedMode)?requestedMode:"mapbox");
