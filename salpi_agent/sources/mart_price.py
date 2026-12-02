"""대형마트 판매가: 한국소비자원 생필품 가격(참가격) 중 음식 재료만.

대형마트 · 슈퍼마켓 · 백화점 · 편의점에서 실제로 파는 값이라 도매 경락가와 다름.
2주마다 조사하고 달마다 파일 하나로 올라옴 → 가장 최근 파일 하나에서
최근 조사일 판매가와 2주 전(같은 파일의 앞 조사일) 대비 변화를 계산.
같은 회사 매장은 값이 거의 같아서(롯데슈퍼 160곳이 한 값) 매장 평균 대신 회사별 가격으로 봄.
"""

import json
import re
from collections import Counter
from pathlib import Path
from statistics import median
from urllib.parse import quote

from sources.data_sources import kca_latest_file, kca_rows, _cached

# 음식 재료만 고르기: 상품명에 들어 있는 글자로 분류 (위에서부터 먼저 맞는 것)
# 2026-10 파일 592개 상품을 보고 정함. 과자 · 음료 · 술 · 커피 · 즉석밥 · 생활용품은 뺌
SKIP = ["3분", "컵밥", "컵반", "죽(", "볶음밥", "국밥", "곰탕", "육개장", "미역국", "콩나물국", "이유식", "진밥", "퓨레",
        "스프", "핫도그", "초밥", "식빵", "버터롤", "아몬드", "녹차", "잼", "젤리", "햇반", "오뚜기밥", "만쥬", "막걸리"]
CATEGORIES = [
    ("면 · 떡 · 쌀", ["밀가루", "부침가루", "소면", "국수", "당면", "파스타", "스파게티", "우동", "냉면", "떡볶이",
                    "라면", "탕면", "너구리", "왕뚜껑", "쌀(", "진상미", "진미(", "현미("]),
    ("김치 · 가공", ["김치", "단무지", "젓갈", "낙지젓", "명란젓", "오징어젓", "햄", "베이컨", "소시지", "비엔나", "스팸",
                   "만두", "돈까스", "돈카츠"]),
    ("수산", ["갈치", "고등어", "대하(", "오징어(", "부세", "참조기", "새우(", "연어", "참치", "맛살", "크래미", "어묵",
             "미역", "도시락김", "올리브김"]),
    ("식용유", ["카놀라유", "콩기름", "포도씨유", "식용유", "참기름"]),
    ("장 · 양념", ["고추장", "된장", "토장", "쌈장", "간장", "액젓", "고춧가루", "참깨", "식초", "소금", "다시다", "설탕",
                 "물엿", "올리고당", "마요네즈", "케찹", "와사비", "드레싱", "카레", "짜장", "맛선생"]),
    ("유제품 · 두부", ["두부", "우유", "버터", "치즈", "마가린"]),
    ("고기 · 달걀", ["돼지고기", "쇠고기 ", "훈제오리", "토종닭", "계란", "달걀", "유정란", "목초란"]),
    ("채소 · 버섯", ["감자(", "고구마(", "당근(", "대파(", "마늘(", "무(줄기", "배추(", "시금치(", "애호박", "양배추",
                   "양파(", "오이(", "상추(", "깻잎(", "쪽파", "풋고추", "버섯(", "콩나물"]),
]
CATEGORY_NAMES = [c for c, _ in CATEGORIES]

# 매장 이름 앞부분 → 회사 (2026-10 파일: 롯데슈퍼 160 · 이마트 125 · GS더프레시 124 · 현대백화점 14 · 농협 12 · 신세계 5 · 편의점 3)
CHAINS = {"롯데슈퍼": "롯데슈퍼", "GS더프레시": "GS더프레시", "GS25": "GS25", "이마트": "이마트", "현대백화점": "현대백화점",
          "신세계백화점": "신세계백화점", "(주)농협": "농협하나로마트", "세븐일레븐": "세븐일레븐", "CU": "CU"}
# 매장 이름으로 고른 대구 매장 (이름에 지역이 없는 곳은 빠질 수 있음)
DAEGU_STORES = {"이마트만촌점", "이마트반야월점", "이마트성서점", "이마트월배점", "이마트칠성점", "롯데슈퍼대구고산점",
                "롯데슈퍼대구대실점", "롯데슈퍼복현점", "롯데슈퍼수성점", "롯데슈퍼프리미엄황금점", "현대백화점대구점",
                "GS더프레시죽곡점", "GS더프레시본리점"}


