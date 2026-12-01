"""나의 가게 메뉴 고치기 · 추가 · 판매 중지 (메뉴별 원가율 칸의 [수정] · [+ 메뉴 추가]).

- 메뉴는 지우지 않고 '판매 중지'(is_active=false)만 한다. 메뉴를 지우면 판매 기록(sales_daily)까지
  함께 지워져 내일 준비(수요 예측)가 망가지기 때문.
- 재료는 품목 목록(items)에서 고른다. 아무 이름이나 받으면 가격을 찾지 못해 원가율을 계산할 수 없음.
- 고르는 목록은 하나로 합침 (사장님이 어디서 불러올지 고르지 않게): 표준 재료 + 우리 가게 재고에 직접 넣은 재료
  + 영수증 '분석 제외' 줄. 이름이 같으면(띄어쓰기 무시) 한 번만.
- 영수증의 '분석 제외' 줄(재료 목록에 없는 줄)도 고를 수 있다: 영수증 이름 · 값을 그대로 가져와 재료로 만들고
  그 이름의 예전 영수증 줄을 이어 줌 → 원가율 · 마진 · 재고에 바로 쓰임 (시세 비교 · 싸게 샀는지 판단만 못함)
- 손질 손실률은 화면에 보이지 않는다. 고칠 때는 원래 값을 그대로 두고, 새 재료는 0으로 넣는다.
"""

from datetime import datetime, timedelta, timezone

from price import units
from store import inventory, menu_cost
from sources import supabase_db as db

MAX_NAME = 30
RECEIPT_NOTE = "영수증 분석 제외 줄에서 가져온 재료"
RECEIPT_GROUP = "영수증에서 가져오기"


def _pack(raw_name):
    """영수증 이름의 무게 · 용량 → (기준 단위, 영수증 1개 = 기준 단위 몇). '봉콩나물200G' → ('kg', 0.2) · '콩나물 1봉' → ('개', 1)"""
    p = units.parse_pack(raw_name)
    u = units._norm_unit(p[1]) if p else ""
    if u in units._WEIGHT:
        return "kg", p[0] * units._WEIGHT[u]
    if u in units._VOLUME:
        return "L", p[0] * units._VOLUME[u]
    return "개", 1.0


def _unlisted_lines(store_id):
    """재료 목록에 안 이어진 영수증 줄 (오래된 것부터)."""
    days = {p["id"]: p["purchased_on"] for p in db.select("purchases", store_id=f"eq.{store_id}", select="id,purchased_on")}
    if not days:
        return []
    lines = db.select("purchase_items", purchase_id=f"in.({','.join(map(str, days))})", item_id="is.null",
                      select="id,purchase_id,raw_name,qty_base,amount")
    return sorted((r for r in lines if r["amount"] > 0 and float(r["qty_base"]) > 0),
                  key=lambda r: (days[r["purchase_id"]], r["id"]))


def unlisted(store_id):
    """메뉴 재료로 고를 수 있는 '분석 제외' 줄: 영수증 이름마다 가장 최근 값 → 기준 단위 단가."""
    latest = {r["raw_name"]: r for r in _unlisted_lines(store_id)}
    out = []
    for raw, r in sorted(latest.items()):
        unit, per = _pack(raw)
        # shortcut: 이어지지 않은 줄의 qty_base 는 영수증 개수라고 봄 (저장할 때 AI 양이 없으면 개수가 들어감), 틀리면 영수증 고치기로
        out.append({"raw_name": raw, "unit": unit, "price": round(r["amount"] / (float(r["qty_base"]) * per), 2)})
    return out


def _from_receipt(store_id, raw_name):
    """'분석 제외' 영수증 줄 → 재료로 만들고(이름 그대로) 같은 이름의 예전 줄 · 다음 영수증을 그 재료로 이어 줌. 재료 id 를 돌려줌."""
    raw = str(raw_name or "").strip()
    lines = [r for r in _unlisted_lines(store_id) if r["raw_name"] == raw]
    if not lines:
        raise ValueError(f"'{raw}' 영수증 줄을 찾지 못했어요. 창을 닫고 다시 열어 주세요")
    unit, per = _pack(raw)
    found = db.select("items", name=f"eq.{raw}", select="id")
    item_id = found[0]["id"] if found else db.insert(
        "items", [{"name": raw, "category": "기타", "base_unit": unit, "note": RECEIPT_NOTE}])[0]["id"]
    for r in lines:
        db.update("purchase_items", {"item_id": item_id, "qty_base": round(float(r["qty_base"]) * per, 3)}, id=f"eq.{r['id']}")
    db.upsert("item_aliases", [{"alias": raw, "item_id": item_id, "base_qty_per_unit": round(per, 3)}], "alias")
    return item_id


