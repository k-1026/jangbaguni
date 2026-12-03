"""종류 4가지(야채 · 과일 · 육류 · 수산물)를 지금 화면 임계값으로 같은 지표로 채점 (12/1).

실행 (salpi_agent 폴더에서): python -m experiments.kinds_summary → experiments/results/kinds_summary.json
- 야채 · 과일: AI 모델 예측값 (results/ontology_loop_*.npz, 다음 주 평균), 임계값 4% (forecast_model.CONFIDENT_PCT)
- 육류 · 수산물: 고정 공식 예측값 (meat_eval · fish_eval 과 같은 시험, 7일 뒤 값), 임계값 2% (analysis.extra_forecast)
- 범위 적중: 네 종류 모두 같은 규칙 = 폭은 검증 1년 오차의 80% 지점 (품목별, 30건 미만이면 전체), 시험 1년 채점. 찍기 = 같은 폭으로 '지금 값 그대로'
  (meat_eval · fish_eval.json 의 74.2 · 63.0% 는 70% 범위 때 값이라 쓰지 않음)
지표 뜻은 compare_1130.metrics (정반대 = 모든 예측 중)
"""
import json
from pathlib import Path

import numpy as np

from experiments import fish_eval as F
from experiments import meat_eval as ME
from experiments.compare_1130 import metrics
from price import learner as L

RES = Path(__file__).resolve().parent / "results"


def range80(pv, yv, iv, pt, yt, it, names):
    rv = np.abs(yv - pv)
    allq = np.percentile(rv, 80)
    half = {i: float(np.percentile(rv[iv == i], 80)) if (iv == i).sum() >= 30 else float(allq) for i in np.unique(it)}
    h = np.array([half[i] for i in it])
    hit = np.abs(yt - pt) <= h
    return {"range_hit_pct": round(float(hit.mean() * 100), 1), "range_guess_pct": round(float((np.abs(yt) <= h).mean() * 100), 1),
            "range_half_pct": round(float(h.mean()), 1),
            "range_items": {names[i]: [round(half[i], 1), round(float(hit[it == i].mean() * 100), 1)] for i in half if (it == i).sum() >= 20}}


def row(p, y, tau, rng, how):
    m = {k: round(float(v), 1) for k, v in metrics(p, y, tau).items() if not k.startswith("loss")}
    a = np.where(y >= 2, 1, np.where(y <= -2, -1, 0))
    return {"n": int(len(y)), "method": how, "tau": tau, **m, **rng,
            "mae_pp": round(float(np.abs(p - y).mean()), 2), "mae_no_change_pp": round(float(np.abs(y).mean()), 2),
            "actual_flat_pct": round(float((a == 0).mean() * 100), 1)}


def main():
    res = {}
    st = json.loads((RES / "ontology_loop.json").read_text(encoding="utf-8"))
    from price import forecast_model as FM
    from sources import data_sources as ds
    for kind, key in (("야채", "veg"), ("과일", "fruit")):
        z = np.load(RES / f"ontology_loop_{key}.npz")
        names = sorted(n for n in ds.ITEMS if ds.kind_of(n) == kind)
        rng = range80(z["p_val"], z["y_val"], z["item_val"], z["p_test"], z["y_test"], z["item_test"], names)
        res[kind] = row(z["p_test"], z["y_test"], 4.0, rng, "AI 모델 · 다음 주 평균")
    for kind, mod in (("육류", ME), ("수산물", F)):
        names, rows = F.build(mod.load())
        D = L.Data(names, rows)
        ev = json.loads((RES / f"{'meat' if kind == '육류' else 'fish'}_eval.json").read_text(encoding="utf-8"))
        rng = range80(D.formula[D.val], D.y[D.val], D.item[D.val], D.formula[D.test], D.y[D.test], D.item[D.test], names)
        res[kind] = row(D.formula[D.test], D.y[D.test], 2.0, rng, "고정 공식 · 7일 뒤 값")
        assert abs(res[kind]["all_opp_pct"] - ev["formula"]["opposite_pct"]) < 0.06, (kind, res[kind]["all_opp_pct"], ev["formula"]["opposite_pct"])
    for k, v in res.items():
        print(k, json.dumps({a: b for a, b in v.items() if a != "range_items"}, ensure_ascii=False), v["range_items"])
    (RES / "kinds_summary.json").write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
