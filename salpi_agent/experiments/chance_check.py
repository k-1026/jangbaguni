"""네 종류 채점이 우연인지 확인: ① 씨앗 3개로 다시 학습 ② 시험 1년을 3구간으로 ③ 찍기와 비교(PT 검정 · 주 단위 부트스트랩).

실행 (salpi_agent 폴더에서): python -m experiments.chance_check → experiments/results/chance_check.json
야채 · 과일 = AI 모델(임계값 4%), 육류 · 수산물 = 지금 쓰는 고정 공식(임계값 2%) + 참고로 AI. 저장 · 교체 없음.
"""
import json
import sys
from pathlib import Path

import numpy as np

from experiments import fish_eval as F
from experiments import meat_eval as ME
from experiments import news_ontology as N
from experiments.compare_1130 import metrics
from experiments.score_methods import run, set_masks
from experiments.selective_gate import choose, gate
from experiments.stat_tests import pesaran_timmermann
from price import forecast_model as FM
from price import learner as L
from price import seoul_history as SH
from price.gbdt import GBDT

SEEDS = (7, 1, 2)   # 7 = 지금 모델이 쓰는 값
B = 2000
OUT = Path(__file__).resolve().parent / "results" / "chance_check.json"


def set_seed(s):
    L._gbdt = lambda cfg, n_rounds=2000: GBDT(cat_cols=[cfg["features"].index("item")], n_rounds=n_rounds, seed=s, **cfg["params"])


def halves(pv, yv, iv, it):
    """시험 줄마다 80% 범위 반폭 = 검증 1년 오차의 80% 지점 (품목별, 30건 미만이면 전체)."""
    r = np.abs(yv - pv)
    allq = np.percentile(r, 80)
    hh = {i: (np.percentile(r[iv == i], 80) if (iv == i).sum() >= 30 else allq) for i in np.unique(it)}
    return np.array([hh[i] for i in it])


def vec(p, y, h, tau):
    """[커버리지, 말한 것 정답률, 오답률(모든 예측 중), 오를/내릴 정답률 − 한쪽만 찍기, 오차 − 그대로 오차, 범위 적중 − 범위 찍기, 범위 적중]"""
    m = metrics(p, y, tau)
    k = (p != 0) & (y != 0)
    up = (y[k] > 0).mean() if k.any() else 0.5
    ud = ((p[k] > 0) == (y[k] > 0)).mean() if k.any() else 0.5
    hit, guess = (np.abs(y - p) <= h).mean(), (np.abs(y) <= h).mean()
    return np.array([m["said_pct"], m["said_hit_pct"], m["all_opp_pct"], (ud - max(up, 1 - up)) * 100,
                     np.abs(p - y).mean() - np.abs(y).mean(), (hit - guess) * 100, hit * 100])


KEYS = ["커버리지", "말한 것 정답률", "오답률", "방향 − 찍기", "오차 − 그대로", "범위 − 찍기", "범위 적중률"]


def show(v):
    return {k: round(float(x), 2) for k, x in zip(KEYS, v)}


assert show(vec(np.array([5.0, -5.0]), np.array([6.0, 6.0]), np.array([2.0, 2.0]), 4))["오답률"] == 50.0


def week_boot(p, y, h, tau, asof):
    """같은 주의 품목은 같이 움직임 → 주를 통째로 뽑는 부트스트랩 95% 구간."""
    wk = np.array([d.isocalendar()[0] * 100 + d.isocalendar()[1] for d in asof])
    cl = [np.where(wk == u)[0] for u in np.unique(wk)]
    rng = np.random.default_rng(0)
    vals = np.array([vec(p[k], y[k], h[k], tau) for k in (np.concatenate([cl[j] for j in rng.integers(0, len(cl), len(cl))]) for _ in range(B))])
    lo, hi = np.percentile(vals, [2.5, 97.5], axis=0)
    return {k: [round(float(a), 2), round(float(b), 2)] for k, a, b in zip(KEYS, lo, hi)}, len(cl)


