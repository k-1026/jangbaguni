"""품목별 뉴스 제목 모으기 (구글 뉴스 RSS 키워드 검색, 무료 · 계정 없음) — 11/30.

실행 (저장소 맨 위 폴더에서): python data/raw/1130_news_keywords/fetch.py
- 품목마다 '"양파 가격" OR "양파값" OR "양파 작황" OR "양파 출하"' 처럼 따옴표 문구로 찾음 (사과 = 사죄, 배 = 선박 같은 다른 뜻을 줄이려고)
- 2021-01-04 부터 이번 주까지 4주씩 묻고, 한 번에 주는 최대 100건이 꽉 차면 그 4주를 1주씩 다시 물음 (요청 수를 줄여 막히지 않게)
- news.jsonl 에 {item, week(창 시작일), title, source, date} 한 줄씩, done.txt 에 받은 주(월요일) 기록 → 끊겨도 이어 받음
- 구글이 잠깐 막으면(429 등) 점점 길게 쉬었다가 같은 곳부터 다시
예측에 쓸 때는 기사 날짜(date)가 기준일 이전인 것만 씀 (미래 엿보기 금지)
"""
import json
import re
import sys
import time
import urllib.parse
from datetime import date, timedelta
from email.utils import parsedate_to_datetime
from html import unescape
from pathlib import Path

import requests

HERE = Path(__file__).resolve().parent
OUT = HERE / "news.jsonl"
DONE = HERE / "done.txt"
ITEMS = ['양파', '대파', '배추', '무', '양배추', '감자', '당근', '애호박', '오이', '청양고추', '깻잎', '상추', '시금치', '토마토', '가지',
         '사과', '배', '감귤', '포도', '단감', '바나나', '딸기', '수박', '참외', '키위', '레몬']
START = date(2021, 1, 4)
CAP = 100   # 구글 뉴스 RSS 한 번 최대 건수


def fetch(item, start, days):
    words = " OR ".join(f'"{item}{s}"' for s in (" 가격", "값", " 작황", " 출하"))
    q = f"{words} after:{start.isoformat()} before:{(start + timedelta(days)).isoformat()}"
    url = "https://news.google.com/rss/search?" + urllib.parse.urlencode({"q": q, "hl": "ko", "gl": "KR", "ceid": "KR:ko"})
    wait = 20
    while True:
        try:
            r = requests.get(url, timeout=30, headers={"User-Agent": "Mozilla/5.0"})
            if r.status_code == 200:
                break
            print(f"  {r.status_code} → {wait}초 쉼", flush=True)
        except requests.RequestException as e:
            print(f"  {type(e).__name__} → {wait}초 쉼", flush=True)
        time.sleep(wait)
        wait = min(wait * 2, 600)
    out = []
    for it in re.findall(r"<item>(.*?)</item>", r.text, re.S):
        t, d = re.search(r"<title>(.*?)</title>", it, re.S), re.search(r"<pubDate>(.*?)</pubDate>", it)
        s = re.search(r"<source[^>]*>(.*?)</source>", it, re.S)
        if t and d:
            out.append({"item": item, "week": start.isoformat(), "title": unescape(t.group(1)).strip(),
                        "source": unescape(s.group(1)).strip() if s else "", "date": parsedate_to_datetime(d.group(1)).date().isoformat()})
    return out


def main():
    done = set(DONE.read_text(encoding="utf-8").split()) if DONE.exists() else set()
    blocks = [START + timedelta(28 * k) for k in range((date.today() - START).days // 28 + 1)]
    todo = [(i, b) for b in reversed(blocks) for i in ITEMS
            if not all(f"{i}|{b + timedelta(7 * w)}" in done for w in range(4))]   # 최근부터 (시험 1년이 먼저 채워지게)
    print(f"받을 4주 묶음 {len(todo)}개", flush=True)
    with open(OUT, "a", encoding="utf-8") as f, open(DONE, "a", encoding="utf-8") as d:
        for k, (item, b) in enumerate(todo):
            rows = fetch(item, b, 28)
            if len(rows) >= CAP:   # 꽉 참 → 1주씩
                rows = []
                for w in range(4):
                    rows += fetch(item, b + timedelta(7 * w), 7)
                    time.sleep(1.5)
            for r in rows:
                f.write(json.dumps(r, ensure_ascii=False) + "\n")
            for w in range(4):
                d.write(f"{item}|{b + timedelta(7 * w)}\n")
            f.flush(); d.flush()
            if k % 50 == 0:
                print(f"{k}/{len(todo)} {b} {item} {len(rows)}건", flush=True)
            time.sleep(2.0)
    print("끝", flush=True)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
