"""plan/forecast 1130 문서 그림 4장 (SVG, 흰 배경). 숫자는 results/selective_gate.json · news_live.json 에서 바로 읽음.
실행 (salpi_agent 폴더에서): python -m experiments.selective_figs → plan/forecast/1130_fig*.svg
색: 기본 팔레트 1 ~ 4번 (파랑 · 주황 · 청록 · 노랑, 색약 구분 검사 통과). 흰 배경 대비가 낮아 모든 선 · 점에 이름을 직접 적음
"""
import json
from math import sqrt
from pathlib import Path

HERE = Path(__file__).resolve().parent
RES = HERE / "results"
OUT = HERE.parents[1] / "plan" / "forecast"
FONT = "'Malgun Gothic','Apple SD Gothic Neo',sans-serif"
INK, INK2, GRID = "#191919", "#666666", "#e5e5e5"
C = ["#257de0", "#f47230", "#00b894", "#f2a600"]   # 정답 · 정반대 · 커버리지 / 방법 1 ~ 4
SG = json.loads((RES / "selective_gate.json").read_text(encoding="utf-8"))
NL = json.loads((RES / "news_live.json").read_text(encoding="utf-8"))


def svg(w, h, body):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" font-family="{FONT}">'
            f'<rect width="{w}" height="{h}" fill="#fff"/>{"".join(body)}</svg>')


def t(x, y, s, size=13, color=INK, anchor="middle", weight="normal"):
    return f'<text x="{x:.1f}" y="{y:.1f}" font-size="{size}" fill="{color}" text-anchor="{anchor}" font-weight="{weight}">{s}</text>'


def line(x1, y1, x2, y2, color=GRID, w=1, dash=""):
    d = f' stroke-dasharray="{dash}"' if dash else ""
    return f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke="{color}" stroke-width="{w}"{d}/>'


def frame(x0, x1, y0, y1, X, Y, xt, yt, xlab, ylab):
    """격자 · 눈금 · 축 이름. y0 = 아래(픽셀)."""
    b = [line(x0, Y(v), x1, Y(v)) for v in yt] + [t(x0 - 8, Y(v) + 4, f"{v}%", 11, INK2, "end") for v in yt]
    b += [t(X(v), y0 + 18, f"{v}%", 11, INK2) for v in xt] + [line(x0, y0, x1, y0, INK2)]
    b += [t((x0 + x1) / 2, y0 + 38, xlab, 12, INK2), t(x0, y1 - 12, ylab, 12, INK2, "start")]
    return b


