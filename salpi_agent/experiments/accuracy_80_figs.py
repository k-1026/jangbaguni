"""plan/forecast/1127_accuracy_80.md 그림 2장 (SVG, 흰 배경). 숫자는 results/accuracy_80.json 에서 옮겨 적음.
실행: python experiments/accuracy_80_figs.py ../plan/forecast"""
import math, sys
from pathlib import Path

OUT = Path(sys.argv[1])
FONT = "'Malgun Gothic','Apple SD Gothic Neo',sans-serif"
W, H = 900, 440
L, R = 60, 860          # 그래프 x 범위(픽셀)


def svg(body, h=H):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{h}" viewBox="0 0 {W} {h}" font-family="{FONT}">'
            f'<rect width="{W}" height="{h}" fill="#fff"/>{body}</svg>')


def txt(x, y, s, size=14, color="#222", anchor="middle", weight="normal"):
    return f'<text x="{x:.1f}" y="{y:.1f}" font-size="{size}" fill="{color}" text-anchor="{anchor}" font-weight="{weight}">{s}</text>'


def area(f, xs, X, Y, base, fill):
    pts = [(X(xs[0]), base)] + [(X(x), Y(f(x))) for x in xs] + [(X(xs[-1]), base)]
    return f'<polygon points="{" ".join(f"{a:.1f},{b:.1f}" for a, b in pts)}" fill="{fill}"/>'


def rng(a, b, n=200):
    return [a + (b - a) * i / n for i in range(n + 1)]


# ① AI가 예상한 변화율 분포: t분포(자유도 1), 폭 1.94 = 실전 비율(2% 이상 51.8 · 4% 29.2 · 8% 14.0%)에 맞춘 값
S = 1.94
cauchy = lambda x: 1 / (math.pi * S * (1 + (x / S) ** 2))
X1 = lambda x: L + (x + 16) / 32 * (R - L)
BASE1, TOP1 = 330, 110
Y1 = lambda y: BASE1 - y / cauchy(0) * (BASE1 - TOP1)
b = [txt(W / 2, 32, "① AI가 예상한 변화율(예측 폭)은 어떻게 퍼져 있나 — 실전 257건", 18, weight="bold"),
     txt(W / 2, 56, "예측 폭 = AI가 \"다음 주 평균이 이번 주 평균보다 몇 % 달라질지\" 말한 숫자 (예: 1,000원 → 1,090원 예상이면 +9%)", 13, "#555"),
     area(cauchy, rng(-16, -8), X1, Y1, BASE1, "#f4a259"), area(cauchy, rng(8, 16), X1, Y1, BASE1, "#f4a259"),
     area(cauchy, rng(-8, -2), X1, Y1, BASE1, "#e8e8e8"), area(cauchy, rng(2, 8), X1, Y1, BASE1, "#e8e8e8"),
     area(cauchy, rng(-2, 2), X1, Y1, BASE1, "#c9c9c9"),
     f'<polyline points="{" ".join(f"{X1(x):.1f},{Y1(cauchy(x)):.1f}" for x in rng(-16, 16, 400))}" fill="none" stroke="#333" stroke-width="2"/>',
     f'<line x1="{L}" y1="{BASE1}" x2="{R}" y2="{BASE1}" stroke="#333"/>']
for v in range(-16, 17, 4):
    b.append(txt(X1(v), BASE1 + 20, f"{v:+d}%" if v else "0%", 12, "#555"))
for v in (-8, 8):
    b.append(f'<line x1="{X1(v):.1f}" y1="{TOP1 - 10}" x2="{X1(v):.1f}" y2="{BASE1}" stroke="#d35400" stroke-dasharray="5 4" stroke-width="1.5"/>')
    b.append(txt(X1(v), TOP1 - 16, f"{v:+d}% (기준)", 13, "#d35400", weight="bold"))
for v in (-2, 2):
    b.append(f'<line x1="{X1(v):.1f}" y1="{TOP1 + 40}" x2="{X1(v):.1f}" y2="{BASE1}" stroke="#666" stroke-dasharray="3 3"/>')
