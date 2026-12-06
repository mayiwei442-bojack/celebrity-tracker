# 活动地图前端

打开根目录的 `index.html` 可浏览离线版本。桌面和手机共用同一页面。地图读取仓库活动数据生成的公开目录。页面不访问社交平台，也不会采集活动或个人位置。

## 本地运行

在本目录运行 `python3 tools/serve.py`，访问 `http://localhost:8000`。部署时只发布 `index.html` 和 `public/`。原始 JSON、凭据和开发文档放在站点目录之外。

## 三种底图

在 `public/config.js` 填写浏览器端配置并刷新。每个 SDK 仅在选择该模式并配置对应凭据时加载。正式地图需要 HTTPS 或 localhost、网络访问以及服务商允许的来源域名。供应商 SDK 自带的署名控件正常显示。

| 模式 | 公开配置 | 正式底图 | 无密钥时 |
| --- | --- | --- | --- |
| 全球标注 | mapboxToken | Mapbox Standard 夜间路网、中文标注 | 深色世界地图 |
| 街区路网 | amapJsKey，可选 amapServiceHost | 高德 JS API 路网和街区楼块 | 浅色世界地图 |
| 卫星影像 | esriApiKey | ArcGIS SceneView 卫星底图，可切换参考地名 | 全球低分辨率影像 |

高德瓦片入口支持 Web Mercator XYZ 模板，需允许浏览器跨域访问或由同源代理提供。按接口文档填写坐标系和署名。可选楼块图层接受与底图对齐的 I3S SceneServer 图层地址。高德网页 JS Key 用于没有既有边界的国内城市查询。运行 `python3 tools/serve.py --amap` 后，在终端隐藏提示中输入安全密钥，再打开终端显示的地址。服务仅监听本机，按官方安全代理约定仅转发 SDK 初始化和行政区查询，密钥保存在进程内存中。已有同源安全代理也可直接填写 `amapServiceHost`。自定义街区瓦片使用 `amapTileUrl`。Mapbox 与 Esri 分别使用站点限定的公共凭据。

主页默认显示倾斜的全球地图。三个底图共用中心点和缩放范围，复位返回全球。城市详情链接仍可直接定位活动地点。高德在有数据覆盖的街区于 17–20 级显示楼块，海外路网细节取决于接口覆盖。

## 活动数据

默认目录由 `merged-official-activities.js` 生成。更新该文件后，运行 `python3 tools/import_official.py` 重建 `public/data.js`。封面直接使用 `official-activities.with-covers.js` 的逐场匹配，原图位于 `活动封面/`。海报更新后，使用装有 Pillow 的 Python 运行 `python3 tools/import_official.py --build-previews`。生成的 `public/covers.js` 在首次查看活动图片时加载，可用于本地离线预览。默认显示全部日期，点位代表城市中心。无城市的活动在「未标注城市」里查看。活动状态取自源文件快照。

手工审核后，将完整 v2 快照放在站点外，使用 Python 3.9+ 执行：

```sh
python3 tools/publish.py /path/to/approved.json
```

命令校验主体和别名证据、关联 ID、城市时区、轮廓、活动排期、场馆归属和链接，然后原子替换 `public/data.js`。同一份快照可重复生成。输入需包含全部要保留的已审核记录。命令不作事实核验或增量合并。原文、图片候选和待核查条目不进入前端。清空筛选后可查看全部城市，城市详情链接使用稳定 ID。

本版本使用静态公开数据，适合独立部署前端。仓库规格中的 Supabase 持久化、增量批次与修订历史、分页业务 API 及后续向量搜索尚未实现。

## 本地地图素材

海岸线基于 Natural Earth 1:110m land（公共领域）。离线地球影像来自 three.js 示例资源 earth_atmos_2048.jpg，原始文件见下方链接。两种素材随项目本地加载。

- https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_110m_land.geojson
- https://github.com/mrdoob/three.js/blob/dev/examples/textures/planets/earth_atmos_2048.jpg
