#!/usr/bin/env python3
"""Refreshes content/news.json and content/releases.json for daffmedia.com.

News: headlines from the RSS feeds listed in content/sources.json (title, short
excerpt and a link back to the publisher; articles are never copied).
Releases: recent uploads from the YouTube channels listed in content/artists.json.
Runs on a schedule from .github/workflows/update-content.yml. Standard library only.
"""
import datetime as dt
import email.utils
import gzip
import html
import json
import pathlib
import re
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parent.parent
CONTENT = ROOT / "content"
NOW = dt.datetime.now(dt.timezone.utc)
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36"

NEWS_MAX_ITEMS = 80
NEWS_MAX_AGE_DAYS = 14
NEWS_PER_SOURCE = 15
RELEASE_MAX_ITEMS = 200
RELEASE_MAX_AGE_DAYS = 92

INCLUDE = re.compile(r"official|audio|video|visuali[sz]er|lyric|\bft\b|feat\.?|\bprod\b|remix|\bep\b|album", re.I)
EXCLUDE = re.compile(
    r"interview|vlog|behind the scenes|\bbts\b|live ?stream|reaction|trailer|teaser|episode|podcast|"
    r"freestyle session|press conference|documentary|recap|highlights|announcement|#shorts", re.I)


def load(name, default):
    path = CONTENT / name
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except ValueError:
        return default


def save(name, data):
    (CONTENT / name).write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")


def fetch(url, timeout=25):
    req = urllib.request.Request(url, headers={
        "User-Agent": UA,
        "Accept-Language": "en-US,en;q=0.8",
        "Cookie": "CONSENT=YES+1; SOCS=CAI",
    })
    with urllib.request.urlopen(req, timeout=timeout) as res:
        data = res.read()
    if data[:2] == b"\x1f\x8b":
        data = gzip.decompress(data)
    return data.lstrip(b"\xef\xbb\xbf \r\n\t")


def local(tag):
    return tag.rsplit("}", 1)[-1]


def child_text(node, name):
    for c in node:
        if local(c.tag) == name and c.text:
            return c.text.strip()
    return ""


def clean(text, limit=None):
    text = re.sub(r"<[^>]+>", " ", text or "")
    text = html.unescape(html.unescape(text))
    text = re.sub(r"\s+", " ", text).strip()
    text = re.sub(r"\s*(The post .* appeared first on .*|\[…\]|\[\.\.\.\]|Read more.*)$", "", text).strip()
    if limit and len(text) > limit:
        text = text[:limit].rsplit(" ", 1)[0].rstrip(",.;:") + "…"
    return text


def parse_date(text):
    text = (text or "").strip()
    if not text:
        return None
    try:
        d = email.utils.parsedate_to_datetime(text)
    except (TypeError, ValueError):
        try:
            d = dt.datetime.fromisoformat(text.replace("Z", "+00:00"))
        except ValueError:
            return None
    if d.tzinfo is None:
        d = d.replace(tzinfo=dt.timezone.utc)
    return d.astimezone(dt.timezone.utc)


def iso(d):
    return d.strftime("%Y-%m-%dT%H:%M:%SZ")


ENTERTAINMENT = re.compile(
    r"entertain|music|showbiz|celebrit|movie|film|gossip|arts|lifestyle|album|song|concert|artiste|musician", re.I)


def strip_cdata(text):
    return re.sub(r"<!\[CDATA\[(.*?)\]\]>", r"\1", text or "", flags=re.S)


def raw_items(xml_bytes):
    """Yields dicts for each feed item. Falls back to pattern matching when the feed is not valid XML."""
    try:
        root = ET.fromstring(xml_bytes)
    except ET.ParseError:
        text = xml_bytes.decode("utf-8", "replace")
        for block in re.findall(r"<item[\s>].*?</item>", text, flags=re.S | re.I):
            def grab(tag):
                m = re.search(r"<%s(?:\s[^>]*)?>(.*?)</%s>" % (tag, tag), block, flags=re.S | re.I)
                return strip_cdata(m.group(1)).strip() if m else ""
            yield {"title": grab("title"), "link": grab("link"), "date": grab("pubDate") or grab("dc:date"),
                   "desc": grab("description"),
                   "cats": [strip_cdata(c).strip() for c in re.findall(r"<category(?:\s[^>]*)?>(.*?)</category>", block, flags=re.S | re.I)]}
        return
    for node in root.iter():
        if local(node.tag) not in ("item", "entry"):
            continue
        link = child_text(node, "link")
        if not link:
            for c in node:
                if local(c.tag) == "link" and c.get("href"):
                    link = c.get("href")
                    break
        yield {"title": child_text(node, "title"), "link": link,
               "date": (child_text(node, "pubDate") or child_text(node, "published")
                        or child_text(node, "updated") or child_text(node, "date")),
               "desc": child_text(node, "description") or child_text(node, "summary"),
               "cats": [(c.text or c.get("term") or "").strip() for c in node if local(c.tag) == "category"]}


