"""전통시장 상인: 나의 점포 상품 · 최저가 홍보 결제 · 메인 '전통시장 최저가' 목록 (12/3).

근거: plan/bm/1203_bm_market_promo.md
- 상인 = 가입할 때 '전통시장 상인'을 고른 계정 (stores.kind = 'market', 계정 정보 store_kind 에도 복사)
- 상품 = 참가격 품목 하나와 같은 물건 + 판매가 · 양. 같은 양으로 바꿔 참가격 최저가와 비교 (g · ml · 개 끼리만)
- 값은 올린 지 3일이 지나면 메인에서 내려감 ('○월 ○일 상인이 올린 값'). [다시 올리기]로 값 · 날짜를 새로
- 홍보 = 월 30,000원 결제 → 30일 동안 메인 '전통시장 최저가'에 참가격보다 싼 상품만 보임. 순서는 싼 비율 순 (돈 낸 순서 아님)
- 결제는 살피 플러스와 같은 길 (subscription.py: 토스 테스트 키 · 없으면 모의 승인). 주문은 app_metadata.promo_order 에
"""
import re
import uuid
from datetime import date, datetime, timedelta

from account import auth, subscription
from sources import supabase_db as db
from sources.data_sources import ApiError

PRICE = 30_000                 # 월 홍보료 (1203_bm_market_promo.md)
PROMO_DAYS = 30
ORDER_NAME = "살피 전통시장 홍보 1개월"
FRESH_DAYS = 3                 # 올린 값이 메인에 머무는 날
MAX_PRODUCTS = 50
UNITS = {"g": ("g", 1), "kg": ("g", 1000), "ml": ("ml", 1), "L": ("ml", 1000), "개": ("개", 1)}

# 대구 구 · 군별 전통시장 (가입 화면 고르기). 목록에 없으면 화면에서 직접 적음
MARKETS = {
    "중구": ["서문시장", "교동시장", "염매시장", "남문시장"],
    "동구": ["동구시장", "불로전통시장", "반야월시장", "방촌시장"],
    "서구": ["서부시장", "원대시장"],
    "남구": ["관문시장", "봉덕시장", "대명시장"],
    "북구": ["칠성시장", "팔달신시장", "매천시장", "복현시장"],
    "수성구": ["신매시장", "지산시장"],
    "달서구": ["서남신시장", "와룡시장", "월배시장"],
    "달성군": ["현풍백년도깨비시장", "화원시장"],
    "군위군": ["군위전통시장"],
}


def kca_size(name):
    """참가격 품목 이름 끝 괄호의 양 → (양, 'g'|'ml'|'개'). 예: 배추(1.5~2kg) → (1750, 'g'), 애호박 → (1, '개').
    캔 · 봉 · 인분처럼 무게로 못 바꾸면 None."""
    m = re.search(r"\(([^()]*)\)\s*$", name)
    if not m:
        return (1, "개")
    part = m.group(1).split(",")[-1].strip()
    m = re.fullmatch(r"([\d.]+)(?:~([\d.]+))?\s*(g|kg|ml|L|개입|개)", part)
    if not m:
        return None if re.search(r"\d", part) else (1, "개")   # '흙쪽파' 같은 설명만 있으면 한 개(한 단)
    lo, hi, unit = float(m.group(1)), float(m.group(2) or m.group(1)), m.group(3).replace("개입", "개")
    base, mul = UNITS[unit]
    return ((lo + hi) / 2 * mul, base)


def compare(p, kca):
    """상품 하나 → 참가격 최저가를 같은 양으로 바꾼 값 · 싼 비율. 비교할 수 없으면 kca_same = None."""
    base, mul = UNITS[p["unit"]]
    mine = float(p["qty"]) * mul
    size = kca_size(p["kca_item"]) if kca else None
    out = {**p, "kca_low": kca["low"] if kca else None, "kca_chain": kca["low_chain"] if kca else None,
           "kca_same": None, "save": None, "save_pct": None, "cheaper": False}
    if size and size[1] == base:
        same = round(kca["low"] * mine / size[0])
        out.update(kca_same=same, save=same - p["price"], save_pct=round((same - p["price"]) / same * 100),
                   cheaper=p["price"] < same)
    return out


def _fresh(p, now):
    return datetime.fromisoformat(p["posted_at"]) > now - timedelta(days=FRESH_DAYS)


def _merchant(token):
    """로그인 표 → (계정, 점포 번호). 전통시장 상인이 아니면 403.
    점포는 user_metadata(사용자가 직접 고칠 수 있는 칸)가 아니라 서버만 쓰는 stores.owner_id · kind 로 찾음 (supabase_db.store_of 와 같은 까닭)."""
    user = auth.user_of(token)
    rows = db.select("stores", owner_id=f"eq.{user['id']}", select="id,kind", order="created_at", limit="1")
    if not rows or rows[0].get("kind") != "market":
        raise auth.AuthError("전통시장 상인으로 가입한 계정만 쓸 수 있어요.", 403)
    return user, rows[0]["id"]


