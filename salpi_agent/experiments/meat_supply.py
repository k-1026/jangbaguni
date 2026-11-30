"""고기 예측에 하루 단위 공급 자료(도축 두수 · 수입 신고 무게)를 넣으면 나아지나 (11/30 실험, 채점만).

실행 (salpi_agent 폴더에서): python -m experiments.meat_supply → experiments/results/meat_supply.json
- 시험: meat_eval.py · supply_signals.py 와 같은 시험(최근 1년), 같은 설정 F.CFG
- 채점: 범위 적중 · 오를/내릴 (모든 예측 채점, 찍기와 나란히) — 화면과 같은 기준
자료 (미래를 엿보지 않게 모두 '그날까지'만 씀)
- 도축실적: data/raw/1130_krei_center 도축실적 (포유류 · 가금류) — 2016-10 ~, 하루 단위 두수 (소 소계 · 돼지 소계 · 닭 소계)
- 수입축산물이력: data/raw/1130_mafra_slaughter/import_meat.csv.gz — 2021-01 ~, 수입 신고일(IMPORT_DE)별 무게(WT, kg)
"""
import csv
import gzip
import json
import math
import sys
from bisect import bisect_right
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path

import numpy as np

from experiments import fish_eval as F
from experiments import meat_eval as ME
from price import learner as L

RAW = F.REPO / "data" / "raw"
OUT = Path(__file__).resolve().parent / "results" / "meat_supply.json"
NEW = {"slau": ["slau_chg", "slau_yoy"], "imp": ["imp_chg", "imp_yoy"]}
KIND = ("소", "돼지", "닭")


def kind_of(name):
    return "돼지" if "돼지" in name else "닭" if ("닭" in name or "계란" in name) else "소"


def slaughter():
    """축종 → [(날짜, 두수)] 하루 값 (KREI 도축실적, 0 · 빈칸인 날 뺌)."""
    out = {k: [] for k in KIND}
    for fname, cols in (("도축실적 (포유류).csv", {"소": 5, "돼지": 7}), ("도축실적 (가금류).csv", {"닭": 9})):
        with open(RAW / "1130_krei_center" / fname, encoding="cp949") as f:
            for r in list(csv.reader(f))[1:]:
                try:
                    d = date.fromisoformat(r[0][:10])
                except ValueError:
                    continue   # 마지막 '기간 합계' 줄
                for k, i in cols.items():
                    v = r[i].replace(",", "")
                    if v not in ("", "-", "0"):
                        out[k].append((d, float(v)))
    return {k: sorted(v) for k, v in out.items()}


def imports():
    """축종 → [(날짜, kg)] 수입 신고일별 무게 합 (품목명에 소 · 돼지 · 닭이 들어간 줄)."""
    acc = {k: defaultdict(float) for k in KIND}
    with gzip.open(RAW / "1130_mafra_slaughter" / "import_meat.csv.gz", "rt", encoding="utf-8-sig") as f:
        for r in csv.DictReader(f):
            nm, de = r["PRDLST_NM"], r["IMPORT_DE"]
            k = "돼지" if "돼지" in nm else "닭" if "닭" in nm else "소" if nm.startswith("소") else None
            if k and len(de) == 8 and r["WT"]:
                acc[k][date(int(de[:4]), int(de[4:6]), int(de[6:]))] += float(r["WT"])
    return {k: sorted(v.items()) for k, v in acc.items()}


def _window(s, asof, back, days):
    """asof 까지(포함) 값 중 [asof-back-days, asof-back) 기간의 합 · 날 수."""
    ds = [d for d, _ in s]
    i, j = bisect_right(ds, asof - timedelta(back + days)), bisect_right(ds, asof - timedelta(back))
    return sum(v for _, v in s[i:j]), j - i


def _chg(s, asof, recent, before):
    """최근 recent일 하루 평균 ÷ 그 전 before일 하루 평균 − 1 (%)."""
    a, na = _window(s, asof + timedelta(1), 0, recent)
    b, nb = _window(s, asof + timedelta(1), recent, before)
    return (a / na) / (b / nb) * 100 - 100 if na >= 3 and nb >= 10 and b > 0 else math.nan


def _yoy(s, asof, days=28):
    """최근 days일 합 ÷ 1년 전 같은 days일 합 (log)."""
    a, na = _window(s, asof + timedelta(1), 0, days)
    b, nb = _window(s, asof + timedelta(1), 364, days)
    return math.log(a / b) if na >= days // 3 and nb >= days // 3 and a > 0 and b > 0 else math.nan


def add_features(D, sl, im):
    cols = {k: np.full(len(D.y), math.nan) for ks in NEW.values() for k in ks}
    for n, (asof, i) in enumerate(zip(D.asof, D.item)):
        k = kind_of(D.names[i])
        cols["slau_chg"][n], cols["slau_yoy"][n] = _chg(sl[k], asof, 7, 28), _yoy(sl[k], asof)
        cols["imp_chg"][n], cols["imp_yoy"][n] = _chg(im[k], asof, 14, 56), _yoy(im[k], asof)
    D.cols.update(cols)
    for k in cols:
        D.ex_cols[k] = np.full(len(D.ex_y), math.nan)
    return {k: round(float(np.mean(~np.isnan(v[D.test])) * 100)) for k, v in cols.items()}


KEYS = ("range_hit_pct", "range_guess_pct", "range_half_pct", "up_down_hit_pct", "up_down_guess_pct", "mae_pp", "opposite_pct")


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    sl, im = slaughter(), imports()
    for k in KIND:
        print(f"{k}: 도축 {sl[k][0][0]} ~ {sl[k][-1][0]} ({len(sl[k])}일) · 수입 {im[k][0][0] if im[k] else '-'} ~ {im[k][-1][0] if im[k] else '-'} ({len(im[k])}일)", flush=True)
    names, rows = F.build(ME.load())
    D = L.Data(names, rows)
    filled = add_features(D, sl, im)
    print(f"시험 {D.period[0]} ~ {D.period[1]} ({int(D.test.sum())}건) · 시험 줄 중 값이 있는 비율 {filled}", flush=True)
    res = {"period": D.period, "n_test": int(D.test.sum()), "filled_pct": filled, "groups": {}}
    for label, extra in {"AI (지금 요인)": [], "+도축 두수": NEW["slau"], "+수입 무게": NEW["imp"], "+둘 다": NEW["slau"] + NEW["imp"]}.items():
        r = L.evaluate(D, {**F.CFG, "features": F.CFG["features"] + extra})
        m = r["metrics"]
        res["groups"][label] = {**{k: m.get(k) for k in KEYS}, "importance_new": {k: r["importance"].get(k) for k in extra},
                                "items": {n: {k: v.get(k) for k in ("up_down_hit_pct", "range_hit_pct", "mae_pp")} for n, v in r["items"].items()}}
        print(f"  {label:<12} 범위 적중 {m.get('range_hit_pct')}% (찍기 {m.get('range_guess_pct')}, ±{m.get('range_half_pct')}%) · "
              f"오를/내릴 {m.get('up_down_hit_pct')}% (찍기 {m.get('up_down_guess_pct')}) · 오차 {m.get('mae_pp')}%p · 새 요인 중요도 {res['groups'][label]['importance_new']}", flush=True)
    OUT.write_text(json.dumps(res, ensure_ascii=False, indent=1, default=str), encoding="utf-8")
    print(f"→ {OUT}")


if __name__ == "__main__":
    main()