# 회사 → 그 회사 온라인 장보기몰의 검색 결과 주소 (2026-11 실제로 열어 확인)
# 현대백화점 · GS더프레시 · 편의점은 맞는 온라인 장보기몰이 없어 가격 비교에서도 뺌 (최저가 = 바로가기 몰)
SHOPS = {
    "이마트": ("이마트몰", "https://emart.ssg.com/search.ssg?query={q}"),
    "신세계백화점": ("SSG.COM", "https://www.ssg.com/search.ssg?query={q}"),
    "농협하나로마트": ("농협몰", "https://www.nonghyupmall.com/BC1F010M/srchTotalList.nh?searchTerm_main={q}&CHAN_C=1101&chanC=1101"),
    "롯데슈퍼": ("롯데마트 제타", "https://lottemartzetta.com/products/search?q={q}"),
}


def _search_word(name):
    """참가격 상품명 → 쇼핑몰 검색어: 괄호 안(용량 · 등급 · 설명)과 용량 글자를 빼고 브랜드 + 상품 이름만.
    '곰표 밀가루 중력다목적용(1kg)' → '곰표 밀가루 중력다목적용', '대파(흙대파, 500~800g)' → '대파'.
    12/2: 예전엔 '대파 흙대파 500~800g'처럼 다 넣어 몰 상품명과 글자가 안 맞아 '검색 결과 없음'이 많았음
    (이마트몰 확인: 예전 검색어 대파 상품 0개 → 바꾼 검색어 43줄)"""
    s = re.sub(r"\([^)]*\)|\[[^\]]*\]", " ", name)
    s = re.sub(r"\d+(?:[.~]\d+)?\s*(?:kg|g|ml|l|L|개입|개|입|인분|인|매|봉|팩|구)", " ", s)
    return " ".join(s.replace(",", " ").split()) or name


def _ingredient(name, state_word=True):
    """참가격 상품명 → 재료 이름만 (몰 검색어). 분류에 쓰는 재료 단어(CATEGORIES)를 그대로 씀 — 브랜드 · 등급 · 용량 · 설명은 버림.
    '1등급 다향 훈제오리(500g)' → '훈제오리', '갈치(냉동, 100g)' → '갈치', '곰표 밀가루 중력다목적용(1kg)' → '밀가루'.
    괄호 안 냉동 · 생물 · 냉장은 앞에 ('냉동 갈치'), 괄호 안에 더 구체적인 이름이 있으면 그걸로 ('밤고구마'). 쇠고기 · 돼지고기는 부위까지 ('쇠고기 등심'). 재료 단어가 없으면 괄호 · 용량만 뺀 이름 (12/2: 몰 검색 결과 없음이 많았음)"""
    base = _search_word(name)
    # 괄호 안 냉동 · 생물 · 냉장은 앞에 붙임 ('갈치(냉동, 100g)' → '냉동 갈치') — 안 붙이면 냉동 카드에서도 생물이 같이 나옴
    state = next((w for w in ("냉동", "생물", "냉장") if re.search(rf"\([^)]*{w}[^)]*\)", name)), "") if state_word else ""
    if name.startswith(("쇠고기", "돼지고기")):
        return " ".join(base.split()[:2])
    # 브랜드 상품(재료 단어로 시작하지 않는 이름)은 브랜드 + 상품 이름 — '고향만두' 를 '만두' 로 찾으면 다른 만두만 나옴,
    # '국산콩두부 부침용' · '찌개용' 은 서로 다른 상품 (12/2). 앞의 등급('1등급')만 뺌
    if not any(name.startswith(w.strip(" (")) for _c, ws in CATEGORIES for w in ws):
        return re.sub(r"^\d+\+*\s*등급\s*", "", base) or base
    for _cat, words in CATEGORIES:
        for w in words:
            if w in name:
                key = w.split("(")[0].strip()  # '무(줄기' → '무'
                # 괄호 안에 더 구체적인 이름이 있으면 그걸로 ('고구마(껍질 있는 밤고구마, 100g)' → '밤고구마', '대파(흙대파, …)' → '흙대파')
                inner = " ".join(re.findall(r"\(([^)]*)\)", name)).replace(",", " ").split()
                key = next((x for x in inner if x.endswith(key) and x != key), key)
                return f"{state} {key}".strip()
    return base


