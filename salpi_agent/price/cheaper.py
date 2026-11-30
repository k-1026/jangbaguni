"""더 싼 판매처 — GET /api/cheaper?item=양파 (plan/1116_api_contract.md 3절)

1) 사장님이 산 값: 최근 영수증 단가 → 없으면 대구 소매 평균(KAMIS, 수산물 일부는 북부도매 중도매가). paid 로 직접 줄 수도 있음
2) 판매처 상품: 식봄 (지금 받아 보고, 막히면 Supabase price_snapshots 에 하루 한 번 저장한 마지막 값)
   + 대형마트 온라인몰 (한국소비자원 참가격의 이마트 · 농협하나로마트 · 롯데슈퍼 · 신세계 매장 판매가 → 그 회사 몰 검색 주소)
   야채 · 과일(ITEMS)과 고기 · 수산물 · 계란(EXTRA_ITEMS) 모두
3) 상품마다 단위 기준(units.py)으로 기준 단위당 가격 → 못 읽은 상품은 뺌
4) 산 값보다 싼 것만, 싼 순서. 환산("약")이 들어간 비교는 10% 넘게 싸야 넣음 (오차로 억지 판정 안 함)
"""

import re
from urllib.parse import quote

from sources import foodspring, mart_price
from store import receipts
from sources import supabase_db as db
from price.analysis import extra_trend, item_trend
from sources.data_sources import EXTRA_ITEMS, ITEMS, ApiError, ApiKeyMissing
from price.units import base_unit, parse_pack, per_base_price

APPROX_BAND_PCT = 10   # 단위 기준: 환산이 들어간 비교는 10% 안쪽이면 "비슷해요"
MAX_SELLERS = 5
# 참가격 상품명 → 우리 품목 (같은 부위 · 등급만). 그 밖의 품목은 '양파(…)'처럼 품목 이름으로 시작하는 상품
MART_NAMES = {"한우 등심": r"^쇠고기 등심\(1등급", "돼지고기 삼겹살": r"^돼지고기 삼겹살\(", "돼지고기 목심": r"^돼지고기 목살\(",
              "계란": r"(계란|달걀|유정란|목초란)\(\d+개\)", "새우": r"^흰다리새우\(", "상추": r"^적?상추\("}


def processed(item, name):
    """냉동 · 손질 상품(냉동 시금치 · 슬라이스 양파 · 당근채 · 애호박 반달) → 생물 시세 · 영수증과 비교하면 안 됨"""
    return bool(re.search(rf"냉동|슬라이스|다진|반달|깍둑|채썬|{item}채", name))


def _paid(item, store_id):
    """사장님이 산 값 (기준 단위당). → {"price", "date", "source", "approx"} 또는 None"""
    try:
        ids = {i["name"]: i["id"] for i in db.select("items", select="id,name")}
        hist = receipts._price_history(store_id).get(ids.get(item)) if item in ids else None
        if hist:
            return {"price": round(hist[-1][1]), "date": hist[-1][0], "source": "최근 영수증", "approx": False}
    except (ApiError, ApiKeyMissing):
        pass
    if item in ITEMS:
        r = item_trend(item)["retail"]
        if r.get("base_price"):
            return {"price": r["base_price"], "date": r["date"], "source": "대구 소매 평균(KAMIS)", "approx": r["base_how"] == "약"}
    if item in EXTRA_ITEMS:   # 고기 · 계란 · 수산물: 대구 소매 평균 (수산물 일부는 북부도매 중도매가)
        t = extra_trend(item)
        b = t.get("base") or {}
        if b.get("price") and b.get("how") != "모름":
            return {"price": b["price"], "date": t["date"], "source": f"{t['basis_label']}(KAMIS)", "approx": b["how"] == "약"}
    return None


def _mart(item):
    """대형마트 판매가 [(판매처, 상품명, 판매가, 양, 단위, 주소, 조사일)] — 온라인몰이 있는 회사만 (mart_price.SHOPS)."""
    pat = re.compile(MART_NAMES.get(item) or rf"^{re.escape(item)}\(")
    try:
        data = mart_price.mart_prices()
    except Exception as e:   # 참가격 자료 문제 → 대형마트만 빠짐
        print(f"[더 싼 곳] 대형마트 가격 실패: {e}", flush=True)
        return []
    out = []
    for x in data["items"]:
        pack = parse_pack(x["name"]) if pat.search(x["name"]) else None
        if not pack:
            continue
        for c in x["chains"]:
            if c["chain"] in mart_price.SHOPS:
                mall, url = mart_price.SHOPS[c["chain"]]
                out.append((f"{mall}({c['chain']} 매장가)", x["name"], c["price"], *pack,
                            url.format(q=quote(mart_price._search_word(x["name"]))), data["date"]))
    return out


