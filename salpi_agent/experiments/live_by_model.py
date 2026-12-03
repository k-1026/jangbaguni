"""실전 기록(forecast_log)을 모델별로 따로 채점 (12/1). 읽기만 함.

실행 (salpi_agent 폴더에서): python -m experiments.live_by_model
- 모델: 고정 공식 · AI 하루 값(ai-…) · AI 주 평균(ai-week-…, 지금 화면)
- AI 주 평균은 다음 주 7일이 아직 안 차서, 지금까지 나온 거래일(2일 이상) 평균으로 잠정 채점
- 지표: 방향 정답률(오를/내릴 부호가 같음, 모든 예측) · 오답률(정반대, ±2% 기준, 모든 예측 중)
        · 커버리지(임계값 4% 넘겨 방향을 말한 비율) · 범위 적중률 (빗나감률 = 100 − 적중률)
"""
from collections import defaultdict
from datetime import date, timedelta

from price import forecast_log as F
from price import forecast_model as FM
from price import learner as L
from sources import supabase_db


def family(v):
    v = v or ""
    return "AI 주 평균 (잠정)" if v.startswith("ai-week") else "AI 하루 값" if v.startswith("ai-") else "고정 공식"


def main():
    series, _, last = L.load_data(upload=False)
    rows = supabase_db.select("forecast_log", select="item,kind,base_date,run_date,expected_change_pct,actual_change_pct,"
                                                     "in_range,range_low,range_high,base_price,formula_version,actual_date")
    first = {}
    for r in sorted(rows, key=lambda r: r["run_date"]):   # 품목 · 기준 날짜 · 모델마다 처음 저장한 것 하나
        first.setdefault((r["item"], r["base_date"], family(r["formula_version"])), r)
    groups, days_used = defaultdict(list), defaultdict(list)
    for (item, base, fam), r in first.items():
        if r["kind"] not in FM.KINDS:
            continue
        if fam.startswith("AI 주"):
            b = date.fromisoformat(base)
            pts = [p[1] for p in series.get(item, []) if b < p[0] <= b + timedelta(7)]
            if len(pts) < 2:
                continue
            avg = sum(pts) / len(pts)
            act = (avg / float(r["base_price"]) - 1) * 100
            hit = float(r["range_low"]) <= avg <= float(r["range_high"])
            days_used[(fam, r["kind"])].append(len(pts))
        elif r["actual_change_pct"] is None:
            continue
        else:
            act, hit = float(r["actual_change_pct"]), r["in_range"]
        groups[(fam, r["kind"])].append((float(r["expected_change_pct"] or 0), act, hit, base))
    print(f"시세 마지막 날 {last}")
    cls = lambda x: 1 if x >= F.BAND else -1 if x <= -F.BAND else 0
    for (fam, kind), g in sorted(groups.items()):
        ud = [(e, a) for e, a, _, _ in g if e and a]
        ups = sum(a > 0 for _, a in ud)
        rng = [h for _, _, h, _ in g if h is not None]
        bases = sorted(b for *_, b in g)
        d = days_used.get((fam, kind))
        print(f"{fam:<14} {kind} {len(g):3}건 (기준일 {bases[0]} ~ {bases[-1]}{f', 다음 주 거래일 {min(d)} ~ {max(d)}일' if d else ''}) | "
              f"방향 정답률 {sum((e > 0) == (a > 0) for e, a in ud) / len(ud) * 100:5.1f}% (찍기 {max(ups, len(ud) - ups) / len(ud) * 100:4.1f}) · "
              f"오답률(정반대) {sum(cls(e) * cls(a) == -1 for e, a, _, _ in g) / len(g) * 100:5.1f}% · "
              f"커버리지 {sum(abs(e) >= FM.CONFIDENT_PCT for e, *_ in g) / len(g) * 100:5.1f}% · "
              f"범위 적중률 {sum(rng) / len(rng) * 100:5.1f}%")


if __name__ == "__main__":
    main()
