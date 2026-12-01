"""범위 폭을 바꾸면 범위 적중 · 찍기가 어떻게 되나 (12/1).

실행 (salpi_agent 폴더에서): python -m experiments.range_width
- 보관함의 오늘 모델 설정(forecast/veg.json · fruit.json)으로 learner 와 같은 학습 · 시험 1년을 다시 돌림 (보관함에 쓰지 않음)
- 모든 품목에 같은 폭(±w%)을 씀. 찍기 = 같은 폭으로 '지금 값 그대로'를 가운데 둔 범위
"""
import numpy as np

from price import forecast_model as FM
from price import learner as L
from price import seoul_history as SH

WIDTHS = [5, 8, 10, 13, 15, 19]


def main():
    series, weather, _ = L.load_data(upload=False)
    for kind in FM.KINDS:
        blob = L.load_json(f"forecast/{FM.KINDS[kind]}.json", None)
        names, rows = L.build_rows(series, weather, kind)
        D = L.Data(names, rows, SH.rows(names) if kind == "야채" else ())
        r = L.evaluate(D, blob["config"])
        resid, move = r["test_abs_resid"], np.abs(D.y[D.test])
        assert len(resid) == len(move)
        print(f"\n{kind} 시험 {len(move)}건 · 품목별 폭 적중 {r['metrics']['range_hit_pct']}% · 평균 폭 ±{r['metrics'].get('range_half_pct')}%")
        for w in WIDTHS:
            hit, guess = (resid <= w).mean() * 100, (move <= w).mean() * 100
            print(f"  같은 폭 ±{w:>2}%: 모델 {hit:5.1f}% · 찍기 {guess:5.1f}% · 차이 {hit - guess:+5.1f}%p")


if __name__ == "__main__":
    main()
