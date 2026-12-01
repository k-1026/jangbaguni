"""수산물 예측에 쓸 자료 받기 (12/1): ① 산지 위판 (수협 위탁판매, 하루 단위) ② 환율 ③ 금어기 달력은 closed_season.csv (손으로 적음)

실행 (저장소 맨 위 폴더에서):  python data/raw/1201_fish_supply/fetch.py [auction|fx]   (둘 다면 인자 없이)
① auction_daily.csv — 해양수산부_일자별위탁판매현황 (data.go.kr/data/15102791, 월별 파일 2022-01 ~, 키 없이 파일 내려받기)
   월 파일 하나가 약 100MB(전국 모든 어종) → 우리 품목만 골라 날짜 · 품목 · 상태(선어 · 활어 · 냉동…)별로 더한 뒤 원본은 지움
   kg = 위판금액 ÷ 위판단가, kg당 값 = 금액 합 ÷ kg 합
   (파일을 보면 금액 = 단가 × 중량, 또는 수량이 있으면 단가 × 수량 × 중량 → 단가가 kg당 값. '위판단가(1킬로그램)' 칸은 단가 ÷ 중량이라 뜻이 없어 쓰지 않음)
   ※ 12/1 확인: 단가가 kg당인 줄과 상자당인 줄이 섞여 있음 (갈치 선어 평균 7.8만 원 · 고등어 2.5만 원 = 상자 값) → kg · kg_price 칸의 수준은 믿을 수 없음
     쓸 수 있는 것: 금액 합(amount_won) · 거래 건수(n_rows) · 단가 지수의 변화율 (단위 섞임이 달마다 비슷하다고 볼 때). experiments/fish_supply.py 는 변화율만 씀
   달마다 형식이 조금 다름: 머리글에 탭이 붙은 달(2022-06 ~), 상태 이름이 "(활)" · "(냉장/신선)" 인 달, 값에 작은따옴표가 붙은 달(2024-12) → 읽을 때 맞춤
   더 잘 쓰려면 (안 함): 위판수량 > 0 인 줄은 단가가 상자당 · 위판중량이 상자 무게라 kg당 값 = 단가 ÷ 중량 이 맞음 → 그 줄만 모으면 kg당 값 수준도 쓸 수 있음 (전부 다시 받아야 함)
   중간에 멈추면 다시 실행 → 받은 달은 건너뜀 (auction_done.txt)
② fx_daily.csv — 한국은행 ECOS 원/달러 매매기준율 (.env 의 ECOS_API_KEY)
못 받은 것: 수입량 (관세청_품목별 수출입실적, data.go.kr/data/15101609) — 우리 키는 활용신청이 안 돼 403. 신청(자동승인)하면 hs_codes.csv 의 코드로 받을 수 있음
"""
import csv
import io
import json
import re
import sys
import time
from collections import defaultdict
from datetime import date
from pathlib import Path
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
ENV = HERE.parents[2] / ".env"
PK = "15102791"
OUT, DONE = HERE / "auction_daily.csv", HERE / "auction_done.txt"
# 앱 품목 ← 위판 표준 어종 이름 (2026-10 파일에서 확인)
SPECIES = {"갈치류": "갈치", "먹갈치": "갈치", "고등어": "고등어", "고등어류": "고등어", "망치고등어": "고등어",
           "굴(참굴)": "굴", "명태": "명태", "홍합(섭조개)": "홍합", "홍합류": "홍합", "젓새우": "새우젓",
           "대하": "새우", "흰다리새우": "새우", "보리새우": "새우", "꽃새우": "새우", "새우류": "새우", "기타새우류": "새우"}


STATE = {"(활)": "활어", "(냉장/신선)": "선어", "(냉동)": "냉동", "(건조)": "건어", "(가공)": "가공"}   # 옛 파일 이름 → 요즘 이름


def get(url, tries=4, timeout=600):
    for k in range(tries):
        try:
            return urlopen(Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=timeout).read()
        except Exception as e:
            print(f"  ! {e} → {10 * (k + 1)}초 뒤 다시", flush=True)
            time.sleep(10 * (k + 1))
    raise RuntimeError(url)


