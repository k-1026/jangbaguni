"""관계도 가중치: 품목 ← 요인(주산지 관측소 날씨 · 대체 품목 · 뉴스) 관계마다 영향 크기 · 방향을 계산 (11/30).

실행 (salpi_agent 폴더에서): python -m experiments.ontology_weights
→ experiments/results/ontology_weights.json · data/raw/1130_news_ontology/ontology_weighted.json (관계도 + 가중치)

모델: 지금 모델 요인 + 관계 요인 (관측소는 평균 내지 않고 칸마다 따로: 품목의 1 · 2 · 3번째 주산지, 1 · 2번째 대체 품목)
학습 = 시험 전 자료 (score_methods.set_masks 의 pre), 가중치 계산 = 학습 때 안 본 시험 1년 (품목마다)
관계마다 숫자 두 개
- 영향 크기 (섞어 보기): 그 품목 줄에서 그 요인 값만 섞으면 다음 주 예측 평균 오차가 몇 %p 커지나 (3번 평균). 0 이하 = 영향 없음
- 방향 · 세기: 그 요인을 평소(그 품목 가운데 값) → 많음(상위 10% 값, 그게 가운데와 같으면 가운데보다 큰 값들의 평균)으로 바꾸면 예측이 몇 %p 바뀌나 (+ = 값 오를 쪽)
- 믿을 만함: 시험 1년 앞 6개월 · 뒤 6개월에서 방향이 같고, 영향 크기가 0보다 큼
뉴스는 2024-12 부터만 있음 → 그전은 빈 값 (모델이 '모름'으로 따로 다룸)
"""
import json
import math
from datetime import timedelta
from pathlib import Path

import numpy as np

from experiments import news_ontology as N
from experiments.score_methods import set_masks
from price import forecast_model as FM
from price import learner as L
from price import seoul_history as SH

N.NEWS_FROM = N.date(2024, 12, 1)
OUT = Path(__file__).resolve().parent / "results" / "ontology_weights.json"
OUT_ONTO = N.RAW / "ontology_weighted.json"
WX_KEYS = {"rain7": "7일 비", "rain28": "28일 비", "hot7": "7일 폭염일", "cold7": "7일 한파일"}
NEWS_KEYS = {"news_n7": "7일 기사 수", "news_net7": "7일 논조", "news_surge": "기사 급증"}
SLOTS = [f"s{k}_{w}" for k in range(3) for w in WX_KEYS] + ["sub0_chg7", "sub1_chg7"] + list(NEWS_KEYS)
RNG = np.random.default_rng(0)


def add_edges(D, series, news, wx):
    sb = {n: ([p[0] for p in s], [p[1] for p in s]) for n, s in series.items()}
    cols = {k: np.full(len(D.y), math.nan) for k in SLOTS}
    for n, (asof, i) in enumerate(zip(D.asof, D.item)):
        o = N.ONTO["items"].get(D.names[i], {})
        for k, s in enumerate(o.get("stations", [])[:3]):
            v = N.wx_feats(wx, [s], asof)
            for w, x in zip(WX_KEYS, (v[0], v[3], v[1], v[2])):   # wx_feats 순서 = 7일 비 · 폭염일 · 한파일 · 28일 비
                cols[f"s{k}_{w}"][n] = x
        for k, s in enumerate(o.get("subs", [])[:2]):
            cols[f"sub{k}_chg7"][n] = N.chg7(sb, s, asof)
        if asof >= N.NEWS_FROM:
            cols["news_n7"][n], cols["news_net7"][n], cols["news_surge"][n] = N.news_feats(news.get(D.names[i]), asof)
    for k in range(3):   # 칸 순서 검사: 폭염 · 한파일은 0 ~ 7일
        for w in ("hot7", "cold7"):
            v = cols[f"s{k}_{w}"]
            assert np.nanmax(v, initial=0) <= 7, (k, w, np.nanmax(v))
    D.cols.update(cols)
    for k in cols:
        D.ex_cols[k] = np.full(len(D.ex_y), math.nan)


def edge_name(item, slot):
    o = N.ONTO["items"][item]
    if slot.startswith("s") and slot[1].isdigit():
        k, w = int(slot[1]), slot.split("_", 1)[1]
        if k >= len(o["stations"]):
            return None
        s = o["stations"][k]
        return "주산지 날씨", f"{N.ONTO['stations'][s]}({s})", WX_KEYS[w]
    if slot.startswith("sub"):
        k = int(slot[3])
        return ("대체 품목", o["subs"][k], "7일 값 변화") if k < len(o["subs"]) else None
    return "뉴스", item, NEWS_KEYS[slot]


