"""싸게/비싸게 판정 — GET /api/price-judge?purchase_id=12 (없으면 가장 최근 영수증).

영수증 한 장의 품목마다 산 값(기준 단위당)을 두 가지와 비교한다. 숫자는 모두 계산 (AI 없음)
  1) 우리 가게 평소 단가: 그 영수증 앞 영수증 8장까지의 가운데값 (3장 이상 있을 때)
  2) 대구 시세 (영수증 날짜가 시세 날짜와 10일 안쪽일 때): 야채 · 과일은 북부도매시장 도매가 · 대구 소매 평균(KAMIS),
     고기 · 계란 · 수산물(EXTRA_ITEMS)은 KAMIS 한 값. 중도매가로 조사하는 수산물은 도매가로만 보여 주고 판정에는 안 씀

판정 (단위 기준 plan/1116_final_sprint_plan.md 2-2: 10% 안쪽은 "비슷해요")
  평소보다 비싸요  : 동네 소매 평균보다도 비쌈 (가게는 보통 소매가보다 싸게 삼), 또는 평소보다 10% 넘게 비싼데 비교할 시세가 없음
  시세가 올랐어요: 평소보다 10% 넘게 비싸지만 소매 평균보다는 쌈 → 가게 탓이 아니라 시세가 오른 것 (더 낸 돈으로 치지 않음)
  싸게 샀어요    : 평소보다 10% 넘게 쌈
  비슷해요     : 그 밖
  평소 단가가 없고 시세만 있으면 소매 평균과만 비교, 둘 다 없으면 "비교할 값 없음"
비싸게 산 품목은 '평소 단가로 샀다면 얼마 덜 냈는지'(더 낸 돈)를 같이 준다 → 원가 · 마진 에이전트가 더 싼 판매처 · 대체 재료로 이어 감
"""
import statistics
from datetime import date

from store import receipts
from sources import supabase_db as db
from price.analysis import ITEMS, extra_trend, item_trend, retail_series
from sources.data_sources import EXTRA_ITEMS

BAND_PCT = 10
SUSPECT_X = 3   # 산 값이 평소 값(없으면 소매가)의 3배 넘거나 1/3 아래면 값이 아니라 '양을 잘못 읽은 것'으로 봄 (12/1: 양파 0.2kg → kg당 18,091원 → 크게 비싸요)
USUAL_N = 8
MARKET_DAYS = 10


def _pct(a, b):
    return round((a / b - 1) * 100, 1) if a and b else None


def _market(name, day, cache):
    """시세 {"wholesale", "retail", "date"} (기준 단위당) — 영수증 날짜와 10일 넘게 떨어지면 None."""
    if name not in ITEMS and name not in EXTRA_ITEMS:
        return None
    if name not in cache:
        try:
            if name in ITEMS:
                t = item_trend(name)
                cache[name] = {"wholesale": t["wholesale"]["kg_price"], "date": t["wholesale"]["date"],
                               "retail": t["retail"]["base_price"] if t["retail"].get("base_how") != "모름" else None,
                               "retail_approx": t["retail"].get("base_how") == "약"}
            else:   # 고기 · 계란 · 수산물: KAMIS 한 값 (소매 또는 중도매) → 기준 단위당
                t = extra_trend(name)
                b = t.get("base") or {}
                p = b.get("price") if b.get("how") != "모름" else None
                retail = t["price_basis"] == "소매"
                cache[name] = {"wholesale": None if retail else p, "retail": p if retail else None,
                               "date": t["date"], "retail_approx": b.get("how") == "약"}
        except Exception as e:   # 시세 API 문제 → 시세 비교만 빠짐
            print(f"[단가 판정] {name} 시세 실패: {e}", flush=True)
            cache[name] = None
    m = cache[name]
    if m and m.get("date") and abs((date.fromisoformat(str(m["date"])[:10]) - date.fromisoformat(day)).days) <= MARKET_DAYS:
        return m
    return _market_then(name, day, cache)   # 영수증이 오래됐으면 그 무렵 소매가로 (12/1: 예시 영수증이 한 달 전 날짜라 비교가 통째로 빠졌음)


PAST_DAYS = 62   # 지난 영수증은 두 달 전까지 그 무렵 대구 소매 평균과 비교


def _market_then(name, day, cache):
    """영수증 날짜 무렵(앞뒤 10일 안, 가장 가까운 날)의 대구 소매 평균 — 야채 · 과일만. 없으면 None."""
    if name not in ITEMS:
        return None
    key = ("then", name)
    if key not in cache:
        try:
            cache[key] = retail_series(name, PAST_DAYS)
        except Exception as e:
            print(f"[단가 판정] {name} 지난 소매가 실패: {e}", flush=True)
            cache[key] = []
    d0 = date.fromisoformat(day)
    near = [(abs((date.fromisoformat(r["date"]) - d0).days), r) for r in cache[key] if r.get("base_price") and r.get("base_how") != "모름"]
    near = [x for x in near if x[0] <= MARKET_DAYS]
    if not near:
        return None
    r = min(near, key=lambda x: x[0])[1]
    return {"wholesale": None, "retail": r["base_price"], "date": r["date"], "retail_approx": r.get("base_how") == "약"}