def parse_news(xml_bytes, source_name, only_entertainment=False):
    out = []
    for raw in raw_items(xml_bytes):
        title = clean(raw["title"])
        link = (raw["link"] or "").strip()
        when = parse_date(raw["date"])
        if not title or not re.match(r"https?://", link) or not when:
            continue
        if when > NOW + dt.timedelta(hours=2) or when < NOW - dt.timedelta(days=NEWS_MAX_AGE_DAYS):
            continue
        if only_entertainment and not (ENTERTAINMENT.search(link) or any(ENTERTAINMENT.search(c) for c in raw["cats"])):
            continue
        summary = clean(raw["desc"], 150)
        if summary.lower().startswith(title.lower()[:40]):
            summary = ""
        out.append({"date": iso(when), "title": title, "summary": summary,
                    "sourceName": source_name, "sourceUrl": link})
    out.sort(key=lambda x: x["date"], reverse=True)
    return out[:NEWS_PER_SOURCE]


def update_news(status):
    sources = load("sources.json", [])
    items, seen = [], set()
    for own in load("own-stories.json", []):
        items.append(own)
    for src in sources:
        entry = {"name": src["name"], "url": src["url"], "ok": False, "count": 0}
        try:
            found = parse_news(fetch(src["url"]), src["name"], bool(src.get("filter")))
            entry.update(ok=True, count=len(found))
            for it in found:
                key = re.sub(r"\W+", "", it["title"].lower())[:60]
                if key in seen or it["sourceUrl"] in seen:
                    continue
                seen.update((key, it["sourceUrl"]))
                items.append(it)
        except Exception as exc:  # one bad feed must not stop the others
            entry["error"] = f"{type(exc).__name__}: {exc}"[:200]
        status["feeds"].append(entry)
    items.sort(key=lambda x: str(x.get("date", "")), reverse=True)
    if any(f["ok"] for f in status["feeds"]) or not sources:
        save("news.json", {"updated": iso(NOW), "items": items[:NEWS_MAX_ITEMS]})


def resolve_channel(name, handle):
    """Finds an artist's channel: by handle when one is given and exists, otherwise by a YouTube channel search."""
    if handle:
        try:
            page = fetch("https://www.youtube.com/@" + handle).decode("utf-8", "replace")
            m = (re.search(r'"externalId":"(UC[\w-]{22})"', page)
                 or re.search(r'channel_id=(UC[\w-]{22})', page)
                 or re.search(r'youtube\.com/channel/(UC[\w-]{22})', page))
            if m:
                t = re.search(r'<meta property="og:title" content="([^"]*)"', page)
                return {"id": m.group(1), "title": html.unescape(t.group(1)) if t else "", "via": "handle"}
        except urllib.error.HTTPError:
            pass
    query = urllib.parse.quote_plus(name + " Ghana musician")
    page = fetch("https://www.youtube.com/results?search_query=" + query + "&sp=EgIQAg%253D%253D").decode("utf-8", "replace")
    m = re.search(r'"channelRenderer":\{"channelId":"(UC[\w-]{22})","title":\{"simpleText":"((?:[^"\\]|\\.)*)"', page)
    if not m:
        raise ValueError("channel not found by handle or search")
    return {"id": m.group(1), "title": json.loads('"' + m.group(2) + '"'), "via": "search"}


def release_type(title):
    t = title.lower()
    if "lyric" in t:
        return "Lyric video"
    if "visuali" in t:
        return "Visualizer"
    if "audio" in t:
        return "Audio"
    if "video" in t:
        return "Video"
    return "Release"


