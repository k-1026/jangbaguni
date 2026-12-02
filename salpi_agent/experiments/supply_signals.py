"""정부 수급 조치(보도자료) · 월별 수입량 · 환율 · 돼지 경락 두수를 요인으로 넣으면 예측이 나아지나 (11/30 실험).

실행 (salpi_agent 폴더에서): python -m experiments.supply_signals → experiments/results/supply_signals.json
- 채소 · 과일: 매일 학습(learner.py)과 같은 자료 · 같은 설정 · 같은 시험(최근 1년)에서 지금 모델 vs 요인 더한 모델
- 육류: meat_eval.py 와 같은 시험에서 같은 비교
채점만 하고 모델을 저장 · 교체하지 않음.

미래를 엿보지 않게:
- 보도자료: 발표일(announce_date) 이후에만 앎. memo 에 '재언급'인 줄은 뺌 (같은 조치를 다시 말한 자료)
- 수입량: 그달 실적은 다음 달 16일부터 앎 (관세청 발표가 다음 달 중순)
- 환율: 그날까지 값만
자료: data/raw/1130_supply_policy · data/raw/1130_import_trade · 한국은행 ECOS(ECOS_API_KEY) · 축산물품질평가원(EKAPE_API_KEY)
"""
import csv
import json
import math
import os
from bisect import bisect_right
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path

import numpy as np
import requests

from experiments import fish_eval as F
from experiments import meat_eval as ME
from price import forecast_model as FM
from price import learner as L
from price import seoul_history as SH
from sources import data_sources as ds

RAW = F.REPO / "data" / "raw"
OUT = Path(__file__).resolve().parent / "results" / "supply_signals.json"
POLICY_DAYS = 21          # 발표 뒤 이만큼은 '조치 중'으로 봄 (시작 · 끝 날짜가 있으면 그 기간도)
NEW = {"policy": ["pol_down", "pol_up"], "import": ["imp_yoy"], "fx": ["fx_chg"], "pig": ["pig_cnt"]}


# ---------------------------------------------------------------- 자료 읽기
def _csv(path):
    with open(path, encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))


def policy_events():
    """품목 → [(아는 날, 끝나는 날, effect)] — 재언급 · effect 없는 줄은 뺌, 같은 날 · 품목 · 조치는 하나로."""
    out, seen = defaultdict(list), set()
    for r in _csv(RAW / "1130_supply_policy" / "mafra_2021_2026_final.csv"):
        if "재언급" in (r.get("memo") or "") or r["effect"] not in ("up", "down"):
            continue
        key = (r["announce_date"], r["item"], r["action"])
        if key in seen:
            continue
        seen.add(key)
        known = date.fromisoformat(r["announce_date"])
        end = max(known + timedelta(POLICY_DAYS), date.fromisoformat(r["end_date"]) if r["end_date"] else known)
        out[r["item"]].append((known, end, r["effect"]))
    return out


def imports():
    """품목 → {(연, 월): 수입 kg 합} (2022년에 나뉜 HS 코드는 더해서 이어 붙임). 빈칸만 있는 달은 없음으로."""
    acc = defaultdict(lambda: defaultdict(float))
    has = defaultdict(set)
    for r in _csv(RAW / "1130_import_trade" / "import_monthly.csv"):
        if r["import_kg"] in ("", None):
            continue
        ym = (int(r["ym"][:4]), int(r["ym"][5:7]))
        acc[r["item"]][ym] += float(r["import_kg"])
        has[r["item"]].add(ym)
    return {k: dict(v) for k, v in acc.items()}


def fx_series():
    """원/달러 매매기준율 하루 값 [(날짜, 값)] (한국은행 ECOS 731Y001)."""
    key = os.getenv("ECOS_API_KEY", "").strip()
    url = f"https://ecos.bok.or.kr/api/StatisticSearch/{key}/json/kr/1/5000/731Y001/D/20200101/{date.today():%Y%m%d}/0000001"
    rows = requests.get(url, timeout=60).json()["StatisticSearch"]["row"]
    return [(date(int(x["TIME"][:4]), int(x["TIME"][4:6]), int(x["TIME"][6:])), float(x["DATA_VALUE"])) for x in rows]


def pig_counts(start):
    """돼지 전국 경락 두수 하루 값 [(날짜, 두수)] (축산물품질평가원 pigGrade 의 CTotCnt, 등급 합)."""
    days = [d for d in (start + timedelta(n) for n in range((date.today() - start).days)) if d.weekday() < 5]

    def one(d):
        try:
            items = ds._ekape_get("pigGrade", d)
        except Exception:
            return d, None
        cnt = [float(x["CTotCnt"]) for x in items if x.get("gradeNm") in ds.PIG_GRADES and x.get("CTotCnt") not in (None, "", "0")]
        return d, sum(cnt) if cnt else None
    with ThreadPoolExecutor(4) as pool:
        got = list(pool.map(one, days))
    return [(d, c) for d, c in got if c]


# ---------------------------------------------------------------- 요인 만들기
def _fx_chg(fx, asof):
    """원/달러 28일 변화율(%) — asof 까지 값만."""
    days = [d for d, _ in fx]
    i = bisect_right(days, asof) - 1
    j = bisect_right(days, asof - timedelta(28)) - 1
    return (fx[i][1] / fx[j][1] - 1) * 100 if i >= 0 and j >= 0 else math.nan


