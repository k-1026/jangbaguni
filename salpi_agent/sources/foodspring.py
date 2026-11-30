"""식봄(foodspring.co.kr) 검색 결과에서 실제 판매 상품 · 가격을 가져온다.

살피는 아무것도 팔지 않는다. 상품을 보여 주고 식봄 상품 페이지로 연결만 한다.
식봄 검색 페이지에 들어 있는 상품 데이터(__NEXT_DATA__)를 읽으며, 6시간마다 다시 받는다.
식봄은 배송 지역마다 판매자가 달라 실제 대구 가격과 다를 수 있다.
"""

import json
import re
import time

import requests

from price.units import _WEIGHT, _norm_unit, parse_pack
from sources.data_sources import CACHE_DIR, EXTRA_ITEMS, FOODSPRING_SEARCH, ITEMS

HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                         "(KHTML, like Gecko) Chrome/130.0 Safari/537.36"}
DETAIL_URL = "https://www.foodspring.co.kr/goods/detail/{}"

# 검색어와 상품 이름 거르기 (예: '무' 검색에 '무세척 당근'이 섞이지 않게)
# 고기 · 수산물 · 계란(EXTRA_ITEMS)은 KAMIS 조사 품목과 같은 것만: 국내산/수입 · 부위 · 생물/냉동을 맞추고 선물세트 · 양념 · 가공은 뺌 (11/30, 식봄 검색 결과를 보고 정함)
IMPORT = r"수입|스페인|칠레|멕시코|독일|네덜란드|캐나다|미국|덴마크|오스트리아|브라질|프랑스|벨기에|헝가리|포르투갈|호주"
SEARCH_WORD = {"청양고추": "청양고추", "애호박": "애호박", "무": "세척무",
               "수입 소고기 갈비살": "소갈비살", "돼지고기 앞다리": "돼지 앞다리", "돼지고기 삼겹살": "삼겹살", "돼지고기 목심": "돼지 목살",
               "수입 돼지고기 삼겹살": "수입 삼겹살", "닭고기": "생닭", "명태": "동태", "새우": "흰다리새우"}
NAME_MUST = {"무": re.compile(r"(^|[\s(★】\]])(세척)?무([\s(]|$)"), "오이": re.compile(r"오이(?!고추)"),
             "가지": re.compile(r"가지(?!버섯)"), "배추": re.compile(r"(?<!양)배추(?!김치)"),
             "한우 등심": re.compile(r"한우.*등심"), "한우 양지": re.compile(r"한우.*양지"),
             "수입 소고기 갈비살": re.compile(r"갈비살|늑간"),
             "돼지고기 앞다리": re.compile(r"앞다리|전지"), "돼지고기 삼겹살": re.compile(r"삼겹"),
             "돼지고기 목심": re.compile(r"목(살|심)"), "수입 돼지고기 삼겹살": re.compile(rf"(?=.*삼겹)(?=.*({IMPORT}))"),
             "닭고기": re.compile(r"생닭|통닭|육계|닭\s*\d+\s*호|백숙용"), "계란": re.compile(r"계란|달걀"),
             "명태": re.compile(r"동태|명태"), "굴": re.compile(r"(^|[\s(\]])(생)?굴([\s(\d]|$)"), "새우": re.compile(r"새우")}
NAME_SKIP = {"한우 등심": r"선물|세트", "한우 양지": r"선물|세트", "수입 소고기 갈비살": r"한우|국내산|돼지|양념",
             "돼지고기 앞다리": rf"{IMPORT}|삶은|양념|목전지", "돼지고기 삼겹살": rf"{IMPORT}|모돈|양념|훈제",
             "돼지고기 목심": rf"{IMPORT}|양념|목전지", "수입 돼지고기 삼겹살": r"양념|훈제",
             "닭고기": r"가슴|다리|날개|안심|순살|정육|훈제|양념|튀김|토종", "계란": r"메추리|구운|맥반석|훈제|액란|삶은|장조림",
             "고등어": r"간|자반|필렛|순살|통조림", "새우": r"새우젓|깐|칵테일|튀김|볶음", "명태": r"포|채|알|곤이|이리|코다리",
             "굴": r"소스|굴비", "홍합": r"깐|자숙|살"}
NAME_SKIP = {k: re.compile(v) for k, v in NAME_SKIP.items()}


def _kg(standard, name):
    """규격 + 이름의 전체 무게(kg), 없으면 None. '1kg x 10' 같은 묶음은 곱하고 범위는 가운데 (units.parse_pack)"""
    pack = parse_pack(f"{standard or ''} {name}")
    w = pack and _WEIGHT.get(_norm_unit(pack[1]))
    return round(pack[0] * w, 3) if w else None


def _fetch(item):
    word = SEARCH_WORD.get(item, item)
    html = requests.get(FOODSPRING_SEARCH, params={"key": word}, headers=HEADERS, timeout=30).text
    m = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', html, re.S)
    if not m:
        return []
    rec = json.loads(m.group(1))["props"]["pageProps"].get("initialRecords", {})
    goods = []
    for nid in dict.fromkeys(re.findall(r"/goods/detail/(\d+)", html)):   # 검색 순위 순서
        g = rec.get(f"goods_{nid}")
        price = rec.get(f"client:goods_{nid}:price") or {}
        if not g or not price.get("salePrice"):
            continue
        vendor = rec.get((g.get("vendor") or {}).get("__ref", ""), {})
        image = rec.get(f"client:goods_{nid}:images") or {}
        kg = _kg(g.get("standard"), g["name"])
        goods.append({
            "nid": int(nid), "name": g["name"], "standard": g.get("standard"),
            "sale_price": price["salePrice"], "original_price": price.get("originalPrice"),
            "discount_rate": price.get("discountRate"), "kg": kg,
            "price_per_kg": round(price["salePrice"] / kg) if kg else None,
            "vendor": vendor.get("name"), "image": image.get("listingUrl"),
            "free_delivery": g.get("isFreeDelivery"), "url": DETAIL_URL.format(nid),
        })
    return goods


def _goods(item):
    """6시간 안에 받은 게 있으면 그것을, 새로 받기에 실패하면(식봄이 막거나 빈 응답) 마지막으로 받은 것을 씀."""
    path = CACHE_DIR / f"foodspring_{item}.json"
    if path.exists() and time.time() - path.stat().st_mtime < 6 * 3600:
        return json.loads(path.read_text(encoding="utf-8"))
    try:
        goods = _fetch(item)
    except (requests.RequestException, ValueError, KeyError):
        goods = []
    if goods:
        path.write_text(json.dumps(goods, ensure_ascii=False), encoding="utf-8")
        return goods
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else []


def products(item, limit=4):
    """재료 하나의 식봄 상품 (이름이 맞는 것만, 국내산 먼저). 못 받으면 빈 목록 → 화면은 식봄 검색 링크로 대신함."""
    goods = _goods(item)
    must, skip = NAME_MUST.get(item), NAME_SKIP.get(item)
    hits = [g for g in goods if (must.search(g["name"]) if must else item in g["name"]) and not (skip and skip.search(g["name"]))]
    hits.sort(key=lambda g: ("수입" in g["name"] or "중국" in g["name"], ))   # 검색 순위는 유지, 수입산은 뒤로
    return hits[:limit]


def all_products(limit=4):
    """야채 · 과일 + 고기 · 수산물 · 계란 (하루 한 번 저장 → 식봄이 막힐 때 '더 싼 곳'이 마지막 값을 씀)."""
    return {item: products(item, limit) for item in [*ITEMS, *EXTRA_ITEMS]}