def effects(m, X, y, j):
    """X: 한 품목의 줄. j: 요인 칸 번호. → 영향 크기(%p) · 방향 · 세기(%p) 또는 None (값이 없거나 변화 없음)."""
    x = X[:, j]
    ok = np.isfinite(x)
    if ok.sum() < 30:
        return None
    base = np.abs(m.predict(X) - y).mean()
    perm = []
    for _ in range(3):
        Xp = X.copy()
        Xp[ok, j] = RNG.permutation(x[ok])
        perm.append(np.abs(m.predict(Xp) - y).mean() - base)
    mid, hi = np.percentile(x[ok], 50), np.percentile(x[ok], 90)
    if hi == mid and (x[ok] > mid).any():   # 폭염 · 한파일처럼 대부분 0 → '많음' = 가운데보다 큰 날들의 평균
        hi = x[ok][x[ok] > mid].mean()
    if hi == mid:
        return {"perm_pp": round(float(np.mean(perm)), 3), "effect_pp": 0.0, "mid": float(mid), "hi": float(hi)}
    Xa, Xb = X[ok].copy(), X[ok].copy()
    Xa[:, j], Xb[:, j] = mid, hi
    return {"perm_pp": round(float(np.mean(perm)), 3), "effect_pp": round(float((m.predict(Xb) - m.predict(Xa)).mean()), 2),
            "mid": round(float(mid), 1), "hi": round(float(hi), 1)}


def main():
    series, weather, _ = L.load_data(False)
    news, wx = N.load_news(), N.load_region_wx()
    res, onto = {}, json.loads(json.dumps(N.ONTO))
    for kind in FM.KINDS:
        cfg = (L.load_json(f"forecast/{FM.KINDS[kind]}.json", None) or {}).get("config") or L.DEFAULT_CONFIG
        names, rows = L.build_rows(series, weather, kind)
        D = L.Data(names, rows, SH.rows(names) if kind == "야채" else ())
        add_edges(D, series, news, wx)
        set_masks(D, 7)
        c = {**cfg, "features": cfg["features"] + SLOTS}
        X = D.X(c["features"])
        probe = L._gbdt(c).fit(*D.train(D.fit, c), X[D.val], D.y[D.val])
        m = L._gbdt(c, max(probe.best_iteration, 20)).fit(*D.train(D.pre, c))
        Xt, yt, it, at = X[D.test], D.y[D.test], D.item[D.test], D.asof[D.test]
        half = at.min() + timedelta(182)
        print(f"\n===== {kind} (시험 {at.min()} ~ {at.max()}, {len(yt)}건) · 모델 오차 {np.abs(m.predict(Xt) - yt).mean():.2f}%p", flush=True)
        res[kind] = {}
        for i, name in enumerate(names):
            k = it == i
            if k.sum() < 60 or name not in N.ONTO["items"]:
                continue
            edges = []
            for slot in SLOTS:
                en = edge_name(name, slot)
                j = c["features"].index(slot)
                if en is None:
                    continue
                e = effects(m, Xt[k], yt[k], j)
                if e is None:
                    continue
                e1, e2 = (effects(m, Xt[k & h], yt[k & h], j) for h in (at < half, at >= half))
                stable = bool(e1 and e2 and e["perm_pp"] > 0 and e["effect_pp"] != 0
                              and np.sign(e1["effect_pp"]) == np.sign(e2["effect_pp"]) == np.sign(e["effect_pp"]))
                edges.append({"group": en[0], "source": en[1], "factor": en[2], **e,
                              "effect_first_half": e1 and e1["effect_pp"], "effect_second_half": e2 and e2["effect_pp"], "stable": stable})
            edges.sort(key=lambda r: -r["perm_pp"])
            res[kind][name] = {"n_test": int(k.sum()), "edges": edges}
            onto["items"][name]["weights"] = [{kk: r[kk] for kk in ("group", "source", "factor", "perm_pp", "effect_pp", "stable")} for r in edges]
            top = [f"{r['source']} {r['factor']} {r['effect_pp']:+.1f}%p({r['perm_pp']:.2f}{'✓' if r['stable'] else ''})" for r in edges[:3]]
            print(f"  {name:<5} {int(k.sum())}건 | {' · '.join(top)}", flush=True)
    onto["_설명"] += " | weights (11/30 ontology_weights.py): perm_pp = 섞으면 예측 오차가 커지는 정도(%p), effect_pp = 평소 → 많음(상위 10%)일 때 예측 변화(%p), stable = 시험 1년 앞뒤 반년 방향 같음"
    OUT.write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
    OUT_ONTO.write_text(json.dumps(onto, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"\n→ {OUT}\n→ {OUT_ONTO}")


if __name__ == "__main__":
    main()
