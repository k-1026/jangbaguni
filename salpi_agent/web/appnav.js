// 살피 폰 화면 아래 메뉴: 홈 · 살피 예측률 · 식자재/대형마트 · 살피 챗봇 (폭 700px 이하 웹 + 안드로이드 앱이 같이 씁)
// 이 파일은 mobile/android/app/src/main/assets/appnav.js 와 같은 내용 — 한쪽을 고치면 다른 쪽도 같이 고칠 것
// 앱이 웹사이트를 불러올 때마다 MainActivity 가 이 파일을 화면에 넣음 (웹 배포를 기다리지 않음)
(function () {
  if (document.getElementById("appNav")) return;
  const ICON = {
    home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    buy: '<path d="M4 4h2l2.2 10.2a1 1 0 0 0 1 .8h8.6a1 1 0 0 0 1-.8L20.5 8H7"/><circle cx="10" cy="19" r="1.5"/><circle cx="17" cy="19" r="1.5"/>',
    score: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    chat: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>',
  };
  const TABS = [["home", "홈"], ["score", "살피 예측률"], ["buy", "가격 비교"], ["chat", "살피 챗봇"]];   // 웹 위 메뉴와 같은 순서 (예측률 → 마트)
  const css = document.createElement("style");
  css.textContent = `
    /* 터치할 때 눌린 칸 모양의 하이라이트(웹뷰 기본 탭 강조 · 포커스 테두리) 끄기 */
    * { -webkit-tap-highlight-color: transparent !important; -webkit-touch-callout: none; }
    a, button, summary, [role="button"], [data-buy], .mart-item, .chip, .slide { outline: none !important; }
    /* 길게 누르면 글자가 파랑게 선택되고 복사 메뉴가 뜨는 것 끄기 — 입력칸 · 챗봇 답변만 선택(복사) 가능 */
    * { -webkit-user-select: none; user-select: none; }
    input, textarea, #chatBody, #chatBody * { -webkit-user-select: text; user-select: text; }
    body { padding-bottom: 64px !important; }
    #fab { display: none !important; }
    #score, #mart { scroll-margin-top: 76px; }   /* 위 헤더에 제목이 가려지지 않게 */
    .chat { bottom: 64px !important; }
    /* 화면 나눔: 홈 = 시세보드 · 오른/내린 야채 · 식자재 구매 · 영수증 분석만. 예측률 · 식자재·마트 · 챗봇은 아래 메뉴로 들어가는 따로 화면 */
    .pattern-zone, #context, .footer { display: none !important; }
    body.app-mart .pattern-zone, body.app-score .pattern-zone { display: block !important; }
    body.app-mart #dashboard, body.app-score #dashboard, body.app-chat main { display: none !important; }
    body.app-mart #score, body.app-score #mart, body.app-score #deals { display: none !important; }   /* 전통시장 최저가(12/3)는 가격 비교 화면에 */
    /* 챗봇 화면: 위 헤더와 아래 메뉴 사이를 전부 채움 (탭으로 나가고 들어가므로 닫기 · 작게 하기 버튼은 숨김) */
    body.app-chat .chat { position: fixed !important; top: var(--appTop, 88px) !important; left: 0 !important; right: 0 !important; bottom: 64px !important;
      width: 100% !important; height: auto !important; max-height: none !important; border-radius: 0 !important; transform: none !important; }
    body.app-chat .chat-min, body.app-chat .chat-close { display: none !important; }
    /* 대형마트 판매가: 가로 3칸 카드 · 판매처별 가격은 카드 안에서 표로 펼침 (웹 style.css 는 폰에서 1줄 1칸 + 위로 뜨는 말풍선) */
    #martGrid.mart-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-rows: 1fr; align-items: stretch; gap: 10px; }   /* 12/2: 3칸은 글씨가 작아 2칸 · 카드 크기 모두 같게 */
    #martGrid .mart-shop-row { margin-top: auto; }   /* 바로가기 버튼은 카드 맨 아래로 */
    #martGrid .mart-item { padding: 14px 12px; gap: 4px; border-radius: 14px; }
    #martGrid .mart-item h3, #martGrid .mart-item h3.long { min-height: 0; height: auto; font-size: 16px; line-height: 1.3; display: block; }
    #martGrid .mart-item h3 .mart-name, #martGrid .mart-item h3 .mart-spec { white-space: normal; word-break: keep-all; overflow-wrap: anywhere; display: block; margin: 0; }
    #martGrid .mart-item h3 .mart-spec { font-size: 13px; font-weight: 400; }
    #martGrid .mart-low b { font-size: 22px; white-space: nowrap; }
    #martGrid .kca-cheap, #martGrid .kca-range { font-size: 14px; } #martGrid .kca-range small { font-size: 12.5px; } #martGrid .kca-daegu { font-size: 14px; }
    #martGrid .mart-item { cursor: pointer; }
    #martGrid .mart-go { padding: 8px 2px; gap: 2px; white-space: nowrap; overflow: hidden; font-size: clamp(11px, 3.3vw, 14px); }   /* 한 줄에 들어가는 선에서 최대한 크게 */
    #martGrid .mart-go .ext { width: 1em; height: 1em; flex: none; }
    #martGrid .mart-chains { display: none; }   /* 판매처별 가격은 카드를 누르면 뜨는 창에서 */
    .mart-hint { display: none !important; }   /* 웹(폰)이 넣는 안내 문구는 앱에서는 아래 #appMartHint 를 쓰므로 숨김 */
    #appMartHint { margin: 0 2px 10px; font-size: 13px; color: #5B645E; }
    #appModal { position: fixed; inset: 0; z-index: 1000; display: grid; place-items: center; padding: 20px; background: rgba(16, 22, 18, .5); }
    #appModal .box { position: relative; width: 100%; max-width: 420px; max-height: 82vh; overflow-y: auto; padding: 26px 20px 20px; border-radius: 24px; background: #fff; box-shadow: 0 12px 40px rgba(16, 22, 18, .25); }
    #appModal .x { position: absolute; top: 12px; right: 12px; width: 36px; height: 36px; padding: 0; border: 0; border-radius: 50%; display: grid; place-items: center; background: #E4F2D4; color: #1F4304; }
    #appModal .x svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2.6; stroke-linecap: round; }
    #appModal h3 { margin: 0 44px 0 0; font-size: 22px; line-height: 1.3; word-break: keep-all; }
    #appModal h3 .mart-name, #appModal h3 .mart-spec { display: block; white-space: normal; }
    #appModal h3 .mart-spec { margin-top: 2px; font-size: 14px; font-weight: 400; color: #5B645E; }
    #appModal .mart-low { margin: 14px 0 0; } #appModal .mart-low b { font-size: 30px; color: #1F4304; }
    #appModal .mart-go { font-size: 16px; padding: 14px 8px; }
    #appModal .kca-cheap { margin-top: 4px; font-size: 14px; } #appModal .kca-daegu { display: inline-block; margin-top: 8px; font-size: 14px; }
    #appModal h4 { margin: 20px 0 6px; font-size: 15px; }
    #appModal ul { list-style: none; margin: 0; padding: 0; }
    #appModal li { display: flex; justify-content: space-between; gap: 10px; padding: 11px 2px; border-top: 1px solid #E3E8E0; font-size: 15px; }
    #appModal li.mart-min span, #appModal li.mart-min b { color: #1D5FD6; font-weight: 700; }
    /* 홈: 살피 인사말 → 시세보드 카드 → 오른/내린 야채 · 식자재 구매 · 영수증 분석 순서로 */
    .hero-inner { display: flex !important; flex-direction: column; gap: 14px; }
    .hero-text { display: contents; }
    .hero-title { order: 0; } .hero-board { order: 1; } .hero-text > :not(.hero-title) { order: 2; }
    .hero-text > .buy-link:not(.receipt-link) { order: 3; margin-bottom: 28px; }   /* 순서: 시세보드 → 오른/내린 야채 → 영수증 분석 → 식자재 구매 (아래 공백) */
    .hero-inner { padding-top: 18px !important; }   /* 위 헤더와 분류 탭 · 넘기기 버튼 사이 공백 */
    /* 시세보드: 위 줄 = 기준 문구, 아래 줄 = 왼쪽 넘기기 버튼 · 오른쪽 종류 칩(야채 · 과일 · 수산물 · 육류) */
    .slider-head { display: grid !important; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 8px 10px; }
    .slider-title { display: contents !important; }
    .hero-title, .slider-head .basis { display: none !important; }   /* 홈: 살피 인사말(사진 · 글) · 기준 문구는 빼고 시세보드부터 */
    .slider-head .board-tabs { grid-area: 1 / 1; justify-self: start; max-width: 100%; }
    .slider-head .slider-nav { grid-area: 1 / 2; justify-self: end; }
    /* 보드 세로를 줄임 · 손가락으로 좌우로 넘기기(세로 스크롤은 그대로 두고, 가로 밀기는 웹의 넘김 코드가 받도록) */
    .slider { touch-action: pan-y; }
    .slide { height: auto !important; }   /* 설명이 길어도 글자가 카드 밖으로 나가지 않게 높이는 내용에 맞춤 */
    .slide:not([data-item=""]) .chart-box { flex: none; height: 200px; }
    .slide.card { padding: 14px 16px; }
    .slide .chart-head { gap: 6px; } .slide .chart-head h3 { font-size: 18px; }
    .slide.card .legend span { padding: 2px 7px; font-size: 11px; }
    .slider { align-items: flex-start; }   /* 장마다 높이가 다름 — 보이는 장에 맞춰 보드 높이를 바꿔 줌 (아래 스크립트) */
    .slide[data-item=""] { height: auto !important; }   /* 전체 시세: 품목 수만큼 세로로 늘림 (스크롤 없이) */
    .slide[data-item=""] .chart-box { flex: none; }
    .slide[data-item=""] .legend { display: none; }   /* 전체 시세: 오른쪽=오름 · 왼쪽=내림 이라 범례 불필요 */
    .slide .fc-strip { padding-top: 8px; padding-bottom: 8px; }
    /* 살피 · 말풍선을 설명 칸 맨 위 기준으로 고정 — 칸이 높아져도 머리만 칸 위로 튜어나오고 말풍선은 칸 바로 위에 뜨게 */
    .slide .fc-strip .advice { --kit: 64px; position: static; }
    .slide .fc-strip .pose { position: absolute; right: calc(4px + var(--nudge, 0) * 1px); bottom: calc(4px - (240 - var(--foot)) * var(--h) / 240); z-index: 2; }   /* 발끝을 칸 아래변에 (포즈마다 키가 달라도 붕 뜨지 않게) */
    .slide .fc-strip { margin-top: 36px; min-height: 60px; padding-right: 80px; }
    .slide .fc-strip .verdict { font-size: 13.5px; line-height: 1.35; } .slide .fc-strip .range { font-size: 11px; line-height: 1.45; }
    .slide .fc-strip .verdict, .slide .fc-strip .range > * , .slide .fc-strip .range { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }   /* 12/3: 설명 글은 줄마다 한 줄로 (꺾이지 않게) */

    /* 예측 설명: '/' 마다 줄바꿈 (판정 / (큰 변화는 아니에요) / 다음 주 평균 약 ○○원/kg / 근거) — 문단 안에서는 단어 단위로 끊김 */
    .slide .fc-strip .verdict, .slide .fc-strip .range { word-break: keep-all; }
    .slide .fc-strip .range .sep { display: block; width: 0; height: 0; margin: 0; background: none; border: 0; }
    /* 살피 말풍선: 살피 머리 위, 꼬리는 아래(살피 쪽)로 */
    /* 말풍선: 살피 왜쪽(차트와 설명 칸 사이 빈 자리), 꼬리는 오른쪽(살피 쪽) — 그래프를 가리지 않게 */
    .slide .fc-strip .say { display: block !important; position: absolute; left: auto !important; top: auto !important; bottom: calc(100% - 8px) !important; z-index: 2;
      right: calc(var(--side) * var(--h) / 240 + 4px) !important;   /* 12/3: 살피 쪽으로 오른쪽 · 아래로 (말하는 것처럼) */ font-size: 12px; padding: 6px 11px; }
    .slide .fc-strip .say::after { right: -7px; top: 14px; bottom: auto; border-width: 6px 0 6px 8px; border-color: transparent transparent transparent var(--surface); }
    #appShops { margin: 4px 0 18px; }
    #appShops h3 { margin: 0 2px 10px; font-size: 18px; font-weight: 800; }
    #appShops .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
    #appShops a { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 14px 4px 10px; border-radius: 16px; background: #fff;
      border: 1px solid #E3E8E0; color: #1B201C; text-decoration: none; font-weight: 700; font-size: 14px; word-break: keep-all; text-align: center; }
    #appShops a:active { background: #F1F4EF; }
    #appShops img { width: 48px; height: 48px; border-radius: 13px; object-fit: contain; background: #fff; box-shadow: 0 0 0 1px rgba(20, 30, 22, .08); }
    #appShops .note { margin: 8px 2px 0; font-size: 11px; color: #5B645E; }
    #appNav { position: fixed; left: 0; right: 0; bottom: 0; z-index: 900; display: grid; grid-template-columns: repeat(4, 1fr); height: 64px;
      background: #fff; border-top: 1px solid #E3E8E0; box-shadow: 0 -2px 12px rgba(20, 30, 22, .05); }
    #appNav button { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; border: 0; background: none; padding: 0;
      color: #5B645E; font: 600 11.5px "Noto Sans KR", system-ui, sans-serif; -webkit-tap-highlight-color: transparent; }
    #appNav button.on { color: #3B7A0A; } #appNav button.on svg { stroke-width: 2.3; }
    /* ── 12/3 폰 글자 키우기 (대시보드 · 시세보드는 그대로): 11 ~ 13px 이던 설명 · 보조 글자를 13 ~ 14px 로 ── */
    #appNav button { font-size: 12.5px; }
    /* 살피 예측률 */
    #score .score-tabs button, #score .score-num span, #score .score-num small, #score .score-group-head small { font-size: 14px; }
    /* 가격 비교 (참가격) */
    #mart .kca-wins a { font-size: 14px; } #mart .kca-card h3 small { font-size: 14px; } #mart .kca-col h4 small { font-size: 13px; }
    #mart .kca-card .legend { font-size: 12.5px; }
    /* 판매처 상세 */
    #chainPage .mart-filter button { font-size: 14px; } #chainPage .mart-all { font-size: 14px; }
    #martGrid .mart-item h3 .mart-spec { font-size: 14px; } #martGrid .kca-range small { font-size: 13.5px; }
    #chainPage .section-head .muted, #chainPage #martBasis { font-size: 14px; }
    /* 재료 상세 */
    #itemPage .item-sum small, #itemPage .item-sum span { font-size: 14px; }
    #itemPage .product .vendor, #itemPage .product .orig, #itemPage .product .per, #itemPage .product .salpi { font-size: 13.5px; }
    #itemPage .img .flag { font-size: 12.5px; }
    #itemPage .board-stat small, #itemPage .board-stat > span, #itemPage .board-legend, #itemPage .board-switch { font-size: 14px; }
    #itemPage .fc-hd small, #itemPage .fc-note, #itemPage .month-say, #itemPage .reason { font-size: 14px; }
    #itemPage .month-range small { font-size: 13px; } #itemPage .item-sum b { word-break: keep-all; }
    #itemPage .slide .legend span { font-size: 12.5px; }
    /* 나의 가게 */
    #receipt .rc-meta .rc-date { font-size: 12.5px; } #receipt .rc-meta b { font-size: 13px; } #receipt .rc-meta .rc-price { font-size: 12.5px; }
    #receipt .demo-fold summary, #receipt .rc-sort { font-size: 14px; } #receipt .demo-fold button span { font-size: 13.5px; }
    #sales th small, #sales .sales-status, #sales .sp-m-btn { font-size: 14px; }
    #store .demand-detail li, #store .dm-ing li, #store .dm-ing h4, #store .dm-why small { font-size: 14px; }
    #store .demand-legend, #store .demand-chip, #store .spark-usual em { font-size: 13px; }
    #store .order-name small, #store .order-foot, #store h4 small { font-size: 13.5px; }
    #store .order-all { font-size: 14px; }
    #costs .cost-stats dt, #costs .cost-verdict, #costs .cost-edit, #costs .cost-plan dl, #costs .cp-origin { font-size: 14px; }
    #costs .cp-what { font-size: 13px; word-break: keep-all; } #costs .muted.small { font-size: 13.5px; }
    /* 마이페이지 */
    #mypageBody small, #mypageBody .pf-edit, #mypageBody .my-plan-on em, #mypageBody .my-plan-link, #mypageBody .mc-be small { font-size: 14px; }
    /* 챗봇 */
    /* 최근 영수증 [전체 보기]: 한 줄에 3장 · 글자 크게 (밀어 보는 기본 줄은 5장 그대로) */
    #receiptList.all .rc-card { flex: 0 0 calc((100% - 12px) / 3); gap: 5px; }
    #receiptList.all .rc-meta .rc-date { font-size: 13px; } #receiptList.all .rc-meta b { font-size: 14px; } #receiptList.all .rc-meta .rc-price { font-size: 14px; }
    #receiptList.all .rc-mini { padding: 6px; } #receiptList.all .rc-mini b { font-size: 11px; } #receiptList.all .rc-mini small { font-size: 10px; }
    #receiptList.all .rc-strip .rc-mini i { font-size: 10.5px; } #receiptList.all .rc-mini em { font-size: 11px; }
    #receiptList.all .rc-add-tile b { font-size: 14px; } #receiptList.all .rc-add-tile .rc-add-icon svg { width: 34px; height: 28px; }
    .chat .quick button, .chat .quick-menu > summary { font-size: 14px; } .chat .msg .alert-more { font-size: 13.5px; }
    .chat .msg .alert-tag { font-size: 12.5px; }   /* 아래 안내 한 줄(chat-note)은 키우면 끝이 잘려 그대로 */ .chat .chat-head small, .chat div > small { font-size: 13.5px; }`;
  document.head.appendChild(css);
  const nav = document.createElement("nav");
  nav.id = "appNav";
  nav.setAttribute("aria-label", "살피 메뉴");
  nav.innerHTML = TABS.map(([k, label]) => `<button type="button" data-tab="${k}" aria-label="${label}">
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg><span>${label}</span></button>`).join("");
  document.body.appendChild(nav);

  // 식자재·마트 화면 맨 위: 식자재 바로가기 6곳 (주소는 웹 app.js 의 BUY_SHOPS · applyBuyLinks 를 그대로 씀 → 쿠팡 제휴 주소 · 안내 문구도 같음)
  const shops = () => {
    let box = document.getElementById("appShops");
    if (box || typeof BUY_SHOPS === "undefined") return;
    box = document.createElement("div");
    box.id = "appShops";
    box.innerHTML = `<h3>식자재 바로가기</h3><div class="grid">${BUY_SHOPS.map((s) => `<a href="${esc(buyUrl(s, "", ""))}" data-shop="${s.logo}" target="_blank" rel="noopener noreferrer">
      <img src="/static/img/shops/${s.logo}.png" alt="" width="48" height="48"><span>${esc(s.name)}</span></a>`).join("")}</div><p class="note" hidden></p>`;
    document.querySelector("#mart")?.prepend(box);
    if (typeof applyBuyLinks === "function") applyBuyLinks(box, "", "note");
  };
  // 카드를 누르면 그 카드 하나가 판매처별 가격까지 넣어 창으로 뜀 (X 버튼 · 바깥 누르기로 닫음). 최저가 바로가기는 그대로 링크로 열림
  const closeModal = () => document.getElementById("appModal")?.remove();
  const openModal = (card) => {
    closeModal();
    const name = card.querySelector("h3")?.innerHTML || "", price = ["mart-low", "kca-daegu:not(.none)", "kca-cheap"].map((c) => card.querySelector(`.${c}`)?.outerHTML || "").join("");
    const shop = card.querySelector(".mart-shop-row")?.outerHTML || "", rows = card.querySelector(".mart-chains ul")?.outerHTML || "";
    const m = document.createElement("div");
    m.id = "appModal";
    m.innerHTML = `<div class="box" role="dialog" aria-modal="true"><button type="button" class="x" aria-label="닫기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      <h3>${name}</h3>${price}${shop}${rows ? `<h4>판매처별 가격</h4>${rows}` : ""}</div>`;
    m.addEventListener("click", (e) => { if (e.target === m || e.target.closest(".x")) closeModal(); });
    document.body.appendChild(m);
  };
  document.addEventListener("click", (e) => {
    const card = e.target.closest("#martGrid .mart-item");
    if (card && !e.target.closest(".mart-shop")) openModal(card);
  });

  const home = () => location.pathname === "/" && !location.search;   // 첫 화면(시세 대시보드)에 있나
  const SCREENS = { buy: "app-mart", score: "app-score", chat: "app-chat" };
  const mark = () => {
    const cl = document.body.classList, on = Object.keys(SCREENS).find((k) => cl.contains(SCREENS[k])) || (home() ? "home" : "");
    nav.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.tab === on));
  };
  // 화면 바꾸기: 홈 · 식자재·마트 · 예측률 · 챗봇은 서로 다른 화면 (body 클래스로 보일 칸을 고름)
  const screen = (name) => {
    const cl = document.body.classList, chat = document.getElementById("chat");
    for (const k in SCREENS) cl.toggle(SCREENS[k], k === name);
    closeModal();
    if (name === "chat") {
      document.documentElement.style.setProperty("--appTop", `${document.querySelector(".topbar")?.offsetHeight || 88}px`);
      if (typeof openChat === "function") openChat();
      document.activeElement?.blur();   // 챗봇 화면에 들어갈 때 키보드가 바로 올라오지 않게
    } else if (chat?.classList.contains("open") && typeof closeChat === "function") closeChat();   // 대화는 그대로 두고 창만 닫음
    if (name === "buy") {
      shops();
      if (!document.getElementById("appMartHint")) document.getElementById("martFilter")?.insertAdjacentHTML("afterend", '<p id="appMartHint">카드를 누르면 판매처별 가격을 볼 수 있어요.</p>');
    }
    scrollTo({ top: 0 });
    // 보드가 숨겼던 동안 자동 넘김 번호만 올라가 위치가 어긋날 수 있어, 홈으로 오면 지금 장으로 바로 맞춤
    if (!(name in SCREENS) && typeof goSlide === "function") requestAnimationFrame(() => goSlide(cur, "instant"));
    mark();
  };
  // 홈이 아닌 화면(나의 가게 등)에서 누르면 첫 화면으로 갔다가(아래 시작 부분) 그 화면으로
  const act = {
    home: () => (home() ? screen("home") : location.assign("/")),
    buy: () => (home() ? screen("buy") : location.assign("/#mart")),
    score: () => (home() ? screen("score") : location.assign("/#score")),
    chat: () => (home() ? screen("chat") : location.assign("/#chat")),
  };
  nav.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-tab]");
    if (!b) return;
    if (document.getElementById("mypage")?.classList.contains("open") && typeof closeMypage === "function") closeMypage();   // 마이페이지가 열려 있어도 메뉴를 누르면 닫고 이동
    act[b.dataset.tab]();
  });
  // 아래 메뉴는 키보드를 열어도 · 닫아도 안 없어짐 (예전에 글자 입력 중 숨기며 'kb' 클래스를 썼는데, 키보드를 뒤로가기로 내리면 focusout 이 안 와 메뉴가 안 돌아왔음)
  // ‘전체 ○○ 시세’ 막대차트: 사람 이름이 좌우로 겹치는 것을 세로로 세워 쓴다 (차트가 그려진 뒤에 고침 — 웹 코드는 그대로)
  setInterval(() => {
    if (typeof Chart === "undefined") return;
    document.querySelectorAll('.slide[data-item=""] canvas').forEach((cv) => {
      const c = Chart.getChart(cv);
      if (!c || c.$flipped) return;
      // 막대를 90도 눕힘: 이름은 왼쪽에 쓱 나열, 0% 는 가운데 — 오른 것은 오른쪽 · 내린 것은 왼쪽. 품목이 많으면 그래프 안에서 위아래로 넘김
      const labels = [...c.data.labels], vals = [...c.data.datasets[0].data], colors = [...c.data.datasets[0].backgroundColor];
      const tip = c.options.plugins.tooltip.callbacks.label, click = c.options.onClick;
      c.destroy();
      const box = cv.closest(".chart-box"), wrap = document.createElement("div");
      wrap.style.cssText = `position:relative;height:${labels.length * 24 + 30}px`;
      wrap.appendChild(cv);
      box.appendChild(wrap);
      const lim = Math.max(10, Math.ceil((Math.max(...vals.map(Math.abs)) * 1.4) / 10) * 10);   // 막대 끝 숫자 자리를 남기고 10 단위로 떨어지게
      const nc = new Chart(cv.getContext("2d"), {
        type: "bar",
        data: { labels, datasets: [{ data: vals, backgroundColor: colors, borderRadius: 4, barThickness: 15 }] },
        options: {
          indexAxis: "y", maintainAspectRatio: false, onClick: click,
          plugins: { legend: { display: false }, tooltip: { callbacks: { label: tip } } },
          scales: {
            x: { min: -lim, max: lim, position: "top", grid: { color: (g) => (g.tick.value === 0 ? cssVar("--chart-ink") : cssVar("--chart-grid")) },
              ticks: { color: cssVar("--chart-tick"), font: { size: 11 }, stepSize: lim / 2, callback: (v) => `${v}%` } },
            y: { grid: { display: false }, ticks: { color: cssVar("--chart-ink"), font: { size: 12, weight: "700" }, autoSkip: false } },
          },
        },
        plugins: [{ id: "vals", afterDatasetsDraw(ch) {
          const { ctx } = ch;
          ch.getDatasetMeta(0).data.forEach((b, i) => {
            const v = vals[i];
            ctx.save();
            ctx.fillStyle = cssVar("--chart-ink"); ctx.font = "700 11px Noto Sans KR"; ctx.textBaseline = "middle"; ctx.textAlign = v >= 0 ? "left" : "right";
            ctx.fillText(`${v > 0 ? "+" : ""}${v.toFixed(1)}%`, b.x + (v >= 0 ? 4 : -4), b.y);
            ctx.restore();
          });
        } }],
      });
      nc.$flipped = true;
    });
  }, 80);
  // 판정 문구의 괄호 부분은 다음 줄로: '다음 주 평균이 조금 내릴 것 같아요 (큰 변화는 아니에요)' → 두 줄
  setInterval(() => {
    document.querySelectorAll(".fc-strip .verdict:not([data-sp])").forEach((v) => {
      v.dataset.sp = "1";
      v.innerHTML = v.innerHTML.replace(/\s+(\()/, "<br>$1");
    });
    // 설명줄도 괄호에서 줄바꿈: '다음 주 평균 약 770원/kg' / '(이번 주 평균보다 3.0%↑)' — 괄호 안이 중간에서 끊기지 않게
    document.querySelectorAll(".fc-strip .range:not([data-sp])").forEach((r) => {
      r.dataset.sp = "1";
      r.innerHTML = r.innerHTML.replace(/\s+(\(이번)/, "<br>$1");
      r.querySelectorAll("br").forEach((b) => { b.nextSibling?.nodeType === 3 && (b.nextSibling.textContent = b.nextSibling.textContent.replace(/^\s+/, "")); });
    });
  }, 150);
  // (보드 높이를 지금 장에 맞추는 일은 웹 app.js 의 fitSliderHeight 가 함 — 여기서 60ms 마다 다시 재면 화면이 버벅여 터치가 씨히던 것을 뛰었음)
  // 스플래시 사진 내리기: 메인 화면 · 챗봇이 다 그려진 뒤에 네이티브에 알림 (네이티브는 최소 1.3초는 보여 줌). 홈이 아닌 화면이면 바로. 최대 8초
  //  · 시세 카드가 있고, ‘전체 시세’ 막대가 눕혀 그려졌고  · 챗봇 대화가 채워졌고(인사 · 알림)  · 글꼴 · 이미지가 다 받아졌고
  //  · 챗봇 창을 화면 밖에서 한 번 열었다 닫아 처음 열 때 버벼지 않게 미리 그려 둔다 (입력칸 포커스 없이 클래스만 붙였다 떼기)
  let waited = 0, warm = 0;
  const mainReady = () => {
    const cv = document.querySelector('.slide[data-item=""] canvas');
    const chartOk = !cv || (typeof Chart !== "undefined" && Chart.getChart(cv)?.$flipped);
    return document.querySelector(".slide:not(.loading-card)") && chartOk && document.querySelector("#chatBody .msg")
      && [...document.querySelectorAll("#chat img, #fab img, .hero-board img")].every((i) => i.complete) && document.fonts?.status !== "loading";
  };
  const splashTimer = setInterval(() => {
    const giveUp = ++waited > 53;   // 150ms × 53 ≈ 8초
    if (home() && !giveUp && !mainReady()) return;
    const chat = document.getElementById("chat");
    const inChat = document.body.classList.contains("app-chat");   // 챗봇 화면으로 바로 들어온 경우는 이미 열려 있으니 미리 그리기 안 함
    if (home() && chat && !warm && !inChat) {
      warm = 1;
      chat.classList.add("open");
      requestAnimationFrame(() => requestAnimationFrame(() => { chat.classList.remove("open"); warm = 2; }));
    }
    if (home() && chat && !inChat && warm < 2 && !giveUp) return;
    clearInterval(splashTimer);
    window.SalpiNative?.splashDone();
  }, 150);
  addEventListener("hashchange", mark);
  const first = { "#mart": "buy", "#score": "score", "#chat": "chat" }[location.hash];   // 다른 화면에서 들어온 경우
  if (home() && first) screen(first);
  mark();
})();
