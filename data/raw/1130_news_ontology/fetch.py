"""관계도(ontology.json) 자료 받기: ① 품목 뉴스 제목 (구글 뉴스 RSS, 키 없음) ② 주산지 날씨 (기상청 ASOS 일자료).

실행 (저장소 맨 위 폴더에서):  python data/raw/1130_news_ontology/fetch.py [news|weather] [개월]   (둘 다면 인자 없이, 개월 = 뉴스를 최근 몇 달만)
중간에 멈추면 다시 실행 → 받은 달 · 지점은 건너뜀
결과: 이 폴더에 news_titles.csv (날짜(한국) · 품목 · 제목 · 언론사) · region_weather.csv (날짜 · 지점 · 비 · 최저 · 최고)

뉴스: 품목마다 한 달씩 "검색어 (가격 OR 작황 OR 출하 OR 시세)". 한 번에 최대 100건이라 100건이면 보름씩 다시 받음.
shortcut: 구글 뉴스 RSS 는 공식 API 가 아니라 건수가 들쭉날쭉함 → 네이버 뉴스 API · BigKinds · Apify 키가 생기면 바꿀 것
"""
import csv
import json
import os
import sys
import time
import xml.etree.ElementTree as ET
from datetime import date, timedelta
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
ENV = HERE.parents[2] / ".env"
ONTO = json.loads((HERE / "ontology.json").read_text(encoding="utf-8"))
START, END = date(2021, 1, 1), date(2026, 11, 29)
NEWS, NEWS_DONE = HERE / "news_titles.csv", HERE / "news_done.txt"
WX = HERE / "region_weather.csv"


def env(name):
    if os.getenv(name):
        return os.getenv(name).strip()
    for line in ENV.read_text(encoding="utf-8").splitlines():
        if line.startswith(name + "="):
            return line.split("=", 1)[1].strip()
    sys.exit(f".env 에 {name} 이 없음")


def get(url, tries=4):
    for k in range(tries):
        try:
            return urlopen(Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=30).read()
        except Exception as e:
            print(f"  ! {e} → {5 * (k + 1)}초 뒤 다시")
            time.sleep(5 * (k + 1))
    raise RuntimeError(url)


# ---------------------------------------------------------------- ① 뉴스
def news_window(item, q, a, b):
    """a ~ b(포함) 기간 기사. pubDate(GMT) → 한국 날짜."""
    full = f"({q}) (가격 OR 작황 OR 출하 OR 시세) after:{a - timedelta(1)} before:{b + timedelta(1)}"
    root = ET.fromstring(get(f"https://news.google.com/rss/search?q={quote(full)}&hl=ko&gl=KR&ceid=KR:ko"))
    out = []
    for it in root.iter("item"):
        d = (parsedate_to_datetime(it.findtext("pubDate")) + timedelta(hours=9)).date()
        if a <= d <= b:
            out.append([d.isoformat(), item, it.findtext("title") or "", it.findtext("source") or ""])
    time.sleep(0.8)
    return out


def months(start=START):
    d = start
    while d <= END:
        nxt = date(d.year + d.month // 12, d.month % 12 + 1, 1)
        yield d, min(nxt - timedelta(1), END)
        d = nxt


def fetch_news(start=START):
    done = set(NEWS_DONE.read_text(encoding="utf-8").split()) if NEWS_DONE.exists() else set()
    new = not NEWS.exists()
    with NEWS.open("a", newline="", encoding="utf-8") as f, NEWS_DONE.open("a", encoding="utf-8") as fd:
        w = csv.writer(f)
        if new:
            w.writerow(["date", "item", "title", "source"])
        for item, o in ONTO["items"].items():
            for a, b in months(start):
                key = f"{item}|{a:%Y-%m}"
                if key in done:
                    continue
                rows = news_window(item, o["query"], a, b)
                if len(rows) >= 95:   # 100건에 막힘 → 보름씩
                    mid = a + timedelta(14)
                    rows = news_window(item, o["query"], a, mid) + news_window(item, o["query"], mid + timedelta(1), b)
                rows = list({(r[0], r[2]): r for r in rows}.values())
                w.writerows(rows)
                f.flush()
                fd.write(key + "\n")
                fd.flush()
                print(f"{key} {len(rows)}건", flush=True)


# ---------------------------------------------------------------- ② 주산지 날씨
def fetch_weather():
    have = set()
    if WX.exists():
        with WX.open(encoding="utf-8") as f:
            have = {(r["stn"], r["date"][:4]) for r in csv.DictReader(f)}
    new = not WX.exists()
    key, url = env("KMA_ASOS_API_KEY"), "https://apis.data.go.kr/1360000/AsosDalyInfoService/getWthrDataList"
    with WX.open("a", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        if new:
            w.writerow(["date", "stn", "rain_mm", "min_temp", "max_temp"])
        for stn in ONTO["stations"]:
            for y in range(START.year, END.year + 1):
                if (stn, str(y)) in have:
                    continue
                a, b = date(y, 1, 1), min(date(y, 12, 31), END)
                q = urlencode({"serviceKey": key, "dataType": "JSON", "dataCd": "ASOS", "dateCd": "DAY", "pageNo": 1,
                               "numOfRows": 400, "startDt": f"{a:%Y%m%d}", "endDt": f"{b:%Y%m%d}", "stnIds": stn})
                res = json.loads(get(f"{url}?{q}"))["response"]
                if "body" not in res:   # 없는 지점 · 기간 → 건너뜀 (나머지 지점으로 평균)
                    print(f"  ! {stn} {y}: {res['header']}")
                    continue
                body = res["body"]
                items = body["items"]["item"] if body.get("items") else []
                w.writerows([[r["tm"], stn, r.get("sumRn") or 0, r.get("minTa"), r.get("maxTa")] for r in items])
                f.flush()
                print(f"{ONTO['stations'][stn]}({stn}) {y}: {len(items)}일", flush=True)


if __name__ == "__main__":
    what = [a for a in sys.argv[1:] if not a.isdigit()] or ["weather", "news"]
    n = next((int(a) for a in sys.argv[1:] if a.isdigit()), None)
    if "weather" in what:
        fetch_weather()
    if "news" in what:
        k = END.year * 12 + END.month - 1 - (n - 1 if n else 0)   # 최근 n개월의 첫 달
        fetch_news(date(k // 12, k % 12 + 1, 1) if n else START)
