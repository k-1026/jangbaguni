"""농식품부 공공데이터(MAFRA) 도축실적 · 수입축산물이력 → CSV 로 받기.

API 를 신청한 컴퓨터의 IP 에서만 호출됨 → 신청한 컴퓨터에서 한 번 돌리고, 만들어진 CSV 를 이 폴더에 올림.
파이썬 기본 기능만 씀 (설치할 것 없음). 한 번에 최대 1000줄이라 나눠 받음.

실행 (저장소 맨 위 폴더에서):  python data/raw/1130_mafra_slaughter/fetch.py
키: .env 의 MAFRA_API_KEY (없으면 물어봄). 결과: 이 폴더에 slaughter_by_sex.csv · chicken_slaughter.csv · import_meat.csv
"""
import csv
import getpass
import json
import os
import time
from datetime import date
from pathlib import Path
from urllib.error import URLError
from urllib.parse import urlencode
from urllib.request import urlopen

HERE = Path(__file__).resolve().parent
ENV = HERE.parents[2] / ".env"
PAGE = 1000
START = (2021, 1)

# 이름: (Grid, 달마다 YM 으로 나눠 받나)
GRIDS = {
    "slaughter_by_sex": ("Grid_20161216000000000424_1", True),    # 축종별 암수별 도축실적
    "chicken_slaughter": ("Grid_20161216000000000426_1", True),   # 닭 품종별 도축실적
    "import_meat": ("Grid_20141226000000000174_1", False),        # 수입축산물이력정보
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


def get(endpoint, key, grid, start, end, ym=None):
    url = f"{endpoint}/{key}/json/{grid}/{start}/{end}" + (f"?{urlencode({'YM': ym})}" if ym else "")
    for attempt in range(4):
        try:
            with urlopen(url, timeout=60) as r:
                body = json.loads(r.read().decode("utf-8"))
            return body.get(grid, body)
        except (URLError, TimeoutError, json.JSONDecodeError) as e:
            if attempt == 3:
                raise RuntimeError(f"{grid} {start}~{end} {ym or ''} 실패: {type(e).__name__}") from None
            time.sleep(2 ** attempt)


def fetch_all(endpoint, key, grid, ym=None):
    rows, start = [], 1
    while True:
        body = get(endpoint, key, grid, start, start + PAGE - 1, ym)
        result = body.get("result") or {}
        if result.get("code") not in (None, "INFO-000"):
            if result.get("code") == "INFO-200":   # 해당 자료 없음
                return rows
            raise RuntimeError(f"{grid} {ym or ''}: {result.get('code')} {result.get('message')}")
        got = body.get("row") or []
        rows += [{**r, **({"YM": ym} if ym else {})} for r in got]
        total = int(body.get("totalCnt") or 0)
        if len(got) < PAGE or start + PAGE > total:
            return rows
        start += PAGE


def save(name, rows):
    path = HERE / f"{name}.csv"
    cols = list(dict.fromkeys(k for r in rows for k in r))
    with open(path, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader()
        w.writerows(rows)
    print(f"  → {path.name} {len(rows):,}줄")


def main():
    key = env("MAFRA_API_KEY") or getpass.getpass("MAFRA_API_KEY: ").strip()
    endpoint = env("MAFRA_ENDPOINT", "http://211.237.50.150:7080/openapi").rstrip("/")
    for name, (grid, by_month) in GRIDS.items():
        print(f"\n== {name} ({grid})")
        rows = []
        try:
            if by_month:
                for ym in months():
                    got = fetch_all(endpoint, key, grid, ym)
                    rows += got
                    print(f"  {ym}: {len(got)}줄")
            else:
                rows = fetch_all(endpoint, key, grid)
        except RuntimeError as e:
            print(f"  ⚠ {e}".replace(key, "***"))
        if rows:
            save(name, rows)


if __name__ == "__main__":
    main()
