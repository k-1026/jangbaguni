"""시세 예측 다시 세우기 (11/30 피드백): 요인 온톨로지 × 3가지 방법 × 반복 시험(ralph-loop 식 자동 반복) — 채점만.

실행 (salpi_agent 폴더에서): python -m experiments.ontology_loop [--kinds 야채,과일] → experiments/results/ontology_loop.json
피드백: 정답률 · 오답률 기준의 근거 / 정반대 20% → 8 ~ 10% / 뉴스 키워드 / 온톨로지로 요인별 영향력 / 방법 3가지 / 반복 시험

꼼수를 막는 규칙 (score_methods 와 같음)
- 시험 = 최근 1년, 학습 · 검증과 날짜가 겹치지 않음. 요인 고르기 · 기준(τ) 정하기는 **검증 1년에서만**, 시험은 마지막에 한 번 채점
- 모든 예측을 채점 ("비슷"이라고 한 것도 채점). 정반대를 줄이려고 "비슷"을 늘리면 방향 맞음이 떨어지므로,
  방법 3은 방향 맞음이 지금 모델보다 낮아지지 않는 범위에서만 기준을 올림
- 요인은 모두 그날까지 알 수 있는 값만 (발표일 · 기사 날짜 · 다음 달 16일 수입 통계 등)

온톨로지 (가격에 영향을 주는 것 → 요인 → 자료)
  가격 자체   최근 흐름 · 변동성 · 작년 같은 때              dev trend chg3 volat season        aT 경락 (지금 모델)
  공급(대구)  대구 북부도매 반입량 변화                       vchg                               aT 경락 (지금 모델)
  공급(전국)  전국 도매 반입량 전년 · 평년 대비 · 최근 변화  nv_yoy nv_norm nv_chg              농업관측센터 확정 거래물량 (양파 · 배추 · 무 · 당근 · 감자)
  날씨        비 · 한파 · 폭염 · 날씨 점수                    wx rain cold hot                   기상청 (지금 모델)
  수요 · 달력 명절까지 남은 날 · 월                           to_major month                     (지금 모델)
  정책        값 내리는 · 받치는 정부 조치                     pol_down pol_up                    농식품부 보도자료 343건
  수입        수입량 전년 대비                                imp_yoy                            관세청 (월, 다음 달 16일부터 앎)
  환율        원/달러 28일 변화                               fx_chg                             한국은행 ECOS
  전망        농업관측센터 다음 달 가격 전망 방향             ko_dir                             농업관측 월보 (55건)
  뉴스        기사 수 · 키워드 사전 점수 · 오름/내림/재해 비율  nw_cnt nw_score nw_up nw_down nw_shock  구글 뉴스 키워드 검색 + 키워드 사전 (sources/news_keywords.py)
방법 3가지
  1. 기준선(통계): 그대로(0%) · 고정 공식(평균 회귀 + 반입량 + 날씨) — "이것보다 나아야 의미 있음"
  2. 학습 모델 + 온톨로지 요인 고르기: 요인 묶음을 하나씩 넣어 보고 검증에서 정반대가 0.3%p 넘게 줄고 평균 오차가 늘지 않으면 남김, 더 나아지지 않을 때까지 반복
  3. 비용을 따지는 방향 판정: 2의 예측값에 "이만큼(τ) 넘게 움직일 때만 오를/내릴" 기준.
     τ 는 검증에서 '정반대 1번 = 놓침 r번만큼 손해'(r = 1 · 2 · 3 · 4)로 본 손해가 가장 작은 값 → r 이 기준의 근거 (팀이 정함)
"""
import argparse
import csv
import json
import math
import re
import sys
import time
from bisect import bisect_left, bisect_right
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path

import numpy as np

from experiments import supply_signals as SS
from price import forecast_model as FM
from price import learner as L
from price import seoul_history as SH
from sources import news_keywords as NK

