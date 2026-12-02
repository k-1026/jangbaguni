# 보안 점검 결과 · Cloudflare 연결 안내 (12/1)

> 무엇: 12/1 보안 점검에서 막은 것, 서버에 넣은 보호, Cloudflare 를 앞에 두려면 해야 할 일
> 코드: [salpi_agent/server.py](../../salpi_agent/server.py) — `_store` · `_job_auth` · `_clean` · `SecurityHeaders` · `_limit` · `_client_ip`

## 1. 지금 서버가 직접 막는 것 (Cloudflare 없이도 동작)

| 위험 | 막는 방법 | 넣은 날 |
|---|---|---|
| 로그인 없이 가게 자료를 보거나 고치거나 지움 | 로그인 표가 없으면 가게 주소 전부 401 (`_store`) | 12/1 |
| 예약 실행 주소(`/api/jobs/*`)를 아무나 부름 | 비밀 값 `JOBS_SECRET` 을 보내야 실행 (`_job_auth`) | 12/1 |
| 로그인 없이 영수증 읽기 (무료 기간 피하기 · AI 사용료) | 로그인 필수 | 12/1 |
| 메뉴 · 판매처 · 품목 이름에 HTML 넣기 | 저장 전에 `< >` · 제어 문자 제거 + 글자 수 제한 (`_clean`) | 12/1 |
| 비밀번호 마구 넣어 보기 | 로그인: 접속한 곳마다 1분 10번 · 하루 200번 (`_limit`) | 12/1 |
| 가짜 계정 대량 가입 | 가입: 1분 5번 · 하루 30번 | 12/1 |
| AI 사용료 바닥내기 | 채팅 1분 8번 · 하루 150번, 영수증 1분 6번 · 하루 60번, 빈 채팅은 AI 를 안 부름 | 11/25 · 12/1 |
| 다른 사이트가 살피 화면을 틀(iframe)에 넣어 속임 | `X-Frame-Options: DENY` · `frame-ancestors 'none'` | 12/1 |
| 파일 종류 바꿔치기 · 주소 새어 나가기 | `X-Content-Type-Options: nosniff` · `Referrer-Policy` · `Strict-Transport-Security` | 12/1 |
| DB 를 바깥에서 직접 읽기 | Supabase 모든 표에 잠금(RLS), 여는 규칙 없음 → 서버 비밀 키로만 | 처음부터 |

한계 (서버만으로는 못 막는 것)
- 횟수 제한은 서버(Vercel 인스턴스)마다 메모리로 셈 → 서버가 여러 대로 나뉘면 그만큼 더 허용됨
- 주소를 바꿔 가며 한꺼번에 몰려오는 요청(디도스), 알려진 공격 도구 · 봇 → Cloudflare 가 필요한 부분
- "회원 목록 페이지"는 서버에 없음. 회원 목록은 Supabase 대시보드에서만 보이고, 그 대시보드는 Supabase 로그인(+ 2단계 인증)으로 잠금

## 2. Cloudflare 를 앞에 두려면 — 직접 해야 하는 것

**먼저 알아 둘 것: 지금 주소(`jangbaguni-ten.vercel.app`)에는 Cloudflare 를 붙일 수 없음.**
Cloudflare 는 "내 도메인"의 길 안내(DNS)를 맡아야 앞에 설 수 있는데, `vercel.app` 은 Vercel 것이라 맡길 수 없음. **도메인을 하나 사야 함** (예: `salpi.kr`, 1년 1 ~ 2만 원).

순서
1. **도메인 사기** — Cloudflare Registrar 또는 가비아 등
2. **Cloudflare 가입 → Add a site** 에 도메인 입력 → Free 요금제
3. 도메인을 산 곳에서 **네임서버를 Cloudflare 가 알려 준 두 개로 바꿈** (Cloudflare 에서 샀으면 자동)
4. **Vercel → Settings → Domains** 에 도메인 추가 → Vercel 이 알려 주는 값(CNAME `cname.vercel-dns.com`)을 Cloudflare DNS 에 넣고 **주황 구름(Proxied) 켜기**
5. Cloudflare **SSL/TLS → Full (strict)** (Flexible 로 두면 끝없이 다시 열리는 오류)
6. Cloudflare **Security**
   - Bot Fight Mode 켜기
   - WAF → Rate limiting rule: `/api/auth/login` · `/api/auth/signup` 10초에 5번 넘으면 막기 (Free 요금제 규칙 1개)
   - WAF → Custom rule: `/api/jobs/` 로 시작하는 주소는 GitHub 예약 실행이 보내는 비밀 값이 없으면 막기 (서버가 이미 막지만 한 겹 더)
7. Vercel 환경 변수에 **`BEHIND_CLOUDFLARE=1`** 추가 → Redeploy
   (이걸 안 하면 모든 사람이 Cloudflare 주소 하나로 보여 횟수 제한이 한꺼번에 걸림. 서버는 이 값이 있을 때만 Cloudflare 가 알려 주는 진짜 주소를 믿음)
8. 같이 바꿔야 하는 주소
   - Vercel 환경 변수 `SITE_URL` (카카오 알림의 "살피에서 보기" 버튼)
   - 카카오 개발자센터: 플랫폼 Web 사이트 도메인 · Redirect URI
   - Supabase: Authentication → URL Configuration (Site URL · Redirect URLs)
   - 토스페이먼츠: 결제 성공 · 실패 주소는 화면이 지금 주소로 만들어 보내서 따로 바꿀 것 없음
   - `.github/workflows` 의 사이트 주소 (`daily-learn.yml` 의 `SITE_URL`, `forecast-score-morning.yml`)
   - 안드로이드 앱이 여는 주소 (`salpi_agent/mobile/capacitor.config.json`)

발표(12/4) 전에 할지: 주소가 바뀌면 카카오 로그인 · 앱 · 예약 실행 주소를 한꺼번에 바꿔야 해서 **발표 전에는 권하지 않음**. 발표 뒤에 하거나, 발표에서는 "서버에서 직접 막은 것(1절) + Cloudflare 연결 계획(2절)"으로 설명

## 3. 관리자만 봐야 하는 곳

| 곳 | 지금 잠금 | 더 할 것 |
|---|---|---|
| Supabase 대시보드 (회원 목록 · DB) | Supabase 로그인 | 계정에 2단계 인증(MFA) 켜기, 팀원은 초대해서 각자 계정으로 |
| Vercel (환경 변수 · 배포) | Vercel 로그인 | 2단계 인증 켜기 |
| GitHub Secrets | 저장소 관리자만 | — |
| `/api/jobs/*` | `JOBS_SECRET` | Vercel · GitHub 양쪽에 같은 값 |

## 4. 확인 방법
- 머리말: 브라우저 개발자 도구 → Network → 아무 요청 → Response Headers 에 `x-frame-options: DENY`
- 로그인 제한: 틀린 비밀번호로 11번 연속 → 11번째부터 "요청이 너무 많아요" (429)
- 예약 실행: `curl -X POST https://<사이트>/api/jobs/daily` → 401
- 가게 자료: 로그인 없이 `https://<사이트>/api/costs` → 401