# ---------------------------------------------------------------- ① 임계값별 곡선
def fig1():
    W, H = 960, 470
    body = [t(W / 2, 30, "① 임계값을 올리면: 정답 ↑ · 정반대 ↓ · 말하는 비율(커버리지) ↓ — 시험 1년", 17, weight="bold"),
            t(W / 2, 52, "임계값 = 예측 변화가 이 % 이상일 때만 \"오를 · 내릴\"이라고 말함. 점선 = 기준 (정답 80% · 정반대 10%), 세로선 = 검증 1년에서 고른 임계값", 12, INK2)]
    for i, (name, col) in enumerate((("정답", C[0]), ("정반대", C[1]), ("커버리지 (말하는 비율)", C[2]))):
        body += [line(330 + i * 110, 70, 352 + i * 110, 70, col, 3), t(358 + i * 110, 74, name, 12, INK, "start")]
    for k, (kind, x0) in enumerate((("야채", 70), ("과일", 540))):
        x1, y0, y1 = x0 + 380, 400, 115
        X = lambda v, x0=x0, x1=x1: x0 + v / 20 * (x1 - x0)
        Y = lambda v, y0=y0, y1=y1: y0 - v / 100 * (y0 - y1)
        body += frame(x0, x1, y0, y1, X, Y, range(0, 21, 4), range(0, 101, 20), "임계값 (예측 변화 크기)", "")
        body.append(t((x0 + x1) / 2, y1 - 14, f"{kind} ({SG[kind]['n_test']:,}건)", 14, weight="bold"))
        body += [line(x0, Y(80), x1, Y(80), C[0], 1, "5 4"), line(x0, Y(10), x1, Y(10), C[1], 1, "5 4")]
        cut = SG[kind]["chosen"]["80/10"]["cut"]
        body.append(line(X(cut), y1, X(cut), y0, INK2, 1, "2 3"))
        body.append(t(X(cut), y1 + 12, f"임계값 {cut:g}%", 11, INK2))
        curve = [g for g in SG[kind]["curve_test"] if g["n"]]
        at = next(g for g in curve if g["cut"] == cut)
        below = min(("opposite_pct", "coverage_pct"), key=lambda k: at[k])   # 둘 중 낮은 값의 이름표는 점 아래로
        for key, col, name in (("hit_pct", C[0], "정답"), ("opposite_pct", C[1], "정반대"), ("coverage_pct", C[2], "커버리지")):
            pts = " ".join(f"{X(g['cut']):.1f},{Y(g[key]):.1f}" for g in curve)
            body.append(f'<polyline points="{pts}" fill="none" stroke="{col}" stroke-width="2" stroke-linejoin="round"/>')
            g = next(g for g in curve if g["cut"] == cut)
            body.append(f'<circle cx="{X(cut):.1f}" cy="{Y(g[key]):.1f}" r="4.5" fill="{col}" stroke="#fff" stroke-width="2"/>')
            dy = 18 if key == below else -10
            body.append(t(X(cut) + 8, Y(g[key]) + dy, f"{name} {g[key]}%", 12, INK, "start", "bold"))
    body.append(t(W / 2, 455, "읽는 법: 정답(파랑)이 80% 점선을 넘는 건 임계값 8% 근처부터지만, 정반대(주황)가 10% 아래로 내려가려면 12% 이상 필요 → 그만큼 말하는 비율(청록)이 줄어듦", 12, INK2))
    return svg(W, H, body)


# ---------------------------------------------------------------- ② 방법별 80/10
METHODS = [("지금 모델", "지금 모델"), ("지금 모델 +① 뉴스", "+① 뉴스"), ("+② 관계도", "+② 관계도"), ("+② 관계도 +① 뉴스", "+①② 둘 다")]


