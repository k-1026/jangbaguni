"""배포된 모델 1개(씨앗 평균 아님)로 임계값을 0.1% 단위로 바꿔 가며 채점 (0 ~ 10%, 야채 · 과일). 저장 · 교체 없음 (12/2).

실행 (salpi_agent 폴더에서): python -m experiments.tau_deployed → experiments/results/tau_deployed.json
- 보관함의 지금 모델 설정 · 같은 나누기 · 같은 씨앗(7)으로 learner.evaluate 와 똑같이 학습 → 임계값 4% 값이 보관함 기록과 같은지 먼저 확인
- 칸: 방향(임계값 없음) · 말한 예측 · 전체(정답 + 오답 + 판단 보류 = 100) · 오답률(정반대). 검증 1년 · 시험 1년 둘 다
"""
import json
import sys
from pathlib import Path

import numpy as np

from experiments.compare_1130 import metrics
from experiments.score_methods import run
from price import forecast_model as FM
from price import learner as L
from price import seoul_history as SH

OUT = Path(__file__).resolve().parent / "results" / "tau_deployed.json"
TAUS = [round(x / 10, 1) for x in range(101)]


def row(p, y, tau):
    m = metrics(p, y, tau)
    said, hit = m["said_pct"], m["said_pct"] * m["said_hit_pct"] / 100
    r = {"커버리지": said, "말한 정답률": m["said_hit_pct"], "말한 오답률": 100 - m["said_hit_pct"] if said else float("nan"),
         "전체 정답": hit, "전체 오답": said - hit, "판단 보류": 100 - said, "오답률(정반대)": m["all_opp_pct"]}
    return {k: round(float(v), 1) for k, v in r.items()}


_r = row(np.array([5.0, -5.0, 0.5]), np.array([6.0, 6.0, 0.0]), 4.0)
assert (_r["말한 정답률"], _r["말한 오답률"], _r["전체 정답"], _r["전체 오답"], _r["판단 보류"]) == (50.0, 50.0, 33.3, 33.3, 33.3), _r


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    res = {}
    series, weather, _ = L.load_data(False)
    for kind in FM.KINDS:
        blob = L.load_json(f"forecast/{FM.KINDS[kind]}.json", None)
        names, rows = L.build_rows(series, weather, kind)
        D = L.Data(names, rows, SH.rows(names) if kind == "야채" else ())
        pv, pt = run(D, blob["config"])
        yv, yt = D.y[D.val], D.y[D.test]
        got, want = L.score(pt, yt, np.zeros(len(yt))), blob["metrics"]
        same = {k: (got[k], want[k]) for k in ("n", "stated_hit_pct", "stated_share_pct", "up_down_hit_pct", "mae_pp")}
        print(kind, blob["version"], "다시 낸 값 vs 보관함 기록:", same, flush=True)
        span = lambda m: [str(D.asof[m].min()), str(D.asof[m].max()), int(m.sum())]
        res[kind] = {"model": blob["version"], "same_as_blob": all(a == b for a, b in same.values()), "check": same,
                     "fit": span(D.pre), "val": span(D.val), "test": span(D.test),
                     "방향 정답률": {"검증": L.score(pv, yv, np.zeros(len(yv)))["up_down_hit_pct"], "시험": got["up_down_hit_pct"]},
                     "rows": [{"임계값": t, "검증": row(pv, yv, t), "시험": row(pt, yt, t)} for t in TAUS]}
    OUT.write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
    print("저장:", OUT)


if __name__ == "__main__":
    main()
