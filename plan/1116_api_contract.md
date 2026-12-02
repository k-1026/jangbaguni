# 화면 ↔ 서버 약속 (자료 모양, 11/16)

> 왜: 서버(이하영)가 끝나길 기다리지 않고 **화면(이성이)을 먼저 만들기 위해**, 서버가 돌려줄 자료 모양을 미리 정함
> 쓰는 법: 화면은 아래 예시를 `salpi_agent/web/mock/<이름>.json` 샘플 파일로 두고 먼저 만듦 → 서버가 생기면 주소만 바꿈 (11/26)
> 모양을 바꿔야 하면: 바꾸는 사람이 이 문서를 먼저 고치고 팀에 알림
> 일정: [Issue #86 "📅 살피 일정 체크"](https://github.com/k-1026/jangbaguni/issues/86)

| # | 화면 | 주소 | 서버 | 화면 | 샘플 파일 |
|---|---|---|---|---|---|
| 1 | 원가율 3가지 제안 · 대체 재료 | `GET /api/costs` | 이하영 11/17 | 이성이 11/18 | `mock/costs.json` |
| 2 | 영수증 싸게 · 비싸게 판정 | `POST /api/receipt/read` · `GET /api/receipt/{id}` 의 `items[].verdict` | 이하영 11/18 | 이성이 11/19 | `mock/receipt_verdict.json` |
| 3 | 더 싼 판매처 | `GET /api/cheaper?item=양파` | 이하영 11/18 | 이성이 11/19 | `mock/cheaper.json` |
| 4 | 재고 입력 · 수정 | `GET /api/inventory` · `PUT /api/inventory/{item_id}` | 이하영 11/18 | 이성이 11/18 | `mock/inventory.json` |
| 5 | 가게 정보 (고정비) | `GET /api/store` · `PUT /api/store` | 이하영 11/24 | 이성이 11/17 | `mock/store.json` |
| 6 | 로그인 상태 | `GET /api/me` | 이하영 11/23 ~ 24 | 이성이 11/24 | `mock/me.json` |
| 7 | 유료 잠금 | 잠긴 기능이 **402** 로 답함 | 이하영 11/24 | 이성이 11/24 | `mock/locked.json` |
| 8 | 앞으로 7일 날씨 | `GET /api/context` 의 `weather_forecast` | **윤가언** 11/17 ~ 18 | 이성이 11/23 | 서버 있음 |
| 9 | AI 예측 성적 카드 | `GET /api/model` | ✅ 있음 | 이성이 11/23 | 서버 있음 |

---

## 1. 원가율 3가지 제안 · 대체 재료 — `GET /api/costs`

`menus[]` 에 지금 있는 값(원가율 · 남는 돈 · swap)에 `suggestions` 가 더해짐. 원가율 40% 이상이면 3가지 다, 아니면 해당하는 것만.

```json
{
  "target_ratio_pct": 30, "alert_ratio_pct": 40,
  "menus": [{
    "menu_id": 2, "menu": "제육볶음", "price": 10000, "cost_per_serving": 4200, "cost_ratio_pct": 42.0, "margin": 5800,
    "verdict": "높아요",
    "swap": {"from": "양파", "to": "양배추", "share_pct": 50, "saving_per_serving": 32, "new_ratio_pct": 41.7, "new_margin": 5832,
             "to_price": 1690, "price_basis": "도매 시세 비율로 환산", "from_change_pct": 10.2, "to_change_pct": 2.6,
             "reason": "양파가 10/12 이후 +77% 올라 1인분 재료비가 30원 늘었어요"},
    "suggestions": [
      {"type": "price", "title": "판매가 조정", "detail": "11,000원으로 올리면 원가율 38.2%", "new_price": 11000, "new_ratio_pct": 38.2},
      {"type": "swap",  "title": "대체 재료", "detail": "양파 절반을 양배추로 바꾸면 1인분 32원 아껴요", "new_ratio_pct": 41.7},
      {"type": "menu",  "title": "마진 좋은 메뉴 밀기", "detail": "된장찌개 원가율 13.7% · 남는 돈 6,918원", "menu": "된장찌개"}
    ]
  }]
}
```

## 2. 영수증 단가 판정 — 영수증 품목마다 `verdict`

```json
{"raw_name": "양파 1망", "item": "양파", "qty_base": 3.0, "unit": "kg", "unit_price": 2300,
 "verdict": {"label": "비싸게", "paid_per_unit": 2300, "unit": "kg",
             "wholesale_per_unit": 902, "shop_per_unit": 1900, "shop": "식봄",
             "diff_won": 1200, "approx": false, "note": "식봄보다 kg당 400원 비싸요"}}
```
- `label`: `싸게` · `보통` · `비싸게` · `모름` (단위를 못 읽으면 모름)
- `approx: true` 면 화면에 "약" 표시 (개 · 포기를 kg로 환산한 값)
- `diff_won`: 싸게 샀으면 아낀 돈(+), 비싸게 샀으면 더 낸 돈

## 3. 더 싼 판매처 — `GET /api/cheaper?item=양파`

```json
{"item": "양파", "unit": "kg", "paid_per_unit": 2300,
 "sellers": [
   {"name": "식봄 · ○○상회 양파 10kg", "price_per_unit": 1650, "approx": false, "url": "https://...", "affiliate": false, "retail": false},
   {"name": "쿠팡 · 양파 3kg", "price_per_unit": 1990, "approx": false, "url": "https://...", "affiliate": true, "retail": true}
 ]}
```
- kg당 가격 순, **산 값보다 싼 곳만**. `affiliate: true` 면 "제휴" 표시, `retail: true` 면 "소매가" 표시
- ✅ 서버 있음 (11/17, `salpi_agent/price/cheaper.py`). 위 칸에 더해 오는 것:

```json
{"item": "양파", "unit": "kg", "paid_per_unit": 2300, "paid_source": "최근 영수증", "paid_date": "2026-11-04", "paid_approx": false,
 "sellers": [{"name": "식봄 · 피양파 (국내산, 250g내외/개, 15Kg/망)", "price_per_unit": 1199, "approx": false,
              "url": "https://www.foodspring.co.kr/goods/detail/737331", "affiliate": false, "retail": false,
              "pack_price": 17990, "pack": "15kg", "free_delivery": null, "note": null, "saving_per_unit": 1101, "saving_pct": 47.9}],
 "checked": 4, "skipped_unknown_unit": 0, "data_date": "2026-11-17", "message": null}
```
- `paid_source`: `최근 영수증` → 없으면 `대구 소매 평균(KAMIS)` → `?paid=2300` 으로 주면 `직접 입력`
- `approx: true` 면 "약 ○원/kg" (포기 · 개 · 단을 환산표로 바꾼 값, `note`에 근거). 환산이 들어간 비교는 **10% 넘게 쌀 때만** 넣음
- `pack_price` · `pack`: 실제 파는 묶음 값 (예: 15kg 17,990원) — 대용량은 다 못 쓸 수 있으니 함께 보여 주기
- `data_date`: `null` 이면 지금 받은 식봄 값, 날짜면 그날 저장한 값 (식봄이 자동 접속을 막을 때) → "11/17 기준" 표시
- 판매처는 지금 식봄만 (대형마트 참가격에는 야채 · 과일이 없음). 쿠팡 · 네이버는 가격 받기(R8) 뒤에 추가
- 지원 품목이 아니거나 식봄을 못 받으면 `sellers: []` + `message`

## 4. 재고 — `GET /api/inventory` · `PUT /api/inventory/{item_id}`

```json
{"items": [{"item_id": 3, "name": "양파", "unit": "kg", "on_hand": 4.5, "next_delivery_date": "2026-11-20",
            "updated_at": "2026-11-17T09:10:00+09:00", "source": "직접 입력"}]}
```
- 고칠 때 보내는 것: `{"on_hand": 5.0, "next_delivery_date": "2026-11-20"}`
- `source`: `직접 입력` · `영수증` (영수증 저장 시 자동으로 늘어난 경우)

## 5. 가게 정보 (고정비) — `GET /api/store` · `PUT /api/store`

```json
{"name": "살피 시연 한식당", "monthly": {"rent": 1500000, "electricity": 250000, "labor": 3000000, "gas": 150000,
 "delivery": 400000, "water": 60000, "packaging": 120000}, "vat_included": true}
```
- 단위: 원 / 월. 서버가 생기기 전에는 화면에서 브라우저에 임시로 기억해도 됨

## 6. 로그인 상태 — `GET /api/me`

```json
{"logged_in": true, "name": "김사장", "store_id": "00000000-0000-0000-0000-000000000001",
 "plan": "free", "receipt_free_left": 3}
```
- `plan`: `free` · `plus`

## 7. 유료 잠금 — 잠긴 기능이 HTTP **402** 로 답함

```json
{"locked": true, "message": "이 기능은 유료 플랜 사장님만 사용 가능해요", "receipt_free_left": 0, "plan_price": 9900}
```

✅ 서버 있음 (11/24, `account/trial.py` · `account/subscription.py`). 모두 `Authorization: Bearer <로그인 표>` 필요

| 주소 | 하는 일 | 답 |
|---|---|---|
| `GET /api/receipt/trial` | 영수증 분석 무료 상태 (한 달 무료, `left` = 남은 날 수) | `{limit: 5, used, left, paid, plan_until, locked, found}` |
| `POST /api/receipt/read` | 영수증 읽기 — 한 달 무료가 끝나면 **402** `{"detail": "이 기능은 유료 플랜 사장님만 사용 가능해요"}` | 성공하면 `trial` 이 같이 옴 |
| `GET /api/subscribe` | 구독 상태 | `{plan: "free"·"plus", paid, until, cancel_at_end, price: 9900, payments[], mode: "toss"·"mock"}` |
| `POST /api/subscribe/checkout` | 결제창 열기 전 주문 만들기 | `{order_id, amount: 9900, order_name, client_key, customer_key, customer_name, mode}` |
| `POST /api/subscribe/confirm` | 결제창에서 돌아온 값으로 승인 → 30일 플러스 | body `{payment_key, order_id, amount}` → 구독 상태 + `approved` |
| `POST /api/subscribe/cancel` | 해지 예약 (기간 끝까지 플러스) · `{"undo": true}` 면 취소 | 구독 상태 |

**모의 결제 화면 흐름**
- `mode: "toss"` (서버에 토스페이먼츠 **테스트** 키가 있을 때): checkout 답의 `client_key` 로 토스 결제창(`@tosspayments/tosspayments-sdk`)을 열고 `orderId` · `amount` · `orderName` · `customerKey` 를 그대로 넘김 → 성공 주소로 돌아오면 주소의 `paymentKey` · `orderId` · `amount` 를 confirm 으로. 테스트 키라 돈은 나가지 않음
- `mode: "mock"` (키가 없을 때, 지금 Vercel): 결제창 없이 화면에서 "결제하기(모의)" 를 누르면 confirm 에 `order_id` · `amount` 만 보냄
- 잘못된 주문 · 금액 · 같은 주문 두 번은 400 `detail` 로 안내 문구가 옴

## 7-1. 긴 영수증 여러 장 찍기 — `POST /api/receipt/read` · `POST /api/receipt/save` 의 `images`

✅ 서버 있음 (11/25, `server.py` `_photos` · `store/receipts.py` `read` · `save`). 화면은 아직 (사진을 옆에 쌓아 두고 **완료**를 누르면 한 번에 보냄)

| 보낼 것 | 내용 |
|---|---|
| `images` | 사진 목록 `["data:image/jpeg;base64,…", …]` — **위에서부터 차례로**, 최대 **5장**. `data:` 앞머리에서 형식(jpeg · png · webp)을 읽음 |
| `image` | 예전처럼 한 장 (그대로 됨). `image` 와 `images` 를 같이 보내면 `image` 가 첫 장 |

| 주소 | 바뀐 점 |
|---|---|
| `POST /api/receipt/read` | 사진 여러 장을 AI 한 번에 넣어 **영수증 하나로** 읽음 (겹쳐 찍힌 줄은 한 번만). 답에 `photos: 장 수`. 무료 횟수는 사진 수와 관계없이 **1회** |
| `POST /api/receipt/save` | 읽을 때 보낸 `images` 를 그대로 다시 보내면 모두 보관. 답에 `photos_saved` |
| `GET /api/receipt/{id}` | `image_url` = 첫 장 (지금 화면 그대로) + **`image_urls`** = 모든 사진 (위에서부터) |
| `GET /api/costs` 의 `receipts[]` | `image_url` = 첫 장 미리보기 + `photos` = 장 수 |

- 6장 이상 · gif 등은 400 `detail` 로 안내 문구
- ⚠️ Vercel 은 요청 하나가 **약 4.5MB** 를 넘으면 서버까지 못 옴 → 사진마다 긴 변 1600px 안팎 · jpeg 0.8 정도로 줄여 보내기 (5장 합쳐 4MB 아래)
- 시험 (11/25): 시연 명세서 16줄을 위 · 아래 2장, 3장으로 겹치게 잘라 보냄 → 한 장일 때와 같은 16줄 · 합계 614,900원, 겹친 줄 중복 0

## 8. 앞으로 7일 날씨 — `GET /api/context` 의 `weather_forecast` (윤가언)

```json
"weather_forecast": [
  {"date": "2026-11-17", "min": 9, "max": 16, "rain_pct_am": 30, "rain_pct_pm": 60, "sky": "비", "sky_am": "흐림", "sky_pm": "비", "source": "단기"},
  {"date": "2026-11-21", "min": -3, "max": 5, "rain_pct_am": 10, "rain_pct_pm": 10, "sky": "맑음", "sky_am": "맑음", "sky_pm": "맑음", "source": "중기"}
]
```
- 오늘 ~ 3일 뒤 = 기상청 단기예보 (격자 nx 89 · ny 90), 4 ~ 6일 뒤 = 중기예보 (육상 11H10000 · 기온 11H10701). 키: `.env` `KMA_VILAGE_*` · `KMA_MID_*`
- ✅ 서버 있음 (11/17). 오늘부터 7일, 날짜 순
- `sky` = 오전 · 오후 중 더 궂은 쪽 (맑음 < 구름많음 < 흐림 < 비 · 눈). 오전 · 오후 따로 쓰려면 `sky_am` · `sky_pm`
- 중기예보 하늘은 "구름많고 비"처럼 길게 올 수 있음. 값이 없으면 `null`
- 예보를 못 받으면 `weather_forecast: []` (나머지 날씨 · 공휴일 · 행사는 그대로 옴) → 화면은 "예보를 불러오지 못했어요"

## 9. AI 예측 성적 카드 — `GET /api/model` (있음)

- `on_screen.야채.metrics` = `{opposite_pct, mae_pp, range_hit_pct}` (지표 3개) · `version` · `trained_at`
- `history[]` = 매일 학습 기록: `diagnosis`(AI 진단) · `experiments[]`(실험 · 교체 여부) · `promoted`

## 10. 판매 기록 입력 · 확인 — `GET /api/sales?date=` · `PUT /api/sales` (11/24, 화면은 이성이)

하루에 메뉴별로 몇 그릇 팔았는지 넣는 곳. 넣으면 내일 준비(예상 판매) · 원가율이 다시 계산됨 (`store/sales.py`)

```json
GET /api/sales?date=2026-11-24   (date 없으면 오늘)
{"date": "2026-11-24", "entered": true, "total": 15, "sales_won": 135000, "last_sales_date": "2026-11-24",
 "menus": [{"menu_id": 1, "name": "김치찌개", "price": 9000, "hall": 12, "delivery": 3},
           {"menu_id": 2, "name": "제육볶음", "price": 10000, "hall": null, "delivery": null}]}

PUT /api/sales   (Authorization: Bearer <로그인 표> 같이 보내기)
{"date": "2026-11-24", "items": [{"menu_id": 1, "hall": 12, "delivery": 3}, {"menu_id": 2, "hall": 20}]}
→ GET 과 같은 모양 + "new"(이 날짜를 처음 넣었나) · "trial"(판매율 분석 남은 횟수)
```
- `hall` · `delivery` = 홀 · 배달 그릇 수 (0 이상 정수). `null` · 빠진 칸은 **안 바꿈**, `0` 은 안 팔림
- 날짜: 오늘 ~ 60일 전까지 (뒤 날짜 · 너무 오래된 날짜는 400 `detail`)
- 판매 중인 메뉴만 (`menus[].menu_id`). 틀린 값은 400 `detail` 에 메뉴 이름과 함께 안내 문구
- **판매율 분석 한 달 무료** = 영수증 · 판매율 분석 중 먼저 쓴 날부터 30일 (같은 날짜를 고치면 안 셈). 한 달이 지나면 새 날짜는 **402** → 영수증 잠금처럼 "구독하러 가기"
  - 5번째로 올린 날은 그날 끝까지 분석이 보이고, 다음 날부터 `GET /api/demand` 가 402 · `GET /api/costs` 가 `{locked: true, receipts}` (나의 가게 칸 잠금은 이미 화면에 있음)
  - 남은 횟수: `GET /api/receipt/trial?feature=sales` → `{used, left, locked, paid}`
- 지금은 시연 가게 한 곳 (영수증 · 메뉴와 같음). 가상 판매 기록은 11/17까지 들어 있음

## 11. 원가율 알림 — `GET /api/cost-alerts?days=7` (11/24, "다음 주 오름 → 다른 재료 어때?" 말풍선 화면은 이성이)

매일 아침 새 시세가 나오면(새벽 학습 → `/api/jobs/alerts`) 원가율을 새 시세로 다시 계산해 **어제와 비교해 새로 생긴 일만** 알림으로 만듦 (`store/cost_alert.py`)

```json
GET /api/cost-alerts
{"days": 7, "alerts": [
  {"id": 12, "sent_at": "2026-11-25T06:05:00+00:00", "clicked_at": null,
   "message": "다음 주 양파가 +8% 오를 것 같아 김치찌개 원가율이 38.2% → 41.0%로 40%를 넘을 것 같아요. 양파 절반을 대파로 바꾸면 1인분 120원 아껴 39.1%예요. 다른 재료 어때요?"}]}
```
- 종류 (메뉴마다 하루 최대 1개): **넘음**(지금 40% 이상이 됨) · **넘을 예정**(다음 주 예상이 40% 이상이 됨) · **오름**(다음 주 예상이 어제보다 3%p 넘게 오름) · **내려옴**(40% 아래로 돌아옴)
- 문장 = 정보 1개 + 행동 1개 (대체 재료 → 판매가 제안 → 영수증 확인 순). 숫자는 `/api/costs` 와 같은 계산
- 같은 날 다시 돌려도 새 알림 없음. 아침 앱 · 카카오톡 알림에도 오늘 알림 첫 문장이 한 줄 들어감
- 미리 보기 (저장 안 함): `POST /api/jobs/cost-alerts?preview=1` → `{alerts: [{menu, kind, ratio, next_ratio, swap, next_up, message}]}`
