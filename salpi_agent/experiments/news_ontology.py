"""① 뉴스 키워드 · ② 관계도(주산지 날씨 · 대체 품목)를 넣으면 '정답 80% · 정반대 10%'를 지키며 더 많이 말할 수 있나 (11/30).

실행 (salpi_agent 폴더에서): python -m experiments.news_ontology → experiments/results/news_ontology.json
자료: data/raw/1130_news_ontology (ontology.json · news_titles.csv · region_weather.csv, 받는 법은 그 폴더 fetch.py)
판정 (plan/forecast/1130_selective_gate.md 기준):
- 임계값은 검증 1년에서 80/10 을 지키는 가장 낮은 값 → 시험 1년 채점. **같은 80/10에서 커버리지(말한 비율)가 늘면 도움**
- 전부 채점 정답 · 정반대 · 평균 오차도 같이, 지금 모델과 차이는 McNemar(같은 시험 줄 짝 비교) p 값
- 요인별 영향력 = 그 묶음을 뺐을 때(모두 넣은 모델 기준) 커버리지 · 정반대가 얼마나 나빠지나 + 나무 중요도
- ① 뉴스는 최근 12개월만 받음 (NEWS_FROM~) = 시험 1년뿐 → 학습 요인으로 못 씀. 대신 학습 없는 규칙으로 시험 1년에서 확인:
  (가) 뉴스 논조만으로 방향 맞히기 (나) '뉴스 거부' = 모델이 말한 방향과 최근 7일 뉴스 논조가 반대면 말을 거둠
  shortcut: 뉴스가 시험 1년뿐이라 규칙만 시험함, 5년 치를 받으면 news 요인을 groups 에 다시 넣어 학습할 것
미래 엿보기 막기: 뉴스는 기준일(한국 날짜)까지 나온 기사만, 날씨는 기준일까지, 대체 품목 값은 기준일까지
"""
import csv
import json
import math
from bisect import bisect_left, bisect_right
from collections import defaultdict
from datetime import date, timedelta
from math import erfc, sqrt
from pathlib import Path

import numpy as np

from experiments.score_methods import _cls, set_masks
from experiments.selective_gate import choose, gate
from price import forecast_model as FM
from price import learner as L
from price import seoul_history as SH

NEWS_FROM = date(2025, 12, 1)
RAW = Path(__file__).resolve().parents[2] / "data" / "raw" / "1130_news_ontology"
OUT = Path(__file__).resolve().parent / "results" / "news_ontology.json"
ONTO = json.loads((RAW / "ontology.json").read_text(encoding="utf-8"))
NEW = {"news": ["news_n7", "news_net7", "news_surge"],
       "region_wx": ["rwx_rain7", "rwx_hot7", "rwx_cold7", "rwx_rain28"],
       "subs": ["sub_chg7"]}


# ---------------------------------------------------------------- 자료 → 날짜별 값
def tone(title):
    """+1 = 값 오를 신호(공급 줄어듦 · 급등), −1 = 내릴 신호, 0 = 둘 다 없거나 둘 다."""
    up = any(k in title for k in ONTO["news_up"])
    down = any(k in title for k in ONTO["news_down"])
    return int(up) - int(down)


assert tone("폭염에 배추값 급등") == 1 and tone("양파 풍작에 값 폭락") == -1 and tone("배추 출하 시작") == 0