def parse_channel_feed(xml_bytes, artist, channel_id):
    root = ET.fromstring(xml_bytes)
    out = []
    for node in root.iter():
        if local(node.tag) != "entry":
            continue
        title = clean(child_text(node, "title"))
        vid = child_text(node, "videoId")
        when = parse_date(child_text(node, "published"))
        link = ""
        for c in node:
            if local(c.tag) == "link" and c.get("href"):
                link = c.get("href")
                break
        if not title or not vid or not when or "/shorts/" in link:
            continue
        if when < NOW - dt.timedelta(days=RELEASE_MAX_AGE_DAYS) or when > NOW + dt.timedelta(hours=2):
            continue
        if EXCLUDE.search(title):
            continue
        if not (INCLUDE.search(title) or " - " in title or " – " in title):
            continue
        out.append({
            "date": iso(when), "artist": artist, "title": title, "type": release_type(title),
            "link": "https://www.youtube.com/watch?v=" + vid,
            "cover": "https://i.ytimg.com/vi/" + vid + "/hqdefault.jpg",
            "channelUrl": "https://www.youtube.com/channel/" + channel_id,
        })
    return out


def update_releases(status):
    artists = load("artists.json", [])
    cache = load("channels.json", {})
    items, seen, any_ok = [], set(), False
    for art in artists:
        handle = (art.get("handle") or "").lstrip("@")
        key = art["name"]
        entry = {"name": art["name"], "handle": handle, "ok": False, "count": 0}
        try:
            if art.get("channelId"):
                cache[key] = {"id": art["channelId"], "title": art["name"], "via": "fixed"}
            elif key not in cache:
                cache[key] = resolve_channel(art["name"], handle)
            ch = cache[key]
            entry["channelTitle"] = ch.get("title", "")
            entry["via"] = ch.get("via", "")
            found = parse_channel_feed(
                fetch("https://www.youtube.com/feeds/videos.xml?channel_id=" + ch["id"]), art["name"], ch["id"])
            entry.update(ok=True, count=len(found))
            any_ok = True
            for it in found:
                if it["link"] not in seen:
                    seen.add(it["link"])
                    items.append(it)
        except Exception as exc:
            entry["error"] = f"{type(exc).__name__}: {exc}"[:200]
        status["channels"].append(entry)
    save("channels.json", cache)
    items.sort(key=lambda x: x["date"], reverse=True)
    if any_ok or not artists:
        save("releases.json", {"updated": iso(NOW), "items": items[:RELEASE_MAX_ITEMS]})


STATION_HANDLE = "dafftvgh"   # Daff's own YouTube channel, shown on the home page


def update_station(status):
    """Latest videos from the station's own YouTube channel. Resolved by handle only, never by search."""
    entry = {"handle": STATION_HANDLE, "ok": False, "count": 0}
    try:
        old = load("station.json", {})
        cid, title = old.get("channelId"), old.get("channelTitle", "")
        if not cid:
            page = fetch("https://www.youtube.com/@" + STATION_HANDLE).decode("utf-8", "replace")
            m = (re.search(r'"externalId":"(UC[\w-]{22})"', page)
                 or re.search(r'channel_id=(UC[\w-]{22})', page)
                 or re.search(r'youtube\.com/channel/(UC[\w-]{22})', page))
            if not m:
                raise ValueError("channel id not found on the handle page")
            cid = m.group(1)
            t = re.search(r'<meta property="og:title" content="([^"]*)"', page)
            title = html.unescape(t.group(1)) if t else ""
        root = ET.fromstring(fetch("https://www.youtube.com/feeds/videos.xml?channel_id=" + cid))
        videos = []
        for node in root.iter():
            if local(node.tag) != "entry":
                continue
            vid = child_text(node, "videoId")
            name = clean(child_text(node, "title"))
            when = parse_date(child_text(node, "published"))
            if vid and name and when:
                videos.append({"date": iso(when), "title": name,
                               "link": "https://www.youtube.com/watch?v=" + vid,
                               "cover": "https://i.ytimg.com/vi/" + vid + "/hqdefault.jpg"})
        videos.sort(key=lambda x: x["date"], reverse=True)
        save("station.json", {"channelId": cid, "channelTitle": title,
                              "channelUrl": "https://www.youtube.com/@" + STATION_HANDLE, "videos": videos[:6]})
        entry.update(ok=True, count=len(videos), channelTitle=title)
    except Exception as exc:
        entry["error"] = f"{type(exc).__name__}: {exc}"[:200]
    status["station"] = entry


def main():
    status = {"updated": iso(NOW), "feeds": [], "channels": []}
    # News and releases now live on the blog at daffmedia.com, which imports them itself.
    # This script only keeps the home page's "latest YouTube videos" row fresh.
    update_station(status)
    save("status.json", status)
    print(json.dumps(status, indent=1))


if __name__ == "__main__":
    main()
