"""가상 영수증 20장 만들기 → 이 폴더에 PNG + answer_key.json (영수증 읽기 정확도 확인용 정답지).

실행:  python salpi_agent/store/receipts_test/make_receipts.py
양식 4가지(거래명세서 · 마트 영수증 · 손글씨 간이영수증 · 비스듬히 찍은 사진)를 섞는다. 숫자는 고정 seed 라 매번 같다.
"""
import json
import random
from datetime import date, timedelta
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageFilter

OUT = Path(__file__).resolve().parent
FONT = "C:/Windows/Fonts/malgun.ttf"
FONT_B = "C:/Windows/Fonts/malgunbd.ttf"
HAND = "C:/Windows/Fonts/gulim.ttc"

# (영수증 이름, 단가 범위, 한 번에 사는 개수 범위)  — 이름은 receipts.py 프롬프트 예시와 같은 식으로
GOODS = [("깐양파 15kg", 17000, 26000, 1, 4), ("돈앞다리 1kg", 9500, 11500, 20, 130), ("국산두부 1모", 1000, 1300, 30, 200),
         ("포기김치 10kg", 31000, 38000, 1, 12), ("대파 1단", 2400, 3900, 2, 10), ("애호박 1개", 1200, 2200, 5, 25),
         ("감자 10kg", 14000, 21000, 1, 3), ("고춧가루 1kg", 15000, 21000, 1, 4), ("깐마늘 1kg", 8500, 12500, 2, 8),
         ("청양고추 1kg", 6000, 11000, 1, 4), ("계란 30구", 5800, 7600, 2, 8), ("국산 쌀 20kg", 52000, 61000, 1, 3),
         ("고추장 3kg", 14000, 17500, 1, 3), ("된장 3kg", 11000, 14500, 1, 3), ("식용유 18L", 41000, 48000, 1, 2),
         ("사각어묵 1kg", 5200, 6800, 2, 8)]
SUPPLIERS = ["동네 식자재 도매상", "대구 북부 청과", "한마음 농산", "서문 정육점", "새벽 식자재마트", "달성 유통", "행복 반찬재료", "수성 농협 하나로"]
STYLES = ["statement", "mart", "handwritten", "photo"]


def f(path, size):
    return ImageFont.truetype(path, size)


def make_data(rng, n):
    day = date(2026, 9, 7) + timedelta(days=rng.randint(0, 75))
    picks = rng.sample(GOODS, rng.randint(3, 7))
    items = []
    for name, lo, hi, qlo, qhi in picks:
        qty = rng.randint(qlo, qhi)
        price = round(rng.randint(lo, hi), -2)
        items.append({"raw_name": name, "qty": qty, "unit_price": price, "amount": qty * price})
    return {"file": f"receipt_{n:02d}.png", "date": str(day), "supplier": rng.choice(SUPPLIERS), "total": sum(i["amount"] for i in items), "items": items}


def statement(d):
    img = Image.new("RGB", (900, 420 + 62 * len(d["items"])), "white")
    g = ImageDraw.Draw(img)
    g.text((450, 40), "거 래 명 세 서", font=f(FONT_B, 40), fill="black", anchor="mm")
    g.text((50, 90), f"일자 : {d['date']}", font=f(FONT, 24), fill="black")
    g.text((50, 128), f"공급자 : {d['supplier']}", font=f(FONT, 24), fill="black")
    y = 190
    g.rectangle((40, y, 860, y + 50), fill="#e8eef7", outline="black")
    for x, t in ((60, "품목"), (470, "수량"), (570, "단가"), (730, "금액")):
        g.text((x, y + 10), t, font=f(FONT_B, 24), fill="black")
    for it in d["items"]:
        y += 62
        g.rectangle((40, y, 860, y + 62), outline="#555")
        g.text((60, y + 16), it["raw_name"], font=f(FONT, 24), fill="black")
        g.text((520, y + 16), f"{it['qty']:,}", font=f(FONT, 24), fill="black", anchor="ra")
        g.text((690, y + 16), f"{it['unit_price']:,}", font=f(FONT, 24), fill="black", anchor="ra")
        g.text((840, y + 16), f"{it['amount']:,}", font=f(FONT, 24), fill="black", anchor="ra")
    g.text((840, y + 100), f"합 계  {d['total']:,} 원", font=f(FONT_B, 32), fill="black", anchor="ra")
    return img


