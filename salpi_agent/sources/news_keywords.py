"""품목 뉴스 키워드: 모으기(구글 뉴스 RSS) · 키워드 사전 · 기사 점수 (11/30).

- 사전(keyword_dict.json): 기사 제목 낱말마다 '그 낱말이 나온 뒤 그 품목 다음 주 평균이 평균 몇 % 움직였나'(가중치)와 분류
  (오름 · 내림 · 재해 · 수요 · 정책 · 수입). experiments/news_dict.py 가 **학습 기간 기사만으로** 만듦 (시험 답을 보지 않게)
- 모으기: 기본 검색어("양파 가격" OR "양파값" OR "양파 작황" OR "양파 출하") + 사전의 검색 낱말("양파" (급등 OR 폭락 OR …))
- 점수: 최근 7일 기사 수 · 낱말 가중치 평균 · 오름/내림/재해 비율 → 예측 요인 (experiments/ontology_loop.py)
"""
import json
import re
import time
import urllib.parse
from datetime import timedelta
from email.utils import parsedate_to_datetime
from html import unescape
from pathlib import Path

import requests

DIR = Path(__file__).resolve().parents[2] / "data" / "raw" / "1130_news_keywords"
DICT_PATH = DIR / "keyword_dict.json"
CAP = 100   # 구글 뉴스 RSS 한 번 최대 건수

# 사람이 정한 씨앗 분류 (사전을 만들 때 출발점, 자료로 얻은 가중치와 함께 씀)
SEED = {
    "오름": ["급등", "폭등", "금값", "껑충", "치솟", "상승", "고공", "강세", "품귀", "부족", "감소", "비싸"],
    "내림": ["폭락", "급락", "하락", "약세", "풍년", "과잉", "안정", "증가", "산지폐기", "갈아엎", "떨어"],
    "재해": ["가뭄", "폭염", "태풍", "장마", "폭우", "호우", "냉해", "한파", "서리", "우박", "병해", "병충해", "탄저", "무름병", "생육부진", "작황부진", "재해"],
    "수요": ["김장", "명절", "추석", "설", "제수", "급식", "외식", "소비"],
    "정책": ["비축", "수매", "방출", "할인", "할당관세", "수급안정", "정부"],
    "수입": ["수입", "중국산", "관세", "수입산"],
}
BASE_WORDS = (" 가격", "값", " 작황", " 출하")
STOP = {"가격", "작황", "출하", "오늘", "올해", "지난해", "전년", "대비", "최근", "이번", "주간", "뉴스", "기자", "포토", "사진", "종합", "속보"}
_PARTICLE = re.compile(r"(으로|에서|까지|부터|보다|처럼|에게|은|는|을|를|에|의|도|와|과)$")   # '가 · 이 · 로'는 낱말 끝(물가 · 고랭지 …)과 헷갈려 안 뗌
ITEM_NAMES = {'양파', '대파', '배추', '무', '양배추', '감자', '당근', '애호박', '호박', '오이', '청양고추', '고추', '깻잎', '상추', '시금치',
              '토마토', '방울토마토', '가지', '사과', '배', '감귤', '포도', '단감', '바나나', '딸기', '수박', '참외', '키위', '레몬', '마늘',
              '파프리카', '멜론', '고구마', '쪽파', '열무', '새우젓'}   # 다른 품목 이름은 낱말에서 뺌 (품목 신호가 아니라 함께 나온 품목)


def tokens(title, item=None):
    """제목 → 낱말 (2글자 이상 한글, 끝 조사 뗌, 언론사 꼬리 · 품목 이름 · 검색어 뺌)."""
    t = re.sub(r"\s+-\s+[^-]+$", "", title)   # ' - 헤럴드경제' 같은 언론사
    out = set()
    for w in re.findall(r"[가-힣]{2,}", t):
        w = _PARTICLE.sub("", w) if len(w) > 2 else w
        if len(w) >= 2 and w not in STOP and w not in ITEM_NAMES and w != item and not (item and w.startswith(item) and len(w) <= len(item) + 1):
            out.add(w)
    return out


def load_dict():
    return json.loads(DICT_PATH.read_text(encoding="utf-8")) if DICT_PATH.exists() else None


def query(item, start, days, terms=None):
    if terms:   # 사전 검색 낱말: "양파" (급등 OR 폭락 OR …)
        words = f'"{item}" (' + " OR ".join(terms) + ")"
    else:
        words = " OR ".join(f'"{item}{s}"' for s in BASE_WORDS)
    return f"{words} after:{start.isoformat()} before:{(start + timedelta(days)).isoformat()}"


def fetch(item, start, days, terms=None, log=print):
    """구글 뉴스 RSS 한 번 → [{item, week, title, source, date}]. 막히면(429 등) 점점 길게 쉬었다가 다시."""
    url = "https://news.google.com/rss/search?" + urllib.parse.urlencode(
        {"q": query(item, start, days, terms), "hl": "ko", "gl": "KR", "ceid": "KR:ko"})
    wait = 20
    while True:
        try:
            r = requests.get(url, timeout=30, headers={"User-Agent": "Mozilla/5.0"})
            if r.status_code == 200:
                break
            log(f"  {r.status_code} → {wait}초 쉼")
        except requests.RequestException as e:
            log(f"  {type(e).__name__} → {wait}초 쉼")
        time.sleep(wait)
        wait = min(wait * 2, 600)
    out = []
    for it in re.findall(r"<item>(.*?)</item>", r.text, re.S):
        t, d = re.search(r"<title>(.*?)</title>", it, re.S), re.search(r"<pubDate>(.*?)</pubDate>", it)
        s = re.search(r"<source[^>]*>(.*?)</source>", it, re.S)
        if t and d:
            out.append({"item": item, "week": start.isoformat(), "title": unescape(t.group(1)).strip(),
                        "source": unescape(s.group(1)).strip() if s else "", "date": parsedate_to_datetime(d.group(1)).date().isoformat()})
    return out


def fetch_window(item, start, days, terms=None, log=print):
    """창 하나: 100건이 꽉 차면 1주씩 나눠 다시 (빠짐 없게)."""
    rows = fetch(item, start, days, terms, log)
    if len(rows) >= CAP and days > 7:
        rows = []
        for w in range(0, days, 7):
            rows += fetch(item, start + timedelta(w), min(7, days - w), terms, log)
            time.sleep(1.5)
    return rows


def score_titles(titles, item, kd):
    """기사 제목들 → (낱말 가중치 평균, 오름 · 내림 · 재해 비율). kd = load_dict()."""
    if not titles:
        return 0.0, 0.0, 0.0, 0.0
    w = kd["weights"]
    cats = {c: set(ws) for c, ws in kd["categories"].items()}
    s, up, down, shock = 0.0, 0, 0, 0
    for t in titles:
        tk = tokens(t, item)
        vals = [w[x] for x in tk if x in w]
        s += sum(vals) / len(vals) if vals else 0.0
        up += bool(tk & cats["오름"])
        down += bool(tk & cats["내림"])
        shock += bool(tk & cats["재해"])
    n = len(titles)
    return s / n, up / n, down / n, shock / n