def _imp_yoy(series, asof):
    """asof 에 알 수 있는 가장 최근 달의 수입량 ÷ 1년 전 같은 달 (log). 그달 실적은 다음 달 16일부터 앎."""
    if not series:
        return math.nan
    y, m = asof.year, asof.month - (1 if asof.day >= 16 else 2)
    while m < 1:
        y, m = y - 1, m + 12
    now, before = series.get((y, m)), series.get((y - 1, m))
    return math.log((now + 1) / (before + 1)) if now is not None and before is not None and (now + before) > 0 else math.nan


def _policy(events, asof):
    down = sum(1 for k, e, eff in events if k <= asof <= e and eff == "down")
    up = sum(1 for k, e, eff in events if k <= asof <= e and eff == "up")
    return down, up


def _pig(cnts, asof):
    """최근 5거래일 평균 경락 두수 ÷ 그 전 4주 평균 − 1 (%)."""
    days = [d for d, _ in cnts]
    i = bisect_right(days, asof)
    recent, before = [c for _, c in cnts[max(0, i - 5): i]], [c for _, c in cnts[max(0, i - 25): max(0, i - 5)]]
    return (np.mean(recent) / np.mean(before) - 1) * 100 if len(recent) >= 3 and len(before) >= 10 else math.nan


def add_features(D, item_of, pol, imp, fx, pig=None):
    """D.cols 에 새 요인 칸을 붙임 (서울 학습 줄에는 빈 값)."""
    cols = {k: np.full(len(D.y), math.nan) for ks in NEW.values() for k in ks}
    for n, (asof, i) in enumerate(zip(D.asof, D.item)):
        name = D.names[i]
        cols["pol_down"][n], cols["pol_up"][n] = _policy(pol.get(name, []), asof)
        cols["imp_yoy"][n] = _imp_yoy(imp.get(item_of(name)), asof)
        cols["fx_chg"][n] = _fx_chg(fx, asof)
        if pig is not None and "돼지" in name:
            cols["pig_cnt"][n] = _pig(pig, asof)
    D.cols.update(cols)
    for k in cols:
        D.ex_cols[k] = np.full(len(D.ex_y), math.nan)


def _meat_item(name):
    return "돼지고기" if "돼지" in name else "닭고기" if "닭" in name else "소고기"


# ---------------------------------------------------------------- 비교
def compare(D, base_cfg, groups):
    out = {}
    for label, extra in groups.items():
        cfg = {**base_cfg, "features": base_cfg["features"] + extra}
        r = L.evaluate(D, cfg)
        m = r["metrics"]
        out[label] = {k: m[k] for k in ("opposite_pct", "mae_pp", "direction_hit_pct", "stated_hit_pct", "stated_share_pct")}
        out[label]["importance_new"] = {k: r["importance"].get(k) for k in extra}
        print(f"  {label:<14} 전부 채점 방향 {m['direction_hit_pct']:5.1f}% · 정반대 {m['opposite_pct']:5.2f}% · 평균 오차 {m['mae_pp']:5.2f}%p"
              f" · 새 요인 중요도 {out[label]['importance_new']}")
    return out


def main():
    pol, imp, fx = policy_events(), imports(), fx_series()
    print(f"보도자료 조치 {sum(map(len, pol.values()))}건 · 수입 품목 {len(imp)} · 환율 {fx[0][0]} ~ {fx[-1][0]} ({len(fx)}일)")
    res = {}
    series, weather, _ = L.load_data(False)
    for kind in FM.KINDS:
        names, rows = L.build_rows(series, weather, kind)
        D = L.Data(names, rows, SH.rows(names) if kind == "야채" else ())
        add_features(D, lambda n: n, pol, imp, fx)
        cfg = (L.load_json(f"forecast/{FM.KINDS[kind]}.json", None) or {}).get("config") or L.DEFAULT_CONFIG
        print(f"\n===== {kind} (시험 {D.period[0]} ~ {D.period[1]}, {int(D.test.sum())}건) =====")
        res[kind] = compare(D, cfg, {"지금 모델": [], "+보도자료": NEW["policy"], "+수입량": NEW["import"],
                                    "+환율": NEW["fx"], "+셋 다": NEW["policy"] + NEW["import"] + NEW["fx"]})
    mseries = ME.load()
    names, rows = F.build(mseries)
    D = L.Data(names, rows)
    pig = pig_counts(min(r[0] for r in rows) - timedelta(40))
    print(f"\n돼지 경락 두수 {len(pig)}일")
    add_features(D, _meat_item, pol, imp, fx, pig)
    print(f"===== 육류 (시험 {D.period[0]} ~ {D.period[1]}, {int(D.test.sum())}건) =====")
    formula = L.formula_metrics(D)
    print(f"  고정 공식       전부 채점 방향 {formula['direction_hit_pct']:5.1f}% · 정반대 {formula['opposite_pct']:5.2f}% · 평균 오차 {formula['mae_pp']:5.2f}%p")
    res["육류"] = {"고정 공식": {k: formula[k] for k in ("opposite_pct", "mae_pp", "direction_hit_pct")},
                 **compare(D, F.CFG, {"AI (지금 요인)": [], "+수입량 · 환율": NEW["import"] + NEW["fx"],
                                      "+경락 두수": NEW["pig"], "+셋 다": NEW["import"] + NEW["fx"] + NEW["pig"]})}
    OUT.write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"\n→ {OUT}")


if __name__ == "__main__":
    main()
