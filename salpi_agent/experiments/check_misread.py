"""잘못 읽힌 영수증 단가가 원가 계산에서 빠지는지 확인 (12/1). 실행: python -m experiments.check_misread"""
from store.receipts import _drop_misread

ok = [("2026-10-05", 1800.0), ("2026-10-12", 1900.0), ("2026-11-02", 1900.0), ("2026-11-09", 2100.0)]
bad = [("2017-12-01", 18090.91), ("2026-12-01", 18090.91), ("2026-12-01", 500.0)]   # 3배 넘음 · 1/3 아래
assert _drop_misread(sorted(ok + bad)) == ok
assert _drop_misread(ok) == ok                      # 평소 오르내림은 그대로
assert _drop_misread(bad[:2]) == bad[:2]            # 기록 3개 미만이면 손대지 않음
print("ok")
