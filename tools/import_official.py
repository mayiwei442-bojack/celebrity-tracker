"""Build the public catalog from the repository's CommonJS data snapshot, without executing it."""
import hashlib
import json
from pathlib import Path
import re
from urllib.parse import urlsplit, urlunsplit

ROOT = Path(__file__).resolve().parents[1]

# WGS84 city centers. No venue or individual is positioned using these coordinates.
PLACES = {
    "拉斯维加斯": ("las-vegas", -115.14, 36.17), "圣保罗": ("sao-paulo", -46.63, -23.55),
    "黄金海岸": ("gold-coast", 153.41, -28.02), "伦敦": ("london", -.128, 51.507),
    "上海": ("sh", 121.47, 31.23), "洛杉矶": ("la", -118.24, 34.05),
    "奥兰多地区": ("orlando", -81.38, 28.54), "高阳": ("goyang", 126.83, 37.66),
    "大阪": ("osaka", 135.50, 34.69), "首尔": ("se", 126.98, 37.57),
    "高雄": ("kaohsiung", 120.30, 22.63), "北京": ("beijing", 116.41, 39.90),
    "深圳": ("shenzhen", 114.06, 22.54), "台北": ("taipei", 121.56, 25.04),
    "香港": ("hong-kong", 114.17, 22.32), "曼谷": ("bangkok", 100.50, 13.75),
    "新加坡": ("sg", 103.82, 1.35), "东京": ("ty", 139.69, 35.68),
    "名古屋": ("nagoya", 136.91, 35.18), "帕赛": ("pasay", 121.00, 14.54),
    "扬州": ("yangzhou", 119.42, 32.39), "澳门": ("macau", 113.54, 22.20),
}
GROUPS = set("IVE|TREASURE|Stray Kids|NMIXX|ENHYPEN|CORTIS|奔赴少年CIIU|&TEAM|NCT 127|ILLIT|BOYNEXTDOOR|RESCENE|RIIZE|ATEEZ|Hearts2Hearts|SHINee|BTS|TWS|NCT WISH|aespa|TOMORROW X TOGETHER|MEOVV|BABYMONSTER|ZEROBASEONE|A2O MAY".split("|"))
STATUS = {"已结束":"completed", "即将举行":"scheduled", "期间内":"ongoing", "在播":"ongoing", "当日场次":"scheduled"}
# These pairs refer to the same non-localized event across the original and supplemental posts.
SAME_EVENT = {
    "《今天是太阳雨》放晴局": "《今天是太阳雨》开播直播",
    "《疾风劲草》开播": "《疾风劲草》在播",
    "《此刻的生活》开播": "《此刻的生活》在播",
    "《此刻的生活》大结局点映": "《此刻的生活》点映预告",
}

def uid(kind, *parts):
    key = json.dumps(parts, ensure_ascii=False).encode()
    return kind + "_" + hashlib.sha256(key).hexdigest()[:20]

def source_url(url):
    parts = urlsplit(url)
    if parts.scheme not in ("http","https") or not parts.hostname:
        raise ValueError("无效来源地址")
    if parts.hostname == "www.iesdouyin.com":
        return urlunsplit((parts.scheme,parts.netloc,parts.path,"",""))
    return url

def activity_key(item):
    return tuple(item[field] for field in ("title", "city", "local_date", "local_time"))


def cover_index():
    # Read the JSON literal in the repository's browser/CommonJS wrapper as data.
    text = (ROOT/"official-activities.with-covers.js").read_text(encoding="utf-8")
    data, _ = json.JSONDecoder().raw_decode(text.split("const data=", 1)[1].lstrip())
    manifest = json.loads((ROOT/"活动封面/covers.map.json").read_text(encoding="utf-8"))
    allowed = {"活动封面/" + entry["file"] for entry in manifest["covers"]}
    result = {}
    for record in data["records"]:
        for item in record["activities"]:
            cover = item.get("cover")
            if not cover:
                continue
            if cover not in allowed or not (ROOT/cover).is_file():
                raise ValueError(f"未知封面：{cover}")
            key = activity_key(item)
            if result.setdefault(key, cover) != cover:
                raise ValueError(f"活动封面冲突：{key}")
    return result