def _foodspring(item):
    """식봄 상품 [(이름, 판매가, 양, 단위, 주소, 무료배송)] 과 자료 날짜 (None = 지금 받은 것)."""
    goods = foodspring.products(item, limit=20)
    if goods:
        return [(g["name"], g["sale_price"], g["kg"], "kg", g["url"], g.get("free_delivery")) if g.get("kg")
                else (g["name"], g["sale_price"], *(parse_pack(f"{g.get('standard') or ''} {g['name']}") or (None, None)),
                      g["url"], g.get("free_delivery"))
                for g in goods], None
    # 식봄이 자동 접속을 막을 때가 있음 → 하루 한 번 저장한 마지막 값
    try:
        rows = db.select("price_snapshots", source="eq.식봄", item=f"eq.{item}",
                         select="snap_date,product_name,url,sale_price,kg", order="snap_date.desc", limit="40")
    except (ApiError, ApiKeyMissing):
        return [], None
    last = rows[0]["snap_date"] if rows else None
    out = []
    for r in rows:
        if r["snap_date"] != last:
            continue
        qty, unit = (r["kg"], "kg") if r.get("kg") else (parse_pack(r["product_name"]) or (None, None))
        out.append((r["product_name"], r["sale_price"], qty, unit, r["url"], None))
    return out, last


def cheaper(item, paid=None, store_id=db.DEMO_STORE):
    unit = base_unit(item)
    if item not in ITEMS and item not in EXTRA_ITEMS:   # 시세를 받는 품목만 (야채 · 과일 · 고기 · 수산물 · 계란)
        return {"item": item, "unit": unit, "paid_per_unit": None, "paid_source": None, "paid_date": None,
                "paid_approx": None, "sellers": [], "checked": 0, "skipped_unknown_unit": 0, "data_date": None,
                "message": f"'{item}'은(는) 아직 판매처 비교를 지원하지 않아요. 지원 품목: {', '.join([*ITEMS, *EXTRA_ITEMS])}"}
    p = ({"price": round(float(paid)), "date": None, "source": "직접 입력", "approx": False} if paid
         else _paid(item, store_id))
    goods, snap_date = _foodspring(item)

    sellers, unknown = [], []
    for name, sale_price, qty, q_unit, url, free in goods:
        if processed(item, name):
            continue
        b =per_base_price(item, sale_price, qty, q_unit) if qty else {"price": None, "how": "모름"}
        if b["price"] is None or b["unit"] != unit:
            unknown.append(name)
            continue
        sellers.append({
            "name": f"식봄 · {name}", "price_per_unit": b["price"], "approx": b["how"] == "약", "url": url,
            "affiliate": False, "retail": False,
            "pack_price": sale_price, "pack": f"{qty:g}{q_unit}", "free_delivery": free, "note": b.get("note"),
        })
    mart = _mart(item)
    for shop, name, sale_price, qty, q_unit, url, day in mart:
        b = per_base_price(item, sale_price, qty, q_unit)
        if b["price"] is None or b["unit"] != unit:
            unknown.append(name)
            continue
        sellers.append({
            "name": f"{shop} · {name}", "price_per_unit": b["price"], "approx": b["how"] == "약", "url": url,
            "affiliate": False, "retail": True,   # 매장 판매가 (몰 검색 결과로 연결, 몰 값은 조금 다를 수 있음)
            "pack_price": sale_price, "pack": f"{qty:g}{q_unit}", "free_delivery": None,
            "note": f"한국소비자원 참가격 {day} 조사" + (f" · {b['note']}" if b.get("note") else ""),
        })

    if p:
        def cheap_enough(s):
            if s["price_per_unit"] >= p["price"]:
                return False
            saving = (1 - s["price_per_unit"] / p["price"]) * 100
            return saving > APPROX_BAND_PCT if (s["approx"] or p["approx"]) else True
        sellers = [s for s in sellers if cheap_enough(s)]
        for s in sellers:
            s["saving_per_unit"] = p["price"] - s["price_per_unit"]
            s["saving_pct"] = round((1 - s["price_per_unit"] / p["price"]) * 100, 1)
    sellers.sort(key=lambda s: s["price_per_unit"])

    return {
        "item": item, "unit": unit,
        "paid_per_unit": p["price"] if p else None, "paid_source": p["source"] if p else None,
        "paid_date": p["date"] if p else None, "paid_approx": p["approx"] if p else None,
        "sellers": sellers[:MAX_SELLERS],
        "checked": len(goods) + len(mart), "skipped_unknown_unit": len(unknown),
        "data_date": snap_date,   # None 이면 지금 받은 값, 날짜면 그날 저장한 식봄 가격
        "message": None if goods or mart else "식봄 · 대형마트 상품을 불러오지 못했어요",
    }