def promo_state(store_id):
    rows = db.select("market_promotions", store_id=f"eq.{store_id}", order="ends_on.desc", limit="12")
    today = subscription._today().isoformat()
    on = bool(rows) and rows[0]["ends_on"] >= today
    return {"on": on, "until": rows[0]["ends_on"] if on else None, "price": PRICE, "payments": rows}


def products(token, items):
    """나의 점포: 상품마다 참가격 비교 + 홍보 상태."""
    _, store_id = _merchant(token)
    kca = {x["name"]: x for x in items}
    now = datetime.now(subscription.KST)
    rows = db.select("market_products", store_id=f"eq.{store_id}", order="created_at.desc")
    return {"products": [{**compare(p, kca.get(p["kca_item"])), "fresh": _fresh(p, now)} for p in rows],
            "promo": promo_state(store_id), "fresh_days": FRESH_DAYS}


def _price(v):
    try:
        v = int(v)
    except (TypeError, ValueError):
        v = 0
    if not 0 < v <= 10_000_000:
        raise auth.AuthError("판매가를 원 단위 숫자로 넣어 주세요.")
    return v


def add_product(token, d, items):
    _, store_id = _merchant(token)
    kca = {x["name"]: x for x in items}
    name, unit = (d.get("kca_item") or "").strip(), d.get("unit")
    if name not in kca:
        raise auth.AuthError("참가격 품목 목록에서 골라 주세요.")
    if unit not in UNITS:
        raise auth.AuthError("단위를 골라 주세요.")
    try:
        qty = float(d.get("qty"))
    except (TypeError, ValueError):
        qty = 0
    if not 0 < qty <= 100_000:
        raise auth.AuthError("양을 숫자로 넣어 주세요.")
    size = kca_size(name)
    if not size or size[1] != UNITS[unit][0]:
        want = {"g": "g · kg", "ml": "ml · L", "개": "개"}.get(size[1] if size else "", "")
        raise auth.AuthError(f"이 품목은 {want} 단위로 넣어야 참가격과 비교할 수 있어요." if want else "이 품목은 무게로 비교할 수 없어요. 다른 품목을 골라 주세요.")
    if len(db.select("market_products", store_id=f"eq.{store_id}", select="id")) >= MAX_PRODUCTS:
        raise auth.AuthError(f"상품은 {MAX_PRODUCTS}개까지 올릴 수 있어요.")
    db.insert("market_products", [{"store_id": store_id, "kca_item": name, "note": (d.get("note") or "").strip()[:40] or None,
                                   "price": _price(d.get("price")), "qty": qty, "unit": unit}])
    return products(token, items)


def refresh_product(token, pid, price, items):
    """[다시 올리기]: 오늘 값으로 바꾸고 올린 날을 오늘로 (3일 다시 보임)."""
    _, store_id = _merchant(token)
    rows = db.update("market_products", {"price": _price(price), "posted_at": datetime.now(subscription.KST).isoformat()},
                     id=f"eq.{int(pid)}", store_id=f"eq.{store_id}")
    if not rows:
        raise auth.AuthError("상품을 찾지 못했어요.", 404)
    return products(token, items)


FEATURE_MAX = 3


def set_featured(token, ids, items):
    """홍보하기에서 고른 상품(최대 3개)만 메인에 보이게. 내 점포 상품 · 참가격보다 싼 것만 고를 수 있음."""
    _, store_id = _merchant(token)
    try:
        ids = sorted({int(i) for i in ids or []})
    except (TypeError, ValueError):
        raise auth.AuthError("고른 상품을 다시 확인해 주세요.") from None
    if len(ids) > FEATURE_MAX:
        raise auth.AuthError(f"홍보할 상품은 {FEATURE_MAX}개까지 고를 수 있어요.")
    kca = {x["name"]: x for x in items}
    mine = {p["id"]: p for p in db.select("market_products", store_id=f"eq.{store_id}")}
    for i in ids:
        if i not in mine:
            raise auth.AuthError("상품을 찾지 못했어요.", 404)
        if not compare(mine[i], kca.get(mine[i]["kca_item"]))["cheaper"]:
            raise auth.AuthError("참가격 최저가보다 싼 상품만 홍보할 수 있어요.")
    db.update("market_products", {"featured": False}, store_id=f"eq.{store_id}")
    if ids:
        db.update("market_products", {"featured": True}, store_id=f"eq.{store_id}", id=f"in.({','.join(map(str, ids))})")
    return products(token, items)


def delete_product(token, pid, items):
    _, store_id = _merchant(token)
    db.delete("market_products", id=f"eq.{int(pid)}", store_id=f"eq.{store_id}")   # 내 점포 상품만 지워짐
    return products(token, items)


