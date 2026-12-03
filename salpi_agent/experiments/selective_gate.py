"""'확신 있을 때만 말하기'로 정답 80% · 정반대 10%(가능하면 5%)를 지킬 수 있나 + 숫자 근거 검증 (11/30).

실행 (salpi_agent 폴더에서): python -m experiments.selective_gate → experiments/results/selective_gate.json
- 자료 · 모델 · 나누기는 score_methods 와 같음 (다음 주 평균, 학습 / 검증 1년 / 시험 1년)
- 확신 = 예측 변화 크기 |예측%|. 임계값은 **검증 1년에서만** 고르고 시험 1년은 채점만
- 말한 예측만 채점: 정답(오를 · 내릴 ±2% 세 갈래가 맞음) · 정반대(오른다 했는데 −2% 넘게 내림, 반대도) · 커버리지(말한 비율)
- 모든 숫자에 95% 신뢰 구간(Wilson) — 건수가 적으면 구간이 넓어 '80%'라고 말할 수 없음
"""
import json
from math import sqrt
from pathlib import Path

import numpy as np

from experiments.score_methods import _cls, run, set_masks
from price import forecast_model as FM
from price import learner as L
from price import seoul_history as SH

OUT = Path(__file__).resolve().parent / "results" / "selective_gate.json"
CUTS = [x / 2 for x in range(0, 41)]  # 0 ~ 20%, 0.5 간격
TARGETS = {"80/10": (80, 10), "80/5": (80, 5)}
MIN_N = 30  # 검증에서 이보다 적게 말하면 임계값 후보에서 뺌


def wilson(k, n, z=1.96):
    if n == 0:
        return (None, None)
    p = k / n
    c = (p + z * z / (2 * n)) / (1 + z * z / n)
    h = z * sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n)
    return (round((c - h) * 100, 1), round((c + h) * 100, 1))


assert wilson(30, 36) == (68.1, 92.1), wilson(30, 36)  # 실전 83.3%(36건) 검산값


def gate(pred, act, cut):
    say = np.abs(pred) >= max(cut, 2)  # 2% 미만은 '비슷'이라 방향을 말한 게 아님
    p, a = _cls(pred[say], 2), _cls(act[say], 2)
    n = int(say.sum())
    hit, opp = int((p == a).sum()), int((p == -a).sum())
    return {"cut": cut, "n": n, "coverage_pct": round(n / len(pred) * 100, 1),
            "hit_pct": round(hit / n * 100, 1) if n else None, "hit_ci": wilson(hit, n),
            "opposite_pct": round(opp / n * 100, 1) if n else None, "opposite_ci": wilson(opp, n)}


def choose(curve, hit_t, opp_t):
    """검증 곡선에서 목표를 지키는 가장 낮은 임계값 (= 가장 많이 말함)."""
    for g in curve:
        if g["n"] >= MIN_N and g["hit_pct"] >= hit_t and g["opposite_pct"] <= opp_t:
            return g["cut"]
    return None


def main():
    series, weather, _ = L.load_data(False)
    res = {}
    for kind in FM.KINDS:
        cfg = (L.load_json(f"forecast/{FM.KINDS[kind]}.json", None) or {}).get("config") or L.DEFAULT_CONFIG
        names, rows = L.build_rows(series, weather, kind)
        D = L.Data(names, rows, SH.rows(names) if kind == "야채" else ())
        set_masks(D, 7)
        val_pred, pred = run(D, cfg)
        yv, yt = D.y[D.val], D.y[D.test]
        allv, allt = _cls(val_pred, 2), _cls(pred, 2)
        r = {"n_val": int(len(yv)), "n_test": int(len(yt)),
             "all_test": {"hit_pct": round(float(np.mean(allt == _cls(yt, 2))) * 100, 1),
                          "opposite_pct": round(float(np.mean((allt != 0) & (allt == -_cls(yt, 2)))) * 100, 1)},
             "curve_val": [gate(val_pred, yv, c) for c in CUTS],
             "curve_test": [gate(pred, yt, c) for c in CUTS], "chosen": {}}
        for name, (h, o) in TARGETS.items():
            c = choose(r["curve_val"], h, o)
            r["chosen"][name] = {"cut": c, "val": gate(val_pred, yv, c) if c is not None else None,
                                 "test": gate(pred, yt, c) if c is not None else None}
            print(kind, name, json.dumps(r["chosen"][name], ensure_ascii=False), flush=True)
        res[kind] = r
    OUT.write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"→ {OUT}", flush=True)


if __name__ == "__main__":
    main()