# 냉동 · 생물을 몰 검색으로는 못 가르는 카드 → 그 상품 상세 페이지로 바로 (12/2 직접 골라 확인, 그 몰이 최저가 바로가기 몰일 때만)
# shortcut: 몰이 상품을 내리면 주소가 안 맞음 — 참가격 새 파일(달마다) 올 때 한 번 눌러 확인하고 바꾸기
PRODUCT_PAGES = {
    "고등어(생물, 300~500g)": ("이마트몰", "https://emart.ssg.com/item/itemView.ssg?itemId=1000877126814"),  # 국내산 생물 고등어 1kg 2-4미
}


# 상품마다 그 몰에서 직접 검색해 확인한 검색어 표 (12/2): {몰: {참가격 상품명: 검색어}} — 표에 있으면 그대로, 없으면 _ingredient 규칙
# 확인 방법: 몰에서 이 검색어로 같은 브랜드 · 같은 재료 상품이 나옴. 몰에 그 상품이 없으면 같은 재료 상품이 나오는 검색어
# shortcut: 참가격 새 파일(달마다)이 오면 새 상품은 표에 없어 규칙으로 감 — 그때 다시 확인해 채우기
try:
    VERIFIED = json.loads((Path(__file__).with_name("mart_links.json")).read_text(encoding="utf-8"))
except (OSError, ValueError):
    VERIFIED = {}


def chain_url(chain, name):
    """그 회사 온라인몰에서 이 품목을 찾는 주소 (몰이 없는 회사는 None) — 바로가기 · 팝업의 판매처별 가격 줄 둘 다.
    확인한 검색어 표(VERIFIED) → 상품 페이지(PRODUCT_PAGES) → 재료 이름 규칙(_ingredient) 순."""
    if chain not in SHOPS:
        return None
    mall, url = SHOPS[chain]
    page = PRODUCT_PAGES.get(name)
    if page and page[0] == mall:
        return page[1]
    # 냉동 · 생물을 붙이면 롯데마트 제타 · 농협몰은 못 찾음 ('냉동 갈치' 없음, '갈치'면 냉동 보관용 '손질 갈치'가 나옴, 12/2)
    word = VERIFIED.get(mall, {}).get(name) or _ingredient(name, state_word=mall not in ("롯데마트 제타", "농협몰"))
    return url.format(q=quote(word))


def display_name(item, shop):
    """바로가기 몰에 같은 이름 상품이 없어 재료 이름으로 검색하는 카드는 이름도 그걸로 — 들어가서 같은 이름이 안 보이면 헷갈림 (12/2)
    '목초를 먹고 자란 건강한 닭이 낳은 달걀(15개)' → '달걀(15개)'. 표의 검색어에 원래 브랜드가 남아 있으면 그대로."""
    name = item["name"]
    word = shop and VERIFIED.get(shop["mall"], {}).get(name)
    if not word or _search_word(name).split()[0] in word:
        return name
    i = name.find("(")
    return word + (name[i:] if i >= 0 else "")


def shop_link(item):
    """가장 싼 회사의 온라인몰 바로가기. 그 회사에 몰이 없으면 몰이 있는 회사 중 가장 싼 곳."""
    for c in item["chains"]:   # 이미 가격 낮은 순
        if c["chain"] in SHOPS:
            return {"chain": c["chain"], "mall": SHOPS[c["chain"]][0], "price": c["price"],
                    "lowest": c["chain"] == item["low_chain"], "url": chain_url(c["chain"], item["name"])}
    return None


def category(name):
    if any(s in name for s in SKIP):
        return None
    if name.startswith("쇠고기"):   # '쇠고기 다시다'처럼 뒤에 붙는 경우와 구분
        return "고기 · 달걀"
    return next((c for c, words in CATEGORIES if any(w in name for w in words)), None)


def chain(store):
    return next((c for prefix, c in CHAINS.items() if store.startswith(prefix)), store)


def _regular(r):
    """할인 · 1+1 표시가 없는 평소 가격."""
    return r.get("세일여부") != "Y" and r.get("원플러스원") != "Y"