RAW = SS.RAW
OUT = Path(__file__).resolve().parent / "results" / "ontology_loop.json"
GROUPS = {
    "정책": ["pol_down", "pol_up"], "수입": ["imp_yoy"], "환율": ["fx_chg"],
    "전국 반입량": ["nv_yoy", "nv_norm", "nv_chg"], "관측 전망": ["ko_dir"], "뉴스": ["nw_cnt", "nw_score", "nw_up", "nw_down", "nw_shock"],
}
EXISTING = {"가격 자체": ["dev", "trend", "chg3", "chg7", "volat", "season"], "공급(대구)": ["vchg"], "날씨": ["wx", "rain", "cold", "hot"],
            "수요 · 달력": ["to_major", "month"]}
NV_FILES = {"확정 거래물량 양파, 마늘.csv": {"양파": r"양파"}, "확정 거래물량 배추.csv": {"배추": r"배추"},
            "확정 거래물량 무, 당근.csv": {"무": r"무$", "당근": r"당근"}, "확정 거래물량 감자.csv": {"감자": r"감자"}}


# ---------------------------------------------------------------- 새 자료
def national_volume():
    """품목 → 날짜순 [(날짜, 반입량, 전년, 평년)] — 전국 도매시장 확정 거래물량 (하위 품종을 더함)."""
    acc = defaultdict(lambda: defaultdict(lambda: [0.0, 0.0, 0.0]))
    for fname, items in NV_FILES.items():
        with open(RAW / "1130_krei_center" / fname, encoding="cp949") as f:
            rows = csv.reader(f)
            next(rows)
            for r in rows:
                try:
                    d = date.fromisoformat(r[0][:10])
                except ValueError:
                    continue
                for item, pat in items.items():
                    if re.search(pat, r[1]):
                        for k, col in enumerate((2, 4, 8)):
                            v = (r[col] or "").replace(",", "")
                            if v:
                                acc[item][d][k] += float(v)
    return {i: sorted((d, *v) for d, v in days.items() if v[0] > 0) for i, days in acc.items()}


def _nv(series, asof):
    """전국 반입량: 최근 7일 합 ÷ 전년 같은 7일 · ÷ 평년, 최근 7일 ÷ 그 전 21일 (log). 그날까지만."""
    if not series:
        return math.nan, math.nan, math.nan
    days = [s[0] for s in series]
    j = bisect_right(days, asof)
    i7, i28 = bisect_left(days, asof - timedelta(6)), bisect_left(days, asof - timedelta(27))
    last7, prev = series[i7:j], series[i28:i7]
    if len(last7) < 3 or len(prev) < 8:
        return math.nan, math.nan, math.nan
    now = sum(s[1] for s in last7)
    ly, norm = sum(s[2] for s in last7), sum(s[3] for s in last7)
    lg = lambda a, b: math.log(a / b) if a > 0 and b > 0 else math.nan
    return lg(now, ly), lg(now, norm), lg(now / len(last7), sum(s[1] for s in prev) / len(prev))


def outlook():
    """품목 → {(연, 월): -1/0/1} 농업관측 월보 다음 달 가격 전망 (전년 대비 상승 · 비슷 · 하락). 그 달 1일부터 앎으로 봄."""
    out = defaultdict(dict)
    with open(RAW / "1130_krei_outlook" / "krei_price_outlook.csv", encoding="utf-8-sig") as f:
        for r in csv.DictReader(f):
            y, m = map(int, r["호"].split("-"))
            out[r["품목"]][(y, m)] = 1 if "상승" in r["전년대비"] else -1 if "하락" in r["전년대비"] else 0
    return out


