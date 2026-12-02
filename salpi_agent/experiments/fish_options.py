"""수산물 예측을 올릴 방법이 있나: 고정 공식 vs AI 모델 vs '그대로', 맞히는 기간 7 · 14 · 28일 (12/1).

실행 (salpi_agent 폴더에서): python -m experiments.fish_options → experiments/results/fish_options.json
fish_eval 과 같은 자료 · 같은 나누기 (시험 = 최근 1년). 기간만 바꿈: 목표 = h일 뒤(뒤 4일 안 첫 조사일) 값 ÷ 오늘 값 − 1
지표: 강하게 말한 비율(|예측| ≥ 2%) · 말했을 때 맞음 · 정반대(모든 예측 중) · 평균 오차 · 실제로 2% 넘게 움직인 비율
추가: 값이 얼마나 자주 바뀌나 (조사일 중 전날과 값이 다른 날), 움직인 것만 놓고 오를/내릴을 맞히나
"""
import json
from bisect import bisect_right
from datetime import date, timedelta
from pathlib import Path

import numpy as np

from experiments import fish_eval as F
from experiments.compare_1130 import metrics
from price import forecast_model as FM
from price import learner as L
from price.analysis import EXTRA_REVERSION, reversion_factor

OUT = Path(__file__).resolve().parent / "results" / "fish_options.json"


def build(series, h):
    names, rows = sorted(series), []
    for idx, name in enumerate(names):
        s = series[name]
        days, prices = [p[0] for p in s], [p[1] for p in s]
        for i in range(30, len(s)):
            asof = days[i]
            j = bisect_right(days, asof + timedelta(h - 1))
            if asof < date(2021, 3, 1) or j >= len(s) or days[j] > asof + timedelta(h + 3):
                continue
            pts = s[max(0, i - 40): i + 1]
            f = FM.make_features(name, idx, pts, {}, asof, FM.season_value(days, prices, asof))
            rev = reversion_factor([p[1] for p in pts if p[0] > asof - timedelta(28)], *EXTRA_REVERSION)
            rows.append((asof, idx, f, rev["effect_pct"] if rev else 0.0, (prices[j] / prices[i] - 1) * 100))
    return names, rows


def one(p, y):
    m = metrics(p, y, 2.0)
    mv = np.abs(y) >= 2
    k = mv & (p != 0)
    return {"said_pct": round(m["said_pct"], 1), "said_hit_pct": round(m["said_hit_pct"], 1), "n_said": int((np.abs(p) >= 2).sum()),
            "all_opp_pct": round(m["all_opp_pct"], 1), "mae_pp": round(float(np.abs(p - y).mean()), 2),
            "updown_hit_when_moved_pct": round(float((np.sign(p[k]) == np.sign(y[k])).mean() * 100), 1) if k.any() else None}


def main():
    series = F.load()
    res = {"change_days_pct": {}, "horizon": {}}
    for n, s in series.items():
        pr = [p[1] for p in s if p[0] >= date(2025, 11, 12)]
        res["change_days_pct"][n] = round(float(np.mean([a != b for a, b in zip(pr, pr[1:])]) * 100), 1) if len(pr) > 1 else None
    print("값이 바뀐 조사일 비율", res["change_days_pct"])
    for h in (7, 14, 28):
        names, rows = build(series, h)
        D = L.Data(names, rows)
        last, gap = D.asof.max(), timedelta(h + 3)   # 목표 기간이 시험과 겹치지 않게
        D.test = D.asof > last - timedelta(365)
        D.pre = D.asof <= last - timedelta(365) - gap
        pre_end = D.asof[D.pre].max()
        D.val = D.pre & (D.asof > pre_end - timedelta(365))
        D.fit = D.pre & (D.asof <= pre_end - timedelta(365) - gap)
        X = D.X(F.CFG["features"])
        probe = L._gbdt(F.CFG).fit(*D.train(D.fit, F.CFG), X[D.val], D.y[D.val])
        ai = L._gbdt(F.CFG, max(probe.best_iteration, 20)).fit(*D.train(D.pre, F.CFG)).predict(X[D.test])
        y = D.y[D.test]
        r = {"n": int(len(y)), "moved_pct": round(float((np.abs(y) >= 2).mean() * 100), 1),
             "mae_no_change_pp": round(float(np.abs(y).mean()), 2), "formula": one(D.formula[D.test], y), "ai": one(ai, y)}
        res["horizon"][f"{h}일"] = r
        print(h, json.dumps(r, ensure_ascii=False), flush=True)
    OUT.write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