def checkout(token):
    user, store_id = _merchant(token)
    ck, sk = subscription._keys()
    order_id = f"salpi-promo-{subscription._today():%Y%m%d}-{uuid.uuid4().hex[:10]}"
    subscription._save_app(user, {**(user.get("app_metadata") or {}), "promo_order": {"order_id": order_id, "amount": PRICE}})
    meta = user.get("user_metadata") or {}
    return {"order_id": order_id, "amount": PRICE, "order_name": ORDER_NAME, "client_key": ck or None,
            "customer_key": user["id"], "customer_name": meta.get("name") or "사장님", "mode": "toss" if ck and sk else "mock"}


def confirm(token, payment_key, order_id, amount):
    """결제 확인 → 30일 홍보 (홍보 중이면 끝나는 날 뒤로 30일). 주문 · 금액 확인은 subscription.confirm 과 같음."""
    user, store_id = _merchant(token)
    app = user.get("app_metadata") or {}
    pending = app.get("promo_order") or {}
    if not order_id or pending.get("order_id") != order_id:
        raise auth.AuthError("주문 정보를 찾지 못했어요. 처음부터 다시 결제해 주세요.", 400)
    try:
        amount = int(amount)
    except (TypeError, ValueError):
        amount = None
    if amount != pending.get("amount"):
        raise auth.AuthError("결제 금액이 주문과 달라요. 처음부터 다시 결제해 주세요.", 400)
    ck, sk = subscription._keys()
    if ck and sk:
        if not payment_key:
            raise auth.AuthError("결제 정보가 없어요. 처음부터 다시 결제해 주세요.", 400)
        paid = subscription._toss_confirm(sk, payment_key, order_id, amount)
        mode, method = "toss", paid.get("method")
    else:
        mode, method = "mock", "모의 결제"
    subscription._save_app(user, {**app, "promo_order": None})   # 같은 주문을 두 번 못 쓰게 (order_id unique 도 막음)
    now = promo_state(store_id)
    start = date.fromisoformat(now["until"]) + timedelta(1) if now["on"] else subscription._today()
    row = {"store_id": store_id, "order_id": order_id, "amount": amount, "mode": mode, "method": method,
           "starts_on": start.isoformat(), "ends_on": (start + timedelta(PROMO_DAYS - 1)).isoformat()}
    try:
        db.insert("market_promotions", [row])
    except Exception as e:
        raise ApiError(f"홍보 결제를 저장하지 못했어요 ({type(e).__name__})") from None
    return {**promo_state(store_id), "mode": mode, "approved": {**row, "until": row["ends_on"]}}


def deals(items):
    """메인 '전통시장 최저가': 홍보 중인 점포가 고른 상품(점포마다 최대 3개) 중 3일 안에 올린 · 참가격 최저가보다 싼 것만, 싼 비율 순."""
    today = subscription._today().isoformat()
    ids = sorted({r["store_id"] for r in db.select("market_promotions", ends_on=f"gte.{today}", select="store_id")})
    if not ids:
        return {"deals": [], "fresh_days": FRESH_DAYS}
    inn = f"in.({','.join(ids)})"
    stores = {s["id"]: s for s in db.select("stores", id=inn, select="id,name,district,market,location")}
    since = (datetime.now(subscription.KST) - timedelta(days=FRESH_DAYS)).isoformat()
    kca = {x["name"]: x for x in items}
    out = []
    for p in db.select("market_products", store_id=inn, posted_at=f"gt.{since}", featured="eq.true"):   # 상인이 고른 상품만
        c = compare(p, kca.get(p["kca_item"]))
        s = stores.get(p["store_id"])
        if c["cheaper"] and s:
            out.append({k: c[k] for k in ("id", "kca_item", "note", "price", "qty", "unit", "posted_at", "kca_low", "kca_chain",
                                          "kca_same", "save", "save_pct")} | {"store": s["name"], "market": s["market"], "district": s["district"],
                                                                     "location": s.get("location")})
    out.sort(key=lambda x: -x["save_pct"])
    return {"deals": out, "fresh_days": FRESH_DAYS}


if __name__ == "__main__":   # 자체 확인: python -m account.market
    assert kca_size("배추(1.5~2kg)") == (1750, "g")
    assert kca_size("감자(껍질 있는 감자, 100g)") == (100, "g")
    assert kca_size("CJ 1등급 깨끗한 계란(10개)") == (10, "개")
    assert kca_size("애호박") == (1, "개") and kca_size("쪽파(흙쪽파)") == (1, "개")
    assert kca_size("동원참치 라이트스탠다드(4캔)") is None
    c = compare({"kca_item": "배추(1.5~2kg)", "price": 3000, "qty": 2, "unit": "kg"}, {"low": 4485, "low_chain": "x"})
    assert c["kca_same"] == round(4485 * 2000 / 1750) and c["cheaper"] and c["save_pct"] > 0, c
    assert compare({"kca_item": "배추(1.5~2kg)", "price": 3000, "qty": 2, "unit": "개"}, {"low": 4485, "low_chain": "x"})["kca_same"] is None
    print("ok")