def thirds(p, y, h, tau, asof):
    o = np.array([d.toordinal() for d in asof])
    e = np.linspace(o.min(), o.max() + 1, 4)
    return [{"n": int(k.sum()), **show(vec(p[k], y[k], h[k], tau))} for k in ((o >= e[i]) & (o < e[i + 1]) for i in range(3))]


def full(D, pv, pt, tau):
    y, asof = D.y[D.test], D.asof[D.test]
    h = halves(pv, D.y[D.val], D.item[D.val], D.item[D.test])
    ci, weeks = week_boot(pt, y, h, tau, asof)
    return {"n": int(len(y)), "weeks": weeks, "score": show(vec(pt, y, h, tau)), "ci95_week": ci,
            "pt": pesaran_timmermann(pt, y), "thirds": thirds(pt, y, h, tau, asof)}


def gate8010(vp, yv, tp, yt):
    cut = choose([gate(vp, yv, x / 2) for x in range(41)], 80, 10)
    g = gate(tp, yt, cut) if cut is not None else {}
    return {"cut": cut, **{k: g.get(k) for k in ("n", "coverage_pct", "hit_pct", "opposite_pct")}}


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    res = {}
    series, weather, _ = L.load_data(False)
    for kind in FM.KINDS:
        cfg = (L.load_json(f"forecast/{FM.KINDS[kind]}.json", None) or {}).get("config") or L.DEFAULT_CONFIG
        names, rows = L.build_rows(series, weather, kind)
        D = L.Data(names, rows, SH.rows(names) if kind == "야채" else ())
        if kind == "야채":
            N.add_features(D, series, N.load_news(), N.load_region_wx())
        set_masks(D, 7)
        res[kind] = {"model": "AI", "tau": 4.0, "seeds": {}}
        for s in SEEDS:
            set_seed(s)
            pv, pt = run(D, cfg)
            r = {"score": show(vec(pt, D.y[D.test], halves(pv, D.y[D.val], D.item[D.val], D.item[D.test]), 4.0))}
            if s == SEEDS[0]:
                res[kind].update(full(D, pv, pt, 4.0))
            if kind == "야채":   # 앞 실험: 80/10 임계값에서 커버리지가 느는지
                r["gate"] = {"지금": gate8010(pv, D.y[D.val], pt, D.y[D.test])}
                for label, extra in (("+7일 비+대체", ["rwx_rain7", "sub_chg7"]), ("+날씨4+대체", N.NEW["region_wx"] + N.NEW["subs"])):
                    vp, tp, _ = N.fit_predict(D, {**cfg, "features": cfg["features"] + extra})
                    r["gate"][label] = {**gate8010(vp, D.y[D.val], tp, D.y[D.test]),
                                        "all_hit": round(float(metrics(tp, D.y[D.test], 2.0)["all_hit_pct"]), 1)}
            res[kind]["seeds"][s] = r
            print(kind, "씨앗", s, json.dumps(r, ensure_ascii=False), flush=True)
        print(kind, json.dumps({k: v for k, v in res[kind].items() if k != "seeds"}, ensure_ascii=False), flush=True)
    for kind, mod in (("육류", ME), ("수산물", F)):
        names, rows = F.build(mod.load())
        D = L.Data(names, rows)
        res[kind] = {"model": "고정 공식", "tau": 2.0, **full(D, D.formula[D.val], D.formula[D.test], 2.0), "ai_seeds": {}}
        print(kind, json.dumps(res[kind], ensure_ascii=False), flush=True)
        for s in SEEDS:
            set_seed(s)
            pv, pt = run(D, F.CFG)
            res[kind]["ai_seeds"][s] = full(D, pv, pt, 2.0) if s == SEEDS[0] else {"score": show(vec(pt, D.y[D.test], halves(pv, D.y[D.val], D.item[D.val], D.item[D.test]), 2.0))}
            print(kind, "AI 씨앗", s, json.dumps(res[kind]["ai_seeds"][s], ensure_ascii=False), flush=True)
    OUT.write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
