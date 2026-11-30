"""말하는 기준 τ 를 '사장님 돈'으로 정하기 (11/30) — ontology_loop 의 검증 · 시험 예측값(npz)으로.

실행 (salpi_agent 폴더에서): python -m experiments.money_rule → experiments/results/money_rule.json
사장님이 살피 말대로 움직인다고 봄 (다음 주 쓸 재료 기준)
  "오를 것"  → 이번 주에 미리 삼: 아낀 돈 = 실제 변화 y%  (내렸으면 그만큼 손해) − 보관 손실 c%
  "내릴 것"  → 다음 주로 미룸:   아낀 돈 = −y%
  "비슷"     → 평소대로:         0
τ 는 **검증 1년에서 평균 아낀 돈이 가장 큰 값**으로 정하고 시험 1년에 한 번 적용 (시험 답을 보지 않음).
그 τ 에서의 정반대 · 방향 맞음도 같이 → "돈으로 정한 기준이 정반대를 얼마로 만드나"
보관 손실 c: 야채는 미리 사 두면 시들거나 버림 → 0 · 2 · 4% 로 바꿔 보며 (근거 자료가 없어 범위로 봄)
"""
import json
import sys
from pathlib import Path

import numpy as np

from price import forecast_model as FM

RES = Path(__file__).resolve().parent / "results"
TAUS = np.arange(0.0, 12.01, 0.5)


def saving(p, y, tau, c):
    s = np.where(p >= tau, 1, np.where(p <= -tau, -1, 0))
    return np.where(s == 1, y - c, np.where(s == -1, -y, 0.0)), s


def rates(s, y):
    a = np.where(y >= FM.BAND, 1, np.where(y <= -FM.BAND, -1, 0))
    said = s != 0
    return {"opposite_pct": round(float(((s * a) == -1).mean() * 100), 1), "direction_hit_pct": round(float((s == a).mean() * 100), 1),
            "said_pct": round(float(said.mean() * 100), 1),
            "said_hit_pct": round(float((s[said] == a[said]).mean() * 100), 1) if said.any() else None}


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    out = {}
    for kind, f in (("야채", "veg"), ("과일", "fruit")):
        z = np.load(RES / f"ontology_loop_{f}.npz")
        out[kind] = {}
        for c in (0.0, 2.0, 4.0):
            val = [(t, saving(z["p_val"], z["y_val"], t, c)[0].mean()) for t in TAUS]
            tau, v = max(val, key=lambda x: x[1])
            sv, s = saving(z["p_test"], z["y_test"], tau, c)
            sv_now, s_now = saving(z["p_test"], z["y_test"], FM.BAND, c)
            out[kind][f"보관 손실 {c:g}%"] = {
                "tau_from_val": float(tau), "val_saving_pct": round(float(v), 2),
                "test_saving_pct": round(float(sv.mean()), 2), "test": rates(s, z["y_test"]),
                "지금 기준(±2%) 아낀 돈": round(float(sv_now.mean()), 2), "지금 기준": rates(s_now, z["y_test"])}
            print(kind, f"c={c}", json.dumps(out[kind][f"보관 손실 {c:g}%"], ensure_ascii=False), flush=True)
    (RES / "money_rule.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
