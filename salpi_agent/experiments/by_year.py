"""시험 해를 바꿔 가며 채점 (그 해 앞 자료로만 학습 · 폭 정함) × 씨앗 3개. 저장 · 교체 없음.

실행 (salpi_agent 폴더에서): python -m experiments.by_year → experiments/results/by_year.json
시험 k = 마지막 날에서 k년 앞의 1년. 학습 · 검증은 그 앞 (10일 띄움, learner.Data 와 같은 규칙).
야채 · 과일 = AI 모델(임계값 4%), 육류 · 수산물 = 고정 공식(임계값 2%, 학습 없음 → 씨앗과 무관).
"""
import json
import sys
from datetime import timedelta
from pathlib import Path

import numpy as np

from experiments import chance_check as C
from experiments import fish_eval as F
from experiments import meat_eval as ME
from experiments.compare_1130 import metrics
from experiments.score_methods import run
from price import forecast_model as FM
from price import learner as L
from price import seoul_history as SH

OUT = Path(__file__).resolve().parent / "results" / "by_year.json"
MIN_FIT, MIN_VAL = 500, 300


def masks(D, k):
    end = D.asof.max() - timedelta(365 * k)
    gap = timedelta(10)
    D.test = (D.asof > end - timedelta(365)) & (D.asof <= end)
    D.pre = D.asof <= end - timedelta(365) - gap
    if not D.pre.any():
        return False
    pre_end = D.asof[D.pre].max()
    D.val = D.pre & (D.asof > pre_end - timedelta(365))
    D.fit = D.pre & (D.asof <= pre_end - timedelta(365) - gap)
    return True


def cells(p, y, h, tau):
    m = metrics(p, y, tau)
    k = (p != 0) & (y != 0)
    up = (y[k] > 0).mean() if k.any() else 0.5
    ud = ((p[k] > 0) == (y[k] > 0)).mean() if k.any() else 0.5
    hit, guess = (np.abs(y - p) <= h).mean(), (np.abs(y) <= h).mean()
    return {"커버리지": m["said_pct"], "말한 정답률": m["said_hit_pct"] if m["said_pct"] else float("nan"), "오답률": m["all_opp_pct"],
            "방향 정답률": ud * 100, "방향 찍기": max(up, 1 - up) * 100, "오차 줄인 비율": (1 - np.abs(p - y).mean() / np.abs(y).mean()) * 100,
            "범위 적중률": hit * 100, "범위 찍기": guess * 100, "범위 폭": h.mean()}


assert round(cells(np.array([5.0, -5.0]), np.array([6.0, 6.0]), np.array([2.0, 2.0]), 4)["오차 줄인 비율"]) == 0


def one(D, pv, pt, tau):
    y = D.y[D.test]
    h = C.halves(pv, D.y[D.val], D.item[D.val], D.item[D.test])
    items = {D.names[i]: {"n": int(k.sum()), **{a: round(float(b), 1) for a, b in cells(pt[k], y[k], h[k], tau).items()}}
             for i in np.unique(D.item[D.test]) for k in [D.item[D.test] == i] if k.sum() >= 30}
    return cells(pt, y, h, tau), items


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    res = {}
    series, weather, _ = L.load_data(False)
    jobs = []
    for kind in FM.KINDS:
        cfg = (L.load_json(f"forecast/{FM.KINDS[kind]}.json", None) or {}).get("config") or L.DEFAULT_CONFIG
        names, rows = L.build_rows(series, weather, kind)
        jobs.append((kind, L.Data(names, rows, SH.rows(names) if kind == "야채" else ()), cfg, 4.0))
    for kind, mod in (("육류", ME), ("수산물", F)):
        names, rows = F.build(mod.load())
        jobs.append((kind, L.Data(names, rows), None, 2.0))
    for kind, D, cfg, tau in jobs:
        res[kind] = {}
        for k in range(5):
            if not masks(D, k) or D.val.sum() < MIN_VAL or (cfg and D.fit.sum() < MIN_FIT):
                break
            t = D.asof[D.test]
            r = {"period": [str(t.min()), str(t.max())], "n": int(D.test.sum()), "n_fit": int(D.fit.sum()), "n_val": int(D.val.sum()), "seeds": {}}
            for s in (C.SEEDS if cfg else (0,)):
                if cfg:
                    C.set_seed(s)
                    pv, pt = run(D, cfg)
                else:
                    pv, pt = D.formula[D.val], D.formula[D.test]
                c, items = one(D, pv, pt, tau)
                r["seeds"][s] = {a: round(float(b), 2) for a, b in c.items()}
                if s in (C.SEEDS[0], 0):
                    r["items"] = items
            res[kind][r["period"][1][:4]] = r
            print(kind, json.dumps({a: b for a, b in r.items() if a != "items"}, ensure_ascii=False), flush=True)
    OUT.write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
