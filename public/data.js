// Fictional public-event fixtures. Replace this file with a reviewed public projection.
const locations = [
 ["sh","上海","Shanghai","中国",[121.47,31.23],"回声现场","音乐会","镜湾乐团"],
 ["ty","东京","Tokyo","日本",[139.69,35.68],"潮间带","电影展映","潮间带"],
 ["se","首尔","Seoul","韩国",[126.98,37.57],"纸上月亮","见面会","白砂组合"],
 ["sg","新加坡","Singapore","新加坡",[103.82,1.35],"岛屿之声","音乐会","镜湾乐团"],
 ["pa","巴黎","Paris","法国",[2.35,48.86],"潮间带","电影首映","潮间带"],
 ["la","洛杉矶","Los Angeles","美国",[-118.24,34.05],"远处的灯","音乐会","白砂组合"]
];
window.publicCatalog = {
 demo:true, records:[],subjects:[{id:"s1",name:"镜湾乐团",type:"团体",aliases:[{name:"镜湾"}]},{id:"s2",name:"潮间带",type:"作品",aliases:[]},{id:"s3",name:"白砂组合",type:"团体",aliases:[{name:"白砂"}]}],
 cities:locations.map(([id,name,original_name,country,coordinates],i)=>({id,name,original_name,country,coordinates,time_zone:["Asia/Shanghai","Asia/Tokyo","Asia/Seoul","Asia/Singapore","Europe/Paris","America/Los_Angeles"][i]})),
 venues:[], events:locations.map(([city_id,,,,,title,type,name],i)=>({id:"e"+i,city_id,title,type,summary:title+" · "+type,subject_ids:[["s1","s2","s3"][["镜湾乐团","潮间带","白砂组合"].indexOf(name)]],schedule:{local_date:"2026-12-"+(10+i*2),local_time:"19:30"},status:"scheduled",source_record_ids:[]}))
};
