"""수산물: 산지 위판 · 환율 · 금어기 달력을 넣으면 나아지나 + '이번 주에 값이 바뀔지' 맞히기 (12/1).

실행 (salpi_agent 폴더에서): python -m experiments.fish_supply → experiments/results/fish_supply.json
자료: data/raw/1201_fish_supply (auction_daily.csv · fx_daily.csv · closed_season.csv), 가격 = fish_eval 과 같은 대구 조사 가격
나누기: fish_options 와 같음 (시험 = 최근 1년, 검증 = 그 전 1년, 목표 기간만큼 띄움)
미래 엿보기 막기
- 위판: 월 파일이 다음 달에 올라옴 → 기준일이 속한 달의 **전달 말까지만** 씀. 단위(kg당 · 상자당)가 섞여 수준은 못 믿어 **변화율만**
  (최근 28일 ÷ 그 전 28일 − 1): 단가 지수 · 금액 · 거래 건수
- 환율: 기준일까지 28일 변화
- 금어기: 달력이라 미리 앎. 갈치 7월 · 새우(대하) 5 ~ 6월 (closed_season.csv 의 확인된 값). 고등어는 해마다 달라 5월로 어림
실험
A. 변화율 예측 (7일 · 28일 뒤): 지금 요인 vs +위판 vs +환율 vs +금어기 vs +모두
   → 평균 오차(그대로와 비교) · 강하게 말한 비율(|예측| ≥ 2%) · 말했을 때 맞음 · 정반대. 넣을지는 검증 오차로 판단, 시험은 확인용
B. '값이 바뀔지' (7일 안에 2% 넘게 움직이나, 0/1): 점수 = 같은 요인으로 배운 확률
   → AUC (0.5 = 찍기) · 검증에서 정한 '점수 상위 20%' 날의 실제 바뀐 비율 vs 평균
"""
import csv
import json
import math
from bisect import bisect_right
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path

import numpy as np

from experiments import fish_eval as F
from experiments.compare_1130 import metrics
from experiments.fish_options import build
from price import learner as L
from price.gbdt import GBDT

RAW = F.REPO / "data" / "raw" / "1201_fish_supply"
OUT = Path(__file__).resolve().parent / "results" / "fish_supply.json"
NEW = {"위판": ["au_price", "au_amt", "au_n"], "환율": ["fx28"], "금어기": ["ban_now", "ban_in"]}
BAN = {"갈치": [(7, 1, 7, 31)], "새우": [(5, 1, 6, 30)], "고등어": [(5, 1, 5, 31)]}   # 고등어는 어림 (해마다 고시)