def news():
    """품목 → 날짜순 [(날짜, 사전 점수, 오름, 내림, 재해)] 기사 하나씩 (같은 제목은 한 번). 사전은 학습 기간 기사로만 만든 것 (news_dict.py)."""
    kd = NK.load_dict()
    if not kd:
        print("  ! 키워드 사전이 없어요 → python -m experiments.news_dict 먼저", flush=True)
        return {}
    path = RAW / "1130_news_keywords" / "news.jsonl"
    if not path.exists():
        return {}
    done = defaultdict(set)   # 받은 주 (받기 전인 주는 '기사 없음'이 아니라 '모름'으로)
    for line in open(path.parent / "done.txt", encoding="utf-8"):
        i, w = line.strip().split("|")
        done[i].add(w)
    NEWS_DONE.update(done)
    seen, out = set(), defaultdict(list)
    for line in open(path, encoding="utf-8"):
        r = json.loads(line)
        key = (r["item"], r["title"])
        if key in seen:
            continue
        seen.add(key)
        out[r["item"]].append((date.fromisoformat(r["date"]), *NK.score_titles([r["title"]], r["item"], kd)))
    return {k: sorted(v) for k, v in out.items()}


NEWS_DONE = {}


def _nw(arts, asof, item):
    """최근 7일 기사 수 (log1p) · 사전 점수 평균 · 오름 · 내림 · 재해 비율 — 기사 날짜가 asof 이하인 것만."""
    nan5 = (math.nan,) * 5
    if arts is None:
        return nan5
    if not ({(asof - timedelta(asof.weekday() + 7 * k)).isoformat() for k in (0, 1)} <= NEWS_DONE.get(item, set())):
        return nan5   # 이 주 · 지난주를 아직 안 받음
    days = [a[0] for a in arts]
    w = arts[bisect_left(days, asof - timedelta(6)): bisect_right(days, asof)]
    n = len(w)
    if not n:
        return 0.0, 0.0, 0.0, 0.0, 0.0
    return (math.log1p(n), *(sum(a[k] for a in w) / n for k in (1, 2, 3, 4)))


def add_features(D, src):
    new = [k for ks in GROUPS.values() for k in ks]
    cols = {k: np.full(len(D.y), math.nan) for k in new}
    for n, (asof, i) in enumerate(zip(D.asof, D.item)):
        name = D.names[i]
        cols["pol_down"][n], cols["pol_up"][n] = SS._policy(src["pol"].get(name, []), asof)
        cols["imp_yoy"][n] = SS._imp_yoy(src["imp"].get(name), asof)
        cols["fx_chg"][n] = SS._fx_chg(src["fx"], asof)
        cols["nv_yoy"][n], cols["nv_norm"][n], cols["nv_chg"][n] = _nv(src["nv"].get(name), asof)
        cols["ko_dir"][n] = src["ko"].get(name, {}).get((asof.year, asof.month), math.nan)
        if src["nw"]:
            cols["nw_cnt"][n], cols["nw_score"][n], cols["nw_up"][n], cols["nw_down"][n], cols["nw_shock"][n] = _nw(src["nw"].get(name, []), asof, name)
    D.cols.update(cols)
    for k in cols:
        D.ex_cols[k] = np.full(len(D.ex_y), math.nan)
    return {g: round(float(np.mean(~np.isnan(cols[ks[0]][D.test])) * 100)) for g, ks in GROUPS.items()}


# ---------------------------------------------------------------- 채점
def metrics(pred, act, half, said=None):
    """said: 방향 판정 (−1/0/1). 없으면 예측값의 ±2% 로. 평균 오차는 늘 예측값으로."""
    a = np.where(act >= FM.BAND, 1, np.where(act <= -FM.BAND, -1, 0))
    p = said if said is not None else np.where(pred >= FM.BAND, 1, np.where(pred <= -FM.BAND, -1, 0))
    return {"n": int(len(act)), "opposite_pct": round(float(((p * a) == -1).mean() * 100), 2),
            "direction_hit_pct": round(float((p == a).mean() * 100), 1), "mae_pp": round(float(np.abs(pred - act).mean()), 3),
            "said_up_down_pct": round(float((p != 0).mean() * 100), 1),
            "said_hit_pct": round(float((p[p != 0] == a[p != 0]).mean() * 100), 1) if (p != 0).any() else None,
            "range_hit_pct": round(float((np.abs(act - pred) <= half).mean() * 100), 1),
            "within3_pct": round(float((np.abs(pred - act) <= 3).mean() * 100), 1)}


