"""산지 날씨를 넣으면 예측이 나아지나 (11/30) — 지금은 대구 날씨만 씀. 채점만, 화면 모델 그대로.

실행 (salpi_agent 폴더에서): python -m experiments.origin_weather [--fetch-only] → experiments/results/origin_weather.json
근거: aT 2026 가격예측 해커톤 2위 팀 · KREI(2026-11) 가 '산지 지역 날씨'를 신선 농산물 예측의 핵심 자료로 꼽음.
자료: 기상청 ASOS 일자료 (KMA_ASOS_API_KEY), 품목별 주산지에 가까운 관측소 1 ~ 2곳 → data/raw/1130_origin_weather/<지점>.csv 에 받아 둠
  ※ 주산지 · 관측소 짝은 널리 알려진 주산지를 기준으로 사람이 정한 것 (ORIGIN). 계절마다 산지가 바뀌는 품목(배추 · 무 · 감자)은 두 곳 평균
요인 (그날까지 값만, 관측소 평균): 7일 비 합 · 28일 비 합 · 7일 한파 일수(최저 ≤ −3) · 7일 폭염 일수(최고 ≥ 33) · 7일 평균 최저기온
비교 (같은 학습 · 검증 뒤쪽 반년에서 판단 · 시험 1년은 확인): 지금 모델 / + 산지 날씨 / 대구 날씨를 산지 날씨로 바꿈
"""
import argparse
import csv
import json
import math
import sys
import time
from datetime import date, timedelta
from pathlib import Path

import numpy as np

from experiments import ontology_loop as O
from price import forecast_model as FM
from price import learner as L
from price import seoul_history as SH
from sources import data_sources as ds

DIR = O.RAW / "1130_origin_weather"
OUT = Path(__file__).resolve().parent / "results" / "origin_weather.json"
START = date(2021, 1, 1)
# 품목 → 주산지에 가까운 ASOS 지점 번호 (수입 과일 바나나 · 키위 · 레몬은 없음)
ORIGIN = {
    "양파": [165, 285], "대파": [261], "배추": [261, 100], "무": [188, 100], "양배추": [184, 100], "감자": [100, 288], "당근": [188],
    "애호박": [192], "오이": [232, 137], "청양고추": [288, 192], "깻잎": [238, 288], "상추": [203], "시금치": [138, 295],
    "토마토": [159, 236], "가지": [203],
    "사과": [272, 136], "배": [156], "감귤": [189], "포도": [281, 137], "단감": [155, 192], "딸기": [236, 192], "수박": [155], "참외": [279],
}
NEW = ["ow_rain", "ow_rain28", "ow_cold", "ow_hot", "ow_tmin"]
DAEGU = ["wx", "rain", "cold", "hot"]


def fetch_station(stn):
    """지점 하나의 일자료 2021-01-01 ~ 어제 → CSV (이미 있으면 마지막 날 다음부터 이어 받음). → 지점 이름"""
    path = DIR / f"{stn}.csv"
    rows = list(csv.reader(open(path, encoding="utf-8")))[1:] if path.exists() else []
    start = date.fromisoformat(rows[-1][0]) + timedelta(1) if rows else START
    end = date.today() - timedelta(1)
    name = rows[-1][4] if rows else ""
    url = ds.os.getenv("KMA_ASOS_ENDPOINT", "https://apis.data.go.kr/1360000/AsosDalyInfoService") + "/getWthrDataList"
    page = 1
    while start <= end:
        body = ds._get_json(url, {"dataType": "JSON", "dataCd": "ASOS", "dateCd": "DAY", "pageNo": page, "numOfRows": 900,
                                  "startDt": start.strftime("%Y%m%d"), "endDt": end.strftime("%Y%m%d"), "stnIds": stn},
                            "KMA_ASOS_API_KEY")["response"]["body"]
        items = ds._items(body)
        for r in items:
            rows.append([r["tm"], r.get("sumRn") or "0", r.get("minTa") or "", r.get("maxTa") or "", r.get("stnNm") or ""])
            name = r.get("stnNm") or name
        if page * 900 >= int(body.get("totalCount") or 0) or not items:
            break
        page += 1
        time.sleep(0.3)
    DIR.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(["date", "rain_mm", "min_temp", "max_temp", "station"])
        w.writerows(rows)
    return name, len(rows)


