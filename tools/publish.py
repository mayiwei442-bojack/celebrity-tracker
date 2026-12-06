"""Build the browser catalog from a complete, editor-approved v2 snapshot."""
import argparse
import json
import math
import os
import tempfile
from datetime import date, time
from pathlib import Path
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError


def require(condition, message):
    if not condition:
        raise ValueError(message)


def text(value):
    require(isinstance(value, str) and value.strip(), "必填文字为空")
    return value.strip()


def safe_url(value):
    parts = urlsplit(text(value))
    require(parts.scheme in {"http", "https"} and parts.hostname, "来源或图片地址无效")
    return value


def coords(value):
    require(isinstance(value, list) and len(value) == 2, "坐标必须含经纬度")
    require(all(type(v) in {int, float} and math.isfinite(v) for v in value), "无效坐标")
    require(abs(value[0]) <= 180 and abs(value[1]) <= 90, "坐标超出范围")
    return value


def unique(rows):
    require(isinstance(rows, list), "数据表必须是数组")
    index = {}
    for row in rows:
        key = text(row["id"])
        require(key not in index, f"重复 ID {key}")
        index[key] = row
    return index


def references(ids, index):
    require(isinstance(ids, list) and ids, "缺少引用")
    for key in ids:
        require(key in index, f"未知引用 {key}")
    return list(dict.fromkeys(ids))


def boundary(raw):
    if not raw or not raw.get("geometry"):
        return None
    geometry = raw["geometry"]
    require(geometry["type"] in {"Polygon", "MultiPolygon"}, "无效边界类型")
    ringsets = geometry["coordinates"] if geometry["type"] == "MultiPolygon" else [geometry["coordinates"]]
    require(ringsets and all(ringsets), "城市边界为空")
    for rings in ringsets:
        for ring in rings:
            require(len(ring) >= 4 and ring[0] == ring[-1], "城市边界未闭合")
            for point in ring:
                coords(point)
    return {"geometry": {"type": geometry["type"], "coordinates": geometry["coordinates"]},
            "scope": text(raw["scope"]), "source_name": text(raw["source_name"]),
            "source_url": safe_url(raw["source_url"])}


def catalog(batch):
    require(batch["schema_version"] == 2, "仅支持 v2 完整快照")
    tables = {k: unique(batch[k]) for k in ("subjects", "cities", "venues", "events", "records")}
    out = {k: [] for k in tables}
    used_sources = set()
    records = tables["records"]
    for s in tables["subjects"].values():
        references(s["source_record_ids"], records)
        require(s["type"] in {"person", "work", "group"}, "无效主体类型")
        aliases = []
        for alias in s.get("aliases") or []:
            references(alias["source_record_ids"], records)
            aliases.append({"name": text(alias["name"])})
        out["subjects"].append(dict(id=s["id"], name=text(s["name"]), type=s["type"],
                                    aliases=aliases, disambiguation=s.get("disambiguation")))
    for c in tables["cities"].values():
        ZoneInfo(c["time_zone"])
        out["cities"].append(dict(id=c["id"], name=text(c["name"]), original_name=c.get("original_name"),
                                  country_code=text(c["country_code"]), time_zone=c["time_zone"],
                                  coordinates=coords(c["coordinates"]), boundary=boundary(c.get("boundary"))))
    for v in tables["venues"].values():
        references(v["source_record_ids"], records)
        require(v["city_id"] in tables["cities"], "场馆城市不存在")
        out["venues"].append(dict(id=v["id"], city_id=v["city_id"], name=text(v["name"])))
    for e in tables["events"].values():
        require(e["city_id"] in tables["cities"], "活动城市不存在")
        venue = e.get("venue_id")
        if venue is not None:
            require(tables["venues"].get(venue, {}).get("city_id") == e["city_id"], "场馆与城市不匹配")
        require(e["type"] in {"concert","premiere","screening","meetup","appearance","other_public"}, "活动类型无效")
        require(e["status"] in {"scheduled","completed","rescheduled","postponed","cancelled"}, "活动状态无效")
        day, hour = e["schedule"]["local_date"], e["schedule"].get("local_time")
        if day:
            require(date.fromisoformat(day).isoformat() == day, "日期格式无效")
        else:
            require(e["status"] in {"postponed","cancelled"} and not hour, "缺少活动日期")
        if hour:
            require(time.fromisoformat(hour).strftime("%H:%M") == hour, "时间格式无效")
        sources = references(e["source_record_ids"], records)
        used_sources.update(sources)
        pic = e.get("image") or {}
        image = None
        if pic.get("rights") and pic.get("url"):
            references([pic.get("source_record_id")], records)
            image = dict(url=safe_url(pic["url"]), rights=True)
        out["events"].append(dict(id=e["id"], title=text(e["title"]), city_id=e["city_id"], venue_id=venue,
                                  schedule=dict(local_date=day, local_time=hour), status=e["status"], type=e["type"],
                                  summary=text(e["summary"]), subject_ids=references(e["subject_ids"], tables["subjects"]),
                                  source_record_ids=sources, image=image))
    for key in sorted(used_sources):
        r = records[key]
        out["records"].append(dict(id=key, source_name=text(r["source_name"]), source_url=safe_url(r["source_url"])))
    return dict(demo=False, **out)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path)
    parser.add_argument("--output", type=Path, default=Path(__file__).resolve().parents[1] / "public/data.js")
    args = parser.parse_args()
    try:
        data = catalog(json.loads(args.snapshot.read_text(encoding="utf-8")))
        result = "window.publicCatalog = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n"
        with tempfile.NamedTemporaryFile("w", dir=args.output.parent, encoding="utf-8", delete=False) as handle:
            handle.write(result)
        os.replace(handle.name, args.output)
        print(f"已发布 {len(data['events'])} 场活动")
    except (ValueError, KeyError, TypeError, AttributeError, OSError, ZoneInfoNotFoundError) as exc:
        parser.exit(1, f"发布失败：{exc}\n")
