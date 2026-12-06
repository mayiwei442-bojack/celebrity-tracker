// Use browser-public tokens or a same-origin proxy URL for protected services.
window.mapConfig = {
 mapboxToken: "",
 esriApiKey: "",
 amapJsKey: "",
 amapServiceHost: "",   // HTTPS security proxy ending in /_AMapService
 amapTileUrl: "",      // Authorized Web Mercator XYZ template: .../{z}/{x}/{y}.png
 amapCoordinates: "gcj02", // Use "wgs84" for a reprojected tile service.
 amapBuildingsUrl: "", // Optional I3S SceneServer/layers/0 in the imagery's coordinate frame.
 amapAttribution: ""   // Provider-specified credit for this tile service.
};