def load_station(stn):
    out = {}
    for d, rain, lo, hi, _ in list(csv.reader(open(DIR / f"{stn}.csv", encoding="utf-8")))[1:]:
        out[date.fromisoformat(d)] = (float(rain or 0), float(lo) if lo else None, float(hi) if hi else None)
    return out


def _feat(w, asof):
    d7 = [w[d] for d in (asof - timedelta(k) for k in range(7)) if d in w]
    d28 = [w[d] for d in (asof - timedelta(k) for k in range(28)) if d in w]
    if len(d7) < 5 or len(d28) < 20:
        return None
    lows = [x[1] for x in d7 if x[1] is not None]
    return (sum(x[0] for x in d7), sum(x[0] for x in d28), float(sum(1 for x in d7 if x[1] is not None and x[1] <= -3)),
            float(sum(1 for x in d7 if x[2] is not None and x[2] >= 33)), sum(lows) / len(lows) if lows else math.nan)


def add_features(D, wx):
    cols = {k: np.full(len(D.y), math.nan) for k in NEW}
    for n, (asof, i) in enumerate(zip(D.asof, D.item)):
        fs = [f for f in (_feat(wx[s], asof) for s in ORIGIN.get(D.names[i], [])) if f]
        if fs:
            for k, v in zip(NEW, np.nanmean(np.array(fs, dtype=float), axis=0)):
                cols[k][n] = v
    D.cols.update(cols)
    for k in cols:
        D.ex_cols[k] = np.full(len(D.ex_y), math.nan)
    return round(float(np.mean(~np.isnan(cols["ow_rain"][D.test])) * 100))


def score(p, y):
    m = O.metrics(p, y, np.full(len(y), 1e9))
    k = (p != 0) & (y != 0)
    return {"three_hit_pct": m["direction_hit_pct"], "up_down_hit_pct": round(float(((p[k] > 0) == (y[k] > 0)).mean() * 100), 1),
            "opposite_pct": m["opposite_pct"], "all_wrong_pct": round(100 - m["direction_hit_pct"], 1),
            "said_pct": m["said_up_down_pct"], "mae_pp": m["mae_pp"]}


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--fetch-only", action="store_true")
    args = ap.parse_args()
    stations = sorted({s for v in ORIGIN.values() for s in v})
    names = {}
    for s in stations:
        names[s], n = fetch_station(s)
        print(f"지점 {s} {names[s]} {n}일", flush=True)
    if args.fetch_only:
        return
    wx = {s: load_station(s) for s in stations}
    series, weather, _ = L.load_data(False)
    out = {"stations": names, "origin": {k: [names[s] for s in v] for k, v in ORIGIN.items()}}
    for kind in FM.KINDS:
        nm, rows = L.build_rows(series, weather, kind)
        D = L.Data(nm, rows, SH.rows(nm) if kind == "야채" else ())
        filled = add_features(D, wx)
        cfg = (L.load_json(f"forecast/{FM.KINDS[kind]}.json", None) or {}).get("config") or L.DEFAULT_CONFIG
        vd = np.sort(D.asof[D.val])
        mid = vd[len(vd) // 2]
        es, sel = D.val & (D.asof <= mid), D.val & (D.asof > mid)
        base = cfg["features"]
        variants = {"지금 모델": base, "+ 산지 날씨": base + NEW, "대구 날씨 → 산지 날씨": [f for f in base if f not in DAEGU] + NEW,
                    "날씨 없음": [f for f in base if f not in DAEGU]}
        out[kind] = {"filled_pct": filled, "corr": O.factor_corr(D, NEW)}
        print(f"\n===== {kind} · 시험 줄 중 산지 날씨가 있는 비율 {filled}% · 상관 {out[kind]['corr']}", flush=True)
        for label, feats in variants.items():
            c = {**cfg, "features": feats}
            (pv,), _ = O.fit_predict(D, c, D.fit, es, [sel])
            (pt,), _ = O.fit_predict(D, c, D.fit, D.val, [D.test])
            out[kind][label] = {"val": score(pv, D.y[sel]), "test": score(pt, D.y[D.test])}
            print(f"  {label:<14} 검증 {out[kind][label]['val']}\n  {'':<14} 시험 {out[kind][label]['test']}", flush=True)
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"→ {OUT}", flush=True)


if __name__ == "__main__":
    main()