def fig2():
    W, H = 960, 470
    body = [t(W / 2, 30, "② 방법별: 확신 있을 때만 말하면 몇 %를 말하고, 그중 몇 %가 정반대인가 — 시험 1년", 17, weight="bold"),
            t(W / 2, 52, "점 = 말하는 비율(가로) · 정반대(세로), 세로 막대 = 정반대의 95% 신뢰 구간. 주황 점선 아래(10%)이고 오른쪽일수록 좋음", 12, INK2)]
    for kind, x0 in (("야채", 70), ("과일", 540)):
        x1, y0, y1 = x0 + 380, 400, 90
        X = lambda v, x0=x0, x1=x1: x0 + (v - 6) / 8 * (x1 - x0)
        Y = lambda v, y0=y0, y1=y1: y0 - v / 20 * (y0 - y1)
        body += frame(x0, x1, y0, y1, X, Y, range(6, 15, 2), range(0, 21, 5), "말하는 비율 (커버리지)", "")
        body.append(t((x0 + x1) / 2, y1 - 14, kind, 14, weight="bold"))
        body.append(line(x0, Y(10), x1, Y(10), C[1], 1.5, "5 4"))
        body.append(t(x0 + 4, Y(10) - 6, "정반대 10% 기준", 11, INK2, "start"))
        none, shown = [], []
        for (key, name), col in zip(METHODS, C):
            g = NL[kind]["backtest"][key]["gate_80_10"]
            if g.get("cut") is None:
                none.append(name)
                continue
            cx, cy = X(g["coverage_pct"]), Y(g["opposite_pct"])
            lo, hi = g["opposite_ci"]
            body.append(line(cx, Y(lo), cx, Y(hi), col, 2))
            body.append(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="6" fill="{col}" stroke="#fff" stroke-width="2"/>')
            ly = y1 + 14 + len(shown) * 18
            shown.append(name)
            body += [f'<circle cx="{x0 + 10:.1f}" cy="{ly - 4:.1f}" r="5" fill="{col}"/>',
                     t(x0 + 20, ly, f"{name}: 말함 {g['coverage_pct']}% · 정반대 {g['opposite_pct']}% ({lo} ~ {hi})", 12, INK, "start")]
        if none:
            body.append(t((x0 + x1) / 2, y0 - 12, f"{', '.join(none)}: 검증 1년에서 80/10을 지키는 임계값 없음", 11, INK2))
    body.append(t(W / 2, 455, "읽는 법: 야채 +② 관계도는 말하는 비율이 7.9 → 12.1%로 늘지만 정반대 구간이 10%를 넘나듦. 과일은 모든 방법의 구간이 10% 위까지 걸침", 12, INK2))
    return svg(W, H, body)


# ---------------------------------------------------------------- ③ 범위 적중
def fig3():
    W, H = 960, 440
    body = [t(W / 2, 30, "③ 80% 범위: 실제 다음 주 평균이 말한 범위 안에 든 비율 — 시험 1년", 17, weight="bold"),
            t(W / 2, 52, "막대 = 범위 적중 (끝 선 = 95% 신뢰 구간), 회색 눈금 = 같은 폭으로 '지금 값 그대로' 찍기. 점선 = 기준 80%", 12, INK2)]
    x0, x1, y0, y1 = 80, 900, 360, 90
    Y = lambda v: y0 - (v - 60) / 30 * (y0 - y1)
    body += [line(x0, Y(v), x1, Y(v)) for v in range(60, 91, 10)] + [t(x0 - 8, Y(v) + 4, f"{v}%", 11, INK2, "end") for v in range(60, 91, 10)]
    body.append(line(x0, Y(80), x1, Y(80), INK, 1, "5 4"))
    gw, bw = (x1 - x0) / 2, 60
    for k, kind in enumerate(("야채", "과일")):
        gx = x0 + gw * k + gw / 2
        r0 = NL[kind]["backtest"]["지금 모델"]["range_80"]
        body.append(t(gx, y0 + 40, f"{kind} (범위 폭 약 ±{r0['half_width_pct']:g}%)", 14, weight="bold"))
        for m, ((key, name), col) in enumerate(zip(METHODS, C)):
            r = NL[kind]["backtest"][key]["range_80"]
            cx = gx + (m - 1.5) * (bw + 16)
            body.append(f'<path d="M{cx - bw / 2:.1f},{y0} V{Y(r["hit_pct"]) + 4:.1f} q0,-4 4,-4 H{cx + bw / 2 - 4:.1f} q4,0 4,4 V{y0} Z" fill="{col}"/>')
            lo, hi = r["hit_ci"]
            body += [line(cx, Y(lo), cx, Y(hi), INK, 1.5), line(cx - 6, Y(hi), cx + 6, Y(hi), INK, 1.5)]
            body.append(line(cx - bw / 2 - 4, Y(r["guess_hit_pct"]), cx + bw / 2 + 4, Y(r["guess_hit_pct"]), "#999999", 3))
            body.append(t(cx, Y(hi) - 8, f"{r['hit_pct']}%", 12, INK, weight="bold"))
            body.append(t(cx, y0 + 18, name, 11, INK2))
    body.append(line(x0, y0, x1, y0, INK2))
    body.append(t(W / 2, 425, "읽는 법: 네 방법 모두 80% 기준선 위 · 찍기(회색, 73 ~ 75%)보다 6 ~ 7%p 높음. 뉴스 · 관계도를 넣어도 범위 성적은 그대로", 12, INK2))
    return svg(W, H, body)


# ---------------------------------------------------------------- ④ 건수와 흔들림 (300건 기준 근거)
def fig4():
    W, H = 960, 440
    body = [t(W / 2, 30, "④ 몇 건을 채점해야 숫자를 믿을 수 있나 — 정답 85%일 때 95% 신뢰 구간의 반폭", 17, weight="bold"),
            t(W / 2, 52, "반폭 = 1.96 × √(0.85 × 0.15 ÷ 건수). 건수가 적으면 85%가 나와도 실제는 ±반폭 안 어디일 수 있음", 12, INK2)]
    x0, x1, y0, y1 = 80, 900, 360, 90
    X = lambda n: x0 + n / 600 * (x1 - x0)
    Y = lambda v: y0 - v / 30 * (y0 - y1)
    half = lambda n: 196 * sqrt(0.85 * 0.15 / n)
    body += frame(x0, x1, y0, y1, X, Y, [], range(0, 31, 10), "", "")
    body += [t(X(n), y0 + 18, f"{n}건", 11, INK2) for n in range(0, 601, 100)]
    pts = " ".join(f"{X(n):.1f},{Y(min(half(n), 30)):.1f}" for n in range(6, 601, 2))
    body.append(f'<polyline points="{pts}" fill="none" stroke="{C[0]}" stroke-width="2"/>')
    body.append(line(x0, Y(4), x1, Y(4), INK2, 1, "5 4"))
    body.append(t(x1, Y(4) - 6, "±4%p", 11, INK2, "end"))
    body.append(line(X(306), y1, X(306), y0, INK, 1, "5 4"))
    body.append(t(X(306) + 6, y1 + 14, "기준 300건 (±4%p)", 12, INK, "start", "bold"))
    live = [("실전 확신 구간 6건", 6), ("실전 과일 90건", 90), ("실전 야채 135건", 135),
            ("시험 1년 과일 80/10 341건", NL["과일"]["backtest"]["지금 모델"]["gate_80_10"]["n"]),
            ("시험 1년 야채 80/10 354건", NL["야채"]["backtest"]["지금 모델"]["gate_80_10"]["n"])]
    for i, (name, n) in enumerate(live):
        cy = Y(min(half(n), 30))
        col = C[1] if n < 300 else C[2]
        body.append(f'<circle cx="{X(n):.1f}" cy="{cy:.1f}" r="6" fill="{col}" stroke="#fff" stroke-width="2"/>')
        dx, dy = {1: (10, 34), 2: (10, -14), 3: (-10, 24), 4: (10, -14)}.get(i, (10, -8))
        body.append(t(X(n) + dx, cy + dy, f"{name}: ±{half(n):.1f}%p", 12, INK, "end" if dx < 0 else "start", "bold"))
    body.append(t(W / 2, 425, "읽는 법: 주황 = 기준 미달(판정 보류), 청록 = 기준 통과. 실전 기록은 아직 모두 300건 미만이라 시험 1년 숫자로 판정", 12, INK2))
    return svg(W, H, body)


# ---------------------------------------------------------------- ⑤ 관계도 가중치
COLS5 = [("주산지 날씨", "7일 비"), ("주산지 날씨", "28일 비"), ("주산지 날씨", "7일 폭염일"), ("주산지 날씨", "7일 한파일"),
         ("대체 품목", "7일 값 변화"), ("뉴스", "7일 기사 수"), ("뉴스", "7일 논조"), ("뉴스", "기사 급증")]


def mix(a, b, t):
    a, b = [int(a[i:i + 2], 16) for i in (1, 3, 5)], [int(b[i:i + 2], 16) for i in (1, 3, 5)]
    return "#" + "".join(f"{round(x + (y - x) * t):02x}" for x, y in zip(a, b))


SURE_PERM = 0.05   # 믿을 만한 관계: 섞어 보기 영향 0.05%p 이상 (모델 평균 오차 12%p의 0.4%, 임의 선) + 앞 · 뒤 반년 방향 같음


def fig5():
    OW = json.loads((RES / "ontology_weights.json").read_text(encoding="utf-8"))
    cw, rh, x0 = 98, 34, 120
    rows = [(k, n) for k in ("야채", "과일") for n in sorted(OW[k], key=lambda n: -max([e["perm_pp"] for e in OW[k][n]["edges"]] or [0]))]
    W, top = x0 + cw * len(COLS5) + 30, 120
    H = top + rh * len(rows) + 40 * 2 + 70
    body = [t(W / 2, 30, "⑤ 관계도 가중치: 품목 ← 요인, 평소 → 많음일 때 다음 주 예측이 몇 %p 바뀌나 — 시험 1년", 17, weight="bold"),
            t(W / 2, 52, "빨강 = 값 오를 쪽 · 파랑 = 내릴 쪽 (±4%p에서 가장 진함). 진한 칸 + ✓ = 믿을 만함 (영향 0.05%p 이상 + 앞 · 뒤 반년 방향 같음), 옅은 칸 = 그렇지 않음", 11, INK2),
            t(W / 2, 70, "칸 아래 작은 글씨 = 영향이 가장 큰 관측소 · 대체 품목, 괄호 = 영향 크기(그 값을 섞으면 예측 오차가 커지는 %p). 회색 '·' = 영향 없음", 11, INK2)]
    for j, (g, f) in enumerate(COLS5):
        cx = x0 + cw * j + cw / 2
        body += [t(cx, top - 26, g, 11, INK2), t(cx, top - 10, f, 12, INK, weight="bold")]
    y = top
    for k in ("야채", "과일"):
        body.append(t(x0 - 10, y + 16, f"[{k}]", 13, INK, "end", "bold"))
        y += 28
        for kk, name in rows:
            if kk != k:
                continue
            body.append(t(x0 - 10, y + rh / 2 + 4, name, 13, INK, "end"))
            for j, (g, f) in enumerate(COLS5):
                es = [e for e in OW[k][name]["edges"] if e["group"] == g and e["factor"] == f]
                cx = x0 + cw * j
                if not es or max(e["perm_pp"] for e in es) <= 0.005:
                    body += [f'<rect x="{cx + 1}" y="{y + 1}" width="{cw - 2}" height="{rh - 2}" rx="3" fill="#f6f6f6"/>', t(cx + cw / 2, y + rh / 2 + 4, "·", 13, INK2)]
                    continue
                e = max(es, key=lambda e: e["perm_pp"])
                v = e["effect_pp"]
                sure = e["stable"] and e["perm_pp"] >= SURE_PERM
                tt = min(abs(v) / 4, 1) * (1 if sure else 0.3)
                fill = mix("#efefef", "#ec4647" if v > 0 else "#257de0", tt)
                ink = "#ffffff" if tt > 0.65 else INK
                body.append(f'<rect x="{cx + 1}" y="{y + 1}" width="{cw - 2}" height="{rh - 2}" rx="3" fill="{fill}"/>')
                body.append(t(cx + cw / 2, y + 15, f"{v:+.1f}{' ✓' if sure else ''}", 12, ink, weight="bold" if sure else "normal"))
                src = "" if g == "뉴스" else e["source"].split("(")[0] + " "
                body.append(t(cx + cw / 2, y + 28, f"{src}({e['perm_pp']:.2f})", 9.5, ink if tt > 0.65 else INK2))
            y += rh
        y += 12
    body.append(t(W / 2, H - 18, "읽는 법: 야채는 주산지 7일 비 · 대체 품목이 가장 진하고 자주 ✓. 과일은 28일 비가 크지만 방향이 자주 바뀜. 뉴스 칸은 거의 옅음 = 영향이 작음", 12, INK2))
    return svg(W, H, body)


# ---------------------------------------------------------------- ⑥ 종류별 지금 화면 기준 지표
def fig6():
    KS = json.loads((RES / "kinds_summary.json").read_text(encoding="utf-8"))
    kinds = ["야채", "과일", "육류", "수산물"]
    panels = [("정반대 (모든 예측 중)", "all_opp_pct", 20, 10, "목표 10% 이하", None),
              ("강하게 말한 비율", "said_pct", 100, None, "", None),
              ("말했을 때 맞음", "said_hit_pct", 100, None, "", None),
              ("범위 적중 (80% 범위)", "range_hit_pct", 100, 80, "목표 80%", "range_guess_pct"),
              ("평균 오차 (%p)", "mae_pp", 20, None, "", "mae_no_change_pp")]
    pw, x0, W, H = 172, 36, 960, 400
    body = [t(W / 2, 30, "⑥ 종류별 지표 — 지금 화면 임계값 (야채 · 과일 4%, 육류 · 수산물 2%), 시험 1년", 17, weight="bold"),
            t(W / 2, 52, "점선 = 목표, 회색 눈금 = '지금 값 그대로' 찍기 (범위 · 평균 오차). 야채 · 과일은 AI 모델(다음 주 평균), 육류 · 수산물은 고정 공식(7일 뒤 값)", 12, INK2)]
    y0, y1 = 320, 110
    for i, (title, key, top, goal, glabel, tick) in enumerate(panels):
        px = x0 + i * (pw + 10)
        Y = lambda v, top=top: y0 - min(v, top) / top * (y0 - y1)
        body.append(t(px + pw / 2, y1 - 22, title, 13, weight="bold"))
        body += [line(px, Y(v), px + pw, Y(v)) for v in (0, top / 2, top)]
        body.append(t(px + 2, Y(top) - 4, f"{top:g}", 10, INK2, "start"))
        if goal is not None:
            body += [line(px, Y(goal), px + pw, Y(goal), INK, 1, "5 4"), t(px + pw, Y(goal) - 5, glabel, 10, INK2, "end")] if key != "range_hit_pct" else [line(px, Y(goal), px + pw, Y(goal), INK, 1, "5 4"), t(px + pw, Y(goal) - 26, glabel, 10, INK2, "end")]
        for k, (kind, col) in enumerate(zip(kinds, C)):
            v = KS[kind][key]
            cx, bw = px + 22 + k * 40, 30
            body.append(f'<path d="M{cx - bw / 2:.1f},{y0} V{Y(v) + 3:.1f} q0,-3 3,-3 H{cx + bw / 2 - 3:.1f} q3,0 3,3 V{y0} Z" fill="{col}"/>')
            body.append(t(cx, Y(max(v, KS[kind][tick]) if tick else v) - 7, f"{v:.1f}", 11, INK, weight="bold"))
            body.append(t(cx, y0 + 16, kind, 10.5, INK2))
            if tick:
                body.append(line(cx - bw / 2 - 3, Y(KS[kind][tick]), cx + bw / 2 + 3, Y(KS[kind][tick]), "#999999", 3))
        body.append(line(px, y0, px + pw, y0, INK2))
    body.append(t(W / 2, 362, "읽는 법: 야채만 정반대 목표(10%)를 1.1%p 넘음. 육류 · 수산물은 거의 말하지 않아 정반대가 낮은 것. 범위는 육류가 찍기와 거의 같고 수산물은 찍기보다 낮음", 12, INK2))
    body.append(t(W / 2, 382, "수산물은 말했을 때 맞음 16% · 평균 오차도 '그대로'(회색 눈금)보다 큼 → 공식이 보태는 것이 없음", 12, INK2))
    return svg(W, H, body)


if __name__ == "__main__":
    for name, f in (("1130_fig1_threshold_curve", fig1), ("1130_fig2_methods_80_10", fig2),
                    ("1130_fig3_range_hit", fig3), ("1130_fig4_sample_size", fig4), ("1130_fig5_ontology_weights", fig5), ("1201_fig6_kinds_summary", fig6)):
        (OUT / f"{name}.svg").write_text(f(), encoding="utf-8")
        print("→", OUT / f"{name}.svg")
