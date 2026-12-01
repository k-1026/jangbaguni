"""실전 2주를 같은 자료로 다시 채점: 고정 공식 vs AI 모델 (12/1).

실행 (salpi_agent 폴더에서): python -m experiments.live_replay
- 사이트 실전 기록(forecast_log)은 공식(11/11 ~ 14)과 AI(11/16 ~ 23)가 다른 주에 채점돼 비교가 안 됨
  → 실전 기간(11/11 ~)의 같은 날짜 · 같은 품목을 둘 다 예측해 다음 주 평균으로 채점
- AI: 오늘 설정(보관함 forecast/*.json config)으로 CUTOFF 10일 전까지 자료로만 학습 (실전 기간 값을 안 봄)
- 범위 폭: 공식 · AI 모두 실전 기간 바로 앞 1년(검증) 오차의 80% 지점 (learner 와 같음)
- 보관함에 쓰지 않음
"""
from datetime import date, timedelta

import numpy as np

from price import forecast_model as FM
from price import learner as L
from price import seoul_history as SH

CUTOFF = date(2026, 11, 10)   # 실전 기록 시작(11/11) 전날


def main():
    series, weather, _ = L.load_data(upload=False)
    for kind in FM.KINDS:
        blob = L.load_json(f"forecast/{FM.KINDS[kind]}.json", None)
        names, rows = L.build_rows(series, weather, kind)
        D = L.Data(names, rows, SH.rows(names) if kind == "야채" else ())
        # 시험 = 실전 기간, 학습은 그 10일 전까지 (다음 주 평균이 실전 기간과 겹치지 않게) — learner 와 같은 간격
        D.test = D.asof > CUTOFF
        D.pre = D.asof <= CUTOFF - timedelta(10)
        pre_end = D.asof[D.pre].max()
        D.val = D.pre & (D.asof > pre_end - timedelta(365))
        D.fit = D.pre & (D.asof <= pre_end - timedelta(375))
        test_days = sorted(set(D.asof[D.test]))
        ai = L.evaluate(D, blob["config"])["metrics"]
        fo = L.formula_metrics(D)
        print(f"\n{kind} 실전 기간 {test_days[0]} ~ {test_days[-1]} ({len(test_days)}일) · {ai['n']}건 · AI 설정 {blob['version']}")
        for label, m in (("고정 공식", fo), ("AI 모델", ai)):
            print(f"  {label}: 정반대 {m['opposite_pct']:5.1f}% · 평균 오차 {m['mae_pp']:5.2f}%p · 범위 적중 {m['range_hit_pct']:5.1f}% "
                  f"(찍기 {m['range_guess_pct']}, 폭 ±{m['range_half_pct']}%) · 오를/내릴 {m['up_down_hit_pct']}% (찍기 {m['up_down_guess_pct']})")
        assert fo["n"] == ai["n"]   # 같은 날짜 · 품목을 채점했는지


if __name__ == "__main__":
    main()
