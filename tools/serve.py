"""Local frontend server. Sign selected AMap SDK requests in memory."""
import argparse
from getpass import getpass
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import mimetypes
import os
from pathlib import Path
import re
from urllib.error import URLError
from urllib.parse import parse_qsl, urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

ROOT = Path(__file__).resolve().parents[1]
AMAP_ROUTES = {
    "/_AMapService/v3/config/district": "/v3/config/district",
    "/_AMapService/v3/log/init": "/v3/log/init",
}


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass  # AMap request URLs contain credentials.

    def reply(self, content, content_type):
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(content)

    def do_GET(self):
        target = urlsplit(self.path)
        if target.path in AMAP_ROUTES:
            return self.amap_request(AMAP_ROUTES[target.path], target.query)
        if target.path in ("/", "/index.html"):
            filename = ROOT / "index.html"
        elif re.fullmatch(r"/public/[A-Za-z0-9_-]+\.(?:js|css)", target.path):
            filename = ROOT / target.path.lstrip("/")
        else:
            return self.send_error(404)
        if not filename.is_file():
            return self.send_error(404)
        content = filename.read_bytes()
        if target.path == "/public/config.js" and self.server.amap_secret:
            content += b'\nwindow.mapConfig.amapServiceHost = location.origin + "/_AMapService";\n'
        self.reply(content, (mimetypes.guess_type(filename)[0] or "text/plain") + "; charset=utf-8")

    def amap_request(self, upstream_path, query):
        if not self.server.amap_secret:
            return self.send_error(503)
        origin = "http://" + self.headers.get("Host", "")
        caller = urlsplit(self.headers.get("Referer", ""))
        # Some SDK script requests suppress Referer but Chrome still sends Fetch Metadata.
        same_origin = (f"{caller.scheme}://{caller.netloc}" == origin or
                       self.headers.get("Sec-Fetch-Site") == "same-origin")
        if self.headers.get("Host") not in self.server.local_hosts or not same_origin:
            return self.send_error(403)
        params = dict(parse_qsl(query))
        if params.get("key") != self.server.amap_key:
            return self.send_error(403)
        params["jscode"] = self.server.amap_secret
        req = Request("https://restapi.amap.com" + upstream_path + "?" + urlencode(params),
                      headers={"Referer": origin + "/"})
        try:
            with build_opener(NoRedirect).open(req, timeout=12) as response:
                self.reply(response.read(), response.headers.get("Content-Type", "application/json"))
        except (URLError, TimeoutError):
            self.send_error(502)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--amap", action="store_true", help="prompt for the AMap security code")
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    secret = os.environ.get("AMAP_SECURITY_JS_CODE") or (getpass("高德安全密钥（输入隐藏）：") if args.amap else "")
    key = re.search(r'amapJsKey:\s*"([^"]*)"', (ROOT / "public/config.js").read_text()).group(1)
    with ThreadingHTTPServer(("127.0.0.1", args.port), Handler) as server:
        server.amap_secret, server.amap_key = secret, key
        server.local_hosts = {f"{host}:{server.server_port}" for host in ("localhost", "127.0.0.1")}
        print(f"http://127.0.0.1:{server.server_port}", flush=True)
        server.serve_forever()
