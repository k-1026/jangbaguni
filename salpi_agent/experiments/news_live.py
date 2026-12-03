"""뉴스 2년 치로 ① 뉴스 보정을 학습 → 시험 1년 · 실전 기록에서 방향 지표 · 범위 지표 채점 (11/30).

실행 (salpi_agent 폴더에서): python -m experiments.news_live → experiments/results/news_live.json
자료: data/raw/1130_news_ontology (뉴스 2024-12 ~ 2026-11), 실전 = forecast_log (사이트에 실제로 나간 예측, 7일 뒤 채점)

나누기 (미래 엿보기 막기)
- 모델: 지금 모델과 같은 학습 / 검증 1년 / 시험 1년 (score_methods.set_masks)
- ① 뉴스 보정: 검증 1년에서 '다음 주 변화 = a·모델 예측 + b·7일 기사 수 + c·7일 논조 + d·기사 급증 + e' (숫자 5개라 과하게 맞추기 어려움)
- 임계값(80/10) · 범위 폭(80%)도 검증 1년에서만 정하고, 시험 1년과 실전 기록은 채점만
지표
- 방향: 정답률(오를 · 비슷 · 내릴 ±2% 세 갈래, 모든 예측) · 정반대(오른다 → −2% 넘게 내림, 반대도) · 오를/내릴 두 갈래
  · 확신 있을 때만 말하기(80/10 임계값): 커버리지 · 말한 것의 정답 · 정반대 (95% 신뢰 구간)
- 범위: 범위 적중(다음 주 평균이 말한 범위 안) · 범위 폭(±%) · 찍기(같은 폭으로 '지금 값 그대로')
"""
import json
from collections import Counter
from datetime import date
from pathlib import Path

import numpy as np

from experiments import news_ontology as N
from experiments.accuracy_80 import rows as live_rows
from experiments.score_methods import _cls, set_masks
from experiments.selective_gate import choose, gate, wilson
from price import forecast_model as FM
from price import learner as L
from price import seoul_history as SH
from price.forecast_log import _direction

N.NEWS_FROM = date(2024, 12, 1)
OUT = Path(__file__).resolve().parent / "results" / "news_live.json"


def pct(x):
    return round(float(x) * 100, 1)


def direction(pred, act):
    p, a = _cls(pred, 2), _cls(act, 2)
    k = (pred != 0) & (act != 0)
    up = (act[k] > 0).mean() if k.any() else 0.5
    return {"n": int(len(act)), "hit_pct": pct((p == a).mean()), "hit_ci": wilson(int((p == a).sum()), len(a)),
            "opposite_pct": pct(((p != 0) & (p == -a)).mean()),
            # 오답 나누기: 정반대 + 가까운 오답(비슷 ↔ 오를 · 내릴) = 100 − 정답
            "said_flat_pct": pct((p == 0).mean()), "near_miss_pct": pct(((p != a) & ~((p != 0) & (p == -a))).mean()),
            "said_flat_hit_pct": pct((a[p == 0] == 0).mean()) if (p == 0).any() else None,
            "updown_hit_pct": pct(((pred[k] > 0) == (act[k] > 0)).mean()), "updown_guess_pct": pct(max(up, 1 - up)),
            "guess_majority_pct": pct(max((a == c).mean() for c in (-1, 0, 1)))}


def halves(resid_val, item_val, item_test):
    allq = float(np.percentile(resid_val, 80))
    h = {i: float(np.percentile(resid_val[item_val == i], 80)) if (item_val == i).sum() >= 30 else allq for i in np.unique(item_test)}
    return np.array([h[i] for i in item_test])


def range_metrics(pred, act, half):
    hit = np.abs(act - pred) <= half
    return {"hit_pct": pct(hit.mean()), "hit_ci": wilson(int(hit.sum()), len(hit)), "half_width_pct": round(float(half.mean()), 1),
            "guess_hit_pct": pct((np.abs(act) <= half).mean())}


def news_X(names, asof, item, news, pred):
    nf = np.array([N.news_feats(news.get(names[i]), d) for d, i in zip(asof, item)])
    return np.column_stack([pred, nf, np.ones(len(pred))])


def report(vp, yv, tp, yt, iv, it):
    cut = choose([gate(vp, yv, x / 2) for x in range(41)], 80, 10)
    return {"direction": direction(tp, yt), "gate_80_10": {"cut": cut, **(gate(tp, yt, cut) if cut is not None else {})},
            "val": {"direction": direction(vp, yv), "gate_80_10": gate(vp, yv, cut) if cut is not None else None},   # 모델 고르기는 이것만 봄
            "range_80": range_metrics(tp, yt, halves(np.abs(yv - vp), iv, it))}


