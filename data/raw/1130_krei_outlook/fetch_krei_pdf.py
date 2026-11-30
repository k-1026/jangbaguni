"""KREI 농업관측센터 월보(관측보) PDF 최근 6개월치 받기 — 엽근채소 · 양념채소 · 감자.
실행 (저장소 맨 위 폴더에서): python data/raw/1130_krei_outlook/fetch_krei_pdf.py
- 품목 화면(aglook.krei.re.kr/main/uObserveMonth/OVR...)의 '관측보 다운로드' 링크를 최신 순으로 읽어 받음
- PDF는 용량이 커서(한 개 2~5MB) 저장소에 올리지 않음 → pdf/ 폴더는 .gitignore
- 엽근채소 · 양념채소 PDF는 글자가 아니라 그림이라 숫자는 Claude가 각 호 '요약' 페이지 그림을 보고 옮김 (2026-11-30, 감자는 PDF 글자에서)
  → krei_price_outlook.csv (호 = 전망 대상 월의 가격 전망) · krei_supply_outlook.csv (생산량 · 재배면적 전망, 전년 · 평년 대비 %)
  · krei_stock_ship_outlook.csv (품목 본문의 출하량 전망 · 저장 / 재고 / 입고량, 범위 값은 '하~상'으로 적음)
- 호 = 대상 월. 발간은 대개 전달 하순~그달 초라, 예측 학습에 넣을 때는 그 호가 나오기 전 날짜에 쓰지 않게 주의
- 숫자를 자동으로 받으려면 '월보API 신청'(aglook.krei.re.kr/main/uMonthlyApi, 휴대폰 본인인증 필요)"""
import re, sys, time
from pathlib import Path
import requests

HERE = Path(__file__).resolve().parent
BASE = "https://aglook.krei.re.kr/main/uObserveMonth/"
GROUPS = {"leaf": "OVR0000000008", "spice": "OVR0000000036", "potato": "OVR0000000021"}  # 엽근채소 · 양념채소 · 감자
MONTHS = 6
ISSUE = re.compile(r"(\d{4})년 (\d{2})월호\s*</div>.*?download/(\d+)/ORGTEXT_FILE", re.S)


def main():
    out = HERE / "pdf"
    out.mkdir(exist_ok=True)
    for name, code in GROUPS.items():
        page = requests.get(BASE + code, timeout=30).text
        issues = list(dict.fromkeys(ISSUE.findall(page)))[:MONTHS]
        if not issues:
            sys.exit(f"{name}: 월호 목록을 못 읽음 — 화면 구조가 바뀌었는지 확인")
        for y, m, fid in issues:
            path = out / f"{name}_{y}{m}.pdf"
            if path.exists():
                continue
            r = requests.get(f"{BASE}{code}/download/{fid}/ORGTEXT_FILE", timeout=120)
            if not r.content.startswith(b"%PDF"):
                sys.exit(f"{path.name}: PDF가 아닌 응답")
            path.write_bytes(r.content)
            print(path.name, len(r.content) // 1024, "KB")
            time.sleep(1)  # 서버에 부담 주지 않게


if __name__ == "__main__":
    main()
