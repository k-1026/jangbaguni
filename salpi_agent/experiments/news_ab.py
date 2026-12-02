"""뉴스 요인 넣기 전 · 후: 정답률(세 칸 · 오를/내릴) · 정반대 · 오차 — 검증 뒤쪽 반년과 시험 1년."""
import sys
sys.stdout.reconfigure(encoding="utf-8")   # 실행 (salpi_agent 폴더에서): python -m experiments.news_ab
import numpy as np
from experiments import ontology_loop as O, supply_signals as SS
from price import learner as L, forecast_model as FM, seoul_history as SH
src = {"pol": {}, "imp": {}, "fx": SS.fx_series(), "nv": {}, "ko": {}, "nw": O.news()}
series, weather, _ = L.load_data(False)
def ud(p, y):
    k = (p != 0) & (y != 0)
    return round(float(((p[k] > 0) == (y[k] > 0)).mean() * 100), 1)
for kind in ("야채", "과일"):
    names, rows = L.build_rows(series, weather, kind)
    D = L.Data(names, rows, SH.rows(names) if kind == "야채" else ())
    O.add_features(D, src)
    cfg = L.load_json(f"forecast/{FM.KINDS[kind]}.json", None)["config"]
    vd = np.sort(D.asof[D.val]); mid = vd[len(vd) // 2]
    es, sel = D.val & (D.asof <= mid), D.val & (D.asof > mid)
    for label, feats in (("넣기 전", cfg["features"]), ("+뉴스 5개", cfg["features"] + O.GROUPS["뉴스"]), ("+뉴스 점수만", cfg["features"] + ["nw_score"])):
        c = {**cfg, "features": feats}
        (pv,), _ = O.fit_predict(D, c, D.fit, es, [sel])
        (pt,), _ = O.fit_predict(D, c, D.fit, D.val, [D.test])
        for where, p, y in (("검증", pv, D.y[sel]), ("시험", pt, D.y[D.test])):
            m = O.metrics(p, y, np.full(len(y), 1e9))
            print(f"{kind} {label:<9} {where}: 세 칸 정답률 {m['direction_hit_pct']}% · 오를/내릴 정답률 {ud(p, y)}% · 정반대 {m['opposite_pct']}% · 말한 비율 {m['said_up_down_pct']}% · 오차 {m['mae_pp']}", flush=True)
