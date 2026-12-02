"""제미나이 API 를 SDK 없이 직접 부름 (requests) + 도구 호출 반복을 우리 코드로 (12/1).

예전: google-genai SDK 의 chats.create(tools=[파이썬 함수]) 가 '모델이 도구를 고름 → 실행 → 결과를 다시 모델에' 반복을 대신 돌렸음.
지금: 이 파일의 run_with_tools 가 그 반복을 직접 돌림 (Groq 쪽 반복 chat/agent.py _groq_one 과 같은 방식).
  1. 질문 + 도구 설명을 보냄 (streamGenerateContent, 글자가 오는 대로 on_text 로 넘김)
  2. 답에 functionCall 이 있으면 그 도구들을 동시에 실행 (execute 는 부르는 쪽이 줌)
  3. 모델이 준 조각(parts)을 그대로 대화에 붙이고(생각 서명 thoughtSignature 보존) 도구 결과(functionResponse)를 붙여 다시 보냄
  4. functionCall 이 없으면 끝. 최대 MAX_ROUNDS 번
주소: https://generativelanguage.googleapis.com/v1beta/models/<모델>:generateContent (열쇠는 x-goog-api-key 머리말)
"""
import inspect
import json
import re

import requests

BASE = "https://generativelanguage.googleapis.com/v1beta/models"
MAX_ROUNDS = 5
TIMEOUT = (5, 10)   # 연결 5초 · 조각 사이 10초 (예전 SDK 설정 10초와 같게: 붐비는 모델에 오래 묶이지 않게)


class GeminiError(Exception):
    """제미나이가 거절 · 실패. code = HTTP 코드 (429 한도 · 503 붐빔 등), 시간 초과 · 연결 끊김은 None."""
    def __init__(self, message, code=None):
        super().__init__(message)
        self.code = code


def declaration(fn):
    """파이썬 도구 함수 → 제미나이 functionDeclaration. 설명 · 인자 설명은 독스트링에서 (Groq 용 _schema 와 같은 규칙)."""
    doc = fn.__doc__ or ""
    props, req = {}, []
    for n, prm in inspect.signature(fn).parameters.items():
        m = re.search(rf"{n}: (.+)", doc)
        props[n] = {"type": {"int": "INTEGER"}.get(getattr(prm.annotation, "__name__", ""), "STRING"),
                    "description": m[1].strip() if m else n}
        if prm.default is inspect.Parameter.empty:
            req.append(n)
    out = {"name": fn.__name__, "description": doc.split("Args:")[0].strip()[:1000]}
    if props:   # 인자가 없는 도구는 parameters 를 아예 안 보냄 (빈 OBJECT 는 거절됨)
        out["parameters"] = {"type": "OBJECT", "properties": props, "required": req}
    return out


def _body(system, contents, tools, temperature, json_mode):
    body = {"contents": contents, "generationConfig": {"temperature": temperature}}
    if system:
        body["systemInstruction"] = {"parts": [{"text": system}]}
    if tools:
        body["tools"] = [{"functionDeclarations": [declaration(f) for f in tools]}]
    if json_mode:
        body["generationConfig"]["responseMimeType"] = "application/json"
    return body


def _raise(r):
    try:
        msg = r.json().get("error", {}).get("message", "")
    except ValueError:
        msg = r.text[:200]
    raise GeminiError(f"제미나이 {r.status_code}: {msg[:200]}", r.status_code)


def text_of(parts):
    return "".join(p.get("text", "") for p in parts if "text" in p and not p.get("thought"))


def generate(key, model, contents, system=None, temperature=0.3, json_mode=False, timeout=TIMEOUT):
    """한 번 묻고 답 글만 (도구 없음) — 안내 에이전트의 담당 고르기 등."""
    try:
        r = requests.post(f"{BASE}/{model}:generateContent", headers={"x-goog-api-key": key}, timeout=timeout,
                          json=_body(system, contents, None, temperature, json_mode))
    except requests.RequestException as e:
        raise GeminiError(f"제미나이 연결 실패: {type(e).__name__}") from None
    if not r.ok:
        _raise(r)
    cands = r.json().get("candidates") or [{}]
    return text_of((cands[0].get("content") or {}).get("parts") or [])


def _stream(key, model, body, on_text):
    """한 번 보내고 조각을 받음 → 모델이 준 parts 전부 (글 · functionCall · 생각 서명 그대로). 글 조각은 오는 대로 on_text."""
    parts = []
    try:
        with requests.post(f"{BASE}/{model}:streamGenerateContent?alt=sse", headers={"x-goog-api-key": key},
                           json=body, timeout=TIMEOUT, stream=True) as r:
            if not r.ok:
                _raise(r)
            r.encoding = "utf-8"
            for line in r.iter_lines(decode_unicode=True):
                if not line or not line.startswith("data:"):
                    continue
                chunk = json.loads(line[5:].strip())
                if chunk.get("error"):
                    raise GeminiError(str(chunk["error"].get("message"))[:200], chunk["error"].get("code"))
                for c in chunk.get("candidates") or []:
                    for p in (c.get("content") or {}).get("parts") or []:
                        parts.append(p)
                        if on_text and p.get("text") and not p.get("thought"):
                            on_text(p["text"])
    except requests.RequestException as e:
        raise GeminiError(f"제미나이 연결 실패: {type(e).__name__}") from None
    except ValueError as e:
        raise GeminiError(f"제미나이 응답을 읽지 못했어요: {e}") from None
    return parts


def run_with_tools(key, model, system, contents, tools, execute, on_text=None, temperature=0.3):
    """도구 호출 반복 (직접 구현). contents: [{"role": "user"|"model", "parts": [{"text": ...}]}] (지난 대화 + 이번 질문)
    execute(calls) → 결과 목록: calls = [(도구 이름, 인자 dict)] 를 받아 같은 순서로 결과를 돌려줌 (동시에 실행하는 것은 부르는 쪽 몫)
    → (답 글, 부른 도구 이름 목록, 도구 결과 목록)"""
    contents = list(contents)
    used, outs, said = [], [], []
    for _ in range(MAX_ROUNDS):
        parts = _stream(key, model, _body(system, contents, tools, temperature, False), on_text)
        said.append(text_of(parts))
        calls = [p["functionCall"] for p in parts if p.get("functionCall")]
        if not calls:
            return "".join(said), used, outs
        results = execute([(c.get("name"), c.get("args") or {}) for c in calls])
        contents.append({"role": "model", "parts": parts})   # 받은 그대로 (thoughtSignature 를 빼면 다음 요청이 거절됨)
        answer = []
        for c, out in zip(calls, results):
            used.append(c.get("name"))
            outs.append(out)
            fr = {"name": c.get("name"), "response": out if isinstance(out, dict) else {"result": out}}
            if c.get("id"):
                fr["id"] = c["id"]
            answer.append({"functionResponse": fr})
        contents.append({"role": "user", "parts": answer})
    raise GeminiError("도구 부르기가 너무 길어졌어요")