def _by_chain(rows):
    """회사별 가격 = 그 회사 매장 값의 가운데 값."""
    groups = {}
    for r in rows:
        groups.setdefault(chain(r["판매업소"]), []).append(r)
    return {c: {"price": round(median(r["판매가격"] for r in g)), "stores": len(g), "channel": g[0]["제조사"]}
            for c, g in groups.items()}   # '제조사' 칸에 매장 종류(대형마트 · 슈퍼마켓 …)가 들어 있음


# 몰 어디서도 냉동 · 생물이 검색으로 안 갈려서 한 카드로 합침 (12/2 팀 확인)
MERGED = {"갈치(냉동, 100g)": "갈치(100g)", "갈치(생물, 100g)": "갈치(100g)"}


def _summary(rows):
    """한 파일의 행 → 음식 재료별 회사별 최근 판매가 · 2주 전 대비 · 대구 매장."""
    dates = sorted({r["조사일"] for r in rows})
    last, prev = dates[-1], (dates[-2] if len(dates) > 1 else None)
    by_item = {}
    for r in rows:
        cat = category(r["상품명"] or "")
        if cat and r.get("판매가격") and chain(r["판매업소"]) in SHOPS:   # 온라인몰이 있는 회사만 비교 (최저가 = 바로가기 몰)
            by_item.setdefault(MERGED.get(r["상품명"], r["상품명"]), {"cat": cat, "rows": []})["rows"].append(r)

    items = []
    for name, v in by_item.items():
        now = [r for r in v["rows"] if r["조사일"] == last]
        if not now:
            continue
        regular = [r for r in now if _regular(r)] or now   # 전부 할인이면 할인가라도 씀
        before = _by_chain([r for r in v["rows"] if r["조사일"] == prev and _regular(r)])
        chains = []
        for c, x in _by_chain(regular).items():
            old = before.get(c, {}).get("price")
            chains.append({"chain": c, **x, "prev": old, "change_pct": round((x["price"] / old - 1) * 100, 1) if old else None})
        chains.sort(key=lambda x: x["price"])
        moved = [x["change_pct"] for x in chains if x["change_pct"] is not None]
        daegu = [r["판매가격"] for r in regular if r["판매업소"] in DAEGU_STORES]
        sale = [r["판매가격"] for r in now if not _regular(r)]
        items.append({
            "name": name, "category": v["cat"], "low": chains[0]["price"], "low_chain": chains[0]["chain"],
            "high": chains[-1]["price"], "typical": round(median(x["price"] for x in chains)), "chains": chains,
            "up_chains": sum(p > 0 for p in moved), "down_chains": sum(p < 0 for p in moved),
            "change_pct": round(median(moved), 1) if moved else None,   # 회사별 변화의 가운데 값
            "daegu": {"price": round(median(daegu)), "stores": len(daegu)} if daegu else None,
            "sale_min": min(sale) if sale else None,
        })
    items.sort(key=lambda x: (CATEGORY_NAMES.index(x["category"]), x["name"]))
    return {"date": last, "prev_date": prev, "categories": CATEGORY_NAMES, "items": items}


def mart_prices():
    """가장 최근 파일의 음식 재료 판매가 (파일마다 한 번만 계산해 보관)."""
    f = kca_latest_file()
    data = _cached(f"kca3_{f['uddi']}", None, lambda: _summary(kca_rows(f["uddi"])))
    items = []
    for x in data["items"]:   # 링크 · 이름은 보관한 계산 결과 위에 매번 붙임 (주소를 바꿔도 바로 반영)
        shop = shop_link(x)
        items.append({**x, "name": display_name(x, shop), "shop": shop,
                      "chains": [{**c, "url": chain_url(c["chain"], x["name"])} for c in x["chains"]]})
    same = Counter(x["name"] for x in items)
    for x, raw in zip(items, data["items"]):   # 바꾼 이름이 겹치면 ('중력 밀가루(1kg)' 둘) 원래 이름으로 — 같은 이름 카드 둘은 헷갈림
        if same[x["name"]] > 1:
            x["name"] = raw["name"]
    return {**data, "items": items, "file_date": f["date"], "source": "한국소비자원 생필품 가격 정보(참가격)"}
