"""① 야채에 관계도 요인을 더하면 화면 임계값(4%) 성적이 바뀌나 (씨앗 3개) ② 육류 공식 세기별 '100번 중' 결과 (3개 해). 채점만, 저장 · 교체 없음 (12/2).

실행 (salpi_agent 폴더에서): python -m experiments.factor_check → experiments/results/factor_check.json
지표는 by_year.cells (plan/forecast/1201_chance_by_year.md 1절 이름). 요인 · 자료는 news_ontology.py 와 같음
"""
import json
import sys
from pathlib import Path

import numpy as np

from experiments import chance_check as C
from experiments import fish_eval as F
from experiments import meat_eval as ME
from experiments import meat_fish_fix as M
from experiments import news_ontology as N
from experiments.by_year import cells, masks
from experiments.score_methods import set_masks
from price import learner as L
from price import seoul_history as SH

OUT = Path(__file__).resolve().parent / "results" / "factor_check.json"
GROUPS = {"지금 모델": [], "+7일 비": ["rwx_rain7"], "+대체 품목": ["sub_chg7"], "+7일 비+대체": ["rwx_rain7", "sub_chg7"],
          "+날씨4+대체": N.NEW["region_wx"] + N.NEW["subs"]}


def veg():
    series, weather, _ = L.load_data(False)
    cfg = (L.load_json("forecast/veg.json", None) or {}).get("config") or L.DEFAULT_CONFIG
    names, rows = L.build_rows(series, weather, "야채")
    D = L.Data(names, rows, SH.rows(names))
    N.add_features(D, series, N.load_news(), N.load_region_wx())
    set_masks(D, 7)
    res = {}
    for label, extra in GROUPS.items():
        out = []
        for s in C.SEEDS:
            C.set_seed(s)
            vp, tp, _ = N.fit_predict(D, {**cfg, "features": cfg["features"] + extra})
            out.append(cells(tp, D.y[D.test], C.halves(vp, D.y[D.val], D.item[D.val], D.item[D.test]), 4.0))
        res[label] = {k: [round(float(np.mean([o[k] for o in out])), 1), round(float(min(o[k] for o in out)), 1), round(float(max(o[k] for o in out)), 1)] for k in out[0]}
        print(label, json.dumps(res[label], ensure_ascii=False), flush=True)   # [평균, 가장 낮음, 가장 높음]
    return res


def meat():
    names, rows = F.build(ME.load())
    D = L.Data(names, rows)
    dev, res = D.cols["dev"], {}
    for back in range(3):
        masks(D, back)
        y = D.y[D.test]
        a = np.where(y >= 2, 1, np.where(y <= -2, -1, 0))
        year = str(D.asof[D.test].max())[:4]
        for k in (-0.2, -0.4, -0.6):
            p = M.rev(dev[D.test], k, 10)
            s = np.where(p >= 2, 1, np.where(p <= -2, -1, 0))
            said = s != 0
            c = M.score(D, M.rev(dev[D.val], k, 10), p)
            res[f"{year} {k}"] = {"말함": round(float(said.mean() * 100), 1), "맞음": round(float((said & (s == a)).mean() * 100), 1),
                                  "안 움직임": round(float((said & (a == 0)).mean() * 100), 1), "정반대": round(float((said & (s == -a)).mean() * 100), 1), **c}
            print(year, k, json.dumps(res[f"{year} {k}"], ensure_ascii=False), flush=True)
    return res


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    r = {"육류 세기별 (100번 중)": meat(), "야채 요인 추가 (임계값 4%)": veg()}
    OUT.write_text(json.dumps(r, ensure_ascii=False, indent=1), encoding="utf-8")
