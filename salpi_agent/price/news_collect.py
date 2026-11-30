"""매일 뉴스 키워드 모으기 (11/30) — 매일 새벽 학습 전에 (daily-learn.yml), 실패해도 학습은 계속.

실행 (salpi_agent 폴더에서): python -m price.news_collect [--weeks 2] [--local]
- 품목마다 최근 N주를 기본 검색어 + 키워드 사전의 검색 낱말(오름 · 내림 · 재해)로 받음 (sources/news_keywords.py)
- 보관함 forecast/news_recent.json 에 합쳐 쌓음 (같은 품목 · 제목은 한 번, 최근 400일만) → 학습 · 실험이 읽음
- --local: 보관함 대신 data/raw/1130_news_keywords/news.jsonl 에 덧붙임 (내 컴퓨터에서 이어 모을 때)
"""
import argparse
import json
import sys
import time
from datetime import date, timedelta

from sources import data_sources as ds
from sources import news_keywords as NK

KEEP_DAYS = 400


def collect(weeks):
    kd = NK.load_dict()
    terms = [t for c in ("오름", "내림", "재해") for t in (kd or {}).get("search_terms", {}).get(c, [])]
    start = date.today() - timedelta(7 * weeks)
    rows = []
    for item in ds.ITEMS:
        rows += NK.fetch_window(item, start, 7 * weeks + 1)
        time.sleep(1.5)
        if terms:
            rows += NK.fetch_window(item, start, 7 * weeks + 1, terms)
            time.sleep(1.5)
    return rows, len(terms)


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--weeks", type=int, default=2)
    ap.add_argument("--local", action="store_true")
    args = ap.parse_args()
    rows, n_terms = collect(args.weeks)
    if args.local:
        with open(NK.DIR / "news.jsonl", "a", encoding="utf-8") as f:
            for r in rows:
                f.write(json.dumps(r, ensure_ascii=False) + "\n")
        print(f"기사 {len(rows)}건 (검색 낱말 {n_terms}개) → {NK.DIR / 'news.jsonl'}")
        return
    from price import learner as L
    old = L.load_json("forecast/news_recent.json", [])
    cut = (date.today() - timedelta(KEEP_DAYS)).isoformat()
    seen, merged = set(), []
    for r in old + rows:
        k = (r["item"], r["title"])
        if k not in seen and r["date"] >= cut:
            seen.add(k)
            merged.append(r)
    L.save_json("forecast/news_recent.json", merged)
    print(f"새로 받은 기사 {len(rows)}건 (검색 낱말 {n_terms}개) → 보관함 {len(merged)}건")


if __name__ == "__main__":
    main()