def fit_predict(D, cfg, train_mask, es_mask, pred_masks):
    """train_mask 로 학습 (나무 수는 es_mask 로 고름) → pred_masks 마다 예측."""
    X = D.X(cfg["features"])
    probe = L._gbdt(cfg).fit(*D.train(train_mask, cfg), X[es_mask], D.y[es_mask])
    return [probe.predict(X[m]) for m in pred_masks], probe


def ralph_select(D, base_cfg, log):
    """검증 1년에서 요인 묶음 넣기를 반복 (더 나아지지 않을 때까지). 학습 = fit, 나무 수 = 검증 앞쪽 절반."""
    val_days = D.asof[D.val]
    mid = np.sort(val_days)[len(val_days) // 2]
    es = D.val & (D.asof <= mid)
    sel = D.val & (D.asof > mid)
    def run(cfg):
        (p,), _ = fit_predict(D, cfg, D.fit, es, [sel])
        return metrics(p, D.y[sel], np.full(sel.sum(), 1e9))
    cfg, best = dict(base_cfg), run(base_cfg)
    log.append({"step": 0, "groups": [], "val": best})
    print(f"    시작 (검증 뒤쪽 반년): 정반대 {best['opposite_pct']}% · 오차 {best['mae_pp']}%p", flush=True)
    chosen, left, step = [], [g for g in GROUPS if any(not np.all(np.isnan(D.cols[k])) for k in GROUPS[g])], 0
    while left:
        step += 1
        tries = []
        for g in left:
            c = {**cfg, "features": cfg["features"] + GROUPS[g]}
            m = run(c)
            tries.append((g, c, m))
            print(f"    {step}회 +{g:<6} 정반대 {m['opposite_pct']}% · 오차 {m['mae_pp']}%p", flush=True)
        ok = [t for t in tries if t[2]["opposite_pct"] <= best["opposite_pct"] - L.PROMOTE_OPP and t[2]["mae_pp"] <= best["mae_pp"]]
        log.append({"step": step, "tried": {g: m for g, _, m in tries}, "kept": ok[0][0] if ok else None})
        if not ok:
            break
        g, cfg, best = min(ok, key=lambda t: t[2]["opposite_pct"])
        chosen.append(g)
        left.remove(g)
    return cfg, chosen


def _rank(x):
    return np.argsort(np.argsort(x)).astype(float)


def factor_corr(D, feats):
    """요인마다 다음 주 변화(y)와의 순위 상관(Spearman) — 학습 기간(fit)만, 값이 있는 줄만. 상관은 '같이 움직이나'일 뿐 원인 · 기여가 아님."""
    out = {}
    for f in feats:
        if f == "item":
            continue
        x, y = D.cols[f][D.fit], D.y[D.fit]
        k = ~np.isnan(x)
        if k.sum() < 200 or np.std(x[k]) == 0:
            continue
        out[f] = {"rho": round(float(np.corrcoef(_rank(x[k]), _rank(y[k]))[0, 1]), 3), "n": int(k.sum())}
    return dict(sorted(out.items(), key=lambda kv: -abs(kv[1]["rho"])))


def ralph_drop(D, cfg, log):
    """약한 요인 빼기: 지금 요인을 하나씩 빼 보고, 검증 뒤쪽 반년에서 정반대가 0.1%p 넘게 늘지 않고 평균 오차가 0.02%p 넘게 늘지 않으면 뺌
    (가장 덜 나빠지는 것부터). 더 뺄 게 없을 때까지 반복. 품목 · 4주 평균과 차이(LOCKED)는 늘 둠."""
    val_days = D.asof[D.val]
    mid = np.sort(val_days)[len(val_days) // 2]
    es, sel = D.val & (D.asof <= mid), D.val & (D.asof > mid)
    def run(c):
        (p,), _ = fit_predict(D, c, D.fit, es, [sel])
        return metrics(p, D.y[sel], np.full(sel.sum(), 1e9))
    best, dropped, step = run(cfg), [], 0
    while True:
        step += 1
        tries = []
        for f in [f for f in cfg["features"] if f not in L.LOCKED]:
            c = {**cfg, "features": [x for x in cfg["features"] if x != f]}
            m = run(c)
            tries.append((f, c, m))
            print(f"    빼기 {step}회 −{f:<9} 정반대 {m['opposite_pct']}% · 오차 {m['mae_pp']}%p", flush=True)
        ok = [t for t in tries if t[2]["opposite_pct"] <= best["opposite_pct"] + 0.1 and t[2]["mae_pp"] <= best["mae_pp"] + 0.02]
        log.append({"drop_step": step, "base": best, "tried": {f: m for f, _, m in tries}, "dropped": ok[0][0] if ok else None})
        if not ok:
            return cfg, dropped
        f, cfg, best = min(ok, key=lambda t: (t[2]["opposite_pct"], t[2]["mae_pp"]))
        dropped.append(f)


def permutation_influence(D, cfg, model, groups):
    """온톨로지 영향력: 시험에서 그 묶음 값을 섞으면 평균 오차 · 정반대가 얼마나 나빠지나 (클수록 영향 큼)."""
    rng = np.random.default_rng(0)
    X = D.X(cfg["features"])[D.test]
    act = D.y[D.test]
    base = metrics(model.predict(X), act, np.full(len(act), 1e9))
    out = {}
    for g, ks in groups.items():
        idx = [cfg["features"].index(k) for k in ks if k in cfg["features"]]
        if not idx:
            continue
        Xp = X.copy()
        perm = rng.permutation(len(Xp))
        Xp[:, idx] = Xp[perm][:, idx]
        m = metrics(model.predict(Xp), act, np.full(len(act), 1e9))
        out[g] = {"mae_up_pp": round(m["mae_pp"] - base["mae_pp"], 3), "opposite_up_pp": round(m["opposite_pct"] - base["opposite_pct"], 2)}
    return dict(sorted(out.items(), key=lambda kv: -kv[1]["mae_up_pp"]))


def run_kind(kind, series, weather, src):
    t0 = time.time()
    names, rows = L.build_rows(series, weather, kind)
    D = L.Data(names, rows, SH.rows(names) if kind == "야채" else ())
    filled = add_features(D, src)
    base_cfg = (L.load_json(f"forecast/{FM.KINDS[kind]}.json", None) or {}).get("config") or L.DEFAULT_CONFIG
    print(f"\n===== {kind} 시험 {D.period} ({int(D.test.sum())}건) · 시험 줄 중 새 요인이 있는 비율 {filled}", flush=True)
    act = D.y[D.test]
    flat = np.full(len(act), 1e9)
    res = {"period": D.period, "n_test": int(D.test.sum()), "filled_pct": filled, "base_features": base_cfg["features"]}

    # 방법 1: 기준선
    res["방법1 그대로(0%)"] = metrics(np.zeros(len(act)), act, flat)
    res["방법1 고정 공식"] = metrics(D.formula[D.test], act, flat)
    # 지금 모델 (같은 시험)
    (p_now_val, p_now), _ = fit_predict(D, base_cfg, D.fit, D.val, [D.val, D.test])   # 세 방법 모두 같은 학습(fit) · 나무 수(val) · 시험
    res["지금 모델"] = metrics(p_now, act, flat)
    print(f"  그대로 {res['방법1 그대로(0%)']}\n  고정 공식 {res['방법1 고정 공식']}\n  지금 모델 {res['지금 모델']}", flush=True)

    # 방법 2: 온톨로지 요인 고르기 (검증에서만) → 시험 한 번
    log = []
    res["요인 상관(학습 기간, Spearman)"] = factor_corr(D, base_cfg["features"] + [k for ks in GROUPS.values() for k in ks])
    print(f"  상관 {res['요인 상관(학습 기간, Spearman)']}", flush=True)
    cfg, chosen = ralph_select(D, base_cfg, log)
    cfg, dropped = ralph_drop(D, cfg, log)
    res["방법2 뺀 요인"] = dropped
    print(f"  뺀 요인 {dropped} → 남은 요인 {cfg['features']}", flush=True)
    (p_val, p_test), model = fit_predict(D, cfg, D.fit, D.val, [D.val, D.test])
    res["방법2 고른 요인"] = chosen
    res["방법2 최종 요인"] = cfg["features"]
    res["방법2 학습 모델 + 요인"] = metrics(p_test, act, flat)
    res["ralph_log"] = log
    print(f"  방법2 (+{chosen}) {res['방법2 학습 모델 + 요인']}", flush=True)

    # 방법 3: 비용을 따지는 방향 판정 — "정반대 1번 = 놓침 r번만큼 손해"일 때 검증 손해(r × 정반대 + 그 밖의 틀림)가 가장 작은 τ
    # (r = 1 이면 그냥 틀린 수를 줄이는 것, r 이 클수록 정반대를 더 피함. r 은 팀이 정하는 손해 비율 = 기준의 근거)
    # 지금 화면 모델의 예측값에 적용 (대표 숫자 · npz 의 p_val/p_test), 방법 2 요인 모델에도 같은 방식으로 (m2_*)
    yv = D.y[D.val]

    def cost_rules(pv, pt, label):
        grid = []
        for tau in np.arange(2.0, 10.01, 0.5):
            said = np.where(pv >= tau, 1, np.where(pv <= -tau, -1, 0))
            grid.append((float(tau), metrics(pv, yv, np.full(len(yv), 1e9), said)))
        out = {}
        for r in (1, 2, 3, 4):
            tau = min(grid, key=lambda g: r * g[1]["opposite_pct"] + (100 - g[1]["direction_hit_pct"] - g[1]["opposite_pct"]))[0]
            said = np.where(pt >= tau, 1, np.where(pt <= -tau, -1, 0))
            out[f"r={r}"] = {"tau": tau, **metrics(pt, act, flat, said)}
            print(f"  {label} r={r} τ={tau} {out[f'r={r}']}", flush=True)
        return grid, out

    grid, res["방법3 비용 비율별"] = cost_rules(p_now_val, p_now, "방법3(지금 모델)")
    res["방법3 τ 후보(검증)"] = {f"{t:g}": {k: m[k] for k in ("opposite_pct", "direction_hit_pct", "said_up_down_pct", "said_hit_pct")} for t, m in grid}
    _, res["방법3 비용 비율별 (방법2 요인 모델)"] = cost_rules(p_val, p_test, "방법3(방법2 요인)")
    np.savez(OUT.with_name(f"ontology_loop_{FM.KINDS[kind]}.npz"), p_val=p_now_val, y_val=yv, p_test=p_now, y_test=act,
             item_val=D.item[D.val], item_test=D.item[D.test], m2_val=p_val, m2_test=p_test,
             asof_test=np.array([d.isoformat() for d in D.asof[D.test]]))

    res["온톨로지 영향력(시험, 섞었을 때 나빠지는 만큼)"] = permutation_influence(D, cfg, model, {**EXISTING, **GROUPS})
    print(f"  영향력 {res['온톨로지 영향력(시험, 섞었을 때 나빠지는 만큼)']}", flush=True)
    res["seconds"] = round(time.time() - t0)
    return res


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--kinds", default="야채,과일")
    ap.add_argument("--no-news", action="store_true", help="뉴스를 다 받기 전")
    args = ap.parse_args()
    src = {"pol": SS.policy_events(), "imp": SS.imports(), "fx": SS.fx_series(), "nv": national_volume(), "ko": outlook(), "nw": {} if args.no_news else news()}
    print(f"자료: 전국 반입량 {[(k, len(v)) for k, v in src['nv'].items()]} · 관측 전망 {len(src['ko'])}품목 · 뉴스 {sum(map(len, src['nw'].values()))}건", flush=True)
    series, weather, _ = L.load_data(False)
    out = {k: run_kind(k, series, weather, src) for k in args.kinds.split(",")}
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1, default=str), encoding="utf-8")
    print(f"→ {OUT}", flush=True)


if __name__ == "__main__":
    main()
