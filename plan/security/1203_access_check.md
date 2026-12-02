# 접근 권한 점검 (12/3)

> 무엇: 로그인 안 한 사람 · 다른 사장님 · 관리자 아닌 사람이 남의 자료를 보거나 고칠 수 없는지 점검한 결과와 고친 것
> 앞선 점검: [1201_security_cloudflare.md](1201_security_cloudflare.md)
> 코드: [server.py](../../salpi_agent/server.py) `_store` · [supabase_db.py](../../salpi_agent/sources/supabase_db.py) `store_of`

## 1. 고친 것 — 계정 정보를 고치면 남의 가게 자료가 보일 수 있었음

| | 내용 |
|---|---|
| 문제 | 서버가 "이 사람이 몇 번 가게인지"를 계정의 사용자 정보 칸(`user_metadata`)에서 읽었음. 이 칸은 로그인한 본인이 Supabase 에 직접 고칠 수 있는 칸이라, 가게 번호를 남의 번호로 바꾸면 그 가게의 영수증 · 메뉴 · 판매 기록 · 챗봇 답이 보이는 구조였음. 아이디 칸을 시연 계정 아이디로 바꾸면 시연 가게도 보고 지울 수 있었음 |
| 고침 | 가게 번호는 서버만 쓰는 **가게 표(`stores`)의 주인(`owner_id`)**으로만, 시연 계정은 서버가 만든 **로그인 이메일**로만 판단 (`supabase_db.store_of(user)`) |
| 같이 바뀐 곳 | 화면 · 챗봇(`_store`), 원가율 알림(`_alert_stores`), 앱 알림(`app_push.payload_for`), 카카오 알림(`kakao_alert.send_to`) — 모두 이 한 함수를 거침 |
| 확인 | 지금 계정 7개 모두 고친 뒤에도 원래 가게로 잡힘 (바뀌는 계정 0개). 계정 정보에 남의 가게 번호 · 시연 아이디를 넣어 봐도 7개 모두 자기 가게만 나옴 |

## 2. 점검 결과

### ① 로그인 안 한 사람
실제 사이트(`jangbaguni-ten.vercel.app`)에 로그인 없이, 그리고 가짜 로그인 표로 보냄 → **모두 401 (막힘)**

| 종류 | 주소 |
|---|---|
| 보기 (17개) | `/api/receipts` · `/api/receipt/1` · `/api/menus` · `/api/sales` · `/api/demand` · `/api/inventory` · `/api/costs` · `/api/store/costs` · `/api/auth/me` · `/api/cost-alerts` · `/api/price-judge` · `/api/cheaper` · `/api/my-items` · `/api/subscribe` · `/api/push/status` · `/api/kakao/status` · `/api/receipt/trial` |
| 고치기 · 지우기 (6개) | `DELETE /api/receipt/1` · `PUT /api/menus/1` · `POST /api/menus/1/stop` · `DELETE /api/inventory/1` · `PUT /api/store/costs` · `DELETE /api/auth/me` |

로그인 없이 열리는 주소는 시세 · 예측률 · 참가격 · 날씨 · 행사처럼 **누구에게나 같은 공개 자료**뿐.
챗봇은 로그인 없이도 시세 질문에 답하지만, 가게 자료 질문은 "로그인이 필요해요"로 답함.

### ② 다른 사장님 (주소의 숫자만 바꾸기)
- 영수증 · 메뉴 · 재고처럼 주소에 번호가 들어가는 곳은 데이터 함수가 **"그 번호 + 내 가게 번호"를 같이** 확인함 → 남의 번호면 "찾지 못했어요"
  - 영수증 보기 · 고치기 · 지우기 (`receipts.detail` · `edit` · `remove`), 영수증 싸게 · 비싸게 판정 (`price_judge.judge`)
  - 메뉴 고치기 · 판매 중지 (`menus.save` · `stop`), 재고 빼기 (`inventory.remove`)
- 잠깐 보관하는 자료(영수증 목록 · 원가율 · 예상 판매 · 챗봇 버튼 답)는 보관 칸 이름에 가게 번호가 들어 있어 섞이지 않음
- 같은 기기를 여러 사람이 쓸 때: 서비스 워커는 서버 자료(`/api/`)를 저장하지 않음, 로그아웃하면 로그인 정보 · 가게 비용을 지움

### ③ 관리자 아닌 사람
- 관리자 화면은 없음. 회원 목록은 Supabase 대시보드(Supabase 로그인 + 2단계 인증)에서만
- 관리자용 주소인 예약 실행(`/api/jobs/*`)은 비밀 값(`JOBS_SECRET`)이 있어야만 실행 → 실제 사이트에서 비밀 값 없이 보내면 401 확인
- 카카오 연결 콜백은 서명된 값 + 10분 만료로 확인 → 남의 계정에 카카오를 붙일 수 없음

## 3. 남은 것 (지금은 그대로 둬도 되는 것)

| 내용 | 왜 괜찮은가 · 나중에 할 일 |
|---|---|
| 프로필 사진 주소(`/api/auth/photo/계정번호`)는 로그인 없이 열림 | 계정 번호가 36자리 무작위라 숫자를 바꿔서는 찾을 수 없음. 나중에 로그인한 본인만 열리게 바꿀 수 있음 |
| 상태 확인(`/api/health`)은 어떤 키가 설정돼 있는지(있다 · 없다)만 보여 줌 | 키 값은 보여 주지 않음 |
| 마이페이지에 보이는 가게 이름 · 구는 계정 정보 칸의 복사본을 씀 | 화면 표시용일 뿐, 자료를 가져오는 데는 쓰지 않음 |

## 4. 앞으로 새 주소를 만들 때
- 가게 자료를 다루면 첫 줄에서 `store = _store(authorization)` — 가게 번호를 화면에서 받지 않기
- DB 를 읽거나 고칠 때는 `id` 와 함께 **`store_id=f"eq.{store_id}"`** 를 꼭 같이 거르기
- 가게마다 다른 자료를 보관할 때는 보관 칸 이름에 가게 번호를 넣기 (`_sk(key, store)`)
- 계정 정보 칸(`user_metadata`)의 값으로 권한을 정하지 않기 — 사용자가 고칠 수 있는 칸
