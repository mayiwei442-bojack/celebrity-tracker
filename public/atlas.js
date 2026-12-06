// A tilted world map for startup, offline use and provider outages.
const rad=Math.PI/180, worldCenter=[10,22], camera={lon:worldCenter[0],lat:worldCenter[1],scale:1};
const canvas=document.querySelector("#map"), ctx=canvas.getContext("2d");
let projection,frame=0,liveMap=null,mode="mapbox",activeBoundary=null;
const palettes={
 mapbox:["#101e33","#2c5069","#4a768a","#223a50","#0b1524"],
 amap:["#d2e4e2","#f3efda","#99af94","#b0c8be","#e7eee6"],
 esri:["#182625","#545540","#828365","#37463b","#201f17"]
};
function worldZoom(){return Math.log2(Math.max(280,canvas.clientWidth)*.92/256)}
function makeTexture(kind){
 const t=document.createElement("canvas");t.width=1440;t.height=720;
 const c=t.getContext("2d"),[sea,land,line,grid]=palettes[kind];
 c.fillStyle=sea;c.fillRect(0,0,t.width,t.height);
 const path=new Path2D();
 for(const polygon of window.land)for(const ring of polygon){
  ring.forEach(([x,y],i)=>path[i?"lineTo":"moveTo"]((x+180)*4,(90-y)*4));path.closePath();
 }
 c.fillStyle=land;c.fill(path,"evenodd");c.strokeStyle=line;c.lineWidth=1.15;c.stroke(path);
 c.save();c.clip(path,"evenodd");c.fillStyle=line;
 for(let y=0;y<720;y+=5)for(let x=(y%2)*2;x<1440;x+=5)c.fillRect(x,y,1.1,1.1);
 c.restore();c.strokeStyle=grid;c.lineWidth=.85;c.beginPath();
 for(let x=0;x<1440;x+=60){c.moveTo(x,0);c.lineTo(x,720)}
 for(let y=0;y<720;y+=60){c.moveTo(0,y);c.lineTo(1440,y)}c.stroke();
 return t;
}
const textures={};
const imagery=new Image();
imagery.onload=()=>{const t=document.createElement("canvas");t.width=1440;t.height=720;const c=t.getContext("2d");c.drawImage(imagery,0,0,1440,720);textures.esri=t;invalidate()};
imagery.src=window.earthTexture;
function invalidate(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;drawMap();positionPins()})}
function drawMap(){
 if(liveMap)return;
 const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
 const dpr=Math.min(devicePixelRatio,1.5),W=Math.round(w*dpr),H=Math.round(h*dpr);
 if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H}
 ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle=palettes[mode][4];ctx.fillRect(0,0,w,h);
 const texture=textures[mode] ||= makeTexture(mode);
 const cx=w/2,cy=h*.53,scale=w*.92/360*camera.scale;
 const horizon=cy-h*.44, depth=h*1.45;
 const sky=ctx.createLinearGradient(0,0,0,cy);
 sky.addColorStop(0,mode==="mapbox"?"#253c5d":"#6f9dce");sky.addColorStop(1,palettes[mode][0]);
 ctx.fillStyle=sky;ctx.fillRect(0,0,w,h);
 // Inverse project each scanline, preserving the same perspective for markers.
 for(let y=Math.max(0,Math.floor(horizon));y<h;y++){
  const dy=y-cy,factor=1+dy/depth;
  const lat=camera.lat-dy/(scale*.72*factor);
  if(lat>90||lat< -90)continue;
  const worldWidth=360*scale*factor;
  const origin=cx-(camera.lon+180)*scale*factor;
  const first=origin+Math.floor(-origin/worldWidth)*worldWidth;
  for(let x=first;x<w;x+=worldWidth){
   ctx.drawImage(texture,0,Math.min(719,(90-lat)*4),1440,1,x,y,worldWidth,1.1);
  }
 }
 projection=([lon,lat])=>{
  const dy=(camera.lat-lat)*scale*.72,denom=1-dy/depth;
  if(denom<=0)return null;
  const y=cy+dy/denom;
  return y<horizon?null:[cx+wrap(lon-camera.lon)*scale/denom,y];
 };
 if(activeBoundary){ctx.strokeStyle=mode==="amap"?"#14794e":"#91e8ca";ctx.lineWidth=2;const polygons=activeBoundary.type==="Polygon"?[activeBoundary.coordinates]:activeBoundary.coordinates;for(const poly of polygons)for(const ring of poly){ctx.beginPath();let start=true;for(const coord of ring){const p=projection(coord);if(!p){start=true;continue}ctx[start?"moveTo":"lineTo"](...p);start=false}ctx.stroke()}}
}
function wrap(v){return ((v+540)%360+360)%360-180}
function zoomBy(k){if(liveMap)return liveMap.zoom(k);camera.scale=Math.max(.65,Math.min(5,camera.scale*k));invalidate()}
let drag;
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,camera.lon,camera.lat]};
canvas.onpointermove=e=>{if(!drag)return;const speed=360/(canvas.clientWidth*.92)/camera.scale;camera.lon=wrap(drag[2]-(e.clientX-drag[0])*speed);camera.lat=Math.max(-85,Math.min(85,drag[3]+(e.clientY-drag[1])*speed));invalidate()};
canvas.onpointerup=canvas.onpointercancel=()=>drag=null;
canvas.onwheel=e=>{e.preventDefault();zoomBy(e.deltaY<0?1.12:1/1.12)};
canvas.onkeydown=e=>{if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","+","-"].includes(e.key))return;e.preventDefault();if(e.key==="+"||e.key==="-")return zoomBy(e.key==="+"?1.2:1/1.2);camera.lon=wrap(camera.lon+({ArrowLeft:-8,ArrowRight:8}[e.key]||0));camera.lat=Math.max(-85,Math.min(85,camera.lat+({ArrowUp:8,ArrowDown:-8}[e.key]||0)));invalidate()};
new ResizeObserver(invalidate).observe(canvas);