def load_auction():
    """{품목: [(날짜, [금액, 단위 수, 건수])]} — 건어 · 가공은 뺌."""
    day = defaultdict(lambda: defaultdict(lambda: [0.0, 0.0, 0]))
    with (RAW / "auction_daily.csv").open(encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r["state"] in ("건어", "(건)", "가공"):
                continue
            a = day[r["item"]][date.fromisoformat(r["date"])]
            a[0] += float(r["amount_won"])
            a[1] += float(r["kg"])
            a[2] += int(r["n_rows"])
    return {k: sorted(v.items()) for k, v in day.items()}


def load_fx():
    with (RAW / "fx_daily.csv").open(encoding="utf-8") as f:
        rows = [(date.fromisoformat(r["date"]), float(r["krw_per_usd"])) for r in csv.DictReader(f)]
    return [d for d, _ in rows], [v for _, v in rows]


def au_feats(s, asof):
    if not s:
        return (math.nan,) * 3
    cut = asof.replace(day=1) - timedelta(1)   # 전달 말
    a = [v for d, v in s if cut - timedelta(28) < d <= cut]
    b = [v for d, v in s if cut - timedelta(56) < d <= cut - timedelta(28)]
    if len(a) < 5 or len(b) < 5:
        return (math.nan,) * 3
    pa, pb = sum(x[0] for x in a) / sum(x[1] for x in a), sum(x[0] for x in b) / sum(x[1] for x in b)
    return ((pa / pb - 1) * 100, (sum(x[0] for x in a) / sum(x[0] for x in b) - 1) * 100,
            (sum(x[2] for x in a) / sum(x[2] for x in b) - 1) * 100)


def ban_feats(name, asof):
    """(지금 금어기인가 0/1, 다음 금어기 시작까지 남은 날 — 없으면 999)."""
    now, nxt = 0.0, 999.0
    for m1, d1, m2, d2 in BAN.get(name, []):
        for y in (asof.year, asof.year + 1):
            s, e = date(y, m1, d1), date(y, m2, d2)
            if s <= asof <= e:
                now = 1.0
            if s > asof:
                nxt = min(nxt, float((s - asof).days))
    return now, nxt


assert ban_feats("갈치", date(2026, 7, 15)) == (1.0, 351.0) and ban_feats("갈치", date(2026, 6, 1)) == (0.0, 30.0)
assert ban_feats("굴", date(2026, 7, 15)) == (0.0, 999.0)


def add_features(D, au, fx):
    fd, fv = fx
    cols = {k: np.full(len(D.y), math.nan) for ks in NEW.values() for k in ks}
    for n, (asof, i) in enumerate(zip(D.asof, D.item)):
        name = D.names[i]
        cols["au_price"][n], cols["au_amt"][n], cols["au_n"][n] = au_feats(au.get(name), asof)
        j, k = bisect_right(fd, asof) - 1, bisect_right(fd, asof - timedelta(28)) - 1
        if j >= 0 and k >= 0:
            cols["fx28"][n] = (fv[j] / fv[k] - 1) * 100
        cols["ban_now"][n], cols["ban_in"][n] = ban_feats(name, asof)
    D.cols.update(cols)
    for k in cols:
        D.ex_cols[k] = np.full(len(D.ex_y), math.nan)
    return {k: round(float(np.isfinite(v[D.test]).mean() * 100), 1) for k, v in cols.items()}


def masks(D, h):
    last, gap = D.asof.max(), timedelta(h + 3)
    D.test = D.asof > last - timedelta(365)
    D.pre = D.asof <= last - timedelta(365) - gap
    pre_end = D.asof[D.pre].max()
    D.val = D.pre & (D.asof > pre_end - timedelta(365))
    D.fit = D.pre & (D.asof <= pre_end - timedelta(365) - gap)


def fit(D, feats, y, objective):
    params = {**F.CFG["params"], "objective": objective}
    X = D.X(feats)
    mk = lambda n=2000: GBDT(cat_cols=[feats.index("item")], n_rounds=n, **params)
    probe = mk().fit(X[D.fit], y[D.fit], X[D.val], y[D.val])
    m = mk(max(probe.best_iteration, 20)).fit(X[D.pre], y[D.pre])
    return probe.predict(X[D.val]), m.predict(X[D.test])


def reg_row(p, y):
    m = metrics(p, y, 2.0)
    return {"mae_pp": round(float(np.abs(p - y).mean()), 3), "said_pct": round(float(m["said_pct"]), 1), "n_said": int((np.abs(p) >= 2).sum()),
            "said_hit_pct": round(float(m["said_hit_pct"]), 1), "all_opp_pct": round(float(m["all_opp_pct"]), 1)}


def auc(score, c):
    order = np.argsort(score, kind="stable")
    rank = np.empty(len(score))
    rank[order] = np.arange(1, len(score) + 1)
    for v in np.unique(score):   # 같은 점수는 평균 순위
        k = score == v
        rank[k] = rank[k].mean()
    n1, n0 = int(c.sum()), int((~c).sum())
    return round(float((rank[c].sum() - n1 * (n1 + 1) / 2) / (n1 * n0)), 3) if n1 and n0 else None


assert auc(np.array([0.1, 0.2, 0.8, 0.9]), np.array([False, False, True, True])) == 1.0
assert auc(np.array([0.5, 0.5, 0.5, 0.5]), np.array([False, True, False, True])) == 0.5


def main():
    series, au, fx = F.load(), load_auction(), load_fx()
    base = F.CFG["features"]
    allx = [k for ks in NEW.values() for k in ks]
    variants = {"지금 요인": [], **{f"+{g}": ks for g, ks in NEW.items()}, "+모두": allx}
    res = {"auction_period": [str(min(s[0][0] for s in au.values())), str(max(s[-1][0] for s in au.values()))], "A": {}, "B": {}}
    print("위판 자료", res["auction_period"], {k: len(v) for k, v in au.items()})
    for h in (7, 28):
        names, rows = build(series, h)
        D = L.Data(names, rows)
        masks(D, h)
        filled = add_features(D, au, fx)
        yv, yt = D.y[D.val], D.y[D.test]
        r = {"n_test": int(len(yt)), "test_period": [str(D.asof[D.test].min()), str(D.asof[D.test].max())], "filled_pct": filled,
             "moved_pct": round(float((np.abs(yt) >= 2).mean() * 100), 1),
             "그대로": {"val_mae_pp": round(float(np.abs(yv).mean()), 3), "test": reg_row(np.zeros(len(yt)), yt)}, "variants": {}}
        print(f"\n===== A. {h}일 뒤 변화율 (시험 {r['test_period'][0]} ~ {r['test_period'][1]}, {len(yt)}건, 2% 넘게 움직임 {r['moved_pct']}%)"
              f" 채워진 비율 {filled}", flush=True)
        print(f"  그대로      검증 오차 {r['그대로']['val_mae_pp']} | 시험 {r['그대로']['test']}", flush=True)
        for label, extra in variants.items():
            vp, tp = fit(D, base + extra, D.y, "l1")
            r["variants"][label] = {"val_mae_pp": round(float(np.abs(vp - yv).mean()), 3), "test": reg_row(tp, yt)}
            print(f"  {label:<8} 검증 오차 {r['variants'][label]['val_mae_pp']} | 시험 {r['variants'][label]['test']}", flush=True)
        res["A"][f"{h}일"] = r
        if h == 7:   # B. 값이 바뀔지
            c = (np.abs(D.y) >= 2).astype(float)
            cv, ct = c[D.val] > 0, c[D.test] > 0
            b = {"base_rate_pct": round(float(ct.mean() * 100), 1), "variants": {},
                 "items_changed_pct": {names[i]: round(float(ct[D.item[D.test] == i].mean() * 100), 1) for i in range(len(names))}}
            print(f"\n===== B. 7일 안에 값이 2% 넘게 바뀔지 (시험에서 실제 바뀐 비율 {b['base_rate_pct']}%) 품목별 {b['items_changed_pct']}", flush=True)
            for label, extra in {"지금 요인": [], "+모두": allx}.items():
                vp, tp = fit(D, base + extra, c, "l2")
                said = tp >= np.percentile(vp, 80)   # 검증에서 정한 '상위 20%' 점수
                b["variants"][label] = {"val_auc": auc(vp, cv), "test_auc": auc(tp, ct),
                                        "said_pct": round(float(said.mean() * 100), 1),
                                        "said_changed_pct": round(float(ct[said].mean() * 100), 1) if said.any() else None,
                                        "found_pct": round(float((said & ct).sum() / ct.sum() * 100), 1)}
                print(f"  {label:<8} {b['variants'][label]}", flush=True)
            res["B"] = b
    OUT.write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"\n→ {OUT}")


if __name__ == "__main__":
    main()