b += [txt(X1(0), BASE1 + 42, "가운데 회색 ±2% (기준) = \"비슷할 것\"이라고 본 예측", 13, "#444"),
      txt(X1(-12), 250, "8% 넘게 내릴 것", 14, "#b34700", weight="bold"),
      txt(X1(12), 250, "8% 넘게 오를 것", 14, "#b34700", weight="bold"),
      txt(X1(-12), 270, "← 주황 꼬리", 13, "#b34700"), txt(X1(12), 270, "주황 꼬리 →", 13, "#b34700"),
      txt(W / 2, 394, "주황 꼬리 두 개 = \"8% 넘게 움직인다\"고 본 예측 = 전체의 14% (36건). 이 36건만 채점하면 정답률 83.3%", 14, weight="bold"),
      txt(W / 2, 414, "곡선: 실전 비율(2% 이상 51.8% · 4% 이상 29.2% · 8% 이상 14.0%)에 맞춘 t분포(자유도 1) 모양. 정규분포보다 가운데가 뾰족하고 꼬리가 두꺼움", 12, "#666")]
(OUT / "1127_fig1_prediction_size.svg").write_text(svg("".join(b)), encoding="utf-8")

# ② 같은 크기의 오차라도 예측 폭이 크면 방향이 덜 뒤집힘: 실제 변화 ~ 정규분포(평균 = AI 예측, 표준편차 8%p)
SD = 8.0
X2 = lambda x: L + (x + 25) / 60 * (R - L)
phi = lambda x, m: math.exp(-((x - m) / SD) ** 2 / 2) / (SD * math.sqrt(2 * math.pi))
N = lambda z: 0.5 * (1 + math.erf(z / math.sqrt(2)))
H2 = 575
b = [txt(W / 2, 32, "② 왜 \"8% 넘게 움직인다\"고 본 예측이 더 잘 맞나", 18, weight="bold"),
     txt(W / 2, 56, "실제 변화 = AI 예측 + 오차. 두 경우 모두 오차 크기는 같다고 놓음 (정규분포, 표준편차 8%p)", 13, "#555")]
for i, (m, tag) in enumerate([(3, "AI 예측 +3% (작게 움직인다고 봄)"), (10, "AI 예측 +10% (8% 넘게 움직인다고 봄)")]):
    base, top = 250 + i * 220, 120 + i * 220
    Y2 = lambda y, base=base, top=top: base - y / phi(0, 0) * (base - top)
    f = lambda x, m=m: phi(x, m)
    hit = 1 - N((2 - m) / SD)
    b += [area(f, rng(2, 35), X2, Y2, base, "#a5d6a7"), area(f, rng(-25, -2), X2, Y2, base, "#ef9a9a"),
          area(f, rng(-2, 2), X2, Y2, base, "#ddd"),
          f'<polyline points="{" ".join(f"{X2(x):.1f},{Y2(f(x)):.1f}" for x in rng(-25, 35, 400))}" fill="none" stroke="#333" stroke-width="2"/>',
          f'<line x1="{L}" y1="{base}" x2="{R}" y2="{base}" stroke="#333"/>',
          f'<line x1="{X2(m):.1f}" y1="{top - 8}" x2="{X2(m):.1f}" y2="{base}" stroke="#1565c0" stroke-width="2"/>',
          txt(X2(m), top - 14, tag, 14, "#1565c0", weight="bold"),
          txt(R, base - (40 if i == 0 else 100), f"초록 = 맞음(실제로 올랐음) 약 {hit * 100:.0f}%", 14, "#1b5e20", "end", "bold"),
          txt(X2(-17), base - 40, "빨강 = 정반대(내렸음)", 13, "#b71c1c")]
    for v in range(-20, 36, 10):
        b.append(txt(X2(v), base + 18, f"{v:+d}%" if v else "0%", 12, "#555"))
    for v in (-2, 2):
        b.append(f'<line x1="{X2(v):.1f}" y1="{top + 30}" x2="{X2(v):.1f}" y2="{base}" stroke="#666" stroke-dasharray="3 3"/>')
b += [txt(X2(0), 290, "점선 = ±2% (기준)", 12, "#555"),
      txt(W / 2, 522, "예측이 0 근처면 오차가 조금만 생겨도 방향이 뒤집힘 → 예측이 0에서 멀수록 같은 오차로도 방향이 잘 안 뒤집힘", 14, weight="bold"),
      txt(W / 2, 550, "실전 숫자: 예측 폭 2 ~ 4% 정답률 53% (58건) · 8% 이상 83.3% (36건) — 그림의 55% · 84%와 거의 같음", 13, "#555")]
(OUT / "1127_fig2_why_big_hits.svg").write_text(svg("".join(b), H2), encoding="utf-8")
print("ok")