def mart(d):
    img = Image.new("RGB", (520, 360 + 70 * len(d["items"])), "#fdfdf8")
    g = ImageDraw.Draw(img)
    g.text((260, 45), d["supplier"], font=f(FONT_B, 32), fill="black", anchor="mm")
    g.text((260, 90), "※ 영 수 증 ※", font=f(FONT, 22), fill="#333", anchor="mm")
    g.text((30, 130), f"{d['date'].replace('-', '/')}  {random.Random(d['total']).randint(8, 11):02d}:{random.Random(d['total']).randint(0, 59):02d}", font=f(FONT, 20), fill="#333")
    g.line((30, 170, 490, 170), fill="#333", width=2)
    y = 190
    for it in d["items"]:
        g.text((30, y), it["raw_name"], font=f(FONT, 22), fill="black")
        g.text((490, y + 32), f"{it['unit_price']:,} x {it['qty']}   {it['amount']:,}", font=f(FONT, 22), fill="black", anchor="ra")
        y += 70
    g.line((30, y, 490, y), fill="#333", width=2)
    g.text((30, y + 25), "합   계", font=f(FONT_B, 28), fill="black")
    g.text((490, y + 25), f"{d['total']:,}", font=f(FONT_B, 28), fill="black", anchor="ra")
    g.text((260, y + 110), "감사합니다", font=f(FONT, 20), fill="#555", anchor="mm")
    return img


def handwritten(d, rng):
    img = Image.new("RGB", (760, 360 + 64 * len(d["items"])), "#fff9e0")
    g = ImageDraw.Draw(img)
    ink = "#1f2f6b"
    for y in range(150, img.height - 40, 64):
        g.line((30, y, 730, y), fill="#d8cfa0", width=1)
    g.text((380, 40), "간 이 영 수 증", font=f(HAND, 38), fill=ink, anchor="mm")
    m, dd = d["date"][5:7].lstrip("0"), d["date"][8:].lstrip("0")
    g.text((40, 85), f"{m}/{dd}   {d['supplier']}", font=f(HAND, 26), fill=ink)
    y = 160
    for it in d["items"]:
        jit = rng.randint(-3, 3)
        g.text((40, y + jit), it["raw_name"], font=f(HAND, 28), fill=ink)
        g.text((470, y + jit), f"{it['qty']}", font=f(HAND, 28), fill=ink)
        g.text((720, y - jit), f"{it['amount']:,}", font=f(HAND, 28), fill=ink, anchor="ra")
        y += 64
    g.text((720, y + 20), f"계 {d['total']:,}원", font=f(HAND, 34), fill=ink, anchor="ra")
    return img


def photo(d, rng):
    base = mart(d)
    bg = Image.new("RGB", (base.width + 260, base.height + 240), "#8a7b6a")
    bg.paste(base, (130, 120))
    bg = bg.rotate(rng.uniform(-9, 9), resample=Image.BICUBIC, expand=True, fillcolor="#8a7b6a").filter(ImageFilter.GaussianBlur(0.8))
    return bg


def main():
    rng = random.Random(20261124)
    key = []
    for n in range(1, 21):
        d = make_data(rng, n)
        style = STYLES[(n - 1) % 4]
        img = {"statement": lambda: statement(d), "mart": lambda: mart(d), "handwritten": lambda: handwritten(d, rng), "photo": lambda: photo(d, rng)}[style]()
        img.save(OUT / d["file"])
        key.append({**d, "style": style})
    (OUT / "answer_key.json").write_text(json.dumps(key, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(key)}장 만들었어요 → {OUT}")


if __name__ == "__main__":
    main()
