"""다크 모드 CSS 자동 만들기 (12/1) — style.css · appnav.js 에 직접 적힌 색을 읽어 어두운 색으로 바꾼 규칙을 style.css 맨 아래에 다시 씀.

색을 새로 넣거나 바꿨으면 다시 실행:  python salpi_agent/web/make_dark_css.py
- 밝은 바탕(흰색 · 연한 색) → 앱 바탕(#262E24)보다 밝은 카드색 #384135 · 칸 #495446 (바탕이 가장 어둡게, 12/1 사용자 색표) (노랑 · 빨강 · 파랑 기운은 그 색 그대로 어둡게)
- 진한 글자 → 밝은 글자, 회색 글자 → 연한 회색, 색 글자(빨강 · 청록 · 주황) → 같은 색을 밝게
- 연한 테두리 → 어두운 테두리. 카카오 노랑처럼 진한 브랜드 색 · 흰 글자는 그대로
변수(--bg · --surface · --ink …)의 다크 값은 이 파일이 아니라 style.css 의 'html[data-theme="dark"] { … }' 에서 손으로 정함
"""
import colorsys
import re
from pathlib import Path

WEB = Path(__file__).parent
CSS = WEB / "style.css"
START = "/* ==== 다크 모드: 직접 적힌 색 바꾸기 (make_dark_css.py 가 자동으로 만듦 — 손으로 고치지 말 것) ==== */"
END = "/* ==== 다크 모드 자동 끝 ==== */"
PRE = 'html[data-theme="dark"]'

HEX = re.compile(r"#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b")


def rgb(h):
    h = h if len(h) == 6 else "".join(c * 2 for c in h)
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def lum(c):
    f = lambda v: v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4
    r, g, b = map(f, c)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def hexof(r, g, b):
    return "#%02X%02X%02X" % tuple(round(max(0, min(1, v)) * 255) for v in (r, g, b))


def tint(c):
    """연한 색이 어느 쪽 기운인지: warm(노랑 · 주황) · red · blue · green · none"""
    h, l, s = colorsys.rgb_to_hls(*c)
    if s < 0.25 or max(c) - min(c) < 0.04:
        return "none"
    d = h * 360
    if d < 20 or d >= 330:
        return "red"
    if d < 70:
        return "warm"
    if 170 <= d < 260:
        return "blue"
    return "green"


def bg(c):
    L = lum(c)
    h, l, s = colorsys.rgb_to_hls(*c)
    if L < 0.35:
        return None                      # 이미 어두운 바탕 · 진한 색(초록 버튼 등)은 그대로
    if s > 0.8 and l < 0.75:
        return None                      # 카카오 노랑 같은 진한 브랜드 색
    t = tint(c)
    if t == "warm":
        return "#4A4128" if L > 0.6 else "#5A4E2C"
    if t == "red":
        return "#4D3023"
    if t == "blue":
        return "#2E4250"
    if t == "green" and s > 0.3 and L < 0.9:
        return "var(--primary-container)"
    return "var(--surface)" if L > 0.93 else "var(--surface-variant)"


def fg(c):
    L = lum(c)
    h, l, s = colorsys.rgb_to_hls(*c)
    if L > 0.85:
        return None                      # 흰 글자(색 바탕 위)는 그대로
    if s < 0.18:                         # 무채색 글자: 진하면 본문색, 중간이면 흐린 글자색
        return "var(--ink)" if L < 0.08 else "var(--muted)"
    # 색 글자: 같은 색을 밝게 (어두운 바탕에서 읽히게)
    return hexof(*colorsys.hls_to_rgb(h, 0.74 if s > 0.5 else 0.8, min(s, 0.75)))


def border(c):
    return "var(--outline-variant)" if lum(c) > 0.55 else None


def convert(prop, value):
    p = prop.strip().lower()
    # 칸마다 색을 담아 두는 이름표(--tone · --tone-bg · --hero-card 등): 밝은 색은 바탕, 어두운 색은 글자로 보고 바꿈
    if p.startswith("--"):
        fn = lambda c: bg(c) if lum(c) > 0.5 else fg(c)
    elif p in ("background", "background-color", "background-image"):
        fn = bg
    elif p in ("color", "fill", "stroke", "caret-color", "-webkit-text-fill-color", "text-decoration-color"):
        fn = fg
    elif p.startswith("border") or p in ("outline", "outline-color", "box-shadow"):
        fn = border
    else:
        return None
    changed = False

    def sub(m):
        nonlocal changed
        new = fn(rgb(m.group(1)))
        if new is None:
            return m.group(0)
        changed = True
        return new
    out = HEX.sub(sub, value)
    return out if changed else None


def blocks(text):
    """아주 단순한 CSS 읽기: (미디어 쿼리 or None, 선택자, 선언문) 목록"""
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    out, i, media = [], 0, []
    while i < len(text):
        j = text.find("{", i)
        k = text.find("}", i)
        if k != -1 and (j == -1 or k < j):
            if media:
                media.pop()
            i = k + 1
            continue
        if j == -1:
            break
        head = text[i:j].strip()
        if head.startswith("@media") or head.startswith("@supports"):
            media.append(head)
            i = j + 1
            continue
        if head.startswith("@"):                     # @keyframes 등은 건너뜀
            depth, x = 1, j + 1
            while depth and x < len(text):
                depth += {"{": 1, "}": -1}.get(text[x], 0)
                x += 1
            i = x
            continue
        end = text.find("}", j)
        out.append((media[-1] if media else None, head, text[j + 1:end]))
        i = end + 1
    return out


def rules(text):
    res = []
    for media, sel, body in blocks(text):
        if ":root" in sel or sel.startswith("html[data-theme"):
            continue
        decls = []
        for d in body.split(";"):
            if ":" not in d:
                continue
            prop, val = d.split(":", 1)
            imp = "!important" in val
            new = convert(prop, val.replace("!important", "").strip())
            if new:
                decls.append(f"{prop.strip()}: {new}{' !important' if imp else ''}")
        if decls:
            sels = ", ".join(f"{PRE} {s.strip()}" if not s.strip().startswith(("html", "body")) else
                             f"{PRE} {s.strip()[4:]}" if s.strip().startswith("html") else f"{PRE} {s.strip()}"
                             for s in sel.split(",") if s.strip())
            res.append((media, f"{sels} {{ {'; '.join(decls)}; }}"))
    return res


def main():
    css = CSS.read_text(encoding="utf-8")
    base = css.split(START)[0].rstrip() + "\n"
    after = css.split(END, 1)[1] if END in css else "\n"   # 자동 블록 뒤(자동 규칙을 이겨야 하는 손으로 쓴 다크 규칙)는 그대로 둠
    nav = (WEB / "appnav.js").read_text(encoding="utf-8")
    nav_css = re.search(r"css\.textContent = `(.*?)`;", nav, re.S).group(1)
    lines, last = [START], None
    for media, r in rules(base) + rules(nav_css):
        if media != last:
            if last:
                lines.append("}")
            if media:
                lines.append(f"{media} {{")
            last = media
        lines.append(("  " if media else "") + r)
    if last:
        lines.append("}")
    lines.append(END)
    CSS.write_text(base + "\n" + "\n".join(lines) + after, encoding="utf-8", newline="")
    print(f"다크 모드 규칙 {len(lines) - 2}줄")


if __name__ == "__main__":
    main()