def main():
    series, weather, _ = L.load_data(False)
    news, wx = N.load_news(), N.load_region_wx()
    print(f"뉴스 {sum(len(v[0]) for v in news.values()):,}건 ({N.NEWS_FROM}~)")
    live = [r for r in live_rows() if r["kind"] in FM.KINDS]
    res = {}
    for kind in FM.KINDS:
        cfg = (L.load_json(f"forecast/{FM.KINDS[kind]}.json", None) or {}).get("config") or L.DEFAULT_CONFIG
        names, rows = L.build_rows(series, weather, kind)
        D = L.Data(names, rows, SH.rows(names) if kind == "야채" else ())
        N.add_features(D, series, news, wx)
        set_masks(D, 7)
        yv, yt, iv, it = D.y[D.val], D.y[D.test], D.item[D.val], D.item[D.test]
        print(f"\n===== {kind} 검증 {D.asof[D.val].min()} ~ {D.asof[D.val].max()} · 시험 {D.asof[D.test].min()} ~ {D.asof[D.test].max()} ({len(yt)}건)", flush=True)
        res[kind] = {"backtest": {}, "news_coef": {}}
        for label, extra in {"지금 모델": [], "+② 관계도": N.NEW["region_wx"] + N.NEW["subs"]}.items():
            vp, tp, _ = N.fit_predict(D, {**cfg, "features": cfg["features"] + extra})
            res[kind]["backtest"][label] = report(vp, yv, tp, yt, iv, it)
            Xv = news_X(names, D.asof[D.val], iv, news, vp)
            coef = np.linalg.lstsq(Xv, yv, rcond=None)[0]
            vp2, tp2 = Xv @ coef, news_X(names, D.asof[D.test], it, news, tp) @ coef
            res[kind]["backtest"][label + " +① 뉴스"] = report(vp2, yv, tp2, yt, iv, it)
            res[kind]["news_coef"][label] = dict(zip(["모델 예측", "7일 기사 수", "7일 논조", "기사 급증", "상수"], np.round(coef, 3).tolist()))
            for k in (label, label + " +① 뉴스"):
                b = res[kind]["backtest"][k]
                print(f"  {k:<16} 방향 {b['direction']['hit_pct']}% 정반대 {b['direction']['opposite_pct']}% 오를/내릴 {b['direction']['updown_hit_pct']}%"
                      f" | 80/10 {json.dumps(b['gate_80_10'], ensure_ascii=False)} | 범위 {b['range_80']}", flush=True)
            if label == "지금 모델":
                base_cut, base_coef, news_cut = res[kind]["backtest"][label]["gate_80_10"]["cut"], coef, res[kind]["backtest"][label + " +① 뉴스"]["gate_80_10"]["cut"]
        # 실전 기록: 사이트 예측(expected_change_pct) 그대로 · 같은 예측에 뉴스 보정. 임계값 · 계수는 위 검증 1년 값 그대로
        lv = [r for r in live if r["kind"] == kind]
        idx = {n: i for i, n in enumerate(names)}
        lv = [r for r in lv if r["item"] in idx]
        ep = np.array([float(r["expected_change_pct"]) for r in lv])
        ac = np.array([float(r["actual_change_pct"]) for r in lv])
        la = np.array([date.fromisoformat(r["base_date"]) for r in lv])
        li = np.array([idx[r["item"]] for r in lv])
        ep2 = news_X(names, la, li, news, ep) @ base_coef
        inr = [r["in_range"] for r in lv if r["in_range"] is not None]
        res[kind]["live"] = {
            "period": [str(la.min()), str(la.max())], "n": len(lv), "models": dict(Counter(r["formula_version"] for r in lv)),
            "사이트 예측": {"direction": direction(ep, ac), "gate_80_10": {"cut": base_cut, **gate(ep, ac, base_cut)} if base_cut is not None else None,
                       "range_site": {"n": len(inr), "hit_pct": pct(np.mean(inr)) if inr else None, "hit_ci": wilson(sum(inr), len(inr))}},
            "+① 뉴스 보정": {"direction": direction(ep2, ac), "gate_80_10": {"cut": news_cut, **gate(ep2, ac, news_cut)} if news_cut is not None else None},
            "site_direction_hit_pct": pct(np.mean([bool(r["direction_hit"]) for r in lv])),
            "site_opposite_pct": pct(np.mean([{r["direction"], _direction(float(r["actual_change_pct"]))} == {"up", "down"} for r in lv])),
        }
        print(f"  실전 {json.dumps(res[kind]['live'], ensure_ascii=False)}", flush=True)
    OUT.write_text(json.dumps(res, ensure_ascii=False, indent=1, default=str), encoding="utf-8")
    print(f"\n→ {OUT}")


if __name__ == "__main__":
    main()
