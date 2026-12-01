"""판매 기록 입력 · 확인 — 하루에 메뉴별로 몇 그릇 팔았는지 (Supabase sales_daily).

- GET  /api/sales?date=2026-11-24 : 그날 메뉴(판매 중인 것)마다 홀 · 배달 그릇 수 + 최근 입력한 날
- PUT  /api/sales                  : {date, items: [{menu_id, hall, delivery}]} 저장 → 내일 준비 · 원가율이 다시 계산됨
- 하루 판매를 올리면 판매율 분석 1회 (account/trial.py feature=sales, 같은 날짜를 고쳐 올리면 다시 세지 않음)
- 빈칸(None)은 '안 넣음' → 그 칸은 건드리지 않음. 0은 '안 팔림'으로 저장
- 오늘(영업일) 판매를 저장하면 그릇 수 × 레시피 양(손질 손실 포함)만큼 재고를 줄임 (고치면 바뀐 만큼만, 지난 날짜는 재고 그대로)
- 지금은 시연 가게 한 곳 (영수증 · 메뉴와 같음, supabase_db.DEMO_STORE)
- 영업시간(stores.open_time · close_time): 마감이 자정을 넘기면(11:00 ~ 02:00) 새벽 마감 전까지는 전날을 '오늘'로 봄
  PUT /api/sales/hours {open, close} 로 저장
"""
import re
import time as _time
from datetime import date, datetime, time, timedelta, timezone

from sources import supabase_db as db
from sources.data_sources import ApiError, ApiKeyMissing
from store import inventory

KST = timezone(timedelta(hours=9))
MAX_QTY = 2000          # 한 메뉴 하루 최대 그릇 수
BACK_DAYS = 60          # 며칠 전까지 고칠 수 있나
CHANNELS = {"hall": "홀", "delivery": "배달"}


DEFAULT_HOURS = ("11:00", "21:00")


_hours_memo, HOURS_TTL = {}, 60   # 영업시간은 거의 안 바뀌는데 판매 저장 한 번에 4번씩 읽었음 → 1분 기억 (바꾸면 set_hours 가 지움)


def hours(store_id):
    """가게 영업시간 ("HH:MM", "HH:MM"). DB에 칸이 아직 없거나(schema.sql 의 alter 전) 비었으면 기본값."""
    hit = _hours_memo.get(store_id)
    if hit and _time.time() - hit[0] < HOURS_TTL:
        return hit[1]
    try:
        r = db.select("stores", id=f"eq.{store_id}", select="open_time,close_time")
    except ApiError:
        return DEFAULT_HOURS
    r = r[0] if r else {}
    out = (str(r.get("open_time") or DEFAULT_HOURS[0])[:5], str(r.get("close_time") or DEFAULT_HOURS[1])[:5])
    _hours_memo[store_id] = (_time.time(), out)
    return out


def business_day(now, open_t, close_t):
    """영업일: 마감이 자정을 넘기는 가게(마감 <= 개점)는 새벽 마감 시각 전까지 전날."""
    o, c = time.fromisoformat(open_t), time.fromisoformat(close_t)
    return now.date() - timedelta(1) if c <= o and now.time() < c else now.date()


assert business_day(datetime(2026, 11, 27, 1, 30), "11:00", "02:00") == date(2026, 11, 26)   # 새벽 1:30 마감 전 → 전날
assert business_day(datetime(2026, 11, 27, 3, 0), "11:00", "02:00") == date(2026, 11, 27)
assert business_day(datetime(2026, 11, 27, 1, 30), "11:00", "21:00") == date(2026, 11, 27)   # 자정 전 마감 가게는 그대로


def _today(store_id=db.DEMO_STORE):
    return business_day(datetime.now(KST).replace(tzinfo=None), *hours(store_id))


def set_hours(store_id, open_t, close_t):
    for t in (open_t, close_t):
        if not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", str(t or "")):
            raise ValueError("영업시간은 11:00 처럼 시:분으로 넣어 주세요")
    if open_t == close_t:
        raise ValueError("개점과 마감 시간이 같아요")
    try:
        db.update("stores", {"open_time": open_t, "close_time": close_t}, id=f"eq.{store_id}")
        _hours_memo.pop(store_id, None)
    except ApiError:
        # DB stores 표에 open_time · close_time 칸이 없으면 여기로 옴 (supabase/schema.sql 의 영업시간 줄을 실행해야 함)
        print("[영업시간] 저장 실패: stores.open_time · close_time 칸이 없거나 DB 오류", flush=True)
        raise ValueError("영업시간을 저장하지 못했어요. 잠시 뒤 다시 해 주세요")
    return {"open_time": open_t, "close_time": close_t, "today": _today(store_id).isoformat()}


def _day(text, today):
    try:
        d = date.fromisoformat(text) if text else today
    except (TypeError, ValueError):
        raise ValueError("날짜는 2026-11-24 형식으로 보내 주세요")
    if d > today:
        raise ValueError("오늘보다 뒤 날짜는 넣을 수 없어요")
    if d < today - timedelta(BACK_DAYS):
        raise ValueError(f"{BACK_DAYS}일보다 오래된 날짜는 고칠 수 없어요")
    return d


def _menus(store_id):
    return db.select("menus", store_id=f"eq.{store_id}", is_active="is.true", select="id,name,price", order="id")