def _verdict(price, usual, market):
    vs_usual = _pct(price, usual)
    vs_retail = _pct(price, market["retail"]) if market and market.get("retail") else None
    approx = bool(market and market.get("retail_approx"))   # 소매가가 포기 · 개 → kg 환산이면 10% 넘어야 비싸다고 봄
    if vs_retail is not None and vs_retail > (BAND_PCT if approx else 0):
        return "평소보다 비싸요", (f"대구 소매 평균{'(환산)' if approx else ''}보다도 {vs_retail:+.0f}%"
                                + (f" · 평소보다 {vs_usual:+.0f}%" if vs_usual is not None else ""))
    if vs_usual is not None and vs_usual > BAND_PCT:
        if vs_retail is not None:   # 평소보다 비싸지만 동네 소매가보다는 쌈 → 가게가 비싸게 산 게 아니라 시세가 오른 것
            return "시세가 올랐어요", f"평소보다 {vs_usual:+.0f}%지만 대구 소매 평균보다 {vs_retail:+.0f}% (시세가 오른 탓)"
        return "평소보다 비싸요", f"우리 가게 평소보다 {vs_usual:+.0f}%"
    if vs_usual is not None and vs_usual < -BAND_PCT:
        return "싸게 샀어요", f"우리 가게 평소보다 {vs_usual:+.0f}%"
    if vs_usual is None and vs_retail is None:
        return "비교할 값 없음", "이 재료는 아직 영수증이 적고 시세도 없어요"
    if vs_usual is not None:
        return "비슷해요", f"우리 가게 평소와 {vs_usual:+.0f}% 차이 (10% 안쪽)"
    return "비슷해요", f"대구 소매 평균보다 {vs_retail:+.0f}%"


def judge(store_id=db.DEMO_STORE, purchase_id=None):
    if purchase_id is None:
        latest = db.select("purchases", store_id=f"eq.{store_id}", select="id", order="purchased_on.desc,id.desc", limit="1")
        if not latest:
            return {"error": "저장한 영수증이 없어요"}
        purchase_id = latest[0]["id"]
    ps = db.select("purchases", id=f"eq.{purchase_id}", store_id=f"eq.{store_id}", select="id,purchased_on,supplier")
    if not ps:
        raise ValueError("영수증을 찾지 못했어요")
    p = ps[0]
    day = p["purchased_on"]
    rows = db.select("purchase_items", purchase_id=f"eq.{purchase_id}", order="id",
                     select="id,raw_name,item_id,qty_base,amount,unit_price_base,items(name,base_unit)")
    hist = receipts._price_history(store_id)
    cache, lines = {}, []
    for r in rows:
        if not r["item_id"] or not r["unit_price_base"]:
            continue
        name, unit = r["items"]["name"], r["items"]["base_unit"]
        price = float(r["unit_price_base"])
        before = [v for d, v in hist.get(r["item_id"], []) if d < day][-USUAL_N:]
        usual = statistics.median(before) if len(before) >= 3 else None
        market = _market(name, day, cache)
        verdict, why = _verdict(price, usual, market)
        retail = market.get("retail") if market else None
        near = usual or retail
        suspect = bool(near and (price > near * SUSPECT_X or price < near / SUSPECT_X))
        if suspect:   # 판정 · 더 낸 돈에서 뺌 → 화면은 '비교할 값 없음' 칸에 이유를 보여 줌
            verdict, why = "비교할 값 없음", f"양이 잘못 읽힌 것 같아요 ({unit}당 {round(price):,}원, 평소 약 {round(near):,}원). 영수증의 양을 확인해 주세요"
        # 더 낸 돈: 평소 값 기준. 평소 값이 없거나(영수증 3장 미만) 평소보다는 싸게 샀는데 소매가보다 비싸서 칩이 붙은 경우는 소매가 기준
        ref = usual if usual and price > usual else retail if retail and price > retail else None
        extra = round((price - ref) * float(r["qty_base"])) if verdict == "평소보다 비싸요" and ref else 0
        saved = round((usual - price) * float(r["qty_base"])) if usual and verdict == "싸게 샀어요" else 0
        lines.append({
            "line_id": r["id"], "raw_name": r["raw_name"], "item": name, "unit": unit, "qty_base": float(r["qty_base"]),
            "amount": r["amount"], "unit_price": round(price), "usual_price": round(usual) if usual else None,
            "usual_receipts": len(before), "vs_usual_pct": _pct(price, usual),
            "wholesale_price": round(market["wholesale"]) if market and market.get("wholesale") else None,
            "retail_price": round(market["retail"]) if market and market.get("retail") else None,
            "market_date": str(market["date"])[:10] if market else None,
            "verdict": verdict, "why": why, "extra_paid": extra, "saved": saved, "qty_suspect": suspect,
            "cheaper_ok": name in ITEMS or name in EXTRA_ITEMS,   # 더 싼 판매처 비교는 시세 품목만 (price/cheaper.py 와 같은 기준)
        })
    order = {"평소보다 비싸요": 0, "시세가 올랐어요": 1, "싸게 샀어요": 2, "비슷해요": 3, "비교할 값 없음": 4}
    lines.sort(key=lambda x: (order[x["verdict"]], -x["extra_paid"]))
    return {"purchase_id": p["id"], "date": day, "supplier": p["supplier"], "lines": lines,
            "summary": {"expensive": sum(x["verdict"] == "평소보다 비싸요" for x in lines),
                        "market_up": sum(x["verdict"] == "시세가 올랐어요" for x in lines),
                        "cheap": sum(x["verdict"] == "싸게 샀어요" for x in lines),
                        "similar": sum(x["verdict"] == "비슷해요" for x in lines),
                        "extra_paid": sum(x["extra_paid"] for x in lines), "saved": sum(x["saved"] for x in lines)},
            "method": f"품목마다 산 값(기준 단위당)을 우리 가게 평소 단가(앞 영수증 {USUAL_N}장까지의 가운데값) · "
                      f"대구 시세(야채, 영수증 날짜와 {MARKET_DAYS}일 안쪽)와 비교. {BAND_PCT}% 안쪽은 비슷해요"}