def build_previews(paths):
    from base64 import b64encode
    from io import BytesIO
    from PIL import Image, ImageOps

    previews = {}
    for path in sorted(set(paths)):
        with Image.open(ROOT/path) as original:
            poster = ImageOps.exif_transpose(original).convert("RGB")
            poster.thumbnail((600, 720), Image.Resampling.LANCZOS)
            buffer = BytesIO()
            poster.save(buffer, format="WEBP", quality=78)
            previews[path] = "data:image/webp;base64," + b64encode(buffer.getvalue()).decode("ascii")
    target = ROOT/"public/covers.js"
    target.write_text("window.activityCoverPreviews = " +
                      json.dumps(previews, ensure_ascii=False) + ";\n", encoding="utf-8")


def compile_catalog(text):
    covers = cover_index()
    header, data = text.split("module.exports = ", 1)
    records = json.loads(data.strip().removesuffix(";"))["records"]
    spans = {title:(start,end) for title,start,end in re.findall(
        r"^// (.+?) · (\d{4}-\d\d-\d\d) 至 (\d{4}-\d\d-\d\d)$",header,re.M)}
    cities, venues, subjects, events, sources = {}, {}, {}, {}, {}
    for record in records:
        if not record["activities"]:
            continue
        url = source_url(record["source_url"])
        rid = uid("src",url)
        sources[rid] = dict(id=rid,source_name=record["source_name"],source_url=url)
        for item in record["activities"]:
            city_id = venue_id = None
            if item["city"]:
                city_id,lon,lat = PLACES[item["city"]]
                cities[city_id] = dict(id=city_id,name=item["city"],country=item["country"],
                                       time_zone=item["time_zone"],coordinates=[lon,lat])
            if item["venue_name"]:
                venue_id = uid("venue",city_id,item["venue_name"])
                venues[venue_id] = dict(id=venue_id,city_id=city_id,name=item["venue_name"])
            title = SAME_EVENT.get(item["title"],item["title"])
            # Repeated tour stops on separate dates are distinct performances.
            date_key = None if title == "《玉簟秋》收官礼" else item["local_date"]
            eid = uid("evt",city_id,item["country"],title,date_key,item["local_time"],venue_id)
            end = spans.get(title,(None,None))[1]
            event = events.setdefault(eid,dict(id=eid,title=title,city_id=city_id,venue_id=venue_id,
                country=item["country"],time_zone=item["time_zone"],type=item["type"],
                schedule=dict(local_date=item["local_date"],local_time=item["local_time"],end_date=end),
                status=STATUS[item["status"]],subject_ids=[],source_record_ids=[],summary=record["body"]))
            cover = covers.get(activity_key(item))
            if cover and event.setdefault("cover", cover) != cover:
                raise ValueError(f"合并活动的封面冲突：{title}")
            if rid not in event["source_record_ids"]:
                event["source_record_ids"].append(rid)
            for name in item["participants"] + item["works"]:
                kind = "work" if name in item["works"] else "group" if name in GROUPS else "person"
                sid = uid("sub",kind,name)
                subjects[sid] = dict(id=sid,name=name,type=kind,aliases=[])
                if sid not in event["subject_ids"]:
                    event["subject_ids"].append(sid)
    return dict(demo=False, subjects=list(subjects.values()), cities=list(cities.values()),
                venues=list(venues.values()), events=list(events.values()), records=list(sources.values()))

if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--build-previews", action="store_true", help="使用 Pillow 重新生成封面预览")
    args = parser.parse_args()
    catalog = compile_catalog((ROOT/"merged-official-activities.js").read_text(encoding="utf-8"))
    if args.build_previews:
        build_previews(e["cover"] for e in catalog["events"] if e.get("cover"))
    output = ROOT/"public/data.js"
    output.write_text("// Generated by tools/import_official.py\nwindow.publicCatalog = " +
                      json.dumps(catalog,ensure_ascii=False,indent=2) + ";\n",encoding="utf-8")
    print(len(catalog["events"]), "events,", len(catalog["cities"]), "cities")