def _last_day(store_id):
    rows = db.select("sales_daily", store_id=f"eq.{store_id}", select="sale_date", order="sale_date.desc", limit="1")
    return rows[0]["sale_date"] if rows else None


def day(store_id, text=None):
    """그날 메뉴별 홀 · 배달 그릇 수 (안 넣은 칸은 None) + 영업시간 · 영업일 기준 오늘."""
    h = hours(store_id)
    today = business_day(datetime.now(KST).replace(tzinfo=None), *h)
    d = _day(text, today)
    rows, active, last = db.together(   # 서로 상관없는 읽기 3개를 동시에
        lambda: db.select("sales_daily", store_id=f"eq.{store_id}", sale_date=f"eq.{d.isoformat()}", select="menu_id,channel,qty"),
        lambda: _menus(store_id), lambda: _last_day(store_id))
    got = {(r["menu_id"], r["channel"]): r["qty"] for r in rows}
    menus = [{"menu_id": m["id"], "name": m["name"], "price": m["price"],
              "hall": got.get((m["id"], "홀")), "delivery": got.get((m["id"], "배달"))} for m in active]
    entered = [m for m in menus if m["hall"] is not None or m["delivery"] is not None]
    return {"date": d.isoformat(), "today": today.isoformat(), "open_time": h[0], "close_time": h[1], "menus": menus, "entered": bool(entered),
            "total": sum((m["hall"] or 0) + (m["delivery"] or 0) for m in menus),
            "sales_won": sum(((m["hall"] or 0) + (m["delivery"] or 0)) * m["price"] for m in menus),
            "last_sales_date": last}


def _qty(v, label):
    if v is None or v == "":
        return None
    try:
        q = float(v)
    except (TypeError, ValueError):
        raise ValueError(f"{label}: 그릇 수는 숫자로 넣어 주세요")
    if q < 0 or q != int(q):
        raise ValueError(f"{label}: 그릇 수는 0 이상 정수로 넣어 주세요")
    if q > MAX_QTY:
        raise ValueError(f"{label}: 하루 {MAX_QTY}그릇까지 넣을 수 있어요")
    return int(q)


def save(store_id, body):
    """메뉴별 홀 · 배달 그릇 수 저장. → 저장한 뒤의 그날 판매 (day 와 같은 모양) + 이 날짜를 처음 넣었는지(new)"""
    today = _today(store_id)
    d = _day(body.get("date"), today)
    active, old = db.together(
        lambda: _menus(store_id),
        lambda: db.select("sales_daily", store_id=f"eq.{store_id}", sale_date=f"eq.{d.isoformat()}", select="menu_id,channel,qty"))
    menus = {m["id"]: m for m in active}
    rows = []
    for x in body.get("items") or []:
        mid = x.get("menu_id")
        if mid not in menus:
            raise ValueError("판매 중인 메뉴가 아니에요. 메뉴 목록을 새로 불러와 주세요")
        for key, channel in CHANNELS.items():
            q = _qty(x.get(key), f"{menus[mid]['name']} {channel}")
            if q is not None:
                rows.append({"store_id": store_id, "menu_id": mid, "sale_date": d.isoformat(), "channel": channel, "qty": q})
    if not rows:
        raise ValueError("그릇 수를 하나 이상 넣어 주세요")
    db.upsert("sales_daily", rows, "store_id,menu_id,sale_date,channel")
    if d == today:   # 오늘(영업일) 판매만 재고를 줄임. 지난 날짜는 예측용 기록만 (spec F11 · F18)
        _use_stock(store_id, rows, {(r["menu_id"], r["channel"]): r["qty"] for r in old})
    return {**day(store_id, d.isoformat()), "new": not old, "saved_rows": len(rows)}


def stock_use(rows, old, recipes):
    """판매 줄 · 저장 전 그릇 수 · 레시피 → {item_id: 줄일 양}. 같은 날짜를 고치면 바뀐 그릇 수만큼만 (줄이면 되돌림)."""
    out = {}
    for r in rows:
        bowls = r["qty"] - (old.get((r["menu_id"], r["channel"])) or 0)
        for x in recipes.get(r["menu_id"], []):
            need = bowls * float(x["qty_per_serving"]) / (1 - float(x["loss_rate"] or 0))   # 손질 손실 포함
            out[x["item_id"]] = out.get(x["item_id"], 0) - need
    return out


assert stock_use([{"menu_id": 1, "channel": "홀", "qty": 5}], {(1, "홀"): 3},
                 {1: [{"item_id": 7, "qty_per_serving": 0.1, "loss_rate": 0.5}]}) == {7: -0.4}   # 2그릇 더 × 0.1 ÷ 0.5


def _use_stock(store_id, rows, old):
    """재고 저장이 실패해도 판매 기록은 그대로 (재고는 화면에서 고칠 수 있음)."""
    try:
        ids = ",".join(str(m) for m in {r["menu_id"] for r in rows})
        recipes = {}
        for x in db.select("recipe_items", menu_id=f"in.({ids})", select="menu_id,item_id,qty_per_serving,loss_rate"):
            recipes.setdefault(x["menu_id"], []).append(x)
        inventory.adjust(store_id, stock_use(rows, old, recipes))
    except (ApiError, ApiKeyMissing) as e:
        print(f"판매 재고 반영 실패: {e}")
