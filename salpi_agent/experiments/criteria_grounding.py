"""정답률 · 오답률(정반대) 기준의 근거를 자료로 세우기 (11/30) — 채점 기준 자체를 검증.

실행 (salpi_agent 폴더에서): python -m experiments.criteria_grounding → experiments/results/criteria_grounding.json
1) 실제로 다음 주 평균이 얼마나 움직이나 (최근 1년): |변화| 분포 → "오차 3%"가 가능한지, "비슷(±2%)"이 얼마나 드문지
2) 찍기 기준선의 정반대: 실제 오름 · 비슷 · 내림 비율대로 아무렇게나 말하면 정반대가 몇 %인가 (= 실력 없이 나오는 값)
3) 외부 기준: 농업관측센터 월보의 '다음 달 가격 전년 대비 상승 · 비슷 · 하락' 전망이 실제(대구 도매, 전년 같은 달 대비)와 맞았나
"""
import csv
import json
import statistics
import sys
from collections import defaultdict
from datetime import date
from pathlib import Path

import numpy as np

from experiments import supply_signals as SS
from price import forecast_model as FM
from price import learner as L

OUT = Path(__file__).resolve().parent / "results" / "criteria_grounding.json"


def move_stats(y):
    a = np.abs(y)
    cls = np.where(y >= FM.BAND, 1, np.where(y <= -FM.BAND, -1, 0))
    share = {k: float(np.mean(cls == v)) for k, v in (("up", 1), ("flat", 0), ("down", -1))}
    return {"n": int(len(y)), "median_abs_move_pct": round(float(np.median(a)), 1), "mean_abs_move_pct": round(float(a.mean()), 1),
            "within2_pct": round(float((a < 2).mean() * 100), 1), "within3_pct": round(float((a <= 3).mean() * 100), 1),
            "over10_pct": round(float((a > 10).mean() * 100), 1),
            "share_up_flat_down_pct": {k: round(v * 100, 1) for k, v in share.items()},
            # 실제 비율대로 무작위로 말할 때 정반대 = P(말:오름)·P(실제:내림) + P(말:내림)·P(실제:오름)
            "random_guess_opposite_pct": round(2 * share["up"] * share["down"] * 100, 1),
            "always_up_opposite_pct": round(share["down"] * 100, 1)}


def krei_check(series):
    """농업관측 월보 전망(전년 대비) vs 실제: 그 달 대구 도매 평균 ÷ 전년 같은 달 평균, ±5% 를 '비슷'으로 (월보 문구 기준과 비슷하게)."""
    monthly = {}
    for name, pts in series.items():
        acc = defaultdict(list)
        for d, p, _ in pts:
            acc[(d.year, d.month)].append(p)
        monthly[name] = {k: statistics.mean(v) for k, v in acc.items()}
    rows, hits = [], []
    with open(SS.RAW / "1130_krei_outlook" / "krei_price_outlook.csv", encoding="utf-8-sig") as f:
        for r in csv.DictReader(f):
            y, m = map(int, r["호"].split("-"))
            mm = monthly.get(r["품목"])
            if not mm or (y, m) not in mm or (y - 1, m) not in mm:
                continue
            chg = (mm[(y, m)] / mm[(y - 1, m)] - 1) * 100
            act = "상승" if chg >= 5 else "하락" if chg <= -5 else "비슷"
            said = "상승" if "상승" in r["전년대비"] else "하락" if "하락" in r["전년대비"] else "비슷"
            rows.append({"호": r["호"], "품목": r["품목"], "전망": said, "실제": act, "실제_전년대비_pct": round(chg, 1)})
            hits.append(said == act)
    opp = sum(1 for x in rows if {x["전망"], x["실제"]} == {"상승", "하락"})
    return {"n": len(rows), "direction_hit_pct": round(sum(hits) / len(hits) * 100, 1) if hits else None,
            "opposite_pct": round(opp / len(rows) * 100, 1) if rows else None, "rows": rows}


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    series, weather, _ = L.load_data(False)
    out = {}
    for kind in FM.KINDS:
        names, rows = L.build_rows(series, weather, kind)
        D = L.Data(names, rows)
        out[kind] = move_stats(D.y[D.test])
        print(kind, out[kind], flush=True)
    out["농업관측센터 월보"] = krei_check(series)
    k = out["농업관측센터 월보"]
    print("농업관측센터 월보", {x: k[x] for x in ("n", "direction_hit_pct", "opposite_pct")}, flush=True)
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"→ {OUT}")


if __name__ == "__main__":
    main()