def editor_data(store_id):
    """입력 창에 필요한 것: 재료 목록(+ 최근 영수증 단가) · 메뉴(판매 중 · 중지) · 자주 쓰는 메뉴 틀."""
    # 서로 상관없는 읽기 5개를 동시에 (12/1 속도: 차례로 부르면 3 ~ 5초)
    rows, stock, price_rows, menus, extra = db.together(
        lambda: db.select("items", select="id,name,category,base_unit,note", order="category,name"),
        lambda: inventory._stock(store_id),
        lambda: db.select("v_latest_purchase_price", store_id=f"eq.{store_id}", select="item_id,unit_price_base"),
        lambda: db.select("menus", store_id=f"eq.{store_id}", select="id,name,price,is_active", order="id"),
        lambda: unlisted(store_id))
    mine = set(stock)   # 재고 창에서 직접 넣은 재료는 우리 가게 재고에 있는 것만 (다른 가게 것은 안 보이게)
    items = [i for i in rows if i.get("note") != inventory.OWN_NOTE or i["id"] in mine]
    prices = {p["item_id"]: float(p["unit_price_base"]) for p in price_rows if p["unit_price_base"] is not None}
    recipes = db.select("recipe_items", menu_id=f"in.({','.join(str(m['id']) for m in menus) or 0})",
                        select="menu_id,item_id,qty_per_serving,loss_rate")
    by_name = {i["name"]: i for i in items}
    templates = []
    for name, rows in menu_cost.STANDARD_RECIPES.items():   # 표준 레시피(g · 모 · 개) → 품목 기준 단위(kg · 모 · 개)
        recipe = [{"item_id": by_name[n]["id"], "qty": a / 1000 if u == "g" and by_name[n]["base_unit"] == "kg" else a}
                  for n, a, u in rows if n in by_name]
        if recipe:
            templates.append({"name": name, "recipe": recipe})
    # '분석 제외' 영수증 줄은 음수 번호로 함께 보냄 (고르고 저장하면 그때 재료가 됨)
    # shortcut: 재료 이름과 같은 영수증 줄은 목록에서 빼기만 함 (그 줄은 재료에 안 이어져 가격이 안 따라옴, 영수증 고치기로 이으면 됨)
    flat = lambda t: t.replace(" ", "")
    have = {flat(i["name"]) for i in items}
    from_receipt = [{"id": -n, "name": u["raw_name"], "raw_name": u["raw_name"], "category": RECEIPT_GROUP,
                     "unit": u["unit"], "price": u["price"]} for n, u in enumerate(extra, 1)
                    if flat(u["raw_name"]) not in have]
    return {
        "items": [{"id": i["id"], "name": i["name"], "category": i["category"], "unit": i["base_unit"],
                   "price": prices.get(i["id"])} for i in items] + from_receipt,
        "menus": [{"id": m["id"], "name": m["name"], "price": m["price"], "active": m["is_active"],
                   "recipe": [{"item_id": r["item_id"], "qty": float(r["qty_per_serving"]), "loss": float(r["loss_rate"])}
                              for r in recipes if r["menu_id"] == m["id"]]} for m in menus],
        "templates": templates,
    }


def set_price(store_id, item_id, price):
    """영수증 가격이 없는 재료에 사장님이 기준 단위(kg · L · 모 · 개)당 가격을 직접 넣음.
    '직접 입력' 구매 한 줄로 저장 → 원가율이 영수증 단가와 똑같이 씀. 나중에 영수증이 들어오면 더 최근 값이라 그걸 씀."""
    try:
        item_id, price = int(item_id), int(price)
    except (TypeError, ValueError):
        raise ValueError("가격을 숫자로 적어 주세요") from None
    if not 1 <= price <= 10_000_000:
        raise ValueError("가격은 1원 ~ 1,000만 원 사이로 적어 주세요")
    if not db.select("items", id=f"eq.{item_id}", select="id"):
        raise ValueError("재료를 찾지 못했어요")
    today = datetime.now(timezone(timedelta(hours=9))).date().isoformat()
    p = db.insert("purchases", [{"store_id": store_id, "purchased_on": today, "supplier": "직접 입력",
                                 "total_amount": price, "source": "manual"}])[0]
    db.insert("purchase_items", [{"purchase_id": p["id"], "item_id": item_id, "raw_name": "직접 입력", "qty_base": 1, "amount": price}])
    return {"item_id": item_id, "price": price}


def _check(body, item_ids):
    name = str(body.get("name") or "").strip()
    if not name:
        raise ValueError("메뉴 이름을 적어 주세요")
    if len(name) > MAX_NAME:
        raise ValueError(f"메뉴 이름은 {MAX_NAME}자까지 적을 수 있어요")
    try:
        price = int(body.get("price"))
    except (TypeError, ValueError):
        raise ValueError("판매가를 숫자로 적어 주세요") from None
    if not 100 <= price <= 1_000_000:
        raise ValueError("판매가는 100원 ~ 100만 원 사이로 적어 주세요")
    recipe, seen = [], set()
    for r in body.get("recipe") or []:
        try:
            item_id, qty = int(r.get("item_id")), float(r.get("qty"))
        except (TypeError, ValueError):
            raise ValueError("재료와 양을 다시 확인해 주세요") from None
        if item_id not in item_ids:
            raise ValueError("목록에 없는 재료가 있어요")
        if item_id in seen:
            raise ValueError("같은 재료가 두 번 들어 있어요. 한 줄로 합쳐 주세요")
        if not 0 < qty < 100:
            raise ValueError("재료 양은 0보다 크게 적어 주세요")
        seen.add(item_id)
        recipe.append({"item_id": item_id, "qty": qty})
    if not recipe:
        raise ValueError("재료를 한 가지 이상 넣어 주세요")
    return name, price, recipe


