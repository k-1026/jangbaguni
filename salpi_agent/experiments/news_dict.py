"""뉴스 키워드 사전 만들기 (11/30) — 모은 기사 제목 → 낱말 가중치 · 분류 · 검색 낱말 → data/raw/1130_news_keywords/keyword_dict.json

실행 (salpi_agent 폴더에서): python -m experiments.news_dict [--until 2024-11-01]
- 낱말 가중치 = 그 낱말이 든 기사가 나온 날 기준, 그 품목 '다음 주 평균 ÷ 이번 주 평균 − 1'(%)의 평균을 0 쪽으로 줄인 값
  (건수가 적으면 우연이 커서: 합 ÷ (건수 + 20)). 15건 넘게 나온 낱말만
- **--until 이전 기사만** 씀 (기본 2024-11-01 = 검증 · 시험 1년보다 앞) → 시험 답을 보지 않은 사전
- 분류: 씨앗 낱말(sources/news_keywords.SEED)로 시작하는 낱말 + 가중치가 크고(±1.5%p) 건수 많은 낱말을 오름 · 내림에 더함
- 검색 낱말: 오름 · 내림 · 재해에서 기사 수가 많은 낱말 → 모으기 검색어를 넓힘
"""
import argparse
import json
import sys
from bisect import bisect_right
from collections import defaultdict
from datetime import date

from price import forecast_model as FM
from price import learner as L
from sources import news_keywords as NK

SHRINK, MIN_N, STRONG = 20, 15, 1.5


def articles():
    seen, out = set(), []
    for line in open(NK.DIR / "news.jsonl", encoding="utf-8"):
        r = json.loads(line)
        if (r["item"], r["title"]) not in seen:
            seen.add((r["item"], r["title"]))
            out.append(r)
    return out


def build(arts, series, until):
    by_item = {n: ([p[0] for p in s], [p[1] for p in s]) for n, s in series.items()}
    acc = defaultdict(lambda: [0.0, 0])
    used = 0
    for a in arts:
        d = date.fromisoformat(a["date"])
        if d >= until or a["item"] not in by_item:
            continue
        days, prices = by_item[a["item"]]
        i = bisect_right(days, d) - 1
        y = FM.week_change(days, prices, i) if i >= 30 else None
        if y is None:
            continue
        used += 1
        for t in NK.tokens(a["title"], a["item"]):
            acc[t][0] += y
            acc[t][1] += 1
    weights = {t: round(s / (n + SHRINK), 2) for t, (s, n) in acc.items() if n >= MIN_N}
    counts = {t: n for t, (s, n) in acc.items() if n >= MIN_N}
    cats = {}
    for c, seeds in NK.SEED.items():
        cats[c] = sorted({t for t in acc if any(t.startswith(s) for s in seeds)})
    cats["오름"] = sorted(set(cats["오름"]) | {t for t, w in weights.items() if w >= STRONG})
    cats["내림"] = sorted(set(cats["내림"]) | {t for t, w in weights.items() if w <= -STRONG})
    search = {c: [t for t in sorted(cats[c], key=lambda t: -counts.get(t, 0))[:6] if counts.get(t, 0) >= MIN_N]
              for c in ("오름", "내림", "재해")}
    return {"built_until": until.isoformat(), "articles_used": used, "shrink": SHRINK, "min_n": MIN_N,
            "weights": dict(sorted(weights.items(), key=lambda kv: -abs(kv[1]))), "counts": counts,
            "categories": cats, "search_terms": search}


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--until", default="2024-11-01")
    args = ap.parse_args()
    series, _, _ = L.load_data(False)
    kd = build(articles(), series, date.fromisoformat(args.until))
    NK.DICT_PATH.write_text(json.dumps(kd, ensure_ascii=False, indent=1), encoding="utf-8")
    top = list(kd["weights"].items())
    print(f"기사 {kd['articles_used']}건 · 낱말 {len(top)}개 (≤ {kd['built_until']})")
    print("오름 쪽 낱말:", [(t, w, kd["counts"][t]) for t, w in sorted(top, key=lambda x: -x[1])[:15]])
    print("내림 쪽 낱말:", [(t, w, kd["counts"][t]) for t, w in sorted(top, key=lambda x: x[1])[:15]])
    print("검색 낱말:", kd["search_terms"])
    print(f"→ {NK.DICT_PATH}")


if __name__ == "__main__":
    main()
