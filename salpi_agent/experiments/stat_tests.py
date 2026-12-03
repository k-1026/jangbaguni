"""예측 숫자가 우연이 아닌지 통계 검정 (11/30) — ontology_loop 가 저장한 시험 1년 예측값(npz)으로.

실행 (salpi_agent 폴더에서): python -m experiments.stat_tests → experiments/results/stat_tests.json
1) Pesaran-Timmermann 검정 (방향 예측 표준 검정, 1992): 오를/내릴 맞음이 '예측과 실제가 서로 관계없을 때' 기대되는 맞음보다 큰가
   (실제 0 · 예측 0 인 줄은 뺌. z 가 1.96 넘으면 5% 수준에서 우연이 아님)
2) 평균 오차: 모델 vs 그대로(0%) — Diebold-Mariano 식 차이 + 블록 부트스트랩 95% 구간
   (같은 품목의 이웃한 날은 서로 닮아서, 품목 안에서 10줄씩 묶어 흔듦 → 줄마다 따로 흔드는 것보다 넓고 정직한 구간)
3) 정반대 비율(방법 3, 손해 비율 r 별 τ) 의 블록 부트스트랩 95% 구간
4) 방향 임계값 · 커버리지 함께: 손해 점수 = r × 정반대 + 그 밖의 틀림 (지금 임계값 2% vs 검증에서 고른 임계값)
5) 범위: 70 · 80 · 90% 범위 적중(구간) · 찍기, 빗나감 위/아래 · 거리, 구간 점수(Winkler · Gneiting & Raftery, 찍기에게도 자기 폭)
   폭 = 검증 1년 |실제 − 예측| 의 q% 지점 (품목별, 30건 미만이면 전체)
6) 품목별: 80% 범위 적중 · r=3 정반대 · 말한 비율 (평균 뒤에 숨은 품목이 없는지)
"""
import json
import math
import sys
from pathlib import Path

import numpy as np

from price import forecast_model as FM
from sources import data_sources as ds

RES = Path(__file__).resolve().parent / "results"
BLOCK, B = 10, 2000


def pesaran_timmermann(pred, act):
    k = (pred != 0) & (act != 0)
    p, a = pred[k] > 0, act[k] > 0
    n = len(p)
    hit = float((p == a).mean())
    py, px = a.mean(), p.mean()
    exp = py * px + (1 - py) * (1 - px)
    var_hit = exp * (1 - exp) / n
    var_exp = ((2 * py - 1) ** 2 * px * (1 - px) + (2 * px - 1) ** 2 * py * (1 - py) + 4 * py * px * (1 - py) * (1 - px) / n) / n
    z = (hit - exp) / math.sqrt(var_hit - var_exp) if var_hit > var_exp else float("nan")
    return {"n": n, "hit_pct": round(hit * 100, 1), "chance_pct": round(exp * 100, 1), "z": round(z, 2),
            "p_value": round(float(math.erfc(abs(z) / math.sqrt(2)) / 2), 6) if z == z else None}


def blocks(item):
    """품목 안에서 BLOCK 줄씩 묶은 줄 번호 목록 (시험 줄은 품목별 날짜순)."""
    out = []
    for i in np.unique(item):
        idx = np.where(item == i)[0]
        out += [idx[j: j + BLOCK] for j in range(0, len(idx), BLOCK)]
    return out


def boot(stat, bl, rng):
    vals = []
    for _ in range(B):
        pick = np.concatenate([bl[j] for j in rng.integers(0, len(bl), len(bl))])
        vals.append(stat(pick))
    return [round(float(np.percentile(vals, 2.5)), 2), round(float(np.percentile(vals, 97.5)), 2)]


def halves(z, q, center_val=None):
    """시험 줄마다 범위 반폭: 검증 1년 |실제 − 가운데| 의 q% 지점 (품목별)."""
    pv = z["p_val"] if center_val is None else center_val
    r = np.abs(z["y_val"] - pv)
    allq = np.percentile(r, q)
    iv = z["item_val"]
    hh = {i: (np.percentile(r[iv == i], q) if (iv == i).sum() >= 30 else allq) for i in np.unique(z["item_test"])}
    return np.array([hh[i] for i in z["item_test"]])


def interval_score(lo, hi, y, alpha):
    return (hi - lo) + (2 / alpha) * np.maximum(lo - y, 0) + (2 / alpha) * np.maximum(y - hi, 0)


