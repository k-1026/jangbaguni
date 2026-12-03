"""육류 · 수산물 고정 공식 손보기 (12/2): 되돌림 세기를 자료로 다시 고르기 + 수산물 두 단계 학습. 채점만, 저장 · 교체 없음.

실행 (salpi_agent 폴더에서): python -m experiments.meat_fish_fix → experiments/results/meat_fish_fix.json
근거: 한 달 평균에서 벗어난 뒤 일주일 — 육류는 되돌아옴(기울기 −0.60), 수산물은 그 자리에 머묾(+0.10). 지금 공식은 둘 다 −0.2 · 최대 ±4%
- 세기 고르기: 예측 = 세기 × (한 달 평균과의 차이), 최대 ±cap. 세기 · cap 은 검증 1년 평균 오차가 가장 작은 것 (시험 답 안 봄)
- 유지: 예측 0% (값이 계단처럼 변한다 = 한 번 바뀌면 머문다). 방향을 말하지 않음
- 두 단계 학습 (수산물): ① 2% 넘게 바뀔 확률 ② 바뀐 줄만으로 배운 변화율 → 예측 = ① × ②. 씨앗 3개
시험 = 최근 1년, 임계값 2%, 지표는 by_year.cells (plan/forecast/1201_chance_by_year.md 1절 이름)
"""
import json
import sys
from pathlib import Path

import numpy as np

from experiments import chance_check as C
from experiments import fish_eval as F
from experiments import meat_eval as ME
from experiments.by_year import cells, masks
from price import learner as L

OUT = Path(__file__).resolve().parent / "results" / "meat_fish_fix.json"
KS = (-0.8, -0.7, -0.6, -0.5, -0.4, -0.3, -0.2, -0.1, 0.1, 0.2, 0.3)   # 음수 = 되돌아옴, 양수 = 같은 쪽으로 더 감
CAPS = (4, 6, 8, 10, 15)
TAU = 2.0


def rev(dev, k, cap):
    return np.clip(k * np.nan_to_num(dev), -cap, cap)


assert rev(np.array([10.0, -50.0]), -0.2, 4).tolist() == [-2.0, 4.0]


def score(D, pv, pt):
    h = C.halves(pv, D.y[D.val], D.item[D.val], D.item[D.test])
    c = cells(pt, D.y[D.test], h, TAU)
    if not (pt != 0).any():   # 방향을 한 번도 안 말함 → 방향 지표 없음
        c["방향 정답률"] = c["방향 찍기"] = float("nan")
    return {a: round(float(b), 2) for a, b in c.items()}


def pick(D):
    """검증 1년 평균 오차가 가장 작은 세기 · cap."""
    dev, y = D.cols["dev"][D.val], D.y[D.val]
    return min(((float(np.abs(rev(dev, k, cap) - y).mean()), k, cap) for k in KS for cap in CAPS))[1:]


def two_stage(D, seed):
    C.set_seed(seed)
    cfg = {"features": F.CFG["features"], "params": {**F.CFG["params"], "objective": "l2"}}
    X, y = D.X(cfg["features"]), D.y
    moved = np.abs(y) >= TAU
    out = []
    for target, rows in ((moved.astype(float), np.ones(len(y), bool)), (y, moved)):
        probe = L._gbdt(cfg).fit(X[D.fit & rows], target[D.fit & rows], X[D.val & rows], target[D.val & rows])
        m = L._gbdt(cfg, max(probe.best_iteration, 20)).fit(X[D.pre & rows], target[D.pre & rows])
        out.append((probe.predict(X[D.val]), m.predict(X[D.test])))
    (pv1, pt1), (pv2, pt2) = out
    return np.clip(pv1, 0, 1) * pv2, np.clip(pt1, 0, 1) * pt2


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    res = {}
    for kind, mod in (("육류", ME), ("수산물", F)):
        names, rows = F.build(mod.load())
        D = L.Data(names, rows)
        res[kind] = {"years": {}}
        for back in range(3):   # 최근 1년 + 그 앞 2개 해 (세기는 해마다 그 앞 검증 1년으로 고름)
            if not masks(D, back) or D.val.sum() < 1000:
                break
            k, cap = pick(D)
            dev = D.cols["dev"]
            r = {"n": int(D.test.sum()), "고른 세기": k, "고른 cap": cap,
                 "지금 공식": score(D, D.formula[D.val], D.formula[D.test]),
                 "세기 고름": score(D, rev(dev[D.val], k, cap), rev(dev[D.test], k, cap)),
                 "유지": score(D, np.zeros(int(D.val.sum())), np.zeros(int(D.test.sum())))}
            if back == 0:
                r["세기별"] = {f"{kk}/{cc}": score(D, rev(dev[D.val], kk, cc), rev(dev[D.test], kk, cc)) for kk in (-0.2, -0.4, -0.6, -0.8) for cc in (4, 10)}
                if kind == "수산물":
                    r["두 단계 학습"] = {s: score(D, *two_stage(D, s)) for s in C.SEEDS}
                y, it = D.y[D.test], D.item[D.test]
                r["items"] = {}
                for i, name in enumerate(names):
                    m = it == i
                    if m.sum() < 30:
                        continue
                    h = C.halves(rev(dev[D.val], k, cap), D.y[D.val], D.item[D.val], it)[m]
                    h0 = C.halves(D.formula[D.val], D.y[D.val], D.item[D.val], it)[m]
                    r["items"][name] = {"지금 공식": {a: round(float(b), 1) for a, b in cells(D.formula[D.test][m], y[m], h0, TAU).items()},
                                        "세기 고름": {a: round(float(b), 1) for a, b in cells(rev(dev[D.test], k, cap)[m], y[m], h, TAU).items()}}
            year = str(D.asof[D.test].max())[:4]
            res[kind]["years"][year] = r
            print(kind, year, json.dumps({a: b for a, b in r.items() if a != "items"}, ensure_ascii=False), flush=True)
    OUT.write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