def load_news():
    """{품목: (정렬된 날짜들, 같은 순서 tone)}."""
    by = defaultdict(list)
    with (RAW / "news_titles.csv").open(encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r["date"] >= NEWS_FROM.isoformat():
                by[r["item"]].append((date.fromisoformat(r["date"]), tone(r["title"])))
    return {k: ([d for d, _ in sorted(v)], [t for _, t in sorted(v)]) for k, v in by.items()}


def load_region_wx():
    """{지점: {날짜: (비, 최저, 최고)}}."""
    num = lambda v: float(v) if v not in ("", None, "None") else None
    out = defaultdict(dict)
    with (RAW / "region_weather.csv").open(encoding="utf-8") as f:
        for r in csv.DictReader(f):
            out[r["stn"]][date.fromisoformat(r["date"])] = (num(r["rain_mm"]) or 0.0, num(r["min_temp"]), num(r["max_temp"]))
    return out


def news_feats(nw, asof):
    if nw is None:
        return 0.0, 0.0, 0.0
    days, tones = nw
    i, j7, j28 = bisect_right(days, asof), bisect_left(days, asof - timedelta(6)), bisect_left(days, asof - timedelta(27))
    n7, n28 = i - j7, i - j28
    return float(n7), sum(tones[j7:i]) / (n7 + 1), n7 / (n28 / 4 + 1)


def wx_feats(wx, stns, asof):
    vals = []
    for s in stns:
        w7 = [wx[s][d] for d in (asof - timedelta(k) for k in range(7)) if d in wx.get(s, {})]
        w28 = [wx[s][d] for d in (asof - timedelta(k) for k in range(28)) if d in wx.get(s, {})]
        if len(w7) >= 5:
            vals.append((sum(x[0] for x in w7), sum(1 for x in w7 if (x[2] or 0) >= 33),
                         sum(1 for x in w7 if x[1] is not None and x[1] <= -3), sum(x[0] for x in w28)))
    return tuple(float(np.mean(c)) for c in zip(*vals)) if vals else (math.nan,) * 4


def chg7(series_by, name, asof):
    s = series_by.get(name)
    if not s:
        return math.nan
    days, prices = s
    i = bisect_right(days, asof) - 1
    j = bisect_right(days, asof - timedelta(7)) - 1
    return (prices[i] / prices[j] - 1) * 100 if i >= 0 and j >= 0 and i != j and days[i] > asof - timedelta(4) else math.nan


def add_features(D, series, news, wx):
    """D.cols 에 새 요인 칸 (서울 학습 줄은 빈 값)."""
    sb = {n: ([p[0] for p in s], [p[1] for p in s]) for n, s in series.items()}
    cols = {k: np.full(len(D.y), math.nan) for ks in NEW.values() for k in ks}
    for n, (asof, i) in enumerate(zip(D.asof, D.item)):
        name = D.names[i]
        o = ONTO["items"].get(name, {})
        cols["news_n7"][n], cols["news_net7"][n], cols["news_surge"][n] = news_feats(news.get(name), asof)
        (cols["rwx_rain7"][n], cols["rwx_hot7"][n], cols["rwx_cold7"][n], cols["rwx_rain28"][n]) = wx_feats(wx, o.get("stations", []), asof)
        subs = [c for c in (chg7(sb, s, asof) for s in o.get("subs", [])) if not math.isnan(c)]
        cols["sub_chg7"][n] = float(np.mean(subs)) if subs else math.nan
    D.cols.update(cols)
    for k in cols:
        D.ex_cols[k] = np.full(len(D.ex_y), math.nan)


# ---------------------------------------------------------------- 채점
def fit_predict(D, cfg):
    X = D.X(cfg["features"])
    probe = L._gbdt(cfg).fit(*D.train(D.fit, cfg), X[D.val], D.y[D.val])
    m = L._gbdt(cfg, max(probe.best_iteration, 20)).fit(*D.train(D.pre, cfg))
    imp = m.importance(len(cfg["features"]))
    imp = {f: round(float(v / (imp.sum() or 1) * 100), 1) for f, v in zip(cfg["features"], imp)}
    return probe.predict(X[D.val]), m.predict(X[D.test]), imp


def mcnemar(ok_a, ok_b):
    b, c = int((ok_a & ~ok_b).sum()), int((~ok_a & ok_b).sum())
    return round(erfc(sqrt((abs(b - c) - 1) ** 2 / (b + c) / 2)), 4) if b + c else 1.0


assert mcnemar(np.array([True] * 10), np.array([True] * 10)) == 1.0


def variant(D, cfg, extra, base_ok=None):
    c = {**cfg, "features": cfg["features"] + extra}
    vp, tp, imp = fit_predict(D, c)
    yv, yt = D.y[D.val], D.y[D.test]
    p, a = _cls(tp, 2), _cls(yt, 2)
    ok = p == a
    cut = choose([gate(vp, yv, x / 2) for x in range(41)], 80, 10)
    r = {"all_hit_pct": round(float(ok.mean() * 100), 1),
         "all_opposite_pct": round(float(((p != 0) & (p == -a)).mean() * 100), 2),
         "mae_pp": round(float(np.abs(tp - yt).mean()), 2),
         "gate_80_10": {"cut": cut, "test": gate(tp, yt, cut) if cut is not None else None},
         "importance_new": {k: imp[k] for k in extra}}
    if base_ok is not None:
        r["mcnemar_p_vs_base"] = mcnemar(base_ok, ok)
    return r, ok, tp, cut


def news_check(D, news, tp, cut):
    """시험 1년, 학습 없는 규칙: (가) 뉴스 논조 = 방향 (나) 뉴스 거부."""
    yt, a = D.y[D.test], _cls(D.y[D.test], 2)
    asof, item = D.asof[D.test], D.item[D.test]
    nf = np.array([news_feats(news.get(D.names[i]), d) for d, i in zip(asof, item)])
    has = (asof >= NEWS_FROM)
    sig = np.sign(nf[:, 1]) * has
    said = sig != 0
    out = {"rows_with_tone_pct": round(float(said.mean() * 100), 1),
           "tone_only": {"n": int(said.sum()), "hit_pct": round(float((sig[said] == a[said]).mean() * 100), 1) if said.any() else None,
                         "opposite_pct": round(float((sig[said] == -a[said]).mean() * 100), 1) if said.any() else None}}
    if cut is not None:
        say = np.abs(tp) >= max(cut, 2)
        veto = say & (sig == -np.sign(tp))
        out["gate"] = gate(tp, yt, cut)
        out["gate_with_veto"] = gate(np.where(veto, 0.0, tp), yt, cut)
        out["vetoed_n"] = int(veto.sum())
        out["vetoed_were_opposite_pct"] = round(float((_cls(tp[veto], 2) == -a[veto]).mean() * 100), 1) if veto.any() else None
    return out


def main():
    series, weather, _ = L.load_data(False)
    news, wx = load_news(), load_region_wx()
    print(f"뉴스 {sum(len(v[0]) for v in news.values()):,}건 · 주산지 날씨 {len(wx)}곳")
    allx = NEW["news"] + NEW["region_wx"] + NEW["subs"]
    allx = NEW["region_wx"] + NEW["subs"]   # ① 뉴스는 학습에 안 넣음 (위 shortcut)
    groups = {"지금 모델": [], "+② 주산지 날씨": NEW["region_wx"], "+② 대체 품목": NEW["subs"], "+② 모두": allx}
    for g in ("region_wx", "subs"):   # 영향력: 모두에서 하나씩 빼기
        groups[f"모두 − {g}"] = [k for k in allx if k not in NEW[g]]
    res = {}
    for kind in FM.KINDS:
        cfg = (L.load_json(f"forecast/{FM.KINDS[kind]}.json", None) or {}).get("config") or L.DEFAULT_CONFIG
        names, rows = L.build_rows(series, weather, kind)
        D = L.Data(names, rows, SH.rows(names) if kind == "야채" else ())
        add_features(D, series, news, wx)
        set_masks(D, 7)
        print(f"\n===== {kind} (검증 {int(D.val.sum())} · 시험 {int(D.test.sum())}건) =====", flush=True)
        res[kind], base_ok = {}, None
        for label, extra in groups.items():
            r, ok, tp, cut = variant(D, cfg, extra, base_ok)
            if label in ("지금 모델", "+② 모두"):
                r["news_rule"] = news_check(D, news, tp, cut)
                print(f"    ① 뉴스 규칙: {json.dumps(r['news_rule'], ensure_ascii=False)}", flush=True)
            base_ok = ok if base_ok is None else base_ok
            res[kind][label] = r
            g = r["gate_80_10"]["test"] or {}
            print(f"  {label:<14} 전부: 정답 {r['all_hit_pct']}% 정반대 {r['all_opposite_pct']}% 오차 {r['mae_pp']}"
                  f" | 80/10 임계값 {r['gate_80_10']['cut']} → 커버리지 {g.get('coverage_pct')}% 정답 {g.get('hit_pct')}% 정반대 {g.get('opposite_pct')}%"
                  f" | p {r.get('mcnemar_p_vs_base', '-')} | 중요도 {r['importance_new']}", flush=True)
    OUT.write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"\n→ {OUT}")


if __name__ == "__main__":
    main()
