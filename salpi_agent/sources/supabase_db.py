"""Supabase 저장소 읽기 · 쓰기 (판매량 · 메뉴 · 재고 · 예측 결과).

주소와 Secret key는 .env 의 SUPABASE_URL · SUPABASE_SECRET_KEY (Vercel은 환경 변수).
Secret key는 서버에서만 쓰고 화면(브라우저)에는 절대 보내지 않는다.
"""

import os
import threading

import requests

from sources.data_sources import ApiError, ApiKeyMissing

_local = threading.local()


def _http():
    """Supabase 와 맺은 연결을 재사용 (요청마다 새로 연결하면 암호 연결에만 0.3~0.5초). 서버 스레드마다 하나."""
    if not hasattr(_local, "session"):
        _local.session = requests.Session()
    return _local.session


DEMO_STORE = "00000000-0000-0000-0000-000000000001"   # 시연용 가게 '살피 시연 한식당' (seed.sql)
# 시연 계정: 로그인해도 시연 가게(더미 영수증 · 메뉴 · 판매 기록)를 봄. Vercel 환경 변수에 아이디를 쉼표로 (예: salpi_demo,salpi_demo2)
DEMO_ACCOUNTS = {x.strip().lower() for x in os.getenv("DEMO_ACCOUNTS", "").split(",") if x.strip()}


def store_of(user):
    """계정 → 그 사장님 가게 번호 (없으면 None). 시연 계정은 시연 가게 (화면 · 앱 알림 · 카카오 알림이 같은 가게를 보게).
    12/3 보안: user_metadata 는 로그인한 사용자가 Supabase 에 직접 고칠 수 있는 칸이라 믿지 않음
    (가게 번호를 남의 것으로 바꾸면 남의 영수증 · 메뉴 · 판매 기록이 보였음) →
    가게는 서버만 쓰는 stores.owner_id 로, 시연 계정은 서버가 만든 로그인 이메일(아이디@…)로 판단."""
    login = (user.get("email") or "").split("@")[0].lower()
    if login and login in DEMO_ACCOUNTS:
        return DEMO_STORE
    rows = select("stores", owner_id=f"eq.{user['id']}", select="id", order="created_at", limit="1")
    return rows[0]["id"] if rows else None


def together(*fns):
    """서로 기다릴 필요 없는 읽기를 동시에 → 결과를 같은 순서로 (12/1 속도: DB 왕복 하나가 0.3 ~ 0.9초라 차례로 부르면 그대로 쌓임).
    하나가 실패하면 그 오류를 그대로 올림."""
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(max_workers=len(fns)) as pool:
        return [f.result() for f in [pool.submit(fn) for fn in fns]]


def _base():
    url, key = os.getenv("SUPABASE_URL", "").strip().rstrip("/"), os.getenv("SUPABASE_SECRET_KEY", "").strip()
    if not url or not key:
        raise ApiKeyMissing(".env 의 SUPABASE_URL 또는 SUPABASE_SECRET_KEY 가 비어 있어요")
    return f"{url}/rest/v1/", {"apikey": key, "Content-Type": "application/json"}


def select(table, **params):
    """예: select("menus", store_id="eq.<id>", select="id,name")"""
    base, headers = _base()
    params.setdefault("select", "*")
    try:
        r = _http().get(base + table, params=params, headers={**headers, "Range": "0-9999"}, timeout=20)
        r.raise_for_status()
        return r.json()
    except requests.RequestException as e:
        code = getattr(getattr(e, "response", None), "status_code", None) or type(e).__name__
        raise ApiError(f"Supabase {table} 읽기 실패 ({code})") from None


def upsert(table, rows, on_conflict):
    """같은 키(on_conflict)가 있으면 새 값으로 바꾸고, 없으면 새로 넣는다."""
    if not rows:
        return
    base, headers = _base()
    try:
        r = _http().post(base + table, params={"on_conflict": on_conflict}, json=rows, timeout=20,
                          headers={**headers, "Prefer": "resolution=merge-duplicates,return=minimal"})
        r.raise_for_status()
    except requests.RequestException as e:
        code = getattr(getattr(e, "response", None), "status_code", None) or type(e).__name__
        raise ApiError(f"Supabase {table} 저장 실패 ({code})") from None


def insert_ignore(table, rows, on_conflict):
    """같은 키(on_conflict)가 이미 있으면 건너뛰고 없는 줄만 넣는다 (처음 저장한 값을 바꾸지 않음)."""
    if not rows:
        return
    base, headers = _base()
    try:
        r = _http().post(base + table, params={"on_conflict": on_conflict}, json=rows, timeout=20,
                          headers={**headers, "Prefer": "resolution=ignore-duplicates,return=minimal"})
        r.raise_for_status()
    except requests.RequestException as e:
        code = getattr(getattr(e, "response", None), "status_code", None) or type(e).__name__
        raise ApiError(f"Supabase {table} 저장 실패 ({code})") from None


def insert(table, rows):
    """새 줄을 넣고 넣은 줄(자동 번호 포함)을 돌려받음."""
    base, headers = _base()
    try:
        r = _http().post(base + table, json=rows, timeout=20, headers={**headers, "Prefer": "return=representation"})
        r.raise_for_status()
        return r.json()
    except requests.RequestException as e:
        code = getattr(getattr(e, "response", None), "status_code", None) or type(e).__name__
        raise ApiError(f"Supabase {table} 저장 실패 ({code})") from None