def range_scores(z, bl, rng):
    p, y = z["p_test"], z["y_test"]
    out = {}
    for q in (70, 80, 90):
        h = halves(z, q)
        hit = (np.abs(y - p) <= h).astype(float)
        out[f"{q}%"] = {"hit_pct": round(hit.mean() * 100, 1), "95ci_block": boot(lambda k: hit[k].mean() * 100, bl, rng),
                        "guess_same_width_pct": round(float((np.abs(y) <= h).mean() * 100), 1), "half_width_pct": round(float(h.mean()), 1)}
    h = halves(z, 80)
    above, below = y > p + h, y < p - h
    dist = np.where(above, y - p - h, np.where(below, p - h - y, 0))
    miss = above | below
    hg = halves(z, 80, np.zeros_like(z["y_val"]))   # 찍기에게도 자기 폭 (검증에서 '지금 값 그대로' 가운데 80%)
    out["80% 빗나감"] = {"miss_pct": round(float(miss.mean() * 100), 1), "above_pct": round(float(above.mean() * 100), 1),
                       "below_pct": round(float(below.mean() * 100), 1), "miss_dist_mean_pp": round(float(dist[miss].mean()), 1),
                       "miss_dist_median_pp": round(float(np.median(dist[miss])), 1)}
    m, g = interval_score(p - h, p + h, y, 0.2).mean(), interval_score(-hg, hg, y, 0.2).mean()
    out["80% 구간 점수"] = {"model": round(float(m), 1), "guess_own_width": round(float(g), 1), "guess_half_width_pct": round(float(hg.mean()), 1),
                         "guess_hit_pct": round(float((np.abs(y) <= hg).mean() * 100), 1), "improve_pct": round(float((1 - m / g) * 100), 1)}
    return out


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    loop = json.loads((RES / "ontology_loop.json").read_text(encoding="utf-8"))
    out = {}
    for kind, f in (("야채", "veg"), ("과일", "fruit")):
        z = np.load(RES / f"ontology_loop_{f}.npz")
        p, y, item = z["p_test"], z["y_test"], z["item_test"]
        rng = np.random.default_rng(0)
        bl = blocks(item)
        d = np.abs(p - y) - np.abs(y)   # 모델 오차 − 그대로 오차 (음수면 모델이 나음)
        res = {"pesaran_timmermann": pesaran_timmermann(p, y),
               "mae_model_minus_nochange_pp": round(float(d.mean()), 2),
               "mae_diff_95ci_block": boot(lambda k: d[k].mean(), bl, rng)}
        a = np.where(y >= FM.BAND, 1, np.where(y <= -FM.BAND, -1, 0))
        res["opposite_by_rule"] = {}
        for rk, m in loop[kind]["방법3 비용 비율별"].items():
            s = np.where(p >= m["tau"], 1, np.where(p <= -m["tau"], -1, 0))
            opp = ((s * a) == -1).astype(float)
            said = s != 0
            res["opposite_by_rule"][rk] = {"tau": m["tau"], "opposite_pct": round(opp.mean() * 100, 1),
                                           "95ci_block": boot(lambda k: opp[k].mean() * 100, bl, rng),
                                           "said_hit_pct": round(float((s[said] == a[said]).mean() * 100), 1)}
        cls = lambda x, t: np.where(x >= t, 1, np.where(x <= -t, -1, 0))
        res["loss_score"] = {}
        for r in (2, 3, 4):
            tau = loop[kind]["방법3 비용 비율별"][f"r={r}"]["tau"]
            res["loss_score"][f"r={r}"] = {f"임계값 {t:g}%": round(float(r * ((cls(p, t) * a) == -1).mean() * 100 + 100
                                                                         - (cls(p, t) == a).mean() * 100 - ((cls(p, t) * a) == -1).mean() * 100), 1)
                                          for t in (FM.BAND, tau)}
        res["range"] = range_scores(z, bl, rng)
        names = sorted(n for n in ds.ITEMS if ds.kind_of(n) == kind)   # learner.build_rows 와 같은 순서
        h80 = halves(z, 80)
        s3 = cls(p, loop[kind]["방법3 비용 비율별"]["r=3"]["tau"])
        res["per_item"] = {names[i]: {"n": int((item == i).sum()), "range80_hit_pct": round(float((np.abs(y - p) <= h80)[item == i].mean() * 100)),
                                      "r3_opposite_pct": round(float(((s3 * a) == -1)[item == i].mean() * 100), 1),
                                      "r3_said_pct": round(float((s3 != 0)[item == i].mean() * 100))} for i in np.unique(item)}
        out[kind] = res
        print(kind, json.dumps(res, ensure_ascii=False), flush=True)
    (RES / "stat_tests.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