def _shape(name, price, recipe):
    """메뉴 비교용 모양: (이름, 판매가, 재료별 양) — 순서는 상관없음."""
    try:
        rows = sorted((int(r["item_id"]), round(float(r["qty"]), 4)) for r in recipe or [] if r.get("item_id") is not None)
    except (TypeError, ValueError, KeyError):
        rows = None
    return str(name or "").strip(), int(price or 0), rows


def _check_unchanged(store_id, menu_id, base):
    """화면이 고치기 창을 열었을 때 본 메뉴(base)와 지금 DB 가 다르면 거절 (12/1: 두 창에서 같은 메뉴를 고치면 나중 창이 말없이 덮어썼음).
    base 를 안 보내는 예전 화면은 확인 없이 저장."""
    now = db.select("menus", id=f"eq.{menu_id}", store_id=f"eq.{store_id}", select="name,price")
    if not now:
        raise ValueError("메뉴를 찾지 못했어요")
    rec = [{"item_id": r["item_id"], "qty": r["qty_per_serving"]}
           for r in db.select("recipe_items", menu_id=f"eq.{menu_id}", select="item_id,qty_per_serving")]
    if _shape(now[0]["name"], now[0]["price"], rec) != _shape(base.get("name"), base.get("price"), base.get("recipe")):
        raise ValueError("다른 창이나 기기에서 이 메뉴를 먼저 고쳤어요. 창을 닫고 다시 열어 고쳐 주세요")


def save(store_id, menu_id, body):
    """menu_id 가 없으면 새 메뉴, 있으면 고치기. 같은 이름의 판매 중지 메뉴가 있으면 그 메뉴를 다시 살림."""
    for r in body.get("recipe") or []:
        if r.get("raw_name"):   # '분석 제외' 영수증 줄을 고른 재료
            r["item_id"] = _from_receipt(store_id, r["raw_name"])
    item_ids = {i["id"] for i in db.select("items", select="id")}
    name, price, recipe = _check(body, item_ids)
    if menu_id is not None and isinstance(body.get("base"), dict):
        _check_unchanged(store_id, menu_id, body["base"])
    same = db.select("menus", store_id=f"eq.{store_id}", name=f"eq.{name}", select="id,is_active")
    other = [m for m in same if m["id"] != menu_id]
    if menu_id is None:
        if other and other[0]["is_active"]:
            raise ValueError(f"'{name}' 메뉴가 이미 있어요. 그 메뉴의 [수정]을 눌러 고쳐 주세요")
        if other:   # 판매 중지했던 같은 이름 메뉴 → 다시 판매 (판매 기록도 이어짐)
            menu_id = other[0]["id"]
        else:
            menu_id = db.insert("menus", [{"store_id": store_id, "name": name, "price": price}])[0]["id"]
    elif other:
        raise ValueError(f"'{name}' 이름을 쓰는 다른 메뉴가 있어요. 다른 이름으로 적어 주세요")
    if not db.update("menus", {"name": name, "price": price, "is_active": True}, id=f"eq.{menu_id}", store_id=f"eq.{store_id}"):
        raise ValueError("메뉴를 찾지 못했어요")
    # 재료: 원래 있던 재료는 손질 손실률을 그대로 두고 양만 바꿈, 빠진 재료는 지움
    loss = {r["item_id"]: r["loss_rate"] for r in db.select("recipe_items", menu_id=f"eq.{menu_id}", select="item_id,loss_rate")}
    db.upsert("recipe_items", [{"menu_id": menu_id, "item_id": r["item_id"], "qty_per_serving": round(r["qty"], 4),
                                "loss_rate": loss.get(r["item_id"], 0)} for r in recipe], "menu_id,item_id")
    gone = set(loss) - {r["item_id"] for r in recipe}
    if gone:
        db.delete("recipe_items", menu_id=f"eq.{menu_id}", item_id=f"in.({','.join(map(str, gone))})")
    return {"menu_id": menu_id, "name": name}


def stop(store_id, menu_id):
    """판매 중지: 원가율 · 내일 준비 목록에서 빠지고, 판매 기록과 레시피는 남는다."""
    rows = db.update("menus", {"is_active": False}, id=f"eq.{menu_id}", store_id=f"eq.{store_id}")
    if not rows:
        raise ValueError("메뉴를 찾지 못했어요")
    return {"menu_id": menu_id, "name": rows[0]["name"]}
