"""임계값을 0.1% 단위로 바꿔 가며 채점 (0 ~ 10%). 야채 · 과일 = AI 모델 씨앗 3개 평균, 육류 · 수산물 = 고정 공식. 저장 · 교체 없음 (12/2).

실행 (salpi_agent 폴더에서): python -m experiments.tau_fine → experiments/results/tau_fine.json
임계값에 따라 바뀌는 지표만: 커버리지 · 말한 예측의 방향 정답률 · 오답률(정반대). 검증 1년 · 시험 1년 둘 다 (임계값은 검증에서 골라야 함).
자료 · 나누기 · 설정은 chance_check 와 같음 (최근 1년 시험, 보관함 설정).
"""
import json
import sys
from pathlib import Path

import numpy as np

from experiments import chance_check as C
from experiments import fish_eval as F
from experiments import meat_eval as ME
from experiments.compare_1130 import metrics
from experiments.score_methods import run, set_masks
from price import forecast_model as FM
from price import learner as L
from price import seoul_history as SH

OUT = Path(__file__).resolve().parent / "results" / "tau_fine.json"
TAUS = [round(x / 10, 1) for x in range(101)]
KEYS = (("커버리지", "said_pct"), ("말한 정답률", "said_hit_pct"), ("오답률", "all_opp_pct"))


def sweep(p, y):
    out = []
    for t in TAUS:
        m = metrics(p, y, t)
        out.append([float(m[k]) if (k != "said_hit_pct" or m["said_pct"]) else float("nan") for _, k in KEYS])
    return np.array(out)


assert sweep(np.array([5.0, -5.0, 0.5]), np.array([6.0, 6.0, 0.0]))[40].round(1).tolist() == [66.7, 50.0, 33.3]


def table(val, test, n_val, n_test):
    return {"n_val": n_val, "n_test": n_test,
            "rows": [{"임계값": t, **{f"검증 {k}": round(float(v), 1) for (k, _), v in zip(KEYS, val[i])},
                      **{f"시험 {k}": round(float(v), 1) for (k, _), v in zip(KEYS, test[i])},
                      "시험 말한 건수": int(round(test[i][0] * n_test / 100))} for i, t in enumerate(TAUS)]}


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    res = {}
    series, weather, _ = L.load_data(False)
    for kind in FM.KINDS:
        blob = L.load_json(f"forecast/{FM.KINDS[kind]}.json", None) or {}
        cfg = blob.get("config") or L.DEFAULT_CONFIG
        names, rows = L.build_rows(series, weather, kind)
        D = L.Data(names, rows, SH.rows(names) if kind == "야채" else ())
        set_masks(D, 7)
        vs, ts = [], []
        for s in C.SEEDS:
            C.set_seed(s)
            pv, pt = run(D, cfg)
            vs.append(sweep(pv, D.y[D.val]))
            ts.append(sweep(pt, D.y[D.test]))
            print(kind, "씨앗", s, "임계값 4%:", ts[-1][40].round(1).tolist(), flush=True)
        res[kind] = {"model": blob.get("version", "기본 설정"), "seeds": list(C.SEEDS), "last_day": str(D.asof.max()),
                     "seed_spread_at_4": (np.max(ts, axis=0) - np.min(ts, axis=0))[40].round(2).tolist(),
                     **table(np.mean(vs, axis=0), np.mean(ts, axis=0), int(D.val.sum()), int(D.test.sum()))}
    for kind, mod in (("육류", ME), ("수산물", F)):
        names, rows = F.build(mod.load())
        D = L.Data(names, rows)
        res[kind] = {"model": "고정 공식", "last_day": str(D.asof.max()),
                     **table(sweep(D.formula[D.val], D.y[D.val]), sweep(D.formula[D.test], D.y[D.test]), int(D.val.sum()), int(D.test.sum()))}
    OUT.write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
    print("저장:", OUT)


if __name__ == "__main__":
    main()