def months():
    """[(YYYYMM, uddi)] — 자동 변환 API 명세서에 월별 파일 목록이 있음."""
    doc = json.loads(get(f"https://infuser.odcloud.kr/oas/docs?namespace={PK}/v1"))
    out = []
    for path, v in doc["paths"].items():
        m = re.search(r"_(\d{6})\d{2}$", list(v.values())[0].get("summary", ""))
        if m:
            out.append((m[1], path.rsplit("/", 1)[1]))
    return sorted(out)


def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return 0.0


def fetch_auction():
    done = set(DONE.read_text(encoding="utf-8").split()) if DONE.exists() else set()
    new = not OUT.exists()
    with OUT.open("a", newline="", encoding="utf-8") as f, DONE.open("a", encoding="utf-8") as fd:
        w = csv.writer(f)
        if new:
            w.writerow(["date", "item", "state", "kg", "amount_won", "kg_price", "n_rows"])
        for ym, uddi in months():
            if ym in done:
                continue
            info = json.loads(get(f"https://www.data.go.kr/tcs/dss/selectFileDataDownload.do?publicDataPk={PK}&publicDataDetailPk={uddi}&fileDetailSn=1"))
            raw = get(f"https://www.data.go.kr/cmm/cmm/fileDownload.do?atchFileId={info['atchFileId']}&fileDetailSn=1&insertDataPrcus=N")
            try:
                txt = raw.decode("utf-8-sig")
            except UnicodeDecodeError:
                txt = raw.decode("cp949", "replace")
            acc = defaultdict(lambda: [0.0, 0.0, 0])
            rd = csv.reader(io.StringIO(txt))
            head = [h.strip() for h in next(rd)]
            assert {"위판일자", "수산물표준코드명", "위판단가", "위판금액"} <= set(head), head
            n_all = 0
            for row in rd:
                r = dict(zip(head, (c.strip().strip("'") for c in row)))   # 값에 작은따옴표가 붙은 달 (2024-12)
                n_all += 1
                item = SPECIES.get((r.get("수산물표준코드명") or "").strip())
                kp, amt = num(r.get("위판단가")), num(r.get("위판금액"))
                if not item or kp <= 0 or amt <= 0:
                    continue
                a = acc[(r["위판일자"], item, STATE.get(r.get("어종상태명", "").strip(), r.get("어종상태명", "").strip()))]
                a[0] += amt / kp
                a[1] += amt
                a[2] += 1
            w.writerows([d, i, s, round(kg, 1), round(amt), round(amt / kg), n] for (d, i, s), (kg, amt, n) in sorted(acc.items()))
            f.flush()
            fd.write(ym + "\n")
            fd.flush()
            assert acc, f"{ym}: 우리 품목이 한 줄도 없음 (전체 {n_all}줄) → 형식이 또 바뀌었는지 확인"
            print(f"{ym}: 원본 {len(raw) // 1_000_000}MB · {n_all:,}줄 → {len(acc)}줄", flush=True)


def fetch_fx():
    key = next(l.split("=", 1)[1].strip() for l in ENV.read_text(encoding="utf-8").splitlines() if l.startswith("ECOS_API_KEY="))
    url = f"https://ecos.bok.or.kr/api/StatisticSearch/{key}/json/kr/1/5000/731Y001/D/20200101/{date.today():%Y%m%d}/0000001"
    rows = json.loads(get(url))["StatisticSearch"]["row"]
    with (HERE / "fx_daily.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["date", "krw_per_usd"])
        w.writerows([f"{x['TIME'][:4]}-{x['TIME'][4:6]}-{x['TIME'][6:]}", x["DATA_VALUE"]] for x in rows)
    print(f"환율 {len(rows)}일 ({rows[0]['TIME']} ~ {rows[-1]['TIME']})")


if __name__ == "__main__":
    what = sys.argv[1:] or ["fx", "auction"]
    if "fx" in what:
        fetch_fx()
    if "auction" in what:
        fetch_auction()