def update(table, values, **params):
    """조건(params)에 맞는 줄의 값을 바꿈. 예: update("purchases", {"supplier": "마트"}, id="eq.3")"""
    base, headers = _base()
    try:
        r = _http().patch(base + table, params=params, json=values, timeout=20, headers={**headers, "Prefer": "return=representation"})
        r.raise_for_status()
        return r.json()
    except requests.RequestException as e:
        code = getattr(getattr(e, "response", None), "status_code", None) or type(e).__name__
        raise ApiError(f"Supabase {table} 수정 실패 ({code})") from None


def delete(table, **params):
    base, headers = _base()
    try:
        r = _http().delete(base + table, params=params, timeout=20, headers={**headers, "Prefer": "return=representation"})
        r.raise_for_status()
        return r.json()
    except requests.RequestException as e:
        code = getattr(getattr(e, "response", None), "status_code", None) or type(e).__name__
        raise ApiError(f"Supabase {table} 삭제 실패 ({code})") from None


# ---------------------------------------------------------------
# 사진 보관 (Supabase Storage, 비공개 보관함)
# ---------------------------------------------------------------
_buckets_ready = set()


def upload(bucket, path, data, content_type):
    """비공개 보관함(bucket)에 파일을 올림. 보관함이 없으면 처음 한 번 만듦."""
    base, headers = _base()
    storage = base.replace("/rest/v1/", "/storage/v1/")
    auth = {"apikey": headers["apikey"], "Authorization": f"Bearer {headers['apikey']}"}
    try:
        if bucket not in _buckets_ready:
            r = _http().post(storage + "bucket", json={"id": bucket, "name": bucket, "public": False}, headers=auth, timeout=20)
            if r.status_code not in (200, 201, 400, 409):   # 400 · 409 = 이미 있음
                r.raise_for_status()
            _buckets_ready.add(bucket)
        r = _http().post(f"{storage}object/{bucket}/{path}", data=data, timeout=30,
                          headers={**auth, "Content-Type": content_type, "x-upsert": "true"})
        r.raise_for_status()
        return f"{bucket}/{path}"
    except requests.RequestException as e:
        code = getattr(getattr(e, "response", None), "status_code", None) or type(e).__name__
        raise ApiError(f"Supabase 사진 보관 실패 ({code})") from None


def download(bucket, path):
    """비공개 보관함 파일 읽기 → bytes. 파일이 없으면 None."""
    base, headers = _base()
    storage = base.replace("/rest/v1/", "/storage/v1/")
    try:
        r = _http().get(f"{storage}object/{bucket}/{path}", timeout=30,
                         headers={"apikey": headers["apikey"], "Authorization": f"Bearer {headers['apikey']}"})
        if r.status_code in (400, 404):   # 아직 없음
            return None
        r.raise_for_status()
        return r.content
    except requests.RequestException as e:
        code = getattr(getattr(e, "response", None), "status_code", None) or type(e).__name__
        raise ApiError(f"Supabase 보관함 읽기 실패 ({code})") from None


def remove_file(path):
    """보관함 파일 지우기 (path = "보관함/경로"). 실패해도 영수증 지우기는 계속."""
    base, headers = _base()
    bucket, _, name = path.partition("/")
    try:
        _http().delete(base.replace("/rest/v1/", "/storage/v1/") + f"object/{bucket}", json={"prefixes": [name]}, timeout=20,
                        headers={"apikey": headers["apikey"], "Authorization": f"Bearer {headers['apikey']}"})
    except requests.RequestException:
        pass


def remove_files(bucket, names):
    """보관함에서 파일 여러 개를 한 번에 지우기 (없는 파일은 그냥 넘어감). 실패해도 계속."""
    if not names:
        return
    base, headers = _base()
    try:
        _http().delete(base.replace("/rest/v1/", "/storage/v1/") + f"object/{bucket}", json={"prefixes": list(names)}, timeout=20,
                        headers={"apikey": headers["apikey"], "Authorization": f"Bearer {headers['apikey']}"})
    except requests.RequestException:
        pass


def signed_url(path, seconds=600):
    """비공개 보관함 파일을 잠깐(기본 10분)만 열 수 있는 주소. 실패하면 None."""
    base, headers = _base()
    bucket, _, name = path.partition("/")
    storage = base.replace("/rest/v1/", "/storage/v1")
    try:
        r = _http().post(f"{storage}/object/sign/{bucket}/{name}", json={"expiresIn": seconds}, timeout=20,
                          headers={"apikey": headers["apikey"], "Authorization": f"Bearer {headers['apikey']}"})
        r.raise_for_status()
        return storage + r.json()["signedURL"]
    except (requests.RequestException, KeyError, ValueError):
        return None


def signed_urls(paths, seconds=600):
    """signed_url 여러 개를 보관함마다 한 번에 → {path: 주소}. 실패한 것은 빠짐 (영수증 사진 줄에서 씀)."""
    base, headers = _base()
    storage = base.replace("/rest/v1/", "/storage/v1")
    groups = {}
    for p in paths:
        bucket, _, name = p.partition("/")
        groups.setdefault(bucket, []).append(name)
    out = {}
    for bucket, names in groups.items():
        try:
            r = _http().post(f"{storage}/object/sign/{bucket}", json={"expiresIn": seconds, "paths": names}, timeout=20,
                              headers={"apikey": headers["apikey"], "Authorization": f"Bearer {headers['apikey']}"})
            r.raise_for_status()
            for x in r.json():
                if x.get("signedURL") and not x.get("error"):
                    out[f"{bucket}/{x['path']}"] = storage + x["signedURL"]
        except (requests.RequestException, KeyError, ValueError, TypeError):
            pass
    return out
