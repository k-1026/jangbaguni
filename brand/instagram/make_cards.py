"""인스타 카드뉴스 3장 (1080×1350). 실행: python brand/instagram/make_cards.py"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter

HERE = Path(__file__).parent
W, H = 1080, 1350
GREEN, ORANGE, MINT, WHITE, INK, GRAY = "#12302A", "#E86A2E", "#1FA37A", "#FFFFFF", "#12302A", "#6B7A76"
F = "C:/Windows/Fonts/malgunbd.ttf"
R = "C:/Windows/Fonts/malgun.ttf"
font = lambda size, bold=True: ImageFont.truetype(F if bold else R, size)


def pose(col, row, height):
    """캐릭터 시트(3×3)에서 포즈 하나를 잘라 테두리 얼룩(붉은 · 노란 점)을 지움"""
    sheet = Image.open(HERE.parent / "character/살피_캐릭터시트.png").convert("RGBA")
    c = sheet.width // 3
    im = sheet.crop((col * c, row * c, (col + 1) * c, (row + 1) * c))
    a = im.getchannel("A").point(lambda v: 255 if v > 200 else 0)
    a = a.filter(ImageFilter.MinFilter(7)).filter(ImageFilter.MaxFilter(7))   # 작은 점 지우기
    a = a.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1))  # 가장자리 한 겹 깎고 부드럽게
    im.putalpha(a)
    im = im.crop(im.getbbox())
    return im.resize((round(im.width * height / im.height), height), Image.LANCZOS)


def text(d, xy, s, size, fill=INK, bold=True, gap=1.35):
    x, y = xy
    for line in s.split("\n"):
        d.text((x, y), line, font=font(size, bold), fill=fill)
        y += round(size * gap)
    return y


def pill(d, xy, s, size, bg, fg=WHITE, pad=(26, 12)):
    x, y = xy
    w = d.textlength(s, font=font(size))
    d.rounded_rectangle((x, y, x + w + pad[0] * 2, y + size + pad[1] * 2 + 6), radius=size, fill=bg)
    d.text((x + pad[0], y + pad[1]), s, font=font(size), fill=fg)
    return x + w + pad[0] * 2


def card1():
    im = Image.new("RGB", (W, H), WHITE)
    d = ImageDraw.Draw(im)
    pill(d, (80, 90), "살피를 소개해요", 30, ORANGE)
    y = text(d, (80, 190), "안녕하세요,\n사장님!\n살피예요", 96, GREEN, gap=1.22)
    text(d, (80, y + 30), "새벽 도매시장을 먼저 살피고\n숫자를 쉬운 말로 전해 드려요", 38, GRAY, bold=False)
    rows = [("1", "오늘 재료 시세", "오를지 내릴지"), ("2", "메뉴 한 그릇 원가", "얼마 남는지"), ("3", "내일 준비량", "몇 그릇 팔릴지")]
    y = 800
    for n, a, b in rows:
        d.rounded_rectangle((80, y, 700, y + 120), radius=28, fill=GREEN)
        d.ellipse((108, y + 30, 168, y + 90), fill=ORANGE)
        d.text((138, y + 60), n, font=font(34), fill=WHITE, anchor="mm")
        d.text((196, y + 22), a, font=font(38), fill=WHITE)
        d.text((196, y + 70), b, font=font(28, False), fill="#B8D4CB")
        y += 140
    ch = pose(0, 0, 560)
    im.paste(ch, (W - ch.width - 30, H - ch.height - 110), ch)
    d.rectangle((0, H - 90, W, H), fill=ORANGE)
    d.text((W // 2, H - 45), "살피는 아무것도 팔지 않아요", font=font(34), fill=WHITE, anchor="mm")
    return im


def card2():
    im = Image.new("RGB", (W, H), GREEN)
    d = ImageDraw.Draw(im)
    pill(d, (80, 90), "이번 주 시세", 30, ORANGE)
    text(d, (80, 180), "대구 야채값,\n살피가 살펴봤어요", 76, WHITE, gap=1.25)
    up = [("키위", "6,876원", "+53%"), ("대파", "1,532원", "+26%"), ("시금치", "5,031원", "+18%")]
    down = [("깻잎", "6,861원", "-35%"), ("가지", "2,939원", "-31%"), ("상추", "6,006원", "-28%")]

    def block(y, title, rows, color):
        d.text((80, y), title, font=font(36), fill=color)
        y += 64
        for name, price, pct in rows:
            d.rounded_rectangle((80, y, 1000, y + 96), radius=24, fill=WHITE)
            d.text((116, y + 48), name, font=font(40), fill=INK, anchor="lm")
            d.text((640, y + 48), price + "/kg", font=font(34, False), fill=GRAY, anchor="rm")
            d.rounded_rectangle((700, y + 18, 960, y + 78), radius=30, fill=color)
            d.text((830, y + 48), pct, font=font(36), fill=WHITE, anchor="mm")
            y += 112
        return y

    y = block(440, "▲ 많이 오른 재료", up, ORANGE)
    block(y + 30, "▼ 많이 내린 재료", down, MINT)
    d.text((80, H - 70), "11/25 대구 북부도매시장 kg당 도매가 기준", font=font(26, False), fill="#B8D4CB")
    return im


def card3():
    im = Image.new("RGB", (W, H), WHITE)
    d = ImageDraw.Draw(im)
    pill(d, (80, 90), "살피에게 물어보기", 30, ORANGE)
    text(d, (80, 190), "이 가격에 팔아도\n남을까?", 92, GREEN, gap=1.22)
    # 사장님 말풍선 (오른쪽)
    q = "이 가격에 팔아도 남아?"
    qw = d.textlength(q, font=font(36))
    d.rounded_rectangle((1000 - qw - 64, 470, 1000, 560), radius=40, fill=ORANGE)
    d.text((1000 - qw - 32, 490), q, font=font(36), fill=WHITE)
    # 살피 말풍선 (왼쪽, 챗봇 실제 답)
    d.rounded_rectangle((80, 600, 860, 860), radius=40, fill=GREEN)
    text(d, (120, 635), "어떤 메뉴를 얼마에 팔지\n알려 주세요.", 36, WHITE)
    d.rounded_rectangle((120, 770, 520, 830), radius=16, fill=WHITE)
    d.text((140, 778), "제육볶음 9,000원", font=font(34), fill=ORANGE)
    text(d, (80, 920), "메뉴 이름과 판매가만 알려 주시면\n오늘 시세로 한 그릇 원가를\n계산해 드려요.", 38, GRAY, bold=False)
    ch = pose(1, 2, 430)
    im.paste(ch, (W - ch.width - 40, H - ch.height - 50), ch)
    d.rounded_rectangle((80, H - 210, 640, H - 110), radius=50, fill=ORANGE)
    d.text((360, H - 160), "프로필 링크에서 물어보기", font=font(36), fill=WHITE, anchor="mm")
    return im


if __name__ == "__main__":
    for i, make in enumerate([card1, card2, card3], 1):
        make().save(HERE / f"카드뉴스_{i}.png")
        print("저장", HERE / f"카드뉴스_{i}.png")
