"""잘못 읽힌 영수증 단가가 원가 계산에서 빠지는지 확인 (12/1). 실행: python -m experiments.check_misread"""
from store.receipts import _drop_misread

ok = [("2026-10-05", 1800.0), ("2026-10-12", 1900.0), ("2026-11-02", 1900.0), ("2026-11-09", 2100.0)]
bad = [("2017-12-01", 18090.91), ("2026-12-01", 18090.91), ("2026-12-01", 500.0)]   # 3배 넘음 · 1/3 아래
assert _drop_misread(sorted(ok + bad)) == ok
assert _drop_misread(ok) == ok                      # 평소 오르내림은 그대로
assert _drop_misread(bad[:2]) == bad[:2]            # 기록 3개 미만이면 손대지 않음
print("ok")

# 영수증 읽기: 무게 없는 줄을 어림한 양이 도매 시세와 터무니없이 다르면 양을 비움 (사장님이 직접 적음)
from store.receipts import _qty_unsure
kg = {"base_unit": "kg"}
assert _qty_unsure(kg, 0.22, 3980, 1188)          # 주머니양파 1봉을 1개(0.22kg)로 → kg당 18,091원
assert _qty_unsure(kg, 1.0, 990, 5399)            # 청양고추 1봉을 1kg 로 → kg당 990원
assert not _qty_unsure(kg, 15, 24000, 1188)       # 깐양파 15kg 24,000원 = kg당 1,600원
assert not _qty_unsure(kg, 0.165, 1040, 1415)     # 소포장 당근: 도매의 4.5배는 흔함
assert not _qty_unsure(kg, 1, 3000, None) and not _qty_unsure({"base_unit": "개"}, 15, 6380, 200)   # 시세 없음 · kg 아님
print("ok 2")
