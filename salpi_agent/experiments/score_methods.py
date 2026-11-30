"""정답률 70 ~ 80%를 꼼수 없이 낼 수 있는 채점 · 예측 방식 찾기 + 자료가 1 · 2달 더 쌓이면 얼마나 오르나 (11/30).

실행 (salpi_agent 폴더에서): python -m experiments.score_methods → experiments/results/score_methods.json
꼼수를 막는 규칙
- 모든 예측을 채점 ("크게 안 바뀜"도 채점, 말을 아끼는 방식 없음)
- 범위 폭 · 기준은 검증 1년에서만 정함. 시험 1년(최근)은 채점에만 씀
- 같은 조건의 '찍기'(가장 많은 쪽 · 지금 값 그대로)와 나란히 → 찍기보다 얼마나 나은지를 같이 봄

비교하는 것
1. 맞히는 기간: 다음 주(7일) · 다음 2주(14일) · 다음 달(28일) 평균 ÷ 이번 주 평균
2. 채점 방식: 세 갈래 방향(±2% · ±5%) · 두 갈래(오를 / 내릴) · 범위(다음 기간 평균이 말한 범위 안)
3. 자료 양: 학습 자료에서 오래된 달을 0 · 3 · 6 · 12개월 빼 보고 → 한 달 더 쌓일 때 늘어나는 만큼
"""
import json
import statistics
from bisect import bisect_right
from datetime import timedelta
from pathlib import Path

import numpy as np

from price import forecast_model as FM
from price import learner as L
from price import seoul_history as SH

OUT = Path(__file__).resolve().parent / "results" / "score_methods.json"
HORIZONS = (7, 14, 28)
DROP_MONTHS = (0, 3, 6, 12)


def horizon_change(h):
    """다음 h일 평균 ÷ 이번 주 평균 − 1 (%). FM.week_change 와 같은 규칙, 기간만 다름."""
    def f(days, prices, i):
        asof = days[i]
        past = [p for d, p in zip(days[max(0, i - 10): i + 1], prices[max(0, i - 10): i + 1]) if d > asof - timedelta(7)]
        j = bisect_right(days, asof + timedelta(h))
        nxt = prices[i + 1: j]
        if len(past) < 2 or len(nxt) < 2 or j >= len(days):
            return None
        return (statistics.mean(nxt) / statistics.mean(past) - 1) * 100
    return f


def set_masks(D, h, drop_months=0):
    """시험 = 최근 1년. 학습 · 검증은 목표 기간(h일)이 시험과 겹치지 않게 h+3일 띄움. drop_months: 가장 오래된 자료를 뺌."""
    last = D.asof.max()
    gap = timedelta(h + 3)
    D.test = D.asof > last - timedelta(365)
    start = D.asof.min() + timedelta(30 * drop_months)
    D.pre = (D.asof <= last - timedelta(365) - gap) & (D.asof >= start)
    pre_end = D.asof[D.pre].max()
    D.val = D.pre & (D.asof > pre_end - timedelta(365))
    D.fit = D.pre & (D.asof <= pre_end - timedelta(365) - gap)


def run(D, cfg):
    """검증 예측(범위 폭 정하기용) · 시험 예측."""
    X = D.X(cfg["features"])
    probe = L._gbdt(cfg).fit(*D.train(D.fit, cfg), X[D.val], D.y[D.val])
    m = L._gbdt(cfg, max(probe.best_iteration, 20)).fit(*D.train(D.pre, cfg))
    return probe.predict(X[D.val]), m.predict(X[D.test])


def _cls(x, t):
    return np.where(x >= t, 1, np.where(x <= -t, -1, 0))


def scores(D, val_pred, pred):
    y_val, act = D.y[D.val], D.y[D.test]
    out = {"n_test": int(len(act))}
    for t in (2, 5):
        a = _cls(act, t)
        maj = max(np.mean(a == k) for k in (-1, 0, 1))
        out[f"dir3_{t}"] = {"model": round(float(np.mean(_cls(pred, t) == a) * 100), 1),
                            "guess_majority": round(float(maj * 100), 1),
                            "guess_no_change": round(float(np.mean(a == 0) * 100), 1)}
    up = act > 0
    out["dir2"] = {"model": round(float(np.mean((pred > 0) == up) * 100), 1),
                   "guess_majority": round(float(max(up.mean(), 1 - up.mean()) * 100), 1)}
    # 범위: 품목별 반폭 = 검증 오차의 q% 지점 (시험 답은 안 봄). 찍기 = 같은 폭으로 '지금 값 그대로(0%)' 가운데
    item_val, item_test = D.item[D.val], D.item[D.test]
    for q in (70, 80):
        allq = float(np.percentile(np.abs(y_val - val_pred), q))
        half = {}
        for i in np.unique(item_test):
            r = np.abs(y_val - val_pred)[item_val == i]
            half[i] = float(np.percentile(r, q)) if len(r) >= 30 else allq
        h = np.array([half[i] for i in item_test])
        out[f"range_{q}"] = {"model": round(float(np.mean(np.abs(act - pred) <= h) * 100), 1),
                             "guess_no_change": round(float(np.mean(np.abs(act) <= h) * 100), 1),
                             "half_width_pct": round(float(np.mean(h)), 1)}
    out["mae_pp"] = round(float(np.mean(np.abs(act - pred))), 2)
    return out


def main():
    series, weather, _ = L.load_data(False)
    res = {}
    orig = FM.week_change
    for kind in FM.KINDS:
        cfg = (L.load_json(f"forecast/{FM.KINDS[kind]}.json", None) or {}).get("config") or L.DEFAULT_CONFIG
        res[kind] = {"config": cfg, "horizon": {}, "data_months": {}}
        for h in HORIZONS:
            FM.week_change = horizon_change(h)
            try:
                names, rows = L.build_rows(series, weather, kind)
            finally:
                FM.week_change = orig
            D = L.Data(names, rows, SH.rows(names) if kind == "야채" else ())
            for drop in (DROP_MONTHS if h == 7 else (0,)):
                set_masks(D, h, drop)
                s = scores(D, *run(D, cfg))
                s["train_rows"] = int(D.pre.sum())
                key = f"{h}일" if drop == 0 else None
                if key:
                    res[kind]["horizon"][key] = s
                    print(f"{kind} {key:>4} | 방향±2 {s['dir3_2']} | 방향±5 {s['dir3_5']} | 오를/내릴 {s['dir2']} | 범위70 {s['range_70']} | 범위80 {s['range_80']}", flush=True)
                if h == 7:
                    res[kind]["data_months"][f"-{drop}개월"] = {"train_rows": s["train_rows"], "dir3_2": s["dir3_2"]["model"],
                                                               "dir2": s["dir2"]["model"], "range_80": s["range_80"]["model"], "mae_pp": s["mae_pp"]}
                    print(f"{kind} 학습 자료 −{drop}개월 ({s['train_rows']:,}줄) | 방향±2 {s['dir3_2']['model']} · 오를/내릴 {s['dir2']['model']} · 범위80 {s['range_80']['model']} · 오차 {s['mae_pp']}", flush=True)
    OUT.write_text(json.dumps(res, ensure_ascii=False, indent=1, default=str), encoding="utf-8")
    print(f"→ {OUT}", flush=True)


if __name__ == "__main__":
    main()
