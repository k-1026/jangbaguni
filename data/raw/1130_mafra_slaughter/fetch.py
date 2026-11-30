"""농식품부 공공데이터(MAFRA) 도축실적 · 수입축산물이력 → CSV 로 받기.

API 를 신청한 컴퓨터의 IP 에서만 호출됨 → 신청한 컴퓨터에서 한 번 돌리고, 만들어진 CSV 를 이 폴더에 올림.
파이썬 기본 기능만 씀 (설치할 것 없음). 한 번에 최대 1000줄이라 나눠 받음.

실행 (저장소 맨 위 폴더에서):  python data/raw/1130_mafra_slaughter/fetch.py
중간에 멈추면(서버 응답 끊김) Ctrl+C 로 끄고 다시 실행 → 받은 날짜는 건너뛰고 이어서 받음
키: .env 의 MAFRA_API_KEY (없으면 물어봄). 결과: 이 폴더에 slaughter_by_sex.csv · chicken_slaughter.csv · import_meat.csv.gz
"""
import csv
import gzip
import getpass
import json
import os
import shutil
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path
from urllib.error import URLError
from urllib.parse import urlencode
from urllib.request import urlopen

HERE = Path(__file__).resolve().parent
ENV = HERE.parents[2] / ".env"
PAGE = 1000
START = (2021, 1)

# 이름: (Grid, 나눠 받는 필수 파라미터) — YM 은 달마다(YYYYMM), IMPORT_DE 는 하루마다(YYYYMMDD, 없으면 ERROR-340)
GRIDS = {
    "slaughter_by_sex": ("Grid_20161216000000000424_1", "YM"),         # 축종별 암수별 도축실적
    "chicken_slaughter": ("Grid_20161216000000000426_1", "YM"),        # 닭 품종별 도축실적
    "import_meat": ("Grid_20141226000000000174_1", "IMPORT_DE"),       # 수입축산물이력정보 (하루 ~400줄)
}


def env(name, default=""):
    if os.getenv(name):
        return os.getenv(name).strip()
    if ENV.exists():
        for line in ENV.read_text(encoding="utf-8").splitlines():
            if line.startswith(name + "="):
                return line.split("=", 1)[1].strip()
    return default


def months():
    y, m = START
    today = date.today()
    while (y, m) <= (today.year, today.month):
        yield f"{y}{m:02d}"
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)


def days():
    d, today = date(*START, 1), date.today()
    while d <= today:
        yield d.strftime("%Y%m%d")
        d += timedelta(days=1)


def get(endpoint, key, grid, start, end, param=None, ym=None):
    url = f"{endpoint}/{key}/json/{grid}/{start}/{end}" + (f"?{urlencode({param: ym})}" if ym else "")
    for attempt in range(4):
        try:
            with urlopen(url, timeout=60) as r:
                body = json.loads(r.read().decode("utf-8"))
            return body.get(grid, body)
        except (URLError, TimeoutError, json.JSONDecodeError) as e:
            if attempt == 3:
                raise RuntimeError(f"{grid} {start}~{end} {ym or ''} 실패: {type(e).__name__}") from None
            time.sleep(2 ** attempt)


def fetch_all(endpoint, key, grid, param=None, ym=None):
    rows, start = [], 1
    while True:
        body = get(endpoint, key, grid, start, start + PAGE - 1, param, ym)
        result = body.get("result") or {}
        if result.get("code") not in (None, "INFO-000"):
            if result.get("code") == "INFO-200":   # 해당 자료 없음
                return rows
            raise RuntimeError(f"{grid} {ym or ''}: {result.get('code')} {result.get('message')}")
        got = body.get("row") or []
        rows += [{**r, **({param: ym} if ym else {})} for r in got]
        total = int(body.get("totalCnt") or 0)
        if len(got) < PAGE or start + PAGE > total:
            return rows
        start += PAGE


def fetch_cached(endpoint, key, grid, param, ym):
    # 받은 기간은 _parts/ 에 남겨 둠 → 중간에 멈추면 다시 실행했을 때 그 다음부터 받음 (CSV 저장 뒤 지움)
    part = HERE / "_parts" / grid / f"{ym}.json"
    if part.exists():
        return json.loads(part.read_text(encoding="utf-8"))
    rows = fetch_all(endpoint, key, grid, param, ym)
    if date.today().strftime("%Y%m%d").startswith(ym):   # 이번 달 · 오늘은 아직 덜 쌓였으니 남기지 않음
        return rows
    part.parent.mkdir(parents=True, exist_ok=True)
    part.write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")
    return rows


def save(name, rows):
    # 10만 줄 넘으면 .csv.gz 로 압축 (GitHub 100MB 제한, pandas.read_csv 로 그대로 읽힘)
    big = len(rows) > 100_000
    path = HERE / f"{name}.csv{'.gz' if big else ''}"
    cols = list(dict.fromkeys(k for r in rows for k in r))
    with (gzip.open if big else open)(path, "wt", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader()
        w.writerows(rows)
    print(f"  → {path.name} {len(rows):,}줄")


def main():
    key = env("MAFRA_API_KEY") or getpass.getpass("MAFRA_API_KEY: ").strip()
    endpoint = env("MAFRA_ENDPOINT", "http://211.237.50.150:7080/openapi").rstrip("/")
    for name, (grid, param) in GRIDS.items():
        print(f"\n== {name} ({grid})")
        rows = []
        periods = list(months() if param == "YM" else days())
        try:
            # 하루 단위는 2천 번 넘게 불러야 해서 4개씩 동시에 받음 (순서는 그대로)
            with ThreadPoolExecutor(4) as pool:
                for ym, got in zip(periods, pool.map(lambda p: fetch_cached(endpoint, key, grid, param, p), periods)):
                    rows += got
                    if param == "YM" or ym.endswith("01"):
                        print(f"  {time.strftime('%H:%M')} {ym}: {len(got)}줄 (누적 {len(rows):,})", flush=True)
        except RuntimeError as e:
            print(f"  ⚠ {e}".replace(key, "***"))
            print("  → 받은 기간은 _parts/ 에 남겨 둠. 다시 실행하면 이어서 받음")
            continue   # 덜 받은 채로 CSV 를 덮어쓰지 않음
        if rows:
            save(name, rows)
        shutil.rmtree(HERE / "_parts" / grid, ignore_errors=True)


if __name__ == "__main__":
    main()
