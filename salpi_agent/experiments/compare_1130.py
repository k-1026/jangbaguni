"""11/30 두 작업을 같은 예측값으로 비교: 손해 비율 임계값(ontology_loop, r=2 ~ 4) vs 정답 80% · 정반대 10% 임계값(selective_gate).

실행 (salpi_agent 폴더에서): python -m experiments.compare_1130 → experiments/results/compare_1130.json
예측값 = ontology_loop 가 저장한 검증 · 시험 1년 (results/ontology_loop_*.npz). 임계값은 모두 검증 1년에서 정한 값, 채점은 시험 1년
같은 줄에 두 쪽 지표를 모두 계산: 말한 비율 · 말한 것 중 정답/정반대 (80/10 기준) · 전체 중 정반대/정답 · 손해 점수 (r × 정반대 + 그 밖의 틀림)
구간 = 블록 부트스트랩 95% (stat_tests 와 같이 품목 안 10줄씩, 2,000번) — 이웃한 날이 닮아서 줄마다 뽑는 것(Wilson)보다 넓음
"""
import json
from pathlib import Path

import numpy as np

from experiments.selective_gate import choose, gate

RES = Path(__file__).resolve().parent / "results"
R_TAU = {"야채": {"지금 화면 (2%)": 2.0, "손해 비율 r=2": 3.5, "손해 비율 r=3": 6.5, "손해 비율 r=4": 10.0},
         "과일": {"지금 화면 (2%)": 2.0, "손해 비율 r=2": 3.0, "손해 비율 r=3": 5.5, "손해 비율 r=4": 8.0}}   # 1130_criteria_rebuild.md 3절
BLOCK, B = 10, 2000
cls = lambda x, t: np.where(x >= t, 1, np.where(x <= -t, -1, 0))


def metrics(p, y, tau):
    pc, a = cls(p, tau), cls(y, 2.0)
    say, hit, opp = pc != 0, pc == a, (pc != 0) & (pc == -a)
    n = max(int(say.sum()), 1)
    return {"said_pct": say.mean() * 100, "said_hit_pct": hit[say].sum() / n * 100, "said_opp_pct": opp.sum() / n * 100,
            "all_hit_pct": hit.mean() * 100, "all_opp_pct": opp.mean() * 100,
            "loss_r2": (2 * opp.mean() + (~hit & ~opp).mean()) * 100, "loss_r3": (3 * opp.mean() + (~hit & ~opp).mean()) * 100}


def boot(p, y, item, tau, rng):
    blocks = [idx[i:i + BLOCK] for it in np.unique(item) for idx in [np.where(item == it)[0]] for i in range(0, len(idx), BLOCK)]
    out = []
    for _ in range(B):
        k = np.concatenate([blocks[j] for j in rng.integers(0, len(blocks), len(blocks))])
        m = metrics(p[k], y[k], tau)
        out.append((m["said_hit_pct"], m["said_opp_pct"], m["all_opp_pct"]))
    lo, hi = np.percentile(out, [2.5, 97.5], axis=0)
    return {k: [round(float(a), 1), round(float(b), 1)] for k, a, b in zip(("said_hit_ci", "said_opp_ci", "all_opp_ci"), lo, hi)}


def main():
    res = {}
    for kind, key in (("야채", "veg"), ("과일", "fruit")):
        z = np.load(RES / f"ontology_loop_{key}.npz")
        cut = choose([gate(z["p_val"], z["y_val"], x / 2) for x in range(41)], 80, 10)
        taus = {**R_TAU[kind], "정답 80% · 정반대 10% 임계값": cut}
        res[kind] = {}
        for name, tau in taus.items():
            m = {k: round(float(v), 1) for k, v in metrics(z["p_test"], z["y_test"], tau).items()}
            m.update(tau=tau, n_said=int((np.abs(z["p_test"]) >= tau).sum()), **boot(z["p_test"], z["y_test"], z["item_test"], tau, np.random.default_rng(0)))
            m["pass_80_10"] = bool(m["said_hit_pct"] >= 80 and m["said_opp_pct"] <= 10)
            m["pass_all_opp_10"] = bool(m["all_opp_pct"] <= 10)
            res[kind][name] = m
            print(kind, name, json.dumps(m, ensure_ascii=False), flush=True)
    (RES / "compare_1130.json").write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
