// 살피 시세 대시보드 화면 동작
const $ = (s) => document.querySelector(s);
// 인터넷이 끊기면 브라우저가 'Failed to fetch' 같은 영어 오류를 던짐 → 사장님 화면에 그대로 나오지 않게 한국어로 바꿔서 던짐
const rawFetch = window.fetch.bind(window);
window.fetch = (...args) => rawFetch(...args).catch((e) => {
  if (e?.name === "AbortError") throw e;
  throw Object.assign(new Error("인터넷 연결이 끊겼어요. 연결을 확인하고 다시 해 주세요."), { offline: true, cause: e });
});
const won =(v) => (v == null ? "-" : `${Math.round(v).toLocaleString("ko-KR")}원`);
const pct = (v) => (v == null ? "-" : `${v > 0 ? "+" : ""}${v.toFixed(1)}%`);
// 값 사이 구분: 가운뎃점 대신 얇은 세로선 (style.css .sep)
const SEP = `<span class="sep" aria-hidden="true"></span>`;
const arrowPct = (v) => (v == null ? "-" : `${Math.abs(v).toFixed(1)}%${v > 0 ? "↑" : v < 0 ? "↓" : ""}`);   // 예측 띠: 4.6%↑ · 2.0%↓
const cls = (v, band = 0) => (v == null ? "" : v > band ? "up" : v < -band ? "down" : "");
const mmdd = (d) => `${d.slice(5, 7)}.${d.slice(8, 10)}`;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// 서버 문구(오류 · 챗봇 답 · 예측 이유)의 가운뎃점 ' · ' → ', ' (화면 문구 규칙)
const noDot = (s) => String(s ?? "").replace(/\s*·\s*/g, ", ");
// 영수증에서 온 재료 이름 다듬기 (실제 영수증 줄 예): '*양송이버섯 팩(200g)(국산' → '양송이버섯 팩(200g)' · '엄선) 무말랭이' → '무말랭이'
// · '어묵200G*2' → '어묵200G×2' (숫자 앞 별표는 개수). 다 지워지면 원래 이름
const cleanName = (s) => String(s ?? "").replace(/^\*+|\*+$/g, "").replace(/\*(?=\d)/g, "×").replace(/\*/g, "")
  .replace(/\([^)]*$/, "").replace(/^[^()]*\)\s*/, "").trim() || String(s ?? "");
// 목록 전체를 다듬되, 다듬은 이름이 다른 재료와 겹치면 다듬은 쪽에 '(영수증)'을 붙여 구분 ('*양파(국산' → '양파 (영수증)', 기본 '양파'는 그대로)
function cleanNames(list, key) {
  const flat = (t) => t.replace(/\s/g, ""), clean = list.map((i) => cleanName(i[key])), n = {};
  clean.forEach((c) => { n[flat(c)] = (n[flat(c)] || 0) + 1; });
  list.forEach((i, k) => { i[key] = n[flat(clean[k])] > 1 && clean[k] !== i[key] ? `${clean[k]} (영수증)` : clean[k]; });
  return list;
}

// 사러 가기: 판매처 고르기 창. 살피는 팔지 않고 연결만 함 (재료 페이지에서 열면 그 재료 검색 결과로, 첫 화면에서 열면 각 사이트 첫 화면으로)
// 쿠팡 파트너스 제휴 주소는 서버(price/seller_links.py)가 바꿔 줌 — 키는 .env COUPANG_ACCESS_KEY · COUPANG_SECRET_KEY
// 로고는 각 사이트가 공개한 사이트 아이콘(img/shops/)을 그대로 씀 (모양 · 색 바꾸지 않음)
const BUY_SHOPS = [
  { name: "식봄",          logo: "foodspring", home: "https://www.foodspring.co.kr", search: (q) => `https://www.foodspring.co.kr/search/all?key=${q}` },
  { name: "쿠팡",          logo: "coupang",    home: "https://www.coupang.com",      search: (q) => `https://www.coupang.com/np/search?q=${q}` },
  { name: "농협몰",        logo: "nonghyup",   home: "https://www.nonghyupmall.com", search: (q) => `https://www.nonghyupmall.com/BC1F010M/srchTotalList.nh?searchTerm_main=${q}&CHAN_C=1101&chanC=1101` },
  { name: "이마트몰",      logo: "emart",      home: "https://emart.ssg.com",        search: (q) => `https://emart.ssg.com/search.ssg?query=${q}` },
  { name: "롯데마트 제타", logo: "zetta",      home: "https://lottemartzetta.com",   search: (q) => `https://lottemartzetta.com/products/search?q=${q}` },
  { name: "배민상회",      logo: "baemin",     home: "https://mart.baemin.com",      search: (q) => `https://mart.baemin.com/search/result?w=${q}` },
];
// 식봄은 서버가 준 검색 주소(foodspring_url)가 있으면 그것을 씀
const buyUrl = (s, item, foodspringUrl) => {
  if (!item) return s.home;
  if (s.logo === "foodspring" && foodspringUrl) return foodspringUrl;
  return s.search(encodeURIComponent(item));
};
function openBuyPicker(item, foodspringUrl) {
  document.querySelector(".buy-pick")?.remove();
  const box = document.createElement("div");
  box.className = "buy-pick";
  box.innerHTML = `<div class="buy-pick-card" role="dialog" aria-modal="true" aria-label="구매할 곳 고르기">
    <h3>${item ? `${esc(item)}, 어디서 살까요?` : "어디서 살까요?"}</h3>
    <div class="buy-pick-list">${BUY_SHOPS.map((s) => `<a href="${esc(buyUrl(s, item, foodspringUrl))}" data-shop="${s.logo}" target="_blank" rel="noopener noreferrer">
      <span class="buy-pick-logo"><img src="/static/img/shops/${s.logo}.png" alt="" width="44" height="44" loading="lazy"></span>
      <b>${esc(s.name)}</b></a>`).join("")}</div>
    <p class="buy-pick-note buy-pick-ad" hidden></p>
    <button type="button" class="buy-pick-close">닫기</button></div>`;
  const close = () => { box.remove(); document.removeEventListener("keydown", onKey); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  box.addEventListener("click", (e) => { if (e.target === box || e.target.closest(".buy-pick-close") || e.target.closest("a")) close(); });
  document.addEventListener("keydown", onKey);
  document.body.appendChild(box);
  box.querySelector("a").focus();
  applyBuyLinks(box, item, "buy-pick-ad");
}
// 판매처 주소는 서버(/api/buy-links)가 정함: 쿠팡 파트너스 키가 있으면 제휴 주소 + 대가성 안내 문구, 없으면 안내를 숨김
// 창은 위 기본 주소로 바로 열고, 서버 답이 오면 주소만 바꿈 (재료마다 한 번만 물어봄)
const buyLinkCache = {};
async function applyBuyLinks(box, item, adClass) {
  try {
    const key = item || "";
    const d = buyLinkCache[key] ||= await getJSON(`/api/buy-links?item=${encodeURIComponent(key)}`);
    for (const s of d.shops || []) {
      const a = box.querySelector(`a[data-shop="${s.logo}"]`);
      if (a) { a.href = s.url; if (s.affiliate) a.rel = "noopener noreferrer sponsored"; }
    }
    const note = box.querySelector(`.${adClass}`);
    if (note) { note.textContent = d.ad_note || ""; note.hidden = !d.ad_note; }
  } catch (e) { delete buyLinkCache[item || ""]; }
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-buy]");
  if (b) openBuyPicker(b.dataset.buy, b.dataset.fs);
});

let overview = [];          // 재료별 시세 · 날짜별 기록 · 예측 (/api/overview 한 번으로 받음)
let boardTab = "야채";      // 시세 대시보드 탭: 농산물 야채 · 농산물 과일(북부도매시장 경락가) · 수산물 · 육류
// 야채 · 과일은 /api/overview 한 번으로 받고 kind 로 나눔. 제철이 아니라 4주 동안 거래가 8일 안 되는 과일은 숨김
const PRODUCE = (t) => t === "야채" || t === "과일";
const kindOf = (r) => r.kind || "야채";
// 시세보드 재료 설정 (마이페이지 › 시세보드 설정): 분류(야채 · 과일 · 수산물 · 육류)마다 보고 싶은 재료만 고름. 안 고른 분류 · 고른 게 하나도 없는 분류는 전부 보임 (이 기기에 기억)
const BOARD_PICK_KEY = "salpi_board_items";
const boardPick = () => { try { return JSON.parse(localStorage.getItem(BOARD_PICK_KEY) || "{}") || {}; } catch (e) { return {}; } };
// 로그아웃 상태에서는 고른 재료와 상관없이 전부 보여 줌 (고른 재료는 이 기기에 남아 있어 로그인하면 다시 적용)
const pickRows = (kind, rows) => { const p = SIGNED_IN ? boardPick()[kind] : null; const got = p?.length ? rows.filter((r) => p.includes(r.item)) : rows; return got.length ? got : rows; };
const produceRows = (kind = boardTab) => pickRows(kind, overview.filter((r) => kindOf(r) === kind && r.wholesale_kg && (r.history || []).length >= 8));
let vegBasis = "";          // 농산물 탭의 기준 문구 (다른 탭에 갔다 돌아올 때 되돌림)
const charts = {};          // 슬라이드별 차트 (보이는 슬라이드만 그림)
const ITEM = new URLSearchParams(location.search).get("item");   // 재료 전용 페이지(/?item=토마토)의 재료 이름
if (ITEM) {
  document.body.classList.add("item-view");
  $("#itemPage").hidden = false;
}
// 판매처 상세 페이지(/?chain=농협하나로마트): 참가격에서 그 판매처가 가장 싼 재료 카드만 (12/2)
const CHAIN = !ITEM && new URLSearchParams(location.search).get("chain");
if (CHAIN) {
  document.body.classList.add("chain-view");
  $("#chainPage").hidden = false;
  document.title = `${CHAIN} 최저가 재료 - 살피`;
}
// 로그인 상태: 서버(/api/auth/*, Supabase 로그인)가 준 로그인 표를 이 브라우저에 보관 → 서버에 'Authorization: Bearer' 로 보냄
// '로그인 유지'를 켜면 브라우저를 닫아도 유지(localStorage), 끄면 창을 닫으면 풀림(sessionStorage). 비밀번호는 보관하지 않음
const LOGIN_KEY = "salpi_login";
function readLogin() {
  try { return JSON.parse(localStorage.getItem(LOGIN_KEY) || sessionStorage.getItem(LOGIN_KEY) || "null"); } catch (e) { return null; }
}
function saveLogin(user, keep) {
  try {
    (keep ? localStorage : sessionStorage).setItem(LOGIN_KEY, JSON.stringify(user));
    return true;
  } catch (e) { return false; }
}
function clearLogin() {
  try { localStorage.removeItem(LOGIN_KEY); sessionStorage.removeItem(LOGIN_KEY); } catch (e) {}
}
// 서버 답 → 이 브라우저에 보관할 것 (로그인 표 + 사장님 · 가게 이름)
const sessionToLogin = (s) => ({ id: s.user.login_id || s.user.name, provider: s.user.provider, name: s.user.name, store: s.user.store_name, store_id: s.user.store_id,
  profile: s.user, access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at, at: Date.now() });
async function authCall(url, { method = "POST", body, token } = {}) {
  const mine = token && token === readLogin()?.access_token;   // 저장해 둔 로그인 표 (로그인 · 가입 중 표가 아님)
  if (mine) token = await freshToken();   // 만료 직전이면 새로 받아서
  const go = () => fetch(url, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  let r = await go();
  if (r.status === 401 && mine && (token = await renewOrRelogin(token))) r = await go();
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(noDot(data.detail) || "잠시 뒤 다시 해 주세요."), { status: r.status });
  return data;
}
// 로그인 표(약 1시간)가 1분 안에 끝나면 새로 받아 돌려줌. 예전엔 페이지를 열 때만 새로 받아, 앱을 오래 켜 둔 채
// 영수증을 올리면 '로그인이 끝났어요'로 막혔음 (12/2). 동시에 여러 요청이 와도 새로 받기는 한 번만
let refreshing = null;
async function freshToken(force = false) {
  const u = readLogin();
  if (!u?.access_token || !u.refresh_token || (!force && (u.expires_at || 0) * 1000 - Date.now() > 60000)) return u?.access_token || null;
  refreshing ??= (async () => {
    try {
      const keep = (() => { try { return !!localStorage.getItem(LOGIN_KEY); } catch (e) { return false; } })();
      saveLogin(sessionToLogin(await authCall("/api/auth/refresh", { body: { refresh_token: u.refresh_token } })), keep);
    } catch (e) { /* 못 받으면 원래 표로 보냄 → 서버가 '다시 로그인' 안내 */ }
    finally { refreshing = null; }
  })();
  await refreshing;
  return readLogin()?.access_token || null;
}
// 서버가 로그인 표를 거절(401)함: 한 번 새로 받아 보고 → 새 표를 돌려줌. 새로 받지도 못하면(다른 곳에서 로그인이 끊김)
// 로그인된 척 남지 않게 로그인 화면으로 보냄
async function renewOrRelogin(oldToken) {
  const t = await freshToken(true);
  if (t && t !== oldToken) return t;
  clearLogin();
  location.replace(LOGIN_URL);
  return null;
}
// 로그아웃: 서버에서 로그인 표를 무효로 하고 · 이 브라우저 기억을 지우고 첫 화면으로 (나의 가게처럼 로그인이 필요한 페이지에 남지 않게)
function logout() {
  const u = readLogin();
  if (u?.access_token) fetch("/api/auth/logout", { method: "POST", headers: { Authorization: `Bearer ${u.access_token}` }, keepalive: true }).catch(() => {});
  // 가게 비용(임대료, 인건비 등)이 로그아웃 뒤에도 이 기기에 남지 않게. 서버에 못 올린 값이 있을 때만 남겨 둠 (다음 로그인 때 올림)
  try { if (!load(COST_DIRTY_KEY(), false)) localStorage.removeItem(COST_KEY()); } catch (e) {}
  clearLogin();
  location.replace("/");
}
// 탈퇴 뒤 첫 화면에서 한 번만 인사
const BYE_KEY = "salpi_bye";
try {
  if (sessionStorage.getItem(BYE_KEY)) {
    sessionStorage.removeItem(BYE_KEY);
    const t = document.createElement("div");
    t.className = "bye-toast";
    t.setAttribute("role", "status");
    t.textContent = "탈퇴했어요. 그동안 이용해 주셔서 감사해요";
    document.body.append(t);
    setTimeout(() => t.remove(), 4000);
  }
} catch (e) {}
const SIGNED_IN = !!readLogin();
// 카카오톡 연결에서 돌아옴 (/api/kakao/callback → /?page=store&kakao=ok | kakao_err=이유): 결과를 기억하고 주소는 깨끗이
(() => {
  const q = new URLSearchParams(location.search);
  if (!q.has("kakao") && !q.has("kakao_err")) return;
  if (q.get("page") === "signup") return;   // 카카오 첫 가입 화면(?page=signup&kakao=1)의 kakao=1 은 지우지 않음
  try {
    if (q.get("kakao") === "ok") sessionStorage.setItem("salpi_kakao_ok", "1");
    if (q.get("kakao_err")) sessionStorage.setItem("salpi_kakao_err", q.get("kakao_err"));
    sessionStorage.setItem("salpi_kakao_show", "1");
  } catch (e) {}
  q.delete("kakao"); q.delete("kakao_err");
  window.history.replaceState(null, "",`${location.pathname}${q.toString() ? `?${q}` : ""}${location.hash}`);
})();
const PAGE = new URLSearchParams(location.search).get("page");
// 로그인 뒤 돌아갈 곳: 우리 사이트 안 주소(/ 로 시작)만 받음
const safeNext = (u) => (u && u.startsWith("/") && !u.startsWith("//") ? u : "/");
const LOGIN_NEXT = safeNext(new URLSearchParams(location.search).get("next"));
const LOGIN_URL = `/?page=login&next=${encodeURIComponent(location.pathname + location.search + location.hash)}`;   // 로그인 뒤 지금 페이지로 돌아옴
const goLogin = () => location.assign(LOGIN_URL);
// 로그인 안 하고 나의 가게로 바로 들어오면 로그인 페이지로, 이미 로그인했는데 로그인 · 회원가입 페이지면 원래 가려던 곳으로
const AUTH_PAGE = !ITEM && (PAGE === "login" || PAGE === "signup");
if (!ITEM && PAGE === "store" && !SIGNED_IN) location.replace(LOGIN_URL);
if (AUTH_PAGE && SIGNED_IN) location.replace(LOGIN_NEXT);
const LOGIN_VIEW = AUTH_PAGE && !SIGNED_IN && PAGE === "login";
const SIGNUP_VIEW = AUTH_PAGE && !SIGNED_IN && PAGE === "signup";
const AUTH_VIEW = LOGIN_VIEW || SIGNUP_VIEW;   // 무늬 바탕 카드 페이지 (첫 화면 칸들은 숨김)
if (AUTH_VIEW) {
  document.body.classList.add("auth-view", LOGIN_VIEW ? "login-view" : "signup-view");
  document.title = `${LOGIN_VIEW ? "로그인" : "회원가입"} - 살피`;
}
// 나의 가게 페이지(/?page=store): 내일 준비 · 메뉴별 원가율 · 영수증 분석은 사장님 로그인 시에만
// 전통시장 상인(12/3)은 같은 주소에서 '나의 점포'만 (음식점 칸 · 자료 불러오기는 안 함)
const MARKET_VIEW = !ITEM && SIGNED_IN && PAGE === "store" && readLogin()?.profile?.kind === "market";
const STORE_VIEW = !ITEM && SIGNED_IN && PAGE === "store" && !MARKET_VIEW;
if (STORE_VIEW || MARKET_VIEW) document.body.classList.add("store-view");
// 위쪽 버튼: 로그인 전에는 [로그인]만, 로그인 후에는 나의 가게 · 알림 · 마이페이지
$("#storeBtn").hidden = $("#bellBtn").hidden = $("#meBtn").hidden = !SIGNED_IN;
$("#loginBtn").hidden = SIGNED_IN || AUTH_VIEW;
$("#loginBtn").href = LOGIN_URL;

// 페이지를 열 때 로그인 표 확인: 서버 연결 전 임시 로그인이면 다시 로그인, 곧 끝나는 표는 새로 받음 (못 받으면 로그아웃)
// getJSON · sendJSON 은 이게 끝난 뒤 보냄 (끝난 표로 내 가게 자료를 부르지 않게)
const LOGIN_READY = (async () => {
  const u = readLogin();
  if (!u) return;
  const relogin = () => { clearLogin(); location.replace(PAGE === "store" ? LOGIN_URL : location.href); };
  if (!u.refresh_token) return relogin();
  if ((u.expires_at || 0) * 1000 - Date.now() > 60000) return;
  try {
    const keep = (() => { try { return !!localStorage.getItem(LOGIN_KEY); } catch (e) { return false; } })();
    saveLogin(sessionToLogin(await authCall("/api/auth/refresh", { body: { refresh_token: u.refresh_token } })), keep);
  } catch (e) { relogin(); }
})();

// 카카오에서 돌아옴 (/?page=oauth#access_token=...): 가게가 있으면 바로 로그인, 처음이면 가게 정보만 받는 가입 화면으로
const OAUTH_KEY = "salpi_oauth";   // 가게 정보를 받기 전까지 카카오 로그인 표를 잠깐 보관 (이 창에서만)
const kakaoWeb = () => location.assign(`/api/auth/kakao?next=${encodeURIComponent(LOGIN_NEXT)}`);
// 안드로이드 앱(카카오 SDK 를 넣은 12/1 뒤 앱): 카카오톡 앱이 열려 바로 로그인 — 앱 안 화면에서 웹 로그인을 열면 아이디 · 비밀번호를 물어서
// 예전 앱 · 웹 브라우저에는 SalpiNative.kakaoLogin 이 없어 지금처럼 웹 로그인으로 감
const kakaoStart = () => (window.SalpiNative?.kakaoLogin ? window.SalpiNative.kakaoLogin() : kakaoWeb());
// 앱이 카카오 로그인을 마치고 부름: 카카오 표 → 서버가 살피 로그인 표로 바꿈 → 웹 로그인과 같은 길(/?page=oauth#표)로 마무리
window.salpiKakaoDone = async (idToken, accessToken, err) => {
  const next = encodeURIComponent(LOGIN_NEXT);
  if (err === "cancel") return;          // 사장님이 취소
  if (err === "web") return kakaoWeb();   // 앱에 카카오 키가 없음 → 웹 로그인으로
  document.querySelectorAll("#loginKakao, #suKakao").forEach((b) => { b.disabled = true; b.textContent = "로그인하는 중이에요…"; });   // 서버 답을 기다리는 동안 멈춘 것처럼 보이지 않게
  try {
    if (err) throw new Error(err);
    // 서버 답에 사장님 · 가게 정보(user)까지 들어 있어 내 정보를 한 번 더 묻지 않음 → 중간 화면 없이 바로 메인으로
    const r = await authCall("/api/auth/kakao/native", { body: { id_token: idToken, access_token: accessToken } });
    kakaoSignedIn({ ...r, expires_at: Number(r.expires_at) || Math.floor(Date.now() / 1000) + 3600 });
  } catch (e) { location.replace(`/?page=login&next=${next}&err=${encodeURIComponent(e.message)}`); }
};
// 이미 로그인한 사장님이 마이페이지 '카카오로 연결'(카카오톡 메시지 동의)로 돌아올 때도 여기를 지나야 카카오 표가 저장됨 (11/18 고침)
if (!ITEM && PAGE === "oauth") (async () => {
  const h = new URLSearchParams(location.hash.slice(1));
  const fail = (m) => location.replace(`/?page=login&next=${encodeURIComponent(LOGIN_NEXT)}&err=${encodeURIComponent(m)}`);
  if (!h.get("access_token")) return fail(h.get("error_description") || "카카오 로그인을 하지 못했어요. 다시 해 주세요.");
  const s = { access_token: h.get("access_token"), refresh_token: h.get("refresh_token"),
    expires_at: Number(h.get("expires_at")) || Math.floor(Date.now() / 1000) + Number(h.get("expires_in") || 3600) };
  try { s.user = await authCall("/api/auth/me", { method: "GET", token: s.access_token }); } catch (e) { return fail(e.message); }
  // 카카오톡 시세 알림용 카카오 표 저장 ('카카오톡 메시지 전송'에 동의했을 때만 옴, 실패해도 로그인은 그대로)
  let linkErr = "";
  if (h.get("provider_refresh_token")) {
    try { await authCall("/api/kakao/connect", { token: s.access_token, body: { provider_token: h.get("provider_token") || "", provider_refresh_token: h.get("provider_refresh_token") } }); }
    catch (e) { linkErr = e.message; }
  } else linkErr = "카카오가 메시지 권한 표를 보내 주지 않았어요 ('카카오톡 메시지 전송' 동의를 확인해 주세요)";
  try { if (sessionStorage.getItem("salpi_kakao_link")) { sessionStorage.removeItem("salpi_kakao_link"); if (linkErr) sessionStorage.setItem("salpi_kakao_err", linkErr); } } catch (e) {}
  kakaoSignedIn(s);
})();
// 카카오 로그인 마무리 (웹 · 앱 같이): 가게가 있으면 로그인, 처음이면 가게 정보만 받는 가입 화면으로
function kakaoSignedIn(s) {
  if (s.user.store_id) { saveLogin(sessionToLogin(s), true); return location.replace(LOGIN_NEXT); }
  try { sessionStorage.setItem(OAUTH_KEY, JSON.stringify(s)); } catch (e) {}
  location.replace(`/?page=signup&kakao=1&next=${encodeURIComponent(LOGIN_NEXT)}`);
}

// 로그인 · 회원가입 카드에서 같이 쓰는 것: 안내 한 줄, 비밀번호 보기 눈 버튼, 아직 연결 전인 버튼(data-soon)
function authMsg(box) {
  return (text, kind) => { box.textContent = text; box.hidden = !text; box.classList.toggle("info", kind === "info"); };   // kind 'info' = 회색 안내
}
function eyeToggle(btn, input) {
  btn.onclick = () => {
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    btn.setAttribute("aria-pressed", String(show));
    btn.setAttribute("aria-label", show ? "비밀번호 숨기기" : "비밀번호 보기");
  };
}
function soonButtons(form, msg) {
  form.addEventListener("click", (e) => {
    const s = e.target.closest("[data-soon]");
    if (!s) return;
    e.preventDefault();
    msg(`${s.dataset.soon} 기능은 준비 중이에요.`, "info");   // '아이디 찾기은(는)'처럼 어색한 조사가 붙지 않게
  });
}
// 로그인 ↔ 회원가입을 오가도 원래 가려던 곳(next)은 그대로
const authLink = (page) => `/?page=${page}&next=${encodeURIComponent(LOGIN_NEXT)}`;

// 로그인 페이지
if (LOGIN_VIEW) {
  const msg = authMsg($("#loginMsg"));
  eyeToggle($("#loginEye"), $("#loginPw"));
  soonButtons($("#loginForm"), msg);   // 간편 로그인 · 아이디 찾기 · 비밀번호 찾기는 아직 연결 전
  $("#loginToSignup").href = authLink("signup");
  $("#loginKakao").onclick = kakaoStart;
  const loginErr = new URLSearchParams(location.search).get("err");   // 카카오 로그인 실패하고 돌아온 경우
  if (loginErr) msg(loginErr);
  $("#loginForm").onsubmit = async (e) => {
    e.preventDefault();
    const id = $("#loginId").value.trim(), pw = $("#loginPw").value;
    if (!id) { msg("아이디 또는 휴대폰 번호를 입력해 주세요."); $("#loginId").focus(); return; }
    if (!pw) { msg("비밀번호를 입력해 주세요."); $("#loginPw").focus(); return; }
    const btn = e.submitter || $("#loginForm button[type=submit]");
    if (btn) btn.disabled = true;
    try {
      const s = await authCall("/api/auth/login", { body: { id, password: pw } });   // 아이디 또는 휴대폰 번호
      if (!saveLogin(sessionToLogin(s), $("#loginKeep").checked)) { msg("이 브라우저에서는 로그인 상태를 기억할 수 없어요."); return; }
      location.replace(LOGIN_NEXT);
    } catch (err) {
      msg(err.message);
    } finally {
      if (btn) btn.disabled = false;
    }
  };
  if (!IS_PHONE()) $("#loginId").focus();   // 폰은 들어오자마자 키보드가 올라오지 않게 — 입력칸을 눌러야 열림 (카카오 버튼이 가려지지 않게)
}

// 회원가입 페이지
if (SIGNUP_VIEW) {
  const msg = authMsg($("#signupMsg"));
  const fail = (text, el) => { msg(text); el?.focus(); };
  eyeToggle($("#suEye"), $("#suPw"));
  soonButtons($("#signupForm"), msg);   // 아직 연결 전인 버튼은 '준비 중' 안내
  $("#signupToLogin").href = authLink("login");
  $("#suKakao").onclick = kakaoStart;
  // 카카오로 처음 온 사장님: 이름 · 가게 · 약관만 받음 (휴대폰 · 아이디 · 비밀번호는 카카오가 대신)
  const pending = (() => { try { return JSON.parse(sessionStorage.getItem(OAUTH_KEY) || "null"); } catch (e) { return null; } })();
  const KAKAO_MODE = new URLSearchParams(location.search).get("kakao") === "1" && !!pending?.access_token;
  if (KAKAO_MODE) {
    $("#signupForm").classList.add("kakao-mode");
    $("#signupForm h1").textContent = "가게 정보";
    $("#suKakaoNote").hidden = false;
    $("#suName").value = pending.user?.name || "";
  }

  // 휴대폰 인증: 번호를 바꾸면 인증을 다시 받아야 함
  let verified = false, left = 0, tick = null;
  const phoneDigits = () => $("#suPhone").value.replace(/\D/g, "");
  const resetCode = () => {
    verified = false;
    clearInterval(tick);
    $("#suCodeBox").hidden = true;
    $("#suSend").textContent = "인증번호 받기";
  };
  $("#suPhone").oninput = () => {
    const d = phoneDigits().slice(0, 11);   // 숫자만 넣어도 010-1234-5678 모양으로
    $("#suPhone").value = d.length > 7 ? `${d.slice(0, 3)}-${d.slice(3, d.length - 4)}-${d.slice(-4)}` : d.length > 3 ? `${d.slice(0, 3)}-${d.slice(3)}` : d;
    resetCode();
  };
  const showTimer = () => { $("#suTimer").textContent = `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`; };
  $("#suSend").onclick = () => {
    if (!/^01\d{8,9}$/.test(phoneDigits())) return fail("휴대폰 번호를 확인해 주세요.", $("#suPhone"));
    msg("");
    resetCode();
    $("#suCodeBox").hidden = false;
    $("#suCodeOk").hidden = true;
    $("#suCode").value = "";
    $("#suCode").disabled = $("#suVerify").disabled = false;
    $("#suSend").textContent = "다시 받기";
    left = 180;
    showTimer();
    tick = setInterval(() => { left = Math.max(0, left - 1); showTimer(); if (!left) clearInterval(tick); }, 1000);
    $("#suCode").focus();
  };
  $("#suVerify").onclick = () => {
    if (!left) return fail("인증 시간이 지났어요. 인증번호를 다시 받아 주세요.");
    if (!/^\d{6}$/.test($("#suCode").value)) return fail("인증번호 6자리를 입력해 주세요.", $("#suCode"));
    // 임시: 문자 보내기가 아직 연결 전이라 6자리를 넣으면 인증된 것으로 봄
    verified = true;
    clearInterval(tick);
    msg("");
    $("#suCodeOk").hidden = false;
    $("#suCode").disabled = $("#suVerify").disabled = true;
  };

  // 비밀번호 확인: 두 칸이 같은지 바로 알려 줌
  const pwHint = () => {
    const a = $("#suPw").value, b = $("#suPw2").value, h = $("#suPwHint");
    h.hidden = !b;
    h.textContent = a === b ? "비밀번호가 같아요" : "비밀번호가 달라요";
    h.classList.toggle("ok", a === b);
  };
  $("#suPw").oninput = $("#suPw2").oninput = pwHint;

  // 아이디: 틀리면 아래 오류 상자 대신 칸 자체를 빨갛게 (이름표의 '영문, 숫자 4자 이상'도 빨갛게)
  // 영문 · 숫자가 아닌 글자는 치는 즉시, 4자보다 짧은 건 칸을 벗어날 때 (치는 중 1 ~ 3자에 빨개지지 않게)
  const idOk = (v) => /^[A-Za-z0-9_]{4,}$/.test(v);
  const idMark = (bad) => {
    $("#suId").classList.toggle("bad", bad);
    $("#suId").setAttribute("aria-invalid", bad);
    $('label[for="suId"]').classList.toggle("bad", bad);
  };
  $("#suId").oninput = () => { const v = $("#suId").value.trim(); idMark(/[^A-Za-z0-9_]/.test(v) || ($("#suId").classList.contains("bad") && !idOk(v))); };
  $("#suId").onblur = () => { const v = $("#suId").value.trim(); idMark(!!v && !idOk(v)); };

  // 약관: 전체 동의 ↔ 각 항목
  const terms = [...document.querySelectorAll(".su-term")];
  $("#suAll").onchange = () => terms.forEach((t) => { t.checked = $("#suAll").checked; });
  terms.forEach((t) => { t.onchange = () => { $("#suAll").checked = terms.every((x) => x.checked); }; });

  // 가입 종류 (12/3): 음식점 사장님 · 전통시장 상인. 상인은 '점포' 이름 + 구 · 군에 있는 시장을 고름 (목록에 없으면 직접)
  const kindQ = new URLSearchParams(location.search).get("kind");   // 첫 화면 '상인으로 가입하고 홍보하기'는 kind=market 으로 와서 고르기를 건너뜀
  let kind = kindQ === "market" ? "market" : "restaurant";
  let markets = {};
  fetch("/api/market/list").then((r) => r.json()).then((m) => { markets = m; fillMarkets(); }).catch(() => {});
  const ETC = "목록에 없어요 (직접 쓰기)";
  function fillMarkets() {
    const list = markets[$("#suGu").value] || [];
    $("#suMarket").innerHTML = $("#suGu").value
      ? `<option value="">시장 선택</option>${[...list, ETC].map((m) => `<option>${esc(m)}</option>`).join("")}`
      : `<option value="">구, 군을 먼저 골라 주세요</option>`;
    $("#suMarketEtc").hidden = true;
  }
  $("#suGu").addEventListener("change", fillMarkets);
  $("#suMarket").onchange = () => { $("#suMarketEtc").hidden = $("#suMarket").value !== ETC; if (!$("#suMarketEtc").hidden) $("#suMarketEtc").focus(); };
  const setKind = (k) => {
    kind = k;
    const m = k === "market";
    $("#signupForm").classList.remove("picking");
    $("#suPicked span").textContent = m ? "도소매 시장 상인 (홍보용)" : "외식업 식당 사장님";
    $("#suMarketBox").hidden = !m;
    $("#suStoreSec").textContent = m ? "점포 정보" : "가게 정보";
    $('label[for="suStore"]').textContent = m ? "점포 이름" : "가게 이름";
    $("#suStore").placeholder = m ? "예: 칠성상회" : "예: 서문골 손칼국수";
    $('label[for="suGu"]').textContent = m ? "시장 위치" : "가게 위치";
  };
  $("#suKind").onclick = (e) => { const b = e.target.closest("[data-kind]"); if (b) { setKind(b.dataset.kind); $("#suName").focus(); } };
  $("#suRepick").onclick = () => { $("#signupForm").classList.add("picking"); window.scrollTo(0, 0); };
  if (kindQ === "market" || kindQ === "restaurant") setKind(kind);
  const marketName = () => ($("#suMarket").value === ETC ? $("#suMarketEtc").value.trim() : $("#suMarket").value);

  $("#signupForm").onsubmit = async (e) => {
    e.preventDefault();
    const name = $("#suName").value.trim(), id = $("#suId").value.trim(), pw = $("#suPw").value, store = $("#suStore").value.trim();
    const gu = $("#suGu").value;   // 대구 구 · 군만 받음 (살피는 대구 시세 서비스)
    const what = kind === "market" ? "점포" : "가게", market = kind === "market" ? marketName() : "";
    const marketMissing = () => kind === "market" && !market;
    if (!name) return fail("이름을 입력해 주세요.", $("#suName"));
    if (KAKAO_MODE) {
      if (!store) return fail(`${what} 이름을 입력해 주세요.`, $("#suStore"));
      if (!gu) return fail(`${what}가 있는 구나 군을 골라 주세요.`, $("#suGu"));
      if (marketMissing()) return fail("점포가 있는 시장을 골라 주세요.", $("#suMarket"));
      if (terms.some((t) => t.dataset.required !== undefined && !t.checked)) return fail("필수 약관에 동의해 주세요.");
      try {
        const r = await authCall("/api/auth/store", { token: pending.access_token, body: { name, store, district: gu, kind, market,
          alarm: $("#suAlarm").checked, terms_ok: true } });
        if (!saveLogin(sessionToLogin({ ...pending, user: r.user }), true)) return fail("이 브라우저에서는 로그인 상태를 기억할 수 없어요.");
        try { sessionStorage.removeItem(OAUTH_KEY); if (kind === "market") sessionStorage.setItem("salpi_stall_where", "1"); } catch (err) {}
        location.replace(LOGIN_NEXT);
      } catch (err) { fail(err.message); }
      return;
    }
    if (!verified) return fail("휴대폰 번호를 인증해 주세요.", $("#suPhone"));
    if (!idOk(id)) { idMark(true); return $("#suId").focus(); }   // 칸이 빨개지는 것으로 알림 (아래 오류 상자 없이)
    if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return fail("비밀번호는 영문과 숫자를 섞어 8자 이상으로 정해 주세요.", $("#suPw"));
    if (pw !== $("#suPw2").value) return fail("비밀번호가 서로 달라요.", $("#suPw2"));
    if (!store) return fail(`${what} 이름을 입력해 주세요.`, $("#suStore"));
    if (!gu) return fail(`${what}가 있는 구나 군을 골라 주세요.`, $("#suGu"));
    if (marketMissing()) return fail("점포가 있는 시장을 골라 주세요.", $("#suMarket"));
    if (terms.some((t) => t.dataset.required !== undefined && !t.checked)) return fail("필수 약관에 동의해 주세요.");
    const btn = e.submitter || $("#signupForm button[type=submit]");
    if (btn) btn.disabled = true;
    try {
      const s = await authCall("/api/auth/signup", { body: { name, phone: phoneDigits(), login_id: id, password: pw, store, district: gu, kind, market,
        alarm: $("#suAlarm").checked, terms_ok: true } });
      if (!saveLogin(sessionToLogin(s), true)) return fail("이 브라우저에서는 로그인 상태를 기억할 수 없어요.");
      try { if (kind === "market") sessionStorage.setItem("salpi_stall_where", "1"); } catch (err) {}   // 다음 화면에서 점포 위치 안내
      location.replace(LOGIN_NEXT);
    } catch (err) {
      fail(err.message);
    } finally {
      if (btn) btn.disabled = false;
    }
  };
  if (!$("#signupForm").classList.contains("picking")) $("#suName").focus();   // 첫 단계(어떤 분이신가요?)에서는 아무것도 골라 둔 것처럼 보이지 않게 포커스를 두지 않음
}

// 로그인했으면 로그인 표를 같이 보냄 → 서버가 내 가게 자료를 줌 (판매율 분석 무료 횟수도 이걸로 셈). 실패하면 status 가 붙은 오류
async function getJSON(url) {
  await LOGIN_READY;
  let token = SIGNED_IN ? await freshToken() : null;
  let r = await fetch(url, token ? { headers: { Authorization: `Bearer ${token}` } } : undefined);
  if (r.status === 401 && token && (token = await renewOrRelogin(token))) r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  const body = await r.json();
  if (!r.ok) throw Object.assign(new Error(noDot(body.detail) || "데이터를 불러오지 못했어요"), { status: r.status });
  return body;
}
// 불러오기 실패 공통 문구 (spec 공통 규칙). 개발자용 오류 글자는 화면 대신 콘솔에만
function loadFail(what, e) {
  if (e) console.error(what, e);
  const c = what.charCodeAt(what.length - 1) - 0xAC00;   // 받침 있으면 '을', 없으면 '를'
  return `${what}${c >= 0 && c % 28 ? "을" : "를"} 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.`;
}

// 판매율 분석(내일 예상 판매 · 메뉴별 원가율 · 남는 돈) 한 달 무료가 끝나면: 두 칸을 잠금 안내로 바꿈 (영수증 잠금과 같은 모양)
// 기간은 서버(account/trial.py, feature=sales)가 판매를 처음 올린 날부터 30일로 셈
// 한 달 무료가 하나라 영수증 분석과 같은 날 잠김 → 안내창은 맨 위 영수증 분석 칸에만, 여기 두 칸은 흐리게 + 한 줄 안내
// 뒤에 깔리는 건 가짜 예시 (잠기면 서버가 진짜 숫자를 안 보냄 → F12로 흐림을 걷어도 진짜 숫자는 없음)
// 진짜 화면과 같은 칸 모양(메뉴 카드 · 원가율 카드)에 예시 숫자만 넣음
const DEMAND_FAKE = `<div class="lock-fake" aria-hidden="true"><div class="dm-cards">${[["김치찌개", 32, "up", "평소 +4"], ["된장찌개", 24, "", "평소 수준"],
  ["제육볶음", 18, "down", "평소 −3"], ["김치볶음밥", 12, "", "평소 수준"], ["순두부찌개", 15, "up", "평소 +2"], ["비빔밥", 10, "", "평소 수준"], ["떡볶이", 9, "down", "평소 −1"], ["오징어볶음", 7, "", "평소 수준"]].map(([m, n, c, t]) => `<div class="demand-item"><div class="order-row dm-card">
    <span class="dm-name">${m}</span><b class="dm-num">${n}<small>그릇</small></b><span class="demand-chip ${c}">${t}</span></div></div>`).join("")}</div></div>`;
const COST_FAKE = `<div class="lock-fake" aria-hidden="true"><div class="cost-cards">${[["김치찌개", 32.5, "ok", "괜찮아요", 9000, 2925], ["제육볶음", 43.1, "high", "높아요", 11000, 4741]]
  .map(([m, v, tone, verdict, price, cost]) => `<article class="cost-card ${tone}"><div class="cost-menu-row"><h3 class="cost-menu">${m}</h3></div>
    <dl class="cost-stats"><div class="cost-main"><dt>원가율 <span class="cost-verdict">${verdict}</span></dt><dd>${v}<em>%</em></dd></div>
      <div><dt>판매가</dt><dd>${won(price)}</dd></div><div><dt>1인분 재료비</dt><dd>${won(cost)}</dd></div><div><dt>남는 금액</dt><dd>${won(price - cost)}</dd></div></dl></article>`).join("")}</div></div>`;
// 오늘 판매 기록도 잠금: 넣은 그릇 수 × 재료비로 남는 돈을 계산하는 칸인데, 잠기면 재료비가 안 와서 반쪽이 됨
const SALES_FAKE = `<div class="lock-fake" aria-hidden="true"><div class="lock-rows">${[["김치찌개", 18, 6], ["된장찌개", 12, 4], ["제육볶음", 9, 7], ["김치볶음밥", 6, 2]]
  .map(([m, h, d]) => `<div><b>${m}</b><span>${h}</span><span>${d}</span></div>`).join("")}</div></div>`;
let salesLocked = false;   // 잠긴 뒤에 판매 기록을 늦게 받아 와도 다시 그리지 않게
const lockMini = (fake) => `<div class="sales-locked">${fake}<p class="lock-mini">위에서 구독하면 같이 열려요</p></div>`;
function showSalesLock() {
  salesLocked = true;
  $("#salesBadge").hidden = true;
  $("#salesCard").innerHTML = lockMini(SALES_FAKE);
  $("#storeBasis").textContent = "";
  $("#menuForecast").innerHTML = lockMini(DEMAND_FAKE);
  $("#orderCard").hidden = true;
  $("#costCard").innerHTML = lockMini(COST_FAKE);
  if ($("#menuAddBtn")) $("#menuAddBtn").hidden = true;
}
const byItem = (name) => overview.find((r) => r.item === name);
// 예상 변화(%): 주 평균 모델이면 '다음 주 평균 ÷ 이번 주 평균'(week_change_pct) — 채점과 같은 기준 (원가율 · 챗봇 · 알림이 씀). 대시보드 슬라이드 문구 · 순서 · 개수는 '오늘 값 대비'(sayOf · verdict).
// 예전에는 '오늘 값 대비'(expected_change_pct)를 써서, 오늘 값이 이번 주 평균보다 크게 높거나 낮은 날 "오를 가능성" 옆에 "↓"가 붙었음 (12/1)
const expOf = (r) => r.forecast?.week_change_pct ?? r.forecast?.expected_change_pct ?? 0;
// '이렇게 본 이유' 카드 이름: 괄호 설명은 빼고, 어려운 이름은 쉬운 말로 (서버 이름은 그대로 — plainReason · 챗봇이 씀)
const FACTOR_EASY = { "4주 평균과의 차이": "지금 값 수준", "한 달 평균과의 차이": "지금 값 수준" };
const factorName = (name) => { const n = name.replace(/\s*\(.*\)/, ""); return FACTOR_EASY[n] || n; };
// '품목 특성'은 AI 계산의 기본값(품목마다 거의 같은 값)이라 이유로는 보여 주지 않음 — 예상 변화율 계산에는 그대로 들어감
const isReason = (x) => !x.factor.startsWith("품목 특성");
// 7일 뒤 가운데 예상값 (10원 단위). 예상 범위(±20%대)는 넓어서 숫자로는 보여 주지 않고 그래프 부채꼴로만
const midPrice = (base, exp) => (base ? Math.round((base * (1 + (exp || 0) / 100)) / 10) * 10 : null);
// 예측이 무엇을 맞히나: 주 평균 모델(11/25~)은 '다음 주 평균', 예전 · 고정 공식은 '7일 뒤'
const fcWhen = (f) => (f?.week_change_pct != null ? "다음 주 평균" : "7일 뒤");
// 예측 한마디: 그래프 예측선과 같은 '오늘 값 → 다음 주' 기준으로 오를 / 내릴 / 비슷 (2% 기준)
// 서버 direction(이번 주 평균 → 다음 주 평균, 채점 기준)을 그대로 쓰면 오늘 값이 튄 날 선은 내려가는데 '오를'이라 말함
// 채점 기준과 다른 점은 재료 페이지 '방향 정답률' 이름 · '가격 변동 요인' 한 줄로 밝힘
function verdict(f) {
  const e = f?.expected_change_pct ?? 0;
  if (e >= 2) return { kind: "up", text: "다음 주 시세가 오를 것 같아요" };
  if (e <= -2) return { kind: "down", text: "다음 주 시세가 내릴 것 같아요" };
  return { kind: "flat", text: "다음 주 시세는 비슷할 것 같아요" };
}

// ---------------------------------------------------------------
// 첫 화면: 요약 · 슬라이드(전체 → 야채별)
// ---------------------------------------------------------------
async function loadOverview(attempt = 1) {
  try {
    overview = (await getJSON("/api/overview")).items;
  } catch (e) {
    if (attempt < 4) { setTimeout(() => loadOverview(attempt + 1), 5000); return; }   // 서버가 막 켜졌을 때는 잠시 뒤 다시
    if (ITEM) { if (!itemDone) $("#itemHead").innerHTML = `<p class="muted">${loadFail("시세", e)}</p>`; return; }
    if (PRODUCE(boardTab)) $("#slider").innerHTML = `<article class="slide card loading-card"><b>${loadFail("시세", e)}</b>
      <button class="sort" onclick="location.reload()">다시 불러오기</button></article>`;
    $("#summary").innerHTML = "";
    return;
  }
  const dated = overview.map((r) => r.wholesale_date).filter(Boolean).sort();
  vegBasis = dated.length ? `대구 북부도매시장 (${mmdd(dated.at(-1))} 기준)` : "";
  if (PRODUCE(boardTab)) $("#basis").textContent = vegBasis;
  if (ITEM) { renderItemPage(); deliverAlerts(); return; }

  const veg = produceRows("야채");   // 왼쪽 요약 칸은 야채만 (문구가 '야채')
  const up = veg.filter((r) => (r.wholesale_change_pct ?? 0) >= 3);
  const down = veg.filter((r) => (r.wholesale_change_pct ?? 0) <= -3);
  const week = (r) => r.wholesale_change_pct;
  summaryLists = {
    up: [...up].sort((a, b) => week(b) - week(a)).map((r) => [r.item, week(r)]),
    down: [...down].sort((a, b) => week(a) - week(b)).map((r) => [r.item, week(r)]),
  };
  const chip = (key, tone, count, label) => `<button class="chip ${tone}" type="button" data-list="${key}" aria-expanded="false" aria-controls="summaryList-${key}"><b>${count}개</b><small>${label}</small><i class="chip-caret" aria-hidden="true"><svg viewBox="0 0 12 12"><path d="M2.5 4.5 6 8l3.5-3.5"/></svg></i></button>`;
  $("#summary").innerHTML = `
    ${chip("up", "up", up.length, "지난주보다 <em>오른</em> 야채")}
    ${chip("down", "down", down.length, "지난주보다 <em>내린</em> 야채")}`;

  if (PRODUCE(boardTab)) renderSlides();
  deliverAlerts();
}

// 요약 칸을 누르면 해당 야채 목록을 펼침 · 다시 누르면 접음 · 야채를 누르면 그 대시보드에서 멈춤
let summaryLists = {};
// 다른 칸으로 바꿀 때는 지금 목록이 접히는 동시에 새 목록이 펼쳐짐 (목록마다 칸을 따로 만들고, 접힌 칸은 지움)
function openSummaryList(key) {
  const box = document.createElement("div");
  box.className = "summary-list";
  box.id = `summaryList-${key}`;
  box.innerHTML = summaryHTML(summaryLists[key] || []);
  $("#summary").appendChild(box);
  box.offsetHeight;   // 접힌 상태를 먼저 그려야 펼쳐지는 움직임이 보임
  box.classList.add("open");
}
function closeSummaryLists() {
  $("#summary").querySelectorAll(".summary-list.open").forEach((box) => {
    box.classList.remove("open");
    box.inert = true;
    box.setAttribute("aria-hidden", "true");
    setTimeout(() => box.remove(), 500);   // style.css 접힘 시간(.45초)이 지난 뒤
  });
}
$("#summary").onclick = (e) => {
  const item = e.target.closest(".summary-list button[data-item]");
  if (item) return showItem(item.dataset.item);
  const b = e.target.closest("button.chip");
  if (!b) return;
  if (b.dataset.item) return showItem(b.dataset.item);
  const open = b.getAttribute("aria-expanded") !== "true";
  $("#summary").querySelectorAll("[aria-expanded]").forEach((c) => c.setAttribute("aria-expanded", "false"));
  b.setAttribute("aria-expanded", open);
  closeSummaryLists();
  if (open) openSummaryList(b.dataset.list);
};
// 두 겹으로 감쌈: 바깥은 높이 0 → 실제 높이로 움직이고(접히는 목록과 펼치는 목록 높이 합이 넘치지 않게), 안쪽은 버튼 그림자 여백
const summaryHTML = (list) => `<div class="summary-clip"><div class="summary-inner">${list.map(([item, v]) =>
  `<button type="button" data-item="${esc(item)}"><b>${esc(item)}</b> <span class="${v > 0 ? "rise" : "fall"}">${pct(v)}</span></button>`).join("")
  || "<p>해당하는 야채가 없어요</p>"}</div></div>`;


// 고른 재료의 대시보드로 가서 자동 넘김을 멈춤 (야채 · 과일은 그 탭으로 옮김)
function showItem(name) {
  const r = byItem(name);
  if (r && boardTab !== kindOf(r)) setBoardTab(kindOf(r));
  setPaused(true);
  goSlide(slides().findIndex((s) => s.dataset.item === name));
  $(".hero-board").scrollIntoView({ behavior: "smooth", block: "nearest" });
}

// 예측 근거를 사장님 말로 한 줄만: 판단과 같은 방향에서 가장 큰 이유
function plainReason(factors, kind) {
  const sign = { up: 1, down: -1 }[kind];
  if (!sign) return "";
  const top = (factors || []).filter((x) => isReason(x) && x.effect_pct * sign > 0).sort((a, b) => Math.abs(b.effect_pct) - Math.abs(a.effect_pct))[0];
  if (!top) return "";
  if (top.factor.startsWith("도매시장")) return `시장에 들어오는 양이 ${sign > 0 ? "줄었어요" : "늘었어요"}`;
  if (top.factor.startsWith("날씨")) return "최근 날씨 영향이 있어요";
  if (top.factor.includes("공휴일")) return "공휴일을 앞두고 있어요";
  if (top.factor.includes("평균과의 차이")) return `지금이 평소보다 ${sign > 0 ? "싸요" : "비싸요"}`;
  // 아래는 AI 학습 모델의 이유 (forecast_model.GROUPS)
  if (top.factor.startsWith("계절")) return `해마다 이맘때 ${sign > 0 ? "오르는" : "내리는"} 때예요`;
  if (top.factor.includes("명절")) return "설이나 추석을 앞두고 있어요";
  if (top.factor.startsWith("최근 값 흐름")) return `최근 값 흐름을 보면 ${sign > 0 ? "오를" : "내릴"} 수 있어요`;
  return "대구 행사가 많아요";
}

// 슬라이드 순서: 전체 → 오를 가능성 높은 순 → 유지 → 떨어질 가능성
// 품목 장 한마디(verdict)와 같은 값(오늘 값 → 다음 주)으로 줄 세우고 셈 → '오를' 자리의 장이 '내릴 것 같아요'라고 말하지 않게
const sayOf = (r) => r.forecast?.expected_change_pct ?? 0;
function slideOrder() { return [...produceRows()].sort((a, b) => sayOf(b) - sayOf(a)); }

const LOADING_SLIDE = (what, note = "") => `<article class="slide card loading-card"><div class="spinner"></div>
  <b>${what} 시세를 받아 오는 중이에요</b>${note ? `<p class="muted">${note}</p>` : ""}</article>`;

// 지금 탭의 슬라이드를 새로 그림: 1장 전체 비교 막대 → 2장부터 품목별
function renderSlides() {
  Object.values(charts).forEach((c) => c.destroy());
  Object.keys(charts).forEach((k) => delete charts[k]);
  lastSlide = -1;
  cur = 0;
  $("#slider").scrollLeft = 0;
  if (!PRODUCE(boardTab)) renderExtraSlides();
  else if (!overview.length) $("#slider").innerHTML = LOADING_SLIDE("새벽", "처음 열 때는 1분쯤 걸려요. 그다음부터는 바로 떠요.");
  else renderVegSlides();
  onSlideChange(0);
}

function renderVegSlides() {
  const rows = produceRows();
  $("#slider").innerHTML = `
    <article class="slide card" data-item="" data-title="전체 ${boardTab} 시세">
      <div class="chart-head">
        <div><h3>전체 ${boardTab} 시세</h3><p class="price-now muted">지난주보다 얼마나 오르고 내렸나 (도매 kg당)</p></div>
        <div class="legend"><span><i class="lg up"></i>올랐어요</span><span><i class="lg down"></i>내렸어요</span></div>
      </div>
      <div class="chart-box"><canvas></canvas></div>
      <p class="overview-note">다음 주 <b class="up">오를 가능성 ${rows.filter((r) => sayOf(r) >= 2).length}개</b>,
        <b>유지 ${rows.filter((r) => Math.abs(sayOf(r)) < 2).length}개</b>,
        <b class="down">떨어질 가능성 ${rows.filter((r) => sayOf(r) <= -2).length}개</b>${boardTab === "과일"
        ? " (제철이 아니라 거래가 적은 과일은 빼고 보여 줘요)" : ""}</p>
    </article>` + slideOrder().map(itemSlide).join("");
}

// 재료 한 장: 메인 슬라이드와 재료 페이지가 함께 씀
// 포즈별 치수 (원본 그림 높이 240px 기준, 화면에서는 좌우반전)
// body: 머리 꼭대기~발끝 길이 (머리 위 시계 · 경광등은 뺌) → 화면에서 미어캣 키가 모두 같게 그림 크기를 맞춤
// foot: 그림에서 가장 아래 닿는 곳 (쇼핑백 살피는 발보다 낮은 가방 밑을 맞춰 대시보드 밖으로 나가지 않게) · my: 입 높이 · side: 입 높이에서 몸이 가장 왼쪽으로 나온 곳
// → 말풍선은 몸 바깥 왼쪽에 두고 꼬리만 입 쪽을 가리킴 (살피가 말풍선을 가리지 않게)
const POSE_SIZE = {
  alert_down: { body: 206, foot: 238, my: 65, side: 192, shrink: .9 },   // 뛰는 포즈는 손끝이 그래프 날짜를 가려 조금 작게
  alert_flat1: { body: 182, foot: 238, my: 115, side: 150, nudge: 12 },   // nudge: 시계 살피는 12px 왼쪽으로 (12/3: 시계가 오른쪽 가격 눈금을 가렸음)
  alert_flat2: { body: 230, foot: 238, my: 98, side: 170, nudge: 12 }, alert_rise1: { body: 178, foot: 238, my: 122, side: 168 },
  alert_rise2: { body: 226, foot: 238, my: 82, side: 240 },
};
const poseVars = (p) => Object.entries(POSE_SIZE[p]).map(([k, v]) => `--${k}:${v}`).join(";");

// 차트 끝(최근 4거래일)이 어느 쪽으로 갔나: 그래프를 보는 눈과 같게 (±3% 안쪽은 비슷)
function recentMove(prices) {
  const v = prices.filter((x) => x > 0);
  if (v.length < 4) return "flat";
  const p = ((v.at(-1) - v.at(-4)) / v.at(-4)) * 100;
  return p >= 3 ? "up" : p <= -3 ? "down" : "flat";
}

// 살피 그림 · 말풍선 · 한마디: 다음 주 예측을 따르되, 차트(최근)와 반대 방향이면 둘 다 말함
// (예: 최근 올랐는데 다음 주 내릴 것 → "최근 올랐지만 다음 주엔 떨어질 가능성" + 알람시계 살피 "며칠 기다려 보세요")
// 오름: 경광등 살피(2 · 4번째 포즈 번갈아) · 유지 · 엇갈림: 알람시계 살피(1 · 3번째) · 내림: 쇼핑백 살피(6번째)
function salpiSays(prices, f, idx = 0) {
  const v = verdict(f), m = recentMove(prices);
  const crossed = (m === "up" && v.kind === "down") || (m === "down" && v.kind === "up");
  if (crossed) {
    return { kind: v.kind, crossed,
      text: `최근 ${m === "up" ? "올랐지만" : "내렸지만"} 다음 주엔 ${v.kind === "up" ? "오를" : "내릴"} 것 같아요`,
      say: v.kind === "down" ? "오른 값에 급히 사지 말고 며칠 기다려 보세요" : "내린 지금 필요한 만큼 사 두세요",
      pose: `alert_flat${(idx % 2) + 1}` };
  }
  // 유지: 한 달(최근 22거래일) 중 지금 값 위치로 한마디 — 계속 내려 싼 편이면 그렇다고 말함
  const month = prices.filter((x) => x > 0).slice(-22);
  const lo = Math.min(...month), hi = Math.max(...month), at = hi > lo ? (month.at(-1) - lo) / (hi - lo) : 0.5;
  const flatSay = month.length < 5 ? "평소대로 구매하셔도 좋아요"
    : at <= 0.3 ? "한 달 중 싼 편이라 지금 사셔도 괜찮아요" : at >= 0.7 ? "한 달 중 비싼 편이에요. 필요한 만큼만 사세요" : "평소대로 구매하셔도 좋아요";
  return { kind: v.kind, crossed, text: v.text,
    say: { up: "미리 사두는 게 좋을 것 같아요.", flat: flatSay, down: "급하지 않으면 나중에 사셔도 좋아요" }[v.kind],
    pose: v.kind === "down" ? "alert_down" : `alert_${v.kind === "up" ? "rise" : "flat"}${(idx % 2) + 1}` };
}

// 예측 띠 한 줄: '다음 주 약 ○원/kg (4.6%↑) | 지금이 평소보다 싸요' (대시보드 · 재료 페이지 같음)
// when: 주 평균 모델(11/25~)이면 "다음 주 평균 약" (fcWhen)
const fcRange = (mid, unit, change, why, when = "다음 주 약") => `${when} ${won(mid)}/${unit} (${arrowPct(change)})${why ? `${SEP}${why}` : ""}`;
// 한마디(오늘 값 기준)가 모델 방향(주 평균 기준)과 다르면, 진짜 이유는 요인이 아니라 '오늘 값이 평균에서 벗어남'
// (예: 모델은 주 평균 3%↑ 인데 오늘만 비싸서 '내릴 것 같아요' → 날씨 같은 요인 대신 이 문구)
function gapReason(f, kind) {
  const sign = { up: 1, down: -1 }[kind];
  if (!sign || f.week_change_pct == null || f.week_change_pct * sign > 0) return "";
  return `오늘 값이 이번 주 평균보다 ${sign > 0 ? "싸요" : "비싸요"}`;
}
function itemSlide(r, idx) {
  const f = r.forecast || {};
  const v = salpiSays((r.history || []).map((h) => h.kg_price), f, idx);
  const why = gapReason(f, v.kind) || plainReason(f.factors, v.kind);
  const { pose, say } = v;
  return `
<article class="slide card" data-item="${esc(r.item)}">
  <div class="chart-head">
    <div>
      <h3>${esc(r.item)} 시세</h3>
      <p class="price-now"><strong>${won(r.wholesale_kg)}/kg</strong>
        <span class="${cls(r.wholesale_change_pct, 3)}">1주 전보다 ${pct(r.wholesale_change_pct)}</span>${PER100_ITEMS.has(r.item) && r.wholesale_kg ? ` <span>(100g ${won(r.wholesale_kg / 10)})</span>` : ""}</p>
    </div>
    <div class="legend">
      <span><i class="lg line"></i>도매 kg당</span><span><i class="lg fc"></i>${f.week_change_pct != null ? "다음 주 평균 예측" : "7일 예측"}</span>
      <span><i class="lg rain"></i>비</span><span><i class="lg hol"></i>명절</span>
    </div>
  </div>
  <div class="chart-box"><canvas></canvas></div>
  <div class="fc-strip ${v.kind}">
    <div class="fc-text">
      <span class="verdict">${v.text.replace(" (", '<br class="m-br">(')}</span>   <!-- 폰에서는 괄호 부분을 다음 줄로 (style.css .m-br) -->
      <span class="range">${f.week_change_pct != null
        ? `다음 주 평균 약 ${won(midPrice(f.base_kg_price, f.expected_change_pct))}/kg (오늘보다 ${arrowPct(f.expected_change_pct)})${why ? `${SEP}${why}` : ""}`
        : fcRange(midPrice(f.base_kg_price, f.expected_change_pct), "kg", f.expected_change_pct, why)}</span>
    </div>
    <div class="advice" style="${poseVars(pose)}"><span class="say">${say}</span><img class="pose" src="/static/img/${pose}.png?v=2" alt=""></div>
  </div>
</article>`;
}

// 슬라이드 넘기기: 화살표 · 8초 자동 · 휴대폰 손가락. 끝에서 처음으로(처음에서 끝으로) 돌아감
const slider = $("#slider");
const slides = () => [...slider.querySelectorAll(".slide")];
const SLIDE_PAD = 32, SLIDE_GAP = 64;   // style.css 의 .slider 여백 · 간격과 같게
function slideIndex() { return Math.round(slider.scrollLeft / (slider.clientWidth - 2 * SLIDE_PAD + SLIDE_GAP)); }
let cur = 0;   // 지금 보고 있는 장 (화살표는 이 값 기준 — 넘어가는 도중의 스크롤 위치로 계산하면 어긋남)
function goSlide(i, behavior = "smooth") {
  const s = slides();
  if (!s.length) return;
  cur = ((i % s.length) + s.length) % s.length;
  slider.scrollTo({ left: s[cur].offsetLeft - s[0].offsetLeft, behavior });
  onSlideChange(cur);
}
let lastSlide = -1;
function onSlideChange(target) {
  const s = slides(), i = target ?? Math.min(slideIndex(), s.length - 1);
  $("#dots").textContent = s.length > 1 ? `${i + 1} / ${s.length}` : "";
  if (i === lastSlide) return;
  lastSlide = i;
  drawSlideChart(i);
}
$("#prevSlide").onclick = () => { goSlide(cur - 1); restartAuto(); };
$("#nextSlide").onclick = () => { goSlide(cur + 1); restartAuto(); };

// 휴대폰: 손가락으로 옆으로 밀면 넘김 (마우스 끌기는 그래프 보기와 겹쳐서 쓰지 않음)
let touchX = null;
slider.addEventListener("pointerdown", (e) => { if (e.pointerType === "touch") touchX = e.clientX; });
slider.addEventListener("pointerup", (e) => {
  if (touchX == null) return;
  const dx = e.clientX - touchX;
  touchX = null;
  if (Math.abs(dx) > 50) { goSlide(cur + (dx < 0 ? 1 : -1)); restartAuto(); }
});

// 8초마다 자동으로 다음 장. 대시보드에 마우스를 올려 보는 동안은 멈춤
const AUTO_MS = 8000;
let autoTimer = null, hovering = false, paused = false;
function restartAuto() {
  clearInterval(autoTimer);
  if (paused) return;
  autoTimer = setInterval(() => { if (!hovering && !document.hidden && slides().length > 1) goSlide(cur + 1); }, AUTO_MS);
}
$(".hero-board").addEventListener("mouseenter", () => { hovering = true; });
$(".hero-board").addEventListener("mouseleave", () => { hovering = false; });
if (!ITEM) restartAuto();

// 일시정지 버튼: 누르면 자동 넘김을 멈추고 다시 누르면 이어서 넘김
function setPaused(on) {
  paused = on;
  const b = $("#pauseSlide");
  b.setAttribute("aria-pressed", on);
  b.setAttribute("aria-label", on ? "자동 넘김 다시 시작" : "자동 넘김 멈춤");
  b.title = on ? "다시 시작" : "멈춤";
  b.innerHTML = on ? '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 1.5v9l7.5-4.5z"/></svg>'
    : '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 1.5h2.5v9H2.5zM7 1.5h2.5v9H7z"/></svg>';
  restartAuto();
}
$("#pauseSlide").onclick = () => setPaused(!paused);

function drawSlideChart(i) {
  const el = slides()[i];
  const canvas = el?.querySelector("canvas");
  if (!canvas || charts[i]) return;
  const item = el.dataset.item;
  if (PRODUCE(boardTab)) charts[i] = item ? drawItemChart(canvas, byItem(item)) : drawOverviewChart(canvas, vegBars());
  else charts[i] = item ? drawExtraItemChart(canvas, extraByItem(item)) : drawOverviewChart(canvas, extraBars());
}

// 폰: 보드(슬라이더) 높이 = 지금 보이는 장의 높이 (늘어난 '전체 시세' 장이 다른 장 아래 빈칸을 만들지 않게)
function fitSliderHeight() {
  if (!IS_PHONE()) { if (slider.style.height) slider.style.height = ""; return; }
  const s = slides();
  if (!s.length) return;
  const step = s[1] ? s[1].offsetLeft - s[0].offsetLeft : slider.clientWidth;
  if (!step) return;   // 시세보드가 숨겨진 화면(로그인 · 나의 가게 등)에서는 폭이 0 → 0 으로 나눠 오류가 나지 않게
  const h = s[Math.min(Math.max(Math.round(slider.scrollLeft / step) || 0, 0), s.length - 1)].offsetHeight + 64;   // + 위아래 여백 32px 씩 (style.css .slider)
  if (h > 64 && slider.style.height !== `${h}px`) slider.style.height = `${h}px`;
}
setInterval(() => { if (!document.hidden) fitSliderHeight(); }, 350);   // shortcut: 주기적으로 재는 방식, 매우 무거워지면 ResizeObserver 로 바꾸기

// 대형마트 품목 하나를 판매처별 가격까지 넣어 창으로 띄움 (X 버튼 · 바깥 누르기 · Esc 로 닫음)
// 대형마트 판매가 카드를 누를 때 씀
function closeMartModal() { document.querySelector(".mart-modal")?.remove(); document.removeEventListener("keydown", martModalKey); }
function martModalKey(e) { if (e.key === "Escape") closeMartModal(); }
function openMartPopup(x) {
  if (!x) return;
  closeMartModal();
  const rows = x.chains.length > 1 ? `<h4>판매처별 가격</h4>${martChainList(x)}` : "";
  const m = document.createElement("div");
  m.className = "mart-modal";
  m.innerHTML = `<div class="box" role="dialog" aria-modal="true" aria-label="${esc(x.name)} 참가격"><button type="button" class="x" aria-label="닫기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
    <h3>${martName(x.name)}</h3><p class="mart-low"><b>${won(x.low)}</b></p>
    ${x.daegu ? `<p class="kca-daegu">대구 매장 <b>${won(x.daegu.price)}</b></p>` : ""}
    <p class="kca-cheap">${x.chains.length > 1 ? "가장 쌈 · " : "한 곳만 조사 · "}${esc(x.low_chain)}</p>${rows}</div>`;   // 평균 · 가장 비쌈은 아래 목록에 다 있어 창에서는 뺌 (12/2: 웹 창 줄이 안 맞았음)
  m.addEventListener("click", (ev) => { if (ev.target === m || ev.target.closest(".x")) closeMartModal(); });
  document.addEventListener("keydown", martModalKey);
  document.body.appendChild(m);
  m.querySelector(".x").focus();
}
// 참가격 카드를 누르면 그 카드 품목이 창으로 뜸. 판매처별 가격 펼치기는 그대로
// 안드로이드 앱 · 폰 아래 메뉴는 자기 쪽(appnav.js)이 띄우므로 여기서는 빠짐 (창이 두 번 뜨지 않게)
document.addEventListener("click", (e) => {
  const card = e.target.closest("#martGrid .mart-item");
  if (!card || navigator.userAgent.includes("SalpiApp") || document.getElementById("appNav") || e.target.closest(".mart-chains")) return;
  openMartPopup(martItems().find((x) => x.name === card.querySelector("h3").title));
});

// ---------------------------------------------------------------
// 시세 종류 탭: 농산물 · 수산물 · 육류. 셋 다 같은 슬라이드(1장 전체 비교 막대 → 품목별)
// 수산물 · 육류는 경매 자료(반입량)가 없어 한 달 평균과의 차이 · 명절 · 행사(+ 한우 · 돼지는 경락가)로 7일 예측 (/api/meat-seafood)
// ---------------------------------------------------------------
let extra = null;      // 육류 · 수산물 시세 (처음 한 번 받음, 검색에도 씀)
let extraReq = null;   // 받는 중인 요청 (탭 · 검색 · 재료 페이지가 같이 기다림)

const extraList = () => (Array.isArray(extra) ? extra : []);
const extraByItem = (name) => extraList().find((r) => r.item === name);
const extraRows = () => pickRows(boardTab, extraList().filter((r) => r.group === boardTab && r.price));
const basisName = (r) => r.basis_label || (r.price_basis === "중도매" ? "북부도매시장 중도매가" : "대구 소매 평균");
// 고기는 kg당 값이 커서 100g당 값도 같이 (정육점 표기와 같게)
// 가지 · 레몬은 1개 무게 근거가 약하고 낱개로 사는 양이 적어 100g당이 더 와닿음
const PER100_ITEMS = new Set(["가지", "레몬"]);
const per100 = (r) => ((r.group === "육류" || PER100_ITEMS.has(r.item)) && r.unit === "kg" ? ` (100g ${won(r.price / 10)})` : "");

const extraExp = (r) => r.forecast?.expected_change_pct ?? 0;
// 농산물 차트 · 예측 칸을 그대로 쓰도록 모양을 맞춤 (price → kg_price, expected_price_range → expected_kg_price_range)
function vegShape(r) {
  const f = r.forecast && !r.forecast.error
    ? { ...r.forecast, expected_kg_price_range: r.forecast.expected_price_range, base_kg_price: r.forecast.base_price } : null;
  const history = (r.history || []).map((h, i, a) => ({ date: h.date, kg_price: h.price, diff: i ? h.price - a[i - 1].price : null,
    rain_mm: null, events: r.group === "육류" ? h.events || [] : [], holiday: h.holiday || null }));   // 예측에 안 쓰는 비 · 수산물 행사는 그래프에서 뺌
  return { item: r.item, history, forecast: f };
}

function renderExtraSlides() {
  if (!extra) { $("#basis").textContent = ""; $("#slider").innerHTML = LOADING_SLIDE(boardTab); return; }
  if (extra.error) {
    $("#slider").innerHTML = `<article class="slide card loading-card"><b>${loadFail(`${boardTab} 시세`, extra.error)}</b>
      <button class="sort" type="button" id="extraRetry">다시 불러오기</button></article>`;
    $("#extraRetry").onclick = () => { extra = null; extraReq = null; setBoardTab(boardTab); };
    return;
  }
  const rows = extraRows();
  const dated = rows.map((r) => r.date).filter(Boolean).sort();
  $("#basis").textContent = dated.length ? `대구 (${mmdd(dated.at(-1))} 기준)` : "";
  const order = [...rows].sort((a, b) => extraExp(b) - extraExp(a));
  $("#slider").innerHTML = `
    <article class="slide card" data-item="">
      <div class="chart-head">
        <div><h3>전체 ${boardTab} 시세</h3><p class="price-now muted">지난주보다 얼마나 오르고 내렸나 (${boardTab === "육류" ? "대구 소매 평균" : "북부도매시장 중도매가 중심"})</p></div>
        <div class="legend"><span><i class="lg up"></i>올랐어요</span><span><i class="lg down"></i>내렸어요</span></div>
      </div>
      <div class="chart-box"><canvas></canvas></div>
      <p class="overview-note">다음 주 <b class="up">오를 가능성 ${rows.filter((r) => extraExp(r) >= 2).length}개</b>,
        <b>유지 ${rows.filter((r) => Math.abs(extraExp(r)) < 2).length}개</b>,
        <b class="down">떨어질 가능성 ${rows.filter((r) => extraExp(r) <= -2).length}개</b></p>
    </article>` + order.map(extraSlide).join("");
}

// 품목 한 장: 메인 슬라이드와 재료 페이지가 함께 씀
function extraSlide(r, idx) {
  const f = r.forecast || {};
  const v = salpiSays((r.history || []).map((h) => h.price), f, idx);
  const why = plainReason(f.factors, v.kind);
  const { pose, say } = v;
  const range = f.expected_price_range ? fcRange(midPrice(f.base_price, f.expected_change_pct), esc(r.unit || ""), f.expected_change_pct, why)
    : `예측할 자료가 부족해요${why ? SEP + why : ""}`;
  return `
<article class="slide card" data-item="${esc(r.item)}">
  <div class="chart-head">
    <div>
      <h3>${esc(r.item)} 시세</h3>
      <p class="price-now"><strong>${won(r.price)}/${esc(r.unit || "")}</strong>
        <span class="${cls(r.week_change_pct, 3)}">1주 전보다 ${pct(r.week_change_pct)}</span>${per100(r) ? ` <span>${per100(r).slice(1)}</span>` : ""}</p>
    </div>
    <div class="legend">
      <span><i class="lg line"></i>${esc(basisName(r))} ${esc(r.unit || "")}당</span><span><i class="lg fc"></i>7일 예측</span>
      ${r.group === "육류" ? `<span><i class="lg event"></i>행사</span>` : ""}<span><i class="lg hol"></i>공휴일</span>
    </div>
  </div>
  <div class="chart-box"><canvas></canvas></div>
  <div class="fc-strip ${v.kind}">
    <div class="fc-text">
      <span class="verdict">${v.text.replace(" (", '<br class="m-br">(')}</span>
      <span class="range">${range}</span>
    </div>
    <div class="advice" style="${poseVars(pose)}"><span class="say">${say}</span><img class="pose" src="/static/img/${pose}.png?v=2" alt=""></div>
  </div>
</article>`;
}

const drawExtraItemChart = (canvas, r) => drawItemChart(canvas, vegShape(r), `${basisName(r)} ${r.unit}당`, false);

function loadExtra() {
  extraReq ||= getJSON("/api/meat-seafood")
    .then((b) => { extra = b.items; })
    .catch((e) => { extra = { error: e.message }; })
    .then(() => {
      if (!PRODUCE(boardTab)) renderSlides();
      if (ITEM) renderItemPage();
    });
  return extraReq;
}

function setBoardTab(tab) {
  boardTab = tab;
  $("#boardTabs").querySelectorAll("[data-tab]").forEach((b) => b.setAttribute("aria-selected", b.dataset.tab === tab));
  if (PRODUCE(tab)) $("#basis").textContent = vegBasis;
  else if (!extra) loadExtra();
  renderSlides();
  restartAuto();
}
$("#boardTabs").onclick = (e) => {
  const b = e.target.closest("[data-tab]");
  if (b && b.dataset.tab !== boardTab) setBoardTab(b.dataset.tab);
};
// 탭 사이 왼쪽 · 오른쪽 화살표 이동
$("#boardTabs").onkeydown = (e) => {
  if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
  const tabs = [...$("#boardTabs").querySelectorAll("[data-tab]")];
  const i = tabs.findIndex((b) => b.dataset.tab === boardTab);
  const next = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
  setBoardTab(next.dataset.tab);
  next.focus();
};

// 전체 비교 막대: rows = [{ name, value(1주 변화 %), tip }]
const vegBars = () => produceRows().filter((r) => r.wholesale_change_pct != null).map((r) => ({
  name: r.item, value: r.wholesale_change_pct,
  tip: ` 1주 ${pct(r.wholesale_change_pct)}, ${won(r.wholesale_kg)}/kg, ${verdict(r.forecast).text}` }));
const extraBars = () => extraRows().map((r) => ({
  name: r.item, value: r.week_change_pct ?? 0,
  tip: ` 1주 ${pct(r.week_change_pct)}, ${won(r.price)}/${r.unit}, ${basisName(r)}` }));

// 폰(폭 700px 이하): '전체 시세' 막대를 90도 눕힘 — 이름은 왼쪽에 쫑 나열, 0% 는 가운데(오른 것은 오른쪽 · 내린 것은 왼쪽). 품목 수만큼 세로로 늘어 스크롤 없이 다 보임
// 그래프 글자 · 눈금선 색: style.css 의 --chart-* (다크 모드면 밝은 글자)
function cssVar(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
// 화면 모드 (마이페이지 › 개인 설정): light(지금 모양) · dark · system(폰 설정을 따름). 첫 그리기 전 모드는 index.html 맨 위에서 정함
const THEME_KEY = "salpi_theme";
const themePref = () => { try { return localStorage.getItem(THEME_KEY) || "light"; } catch (e) { return "light"; } };
const darkMQ = matchMedia("(prefers-color-scheme: dark)");
function applyTheme() {
  const p = themePref(), dark = p === "dark" || (p === "system" && darkMQ.matches);
  if ((document.documentElement.dataset.theme === "dark") === dark) return;
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  if (overview.length || !PRODUCE(boardTab)) renderSlides();   // 시세보드 그래프를 새 글자색으로 다시 그림
}
darkMQ.addEventListener("change", applyTheme);   // 시스템 설정: 폰을 다크 모드로 바꾸면 바로 따라감
function IS_PHONE() { return matchMedia("(max-width: 700px)").matches; }   // const 가 아니라 함수 선언: 로그인 화면 코드(위쪽)가 이 줄보다 먼저 불러도 오류가 나지 않게
function drawOverviewChartH(canvas, rows) {
  const labels = rows.map((r) => r.name), vals = rows.map((r) => r.value);
  const wrap = document.createElement("div");
  wrap.style.cssText = `position:relative;height:${labels.length * 24 + 30}px`;
  canvas.parentNode.appendChild(wrap);
  wrap.appendChild(canvas);
  const lim = Math.max(10, Math.ceil((Math.max(...vals.map(Math.abs)) * 1.4) / 10) * 10);   // 막대 끝 숫자 자리를 남김
  const c = new Chart(canvas.getContext("2d"), {
    type: "bar",
    data: { labels, datasets: [{ data: vals, backgroundColor: vals.map((v) => (v >= 0 ? "#E2453C" : "#1E9E7A")), borderRadius: 4, barThickness: 15 }] },
    options: {
      indexAxis: "y", maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: (x) => rows[x.dataIndex].tip } } },
      scales: {
        x: { min: -lim, max: lim, position: "top", grid: { color: (g) => (g.tick.value === 0 ? cssVar("--chart-ink") : cssVar("--chart-grid")) },
          ticks: { color: cssVar("--chart-tick"), font: { size: 11 }, stepSize: lim / 2, callback: (v) => `${v}%` } },
        y: { grid: { display: false }, ticks: { color: cssVar("--chart-ink"), font: { size: 12, weight: "700" }, autoSkip: false } },
      },
      onClick: (_e, els) => { if (els.length) showItem(rows[els[0].index].name); },
    },
    plugins: [{ id: "vals", afterDatasetsDraw(ch) {   // 막대 끝에 수치
      const { ctx } = ch;
      ch.getDatasetMeta(0).data.forEach((b, i) => {
        ctx.save();
        ctx.fillStyle = cssVar("--chart-ink"); ctx.font = "700 11px Noto Sans KR"; ctx.textBaseline = "middle"; ctx.textAlign = vals[i] >= 0 ? "left" : "right";
        ctx.fillText(`${vals[i] > 0 ? "+" : ""}${vals[i].toFixed(1)}%`, b.x + (vals[i] >= 0 ? 4 : -4), b.y);
        ctx.restore();
      });
    } }],
  });
  c.$flipped = true;   // 안드로이드 앱(appnav.js)이 이미 눕힌 줄 알고 다시 만들지 않게
  return c;
}

function drawOverviewChart(canvas, bars) {
  const rows = [...bars].sort((a, b) => b.value - a.value);
  if (IS_PHONE()) return drawOverviewChartH(canvas, rows);
  // 이웃한 이름끼리 겹치지 않는 글자 크기: 막대 한 칸 너비 ÷ (가장 긴 이웃 두 이름의 평균 글자 수 + 띄움 0.5자)
  const longestPair = Math.max(1, ...rows.slice(1).map((r, i) => (r.name.length + rows[i].name.length) / 2));
  const labelSize = (c) => Math.max(9, Math.min(14, Math.floor((c.chart.width - 48) / rows.length / (longestPair + 0.5))));
  // 시세보드 설정으로 재료를 적게 고르면 막대가 너무 굵어짐 → 10개일 때 막대 굵기까지만 (기본 barPercentage 0.9 × categoryPercentage 0.8)
  const maxBar = (w) => Math.max(1, ((w - 48) / 10) * 0.9 * 0.8);
  return new Chart(canvas.getContext("2d"), {
    type: "bar",
    data: {
      labels: rows.map((r) => r.name),
      datasets: [{ data: rows.map((r) => r.value), borderRadius: 4, maxBarThickness: maxBar(canvas.parentNode.clientWidth),
        backgroundColor: rows.map((r) => (r.value >= 0 ? "#E2453C" : "#1E9E7A")) }],
    },
    options: {
      maintainAspectRatio: false,
      onResize: (c, size) => { c.data.datasets[0].maxBarThickness = maxBar(size.width); },
      plugins: { legend: { display: false },
        tooltip: { callbacks: { label: (c) => rows[c.dataIndex].tip } } },
      scales: {
        x: { grid: { display: false }, ticks: { color: cssVar("--chart-ink"), font: (c) => ({ size: labelSize(c), weight: "700" }), autoSkip: false, maxRotation: 0 } },
        y: { grid: { color: cssVar("--chart-grid") }, ticks: { color: cssVar("--chart-tick"), font: { size: 11 }, callback: (v) => `${v}%` } },
      },
      onClick: (_e, els) => { if (els.length) showItem(rows[els[0].index].name); },
    },
  });
}

// 행사 수(위쪽 띠) · 공휴일(세로 점선)을 그리는 차트 플러그인
const overlayPlugin = {
  id: "overlay",
  beforeDatasetsDraw(c, _args, opts) {
    const { ctx, chartArea: a, scales: { x } } = c;
    const step = (x.getPixelForValue(1) - x.getPixelForValue(0)) || 10;
    ctx.save();
    (opts.eventCounts || []).forEach((n, i) => {
      if (!n) return;
      ctx.fillStyle = `rgba(255, 200, 60, ${Math.min(0.15 + n * 0.08, 0.55)})`;
      ctx.fillRect(x.getPixelForValue(i) - step / 2, a.top, step, 7);
    });
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = "#E2453C";
    ctx.fillStyle = "#E2453C";
    ctx.font = "11px Noto Sans KR";
    (opts.holidays || []).forEach(({ i, name }) => {
      const px = x.getPixelForValue(i);
      ctx.beginPath(); ctx.moveTo(px, a.top + 9); ctx.lineTo(px, a.bottom); ctx.stroke();
      const left = px + 3 + ctx.measureText(name).width > a.right;   // 오른쪽 끝(예측 구간)에서는 글자가 잘려서 점선 왼쪽에 씀
      ctx.textAlign = left ? "right" : "left";
      ctx.fillText(name, px + (left ? -3 : 3), a.top + 20);
    });
    ctx.restore();
  },
};

// produce(야채 · 과일): 예측에 안 쓰는 행사 띠는 빼고, 공휴일 점선은 설 · 추석만. 육류 · 수산물은 공식에 쓰여 그대로
function drawItemChart(canvas, d, label = "도매 kg당", produce = true) {
  const h = !produce ? d.history || [] : (d.history || []).map((r) => ({ ...r, events: [],
    holiday: r.holiday && /설|추석/.test(r.holiday) ? r.holiday : null }));
  const f = d.forecast;
  const hols = h.map((r, i) => (r.holiday ? { i, name: r.holiday } : null)).filter(Boolean);
  const labels = h.map((r) => mmdd(r.date));
  const price = h.map((r) => r.kg_price);
  const fcLine = h.map(() => null), lo = h.map(() => null), hi = h.map(() => null);
  if (h.length && f && !f.error && f.expected_kg_price_range) {
    const base = h.at(-1).kg_price;
    fcLine[h.length - 1] = lo[h.length - 1] = hi[h.length - 1] = base;
    const start = new Date(h.at(-1).date);
    for (let k = 1; k <= 7; k++) {
      const day = new Date(start.getTime() + k * 864e5).toISOString().slice(0, 10);
      const hol = (f.holidays || []).find((x) => x.date === day);   // 예측 구간(앞으로 7일) 공휴일
      if (hol && (!produce || /설|추석/.test(hol.name))) hols.push({ i: labels.length, name: hol.name });   // 야채 · 과일은 설 · 추석만
      labels.push(mmdd(day));
      price.push(null);
      fcLine.push(k === 7 ? base * (1 + f.expected_change_pct / 100) : null);
      lo.push(k === 7 ? f.expected_kg_price_range[0] : null);
      hi.push(k === 7 ? f.expected_kg_price_range[1] : null);
    }
  }
  const rain = labels.map((_, i) => h[i]?.rain_mm ?? null);
  const eventCounts = labels.map((_, i) => h[i]?.events.length ?? 0);
  const ctx = canvas.getContext("2d");
  const grad = ctx.createLinearGradient(0, 0, 0, 260);
  grad.addColorStop(0, "rgba(91, 194, 54, 0.30)");
  grad.addColorStop(1, "rgba(91, 194, 54, 0.02)");
  return new Chart(ctx, {
    data: {
      labels,
      datasets: [
        { type: "line", label, data: price, borderColor: "#5BC236", backgroundColor: grad, fill: true,
          tension: 0.15, pointRadius: 3, pointBackgroundColor: "#5BC236", borderWidth: 2, yAxisID: "y", order: 1 },
        { type: "line", label: "예측 상단", data: hi, borderColor: "transparent", backgroundColor: "rgba(232,106,46,0.12)",
          fill: "+1", spanGaps: true, pointRadius: 0, yAxisID: "y", order: 2 },
        { type: "line", label: "예측 하단", data: lo, borderColor: "transparent", spanGaps: true, pointRadius: 0, yAxisID: "y", order: 2 },
        { type: "line", label: f?.week_change_pct != null ? "다음 주 평균 예측" : "다음 7일 예측", data: fcLine, borderColor: "#E86A2E", borderDash: [6, 5], spanGaps: true,
          pointRadius: (c) => (c.dataIndex === labels.length - 1 ? 4 : 0), pointBackgroundColor: "#E86A2E", borderWidth: 2, yAxisID: "y", order: 0 },
        { type: "bar", label: "강수량(mm)", data: rain, backgroundColor: "rgba(120, 175, 230, 0.55)", yAxisID: "rain", order: 3, barPercentage: 0.6 },
      ],
    },
    options: {
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { display: false },
        overlay: { eventCounts, holidays: hols },
        tooltip: {
          filter: (item) => item.raw != null && !["예측 상단", "예측 하단"].includes(item.dataset.label),
          callbacks: {
            label: (c) => c.dataset.label === "강수량(mm)" ? ` 비 ${c.raw}mm` : ` ${c.dataset.label} ${won(c.raw)}`,
            afterBody: (items) => {
              const r = h[items[0].dataIndex];
              const fh = hols.find((x) => x.i === items[0].dataIndex);
              if (!r) return [...(f && !f.error && f.week_change_pct == null ? [`${fcWhen(f)} ${won(midPrice(f.base_kg_price, f.expected_change_pct))} 안팎`] : []),
                              ...(fh ? [`${produce ? "명절" : "공휴일"}: ${fh.name}`] : [])];
              const out = [];
              if (r.max_temp != null) out.push(`기온 ${r.min_temp}~${r.max_temp}℃`);
              if (r.holiday) out.push(`${produce ? "명절" : "공휴일"}: ${r.holiday}`);
              if (r.events.length) out.push(`행사 ${r.events.length}개: ${r.events.slice(0, 2).join(", ")}${r.events.length > 2 ? " 외" : ""}`);
              return out;
            },
          },
        },
      },
      scales: {
        x: { grid: { display: false }, ticks: { maxTicksLimit: 7, color: cssVar("--chart-tick"), font: { size: 11 } } },
        y: { position: "right", grid: { color: cssVar("--chart-grid") }, ticks: { color: cssVar("--chart-tick"), font: { size: 11 }, callback: (v) => won(v) } },
        rain: { position: "left", display: false, min: 0, max: Math.max(40, ...rain.filter(Boolean)) * 4 },
      },
    },
    plugins: [overlayPlugin],
  });
}

// ---------------------------------------------------------------
// 재료 전용 페이지 (/?item=토마토): 그 재료의 날짜별 시세 · 예측 · 식봄 연결만 보여 줌
// ---------------------------------------------------------------
// 야채 시세(overview)와 육류 · 수산물 시세(extra) 중 먼저 찾은 쪽으로 한 번만 그림
let itemDone = false;
function renderItemPage() {
  if (itemDone) return;
  const r = byItem(ITEM);
  if (!r) {
    const x = extraByItem(ITEM);
    if (x) { itemDone = true; renderExtraItemPage(x); return; }
    if (overview.length && extra) $("#itemHead").innerHTML = `<h1>${esc(ITEM)}</h1><p class="muted">아직 시세를 제공하지 않는 재료예요.</p>`;
    return;
  }
  itemDone = true;
  document.title = `${r.item} 시세 - 살피`;
  // 제목 아래 살피 한마디는 빼고 이름만 (같은 말이 아래 예측 띠에 있음)
  $("#itemHead").innerHTML = `
    <div><h1>${esc(r.item)}</h1></div>
    <button type="button" class="item-shop" data-buy="${esc(r.item)}" data-fs="${esc(r.foodspring_url || "")}">사러 가기 →</button>`;
  $("#itemBody").hidden = false;
  $("#itemDash").innerHTML = itemSlide(r, 0);
  drawItemChart($("#itemDash canvas"), r);
  itemScoreLine(r.item);
  renderDetail(r.item);
  renderItemGoods();
  renderItemToc();
}

// 재료 페이지 왼쪽 목차 (인덱스 탭): 누르면 그 칸으로 부드럽게 이동, 스크롤하면 지금 보는 칸을 표시
const ITEM_TOC = [["itemHead", "한눈에 보기"], ["itemDash", "상세 시세"], ["gradeTable", "등급별 값 차이"], ["boardCard", "등락액 / 등락률"], ["forecastCard", "가격 변동 요인"]];
function renderItemToc() {
  const nav = $("#itemToc");
  nav.innerHTML = ITEM_TOC.filter(([id]) => document.getElementById(id)?.innerHTML.trim())   // 내용이 없는 칸(예측 못 한 재료)은 뺌
    .map(([id, name]) => `<a href="#${id}">${name}</a>`).join("");   // 화면 순서 그대로: 한눈에 보기(맨 위 칸) → 시세 → (한우 · 돼지만) 등급별 경락가 → 등락(원 / %) → 요인
  nav.hidden = !nav.children.length;
  itemTocSpy();
}
function itemTocSpy() {
  const links = [...document.querySelectorAll("#itemToc a")];
  let at = 0;
  links.forEach((a, i) => { if (document.getElementById(a.hash.slice(1)).getBoundingClientRect().top <= 160) at = i; });
  links.forEach((a, i) => a.classList.toggle("on", i === at));
}
$("#itemToc").addEventListener("click", (e) => {
  const a = e.target.closest("a");
  if (!a) return;
  e.preventDefault();   // 주소(#…)는 바꾸지 않고 이동만
  document.getElementById(a.hash.slice(1)).scrollIntoView({ behavior: "smooth", block: "start" });
});
addEventListener("scroll", () => { if (!$("#itemToc").hidden) itemTocSpy(); }, { passive: true });

// 나의 가게 왼쪽 목차 (재료 페이지 목차와 같은 흰 카드): 누르면 그 칸으로 부드럽게 이동, 스크롤하면 지금 보는 칸을 표시
// 예상 판매 · 재고 관리는 넓은 화면에서 좌우로 나란히(같은 높이) → 마지막에 누른 쪽을 표시하고, 누른 칸을 잠깐 테두리로 알려 줌
let storeSub = "menuForecast";
// 칸의 화면 위치. 아직 내용이 없어 숨겨진 칸(예: 불러오기 전의 재고 관리)은 위치가 0으로 나와 '지나간 칸'으로 잘못 세지므로 없는 것으로 봄
const storeTop = (id) => {
  const r = document.getElementById(id)?.getBoundingClientRect();
  return r && (r.width || r.height) ? r.top : Infinity;
};
const storeSideBySide = () => Math.abs(storeTop("menuForecast") - storeTop("orderCard")) < 8;
function storeTocSpy() {
  // 가게 이름 · 설명은 내용 칸의 왼쪽 선에 맞춰 위에 두고, 목차는 첫 칸(영수증 분석) 제목 높이에서 시작 → 스크롤하면 위 메뉴줄 아래(86px)에 붙음
  // 좁은 화면(가로 한 줄)은 style.css 의 sticky 를 그대로 씀
  $("#storeToc").style.top = innerWidth > 900 ? `${Math.max(86, $("#receipt .section-head").getBoundingClientRect().top)}px` : "";
  let at = "receipt";
  for (const id of ["receipt", "sales", "menuForecast", "orderCard", "costs"]) {
    if (storeTop(id) > 160) continue;
    if (id === "orderCard" && storeSideBySide() && storeSub !== "orderCard") continue;
    at = id;
  }
  document.querySelectorAll("#storeToc a").forEach((a) => {
    const id = a.hash.slice(1);
    a.classList.toggle("on", id === at);
    if (id === "store") a.classList.toggle("has", at === "menuForecast" || at === "orderCard");   // 작은 목록을 보는 동안 큰 항목은 굵게만
  });
}
$("#storeToc").addEventListener("click", (e) => {
  const a = e.target.closest("a");
  if (!a) return;
  e.preventDefault();   // 주소(#…)는 바꾸지 않고 이동만
  const el = document.getElementById(a.hash.slice(1));
  const sub = a.classList.contains("sub");
  if (sub) {
    storeSub = el.id;
    el.classList.remove("toc-flash"); void el.offsetWidth; el.classList.add("toc-flash");   // 같은 칸을 다시 눌러도 다시 깜빡이게
  }
  (sub && storeSideBySide() ? $("#store") : el).scrollIntoView({ behavior: "smooth", block: "start" });   // 나란히 있으면 제목(우리 가게 내일 준비)부터 보이게
  storeTocSpy();
});
["scroll", "resize"].forEach((t) => addEventListener(t, () => { if (document.body.classList.contains("store-view")) storeTocSpy(); }, { passive: true }));
if (document.body.classList.contains("store-view")) storeTocSpy();

// 재료 페이지 맨 위 재료 이름 아래: 이 재료의 살피 예측률 두 숫자 (/api/forecast-score, 첫 화면 칸과 같은 채점 · 같은 이름)
//   가격 범위 = 실제 값이 살피가 말한 범위 안 · 가격 등락 = 오를지 내릴지
// 12/2: 예전엔 가격 등락만 보여 줘서, 첫 화면(가격 범위 기준)에선 '예측 정확'인 재료가 여기선 '예측이 어려운 재료 27%'로 나왔음
// 숫자마다 3번 이상 채점한 것만 (수산물은 가격 범위만)
// 모양: '살피 예측률  가격 범위 100%  가격 등락 0%' — 이름은 작은 회색, 퍼센트만 크고 굵게 (50% 이상 초록 · 아래 회색), 도형 없이 한 줄
// 횟수(○번 중 ○번)는 글자로 안 쓰고 마우스를 올리면 보임. 둘 다 50% 아래일 때만 뒤에 재료 탓(가격 변동이 큼) 한마디
async function itemScoreLine(name) {
  let s;
  try { s = (await getJSON("/api/forecast-score")).items?.[name]; } catch (e) { return; }
  const box = $("#itemHead > div");   // 맨 위 재료 이름 바로 아래 (비어 있던 자리)
  if (!s || !box) return;
  const parts = [["가격 범위", s.in_range_pct, s.range_n], ...(s.kind === NO_DIR ? [] : [["가격 등락", s.up_down_hit_pct, s.up_down_n]])]
    .filter(([, pct, n]) => pct != null && n >= SCORE_MIN);
  if (!parts.length) return box.insertAdjacentHTML("beforeend", `<p class="item-score muted">정확한 예측을 위한 횟수가 부족해요</p>`);
  const low = parts.every(([, pct]) => pct < 50);
  box.insertAdjacentHTML("beforeend", `<p class="item-score"><span class="t">살피 예측률</span>${parts.map(([word, pct, n]) =>
    `<span class="m${pct < 50 ? " low" : ""}" title="${n}번 중 ${Math.round((n * pct) / 100)}번 맞혔어요">${word}<b>${pct}%</b></span>`).join("")}${
    low ? `<small>가격 변동이 커서 예측이 어려운 재료예요</small>` : ""}</p>`);
}

// 육류 · 수산물 재료 페이지: 대시보드(4주 그래프) · 시세판(조사일별 증감) · 한 달 시세 위치. 예측 칸은 없다는 안내
function renderExtraItemPage(r) {
  document.title = `${r.item} 시세 - 살피`;
  const d = vegShape(r);
  $("#itemHead").innerHTML = `
    <div><h1>${esc(r.item)}</h1><p class="muted">${esc(r.group)}</p></div>
    <button type="button" class="item-shop" data-buy="${esc(r.item)}" data-fs="${esc(r.foodspring_url || "")}">사러 가기 →</button>`;
  $("#itemBody").hidden = false;
  $("#itemDash").innerHTML = extraSlide(r, 0);
  drawExtraItemChart($("#itemDash canvas"), r);
  itemScoreLine(r.item);
  boardItem = { item: r.item, history: d.history, label: `${basisName(r)} ${r.unit}당` };
  renderBoard();
  renderForecast(d.forecast, d.history, r.unit);
  renderItemSummary(d, d.forecast, r.unit);   // 출처는 화면 맨 아래 안내 문구에 있어 따로 적지 않음
  renderGradeTable(r.grade_table);
  renderItemToc();
}

// 등급별 도매 경락가 (한우 · 돼지만, 재료 페이지에만 — 대시보드에는 넣지 않음). 로그인 없이 다 보임
// 등급 카드를 가로 한 줄로: 등급 이름 + 값만. 한우는 [kg당 | 120g | 150g | 200g] 로 1인분 값 보기
// (돼지는 통째(도체) 값이라 1인분으로 나누면 틀린 숫자 → 버튼 없음)
// 한우 1등급 카드만 연두 + '마트에서는 ○원' (맨 위 시세가 KAMIS 1등급 소매가라서). 아래 두 줄로 무슨 값인지 풀이
// 소매가와 견준 '○배' · 나온 양 · 전국 평균 · 내 메뉴 원가율은 뺌 (12/2: 틀리게 읽히거나 사장님이 쓸 수 없는 숫자)
let gradeG = 0;   // 카드 값 단위: 0 = kg당, 그 밖 = 1인분 g (한우만)
function renderGradeTable(t) {
  $("#gradeTable")?.remove();
  const rows = (t?.rows || []).filter((x) => x.price);
  if (!rows.length) return;
  const beef = !!t.compare_grade, g = beef ? gradeG : 0;
  const val = (kg) => won(g ? Math.round((kg * g) / 1000 / 10) * 10 : kg);   // 1인분은 10원 단위
  const name = (x) => (/^\d\+*$/.test(x.grade) ? `${x.grade}등급` : x.grade);   // 1++, 1+, 1, 2 모두 '등급'을 붙여 같은 모양으로 (등외는 그대로)
  const mart = beef && t.retail ? t.retail.price : null;   // 맨 위 시세 (마트 · 정육점 1등급 값, kg당)
  const area = (/\(([^)]+)\)/.exec(t.market || "") || [])[1];   // '협신식품(대구)' → 지역만 '대구 ' (회사 이름은 낯설어서 뺌)
  const areaWord = area ? `${area} ` : "";
  $("#priceBoard").insertAdjacentHTML("beforebegin", `
    <section class="card grade-table" id="gradeTable">
      <div class="grade-head"><div><h3>등급별 값 차이</h3>
        <span>${esc(areaWord)}경매장 도매 값이에요 (${mmdd(t.date)} 경매${beef ? "" : ", 통째 kg당"})</span></div>
        ${beef ? `<div class="g-seg" role="group" aria-label="값 단위">${[0, 120, 150, 200].map((n) =>
          `<button type="button" data-g="${n}" class="${n === g ? "on" : ""}" aria-pressed="${n === g}">${n ? `${n}g` : "kg당"}</button>`).join("")}</div>` : ""}</div>
      <div class="g-cards">${rows.map((x) => {
        const me = mart && x.grade === t.compare_grade;
        return `<div class="${me ? "on" : ""}"><p>${esc(name(x))}</p><b>${val(x.price)}</b>${me ? `<small>마트에서는 ${val(mart)}</small>` : ""}</div>`;
      }).join("")}</div>
      <ul class="g-note">
        ${mart ? `<li>맨 위에 나온 <b>${won(mart)}</b>은 마트, 정육점에서 파는 <b>${esc(t.compare_grade)}등급</b> 값이에요.</li>` : ""}
        ${beef ? "" : `<li>돼지는 부위별이 아니라 <b>통째</b> 값이라, 맨 위 값과 바로 견줄 수 없어요.</li>`}
        <li>도매 값이라 사장님이 사는 값보다 싸요. 등급을 바꾸면 얼마나 달라지는지 볼 때 참고하세요.</li>
      </ul>
    </section>`);
  const seg = $("#gradeTable .g-seg");
  if (seg) seg.onclick = (e) => { const btn = e.target.closest("[data-g]"); if (btn) { gradeG = +btn.dataset.g; renderGradeTable(t); } };
}

function renderItemGoods() {
  const r = byItem(ITEM);
  if (!r || !shopLoaded) return;
  const goods = (shop[ITEM] || []).slice(0, 8);
  $("#itemGoodsWrap").hidden = !goods.length;   // 상품을 못 받으면 위 구매 버튼만 남김
  $("#itemGoods").innerHTML = goods.map((g) => productCard({ item: ITEM, g })).join("");
}

function renderDetail(name) {
  const d = byItem(name);
  if (!d) return;
  boardItem = d;
  renderBoard();
  renderForecast(d.forecast, d.history);
  renderItemSummary(d, d.forecast);
}

// 재료 페이지 맨 위 요약: 가는 선으로 나눈 네 칸 (다음 주 예상 · 시세 · 등락액 · 등락률) — 칸마다 큰 값 하나 + 설명 한 줄
function renderItemSummary(d, f, unit = "kg") {
  const rows = (d.history || []).slice(-BOARD_DAYS), last = rows.at(-1);
  if (!last) return;
  const ok = f && !f.error, v = ok ? verdict(f) : null;
  const next = !ok ? "알 수 없어요" : { up: "오를 것 같아요", down: "내릴 것 같아요", flat: "비슷할 것 같아요" }[v.kind];
  const why = !ok ? "예측할 자료가 부족해요" : gapReason(f, v.kind) || plainReason(f.factors, v.kind) || "뚜렷하게 오르거나 내릴 이유가 없어요";
  const prev = (d.history || []).at(-2);
  const since = last.diff == null ? "직전 거래일 기록이 없어요" : `직전 거래일${prev ? `(${mmdd(prev.date)})` : ""}보다`;   // +145원 · +11.9% 가 무엇과 견준 값인지
  const sign = (x) => (x > 0 ? "+" : x < 0 ? "−" : "");
  const r1 = rate(last);
  const cell = (name, value, note, tone = "") => `<div><small>${name}</small><b class="${tone}">${value}</b><span>${note}</span></div>`;
  $("#itemHead .item-sum")?.remove();
  $("#itemHead").insertAdjacentHTML("beforeend", `<div class="item-sum">
    ${cell("다음 주 예상", next, why, ok && v.kind !== "flat" ? v.kind : "")}
    ${cell("시세", `${won(last.kg_price)}/${esc(unit)}`, ok ? `${fcWhen(f)} 약 ${won(midPrice(f.base_kg_price, f.expected_change_pct))} 예상` : `${mmdd(last.date)} 기준`)}
    ${cell("등락액", last.diff == null ? "-" : `${sign(last.diff)}${number(Math.abs(last.diff))}원`, since, cls(last.diff))}
    ${cell("등락률", r1 == null ? "-" : `${sign(r1)}${Math.abs(r1).toFixed(1)}%`, since, cls(r1))}
  </div>`);
}

// 시세판: 최근 10거래일의 직전 거래일 대비 증감 — 카드 한 장에서 등락액(원) ↔ 등락률(%) 바꿔 보기
const BOARD_DAYS = 10;
let boardItem = null, boardMode = "won";

const rate = (r) => (r.diff == null || r.kg_price === r.diff ? null : (r.diff / (r.kg_price - r.diff)) * 100);
const arrow = (v) => (v > 0 ? "▲" : v < 0 ? "▼" : "");
const number = (v) => Math.round(v).toLocaleString("ko-KR");
// 그래프 값 · 표시: 등락액은 원, 등락률은 %
const boardValue = (r) => (boardMode === "won" ? r.diff : rate(r));
const boardText = (v) => (boardMode === "won" ? `${number(Math.abs(v))}원` : `${Math.abs(v).toFixed(1)}%`);
const boardSigned = (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${boardText(v)}`;

// 눈금 간격: 1 · 2 · 5 × 10ⁿ 중 위아래로 세 칸 안팎이 나오는 값
function boardScale(peak) {
  const raw = (peak || 1) / 3, unit = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * unit).find((v) => v >= raw);
  return { step, top: step * Math.ceil((peak || 1) / step) };
}

function renderBoard() {
  const d = boardItem;
  const rows = (d.history || []).slice(-BOARD_DAYS);
  const last = rows.at(-1);
  if (!last) { $("#priceBoard").innerHTML = `<div class="card board"><p class="muted">최근 거래 기록이 없어요</p></div>`; return; }
  $("#priceBoard").innerHTML = boardCard(d, rows, last);
  const scroll = $("#priceBoard .board-scroll");
  scroll.scrollLeft = scroll.scrollWidth;   // 좁은 화면은 최근 날짜부터 보이게
}
// 토글을 바꾸면 원 ↔ % 전환 (12/3: 두 칸 버튼 → 토글)
$("#priceBoard").addEventListener("change", (e) => {
  if (e.target.id !== "boardSwitch") return;
  boardMode = e.target.checked ? "pct" : "won";
  renderBoard();
  $("#boardSwitch").focus();   // 다시 그려도 키보드 초점이 토글에 남게
});
function boardCard(d, rows, last) {
  const wonMode = boardMode === "won";
  const prev = (d.history || []).at(-2);
  const moved = rows.filter((r) => boardValue(r) != null);
  const ups = moved.filter((r) => r.diff > 0), downs = moved.filter((r) => r.diff < 0);
  const total = (list) => list.reduce((a, r) => a + boardValue(r), 0) / (boardMode === "won" ? 1 : list.length || 1);
  const totalName = boardMode === "won" ? "합계" : "평균";
  const big = [...moved].sort((a, b) => Math.abs(boardValue(b)) - Math.abs(boardValue(a)))[0];
  const change = boardValue(last);

  const { step, top } = boardScale(Math.max(0, ...moved.map((r) => Math.abs(boardValue(r)))));
  const place = (v) => 50 - (v / top) * 50;   // 값 → 위에서부터 %
  const ticks = [];
  for (let v = -top; v <= top + step / 2; v += step) ticks.push(v);
  const tickText = (v) => (v > 0 ? "+" : v < 0 ? "-" : "") + (boardMode === "won" ? number(Math.abs(v)) : `${+Math.abs(v).toFixed(1)}%`);

  const cols = rows.map((r) => {
    const v = boardValue(r);
    if (v == null) return `<div class="board-col"></div>`;
    const h = (Math.abs(v) / top) * 50, kind = v > 0 ? "up" : v < 0 ? "down" : "";
    const bar = kind ? `<i class="board-bar ${kind}" style="top:${v > 0 ? place(v) : 50}%;height:${h}%"></i>` : "";
    const at = v >= 0 ? `bottom:calc(${50 + h}% + 3px)` : `top:calc(${50 + h}% + 3px)`;
    return `<div class="board-col">${bar}<b class="board-val ${kind}" style="${at}">${wonMode ? number(Math.abs(v)) : boardText(v)}</b></div>`;   // 화살표 없이 숫자만 (방향은 색 · 위아래)
  }).join("");

  const days = rows.map((r) => `<div class="board-day ${r === last ? "today" : ""}"><span>${mmdd(r.date)}</span><b>${won(r.kg_price)}</b></div>`).join("");

  return `<div class="card board" id="boardCard">
    <div class="board-head">
      <div>
        <p class="board-label">${esc(d.item)} ${esc(d.label || "도매 kg당")} (${mmdd(last.date)} 기준)</p>
        <p class="board-now"><b>${number(last.kg_price)}<small>원</small></b>
          ${change == null ? "" : `<span><strong class="${cls(change)}">${arrow(change)} ${boardSigned(change)}</strong> 직전 거래일${prev ? `(${mmdd(prev.date)})` : ""} 대비</span>`}</p>
      </div>
      <label class="board-switch"><span class="${wonMode ? "on" : ""}">등락액 (원)</span>
        <input type="checkbox" class="switch" id="boardSwitch" ${wonMode ? "" : "checked"} aria-label="등락률 (%)로 보기">
        <span class="${wonMode ? "" : "on"}">등락률 (%)</span></label>
    </div>
    <div class="board-scroll"><div class="board-inner" style="--days:${rows.length}">
      <div class="board-plot">
        ${ticks.map((v) => `<div class="board-tick ${v === 0 ? "zero" : ""}" style="top:${place(v)}%"><span>${tickText(v)}</span></div>`).join("")}
        <div class="board-cols">${cols}</div>
      </div>
      <div class="board-days">${days}</div>
    </div></div>
    <div class="board-stats">
      <div class="board-stat"><small>상승한 날</small><b>${ups.length}일</b><span>${totalName} ${ups.length ? boardSigned(total(ups)) : "-"}</span></div>
      <div class="board-stat"><small>하락한 날</small><b>${downs.length}일</b><span>${totalName} ${downs.length ? boardSigned(total(downs)) : "-"}</span></div>
      <div class="board-stat"><small>가장 크게 움직인 날</small><b>${big ? `${mmdd(big.date)} <span class="${cls(boardValue(big))}" style="margin:0;font-size:inherit">${arrow(boardValue(big))} ${boardText(boardValue(big))}</span>` : "-"}</b></div>
    </div>
    <p class="board-legend">
      <span><i style="background:var(--up)"></i>상승</span><span><i style="background:var(--down)"></i>하락</span>
    </p></div>`;
}

// 요인 카드 설명 글. 계절 요인은 서버 글(예년 이맘때 ○% 올랐 · 내렸어요)이 화살표와 반대일 수 있음
// (숫자는 '작년 이맘때 움직임' + '이 달의 평소 움직임'을 합친 값인데 글은 앞의 것만 적음) → 그때는 숫자 없이 풀어 씀
// 서버 forecast_model._detail 을 고치면 이 함수는 지워도 됨
function reasonText(x) {
  const t = noDot(x.detail);
  if (!x.factor.startsWith("계절")) return t;
  const said = t.includes("올랐") ? 1 : t.includes("내렸") ? -1 : 0;
  return said * x.effect_pct < 0 ? "해마다 이맘때의 움직임을 반영했어요" : t;
}
function renderForecast(f, history = [], unit = "kg") {
  if (!f || f.error) { $("#forecastCard").innerHTML = ""; return; }
  const v = verdict(f);
  const big = (x) => Math.abs(x.effect_pct) >= 0.5;   // 0.5% 이상 움직이는 요인만 카드로 (−0.1% 가 −2.3% 와 같은 크기 카드로 보이지 않게)
  const reasons = f.factors.filter(isReason);
  // 결론과 같은 쪽 이유를 먼저 (오를 → ▲ 먼저, 떨어질 → ▼ 먼저, 유지 → 합이 큰 쪽 먼저), 같은 쪽 안에서는 큰 것부터
  const lead = { up: 1, down: -1 }[v.kind] ?? (reasons.reduce((s, x) => s + x.effect_pct, 0) >= 0 ? 1 : -1);
  const first = (x) => (x.effect_pct * lead > 0 ? 0 : 1);
  const moved = reasons.filter(big).sort((a, b) => first(a) - first(b) || Math.abs(b.effect_pct) - Math.abs(a.effect_pct));
  const [lo, hi] = f.expected_kg_price_range || [];
  const mid = midPrice(f.base_kg_price, f.expected_change_pct);
  const say = salpiSays(history.map((h) => h.kg_price), f).say;   // 조언은 살피 말풍선과 같은 말 (서버 suggestion 은 이번 주 평균 기준이라 안 씀)
  // 이유 카드는 '이번 주 평균 대비'라 오늘 값이 튄 날엔 한마디(오늘 대비)와 반대 → 그날만 한 줄로 설명
  const w = f.week_change_pct;
  // 참고 상자: 굵은 말(오늘 값이 이번 주 평균보다 비싸요 · 싸요 — 맨 위 요약 · 예측 띠와 같은 말) + 한 문장. 2% 안쪽 차이면 '비싸요 · 싸요'가 아니라 평균 수준으로 돌아온다고 말함
  // '평소'라고 쓰면 아래 '한 달 평균보다 −15%' 와 부딪혀 보여서 무엇과 견주는지 그대로 적음
  const crossNote = w == null ? null
    : v.kind === "down" && w > 0 ? ["오늘 값이 이번 주 평균보다 비싸요", w >= 2 ? "다음 주엔 오늘보다 내리지만 이번 주 평균보다는 비싸요" : "다음 주엔 오늘보다 내려 이번 주 평균 수준으로 돌아와요"]
    : v.kind === "up" && w < 0 ? ["오늘 값이 이번 주 평균보다 싸요", w <= -2 ? "다음 주엔 오늘보다 오르지만 이번 주 평균보다는 싸요" : "다음 주엔 오늘보다 올라 이번 주 평균 수준으로 돌아와요"] : null;
  $("#forecastCard").className = `card forecast-card fc-${v.kind}`;   // up · down 이름은 전체 글자색 규칙과 겹쳐서 fc- 를 붙임
  $("#forecastCard").innerHTML = `
    <div class="fc-summary">
      <p class="dir">${esc(v.text)}</p>
      <p class="tip">${esc(say)}</p>
      ${fcSpark(history, lo, hi, f.week_change_pct != null ? "다음 주" : "7일 뒤")}
      <div class="fc-range">
        <div><small>지금 (${esc(unit)}당)</small><b>${won(f.base_kg_price)}</b></div>
        <i aria-hidden="true">→</i>
        <div><small>${fcWhen(f)} 예상</small><b>${won(mid)} 안팎</b></div>
      </div>
    </div>
    <div class="fc-reasons">
      <div class="fc-hd"><h4>가격 변동 요인</h4><small>다음 주 값에 주는 영향</small></div>
      ${crossNote ? `<p class="fc-note n-${v.kind}"><b>${crossNote[0]}</b><span>${crossNote[1]}</span></p>` : ""}
      <div class="reason-grid">${moved.map((x) => `<div class="reason ${x.effect_pct > 0 ? "r-up" : "r-down"}">
        <span class="reason-icon" aria-hidden="true">${x.effect_pct > 0 ? "▲" : "▼"}</span>
        <div><b>${esc(factorName(x.factor))}</b><small>${esc(reasonText(x))}</small></div>
        <strong>${pct(x.effect_pct)}</strong>
      </div>`).join("") || `<p class="muted">뚜렷하게 오르거나 내릴 이유가 없어요</p>`}</div>
      ${monthRange(history, f.base_kg_price)}
    </div>`;
}

// 최근 2주(거래일) 시세 선 + 오늘에서 7일 뒤(주 평균 모델은 다음 주) 예상 범위(부채꼴)
function fcSpark(history, lo, hi, when = "7일 뒤") {
  const rows = history.slice(-14).filter((r) => r.kg_price > 0);
  if (rows.length < 4 || lo == null || hi == null) return "";
  const vals = [...rows.map((r) => r.kg_price), lo, hi];
  const min = Math.min(...vals), max = Math.max(...vals), pad = (max - min) * 0.12 || 1;
  const W = 300, H = 100, PAST = 200;   // 앞 200칸은 지난 2주, 뒤 100칸은 다음 7일
  const y = (v) => (H - ((v - (min - pad)) / (max - min + 2 * pad)) * H).toFixed(1);
  const x = (i) => ((i / (rows.length - 1)) * PAST).toFixed(1);
  const line = rows.map((r, i) => `${x(i)},${y(r.kg_price)}`).join(" ");
  const last = rows.at(-1).kg_price, mid = (lo + hi) / 2;
  return `<div class="fc-spark">
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="최근 2주 ${won(rows[0].kg_price)}에서 오늘 ${won(last)}, ${when} ${won(Math.round((lo + hi) / 20) * 10)} 안팎 예상">
        <polygon class="band" points="${PAST},${y(last)} ${W},${y(hi)} ${W},${y(lo)}"/>
        <line class="today" x1="${PAST}" x2="${PAST}" y1="0" y2="${H}"/>
        <polyline class="past" points="${line}"/>
        <line class="next" x1="${PAST}" y1="${y(last)}" x2="${W}" y2="${y(mid)}"/>
      </svg>
      <p class="fc-spark-axis"><span>${mmdd(rows[0].date)}</span><span class="t">오늘</span><span>${when}</span></p>
    </div>`;
}

// 최근 한 달(거래일) 최저 · 평균 · 최고와 지금 가격이 그 사이 어디쯤인지
function monthRange(history, now) {
  const prices = history.slice(-22).map((r) => r.kg_price).filter((v) => v > 0);
  if (prices.length < 5 || !now) return "";
  const lo = Math.min(...prices), hi = Math.max(...prices), avg = prices.reduce((a, v) => a + v, 0) / prices.length;
  const at = hi === lo ? 50 : ((now - lo) / (hi - lo)) * 100;
  const where = at >= 70 ? "비싼 편" : at <= 30 ? "싼 편" : "보통";
  const vsAvg = ((now - avg) / avg) * 100;
  const avgAt = hi === lo ? 50 : Math.max(28, Math.min(72, ((avg - lo) / (hi - lo)) * 100));   // 양끝 글자와 겹치지 않게
  return `<div class="month-range">
      <h4>최근 한 달 시세 위치</h4>
      <p class="month-say">지금 가격은 한 달 중 <b class="m-${at >= 70 ? "high" : at <= 30 ? "low" : "mid"}">${where}</b>이에요 (평균보다 ${pct(vsAvg)})</p>
      <div class="month-bar" role="img" aria-label="한 달 최저 ${won(lo)}, 최고 ${won(hi)} 사이에서 지금 ${won(now)}">
        <b class="avg-tick" style="left:${avgAt}%"></b>
        <i style="left:${Math.max(0, Math.min(100, at))}%"><em style="transform:translateX(-${Math.round(Math.max(0, Math.min(100, at)))}%)">지금 ${won(now)}</em></i>
      </div>
      <div class="month-scale">
        <span class="lo"><small>한 달 최저</small>${won(lo)}</span>
        <span class="avg" style="left:${avgAt}%"><small>평균</small>${won(Math.round(avg))}</span>
        <span class="hi"><small>한 달 최고</small>${won(hi)}</span>
      </div>
    </div>`;
}

// ---------------------------------------------------------------
// 판매 기록 입력 (/api/sales, store/sales.py): 하루 메뉴별 홀 · 배달 그릇 수
// 자동 저장: 숫자를 고치고 칸을 벗어나면(Enter · Tab · 다른 곳 누르기) 바로 저장 → 위에 '저장하는 중 / ✓ 저장됨'
// 저장되면 잠깐 뒤 내일 준비 · 원가율을 다시 불러옴 (여러 칸을 연달아 넣어도 한 번만)
// 펼치면 왼쪽 표(메뉴가 많으면 표 안에서 스크롤) + 오른쪽 요약(총 매출 · 그릇 · 홀 / 배달 · 저장 상태). [접기]를 누르면 한 줄 요약
// 빈칸 = 안 넣음, 0 = 안 팔림. 단 이미 저장된 칸을 비우면 0(안 팔림)으로 저장 (흐린 '0'으로 미리 보여 줌)
// 서버와 같은 규칙(0 이상 정수 · 하루 2000그릇 · 60일 전까지)을 먼저 화면에서 확인
// ---------------------------------------------------------------
const SALES_MAX = 2000, SALES_BACK_DAYS = 60;
const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];
// saving: 지금 저장 중인 요청(Promise) · again: 저장 중에 또 고쳐서 끝나면 한 번 더 · failed: 마지막 저장이 실패함
const sales = { today: null, data: null, open: true, saving: null, again: false, failed: false, timer: null, refresh: null, savedAt: null };
const dayShift = (d, n) => { const x = new Date(`${d}T00:00:00`); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
const dayLabel = (d) => `${mmdd(d)} (${WEEKDAY[new Date(`${d}T00:00:00`).getDay()]})`;
const salesSum = (menus, key) => menus.reduce((s, m) => s + (m[key] || 0), 0);
const nowLabel = () => new Date().toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" });

async function salesPut(body) {
  const token = SIGNED_IN ? await freshToken() : null;   // 로그인했으면 판매율 분석 횟수를 셈 (새 날짜만)
  const r = await fetch("/api/sales", { method: "PUT", body: JSON.stringify(body),
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(noDot(out.detail) || "잠시 뒤 다시 해 주세요"), { status: r.status });
  return out;
}

// date 없으면 서버 기준 오늘(한국 시간). open: 표를 펼칠지 (기본 펼침)
async function loadSales(date, open = true) {
  try {
    const d = await getJSON(date ? `/api/sales?date=${date}` : "/api/sales");
    sales.today = d.today || sales.today || d.date;   // 서버가 영업시간으로 정한 '오늘' (자정 넘어 마감 전이면 전날)
    sales.data = d;
    sales.open = open;
    sales.failed = false;
    if (date) sales.savedAt = null;
    renderSales();
  } catch (e) {
    $("#salesCard").innerHTML = `<p class="muted">${loadFail("판매 기록", e)}</p>`;
  }
}

function renderSales() {
  if (salesLocked) return;
  const d = sales.data, isToday = d.date === sales.today;
  $("#sales h2").textContent = isToday ? "오늘 판매 기록" : `${dayLabel(d.date)} 판매 기록`;
  $('#storeToc a[href="#sales"]').textContent = $("#sales h2").textContent;   // 목차 이름도 칸 제목과 같게 (다른 날짜를 보면 같이 바뀜)
  $("#salesBadge").hidden = d.entered || !isToday;
  if (!d.menus.length) {
    $("#salesBadge").hidden = true;   // 메뉴가 없으면 넣을 게 없으니 '아직 안 넣었어요'도 안 띄움
    $("#salesCard").innerHTML = `<p class="muted">판매 중인 메뉴가 없어요. 아래 메뉴별 원가율에서 메뉴를 먼저 추가해 주세요.</p>`;
    return;
  }
  const dayName = dayLabel(d.date);
  const num = (n) => n.toLocaleString("ko-KR");
  if (!sales.open) {   // 접힌 한 줄: 날짜 · 저장 상태 | 총 판매량 | 매출 | 채널별 | [펼치기]
    const hall = salesSum(d.menus, "hall"), deliv = salesSum(d.menus, "delivery");
    const stat = (label, value, cls = "") => `<div class="sf-stat"><span>${label}</span><b class="${cls}">${value}</b></div>`;
    $("#salesCard").innerHTML = `
      <div class="sales-fold-row">
        <div class="sf-day">
          <span class="sf-dot${d.entered ? "" : " empty"}" aria-hidden="true"></span>
          <div><b>${dayName}</b><small class="${d.entered ? "" : "todo"}">${d.entered ? `저장됨${sales.savedAt ? ` ${SEP} ${sales.savedAt}` : ""} ${SEP} 내일 준비 반영` : "아직 안 넣었어요"}</small></div>
        </div>
        ${d.entered ? `${stat("총 판매량", `${num(d.total)}그릇`)}${stat(isToday ? "오늘 매출" : "매출", won(d.sales_won), "money")}
          ${stat("판매 방식", `홀 ${num(hall)} ${SEP} 배달 ${num(deliv)}`)}` : ""}
        <button class="sales-unfold" type="button" data-sales="unfold" aria-expanded="false" aria-controls="salesCard" aria-label="판매 기록 펼치기" title="펼치기">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>
      </div>`;
    return;
  }
  const min = dayShift(sales.today, -SALES_BACK_DAYS);
  const cell = (m, key, label) => `<input class="sales-in" type="text" inputmode="numeric" autocomplete="off" maxlength="4"
      data-mid="${m.menu_id}" data-key="${key}" value="${m[key] ?? ""}" placeholder="${m[key] != null ? "0" : "-"}" aria-label="${esc(m.name)} ${label} 그릇 수">`;
  $("#salesCard").innerHTML = `
    <div class="sales-bar">
      <div class="sales-bar-left"><div class="sales-when"><label class="sales-date"><span class="sales-day-label">${isToday ? "오늘" : `${WEEKDAY[new Date(`${d.date}T00:00:00`).getDay()]}요일`}</span>
        <input type="date" id="salesDate" value="${d.date}" min="${min}" max="${sales.today}" aria-label="날짜 고르기"></label>
        <span class="sales-hours" title="마감이 자정을 넘기면 새벽 판매도 전날 영업일로 들어가요"><span>영업</span>
          ${timePick("salesOpen", d.open_time || "11:00", "개점")}<i>~</i>
          ${timePick("salesClose", d.close_time || "21:00", "마감")}</span></div></div>
      <div class="sales-bar-right">
        <button class="sales-unfold" type="button" data-sales="fold" aria-expanded="true" aria-controls="salesCard" aria-label="판매 기록 접기" title="접기">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg></button>
      </div>
    </div>
    <div class="sales-split">
      <div class="sales-left">
        <div class="sales-scroll">
          <table class="sales-grid">
            <thead><tr><th scope="col">메뉴</th>
              <th scope="col">홀 판매</th><th scope="col">배달 판매</th><th scope="col" class="num">합계</th><th scope="col" class="num rev">매출</th></tr></thead>
            <tbody>${d.menus.map((m) => `<tr data-mid="${m.menu_id}">
              <th scope="row">${esc(m.name)}<small>${won(m.price)}</small></th>
              <td data-label="홀">${cell(m, "hall", "홀 판매")}</td><td data-label="배달">${cell(m, "delivery", "배달 판매")}</td><td class="num sales-sum" data-sum="${m.menu_id}"></td>
              <td class="num rev" data-rev="${m.menu_id}"></td>
            </tr>`).join("")}</tbody>
          </table>
        </div>
      </div>
      <aside class="sales-panel" aria-label="판매 요약">
        <div class="sales-status" id="salesStatus" role="status" aria-live="polite"></div>
        <p class="sp-label">${isToday ? "오늘" : dayLabel(d.date)} 총 매출</p>
        <p class="sp-money" id="spMoney">0원</p>
        <p class="sp-bowls" id="spBowls">총 0그릇 판매</p>
        <dl class="sp-channels" id="spChannels"></dl>
        <div class="sp-margin" id="spMargin"></div>
      </aside>
    </div>`;
  salesTotals();
  // 안 넣은 날: 초록 칸 맨 위 주황 칩 하나로 알림 (제목 옆 배지는 넓은 화면에서 숨김 — 같은 말이 두 번 나오지 않게)
  salesStatus(d.entered ? "saved" : isToday ? "last" : "", d.entered ? sales.savedAt : null);
}

// 오른쪽 요약 맨 위 상태 칩: 저장하는 중 · ✓ 저장됨 · 저장 못 함(다시 시도) · 아직 안 넣었어요(주황, 마지막으로 넣은 날)
function salesStatus(kind, time) {
  const el = $("#salesStatus");
  if (!el) return;
  el.className = `sales-status ${kind}`;
  el.title = kind === "saved" && time ? `${time} 저장` : "";
  el.hidden = !kind;
  el.innerHTML = kind === "saving" ? "저장하는 중…"
    : kind === "saved" ? `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>${dayLabel(sales.data.date)} 저장됨`
    : kind === "failed" ? `저장 못 했어요 <button type="button" class="sales-retry" data-sales="retry">다시 시도</button>`
    : kind === "last" ? `아직 안 넣었어요${sales.data.last_sales_date ? ` ${SEP} 마지막 ${dayLabel(sales.data.last_sales_date)}` : ""}`
    : "";
}

// 칸 값 읽기: "" → null(안 넣음), 숫자가 아니면 NaN
const salesVal = (el) => { const v = el.value.trim(); return v === "" ? null : /^\d+$/.test(v) ? +v : NaN; };
const savedVal = (el) => sales.data.menus.find((m) => String(m.menu_id) === el.dataset.mid)?.[el.dataset.key] ?? null;
// 저장될 값: 이미 저장된 칸을 비우면 0 (안 팔림), 처음부터 빈칸이면 null (안 넣음)
const effVal = (el) => { const v = salesVal(el); return v === null && savedVal(el) !== null ? 0 : v; };

// 메뉴별 합계 칸 + 오른쪽 요약(총 매출 · 그릇 · 홀 / 배달)을 입력하는 대로 다시 계산
function salesTotals() {
  const num = (n) => n.toLocaleString("ko-KR");
  const ch = { hall: { n: 0, won: 0 }, delivery: { n: 0, won: 0 } };
  sales.data.menus.forEach((m) => {
    const row = {};
    ["hall", "delivery"].forEach((key) => {
      const el = document.querySelector(`#salesCard .sales-in[data-mid="${m.menu_id}"][data-key="${key}"]`);
      const v = el ? effVal(el) : m[key] ?? null;
      row[key] = v;
      if (Number.isFinite(v)) { ch[key].n += v; ch[key].won += v * m.price; }
    });
    const s = $(`#salesCard [data-sum="${m.menu_id}"]`);
    if (s) {
      const any = row.hall !== null || row.delivery !== null;
      s.textContent = any ? num((Number.isFinite(row.hall) ? row.hall : 0) + (Number.isFinite(row.delivery) ? row.delivery : 0)) : "-";
    }
    // 메뉴별 매출 = (홀 + 배달) × 판매가 — 단가 칸 자리에 (단가는 메뉴 이름 옆에 작게)
    const r = $(`#salesCard [data-rev="${m.menu_id}"]`);
    if (r) {
      const n = (Number.isFinite(row.hall) ? row.hall : 0) + (Number.isFinite(row.delivery) ? row.delivery : 0);
      r.textContent = n > 0 ? won(n * m.price) : "-";   // 0그릇(안 팔림)이면 0원 대신 '-'
    }
    $(`#salesCard tr[data-mid="${m.menu_id}"]`)?.classList.toggle("has", row.hall !== null || row.delivery !== null);
  });
  const bowls = ch.hall.n + ch.delivery.n, money = ch.hall.won + ch.delivery.won;
  $("#spMoney").innerHTML = `${num(Math.round(money))}<small>원</small>`;   // 숫자는 크게, '원'은 작게
  $("#spBowls").innerHTML = `총 <b>${num(bowls)}그릇</b> 판매`;
  // 홀 / 배달 한 줄: 이름 | 그릇 | 금액 — 세 칸으로 줄 맞춤
  const line = (label, c, cls = "") => `<div class="${cls}"><dt>${label}</dt><dd>${num(c.n)}<span class="unit">그릇</span></dd><dd class="won">${won(c.won)}</dd></div>`;
  $("#spChannels").innerHTML = line("홀", ch.hall) + line("배달", ch.delivery, "deliv");
  salesMargin(money, sales.data.menus.map((m) => {
    const v = (key) => { const el = document.querySelector(`#salesCard .sales-in[data-mid="${m.menu_id}"][data-key="${key}"]`); const x = el ? effVal(el) : m[key]; return Number.isFinite(x) ? x : 0; };
    return { id: m.menu_id, n: v("hall") + v("delivery") };
  }));
}

// 현재 마진 = 총 매출 − 재료비(그릇 × 1인분 재료비) − 고정 비용 하루 몫 − 카드 수수료 · 부가세 어림 (마이페이지 '가게 비용'과 같은 규칙, costCalc)
//   고정 비용 하루 몫 = (고정 + 판매 비용 추가 항목 + 배달 비용) 한 달 합 ÷ 한 달 영업일 — 하루가 끝나기 전에는 마이너스일 수 있음
function salesMargin(money, rows) {
  const el = $("#spMargin");
  if (!el) return;
  const c = load(COST_KEY(), null) ? costs() : { ...COST_DEFAULT, ...(readLogin()?.profile?.costs || {}) };
  const k = costCalc(c);
  if (!k.days || !k.fixed) {
    el.innerHTML = `<p class="sp-label">현재 마진</p><p class="sp-m-empty">임대료, 인건비 같은 가게 비용을 넣으면<br>오늘 얼마 남는지 계산해 드려요</p>
      <button type="button" class="sp-m-btn" data-sales="costs">가게 비용 넣기 ›</button>`;
    return;
  }
  // 판매를 아직 안 넣었으면 하루 고정 비용만 빠져 큰 마이너스가 뜨므로 숫자 대신 안내
  if (!rows.some((r) => r.n > 0)) {
    el.innerHTML = `<p class="sp-label">현재 마진</p><p class="sp-m-empty">판매 기록을 넣으면<br>오늘 얼마 남는지 보여 드려요</p>`;
    return;
  }
  const W = 10000, n = (v) => +v || 0;
  const per = sales.costPer || {};
  const material = rows.reduce((s, r) => s + r.n * n(per[r.id]), 0);
  const noCost = rows.some((r) => r.n > 0 && per[r.id] == null);
  const extra = c.extra.filter((x) => extraSec(x) === "sale").reduce((s, x) => s + n(x.v), 0);
  const daily = (k.fixed + extra + k.deliv) * W / k.days;
  const card = c.card == null ? money * 0.012 : n(c.card) * W / k.days;
  const vat = c.tax === "simple" ? money * 0.015 : Math.max(0, money - material) / 11;
  const margin = money - material - daily - card - vat;
  const r0 = (v) => Math.round(v).toLocaleString("ko-KR");
  const row = (label, v) => `<div><dt>${label}</dt><dd>−${r0(v)}원</dd></div>`;
  // 빠지는 돈 세 줄은 평소엔 접어 둠 (큰 숫자 하나만), 입력할 때마다 다시 그려도 펼친 상태는 그대로
  const open = el.querySelector(".sp-m-more")?.open;
  el.innerHTML = `<p class="sp-label">현재 마진</p>
    <p class="sp-money sp-m-val${margin < 0 ? " minus" : ""}">${margin < 0 ? "−" : ""}${r0(Math.abs(margin))}<small>원</small></p>
    <details class="sp-m-more"${open ? " open" : ""}><summary>어떻게 계산했나요</summary>
      <dl class="sp-m-rows">${row("재료비", material)}${row("고정비", daily)}${row("수수료와 세금", card + vat)}</dl>
      ${noCost ? `<p class="sp-m-note">재료비를 모르는 메뉴는 빼고 계산했어요</p>` : ""}
    </details>`;
}

// 저장된 값과 다르고 규칙에 맞는 칸만 → [{menu_id, hall, delivery}] (안 바뀐 쪽은 null = 그대로)
function salesChanges() {
  const items = {};
  document.querySelectorAll("#salesCard .sales-in").forEach((el) => {
    const v = effVal(el);
    if (v === null || Number.isNaN(v) || v > SALES_MAX || v === savedVal(el)) return;
    (items[el.dataset.mid] ||= { menu_id: +el.dataset.mid, hall: null, delivery: null })[el.dataset.key] = v;
  });
  return Object.values(items);
}
const salesPending = () => !!sales.data && sales.open && (salesChanges().length > 0 || !!sales.saving);

// 고친 칸 저장. 저장 중에 또 고치면 끝난 뒤 한 번 더. 끝나면 내일 준비 · 원가율을 잠깐 뒤 한 번만 다시 불러옴
async function autoSave() {
  clearTimeout(sales.timer);
  if (sales.saving) { sales.again = true; return sales.saving; }
  const items = salesChanges();
  if (!items.length) return;
  const date = sales.data.date;
  salesStatus("saving");
  sales.saving = salesPut({ date, items }).then((r) => {
    if (sales.data.date !== date) return;   // 저장 중에 다른 날로 옮김
    sales.data = r;
    sales.failed = false;
    $("#salesBadge").hidden = r.entered || r.date !== sales.today;
    $("#salesCard .sales-err")?.remove();
    // 이제 저장된 칸은 비우면 0이 됨 → 흐린 '0'으로 미리 보여 줌
    document.querySelectorAll("#salesCard .sales-in").forEach((el) => { el.placeholder = savedVal(el) !== null ? "0" : "-"; });
    sales.savedAt = nowLabel();
    salesStatus("saved", sales.savedAt);
    clearTimeout(sales.refresh);
    sales.refresh = setTimeout(() => { loadDemand(); loadCosts(false); }, 1500);
  }).catch((e) => {
    sales.failed = true;
    $("#salesBadge").hidden = sales.data.entered || sales.data.date !== sales.today;   // 미리 내린 배지 되돌림
    salesStatus("failed");
    salesMsg(e.status === 402 ? `${e.message} (이미 넣은 날짜는 계속 고칠 수 있어요)` : e.message);
  }).finally(() => {
    sales.saving = null;
    if (sales.again && !sales.failed) { sales.again = false; autoSave(); }
    sales.again = false;
  });
  return sales.saving;
}

// 날짜를 옮기거나 접기 전에: 고친 게 있으면 먼저 저장. 실패하면 넘어갈지 물어봄
async function salesFlush() {
  if (!sales.data || !sales.open) return true;
  await autoSave();
  if (sales.saving) await sales.saving;
  return !sales.failed || confirm("저장하지 못한 숫자가 있어요. 저장하지 않고 넘어갈까요?");
}

function salesMsg(text) {
  $("#salesCard .sales-err")?.remove();
  $("#salesCard").insertAdjacentHTML("afterbegin", `<p class="sales-err" role="alert">${esc(text)}</p>`);
}

// 칸을 벗어날 때: 규칙에 안 맞으면 표시만 하고 저장 안 함 · 저장된 칸을 비웠으면 0으로 채우고 저장
function salesLeave(el) {
  const v = salesVal(el);
  if (Number.isNaN(v) || v > SALES_MAX) {
    el.classList.add("bad");
    return salesMsg(`${el.getAttribute("aria-label")}: 0부터 ${SALES_MAX.toLocaleString("ko-KR")} 사이 숫자로 넣어 주세요`);
  }
  if (v === null && savedVal(el) !== null) el.value = "0";
  if (!salesChanges().length) return;
  // 저장이 몇 초 걸려서, 숫자를 넣자마자 제목 옆 '아직 안 넣었어요'를 내림 (실패하면 autoSave 가 되돌림)
  if (sales.data.date === sales.today && v) $("#salesBadge").hidden = true;
  salesStatus("saving");
  clearTimeout(sales.timer);
  sales.timer = setTimeout(autoSave, 300);   // Enter 로 여러 칸을 빠르게 넘어가도 한 번에 묶어 저장
}

// [접기] · [펼치기] · 저장 못 했을 때 [다시 시도]
$("#salesCard").addEventListener("click", async (e) => {
  const act = e.target.closest("[data-sales]")?.dataset.sales;
  if (act === "retry") { sales.failed = false; autoSave(); }
  if (act === "fold" && await salesFlush()) { sales.open = false; renderSales(); $('#salesCard [data-sales="unfold"]')?.focus(); }
  if (act === "unfold") { sales.open = true; renderSales(); $("#salesCard .sales-in")?.focus(); }
  if (act === "costs") openMypage();   // 마이페이지 첫 화면에 가게 비용 칸
});
// 영업시간 고르기: '시:분'(10분 단위) 목록 하나 — 칸 어디를 눌러도 시 · 분이 함께 뜸, 오전 · 오후 없음
// (12/1: 예전엔 시 · 분 목록이 따로라 두 번 눌러야 했음 · 그 전엔 시계 그림을 눌러야 뜨던 type=time)
const p2 = (n) => String(n).padStart(2, "0");
function timePick(id, v, label) {
  const [h, m] = v.split(":").map(Number), cur = `${p2(h || 0)}:${p2(Math.floor((m || 0) / 10) * 10)}`;
  const opts = Array.from({ length: 144 }, (_, i) => `${p2(Math.floor(i / 6))}:${p2((i % 6) * 10)}`);
  return `<select class="time-pick" id="${id}" aria-label="${label} 시각">${opts.map((t) => `<option${t === cur ? " selected" : ""}>${t}</option>`).join("")}</select>`;
}
const timeVal = (id) => $(`#${id}`).value;
// 영업시간 저장 → 영업일 기준 '오늘'이 바뀌면(자정 넘어 마감으로 바꿈 등) 그날로 다시 불러옴
async function salesHours() {
  const o = timeVal("salesOpen"), c = timeVal("salesClose"), d = sales.data;
  try {
    const r = await sendJSON("/api/sales/hours", "PUT", { open: o, close: c });
    const was = sales.today;
    Object.assign(d, { open_time: r.open_time, close_time: r.close_time });
    sales.today = r.today;
    if (r.today !== was && d.date === was && await salesFlush()) loadSales(r.today, true);
  } catch (err) {
    $("#salesOpen").outerHTML = timePick("salesOpen", d.open_time || "11:00", "개점"); $("#salesClose").outerHTML = timePick("salesClose", d.close_time || "21:00", "마감");
    salesMsg(err.message);
  }
}
$("#salesCard").addEventListener("change", async (e) => {
  if (e.target.classList.contains("sales-in")) return salesLeave(e.target);
  if (e.target.closest(".time-pick")) return salesHours();
  if (e.target.id !== "salesDate") return;
  const day = e.target.value;
  if (!day || day === sales.data.date) return;
  if (day > sales.today || day < dayShift(sales.today, -SALES_BACK_DAYS)) {
    e.target.value = sales.data.date;
    return salesMsg(`오늘부터 ${SALES_BACK_DAYS}일 전까지만 넣을 수 있어요`);
  }
  // 저장과 불러오기가 몇 초 걸려서, 그동안 날짜 칸만 바뀌고 표는 전날 것이 남아 있음 → 그 사이 넣은 숫자가 엉뚱한 날에 저장되던 문제
  // 새 날짜 표가 뜰 때까지 표를 흐리게 하고 칸을 잠금
  $("#salesCard").classList.add("switching");
  document.querySelectorAll("#salesCard .sales-in").forEach((el) => { el.disabled = true; });
  if (await salesFlush()) await loadSales(day, true);
  else e.target.value = sales.data.date;
  $("#salesCard").classList.remove("switching");
  document.querySelectorAll("#salesCard .sales-in").forEach((el) => { el.disabled = false; });
});
$("#salesCard").addEventListener("input", (e) => {
  if (!e.target.classList.contains("sales-in")) return;
  e.target.value = e.target.value.replace(/[^\d]/g, "");   // 숫자만 (음수 · 소수점 · 글자는 들어가지 않게)
  e.target.classList.remove("bad");
  salesTotals();
});
$("#salesCard").addEventListener("focusin", (e) => { if (e.target.classList.contains("sales-in")) e.target.select(); });
// Enter: 다음 칸으로 (홀 → 배달 → 다음 메뉴 홀). 칸을 벗어나면서 저장됨. 마지막 칸이면 칸에서 나감
$("#salesCard").addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || !e.target.classList.contains("sales-in")) return;
  e.preventDefault();
  const all = [...document.querySelectorAll("#salesCard .sales-in")];
  const next = all[all.indexOf(e.target) + 1];
  if (next) next.focus(); else e.target.blur();
});
// 칸에 숫자를 넣고 칸을 벗어나기 전에 창을 닫으려 하면 물어봄
addEventListener("beforeunload", (e) => { if (salesPending()) e.preventDefault(); });

// ---------------------------------------------------------------
// 우리 가게 내일 준비 (판매 기록 → 예상 그릇 수 → 재료 필요량 · 발주)
// ---------------------------------------------------------------
// 수량 표시는 모든 재고 화면이 같은 규칙: 개 · 모는 정수, kg · L은 소수점 한 자리 (.0은 지움). up = 주문량처럼 모자라지 않게 올림
const COUNT_UNITS = ["개", "모"];
const qtyNum = (v, unit, up) => (COUNT_UNITS.includes(unit) ? (up ? Math.ceil(v - 1e-9) : Math.round(v)) : +(+v).toFixed(1));
const qty = (v, unit, up) => `${qtyNum(v, unit, up)}${unit}`;
// 메뉴별 재료 양: 1kg · 1L 아래는 g · ml로 (10 단위), 개 · 모는 모자라지 않게 올림
function ingQty(v, unit) {
  if (unit === "개" || unit === "모") return `${Math.ceil(v)}${unit}`;
  if ((unit === "kg" || unit === "L") && v < 1) return `${Math.max(10, Math.round(v * 100) * 10)}${unit === "kg" ? "g" : "ml"}`;
  return `${(+v).toFixed(1)}${unit}`;
}

// 가장 영향이 큰 이유 한 줄 (factors: 0.05 = 평소보다 +5%)
function demandReason(factors) {
  const [name, v] = Object.entries(factors).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0] || [];
  if (name === "휴무일") return "가게 쉬는 날이에요";
  if (v == null || Math.abs(v) < 0.02) return "평소와 비슷하게 팔릴 날이에요";
  const p = Math.round(Math.abs(v) * 100);
  if (name === "최근 2주 흐름") return `최근 2주 판매가 그 전보다 ${p}% ${v > 0 ? "늘었어요" : "줄었어요"}`;
  if (name.endsWith("요일") || name === "공휴일") return `${name}은 평소보다 ${p}% ${v > 0 ? "많이" : "적게"} 팔려요`;
  return `${name} 영향으로 평소보다 ${p}% ${v > 0 ? "많이" : "적게"} 팔릴 것 같아요`;   // 학습 모델 이유 (기온 · 삼성 홈경기 · 월급날 무렵 등)
}

// 카드 안에 들어갈 짧은 이유 (예: "금요일 +16%")
function demandShort(factors) {
  const [name, v] = Object.entries(factors).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0] || [];
  if (name === "휴무일") return "가게 쉬는 날";
  if (v == null || Math.abs(v) < 0.02) return "평소와 비슷";
  return `${name} ${v > 0 ? "+" : "−"}${Math.round(Math.abs(v) * 100)}%`;
}

const weekday = (s) => "일월화수목금토"[new Date(`${s}T00:00:00`).getDay()];

// 내일 예상이 평소(최근 14일 평균)와 얼마나 다른지 한눈에 (3% 안쪽은 비슷하다고 봄)
function usualChip(predicted, usual) {
  const diff = predicted - usual;
  if (Math.abs(diff) < usual * 0.03) return `<span class="demand-chip">평소 수준</span>`;
  return diff > 0
    ? `<span class="demand-chip up">평소 +${diff}</span>`
    : `<span class="demand-chip down">평소 −${-diff}</span>`;
}

async function loadDemand() {
  let d;
  try {
    d = await getJSON("/api/demand", { auth: true });
  } catch (e) {
    if (e.status === 402) return showSalesLock();
    $("#storeBasis").textContent = "";
    $("#orderCard").hidden = true;
    $("#menuForecast").innerHTML = `<p class="muted">${loadFail("판매 기록", e)}</p>`;
    return;
  }
  // 판매 기록이 없을 때: '불러오는 중' 글자를 지우고 빈 재고 칸은 숨김
  if (d.error) { $("#storeBasis").textContent = ""; $("#orderCard").hidden = true; $("#menuForecast").innerHTML = `<p class="muted">${esc(d.error)}</p>`; return; }
  $("#orderCard").hidden = false;
  const day = `${mmdd(d.target_date)}(${d.target_weekday})`;
  // 메뉴끼리 그릇 수를 막대 높이로 비교할 수 있게 같은 눈금을 씀 (위 여백은 숫자 자리)
  const max = Math.max(...d.menus.flatMap((m) => [m.predicted, ...m.recent.map((x) => x.qty)]), 1) * 1.2;
  $("#storeBasis").textContent = `판매 기록 ${mmdd(d.last_sales_date)}까지${d.sales_days < 7 ? " (기록이 적어 정확하지 않아요)" : ""}`;   // spec F10 예외 D
  $("#storeBasis").title = d.method;
  // 메뉴별 숫자 카드: 많이 팔릴 순서로 한 줄에
  const menus = [...d.menus].sort((a, b) => b.predicted - a.predicted);
  $("#menuForecast").innerHTML = `
    <div class="prep-head">
      <h3>내일 ${day}${d.is_holiday ? " (공휴일)" : ""} 예상 판매
        <span>${d.is_open ? `모두 <b>${d.total_predicted}그릇</b>` : "가게 쉬는 날이에요"}</span></h3>
      <button class="order-all demand-all" type="button">근거 모두 보기</button>
    </div>
    <div class="dm-cards">${menus.map((m) => {
      const pct = (v) => (v / max) * 100;
      const usual = Math.round(m.recent.reduce((s, x) => s + x.qty, 0) / (m.recent.length || 1));
      const bars = m.recent.map((x) => {
        const wd = weekday(x.date);
        return `<span title="${mmdd(x.date)}(${wd}) ${x.qty}그릇"><i class="${wd === d.target_weekday ? "same" : ""}" style="height:${pct(x.qty)}%"></i></span>`;
      }).join("");
      return `<div class="demand-item">
        <button class="order-row dm-card" type="button" aria-expanded="false" aria-controls="demand-${m.menu_id}">
          <span class="dm-name">${esc(m.menu)}<i class="order-arrow" aria-hidden="true"></i></span>
          <b class="dm-num">${m.predicted}<small>그릇</small></b>
          ${d.is_open ? usualChip(m.predicted, usual) : ""}
        </button>
        <div class="demand-detail" id="demand-${m.menu_id}" hidden>
          <p class="dm-why" title="${esc(demandReason(m.factors))}"><b>${esc(demandShort(m.factors))}</b><small>예상 ${m.range[0]} ~ ${m.range[1]}그릇</small></p>
          <div class="spark" role="img" aria-label="${esc(m.menu)} 평소 ${usual}그릇, 내일 예상 ${m.predicted}그릇">
            ${bars}<span title="내일 예상 ${m.predicted}그릇 (${m.range[0]} ~ ${m.range[1]})"><i class="next" style="height:${pct(m.predicted)}%"></i></span>
            <div class="spark-usual" style="bottom:${pct(usual)}%"><em>평소 ${usual}</em></div>
          </div>
          <p class="demand-legend"><span><i class="same"></i>지난 ${d.target_weekday}요일</span><span><i class="next"></i>내일</span></p>
          ${m.ingredients?.length && m.predicted ? `<div class="dm-ing"><h4>내일 필요한 재료</h4>
            <ul>${m.ingredients.map((g) => `<li><span>${esc(cleanName(g.item))}</span><b>${ingQty(g.qty, g.unit)}</b></li>`).join("")}</ul></div>` : ""}
        </div>
      </div>`;
    }).join("")}</div>`;
  $("#orderCard").innerHTML = `
    <div class="prep-head">
      <h3>재고 관리 <span>주문할 재료 <b>${d.items.filter((i) => i.order_qty > 0).length}개</b></span></h3>
      <span class="prep-btns"><button class="order-all stock-edit" type="button">재고 입력</button>
        <button class="order-all stock-all" type="button">근거 모두 보기</button></span>
    </div>
    <div class="stock-cols">${orderGroups(d.items).map((g) => `<section class="stock-col ${g.key}">
      <h4>${g.title}${g.note ? `<small>${g.note}</small>` : ""}</h4>
      <div class="stock-list">${g.items.map((i) => orderItem(i, g.key)).join("")}</div>
    </section>`).join("")}</div>
    <p class="order-foot">주문량 = 입고까지 필요량 + 여유 10% − 재고</p>`;
  requestAnimationFrame(fitStockLists);
}

// 재고 관리 칸마다 재료 5개 높이까지만 보이고 나머지는 칸 안에서 스크롤
// (실제 줄 높이를 재서 맞춤 · 화면이 숨겨져 있어 못 재면 CSS 기본 높이를 씀)
function fitStockLists() {
  document.querySelectorAll(".stock-list").forEach((l) => {
    const sixth = l.children[5];
    // 폰(700px 이하)은 칸 안 스크롤 없이 내용만큼 칸을 늘림 (12/3: 높이만 묶고 스크롤을 꺼서 글이 칸 밖으로 넘쳐 아래 칸과 겹쳤음)
    l.style.maxHeight = !IS_PHONE() && sixth && sixth.offsetTop ? `${sixth.offsetTop}px` : "";
  });
}
window.addEventListener("resize", () => requestAnimationFrame(fitStockLists));

// 표의 판단을 사장님이 움직일 순서로 묶음 (빈 묶음은 숨김)
function orderGroups(items) {
  const rising = (i) => i.decision === "지금 사기" && i.price_change_pct >= 2;
  return [
    { key: "first", title: "먼저 사기", note: "시세가 오를 수 있어요", items: items.filter(rising) },
    { key: "normal", title: "평소대로 주문", note: "다음 입고 전에 모자라요", items: items.filter((i) => i.decision === "지금 사기" && !rising(i)) },
    { key: "split", title: "조금만 사기", note: "시세가 내릴 수 있어요", items: items.filter((i) => i.decision === "나눠 사기") },
    { key: "wait", title: "이번엔 안 사도 돼요", note: "재고가 충분해요", items: items.filter((i) => i.decision === "기다리기") },
  ].filter((g) => g.items.length);
}

function orderItem(i, key) {
  const change = i.price_change_pct;
  const chip = key === "first" || key === "split"
    ? `<span class="demand-chip ${change > 0 ? "up" : "down"}">다음 주 ${change > 0 ? "+" : "−"}${Math.abs(Math.round(change))}%</span>` : "<span></span>";
  const buy = i.order_qty > 0;
  return `<div class="order-item">
    <button class="order-row stock-row" type="button" aria-expanded="false" aria-controls="order-${i.item_id}">
      <span class="order-name">${esc(i.item)}<small>재고 ${qty(i.on_hand, i.unit)}</small></span>
      ${chip}
      <b>${buy ? qty(i.order_qty, i.unit, true) : "충분"}</b>
      <i class="order-arrow" aria-hidden="true"></i>
    </button>
    <div class="order-detail" id="order-${i.item_id}" hidden>
      <dl>
        <div><dt>내일 필요</dt><dd>${qty(i.need_target, i.unit, true)}</dd></div>
        <div><dt>재고</dt><dd>${qty(i.on_hand, i.unit)}</dd></div>
      </dl>
    </div>
  </div>`;
}

const setOpen = (b, open) => { b.setAttribute("aria-expanded", open); b.nextElementSibling.hidden = !open; };

// 메뉴를 누르면 지난 판매 그래프를 펼침
// 맨 위 버튼은 메뉴 전체를 펴고 접음
$("#menuForecast").onclick = (e) => {
  const rows = [...$("#menuForecast").querySelectorAll(".order-row")];
  const row = e.target.closest(".order-row");
  if (row) setOpen(row, row.getAttribute("aria-expanded") !== "true");
  else if (e.target.closest(".demand-all")) {
    const open = rows.some((b) => b.getAttribute("aria-expanded") !== "true");
    rows.forEach((b) => setOpen(b, open));
  } else return;
  $(".demand-all").textContent = rows.every((b) => b.getAttribute("aria-expanded") === "true") ? "모두 접기" : "근거 모두 보기";
};

// 재료를 누르면 계산 근거를 펼침 · 맨 위 버튼은 전체를 펴고 접음
$("#orderCard").onclick = (e) => {
  if (e.target.closest(".stock-edit")) { openStock(); return; }
  const rows = [...$("#orderCard").querySelectorAll(".order-row")];
  const row = e.target.closest(".order-row");
  if (row) setOpen(row, row.getAttribute("aria-expanded") !== "true");
  else if (e.target.closest(".stock-all")) {
    const open = rows.some((b) => b.getAttribute("aria-expanded") !== "true");
    rows.forEach((b) => setOpen(b, open));
  } else return;
  $(".stock-all").textContent = rows.every((b) => b.getAttribute("aria-expanded") === "true") ? "모두 접기" : "근거 모두 보기";
};

// 재고 입력 (/api/inventory): 탭(야채 · 과일 · 수산물 · 육류 · 기타)마다 남은 양을 고쳐 저장 → 주문량 다시 계산
// - 숫자 칸을 눌러 바로 고침 (kg · L · 모는 소수 한 자리 · 개는 정수). 영수증을 저장하면 산 만큼 자동으로 늘어남
// - [+ 야채 추가]: 검색 → 고르기 → 남은 양 · [편집]: 직접 넣은 재료(메뉴에 안 쓰는 것)만 − 로 뺌
// - 2주 넘게 안 고친 재료는 주황 점 + "23일 전"
const STOCK_TABS = [["야채", "지금 남은 양을 고쳐 주세요"], ["과일", "지금 남은 양을 고쳐 주세요"], ["수산물", "지금 남은 양을 고쳐 주세요"],
  ["육류", "지금 남은 양을 고쳐 주세요"], ["기타", "양념, 곡류, 가공 재료예요"]];
const STOCK_TAB_OF = { 채소: "야채", 과일: "과일", 수산: "수산물", 수산물: "수산물", 육류: "육류" };   // items.category → 탭 (나머지는 기타)
const stockTab = (c) => STOCK_TAB_OF[c] || "기타";
const stockStep = (u) => (COUNT_UNITS.includes(u) ? "1" : "0.1");
const stockFix = (v, u) => qtyNum(v, u);
let stock = null;   // { items, catalog, tab, edit, adding }
function stockAgo(s) {
  if (!s) return { text: "입력 전", old: false };
  const d = Math.floor((Date.now() - Date.parse(s)) / 86400000);
  return { text: d < 1 ? "오늘" : `${d}일 전`, old: d > 14 };
}

async function openStock() {
  const modal = $("#stockModal"), box = $("#stockModalBody");
  box.innerHTML = `<div class="reading"><div class="spinner"></div><b>재고를 불러오는 중이에요</b></div>`;
  modal.hidden = false;
  stock = null;
  let d;
  try { d = await getJSON("/api/inventory"); }
  catch (e) { box.innerHTML = `<p class="rc-warn">${esc(e.message)}</p>`; return; }
  stock = { items: cleanNames(d.items.map((i) => ({ ...i, was: i.on_hand })), "item"), catalog: d.catalog || [], tab: "야채", edit: false, adding: null };
  drawStock();
}

function drawStock() {
  const s = stock, box = $("#stockModalBody");
  const rows = s.items.filter((i) => stockTab(i.category) === s.tab);
  const sub = STOCK_TABS.find(([t]) => t === s.tab)[1];
  const row = (i) => {
    const a = stockAgo(i.updated_at), menu = i.in_menu;
    const chip = menu ? `<span class="sk-chip">메뉴</span>` : `<span class="sk-chip own">직접 추가</span>`;
    const del = s.edit ? `<button type="button" class="sk-del" data-del="${i.item_id}" aria-label="${esc(i.item)} 빼기">−</button>` : "";
    const qty = s.edit
      ? `<span class="sk-qty-text">${stockFix(i.on_hand, i.unit)} <small>${esc(i.unit)}</small></span>`
      : `<label class="sk-qty"><input type="number" inputmode="decimal" min="0" step="${stockStep(i.unit)}" data-id="${i.item_id}"
          value="${i.on_hand === "" ? "" : stockFix(i.on_hand, i.unit)}" aria-label="${esc(i.item)} 남은 양"><small>${esc(i.unit)}</small><span class="sk-step"><button type="button" data-step="1" aria-label="늘리기" tabindex="-1">▲</button><button type="button" data-step="-1" aria-label="줄이기" tabindex="-1">▼</button></span></label>`;
    return `<li class="sk-row">${del}
      <span class="sk-name"><span><b>${esc(i.item)}</b>${chip}</span>${s.edit ? "" : `<small class="${a.old ? "old" : ""}">${a.text}</small>`}</span>${qty}</li>`;
  };
  const p = s.adding?.pick;
  // 재료를 고르는 중일 때만 목록 맨 아래에 고르기 칸 ([+ 재료 추가] 버튼은 아래 줄 왼쪽)
  const add = s.edit || !s.adding ? ""
    : p
      ? `<div class="sk-adding"><b>${esc(p.item)}</b>
          ${p.new ? `<select id="skAddUnit" aria-label="단위">${["kg", "개", "모", "L"].map((u) => `<option${u === p.unit ? " selected" : ""}>${u}</option>`).join("")}</select>` : ""}
          <label class="sk-qty"><input type="number" inputmode="decimal" min="0" step="${stockStep(p.unit)}" id="skAddQty" placeholder="남은 양" aria-label="남은 양">${p.new ? "" : `<small>${esc(p.unit)}</small>`}<span class="sk-step"><button type="button" data-step="1" aria-label="늘리기" tabindex="-1">▲</button><button type="button" data-step="-1" aria-label="줄이기" tabindex="-1">▼</button></span></label>
          <button type="button" class="sk-add-ok" data-add-ok>넣기</button><button type="button" class="sk-add-x" data-add-x aria-label="취소">×</button></div>`
      : `<div class="sk-adding col"><input type="search" id="skAddQ" placeholder="재료 이름 검색" value="${esc(s.adding.q)}" maxlength="20" aria-label="재료 이름 검색">
          <ul class="sk-pick">${stockPicks()}</ul>
          <button type="button" class="sk-add-x text" data-add-x>취소</button></div>`;
  box.innerHTML = `<div class="sk-head"><h3>재고 입력</h3>
      <button type="button" class="sk-edit${s.edit ? " on" : ""}" data-edit>${s.edit ? "완료" : "재고 수정"}</button></div>
    <p class="sk-sub">${sub}</p>
    <div class="sk-tabs" role="tablist">${STOCK_TABS.map(([t]) => `<button type="button" role="tab" aria-selected="${t === s.tab}" data-tab="${t}">${t}
      <small>${s.items.filter((i) => stockTab(i.category) === t).length}</small></button>`).join("")}</div>
    <div class="sk-list">${rows.length ? `<ul class="sk-rows">${rows.map(row).join("")}</ul>`
      : `<div class="sk-empty"><b>아직 ${s.tab} 재료가 없어요</b><p>메뉴에 들어가거나 영수증으로 사면<br>여기에 생겨요</p></div>`}
    ${add}</div>
    <p class="rc-warn" id="skMsg" hidden></p>
    <div class="sk-foot">${s.edit || s.adding ? "<span></span>" : `<button type="button" class="sk-add" data-add>+ 재료 추가</button>`}
      <span class="sk-foot-r"><button type="button" class="sk-cancel" data-cancel>취소</button>
      <button type="button" class="sk-save${s.edit ? " done" : ""}" id="skSave"${s.edit || stockDirty() ? "" : " disabled"}>${s.edit ? "편집 완료" : "저장"}</button></span></div>`;
  ($("#skAddQ") || $("#skAddQty"))?.focus();
}

// 검색 결과 (글자를 칠 때마다 이 목록만 다시 그림: 창 전체를 다시 그리면 한글 조합이 끊겨 'ㄷㅜㅣ'처럼 풀어짐)
// 검색한 이름이 어디에도 없으면 [+ '사과' 새로 넣기] (단위는 넣을 때 고름)
// 저장할 게 있을 때만 [저장] (새로 넣은 재료 · 숫자를 고친 재료)
const stockDirty = () => stock.items.some((i) => i.was === null || i.on_hand === "" || +i.on_hand !== +(+i.was).toFixed(3));
function stockPicks() {
  const s = stock, q = s.adding.q.trim(), flat = (t) => t.replace(/\s/g, "");
  const choices = s.catalog.filter((c) => stockTab(c.category) === s.tab && c.item.includes(q));
  const canNew = q && ![...s.items, ...s.catalog].some((c) => flat(c.item) === flat(q));
  return choices.slice(0, 4).map((c) => `<li><button type="button" data-pick="${c.item_id}">${esc(c.item)} <small>${esc(c.unit)}</small></button></li>`).join("")
    + (canNew ? `<li><button type="button" class="new" data-new>+ '${esc(q)}' 새로 넣기</button></li>`
      : choices.length ? "" : `<li class="muted small">${q ? "이미 목록에 있는 재료예요" : "재료 이름을 넣어 찾아 보세요"}</li>`);
}

const stockMsg = (t) => { const m = $("#skMsg"); m.textContent = t; m.hidden = !t; };
$("#stockModalBody").addEventListener("input", (e) => {
  if (!stock) return;
  const id = e.target.dataset.id;
  if (id) { stock.items.find((i) => i.item_id === +id).on_hand = e.target.value; $("#skSave").disabled = !stockDirty(); }
  if (e.target.id === "skAddQ") {
    stock.adding.q = e.target.value;   // 띄어쓰기를 치는 중일 수 있어 그대로 (쓸 때 trim)
    $("#stockModalBody .sk-pick").innerHTML = stockPicks();
  }
});
// ▲ ▼ 원터치: 한 번 누르면 한 칸(kg · L · 모 0.1, 개 1), 누르고 있으면 쭉 오르내림 (0 밑으로는 안 내려감)
let stockHold = null;
const stockStop = () => { clearTimeout(stockHold); clearInterval(stockHold); stockHold = null; };
function stockBump(btn) {
  const input = btn.closest(".sk-qty").querySelector("input"), st = +input.step || 0.1, dec = st < 1 ? 1 : 0;
  input.value = Math.max(0, +((+input.value || 0) + st * +btn.dataset.step).toFixed(dec));
  input.dispatchEvent(new Event("input", { bubbles: true }));   // 저장할 값 · [저장] 버튼은 손으로 친 것과 똑같이
}
$("#stockModalBody").addEventListener("pointerdown", (e) => {
  const b = e.target.closest("[data-step]");
  if (!b) return;
  e.preventDefault();   // 숫자 칸 포커스 · 글자 선택이 흔들리지 않게
  stockStop();
  stockBump(b);
  stockHold = setTimeout(() => { stockHold = setInterval(() => stockBump(b), 70); }, 400);
});
["pointerup", "pointerleave", "pointercancel"].forEach((t) => $("#stockModalBody").addEventListener(t, stockStop));
$("#stockModalBody").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.id === "skAddQty") $("#stockModalBody [data-add-ok]").click();
});
$("#stockModalBody").addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (!b || !stock) return;
  const s = stock;
  if (b.dataset.tab) { s.tab = b.dataset.tab; s.adding = null; return drawStock(); }
  if ("edit" in b.dataset || (b.id === "skSave" && s.edit)) { s.edit = !s.edit; s.adding = null; return drawStock(); }
  if ("add" in b.dataset) { s.adding = { q: "", pick: null }; return drawStock(); }
  if ("cancel" in b.dataset) { if (s.edit) { s.edit = false; return drawStock(); } return closeStock(); }   // 고친 숫자는 버림 (다시 열면 서버 값)
  if ("addX" in b.dataset) { s.adding = null; return drawStock(); }
  if (b.dataset.pick) { s.adding.pick = s.catalog.find((c) => c.item_id === +b.dataset.pick); return drawStock(); }
  if ("new" in b.dataset) { s.adding.pick = { item: s.adding.q.trim(), unit: "kg", new: true }; return drawStock(); }
  if ("addOk" in b.dataset) {
    const v = $("#skAddQty").value;
    if (v === "" || !(+v >= 0)) return stockMsg("남은 양은 0 이상 숫자로 넣어 주세요");
    let p = s.adding.pick;
    if (p.new) {   // 표준 재료표에 새로 만들고(같은 이름이 있으면 그걸 받음) 목록에 넣음
      b.disabled = true;
      try { p = await sendJSON("/api/inventory/item", "POST", { name: p.item, unit: $("#skAddUnit").value, tab: s.tab }); }
      catch (err) { b.disabled = false; return stockMsg(err.message); }
      if (s.items.some((i) => i.item_id === p.item_id)) { s.adding = null; drawStock(); return stockMsg(`${p.item}은(는) 이미 목록에 있어요`); }
    }
    s.items.push({ ...p, on_hand: v, was: null, updated_at: null, in_menu: false });   // was = null: 저장 때 새로 넣음
    s.catalog = s.catalog.filter((c) => c.item_id !== p.item_id);
    s.adding = null;
    return drawStock();
  }
  if (b.dataset.del) {
    // 화면에서 먼저 빼고 서버는 뒤에서 (기다리면 1~2초 멈춤). 실패하면 제자리로 되돌림
    const at = s.items.findIndex((x) => x.item_id === +b.dataset.del), i = s.items[at];
    // 메뉴 재료: 어느 메뉴에서 빠지는지 보여 주고 확인 (메뉴 레시피에서도 빠져 원가율 · 내일 필요량이 바뀜)
    if (i.in_menu && !confirm(`${josa(i.item, "은", "는")} ${(i.menus || []).join(", ")}에 들어가는 재료예요.\n메뉴에서도 빠지고 원가율이 다시 계산돼요. 뺄까요?`)) return;
    s.items.splice(at, 1);
    s.catalog.push({ item_id: i.item_id, item: i.item, unit: i.unit, category: i.category });
    drawStock();
    if (i.was !== null) sendJSON(`/api/inventory/${i.item_id}${i.in_menu ? "?menu=1" : ""}`, "DELETE")
      .then(() => { if (i.in_menu) { loadCosts(); loadMyItems(); loadDemand(); } })   // 메뉴 레시피가 바뀌어 원가율 · 내일 준비 다시
      .catch((err) => {   // 저장 전에 넣은 재료는 서버에 없음
      if (stock !== s) return;   // 그새 창을 닫았다 열었으면 새 목록이 맞음
      s.items.splice(Math.min(at, s.items.length), 0, i);
      s.catalog = s.catalog.filter((c) => c.item_id !== i.item_id);
      drawStock();
      stockMsg(`${i.item}: ${err.message}`);
    });
    return;
  }
  if (b.id === "skSave") {
    const bad = s.items.find((i) => i.on_hand === "" || !(+i.on_hand >= 0));
    if (bad) { s.tab = stockTab(bad.category); drawStock(); return stockMsg(`${bad.item}: 남은 양은 0 이상 숫자로 넣어 주세요`); }
    const items = s.items.filter((i) => i.was === null || +i.on_hand !== +(+i.was).toFixed(3))
      .map((i) => ({ item_id: i.item_id, on_hand: +i.on_hand }));
    if (!items.length) return;
    b.disabled = true; b.textContent = "저장하는 중";
    try {
      await sendJSON("/api/inventory", "PUT", { items });
      // 창은 그대로 두고 저장한 값을 새 기준으로 (고친 날 = 오늘)
      const now = new Date().toISOString(), saved = new Set(items.map((x) => x.item_id));
      s.items.forEach((i) => { if (saved.has(i.item_id)) { i.on_hand = +i.on_hand; i.was = i.on_hand; i.updated_at = now; } });
      drawStock();
      loadDemand();   // 주문량 다시 계산
    } catch (err) { stockMsg(err.message); b.disabled = false; b.textContent = "저장"; }
  }
});
const closeStock = () => { $("#stockModal").hidden = true; };
$("#stockModalClose").onclick = closeStock;
$("#stockModal").onclick = (e) => { if (e.target.id === "stockModal") closeStock(); };

// ---------------------------------------------------------------
// 영수증으로 원가율 (사진 → 읽기 → 확인 · 수정 → 저장 → 원가율)
// ---------------------------------------------------------------
// 식봄 상품: 메인에는 보여 주지 않고 검색과 재료 페이지에서만 씀
let shop = {};             // 재료별 식봄 상품 (검색이 먼저 써도 오류 나지 않게 빈 값으로 시작)
let shopLoaded = false;
async function loadProducts() {
  try {
    shop = (await getJSON("/api/products")).items;
  } catch (e) {
    shop = {};
  }
  shopLoaded = true;
  if (ITEM) renderItemGoods();
}

function productCard({ item, g }) {
  const r = byItem(item) || { forecast: {} };
  const exp = expOf(r);
  const flag = exp >= 2 ? `<span class="flag" style="background:var(--up)">다음 주 오를 듯</span>`
    : exp <= -2 ? `<span class="flag" style="background:var(--down)">다음 주 떨어질 듯</span>` : "";
  const salpi = r.wholesale_change_pct == null ? ""
    : `<span class="salpi">살피: ${esc(item)} 도매 1주 <b class="${cls(r.wholesale_change_pct, 3)}">${pct(r.wholesale_change_pct)}</b></span>`;
  const sale = g.discount_rate && g.original_price > g.sale_price;
  return `
    <a class="product" href="${esc(g.url)}" target="_blank" rel="noopener">
      <div class="img">${g.image ? `<img src="${esc(g.image)}" alt="" loading="lazy">` : ""}${flag}</div>
      <span class="vendor">${esc(g.vendor || "")}</span>
      <span class="name">${esc(g.name)}</span>
      ${sale ? `<span class="orig">${won(g.original_price)}</span>` : ""}
      <span class="price">${sale ? `<span class="rate">${g.discount_rate}%</span>` : ""}${won(g.sale_price)}</span>
      ${g.price_per_kg ? `<span class="per">kg당 ${won(g.price_per_kg)}</span>` : ""}
      ${salpi}
    </a>`;
}

const DEMO_RECEIPTS = [
  ["receipt_1104_mart_up", "11/4 값 오른 마트 영수증"], ["receipt_1012_statement", "10/12 도매상 명세서"], ["receipt_1019_photo_tilted", "10/19 기울어진 사진"],
  ["receipt_1026_mart", "10/26 마트 영수증"], ["receipt_1102_handwritten", "11/2 손글씨 영수증"],
];
let receipt = null;
const supplierName = (s) => (s || "판매처 모름").replace(/\s*\(시연용\)/g, "");   // { image, mime, data(읽은 결과) }

async function sendJSON(url, method, body) {
  await LOGIN_READY;
  let token = SIGNED_IN ? await freshToken() : null;   // 내 가게에 저장되게
  const go = () => fetch(url, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body && JSON.stringify(body) });
  let r = await go();
  if (r.status === 401 && token && (token = await renewOrRelogin(token))) r = await go();
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(noDot(out.detail) || "잠시 뒤 다시 해 주세요"), { status: r.status });
  return out;
}
// 서버 · 연결 문제(5xx, 시간 초과, 인터넷 끊김)는 시무룩한 살피 창으로. 사장님이 고칠 수 있는 안내(4xx)는 예전처럼 알림창
function oops(err, title = "자료를 읽지 못했어요") {
  console.error(title, err);
  if (err?.status && err.status < 500) return alert(err.message);
  document.querySelector(".praise-pop")?.remove();
  const pop = document.createElement("div");
  pop.className = "praise-pop";
  pop.innerHTML = `<div class="praise-box sorry-pop" role="alertdialog" aria-modal="true" aria-labelledby="sorryTitle">
    <img src="/static/img/salpi_think.png" alt="">
    <p class="praise-msg" id="sorryTitle">${esc(title)}</p>
    <p class="praise-best">잠깐 연결이 느렸나 봐요. 조금 뒤 다시 해 주세요.</p>
    <div class="date-ask-btns"><button class="btn primary" type="button">알겠어요</button></div></div>`;
  document.body.append(pop);
  const close = () => { document.removeEventListener("keydown", key); pop.remove(); };
  const key = (e) => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", key);
  pop.onclick = (e) => { if (e.target === pop || e.target.closest("button")) close(); };
  pop.querySelector("button").focus();
}

// 사진을 긴 쪽 1600px JPEG로 줄임 (요청 크기 제한 · 읽기 속도)
function shrink(blob) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1600 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const g = c.getContext("2d");
      g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL("image/jpeg", 0.88));
    };
    img.onerror = () => reject(new Error("사진을 열지 못했어요"));
    img.src = URL.createObjectURL(blob);
  });
}

// PDF 영수증 · 명세서: 앞 3쪽까지 그림으로 그려 위아래로 이어 붙임 (pdf.js는 PDF를 고를 때만 불러옴)
const PDF_PAGES = 3;
let pdfLib = null;
function loadPdfLib() {
  if (pdfLib) return pdfLib;
  pdfLib = new Promise((resolve, reject) => {
    const sc = document.createElement("script");
    sc.src = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
    sc.onload = () => {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
      resolve(window.pdfjsLib);
    };
    sc.onerror = () => { pdfLib = null; reject(new Error("PDF를 여는 도구를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.")); };
    document.head.appendChild(sc);
  });
  return pdfLib;
}
const isPdf = (blob) => blob.type === "application/pdf" || /\.pdf$/i.test(blob.name || "");
async function pdfToImage(blob) {
  const lib = await loadPdfLib();
  let doc;
  try { doc = await lib.getDocument({ data: await blob.arrayBuffer() }).promise; }
  catch (e) { throw new Error(e.name === "PasswordException" ? "비밀번호가 걸린 PDF는 열 수 없어요" : "PDF를 열지 못했어요"); }
  const pages = [];
  for (let n = 1; n <= Math.min(doc.numPages, PDF_PAGES); n++) {
    const page = await doc.getPage(n);
    const base = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: Math.min(3, 1200 / base.width) });   // 한 쪽 너비 1200px
    const c = document.createElement("canvas");
    c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: g, viewport: vp }).promise;
    pages.push(c);
  }
  return { image: stitch(pages), skipped: Math.max(0, doc.numPages - PDF_PAGES) };
}
// 그림 여러 장을 위아래로 이어 JPEG 한 장으로 (PDF 여러 쪽 · 카메라로 나눠 찍은 긴 영수증)
// 이은 높이가 6000px를 넘으면 전체를 줄임 (요청 크기 4.5MB 안으로 · 4장까지는 그대로)
const STITCH_MAX_H = 6000;
const STITCH_MAX_B64 = 4_200_000;   // 보낼 사진 글자 수 (서버 4MB · Vercel 요청 4.5MB 안으로)
function stitch(pages) {
  const h = pages.reduce((s, c) => s + c.height, 0), k = Math.min(1, STITCH_MAX_H / h);
  const out = document.createElement("canvas");
  out.width = Math.round(Math.max(...pages.map((c) => c.width)) * k);
  out.height = Math.round(h * k);
  const g = out.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, out.width, out.height);
  pages.reduce((y, c) => (g.drawImage(c, 0, y, c.width * k, c.height * k), y + c.height * k), 0);
  // 너무 크면 화질을 조금씩 낮춤 (글씨는 그대로 읽히는 0.55까지)
  let q = 0.85, url = out.toDataURL("image/jpeg", q);
  while (url.length > STITCH_MAX_B64 && q > 0.6) url = out.toDataURL("image/jpeg", q -= 0.1);
  return url;
}

// blob: 사진 · PDF 파일, 또는 카메라로 찍은 사진(canvas) 목록 → 이어 붙여 한 장으로
async function readReceipt(blob) {
  const box = $("#receiptResult");
  $("#receiptStart").hidden = true;
  // 읽는 동안 지금 무엇을 하는지 단계로 보여 줌 (서버 한 번 요청이라 사진 준비 뒤로는 시간에 맞춰 넘김. 보통 5초 안팎)
  box.innerHTML = `<div class="reading"><div class="spinner"></div><b id="rcStep">사진을 준비하는 중이에요</b>
    <p class="muted small">보통 10초 안에 끝나요</p></div>`;
  const step = (t) => { const el = $("#rcStep"); if (el) el.textContent = t; };
  const timers = [];
  window.SalpiNative?.keepAwake(true);   // 안드로이드 앱: 분석하는 동안 화면이 꺼지지 않게
  try {
    let image, skipped = 0;
    if (Array.isArray(blob)) image = stitch(blob);
    else if (isPdf(blob)) ({ image, skipped } = await pdfToImage(blob));
    else image = await shrink(blob);
    receipt = { image, mime: "image/jpeg" };
    step("영수증 글자를 읽는 중이에요");
    timers.push(setTimeout(() => step("재료 이름을 맞추는 중이에요"), 3500), setTimeout(() => step("거의 다 됐어요. 조금만 기다려 주세요"), 12000));
    // 로그인 표를 같이 보내면 서버가 무료 횟수를 셈 (다 썼으면 402 → 영수증 분석 칸을 가림)
    try { receipt.data = await authCall("/api/receipt/read", { token: readLogin()?.access_token, body: { image, mime: "image/jpeg" } }); }
    catch (e) { if (e.status === 402) { setTrial({ locked: true, left: 0 }); resetReceipt(); return; } throw e; }
    finally { timers.forEach(clearTimeout); }
    if (receipt.data.trial) setTrial(receipt.data.trial);
    receipt.data.skipped_pages = skipped;
    renderReceiptEdit();
  } catch (e) {
    box.innerHTML = `<p class="rc-warn">${esc(e.message)}</p><button class="btn" id="receiptAgain">다시 하기</button>`;
    $("#receiptAgain").onclick = resetReceipt;
  } finally { window.SalpiNative?.keepAwake(false); }
}

function resetReceipt() {
  receipt = null;
  $("#receiptResult").innerHTML = "";
  $("#receiptStart").hidden = false;
  $("#receiptFile").value = "";
}

// 확인 · 수정 표: 새로 읽은 영수증(아래 화면)과 저장한 영수증 고치기(팝업)가 같이 씀
// d = { date, supplier, items[{raw_name, item_id, base_unit, qty_base, amount, qty}], items_list, total_matches, ... }
function receiptEditor(box, d, { image, thumb = true, badge, saveLabel = "저장", onSave, onCancel, stockHint = false }) {
  // 재료 분류는 살피(AI)가 정하고 사장님 화면에는 안 보임 → 읽은 값(item_id)을 줄에 그대로 들고 있다가 저장
  // stockHint: 새 영수증만 줄마다 '재고 +○' 미리 보기 (저장한 영수증 고치기는 바뀐 만큼만 늘고 줄어서 안 보여 줌)
  // 못 알아본 줄만 회색 '저장 후 재료 선택'. 알아본 줄의 '재고 +○'는 옆 양 숫자와 같아서 뺌 → 표 아래 한 줄로 안내
  const hint = (id) => (stockHint && !id ? "저장 후 재료 선택" : "");
  const row = (x, i) => `<tr data-i="${i}" data-item="${x.item_id ?? ""}"${x.unclear ? ` class="rc-unclear" title="살피가 이 줄 글자를 확실히 읽지 못했어요"` : x.qty_check ? ` class="rc-unclear" title="영수증에 무게가 없어요. 양을 적어 주세요"` : ""}>
        <td><input class="rc-name" value="${esc(x.raw_name || "")}" aria-label="품목"></td>
        <td class="qty-cell"><input class="rc-qty" type="number" step="0.1" min="0" value="${x.qty_base ?? ""}" aria-label="양"${stockHint && !x.item_id ? " hidden" : ""}><span class="rc-unit">${esc(x.base_unit || "")}</span>
          <small class="rc-stock-hint${x.item_id ? "" : " muted"}">${hint(x.item_id, x.qty_base, x.base_unit || "")}</small></td>
        <td><input class="rc-amount" type="number" min="0" value="${x.amount ?? ""}" aria-label="금액"></td>
        <td><button class="rc-del" type="button" title="이 줄 빼기">×</button></td></tr>`;
  box.innerHTML = `
    <div class="receipt-edit ${!thumb ? "no-thumb" : image ? "rc-row" : ""}">
      ${thumb && !image ? `<div class="receipt-thumb no-photo">사진 없음</div>` : ""}
      <div>
        <span class="badge">${badge || "살피가 읽은 내용이에요. 틀린 곳은 고쳐 주세요"}</span>
        ${stockHint ? `<p class="muted small rc-stock-note">저장하면 양만큼 재고에 더해져요.</p>` : ""}
        ${d.unclear_msg ? `<p class="rc-warn">${esc(d.unclear_msg)} 노란 줄은 직접 고쳐 주세요.</p>` : ""}
        ${d.qty_msg ? `<p class="rc-warn">${esc(d.qty_msg)}</p>` : ""}
        ${d.total_matches === false ? `<p class="rc-warn">줄 금액을 더하면 ${won(d.line_sum)}인데 합계는 ${won(d.total)}이에요. 빠진 줄이 없는지 봐 주세요.</p>` : ""}
        ${d.skipped_pages ? `<p class="rc-warn">PDF가 길어서 앞 ${PDF_PAGES}쪽만 읽었어요 (${d.skipped_pages}쪽 빠짐). 나머지 줄은 아래 '줄 더하기'로 넣어 주세요.</p>` : ""}
      </div>
      <div class="receipt-meta">
        <label>날짜 <input type="date" class="rc-date" value="${esc(d.date || "")}" min="${receiptRange().min}" max="${receiptRange().max}"></label>
        <label>판매처 <input class="rc-supplier" value="${esc(d.supplier ? supplierName(d.supplier) : "")}"></label>
      </div>
    </div>
    <div class="rc-work${thumb && image ? " open" : ""}">
    ${thumb && image ? `<div class="rc-photo-panel"><img src="${esc(image)}" alt="영수증 사진"></div>` : ""}
    <div class="rc-body">
    <div class="table-scroll"><table class="price-table edit-table">
      <thead><tr><th>품목</th><th>양</th><th>금액(원)</th><th></th></tr></thead>
      <tbody>${d.items.map(row).join("")}</tbody>
    </table></div>
    <button class="rc-add" type="button">+ 줄 더하기</button>
    <p class="muted small">양은 재료 기준 단위(kg, 모)로 바꾼 전체 양이에요. 예: 양파 15kg 1망을 샀으면 양에 15를 적어요</p>
    <div class="receipt-actions"><button class="btn rc-cancel" type="button">취소</button><button class="btn primary rc-save" type="button">${saveLabel}</button></div>
    </div></div>`;
  const tb = box.querySelector("tbody");
  tb.onclick = (e) => { if (e.target.classList.contains("rc-del")) e.target.closest("tr").remove(); };
  tb.oninput = (e) => {   // 양을 고치면 '재고 +○'도 같이
    if (!e.target.classList.contains("rc-qty")) return;
    const td = e.target.closest("td");
    td.querySelector(".rc-stock-hint").textContent = hint(e.target.closest("tr").dataset.item, parseFloat(e.target.value), td.querySelector(".rc-unit").textContent);
  };
  box.querySelector(".rc-add").onclick = () => {
    tb.insertAdjacentHTML("beforeend", row({}, -1));
    tb.lastElementChild.querySelector(".rc-name").focus();
  };
  box.querySelector(".rc-cancel").onclick = onCancel;
  const btn = box.querySelector(".rc-save");
  btn.onclick = async () => {
    const items = [...tb.querySelectorAll("tr")].map((tr) => {
      const orig = d.items[+tr.dataset.i] || {};
      const itemId = tr.dataset.item;
      return { raw_name: tr.querySelector(".rc-name").value.trim(), qty: orig.qty ?? null, item_id: itemId ? +itemId : null,
               qty_base: parseFloat(tr.querySelector(".rc-qty").value) || null, amount: parseFloat(tr.querySelector(".rc-amount").value) || null };
    });
    btn.disabled = true; btn.textContent = "저장하는 중";
    // 서버가 저장한 뒤 원가율까지 다시 계산해서 5초쯤 걸림 → 서버로 보낸 뒤(go) 조금 지나면 '원가율 다시 계산하는 중'으로
    let stepTimer;
    const go = () => {
      btn.textContent = "저장하는 중";
      clearTimeout(stepTimer);
      stepTimer = setTimeout(() => { if (btn.isConnected && btn.disabled) btn.textContent = "원가율 다시 계산하는 중"; }, 2500);
    };
    const bad = receiptDateErr(box.querySelector(".rc-date").value);   // 최근 6개월 ~ 오늘 밖이면 저장하지 않음
    if (bad) { btn.disabled = false; btn.textContent = saveLabel; alert(bad); box.querySelector(".rc-date").focus(); return; }
    try {
      await onSave({ date: box.querySelector(".rc-date").value || null, supplier: box.querySelector(".rc-supplier").value || null, items }, go);
    } catch (e) {
      btn.disabled = false; btn.textContent = saveLabel;
      oops(e, "영수증을 저장하지 못했어요");
    } finally { clearTimeout(stepTimer); }
  };
}

// 저장한 영수증이 재고에 넣은 양 (서버 receipts.save → inventory.adjust 와 같은 규칙: 재료로 알아본 줄(item_id)만 기준 단위 양만큼)
// → { added: [{name, q, unit}], skipped: [재료로 못 알아본 줄 이름] }
function stockGain(items, list) {
  const byId = new Map((list || []).map((i) => [i.id, i])), sum = new Map(), skipped = [];
  for (const x of items) {
    if (!x.raw_name || !x.amount) continue;   // 서버도 빼는 줄
    if (x.item_id && x.qty_base) sum.set(x.item_id, (sum.get(x.item_id) || 0) + x.qty_base);
    else skipped.push(x.raw_name);
  }
  const added = [...sum].map(([id, q]) => ({ name: byId.get(id)?.name || "", q, unit: byId.get(id)?.base_unit || "" })).filter((a) => a.name);
  return { added, skipped };
}
function stockGainHTML({ added, skipped }, title) {
  // 위: 저장 결과 한 줄 + [재고 보기] · 못 알아본 줄이 있으면 연두 안내 줄 (줄 전체가 '재료로 넣기 ›' 버튼)
  // → 누르면 왼쪽 목록 → 오른쪽 칸 [재고에 넣기]가 펼쳐지고 위 줄에 [완료]가 나옴
  // 다 넣거나 [완료]를 누르면 stockFinish 가 '✓ …' 한 줄을 잠깐 보이고 카드를 닫음 (안 누르면 남은 줄은 재고에 안 들어간 채 그대로)
  return `<div class="rc-stock">
    <div class="rcs-head"><b class="rcs-title">${esc(title)}</b>
      <span class="rcs-gains">${added.map((a) => `<span class="rcs-g">${esc(a.name)} +${qty(a.q, a.unit)}</span>`).join("")}</span>
      <button class="rcs-btn rc-stock-open" type="button">재고 보기</button>
      ${skipped.length ? `<button class="btn primary rcs-btn rcs-finish" type="button" hidden>완료</button>` : ""}</div>
    ${skipped.length ? `<button class="rcs-ask rcs-expand" type="button"><span>재료로 못 알아본 줄이 <b>${skipped.length}개</b> 있어요 (${skipped.map(esc).join(", ")})</span>
      <em>재료로 넣기 ›</em></button>
    <div class="rcs-body" hidden>
      <div class="rcs-list"><div class="rcs-list-head"><span>미인식 항목 (<b class="rcs-left">${skipped.length}</b>)</span></div>
        ${skipped.map((n) => `<button type="button" class="rcs-item" data-raw="${esc(n)}"><span>${esc(n)}</span><i aria-hidden="true">→</i></button>`).join("")}</div>
      <div class="rcs-form"></div></div>` : ""}
  </div>`;
}
// 끝: 가운데 칸 접고 '✓ 재고에 다 넣었어요' 2초 → 카드가 흐려지며 닫히고 아래 최근 영수증에서 방금 것이 반짝임
function stockFinish(box, purchaseId) {
  if (!box?.isConnected || box.classList.contains("done")) return;
  box.classList.add("done");
  const n = box.querySelectorAll(".rcs-item:not(.put)").length;   // 완료를 일찍 누르면 안 넣은 줄 수도 같이 알림
  box.querySelector(".rcs-title").textContent = n ? `재고 정리 끝 (${n}줄은 넣지 않았어요)` : "재고에 다 넣었어요";
  setTimeout(() => {
    const note = box.previousElementSibling?.matches(".ok") ? box.previousElementSibling : null;   // 위 '영수증 n줄을 저장했어요'도 같이
    [box, note].forEach((x) => x?.classList.add("bye"));
    setTimeout(() => {
      box.remove(); note?.remove();
      const card = $(`#receiptList .rc-card[data-id="${purchaseId}"]`);
      if (!card) return;
      card.classList.remove("rc-flash"); void card.offsetWidth; card.classList.add("rc-flash");
    }, 300);
  }, 2000);
}

// 영수증 이름에서 양 어림: '고추장 1kg' → 1 kg, '참기름 500ml' → 0.5 L, '계란 30구' → 30 개 (못 읽으면 1)
function packGuess(raw) {
  const m = String(raw).match(/(\d+(?:\.\d+)?)\s*(kg|g|ml|l|개|구)/i);
  if (!m) return { q: 1, unit: "kg" };
  const v = +m[1], u = m[2].toLowerCase();
  return { g: { q: v / 1000, unit: "kg" }, ml: { q: v / 1000, unit: "L" }, l: { q: v, unit: "L" }, 개: { q: v, unit: "개" }, 구: { q: v, unit: "개" } }[u] || { q: v, unit: "kg" };
}
// 못 알아본 줄 [재료 고르기] → 양(· 직접 입력이면 이름 · 단위) → [넣기]: 저장한 영수증의 그 줄에 재료를 붙여 다시 저장
// (영수증 고치기 PUT 이 바뀐 만큼 재고를 늘림 → 나중에 영수증을 지워도 재고가 맞게 빠짐)
function stockPick(box, purchaseId, list, saved) {   // saved: 방금 저장한 영수증 {date, supplier, items}
  let queue = Promise.resolve();
  const form = box.querySelector(".rcs-form");
  if (!form) return;
  const opts = `${[...(list || [])].sort((a, b) => a.name.localeCompare(b.name, "ko"))
    .map((i) => `<option value="${i.id}" data-u="${esc(i.base_unit)}">${esc(i.name)}</option>`).join("")}<option value="new" selected>직접 입력</option>`;
  const left = () => box.querySelectorAll(".rcs-item:not(.put)");
  const count = () => { box.querySelector(".rcs-left").textContent = left().length; };
  // 오른쪽 칸: 고른 줄 이름 · [재료 ▾] · 직접 입력이면 재료명 · 수량/단위 · 분류. 남은 줄이 없으면 끝
  const open = (item) => {
    box.querySelectorAll(".rcs-item.on").forEach((x) => x.classList.remove("on"));
    count();
    if (!item) return stockFinish(box, purchaseId);
    item.classList.add("on");
    form.dataset.raw = item.dataset.raw;
    form.innerHTML = `<div class="rcs-top"><div><small>선택된 영수증 줄</small><b>${esc(item.dataset.raw)}</b></div>
        <select class="rcs-pick" aria-label="재료 고르기">${opts}</select></div>
      <div class="rcs-fields"></div>
      <div class="rcs-foot"><small class="rc-err" hidden></small><button type="button" class="rcs-btn soft rcs-put">재고에 넣기</button></div>`;
    fields();
  };
  const fields = () => {
    const sel = form.querySelector(".rcs-pick"), isNew = sel.value === "new", g = packGuess(form.dataset.raw), u = sel.selectedOptions[0].dataset.u;
    form.querySelector(".rcs-fields").innerHTML = `
      ${isNew ? `<label class="rcs-full">재료명<input class="rcs-name" maxlength="20" value="${esc(form.dataset.raw.replace(/\s*\d.*$/, "").trim())}"></label>` : ""}
      <label>수량 / 단위<span class="rcs-qty"><input class="rcs-q" type="number" min="0" step="0.1" value="${isNew || g.unit === u ? +g.q.toFixed(3) : 1}">${isNew
        ? `<select class="rcs-unit" aria-label="단위">${["kg", "개", "모", "L"].map((x) => `<option${x === g.unit ? " selected" : ""}>${x}</option>`).join("")}</select>` : `<em>${esc(u)}</em>`}</span></label>
      ${isNew ? `<label>분류<select class="rcs-tab"><option value="">분류 고르기</option>${["야채", "과일", "수산물", "육류", "기타"].map((x) => `<option>${x}</option>`).join("")}</select></label>` : ""}`;
  };
  box.onchange = (e) => { if (e.target.closest(".rcs-pick")) fields(); };
  box.onclick = async (e) => {
    if (e.target.closest(".rcs-finish")) return stockFinish(box, purchaseId);   // 완료: 남은 줄은 재고에 안 넣고 끝
    if (e.target.closest(".rcs-expand")) { box.querySelector(".rcs-ask").hidden = true; box.querySelector(".rcs-body").hidden = false; box.querySelector(".rcs-finish").hidden = false; return; }
    const item = e.target.closest(".rcs-item:not(.put)");
    if (item) return open(item);
    const cur = box.querySelector(".rcs-item.on");
    const btn = e.target.closest(".rcs-put");
    if (!btn) return;
    const sel = form.querySelector(".rcs-pick"), err = form.querySelector(".rc-err"), raw = cur.dataset.raw;
    const q = parseFloat(form.querySelector(".rcs-q").value);
    if (!(q > 0)) { err.textContent = "양을 0보다 크게 넣어 주세요"; err.hidden = false; return; }
    const tab = form.querySelector(".rcs-tab")?.value;   // 직접 입력: 분류는 사장님이 꼭 고름 (재고 창 탭 · 나중에 못 바꿔서 기타로 몰래 들어가지 않게)
    if (sel.value === "new" && !tab) { err.textContent = "분류를 골라 주세요"; err.hidden = false; return; }
    btn.disabled = true; err.hidden = true;
    let id = +sel.value, name = sel.selectedOptions[0].textContent, unit = sel.selectedOptions[0].dataset.u;
    if (sel.value === "new") {   // 재고 창 '새 재료 만들기'와 같음 (같은 이름이 있으면 그걸 씀) — 재료 번호가 있어야 해서 이것만 기다림
      try { ({ item_id: id, item: name, unit } = await sendJSON("/api/inventory/item", "POST", { name: form.querySelector(".rcs-name").value, unit: form.querySelector(".rcs-unit").value, tab })); }
      catch (ex) { btn.disabled = false; err.textContent = ex.message; err.hidden = false; return; }
    }
    const line = saved.items.find((x) => x.raw_name === raw && !x.item_id);
    if (!line) { btn.disabled = false; err.textContent = "영수증에서 이 줄을 찾지 못했어요"; err.hidden = false; return; }
    // 화면 먼저: 목록 줄 ✓ · 위 결과 줄에 하나 더 · 다음 줄 열기 (서버 저장은 원가율을 두 번 계산해 몇 초 걸려서 뒤에서)
    box.querySelector(".rcs-gains").insertAdjacentHTML("beforeend", `<span class="rcs-g">${esc(name)} +${qty(q, unit)}</span>`);
    const gain = box.querySelector(".rcs-gains").lastElementChild, label = cur.querySelector("span");
    cur.classList.add("put");
    label.textContent = `✓ ${name} +${qty(q, unit)}`;
    open(left()[0]);
    const before = { item_id: line.item_id, qty_base: line.qty_base };
    Object.assign(line, { item_id: id, qty_base: q });
    // 방금 저장한 영수증 내용(saved)을 그대로 고쳐 보냄 (다시 불러오지 않음). 여러 개를 빨리 눌러도 차례대로 저장
    queue = queue.then(() => sendJSON(`/api/receipt/${purchaseId}`, "PUT", saved)).then(() => loadCosts(false))   // 재료가 붙어 원가율도 바뀔 수 있음
      .catch((ex) => {   // 실패하면 되돌림
        Object.assign(line, before);
        gain.remove();
        cur.classList.remove("put");
        label.textContent = raw;
        count();
        oops(ex, `${raw} 재고에 넣지 못했어요`);
      });
  };
  open(left()[0]);
}

function renderReceiptEdit() {
  const list = receipt.data.items_list;
  receiptEditor($("#receiptResult"), receipt.data, {
    image: receipt.image, onCancel: resetReceipt, stockHint: true,
    onSave: async (v, go) => {
      // 날짜를 못 읽었을 때만 저장 전에 확인 (오늘 날짜로 들어감). 기간 밖 날짜는 receiptEditor 가 먼저 막음
      if (!v.date && !(await askDate(v.date))) {
        const btn = $("#receiptResult .rc-save");
        btn.disabled = false; btn.textContent = "저장";
        return $("#receiptResult .rc-date").focus();
      }
      go();   // 날짜 확인 뒤부터 '저장하는 중 → 원가율 다시 계산하는 중'
      const r = await sendJSON("/api/receipt/save", "POST", { image: receipt.image, mime: receipt.mime, ...v });
      resetReceipt();
      const gain = stockGain(v.items, list);
      $("#receiptResult").innerHTML = `<p class="ok">${mmdd(r.date)} 영수증 ${r.saved_items}줄을 저장했어요. 아래 메뉴별 원가율이 새로 계산됐어요.</p>${stockGainHTML(gain, gain.added.length ? "재고 반영 완료" : "재고에 더한 재료가 없어요")}`;
      loadDemand();   // 산 만큼 재고가 늘어남 → 재고 관리 칸 다시 (안 하면 '재고 0kg'이 그대로 보임)
      menusStale();   // 재료 가격이 바뀜 → 메뉴 창 자료도 새로
      $("#receiptResult .rc-stock-open").onclick = openStock;
      // 다 알아봤으면 할 일이 없음: ✓ 표시만 하고 카드는 남겨 둠 (2초 만에 닫으면 칭찬 창에 가려 결과를 못 봄)
      if (!$("#receiptResult .rcs-item")) $("#receiptResult .rc-stock").classList.add("done");
      else if (r.purchase_id) stockPick($("#receiptResult .rc-stock"), r.purchase_id, list, { date: v.date || r.date, supplier: v.supplier, items: v.items.map((x) => ({ ...x })) });
      renderCosts(r, true);
      rcFlash = r.purchase_id; rcSort = "new";   // 방금 올린 영수증이 맨 앞에서 한 번 반짝이게
      loadCosts(false);
      praiseIfSaved(r.purchase_id);
      // 이 영수증에서 찾은 '아낄 곳'(더 낸 돈)을 계정에 모아 둠 → 잠금 화면 '한 달 동안 n원 아낄 곳을 찾았어요'
      const token = readLogin()?.access_token;
      if (token && r.purchase_id) authCall("/api/receipt/trial/found", { token, body: { purchase_id: r.purchase_id } }).then(setTrial).catch(() => {});
    },
  });
}

// 칭찬 팝업: 새로 저장한 영수증에서 아낀 돈이 더 낸 돈보다 많을 때만 (나쁜 소식은 구매가 점검 칸에서만)
// 배지는 "장보기 고수!" 하나로 통일 · 5초 뒤 저절로 닫히고 × 로 바로 닫을 수도 있음
async function praiseIfSaved(id) {
  if (!id) return;
  let j;
  try { j = await getJSON(`/api/price-judge?purchase_id=${id}`); } catch { return; }
  praiseFrom(j);
}

// 구매가 점검 결과(j)로 아낀 돈 - 더 낸 돈을 계산해 이득이면 팝업 (새로 저장할 때 · 예전 영수증 열 때 둘 다)
function praiseFrom(j) {
  const net = (j.summary?.saved || 0) - (j.summary?.extra_paid || 0);
  if (net <= 0) return;
  const best = j.lines.filter((x) => x.saved > 0).sort((a, b) => b.saved - a.saved)[0];
  showPraise(net, best);
}

// 받는 영수증 기간: 최근 6개월 ~ 오늘 (서버 store/receipts.py receipt_range 와 같은 기준 · 같은 문구). 달력도 이 기간만
const RECEIPT_MONTHS = 6;
function receiptRange() {
  const t = new Date(), ymd = (y, m, d) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  let y = t.getFullYear(), m = t.getMonth() - RECEIPT_MONTHS;
  if (m < 0) { y -= 1; m += 12; }
  return { min: ymd(y, m, Math.min(t.getDate(), new Date(y, m + 1, 0).getDate())), max: ymd(t.getFullYear(), t.getMonth(), t.getDate()) };
}
function receiptDateErr(date) {
  if (!date) return "";
  const { min, max } = receiptRange();
  if (date > max) return `${date} 영수증이에요. 오늘보다 뒤 날짜는 있을 수 없어서 저장하지 않아요. 날짜를 잘못 읽었다면 날짜 칸을 고쳐 주세요.`;
  if (date < min) return `${date} 영수증이에요. ${RECEIPT_MONTHS}개월 넘은 영수증은 지금 원가와 달라서 저장하지 않아요. 날짜를 잘못 읽었다면 날짜 칸을 고쳐 주세요.`;
  return "";
}
// 영수증 날짜 확인 창 (살피 캐릭터) → 맞아요 true · 고칠게요 / Esc / 바깥 누르기 false
function askDate(date) {
  const d = date ? new Date(`${date}T00:00:00`) : null;
  const shown = d ? `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 (${"일월화수목금토"[d.getDay()]})` : "날짜를 읽지 못했어요";
  const pop = document.createElement("div");
  pop.className = "praise-pop";
  pop.innerHTML = `<div class="praise-box date-ask" role="dialog" aria-modal="true" aria-labelledby="dateAskTitle">
    <img src="/static/img/salpi_pointer.png" alt="">
    <p class="praise-msg" id="dateAskTitle">영수증 날짜가 맞나요?</p>
    <p class="date-ask-day${d ? "" : " none"}">${shown}</p>
    ${d ? "" : `<p class="praise-best">이대로 저장하면 오늘 날짜로 들어가요</p>`}
    <div class="date-ask-btns"><button class="btn" type="button" data-a="0">고칠게요</button><button class="btn primary" type="button" data-a="1">저장</button></div></div>`;
  document.body.append(pop);
  pop.querySelector("[data-a='1']").focus();
  return new Promise((done) => {
    const close = (ok) => { document.removeEventListener("keydown", esc); pop.remove(); done(ok); };
    const esc = (e) => { if (e.key === "Escape") close(false); };
    document.addEventListener("keydown", esc);
    pop.onclick = (e) => { const b = e.target.closest("[data-a]"); if (b) close(b.dataset.a === "1"); else if (e.target === pop) close(false); };
  });
}

function showPraise(net, best) {
  document.querySelector(".praise-pop")?.remove();
  const pop = document.createElement("div");
  pop.className = "praise-pop";
  pop.innerHTML = `<div class="praise-box" role="dialog" aria-label="칭찬 배지">
    <button class="praise-x" type="button" aria-label="닫기">×</button>
    <img src="/static/img/salpi_thumbsup.png" alt="엄지 척 하는 살피">
    <span class="praise-badge">장보기 고수!</span>
    <p class="praise-msg">이번 영수증에서 <b>${won(net)}</b> 아꼈어요!</p>
    ${best ? `<p class="praise-best">가장 잘 산 품목은 ${esc(best.item)}, <b>${won(best.saved)} 절약</b></p>` : ""}
    <i class="praise-timer"></i></div>`;
  document.body.append(pop);
  let timer;
  const close = () => { clearTimeout(timer); pop.classList.add("out"); setTimeout(() => pop.remove(), 200); };
  timer = setTimeout(close, 5000);
  pop.querySelector(".praise-x").onclick = close;
  pop.onclick = (e) => { if (e.target === pop) close(); };
}

let costTarget = 40;   // 원가율 기준(%): 기본 40% (유저플로우 v2), 로그인한 사장님은 직접 고름 (서버가 target_ratio_pct 로 줌)
const ratioCls = (v) => (v == null ? "" : v >= costTarget ? "up" : "down");
const COST_TARGETS = [20, 25, 30, 35, 40, 45, 50];   // 서버 account/store_costs.py TARGETS 와 같게
// 기준을 고르면 서버(계정)에 저장 → 새 기준으로 다시 계산한 원가율로 다시 그림 (11/27 피드백)
$("#costCard")?.addEventListener("change", async (e) => {
  if (e.target.id !== "costTarget") return;
  const T = +e.target.value, before = lastCosts, n = ++targetSeq;
  // 서버 답(3 ~ 4초)을 기다리지 않고 받아 둔 원가율로 바로 다시 그림 (12/1) → 답이 오면 '원가율 낮추는 방법'까지 새 기준으로 채움
  if (before) {
    renderCosts({ ...before, target_ratio_pct: T, menus: before.menus.map((m) => retarget(m, T)) }, false);
    $("#costCard").classList.add("recalc");
  }
  try {
    const r = await sendJSON("/api/store/target", "PUT", { target: T });
    if (n === targetSeq) renderCosts(r, false);
  } catch (err) {
    if (n === targetSeq && before) renderCosts(before, false);
    oops(err, "기준을 바꾸지 못했어요");
  }
});
let lastCosts = null, targetSeq = 0;   // 마지막으로 그린 원가율 응답 · 기준을 연달아 바꿀 때 마지막 답만 그리기
// 기준만 바뀐 메뉴 한 줄: 판정을 서버(store/receipts.py cost_report)와 같은 규칙으로 다시
function retarget(m, T) {
  const v = m.cost_ratio_pct, nx = m.next_ratio_pct ?? 0;
  if (v == null) return m;
  return { ...m, verdict: v >= T ? "높아요" : nx >= T ? "다음 주 높아져요" : "괜찮아요", high: m.high && (v >= T || nx >= T) };
}

function renderCosts(r, withChange) {
  const T = costTarget = r.target_ratio_pct;
  lastCosts = r;
  $("#costCard").classList.remove("recalc");
  const pick = SIGNED_IN
    ? `<select id="costTarget" class="cost-target" aria-label="원가율 기준">${COST_TARGETS.map((t) => `<option value="${t}"${t === T ? " selected" : ""}>${t}%</option>`).join("")}</select>`
    : `<b>${T}%</b>`;
  $("#costCard").innerHTML = `
    <p class="cost-guide">원가율 ${pick}까지 괜찮아요.</p>
    <div class="cost-cards">${r.menus.map((m) => {
      const v = m.cost_ratio_pct;
      const ch = withChange && m.change_pt
        ? `<small class="cost-change ${m.change_pt > 0 ? "up" : "down"}">${m.change_pt > 0 ? "▲" : "▼"} ${Math.abs(m.change_pt)}%p</small>` : "";
      // 높음(빨강) · 빠듯(노랑: 지금은 괜찮지만 다음 주 기준을 넘음 = '다음 주 높아져요') · 충분(초록)
      const tone = v == null ? "" : v >= T ? "high" : (m.next_ratio_pct ?? 0) >= T ? "tight" : "ok";
      // 한 줄에 숫자 넷: 원가율(크게 · 색) | 판매가 | 1인분 재료비 | 남는 금액
      return `<article class="cost-card ${tone}">
        <div class="cost-menu-row"><h3 class="cost-menu">${esc(m.menu)}</h3>
          <button class="btn cost-edit" type="button" data-mid="${m.menu_id}"><span class="pen-flip" aria-hidden="true">✎</span> 수정</button></div>
        <dl class="cost-stats">
          <div class="cost-main"><dt>원가율 <span class="cost-verdict">${esc(m.verdict)}</span></dt>${v == null ? `<dd class="cost-none">계산 전</dd>` : `<dd>${v}<em>%</em>${ch}</dd>`}</div>
          <div><dt>판매가</dt><dd>${won(m.price)}</dd></div>
          <div><dt>1인분 재료비</dt><dd>${v == null ? "-" : won(m.cost_per_serving)}</dd></div>
          <div><dt>남는 금액</dt><dd>${v == null ? "-" : won(m.margin)}</dd></div>
        </dl>
        ${v == null ? `<p class="cost-next">재료 가격을 몰라서 아직 계산하지 못했어요. 영수증을 올리거나 [수정]에서 가격을 넣어 주세요</p>`
          : m.items_without_price ? `<p class="cost-next">가격을 모르는 재료 ${m.items_without_price}가지는 빠져서 실제 원가율은 더 높아요</p>` : ""}
        ${m.next_ratio_pct != null && Math.abs(m.next_ratio_pct - v) >= 0.5 ? `<p class="cost-next">다음 주 예상 원가율 <b>${m.next_ratio_pct}%</b> (야채 시세 예측 반영)</p>` : ""}
        ${m.high ? costPlan(m) : ""}
      </article>`;   // 원가율이 괜찮은 메뉴에는 제안 칸을 띄우지 않음 (대체 재료는 '원가율 낮추는 방법' 안에서만)
    }).join("")}</div>
    ${r.menus.length ? `<p class="muted small">레시피에 주재료만 들어 있어 실제보다 원가율이 조금 낮게 나와요.</p>`
      : `<p class="muted">아직 메뉴가 없어요. [+ 메뉴 추가]로 메뉴를 넣으면 원가율을 계산해 드려요.</p>`}`;
  fitCpWhat();
}

// 원가율 낮추는 방법 카드의 내용은 늘 한 줄: 칸보다 길면(예: 돼지고기 앞다리 50% → 수입 돼지고기 삼겹살) 글자를 칸에 맞을 때까지 조금씩 줄임
// → 세 카드 높이가 같아져 옆 카드에 빈 여백이 생기지 않음. 화면 폭이 바뀌면 다시 맞춤
function fitCpWhat() {
  document.querySelectorAll("#costCard .cp-what").forEach((el) => {
    el.style.fontSize = "";
    el.classList.remove("wrap");
    if (!el.clientWidth) return;   // 숨겨진 칸은 폭을 잴 수 없음
    let size = parseFloat(getComputedStyle(el).fontSize);
    while (el.scrollWidth > el.clientWidth + 1 && size > 10) { size -= 0.5; el.style.fontSize = `${size}px`; }
    // 10px로도 안 들어가는 아주 좁은 화면만 글자가 잘리지 않게 원래 크기로 두 줄 (12/1: 13px → 10px, 휴대폰도 한 줄로)
    if (el.scrollWidth > el.clientWidth + 1) { el.style.fontSize = ""; el.classList.add("wrap"); }
  });
}
let fitCpTimer;
addEventListener("resize", () => { clearTimeout(fitCpTimer); fitCpTimer = setTimeout(fitCpWhat, 150); });
document.fonts?.ready.then(fitCpWhat);   // 글꼴을 다 받은 뒤 폭이 달라지면 다시 맞춤

// 원가율 낮추는 방법 카드: '대체 재료' 칩 옆에 '⚠ 원산지 표시 변경 필요' 글자 → 마우스를 올리면(휴대폰은 누르면) 설명 말풍선 (카드 높이는 그대로)
let cpOriginSeq = 0;
const cpOrigin = (s) => {
  if (!s?.origin_notice) return "";
  const [head, ...rest] = s.origin_notice.split(":");
  const id = `cpOrigin${++cpOriginSeq}`;
  return `<span class="cp-origin-wrap"><button type="button" class="cp-origin"${rest.length ? ` aria-describedby="${id}"` : ""}>⚠ ${esc(head.trim())}</button>${rest.length
    ? `<span class="cp-tip" role="tooltip" id="${id}">${esc(rest.join(":").trim())}</span>` : ""}</span>`;
};
// 대체 재료 카드 맨 아래: 다른 후보(예: 수입 돼지고기)
const swapExtra = (s) => (s?.others || []).length
  ? `<p class="swap-others">다른 후보: ${s.others.map((o) => `${esc(o.to)} (1인분 ${won(o.saving_per_serving)} 절약, 원가율 ${o.new_ratio_pct}%)`).join(", ")}</p>` : "";

// 원가율 40% 이상(지금 또는 다음 주): 원가율 낮추는 방법(가격 · 재료 · 메뉴)을 함께 보여 줌 — 고르는 건 사장님 (유저플로우 v2)
// 방법마다 카드 하나: 종류 칩 · 바꾸는 것 · 원가율 · 남는 금액(또는 아끼는 돈) — 고르는 건 사장님
// 찾은 방법만 카드로 (12/2: '바꿀 만한 재료가 없어요' 같은 빈 카드는 할 게 없어서 뺌). 하나도 없으면 안내 한 줄
function costPlan(m) {
  const p = m.price_up, s = m.swap, k = m.push_menu;
  const opts = [
    { kind: "price", label: "가격 조정", ratio: p?.new_ratio_pct, none: "계산할 수 없어요",
      what: p && `<s>${won(m.price)}</s><i aria-label="에서">→</i><b>${won(p.price)}</b>`,
      key: p?.basis === "다음 주 예상 원가" ? "남는 금액(다음 주 원가로 계산)" : "남는 금액", val: p && won(p.new_margin) },
    { kind: "swap", label: "대체 재료", ratio: s?.new_ratio_pct, none: "바꿀 만한 재료가 없어요",
      what: s && `${esc(cleanName(s.from))} ${s.share_pct}%<i aria-label="대신">→</i><b>${esc(s.to)}</b>`,
      key: "1인분", val: s && `${won(s.saving_per_serving)} 절약` },
    { kind: "menu", label: "메뉴 제안", ratio: k?.cost_ratio_pct, none: "원가율이 괜찮은 다른 메뉴가 없어요",
      what: k && `<b>${esc(k.menu)} 판매 늘리기</b>`, key: "남는 금액", val: k && won(k.margin) },
  ];
  const found = opts.filter((o) => o.ratio != null);
  if (!found.length) return `<div class="cost-plan"><b class="cp-title">원가율 낮추는 방법</b>
    <p class="cp-none">지금은 원가율을 낮출 방법을 찾지 못했어요. 재료를 사는 곳을 바꾸거나 양을 조정해 보세요.</p></div>`;
  return `<div class="cost-plan">
    <b class="cp-title">원가율 낮추는 방법</b>
    <ol>${found.map((o) => `<li class="cp-${o.kind}">
      <div class="cp-head"><span class="cp-chip">${o.label}</span>${o.kind === "swap" && o.ratio != null ? cpOrigin(s) : ""}${o.ratio == null ? "" : `<p class="cp-what">${o.what}</p>`}</div>
      ${o.ratio == null ? `<p class="cp-none">${o.none}</p>` : `<dl><dt>원가율</dt><dd class="cp-ratio">${o.ratio}%</dd><dt>${o.key}</dt><dd class="cp-money">${o.val}</dd></dl>`}
      ${o.kind === "swap" ? swapExtra(s) : ""}
    </li>`).join("")}</ol>
  </div>`;
}

// 최근 영수증: 사진 카드 한 줄 (맨 앞 = 새 영수증 올리기 칸) · 양옆 작은 화살표로 넘김
const RC_PIC = `<svg viewBox="0 0 48 40" aria-hidden="true"><rect x="2" y="2" width="44" height="36" rx="1.5"/><circle cx="11" cy="11" r="3.5"/><path d="M5 35l12-15 7 8 8-12 11 19z"/></svg>`;
// 사진이 없는 영수증: 품목 몇 줄 · 합계로 작은 영수증 모양을 그려 넣음 (올리기 칸과 헷갈리지 않게)
const rcMini = (p) => `<span class="rc-mini" aria-hidden="true">
  <b>${esc(supplierName(p.supplier))}</b><small>${mmdd(p.purchased_on)}</small>
  ${(p.names || []).slice(0, 3).map((n) => `<i>${esc(n)}</i>`).join("")}${p.items > 3 ? `<i class="more">외 ${p.items - 3}줄</i>` : ""}
  <em>합계 ${won(p.total_amount)}</em></span>`;
// 제목 줄 도구는 아이콘만 (마우스를 올리면 이름): 정렬(최신순 = 화살표 · 날짜순 = 달력) · 전체 보기(네 칸) / 접기(한 줄) · 지우기
const RC_SORT_NEW = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16M3 16l4 4 4-4M14 6h7M14 12h5M14 18h3"/></svg>`;
const RC_SORT_DATE = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>`;
const RC_GRID = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/></svg>`;
const RC_FOLD = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="8" width="5" height="8" rx="1.2"/><rect x="9.5" y="8" width="5" height="8" rx="1.2"/><rect x="16" y="8" width="5" height="8" rx="1.2"/></svg>`;
const RC_TRASH = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4.5h6V7M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>`;
// 정렬: 최신순 = 방금 올린 영수증부터 (서버가 올린 순서로 줌) · 날짜순 = 산 날짜가 최근인 것부터
let rcSort = "new";
const rcSorted = (list) => rcSort === "date"
  ? [...list].sort((a, b) => b.purchased_on.localeCompare(a.purchased_on) || b.id - a.id) : list;
function receiptList(list, all = false) {
  const cards = rcSorted(list).map((p) => `<li class="rc-card" data-id="${p.id}">
    <span class="rc-check" aria-hidden="true"></span>
    <button class="rc-open rc-thumb" data-rid="${p.id}" type="button" title="사진과 품목 보기">
      ${p.image_url ? `<img src="${esc(p.image_url)}" alt="${mmdd(p.purchased_on)} 영수증 사진" loading="lazy">` : rcMini(p)}
    </button>
    <div class="rc-meta"><span class="rc-date">${+p.purchased_on.slice(5, 7)}월 ${+p.purchased_on.slice(8, 10)}일</span>
      <b title="${esc(supplierName(p.supplier))}">${esc(supplierName(p.supplier))}</b><span class="rc-price" title="${won(p.total_amount)}">${p.total_amount >= 1e6 ? `${Math.round(p.total_amount / 1e4).toLocaleString("ko-KR")}만원` : won(p.total_amount)}</span></div></li>`).join("");   // 100만 원 넘으면 만 원 단위 (12/2: 폰 카드에서 옆 카드와 겹침)
  return `<div class="rc-head"><h3 class="sub-h">최근 영수증</h3>
      ${list.length ? `<span class="rc-tools">
        <button class="rc-ic rc-sort" type="button" data-sort="${rcSort === "new" ? "date" : "new"}"
          title="${rcSort === "new" ? "최신순" : "날짜순"} (누르면 ${rcSort === "new" ? "날짜순" : "최신순"})" aria-label="정렬: ${rcSort === "new" ? "최신순" : "날짜순"}">${rcSort === "new" ? RC_SORT_NEW : RC_SORT_DATE}${rcSort === "new" ? "최신순" : "날짜순"}</button>
        <button class="rc-ic rc-all" type="button" aria-expanded="${all}" title="${all ? "접기" : "전체 보기"}" aria-label="${all ? "접기" : "전체 보기"}">${all ? RC_FOLD : RC_GRID}</button>
        <button class="rc-trash" type="button" title="여러 장 골라서 지우기" aria-label="여러 장 골라서 지우기">${RC_TRASH}</button>
        <span class="rc-sel-bar"><span class="rc-sel-count">골라 주세요</span>
          <button class="rc-remove rc-sel-del" type="button" disabled>지우기</button><button class="rc-sel-cancel" type="button">취소</button></span>
      </span>` : ""}</div>
    <div class="rc-strip-wrap">
      <button class="rc-arrow prev" type="button" aria-label="앞 영수증 보기" disabled><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 6l-6 6 6 6"/></svg></button>
      <ul class="rc-strip">
        <li class="rc-card"><button class="rc-thumb rc-add-tile" type="button" title="눌러서 영수증 사진이나 PDF 올리기">
          <span class="rc-add-icon">${RC_PIC}<i aria-hidden="true">+</i></span><b>영수증 올리기</b><small>눌러서 사진·PDF 선택</small></button></li>
        ${cards}
      </ul>
      <button class="rc-arrow next" type="button" aria-label="다음 영수증 보기" disabled><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 6l6 6-6 6"/></svg></button>
    </div>`;
}
// 화살표: 더 넘길 게 없으면 흐리게 (자리는 그대로라 줄이 흔들리지 않음)
function rcArrows() {
  const s = $("#receiptList .rc-strip");
  if (!s) return;
  const max = s.scrollWidth - s.clientWidth - 2;
  $("#receiptList .rc-arrow.prev").disabled = s.scrollLeft <= 2;
  $("#receiptList .rc-arrow.next").disabled = s.scrollLeft >= max;
}
// all: [전체 보기]로 모든 날짜를 받아 사진 카드를 여러 줄로 펼침 · 접으면 마지막 최근 목록으로
let rcRecent = [], rcShown = [], rcFlash = null;
function showReceiptList(list, all = false) {
  if (!all) rcRecent = list;
  rcShown = list;
  $("#receiptList").classList.remove("selecting");
  $("#receiptList").classList.toggle("all", all);
  $("#receiptList").innerHTML = receiptList(list, all);
  if (rcFlash) { $(`#receiptList .rc-card[data-id="${rcFlash}"]`)?.classList.add("rc-flash"); rcFlash = null; }
  rcArrows();
  document.querySelectorAll("#receiptList .rc-strip img").forEach((i) => i.addEventListener("load", rcArrows, { once: true }));
  // 사진이 다 오면 깜빡임(자리표시)을 멈춤. 실패해도 멈춤
  document.querySelectorAll("#receiptList .rc-thumb img").forEach((i) => {
    const done = () => i.classList.add("loaded");
    if (i.complete) done(); else { i.addEventListener("load", done, { once: true }); i.addEventListener("error", done, { once: true }); }
  });
}
$("#receiptList").addEventListener("scroll", rcArrows, true);
addEventListener("resize", rcArrows);

// 12/3: 다른 폰 · 창에서 지운 영수증이 남아 사진이 깨져 보이지 않게 → 앱 · 탭으로 돌아오거나 사진이 안 열리면 목록을 새로 받음
// 사진 주소는 1시간짜리라, 오래 켜 둔 화면에서 사진이 안 열려도 새로 받으면 다시 보임
let rcFixedAt = 0, rcPhotoTries = 0;
async function rcRefresh(fromPhoto = false) {
  const box = $("#receiptList");
  if (!SIGNED_IN || !box || box.classList.contains("selecting")) return;
  if (fromPhoto) {   // 한 번에 여러 장이 깨져도 한 번만, 서버에도 없는 사진이면 1분에 3번까지만
    if (Date.now() - rcFixedAt > 60000) rcPhotoTries = 0;
    if (Date.now() - rcFixedAt < 3000 || rcPhotoTries >= 3) return;
    rcPhotoTries++;
  } else rcPhotoTries = 0;
  rcFixedAt = Date.now();
  if (!box.classList.contains("all")) return loadCosts(false);
  try {
    const { receipts } = await getJSON("/api/receipts");
    const ids = new Set(receipts.map((p) => p.id));
    rcRecent = rcRecent.filter((p) => ids.has(p.id));   // '최근' 으로 돌아갈 때도 지운 것은 빼고
    showReceiptList(receipts, true);
  } catch (e) {}
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") rcRefresh(); });
$("#receiptList").addEventListener("error", (e) => { if (e.target.tagName === "IMG") rcRefresh(true); }, true);

async function loadCosts(full = true) {
  try {
    const r = await getJSON("/api/costs", { auth: true });
    sales.costPer = Object.fromEntries((r.menus || []).filter((m) => m.cost_per_serving != null).map((m) => [m.menu_id, m.cost_per_serving]));
    if (sales.data && sales.open && $("#spMargin")) salesTotals();
    if (r.locked) showSalesLock();
    else if (full) { renderCosts(r, false); if (!menuFetch) menusStale(); }   // 처음 열 때 메뉴 창 자료 미리 받기
    showReceiptList(r.receipts);
  } catch (e) {
    if (full) $("#costCard").innerHTML = `<p class="muted">${loadFail("원가율", e)}</p>`;
  }
}

// ---------------------------------------------------------------
// 메뉴 고치기 · 추가: 카드마다 [수정], 제목 옆 [+ 메뉴 추가] — 둘 다 같은 입력 창
// 저장하면 Supabase(팀 공용 데이터)에 바로 반영됨. 메뉴는 지우지 않고 '판매 중지'만 (판매 기록 보존)
// ---------------------------------------------------------------
let menuData = null;   // { items(재료 · 최근 영수증 단가), menus(레시피 포함), templates(자주 쓰는 메뉴) }
const menuItem = (id) => menuData.items.find((i) => i.id === +id);
// kg 재료는 g로 보여 주고 받음 (0.02kg보다 20g이 읽기 쉬움)
const qtyUnit = (it) => (!it ? "" : it.unit === "kg" ? "g" : it.unit);
const showQty = (it, q) => (it && it.unit === "kg" ? +(q * 1000).toFixed(1) : +(+q).toFixed(3));
const saveQty = (it, v) => (it && it.unit === "kg" ? v / 1000 : v);

// 메뉴 창 자료는 3초쯤 걸려서 미리 받아 둠 → [수정] · [+ 메뉴 추가]를 누르면 바로 열림
// 메뉴 · 영수증(재료 가격)이 바뀌면 다시 받아 둠 (menusStale)
let menuFetch = null;
function menusStale() {
  menuFetch = getJSON("/api/menus").catch(() => null);
}
if (STORE_VIEW) menusStale();   // 나의 가게를 열자마자 받기 시작 (원가율 칸을 기다리지 않고) → 페이지를 열고 바로 [수정]을 눌러도 덜 기다림
async function openMenuEditor(menuId) {
  const modal = $("#menuModal"), box = $("#menuModalBody");
  box.innerHTML = `<div class="reading"><div class="spinner"></div><b>메뉴를 불러오는 중이에요</b></div>`;
  modal.hidden = false;
  try { menuData = (menuFetch && await menuFetch) || await getJSON("/api/menus"); }
  catch (e) { box.innerHTML = `<p class="rc-warn">${esc(e.message)}</p>`; return; }
  cleanNames(menuData.items, "name");   // 저장은 번호(영수증 줄은 raw_name)로 해서 보이는 이름만 다듬음
  menuForm(menuId ? menuData.menus.find((x) => x.id === +menuId) : null);
}

// 재료는 검색 칸 하나로 고름: 표준 재료 · 재고 재료 · 영수증 재료가 한 목록 (사장님은 어디서 온 건지 몰라도 됨)
// 누르기만 하면 목록은 안 뜸 (목록에서만 골라야 하는 줄 알아서). 글자를 치면 칸 바로 아래에 맞는 재료가 한 줄씩 뜸 (검색창 자동완성처럼)
// 버튼을 누르거나 이름이 딱 맞으면 숨은 칸(.mf-item)에 재료 번호를 넣음
const flatName = (t) => String(t || "").replace(/\s/g, "");
const itemByName = (t) => menuData.items.find((i) => flatName(i.name) === flatName(t));
const recipeRow = (r = {}) => `<li class="mf-row" data-loss="${r.loss || 0}">
  <span class="mf-pick"><input class="mf-name" maxlength="40" placeholder="재료 이름을 쳐 주세요 (예: 양파)" aria-label="재료" autocomplete="off"
    value="${esc(menuItem(r.item_id)?.name || "")}"><input type="hidden" class="mf-item" value="${r.item_id ?? ""}">
    <ul class="mf-picks" hidden></ul></span>
  <span class="mf-amount"><input class="mf-qty" type="number" inputmode="decimal" min="0" step="any" aria-label="1인분 양"
    value="${r.qty != null ? showQty(menuItem(r.item_id), r.qty) : ""}"><span class="mf-unit"></span></span>
  <button type="button" class="mf-del" aria-label="이 재료 빼기">✕</button>
  <small class="mf-noprice" hidden>영수증 가격 없음 <button type="button" class="mf-setprice">가격 넣기</button></small></li>`;   // 안내는 ✕ 뒤에 (앞에 두면 ✕ 가 다음 줄로 밀림)

function menuForm(m) {
  const add = !m;
  const onSale = new Set(menuData.menus.filter((x) => x.active).map((x) => x.name));
  const tpl = menuData.templates.filter((t) => !onSale.has(t.name));
  const box = $("#menuModalBody");
  box.innerHTML = `<h3>${add ? "메뉴 추가" : `${esc(m.name)} 고치기`}</h3>
    <p class="muted small">고치는 대로 아래에 원가율이 바로 계산돼요. [저장]을 눌러야 반영돼요.</p>
    ${add && tpl.length ? `<div class="mf-tpl"><b>자주 쓰는 메뉴에서 선택</b>
      <div>${tpl.map((t) => `<button type="button" class="btn" data-tpl="${esc(t.name)}">${esc(t.name)}</button>`).join("")}</div>
      <small>누르면 1인분 재료가 채워져요. 우리 가게에 맞게 양만 고쳐 주세요.</small></div>` : ""}
    <form class="menu-form" id="menuForm" novalidate>
      <label class="mf-field mf-price"><span>판매가</span><span><input id="mfPrice" type="number" inputmode="numeric" min="100" step="100"
        value="${m ? m.price : ""}" placeholder="예: 9000"> 원</span></label>
      <label class="mf-field"><span>메뉴 이름</span><input id="mfName" maxlength="30" value="${m ? esc(m.name) : ""}" placeholder="예: 김치찌개"></label>
      <div class="mf-field"><span>1인분 재료</span>
        <ul class="mf-rows" id="mfRows">${(m ? m.recipe : [{}]).map(recipeRow).join("")}</ul>
        <button type="button" class="btn mf-add" id="mfAddRow">+ 재료 추가</button></div>
      <div class="mf-preview" id="mfPreview" aria-live="polite"></div>
      <p class="rc-warn" id="mfMsg" hidden></p>
      <div class="mf-actions">
        ${add ? "" : `<button type="button" class="btn mf-stop" id="mfStop">판매 중지</button>`}
        <button type="button" class="btn" id="mfCancel">취소</button>
        <button type="submit" class="btn primary" id="mfSave">저장</button>
      </div>
    </form>`;
  const rows = $("#mfRows");
  menuCalc();
  box.querySelector(".mf-tpl")?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-tpl]");
    if (!b) return;
    const t = menuData.templates.find((x) => x.name === b.dataset.tpl);
    $("#mfName").value = t.name;
    rows.innerHTML = t.recipe.map(recipeRow).join("");
    menuCalc();
    $("#mfPrice").focus();
  });
  $("#mfAddRow").onclick = () => { rows.insertAdjacentHTML("beforeend", recipeRow()); rows.lastElementChild.querySelector(".mf-name").focus(); menuCalc(); };
  rows.onmousedown = (e) => { if (e.target.closest("[data-pick]")) e.preventDefault(); };   // 버튼을 눌러도 글자 칸에서 커서가 안 빠지게
  rows.addEventListener("focusout", (e) => { if (e.target.classList.contains("mf-name")) e.target.closest(".mf-row").querySelector(".mf-picks").hidden = true; });
  rows.onclick = (e) => {
    const pick = e.target.closest("[data-pick]");
    if (pick) {
      const li = pick.closest(".mf-row"), it = menuItem(pick.dataset.pick);
      li.querySelector(".mf-name").value = it.name; li.querySelector(".mf-item").value = it.id;
      li.querySelector(".mf-picks").hidden = true;
      menuCalc(); li.querySelector(".mf-qty").focus();
      return;
    }
    if (e.target.closest(".mf-del")) { e.target.closest(".mf-row").remove(); menuCalc(); }
    if (e.target.closest(".mf-setprice")) setItemPrice(e.target.closest(".mf-setprice"));
  };
  $("#menuForm").oninput = (e) => {
    if (e.target.classList.contains("mf-name")) mfPicks(e.target);
    menuCalc();
  };
  $("#mfCancel").onclick = closeMenu;
  if (!add) $("#mfStop").onclick = () => stopMenu(m);
  $("#menuForm").onsubmit = async (e) => {
    e.preventDefault();
    const typo = [...rows.querySelectorAll(".mf-name")].find((x) => x.value.trim() && !x.nextElementSibling.value);
    if (typo) { $("#mfMsg").textContent = `'${typo.value.trim()}'은(는) 목록에 없는 재료예요. 검색해서 나온 이름을 골라 주세요`; $("#mfMsg").hidden = false; typo.focus(); return; }
    const recipe = [...rows.querySelectorAll(".mf-row")].map((li) => {
      const it = menuItem(li.querySelector(".mf-item").value), v = parseFloat(li.querySelector(".mf-qty").value);
      return it && v > 0 ? { item_id: it.id, qty: saveQty(it, v), raw_name: it.raw_name } : null;   // raw_name: 영수증 줄에서 가져온 재료 (저장할 때 재료가 됨)
    }).filter(Boolean);
    const btn = $("#mfSave"), msg = $("#mfMsg");
    btn.disabled = true; btn.textContent = "저장하는 중"; msg.hidden = true;
    try {
      // 다른 창에서 이 메뉴를 먼저 고쳤으면 덮어쓰기 전에 물어봄 (창을 연 때의 메뉴와 지금 서버의 메뉴를 비교)
      if (!add) {
        const now = (await getJSON("/api/menus")).menus.find((x) => x.id === m.id);
        const key = (x) => JSON.stringify([x.name, x.price, x.active, x.recipe.map((r) => [r.item_id, r.qty, r.loss]).sort()]);   // 재료 줄 순서는 서버가 안 정해서 정렬
        if (now && key(now) !== key(m)
            && !confirm(`'${m.name}' 메뉴를 다른 창에서 먼저 고쳤어요.\n\n[확인] 지금 이 창 내용으로 저장\n[취소] 저장하지 않고 바뀐 내용 다시 불러오기`)) {
          menusStale();
          return openMenuEditor(m.id);
        }
      }
      const r = await sendJSON(add ? "/api/menus" : `/api/menus/${m.id}`, add ? "POST" : "PUT",
        { name: $("#mfName").value.trim(), price: parseInt($("#mfPrice").value, 10) || null, recipe,
          ...(add ? {} : { base: { name: m.name, price: m.price, recipe: m.recipe } }) });   // base: 창을 열었을 때 본 메뉴 (다른 창이 먼저 고쳤으면 서버가 거절)
      closeMenu();
      afterMenuChange(r, add ? `'${r.name}' 메뉴를 추가했어요.` : `'${r.name}' 메뉴를 고쳤어요.`);
    } catch (err) {
      msg.textContent = err.message; msg.hidden = false;
      btn.disabled = false; btn.textContent = "저장";
    }
  };
}

function mfPicks(input) {
  const q = flatName(input.value), it = itemByName(input.value), ul = input.closest(".mf-row").querySelector(".mf-picks");
  input.nextElementSibling.value = it?.id ?? "";
  const at = (i) => flatName(i.name).replace(/^\*/, "").indexOf(q);   // 친 글자로 시작하는 이름부터 ('양' → 양파가 한우 양지보다 앞)
  const hits = q ? menuData.items.filter((i) => at(i) >= 0).sort((a, b) => (at(a) > 0) - (at(b) > 0)).slice(0, 8) : [];
  ul.innerHTML = hits.map((i) => `<li><button type="button" data-pick="${i.id}"${i.id === it?.id ? ' class="on"' : ""}>${esc(i.name)} <small>${esc(i.unit)}</small></button></li>`).join("")
    || `<li class="muted small">목록에 없는 재료예요. 다른 이름으로 쳐 보세요</li>`;
  ul.hidden = !q;   // 딱 맞아도 목록은 그대로 두고 맞은 버튼만 초록 (숨기면 사라진 줄 앎). 버튼을 누르거나 칸을 벗어나면 닫힘
  if (q) ul.scrollIntoView({ block: "nearest" });   // 아래쪽 재료 칸이면 목록이 창 밖으로 잘려서 창을 내려 보여 줌
}

// 영수증 가격이 없는 재료: 사장님이 기준 단위당 가격을 직접 넣음 → 바로 원가율에 씀 (나중에 영수증이 오면 그 값으로)
async function setItemPrice(btn) {
  const it = menuItem(btn.closest(".mf-row").querySelector(".mf-item").value);
  const v = prompt(`${it.name} 1${it.unit} 가격을 원으로 적어 주세요`, "");
  if (v == null) return;
  const price = parseInt(v.replace(/[^0-9]/g, ""), 10);
  if (!(price > 0)) return alert("가격을 숫자로 적어 주세요");
  btn.disabled = true;
  try {
    await sendJSON("/api/menus/price", "POST", { item_id: it.id, price });
    it.price = price;
    menuCalc();
  } catch (err) { oops(err, "가격을 저장하지 못했어요"); }
  btn.disabled = false;
}

// 원가율 미리 보기: 재료마다 최근 영수증 단가 × 1인분 양 (화면의 메뉴별 원가율과 같은 계산)
function menuCalc() {
  const price = parseInt($("#mfPrice").value, 10) || 0;
  let cost = 0, n = 0;
  const unknown = [];
  for (const li of $("#mfRows").querySelectorAll(".mf-row")) {
    const it = menuItem(li.querySelector(".mf-item").value), v = parseFloat(li.querySelector(".mf-qty").value);
    li.querySelector(".mf-unit").textContent = qtyUnit(it);
    li.querySelector(".mf-noprice").hidden = !it || it.price != null;
    if (!it || !(v > 0)) continue;
    if (it.price == null) { unknown.push(it.name); continue; }
    cost += saveQty(it, v) / (1 - +li.dataset.loss) * it.price;
    n++;
  }
  const ratio = price && n ? +(cost / price * 100).toFixed(1) : null;
  const tone = { up: "high", warnc: "tight", down: "ok" }[ratioCls(ratio)] || "";
  $("#mfPreview").className = `mf-preview ${tone}`;
  $("#mfPreview").innerHTML = ratio == null
    ? `<span class="muted">판매가와 재료를 넣으면 원가율이 계산돼요</span>`
    : `<span>원가율 <b class="mf-ratio">${ratio}%</b></span><span>1인분 재료비 <b>${won(cost)}</b></span><span>남는 금액 <b>${won(price - cost)}</b></span>
       ${unknown.length ? `<small>${unknown.map(esc).join(", ")}은(는) 영수증 가격이 없어 빠졌어요</small>` : ""}`;
}

async function stopMenu(m) {
  if (!confirm(`'${m.name}'을(를) 판매 중지할까요?\n\n원가율과 내일 준비 목록에서 빠지고, 지금까지의 판매 기록은 그대로 남아요.\n나중에 같은 이름으로 추가하면 다시 판매돼요.`)) return;
  const btn = $("#mfStop");
  btn.disabled = true;
  try {
    const r = await sendJSON(`/api/menus/${m.id}/stop`, "POST");
    closeMenu();
    afterMenuChange(r, `'${r.name}' 메뉴를 판매 중지했어요. 판매 기록은 남아 있어요.`);
  } catch (err) {
    $("#mfMsg").textContent = err.message; $("#mfMsg").hidden = false;
    btn.disabled = false;
  }
}

function afterMenuChange(r, text) {
  menusStale();
  renderCosts(r, false);
  $("#costCard").insertAdjacentHTML("afterbegin", `<p class="ok">${esc(text)}</p>`);
  showReceiptList(r.receipts);
  loadMyItems();
  loadDemand();
  // 판매 기록 표도 새 메뉴 목록으로 (추가한 메뉴 칸이 생기고 판매 중지한 메뉴는 빠짐). 고치던 숫자는 먼저 저장
  if (sales.data && !salesLocked) salesFlush().then((ok) => { if (ok) loadSales(sales.data.date, sales.open); });
}

const closeMenu = () => { $("#menuModal").hidden = true; };
$("#menuModalClose").onclick = closeMenu;
$("#menuModal").onclick = (e) => { if (e.target.id === "menuModal") closeMenu(); };
$("#menuAddBtn").onclick = () => openMenuEditor(null);
$("#costCard").addEventListener("click", (e) => {
  const b = e.target.closest(".cost-edit");
  if (b) openMenuEditor(b.dataset.mid);
  // 원산지 안내 말풍선: 휴대폰처럼 마우스가 없으면 눌러서 열고 닫음 (다른 곳을 누르면 닫힘)
  const o = e.target.closest(".cp-origin-wrap");
  document.querySelectorAll("#costCard .cp-origin-wrap.open").forEach((w) => { if (w !== o) w.classList.remove("open"); });
  if (o) o.classList.toggle("open");
});

$("#demoReceipts").innerHTML = DEMO_RECEIPTS.map(([f, label]) =>
  `<button data-f="${f}"><img src="/receipts_demo/${f}.png" alt="" loading="lazy"><span>${label}</span></button>`).join("");
$("#demoReceipts").onclick = async (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  readReceipt(await (await fetch(`/receipts_demo/${b.dataset.f}.png`)).blob());
};
$("#receiptFile").onchange = (e) => {
  const f = e.target.files[0];
  if (!f) return;
  // 사진 · PDF 가 아니면 읽기 전에 바로 알려 줌 ('사진을 열지 못했어요'보다 무엇을 올려야 하는지 알게)
  if (f.type && !/^image\//.test(f.type) && !isPdf(f)) {   // 종류를 모르는 파일(type 빈칸)은 일단 읽어 봄
    $("#receiptStart").hidden = true;
    $("#receiptResult").innerHTML = `<p class="rc-warn">영수증 사진이나 PDF만 올릴 수 있어요.</p><button class="btn" id="receiptAgain">다시 하기</button>`;
    $("#receiptAgain").onclick = resetReceipt;
    return;
  }
  readReceipt(f);
};

// 영수증 분석 한 달 무료 (로그인한 사장님마다, 처음 읽은 날부터 30일 — 서버 account/trial.py)
// - 첫 화면 체험 버튼: 한 달 무료 → (시작 전) · 무료 D-n → · 끝나면 구독하기 →
// - 다 쓰면 나의 가게 영수증 분석 칸 전체를 흐리게 하고 안내 글을 띄움 (안의 버튼은 눌리지 않게)
function setTrial(t) {
  const locked = !!t?.locked;
  $("#receipt").classList.toggle("locked", locked);
  $("#receiptLock").hidden = !locked;
  ["#receiptStart", "#receiptResult", "#receiptList"].forEach((s) => { $(s).inert = locked; });
  // 잠금 화면 제목 밑 한 줄: 찾은 금액이 있으면 금액, 없으면 '원가율을 살펴봤어요'
  if (t) $("#receiptFound").innerHTML = t.found > 0
    ? `한 달 동안 <b>${won(t.found)}</b> 아낄 곳을 찾았어요`
    : "한 달 동안 영수증으로 원가율을 살펴봤어요";
  const go = $(".receipt-link .receipt-go");
  if (go && t) go.textContent = t.paid ? "→" : locked ? "구독하기 →" : t.since ? `무료 D-${t.left} →` : "한 달 무료 →";
  $(".receipt-link")?.classList.toggle("used-up", locked);   // 다 쓰면 카드는 회색, 구독하기 버튼만 노랑
  $(".receipt-link")?.classList.toggle("paid", !!t?.paid);   // 구독 중이면 화살표만 → 동그라미 크기를 식자재 구매와 같게
  // 구독 버튼(영수증 분석 제목 줄): 늘 보임. 구독 중이면 '살피 플러스 구독 중'(누르면 구독 관리), 아니면 '살피 플러스 구독하기' (12/2)
  const sub = $("#receiptHeadSub");
  sub.classList.toggle("on", !!t?.paid);
  sub.querySelector("span").textContent = t?.paid ? "살피 플러스 구독 중" : "살피 플러스 구독하기";
  sub.querySelector("small").hidden = !!t?.paid;
}
if (SIGNED_IN) authCall("/api/receipt/trial", { method: "GET", token: readLogin()?.access_token }).then(setTrial).catch(() => {});
// ---------------------------------------------------------------
// 살피 플러스 구독 · 결제 (서버 account/subscription.py)
// [월 9,900원으로 구독하기] → 바로 결제 → 결제 완료(결제 금액 · 이용 기간) / 결제 실패(다시 결제하기 · 돌아가기)
// - 토스 테스트 키가 있으면(mode=toss) 토스 결제창에 갔다가 · 없으면(mode=mock) 결제창 없이 서버가 바로 모의 승인
//   토스는 /?page=store&pay=success|fail 로 돌아옴 (아래 파일 끝에서 처리)
// - 결제가 끝난 뒤 창을 닫으면 새로고침해서 잠금(영수증 · 판매율 분석)을 풂
// ---------------------------------------------------------------
const PAY_FROM_KEY = "salpi_pay_from";   // 어느 잠금 칸에서 눌렀나 (토스에 갔다 와도 기억)
const PAY_GO = { receipt: ["영수증 분석하러 가기", "#receipt"], sales: ["판매율 분석 보러 가기", "#sales"], mypage: ["확인", "#my"],
  promo: ["나의 점포로", ""] };   // promo = 전통시장 상인 홍보 결제 (12/3, 같은 결제 화면 · 다른 주소)
const PAY_API = (from) => (from === "promo" ? "/api/market/promo" : "/api/subscribe");
const PAY_CHECK = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;
const PAY_X = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>`;
const PAY_WAIT = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 7v6M12 17h.01"/></svg>`;
let payPaid = false;
const payFrom = () => { try { return sessionStorage.getItem(PAY_FROM_KEY) || "receipt"; } catch (e) { return "receipt"; } };
const payWait = (msg) => payShow(`<div class="reading"><div class="spinner"></div><b>${msg}</b></div>`);
function payShow(html) { $("#payBody").innerHTML = html; $("#payModal").hidden = false; }
// 결제가 끝났으면 잠금을 풀려고 새로고침 (누른 칸으로 바로 이동)
function payClose() {
  $("#payModal").hidden = true;   // 새로고침은 새 페이지가 뜰 때까지 몇 초 걸려서, 창부터 바로 닫음
  if (!payPaid) return;
  window.history.replaceState(null, "", `/?page=store${PAY_GO[payFrom()]?.[1] || ""}`);
  location.reload();
}

async function openPay(from) {
  if (!SIGNED_IN) return goLogin();
  try { sessionStorage.setItem(PAY_FROM_KEY, from); } catch (e) {}
  payWait("결제하는 중이에요");
  let o;
  try { o = await authCall(`${PAY_API(from)}/checkout`, { token: readLogin()?.access_token }); }
  catch (e) { return payFail(e.message); }
  if (o.mode === "toss") return tossPay(o);
  payConfirm({ order_id: o.order_id, amount: o.amount });   // 모의 결제: 결제창 없이 바로 승인
}

// 토스 결제창(테스트 키): 결제가 끝나면 successUrl · failUrl 로 페이지가 바뀌어 돌아옴. 결제창을 닫으면 여기서 실패로
async function tossPay(o) {
  try {
    if (!window.TossPayments) await new Promise((ok, no) => {
      const sc = document.createElement("script");
      sc.src = "https://js.tosspayments.com/v1/payment";
      sc.onload = ok;
      sc.onerror = () => no(new Error("결제창을 불러오지 못했어요. 인터넷 연결을 확인해 주세요."));
      document.head.appendChild(sc);
    });
    const back = `${location.origin}/?page=store&pay=`;
    await window.TossPayments(o.client_key).requestPayment("카드", { amount: o.amount, orderId: o.order_id, orderName: o.order_name,
      customerName: o.customer_name, successUrl: `${back}success`, failUrl: `${back}fail` });
  } catch (e) { payFail(e.code === "USER_CANCEL" ? "결제창을 닫았어요." : e.message); }
}

let payOrder = null;   // 지금 확인 중인 주문 번호 (다시 확인할 때 이 주문이 승인됐는지 봄)
async function payConfirm(body) {
  payOrder = body.order_id;
  payWait("결제를 확인하는 중이에요");
  try { payDone(await authCall(`${PAY_API(payFrom())}/confirm`, { token: readLogin()?.access_token, body })); }
  catch (e) {
    // 400 · 401 · 403 · 404 = 서버가 승인 전에 거절(금액 다름 · 토스 거절 · 로그인 만료) → 돈이 안 나감
    // 그 밖(503 · 인터넷 끊김)은 토스 승인 뒤 저장에서 멈췄을 수 있음 → 다시 결제 대신 구독 상태를 다시 확인
    if ([400, 401, 403, 404].includes(e.status)) payFail(e.message);
    else payUnsure();
  }
}

// ③ 결제 확인 중: 돈이 나갔는지 모를 때. [다시 결제하기]는 없음 (두 번 빠져나가지 않게)
function payUnsure(again) {
  payShow(`<div class="pay-card pay-result">
      <span class="pay-icon wait">${PAY_WAIT}</span>
      <h3>${again ? "아직 확인이 안 돼요" : "결제 확인 중이에요"}</h3>
      <p class="pay-msg">${again ? "잠시 뒤 다시 확인해 주세요.<br>계속 안 되면 문의해 주세요." : "카드에서 돈이 나갔다면<br>구독이 켜졌는지 확인해 볼게요"}</p>
      <button class="pay-btn" type="button" data-pay="check">구독 다시 확인하기</button>
      <button class="pay-back" type="button" data-pay="back">돌아가기</button></div>`);
  $('#payBody [data-pay="check"]').onclick = payRecheck;
  $('#payBody [data-pay="back"]').onclick = payClose;
}
async function payRecheck() {
  payWait("구독을 확인하는 중이에요");
  try {
    if (payFrom() === "promo") {   // 홍보 결제: 이번 주문이 홍보 결제 기록에 있으면 성공
      const { promo } = await authCall("/api/market/products", { method: "GET", token: readLogin()?.access_token });
      const p = promo.payments.find((x) => x.order_id === payOrder);
      if (p) return payDone({ ...promo, approved: { ...p, until: p.ends_on } });
      return payUnsure(true);
    }
    const s = await authCall("/api/subscribe", { method: "GET", token: readLogin()?.access_token });
    // 이번 주문이 최근 결제에 있어야 성공 (예전 결제로 구독 중이면 paid 만으로는 이번 결제가 됐는지 모름)
    const p = (s.payments || []).find((x) => x.order_id === payOrder);
    if (s.paid && p) return payDone({ ...s, approved: p });
  } catch (e) {}
  payUnsure(true);
}

// ① 결제 완료: 결제 금액 · 이용 기간(끝나는 날까지). 자동 결제는 없어서 다음 결제는 안 보여 줌
function payDone(s) {
  payPaid = true;
  const [label] = PAY_GO[payFrom()] || PAY_GO.receipt;
  payShow(`<div class="pay-card pay-result">
      <span class="pay-icon ok">${PAY_CHECK}</span>
      <h3>${payFrom() === "promo" ? "최저가 홍보가 시작됐어요" : "살피 플러스가 시작됐어요"}</h3>
      <dl class="pay-sum">
        <div><dt>결제 금액</dt><dd>${won(s.approved.amount)}</dd></div>
        <div><dt>${payFrom() === "promo" ? "홍보 기간" : "이용 기간"}</dt><dd>${mmdd(s.approved.until || s.until)}까지</dd></div>
      </dl>
      <button class="pay-btn" type="button" data-pay="go">${label}</button></div>`);
  $('#payBody [data-pay="go"]').onclick = payClose;
}

// ② 결제 실패: 서버가 알려 준 까닭이 있으면 같이
function payFail(msg) {
  payShow(`<div class="pay-card pay-result">
      <span class="pay-icon fail">${PAY_X}</span>
      <h3>결제가 안 됐어요</h3>
      <p class="pay-msg">돈은 나가지 않았어요.<br>${esc(msg || "카드 정보를 확인하고 다시 해 주세요.")}</p>
      <button class="pay-btn" type="button" data-pay="retry">다시 결제하기</button>
      <button class="pay-back" type="button" data-pay="back">돌아가기</button></div>`);
  $('#payBody [data-pay="retry"]').onclick = () => openPay(payFrom());
  $('#payBody [data-pay="back"]').onclick = payClose;
}

// ⓪ 구독 안내: 결제 전에 플러스로 얻는 것(혜택 카드 넷) → [9,900원 결제하기]로 결제
const PAY_FEATURES = [["영수증 한 장이면 끝", "재료값을 알아서 정리해요"], ["메뉴마다 남는 돈이 보여요", "한 그릇에 얼마 남는지 바로 알려요"],
  ["원가 오르면 해결책까지", "가격, 재료, 메뉴 중 사장님이 골라요"], ["내일 몇 그릇 팔릴지", "남거나 모자라지 않게 준비해요"]];
function payIntro(from) {
  if (!SIGNED_IN) return goLogin();
  payShow(`<div class="pay-card pay-intro">
      <button class="pay-back pay-top" type="button" data-pay="back">‹ 뒤로</button>
      <img src="/static/img/salpi_wave.png" alt="" draggable="false">
      <h3>살피 플러스로 원가 걱정 끝</h3>
      <p class="pay-price">월 <b>9,900</b>원</p>
      <ul class="pay-ben">${PAY_FEATURES.map(([t, d]) => `<li><i aria-hidden="true">✓</i><div><b>${t}</b><span>${d}</span></div></li>`).join("")}</ul>
      <button class="pay-btn pay-go" type="button" data-pay="buy">9,900원 결제하기</button>
      <p class="pay-refund">결제 후 환불은 안 돼요</p></div>`);
  $('#payBody [data-pay="back"]').onclick = payClose;
  $('#payBody [data-pay="buy"]').onclick = () => openPay(from);
}

// [월 9,900원으로 구독하기]: 영수증 분석 잠금 · 판매율 분석 잠금(나중에 그려지는 칸이라 문서에서 받음)
$("#receiptSubBtn").onclick = () => payIntro("receipt");
$("#receiptHeadSub").onclick = (e) => (e.currentTarget.classList.contains("on") ? openMypage("plan") : payIntro("receipt"));
document.addEventListener("click", (e) => { if (e.target.closest(".sales-sub-btn")) payIntro("sales"); });
$("#payClose").onclick = payClose;

// ---------------------------------------------------------------
// 전통시장 상인 (12/3, 서버 account/market.py · 근거 plan/bm/1203_bm_market_promo.md)
// - 나의 점포(/?page=store, 상인 계정): 홍보 상태 · 상품 올리기(참가격 품목 + 판매가 · 양) · 내 상품(다시 올리기 · 삭제)
// - 최저가 상품 홍보하기: 결제 화면(#payModal)에서 월 30,000원 → 첫 화면 '전통시장 최저가'에 참가격보다 싼 상품만
// - 첫 화면 '전통시장 최저가'(#deals): 홍보 중 점포가 3일 안에 올린 값, 싼 비율 순 ('홍보' 표시 · 상인이 올린 날)
// ---------------------------------------------------------------
const MARKET_ACC = readLogin()?.profile?.kind === "market";
if (MARKET_ACC) {
  document.body.classList.add("market-acc");
  const sb = document.querySelector("#storeBtn span");
  if (sb) sb.textContent = "나의 점포";
  $("#storeBtn")?.setAttribute("title", "나의 점포");
}
const kstDay = (iso) => new Date(iso).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric" });
const qtyText = (q, u) => `${+(+q).toFixed(2)}${u}`;
const PROMO_BEN = [["첫 화면에 우리 점포가 보여요", "참가격 최저가보다 싼 상품만 '홍보'로"], ["같은 양으로 비교해 보여 줘요", "대형마트 최저가보다 얼마 싼지 한눈에"],
  ["순서는 많이 싼 순", "돈을 더 내도 위로 올리지 않아요"], ["결제하면 한 달 내내", "30일 동안 고른 상품이 첫 화면에 계속 보여요"]];

const marketMap = (d) => `https://map.kakao.com/?q=${encodeURIComponent(`대구 ${d.market}`)}`;
function dealTile(d, mine = false, rank = 0) {   // rank: 첫 화면 순위 (참가격보다 많이 싼 순, 서버가 정렬)
  return `<article class="deal">
      <div class="deal-top">${rank ? `<span class="deal-rank${rank <= 3 ? " top" : ""}">${rank}위</span>` : ""}<span class="deal-tag">홍보</span></div>
      <p class="deal-shop"><b>${esc(d.market || "")}</b><span>${esc(d.store || "")}</span></p>
      ${d.market ? `<p class="deal-where"><span>${d.location ? `<b>${esc(d.location)}</b> · ` : ""}대구 ${esc(d.district || "")}</span>
        <a href="${marketMap(d)}" target="_blank" rel="noopener">시장 지도</a></p>` : ""}
      <h3>${esc(d.kca_item)}${d.note ? `<small>${esc(d.note)}</small>` : ""}</h3>
      <p class="deal-price"><b>${won(d.price)}</b> / ${qtyText(d.qty, d.unit)}</p>
      <p class="deal-vs">참가격 최저 ${won(d.kca_same)}<small>${esc(d.kca_chain || "")} · 같은 양</small></p>
      <p class="deal-save">${d.save_pct}% 싸요<small>${won(d.save)} 덜 내요</small></p>
      <p class="deal-date">${kstDay(d.posted_at)} ${mine ? "올린" : "상인이 올린"} 값</p></article>`;
}

// 첫 화면 '전통시장 최저가': [순위별] 많이 싼 순 한 줄로 · [종류별] 참가격 분류(채소 · 버섯 등)마다 묶음 (순위 번호는 전체 순위 그대로)
let dealsAll = [], dealsBy = "rank";
function drawDeals() {
  const ranked = dealsAll.map((d, i) => ({ d, rank: i + 1 })), tiles = (xs) => `<div class="deals-grid">${xs.map((x) => dealTile(x.d, false, x.rank)).join("")}</div>`;
  const groups = {};
  for (const x of ranked) (groups[x.d.category || "기타"] ||= []).push(x);
  $("#dealsCard").innerHTML = `<div class="deals-view mc-seg" role="group" aria-label="보는 방법">${[["rank", "순위별"], ["kind", "종류별"]].map(([k, n]) =>
      `<button type="button" data-deals="${k}" aria-pressed="${dealsBy === k}">${n}</button>`).join("")}</div>
    ${dealsBy === "kind"
      ? Object.entries(groups).map(([c, xs]) => `<h3 class="deals-cat">${esc(c)} <small>${xs.length}개</small></h3>${tiles(xs)}`).join("")
      : tiles(ranked)}
    <p class="deals-note">상인이 직접 올린 값이에요. 시장에서 값이 다를 수 있어요.</p>`;
}
$("#dealsCard")?.addEventListener("click", (e) => { const b = e.target.closest("[data-deals]"); if (b) { dealsBy = b.dataset.deals; drawDeals(); } });
async function loadDeals() {
  const box = $("#dealsCard");
  if (!box) return;
  try {
    const { deals } = await getJSON("/api/market/deals");
    dealsAll = deals.slice(0, 30);
    if (deals.length) return drawDeals();
    box.innerHTML = `<div class="deals-empty"><b>아직 홍보 중인 시장 점포가 없어요</b>
           <span>참가격 최저가보다 싸게 파는 전통시장 상인이라면, 살피 첫 화면에 홍보해 보세요.</span>
           <a class="order-all" href="${MARKET_ACC ? "/?page=store" : SIGNED_IN ? "/?page=store" : "/?page=signup&kind=market"}">${MARKET_ACC ? "나의 점포에서 홍보하기" : "상인으로 가입하고 홍보하기"}</a></div>`;
  } catch (e) { box.innerHTML = `<p class="muted">전통시장 최저가를 불러오지 못했어요</p>`; }
}
if (!ITEM && !PAGE) loadDeals();

// 나의 점포
let stall = null, kcaNames = [], stallEdit = null;   // stallEdit: 값을 고치는 중인 상품 번호
const stallMsg = () => authMsg($("#stallMsg"));
async function loadStall() {
  try {
    stall = await authCall("/api/market/products", { method: "GET", token: readLogin()?.access_token });
    renderStall();
  } catch (e) { $("#stallList").innerHTML = `<p class="muted">${esc(e.message)}</p>`; $("#stallPromo").innerHTML = ""; }
}
function renderStall() {
  const { products, promo } = stall, picked = products.filter((p) => p.featured && p.cheaper);
  $("#stallCount").textContent = products.length ? `${products.length}개` : "";
  $("#stallPromo").classList.toggle("on", promo.on);
  $("#stallPromo").innerHTML = promo.on
    ? `<div><span class="deal-tag">홍보 중</span><h2>${mmdd(promo.until)}까지 첫 화면에 홍보하고 있어요</h2>
         <p class="muted">${picked.length ? `고른 상품 ${picked.length}개가 첫 화면에 보이고 있어요` : "홍보할 상품을 골라 주세요. 고른 상품만 첫 화면에 보여요"}</p></div>
       <button class="pay-btn" type="button" data-promo>홍보 상품 바꾸기 · 연장</button>`
    : `<div><h2>최저가 상품 홍보하기</h2>
         <p class="muted">참가격 최저가보다 싼 상품 중 최대 3개를 골라 살피 첫 화면 '전통시장 최저가'에 올려요 · 월 30,000원</p></div>
       <button class="pay-btn" type="button" data-promo>홍보하기</button>`;
  // 한 상품: 맨 위 줄 = 올린 날 + [수정] [삭제] (같은 줄에 나란히) → 품목 · 값 · 참가격 비교
  $("#stallList").innerHTML = products.length ? products.map((p) => { const ed = stallEdit === p.id; return `<div class="sp-item${p.cheaper ? " cheap" : ""}" data-id="${p.id}">
      <div class="sp-head"><p class="sp-date">${ed ? "저장하면 오늘 올린 값이 돼요" : `${kstDay(p.posted_at)} 올린 값`}</p>
        <div class="sp-btns">${ed ? `<button type="button" class="signup-side dark" data-save>저장</button><button type="button" class="sp-del" data-cancel>취소</button>`
          : `<button type="button" class="signup-side" data-edit>수정</button><button type="button" class="sp-del" data-del>삭제</button>`}</div></div>
      <div class="sp-main"><b>${esc(p.kca_item)}</b>${p.featured && p.cheaper ? ` <span class="deal-tag">홍보 상품</span>` : ""}${p.note ? ` <small>${esc(p.note)}</small>` : ""}
        <p class="sp-price">${ed ? `<input class="sp-price-in" inputmode="numeric" value="${p.price}" aria-label="${esc(p.kca_item)} 판매가">원` : won(p.price)} / ${qtyText(p.qty, p.unit)}</p>
        <p class="sp-vs ${p.cheaper ? "ok" : ""}">${p.kca_same == null ? "참가격과 비교할 수 없어요"
          : p.cheaper ? `참가격 최저 ${won(p.kca_same)}보다 <b>${p.save_pct}% 싸요</b>` : `참가격 최저 ${won(p.kca_same)}보다 싸지 않아 홍보에 안 보여요`}</p></div></div>`; }).join("")
    : `<p class="muted">아직 올린 상품이 없어요. 왼쪽에서 첫 상품을 올려 주세요.</p>`;
}
const PROMO_MAX = 3;   // 서버 account/market.py FEATURE_MAX 와 같게
let promoPick = new Set();   // 홍보하기 창에서 고르는 중인 상품 번호
function promoIntro() {
  if (!stall) return;
  promoPick = new Set(stall.products.filter((p) => p.featured && p.cheaper).map((p) => p.id));
  drawPromo();
}
function drawPromo(err = "") {
  const cheap = stall.products.filter((p) => p.cheaper).sort((a, b) => b.save_pct - a.save_pct), on = stall.promo.on, n = promoPick.size;
  const me = readLogin(), pf = me?.profile || {}, mine = (x) => ({ ...x, store: me?.store, market: pf.market, district: pf.district, location: pf.location });
  const top = $("#payModal .pay-box")?.scrollTop || 0;
  payShow(`<div class="pay-card pay-intro promo-intro">
      <button class="pay-back pay-top" type="button" data-pay="back">‹ 뒤로</button>
      <h3>최저가 상품 홍보하기</h3>
      ${on ? `<p class="promo-on"><span class="deal-tag">홍보 중</span> ${mmdd(stall.promo.until)}까지</p>`
        : `<p class="pay-price">월 <b>30,000</b>원</p>
      <ul class="pay-ben">${PROMO_BEN.map(([t, d]) => `<li><i aria-hidden="true">✓</i><div><b>${t}</b><span>${d}</span></div></li>`).join("")}</ul>`}
      <h4 class="promo-pick-h">홍보할 상품 고르기 <small>${n} / ${PROMO_MAX}개</small></h4>
      ${cheap.length ? `<div class="promo-pick">${cheap.map((x) => { const c = promoPick.has(x.id), off = !c && n >= PROMO_MAX; return `<label class="${c ? "on" : ""}${off ? " off" : ""}">
          <input type="checkbox" data-pick="${x.id}"${c ? " checked" : ""}${off ? " disabled" : ""}>
          <span><b>${esc(x.kca_item)}</b><small>${won(x.price)} / ${qtyText(x.qty, x.unit)} · <em>${x.save_pct}% 싸요</em></small></span></label>`; }).join("")}</div>
        <p class="promo-tip">참가격 최저가보다 싼 상품만 고를 수 있어요${stall.products.length > cheap.length ? ` (싸지 않은 상품 ${stall.products.length - cheap.length}개는 빠짐)` : ""}</p>`
        : `<p class="promo-count">아직 참가격보다 싼 상품이 없어요. 상품을 먼저 올려 주세요.</p>`}
      ${n ? `<p class="promo-count">첫 화면에 이렇게 보여요</p>
      <div class="deals-grid one">${cheap.filter((x) => promoPick.has(x.id)).map((x) => dealTile(mine(x), true)).join("")}</div>` : ""}
      ${err ? `<p class="login-msg promo-err" role="alert">${esc(err)}</p>` : ""}
      ${on ? `<button class="pay-btn pay-go" type="button" data-pay="save">고른 상품으로 저장</button>
      <button class="pay-btn promo-more" type="button" data-pay="buy"${n ? "" : " disabled"}>30일 더 홍보하기 (30,000원)</button>`
        : `<button class="pay-btn pay-go" type="button" data-pay="buy"${n ? "" : " disabled"}>${n ? "30,000원 결제하기" : "홍보할 상품을 골라 주세요"}</button>
      <p class="pay-refund">결제 후 환불은 안 돼요 · 30일 동안 홍보돼요 · 고른 상품은 나중에 바꿀 수 있어요</p>`}</div>`);
  $("#payModal .pay-box").scrollTop = top;   // 고를 때마다 다시 그려도 보던 자리 그대로
  $('#payBody [data-pay="back"]').onclick = payClose;
  $("#payBody .promo-pick")?.addEventListener("change", (e) => {
    const id = +e.target.dataset.pick;
    if (e.target.checked && promoPick.size < PROMO_MAX) promoPick.add(id); else promoPick.delete(id);
    drawPromo();
  });
  const save = async (btn) => {
    btn.disabled = true;
    try {
      stall = await authCall("/api/market/featured", { method: "PUT", token: readLogin()?.access_token, body: { ids: [...promoPick] } });
      renderStall();
      return true;
    } catch (e) { drawPromo(e.message); return false; }
  };
  $('#payBody [data-pay="save"]')?.addEventListener("click", async (e) => { if (await save(e.currentTarget)) payClose(); });
  $('#payBody [data-pay="buy"]').onclick = async (e) => { if (await save(e.currentTarget)) openPay("promo"); };
}
// 나의 점포 머리: 대구 구 · 시장 · 점포 위치 (위치가 없으면 넣으러 가는 버튼)
function drawStallWhere() {
  const p = readLogin()?.profile || {};
  $("#stallWhere").innerHTML = `대구 ${esc(p.district || "")} ${esc(p.market || "")}${p.location ? ` · ${esc(p.location)}`
    : ` · <button type="button" class="stall-where-btn" data-where>점포 위치 넣기</button>`} · 참가격 최저가보다 싸게 파는 상품을 첫 화면에 홍보해요`;
}
// 마이페이지 가게 정보 '수정'을 열고 점포 위치 칸으로
async function openStallWhere() {
  await openMypage();
  if (!$('#myCost [data-sf="location"]')) $("#myCost [data-cedit]")?.click();
  const f = $('#myCost [data-sf="location"]');
  f?.scrollIntoView({ block: "center" });
  f?.focus();
}
// 상인 가입 직후: 점포 위치를 넣으라는 살피 안내 → 마이페이지로
function askStallWhere() {
  const pop = document.createElement("div");
  pop.className = "praise-pop";
  pop.innerHTML = `<div class="praise-box date-ask" role="dialog" aria-modal="true" aria-labelledby="whereTitle">
    <img src="/static/img/salpi_pointer.png" alt="">
    <p class="praise-msg" id="whereTitle">점포 위치를 등록해 주세요</p>
    <p class="praise-best">시장 안 우리 점포 자리(예: 2동 15호)를 넣어 두면 첫 화면 홍보에 시장 위치와 함께 보여요</p>
    <div class="date-ask-btns"><button class="btn" type="button" data-a="0">나중에</button><button class="btn primary" type="button" data-a="1">등록하러 가기</button></div></div>`;
  document.body.append(pop);
  pop.querySelector("[data-a='1']").focus();
  const close = (go) => { document.removeEventListener("keydown", key); pop.remove(); if (go) openStallWhere(); };
  const key = (e) => { if (e.key === "Escape") close(false); };
  document.addEventListener("keydown", key);
  pop.onclick = (e) => { const b = e.target.closest("[data-a]"); if (b) close(b.dataset.a === "1"); else if (e.target === pop) close(false); };
}
if (MARKET_VIEW) {
  const me = readLogin();
  $("#stallName").innerHTML = `<b>${esc(me.store || "")}</b> 나의 점포`;
  drawStallWhere();
  $("#stallWhere").onclick = (e) => { if (e.target.closest("[data-where]")) openStallWhere(); };
  loadStall();
  // 참가격 품목 고르기: 분류 → 그 분류의 품목 (품목이 많아 한 목록에서 찾기 어려움)
  let stallKca = {}, kcaCats = {}, spCat = null, spQ = "";
  const itemBtn = (x, cat) => `<li><button type="button" data-pk-item="${esc(x.name)}"><b>${esc(x.name)}</b><small>${cat ? `${esc(x.category)} · ` : ""}최저 ${won(x.low)}</small></button></li>`;
  const drawItems = () => {
    const q = spQ.replace(/\s/g, ""), hits = q ? Object.values(stallKca).filter((x) => x.name.replace(/\s/g, "").includes(q)) : kcaCats[spCat] || [];
    $("#spItems").innerHTML = hits.length ? hits.map((x) => itemBtn(x, !!q)).join("") : `<li class="sp-none">찾는 품목이 없어요</li>`;
    document.querySelectorAll("#spPick [data-pk-cat]").forEach((b) => b.setAttribute("aria-current", !q && b.dataset.pkCat === spCat));
  };
  const drawPick = () => {
    const box = $("#spPick"), v = $("#spItem").value;
    if (v) {
      box.innerHTML = `<div class="sp-chosen"><span><small>${esc(stallKca[v].category)}</small><b>${esc(v)}</b></span>
        <button type="button" class="signup-side" data-pk="again">다른 품목</button></div>`;
      return;
    }
    spCat ||= Object.keys(kcaCats)[0];
    box.innerHTML = `<input class="login-input sp-search" id="spSearch" type="search" value="${esc(spQ)}" placeholder="품목 검색 (예: 배추, 양파)" autocomplete="off" aria-label="참가격 품목 검색">
      <div class="sp-cols"><ul class="sp-cats">${Object.entries(kcaCats).map(([c, xs]) =>
        `<li><button type="button" data-pk-cat="${esc(c)}"><b>${esc(c)}</b><small>${xs.length}</small></button></li>`).join("")}</ul>
        <ul class="sp-items" id="spItems"></ul></div>`;
    drawItems();
    $("#spSearch").oninput = (e) => { e.stopPropagation(); spQ = e.target.value.trim(); drawItems(); };
  };
  getJSON("/api/mart").then((m) => {
    kcaNames = m.items.map((x) => x.name);
    stallKca = Object.fromEntries(m.items.map((x) => [x.name, x]));
    for (const x of m.items) (kcaCats[x.category || "기타"] ||= []).push(x);
    drawPick();
  }).catch(() => { $("#spPick").innerHTML = `<p class="muted">참가격 품목을 불러오지 못했어요. 새로고침해 주세요.</p>`; });
  // 품목을 고르면 참가격 최저가와 맞는 단위를 미리 골라 둠 (무게 품목 kg · 개수 품목 개 · 양 품목 L)
  const pickItem = (name) => {
    const x = stallKca[name];
    $("#spItem").value = x ? name : "";
    $("#spKca").hidden = !x;
    drawPick();
    if (!x) return;
    $("#spKca").innerHTML = `참가격 최저 <b>${won(x.low)}</b> (${esc(x.low_chain)})`;
    const u = (x.name.match(/\(([^()]*)\)\s*$/)?.[1].split(",").pop() || "").trim();
    $("#spUnit").value = /kg|\dg$/.test(u) ? "kg" : /ml|L$/.test(u) ? "L" : "개";
    $("#spPrice").focus();
  };
  $("#spPick").onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.pkCat) { spCat = b.dataset.pkCat; spQ = ""; $("#spSearch").value = ""; drawItems(); $("#spItems").scrollTop = 0; }
    else if (b.dataset.pkItem) { pickItem(b.dataset.pkItem); stallMsg()(""); }
    else if (b.dataset.pk === "again") { pickItem(""); $("#spSearch")?.focus(); }   // 고르던 분류 · 검색어 그대로
  };
  $("#stallForm").oninput = () => stallMsg()("");   // 고치기 시작하면 지난 안내는 지움
  $("#stallForm").onsubmit = async (e) => {
    e.preventDefault();
    const msg = stallMsg(), body = { kca_item: $("#spItem").value.trim(), price: +$("#spPrice").value.replace(/\D/g, ""),
      qty: +$("#spQty").value, unit: $("#spUnit").value, note: $("#spNote").value.trim() };
    if (!kcaNames.includes(body.kca_item)) return msg("참가격 품목 목록에서 골라 주세요.");
    if (!body.price) return msg("판매가를 넣어 주세요.");
    if (!(body.qty > 0)) return msg("양을 숫자로 넣어 주세요.");
    const btn = e.submitter;
    if (btn) btn.disabled = true;
    try {
      stall = await authCall("/api/market/products", { token: readLogin()?.access_token, body });
      renderStall();
      msg("");
      $("#stallForm").reset(); spQ = ""; pickItem("");
    } catch (err) { msg(err.message); } finally { if (btn) btn.disabled = false; }
  };
  $("#stallPromo").onclick = (e) => { if (e.target.closest("[data-promo]")) promoIntro(); };
  // 내 상품 값 고치기: [수정] → 값이 그 자리에서 입력칸 → [저장] (오늘 올린 값이 됨)
  const savePrice = async (row) => {
    const inp = row.querySelector(".sp-price-in"), btn = row.querySelector("[data-save]"), price = +inp.value.replace(/\D/g, "");
    if (!price) { alert("판매가를 넣어 주세요."); return inp.focus(); }
    btn.disabled = true; btn.textContent = "저장하는 중";
    try {
      stall = await authCall(`/api/market/products/${row.dataset.id}`, { method: "PATCH", token: readLogin()?.access_token, body: { price } });
      stallEdit = null; renderStall();
    } catch (err) { alert(err.message); btn.disabled = false; btn.textContent = "저장"; }
  };
  $("#stallList").onkeydown = (e) => {
    if (!e.target.matches(".sp-price-in")) return;
    if (e.key === "Enter") { e.preventDefault(); savePrice(e.target.closest("[data-id]")); }
    else if (e.key === "Escape") { stallEdit = null; renderStall(); }
  };
  $("#stallList").onclick = async (e) => {
    const row = e.target.closest("[data-id]");
    if (!row) return;
    if (e.target.closest("[data-edit]")) { stallEdit = +row.dataset.id; renderStall(); $(`#stallList [data-id="${stallEdit}"] .sp-price-in`)?.select(); return; }
    if (e.target.closest("[data-cancel]")) { stallEdit = null; renderStall(); return; }
    if (e.target.closest("[data-save]")) return savePrice(row);
    if (e.target.closest("[data-del]") && confirm("이 상품을 지울까요?")) {
      try { stall = await authCall(`/api/market/products/${row.dataset.id}`, { method: "DELETE", token: readLogin()?.access_token }); renderStall(); }
      catch (err) { alert(err.message); }
    }
  };
}
$("#payModal").onclick = (e) => { if (e.target.id === "payModal") payClose(); };

// 카메라로 찍기: 처음 한 번 브라우저가 카메라 권한을 물어봄 → 세로(2:3) 창에 맞춰 찍음
// 긴 영수증은 여러 번 나눠 찍기: 찍은 사진은 오른쪽 대기열에 작게 쌓이고(× 로 지우기) [다 찍었어요]를 누르면 위아래로 이어 읽음
// (폰은 뒤 카메라, 노트북은 앞 카메라. https 또는 내 컴퓨터 주소에서만 열림)
// shortcut: 여러 장을 한 장으로 이어 보냄(길면 stitch 가 줄임 · 요청 4.5MB), 팀원 feat/receipt-multi-photo(images 여러 장)가 dev에 합쳐지면 여러 장으로 보내기
const CAM_RATIO = 2 / 3;   // 영수증이 길어서 세로로 긴 2:3
let camStream = null, camShots = [], camSeen = null;   // camShots: [{ c: 자른 사진 canvas, url: 대기열 미리보기 }] · camSeen: 카메라 자리에 보고 있는 사진 번호
// 카메라 자리에 찍은 사진 보기 (i = null 이면 다시 카메라). 보고 있는 사진은 대기열에서 테두리로 표시
function camLook(i) {
  camSeen = i;
  const still = $("#camStill");
  if (i !== null) still.src = camShots[i].c.toDataURL("image/jpeg", 0.9);
  still.hidden = i === null;
  document.querySelectorAll("#camQueue .cam-thumb").forEach((b) => b.classList.toggle("on", +b.dataset.camView === i));
}
const CAM_GUIDE = `<ol class="cam-guide">
    <li><b>컴퓨터(크롬, 엣지)</b>: 주소창 왼쪽 <b>자물쇠나 설정 아이콘</b> → <b>카메라</b> → <b>허용</b> → 새로고침</li>
    <li><b>아이폰</b>: 설정 → Safari(또는 쓰는 브라우저) → <b>카메라</b> → <b>허용</b></li>
    <li><b>안드로이드</b>: 주소창 옆 <b>⋮</b> → 설정 → 사이트 설정 → <b>카메라</b> → 이 사이트 허용</li>
  </ol>`;
function camFail(msg, denied) {
  $("#cameraBody").innerHTML = `<p class="rc-warn">${msg}</p>
    ${denied ? `<p class="small">카메라를 쓰려면 권한을 켜 주세요.</p>${CAM_GUIDE}` : ""}
    <div class="camera-actions">
      <button class="btn" id="camRetry" type="button">다시 시도</button>
      <label class="btn primary" for="receiptFile" id="camGallery">사진첩에서 고르기</label>
    </div>`;
  $("#camRetry").onclick = openCamera;
  $("#camGallery").onclick = () => closeCamera();
}
async function askCamera() {
  return navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 3840 }, height: { ideal: 2160 } }, audio: false });
}
async function openCamera() {
  $("#cameraModal").hidden = false;
  if (!navigator.mediaDevices?.getUserMedia) return camFail("이 브라우저에서는 카메라를 열 수 없어요. 사진첩에서 골라 주세요.");
  $("#cameraBody").innerHTML = `<div class="reading"><div class="spinner"></div><b>카메라를 여는 중이에요</b>
    <p class="muted small">'카메라 사용 허용' 창이 뜨면 <b>허용</b>을 눌러 주세요</p></div>`;
  try { camStream = await askCamera(); }
  catch (e) {
    const denied = e.name === "NotAllowedError" || e.name === "SecurityError";
    return camFail(denied ? "카메라 권한이 꺼져 있어요." : e.name === "NotFoundError" ? "연결된 카메라가 없어요." : "카메라를 열지 못했어요. 다른 앱이 카메라를 쓰고 있는지 확인해 주세요.", denied);
  }
  if ($("#cameraModal").hidden) return stopCamera();   // 여는 사이에 닫았으면
  camShots = [];
  $("#cameraBody").innerHTML = `<div class="cam-wrap">
      <div class="cam-view" id="camView"><video id="camVideo" autoplay playsinline muted></video><i class="cam-frame" aria-hidden="true"></i>
        <i class="cam-focus" id="camFocus" aria-hidden="true" hidden></i>
        <button class="cam-torch" id="camTorch" type="button" aria-pressed="false" aria-label="플래시 켜기" hidden>${TORCH_ICON}<span>플래시</span></button>
        <img class="cam-still" id="camStill" alt="찍은 사진" hidden></div>
      <aside class="cam-queue" aria-label="찍은 사진"><p>찍은 사진 <b id="camCount">0</b>장</p><ul id="camQueue"></ul></aside>
    </div>
    <p class="muted small cam-tip">글씨를 누르면 초점이 맞아요 · 길면 위에서부터 나눠 찍어 주세요</p>
    <div class="camera-actions"><button class="upload-btn" id="camShot" type="button">촬영</button>
      <button class="btn primary" id="camDone" type="button" hidden>완료</button></div>`;
  $("#camVideo").srcObject = camStream;
  camSetup();
  $("#camShot").onclick = shootCamera;
  $("#camDone").onclick = () => { const pages = camShots.map((s) => s.c); closeCamera(); readReceipt(pages); };
  // 대기열: × = 그 사진 지우기, 사진 = 카메라 자리에 그 사진 보기 (같은 사진을 다시 누르면 카메라로)
  $("#camQueue").onclick = (e) => {
    const x = e.target.closest("[data-cam-del]");
    if (x) { camShots.splice(+x.dataset.camDel, 1); camLook(null); return camQueue(); }
    const v = e.target.closest("[data-cam-view]");
    if (v) camLook(+v.dataset.camView === camSeen ? null : +v.dataset.camView);
  };
}
// 초점 · 플래시: 폰 카메라가 알려 주는 기능(getCapabilities)만 씀. 안드로이드 크롬 · 앱은 되고, 아이폰 사파리는 초점 · 플래시를 못 바꿔서
// 누른 자리 표시만 하고 카메라 자동 초점에 맡김 (플래시 버튼은 안 보임)
const TORCH_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg>`;
const camTrack = () => camStream?.getVideoTracks()[0];
const camCaps = () => { try { return camTrack()?.getCapabilities?.() || {}; } catch (e) { return {}; } };
const camApply = (c) => camTrack()?.applyConstraints({ advanced: [c] }).catch(() => {});
function camSetup() {
  const caps = camCaps();
  if (caps.focusMode?.includes("continuous")) camApply({ focusMode: "continuous" });   // 처음엔 계속 초점 맞추기
  $("#camTorch").hidden = !caps.torch;
  $("#camTorch").onclick = (e) => {
    e.stopPropagation();
    const on = $("#camTorch").getAttribute("aria-pressed") !== "true";
    camApply({ torch: on });
    $("#camTorch").setAttribute("aria-pressed", on);
    $("#camTorch").setAttribute("aria-label", on ? "플래시 끄기" : "플래시 켜기");
  };
  $("#camView").onclick = camFocusAt;
}
// 누른 자리에 초점: 화면(object-fit: cover로 잘린 영상) 위 위치 → 영상 전체 기준 0~1 위치로 바꿔 카메라에 알려 줌
function camFocusAt(e) {
  const v = $("#camVideo");
  if (camSeen !== null || !v.videoWidth || e.target.closest("button")) return;
  const r = v.getBoundingClientRect(), s = Math.max(r.width / v.videoWidth, r.height / v.videoHeight);
  const x = (e.clientX - r.left - (r.width - v.videoWidth * s) / 2) / (v.videoWidth * s);
  const y = (e.clientY - r.top - (r.height - v.videoHeight * s) / 2) / (v.videoHeight * s);
  const ring = $("#camFocus");
  ring.style.left = `${e.clientX - r.left}px`; ring.style.top = `${e.clientY - r.top}px`;
  ring.hidden = false; ring.classList.remove("go"); void ring.offsetWidth; ring.classList.add("go");   // 누를 때마다 다시 움직이게
  const caps = camCaps(), c = {};
  if (navigator.mediaDevices.getSupportedConstraints?.().pointsOfInterest) c.pointsOfInterest = [{ x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) }];
  // 한 번 맞추기(single-shot)가 되면 그 자리에 맞춘 뒤 고정 → 다시 누르면 다시 맞춤. 없으면 계속 초점을 그 자리 기준으로
  const mode = caps.focusMode?.includes("single-shot") ? "single-shot" : caps.focusMode?.includes("continuous") ? "continuous" : null;
  if (mode) c.focusMode = mode;
  if (Object.keys(c).length) camApply(c);
}
// 대기열 다시 그리기: 찍은 순서대로 작은 사진 + × · 장수 · 버튼 켜고 끄기
function camQueue() {
  $("#camQueue").innerHTML = camShots.map((s, i) => `<li><button type="button" class="cam-thumb" data-cam-view="${i}" aria-label="${i + 1}번째 사진 크게 보기"><img src="${s.url}" alt=""></button>
    <button type="button" class="cam-x" data-cam-del="${i}" aria-label="${i + 1}번째 사진 지우기">×</button></li>`).join("");
  $("#camCount").textContent = camShots.length;
  $("#camDone").hidden = !camShots.length;   // 아무것도 안 찍었으면 [완료]는 숨김
  $("#camDone").textContent = `완료 (${camShots.length}장)`;
}
// 찍기: 화면에 보이는 세로(2:3) 가운데만 잘라 너비 1000px로
function shootCamera() {
  const v = $("#camVideo");
  if (camSeen !== null) return camLook(null);   // 찍은 사진을 보는 중이면 [촬영]은 카메라로 돌아가기
  if (!v.videoWidth) return;
  const vw = v.videoWidth, vh = v.videoHeight;
  const sw = vw / vh > CAM_RATIO ? vh * CAM_RATIO : vw, sh = sw / CAM_RATIO;
  const k = Math.min(1, 1000 / sw);
  const c = document.createElement("canvas");
  c.width = Math.round(sw * k); c.height = Math.round(sh * k);
  c.getContext("2d").drawImage(v, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, c.width, c.height);
  camShots.push({ c, url: c.toDataURL("image/jpeg", 0.5) });
  camQueue();
  $("#camQueue").lastElementChild?.scrollIntoView({ block: "nearest" });   // 4장이 넘으면 방금 찍은 사진이 보이게
}
function stopCamera() { camStream?.getTracks().forEach((t) => t.stop()); camStream = null; }
function closeCamera() { stopCamera(); camShots = []; camSeen = null; $("#cameraModal").hidden = true; }
// 찍은 사진을 보는 중이면 카메라로만 돌아감. 찍어 둔 사진이 있는데 카메라를 닫으려 하면 물어봄
const cancelCamera = () => {
  if (camSeen !== null) return camLook(null);
  if (!camShots.length || confirm(`찍은 사진 ${camShots.length}장을 버릴까요?`)) closeCamera();
};
$("#cameraBtn").onclick = openCamera;
$("#cameraClose").onclick = cancelCamera;
$("#cameraModal").onclick = (e) => { if (e.target.id === "cameraModal") cancelCamera(); };
// 휴지통 → 고르기 모드: 카드 오른쪽 위 체크 칸으로 여러 장 골라 한 번에 지우기
const rcPicked = () => [...document.querySelectorAll("#receiptList .rc-card.picked")].map((li) => li.dataset.id);
function rcSelectMode(on) {
  $("#receiptList").classList.toggle("selecting", on);
  document.querySelectorAll("#receiptList .rc-card.picked").forEach((li) => li.classList.remove("picked"));
  rcSelCount();
}
function rcSelCount() {
  const n = rcPicked().length;
  $("#receiptList .rc-sel-count").textContent = n ? `${n}장 골랐어요` : "골라 주세요";
  $("#receiptList .rc-sel-del").disabled = !n;
}
async function rcDeletePicked() {
  const ids = rcPicked();
  if (!ids.length || !confirm(`영수증 ${ids.length}장을 지울까요? 원가율이 다시 계산돼요.`)) return;
  $("#receiptList .rc-sel-del").disabled = true;
  const res = await Promise.allSettled(ids.map((id) => sendJSON(`/api/receipt/${id}`, "DELETE")));
  const fail = res.filter((x) => x.status === "rejected").length;
  if (fail) alert(`${ids.length}장 중 ${fail}장은 지우지 못했어요. 잠시 뒤 다시 해 주세요.`);
  loadCosts(true);   // 원가율 · 사진 줄을 한 번에 새로 (고르기 모드도 풀림)
}
$("#receiptList").onclick = async (e) => {
  const so = e.target.closest("[data-sort]");
  if (so) { rcSort = so.dataset.sort; return showReceiptList(rcShown, $("#receiptList").classList.contains("all")); }
  if (e.target.closest(".rc-all")) {
    if ($("#receiptList").classList.contains("all")) return showReceiptList(rcRecent);
    try { return showReceiptList((await getJSON("/api/receipts")).receipts, true); } catch (err) { return oops(err, "영수증 목록을 읽지 못했어요"); }
  }
  if (e.target.closest(".rc-trash")) return rcSelectMode(true);
  if (e.target.closest(".rc-sel-cancel")) return rcSelectMode(false);
  if (e.target.closest(".rc-sel-del")) return rcDeletePicked();
  const ar = e.target.closest(".rc-arrow");
  if (ar) { const s = $("#receiptList .rc-strip"); return s.scrollBy({ left: (ar.classList.contains("next") ? 1 : -1) * s.clientWidth * 0.8, behavior: "smooth" }); }
  if ($("#receiptList").classList.contains("selecting")) {   // 고르기 모드: 카드를 누르면 체크만
    const li = e.target.closest(".rc-card[data-id]");
    if (li) { li.classList.toggle("picked"); rcSelCount(); }
    return;
  }
  if (e.target.closest(".rc-add-tile")) return $("#receiptFile").click();   // 맨 앞 그림 칸 = 새 영수증 올리기
  const o = e.target.closest(".rc-open");
  if (o) return openReceipt(o.dataset.rid);   // 수정하기 · 지우기는 열린 창 안에
};

// ---------------------------------------------------------------
// 날씨 · 공휴일 · 행사
// ---------------------------------------------------------------
const WX_SUN = `<circle cx="16" cy="16" r="6.5" fill="#F5B02E"/><g stroke="#F5B02E" stroke-width="2.4" stroke-linecap="round"><path d="M16 3.5v3M16 25.5v3M3.5 16h3M25.5 16h3M7.2 7.2l2.1 2.1M22.7 22.7l2.1 2.1M7.2 24.8l2.1-2.1M22.7 9.3l2.1-2.1"/></g>`;
const WX_CLOUD = (fill) => `<path fill="${fill}" d="M9 24a5.5 5.5 0 0 1-.7-11 7.5 7.5 0 0 1 14.4 1.1A5 5 0 0 1 22.5 24Z"/>`;
const WX_ICONS = {
  "맑음": WX_SUN,
  "구름 많음": `<g transform="translate(5 -3) scale(.75)">${WX_SUN}</g><g transform="translate(-1 5) scale(.9)">${WX_CLOUD("#AEB8BF")}</g>`,
  "흐림": WX_CLOUD("#98A4AC"),
  "비": `<g transform="translate(0 -4)">${WX_CLOUD("#98A4AC")}</g><g stroke="#3F8FD8" stroke-width="2.4" stroke-linecap="round"><path d="M11 23.5l-1.5 4M17 23.5l-1.5 4M23 23.5l-1.5 4"/></g>`,
  "눈": `<g transform="translate(0 -4)">${WX_CLOUD("#98A4AC")}</g><g fill="#6FB1E6"><circle cx="10" cy="25.5" r="2"/><circle cx="16" cy="28" r="2"/><circle cx="22" cy="25.5" r="2"/></g>`,
};

// 기상청 하늘 상태 기준: 전운량 0~5 맑음, 6~8 구름 많음, 9~10 흐림. 비는 위 요약과 같이 1mm 이상부터
function sky(d) {
  if (d.snow_cm > 0) return "눈";
  if (d.rain_mm >= 1) return "비";
  if (d.cloud >= 9) return "흐림";
  if (d.cloud >= 6 || d.rain_mm > 0) return "구름 많음";
  return d.cloud == null ? "" : "맑음";
}

function wxIcon(d) { return skyIcon(sky(d)); }
// 예보 하늘 말(맑음 · 구름많음 · 흐림 · 흐리고 비 · 소나기 · 비/눈 …) → 아이콘 다섯 가지 중 하나
function fcSky(d) {
  const s = d.sky || "";
  if (/눈/.test(s)) return "눈";
  if (/비|소나기/.test(s)) return "비";
  if (/구름/.test(s)) return "구름 많음";
  if (/흐/.test(s)) return "흐림";
  return s ? "맑음" : "";
}
function skyIcon(s) {
  return `<svg class="wx-icon" viewBox="0 0 32 32" role="img" aria-label="${s}"><title>${s}</title>${WX_ICONS[s] || ""}</svg>`;
}

// ---------------------------------------------------------------
// 한국소비자원 참가격 (매장 판매가, 음식 재료만): 최저 · 평균 · 최고 막대 · 대구 매장 · 2주 전 대비
// ---------------------------------------------------------------
const MART_FIRST = 12;   // 처음에 보여 줄 카드 수 (더보기마다 12개씩 더)
let mart = null, martCat = (CHAIN && new URLSearchParams(location.search).get("cat")) || "전체", martPage = 1;
let martDaegu = false;   // 판매처 상세: 대구 매장 값이 있는 재료만 (토글, 12/3)
let martReq = null;
const martItems = () => (Array.isArray(mart?.items) ? mart.items : []);
// 대형마트 판매가는 한 번만 받음 (첫 화면 칸과 위 검색창이 같이 씀). 실패하면 다음에 다시 시도
function ensureMart() {
  martReq ||= getJSON("/api/mart").then((d) => (mart = d)).catch((e) => { martReq = null; throw e; });
  return martReq;
}


// 밖으로 나가는 링크 아이콘 (새 창)
const EXT_ICON = '<svg class="ext" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';

// 참가격 카드 아래쪽: 평균 · 가장 비싼 값(그 아래 판매처) — 12/2 정보가 많아 정리 (평균보다 몇 % 싼지는 뺌)
function kcaBar(x) {
  if (!x || x.chains.length < 2) return "";
  const hi = x.chains[x.chains.length - 1];
  return `<dl class="kca-range">
      <div><dt>평균</dt><dd>${won(x.avg)}</dd></div>
      <div><dt>가장 비쌈</dt><dd>${won(x.high)}<small>${esc(hi.chain)}</small></dd></div>
    </dl>`;
}

// 참가격 보드 (고른 종류 기준): 왼쪽 판매처별 가격 수준 막대(차트) · 오른쪽 판매처별 최저가 재료 수(누르면 상세)
// 가격 수준 = 같은 재료의 판매처 평균보다 몇 % 싼지 · 비싼지의 평균 (재료 5개 이상 조사된 곳만)
function kcaStats(list) {
  const lvl = {}, wins = {};
  for (const x of list.filter((i) => i.chains.length > 1)) {
    for (const c of x.chains) (lvl[c.chain] ||= []).push((c.price / x.avg - 1) * 100);
    wins[x.low_chain] = (wins[x.low_chain] || 0) + 1;
  }
  const level = Object.entries(lvl).filter(([, v]) => v.length >= 5)
    .map(([c, v]) => ({ c, p: v.reduce((s, a) => s + a, 0) / v.length, n: v.length })).sort((a, b) => a.p - b.p);
  return { level, wins: Object.entries(wins).sort((a, b) => b[1] - a[1]) };
}
// 판매처 상세 주소: 가격 비교에서 고른 종류(채소 등)를 같이 넘겨 상세에서도 그 종류로 열림 (12/3)
const chainHref = (c) => `/?chain=${encodeURIComponent(c)}${kcaCat === "전체" ? "" : `&cat=${encodeURIComponent(kcaCat)}`}`;
function martDash(list) {
  const { wins } = kcaStats(list), maxW = Math.max(1, ...wins.map((r) => r[1]));
  // 2주 전 대비(change_pct)는 화면에 안 보임 — 시세 예측과 맞는지 따로 확인하는 자료로만 (12/2)
  return `<div class="kca-col"><h4><span class="kca-chip">판매처별 가격 수준</span></h4><div class="chart-box kca-chart"><canvas id="kcaChart" aria-label="판매처별 가격 수준 막대그래프"></canvas></div></div>
    <div class="kca-col"><h4><span class="kca-chip">판매처별 최저가 재료 수</span><small>누르면 그 재료들을 볼 수 있어요</small></h4>
      <ul class="kca-wins">${wins.map(([c, n]) => `<li><a href="${chainHref(c)}" title="${esc(c)}가 가장 싼 재료 ${n}개 보기">
        <span class="kca-l">${esc(c)}</span><span class="kca-track"><i style="width:${(n / maxW * 100).toFixed(1)}%"></i></span><b>${n}개 ›</b></a></li>`).join("")}</ul></div>`;
}
// 판매처별 가격 수준 막대: 메인 '전체 시세' 눕힌 막대와 같은 모양 (0 = 판매처 평균, 싸면 초록 왼쪽 · 비싸면 빨강 오른쪽)
let kcaChart = null;
function drawKcaChart(level) {
  kcaChart?.destroy();
  const canvas = $("#kcaChart");
  if (!canvas || !level.length) return;
  canvas.parentNode.style.height = `${level.length * 30 + 34}px`;
  const vals = level.map((r) => +r.p.toFixed(1));
  // 막대 끝 '9.1% 비쌈' 글자 자리를 남김 — 폰처럼 좁으면 더 넓게 (12/2: 폰에서 글자가 오른쪽에서 잘렸음)
  const lim = Math.max(4, Math.ceil(Math.max(...vals.map(Math.abs)) * (canvas.parentNode.clientWidth < 480 ? 2.3 : 1.5)));
  kcaChart = new Chart(canvas.getContext("2d"), {
    type: "bar",
    data: { labels: level.map((r) => r.c), datasets: [{ data: vals, backgroundColor: vals.map((v) => (v > 0 ? "#E2453C" : "#1E9E7A")), borderRadius: 4, barThickness: 16 }] },
    options: {
      indexAxis: "y", maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: (x) => ` 재료 ${level[x.dataIndex].n}개 기준 평균보다 ${Math.abs(vals[x.dataIndex])}% ${vals[x.dataIndex] > 0 ? "비싸요" : "싸요"}` } } },
      scales: {
        x: { min: -lim, max: lim, position: "top", grid: { color: (g) => (g.tick.value === 0 ? cssVar("--chart-ink") : cssVar("--chart-grid")) },
          ticks: { color: cssVar("--chart-tick"), font: { size: 11 }, stepSize: Math.ceil(lim / 2), callback: (v) => (v === 0 ? "평균" : `${Math.abs(v)}%`) } },
        y: { grid: { display: false }, ticks: { color: cssVar("--chart-ink"), font: { size: 13, weight: "700" }, autoSkip: false } },
      },
      onClick: (_e, els) => { if (els.length) location.assign(chainHref(level[els[0].index].c)); },
    },
    plugins: [{ id: "vals", afterDatasetsDraw(ch) {   // 막대 끝에 '7.7% 쌈'
      const { ctx } = ch;
      ch.getDatasetMeta(0).data.forEach((b, i) => {
        const v = vals[i];
        ctx.save();
        ctx.fillStyle = cssVar("--chart-ink"); ctx.font = "700 12px Noto Sans KR"; ctx.textBaseline = "middle"; ctx.textAlign = v > 0 ? "left" : "right";
        ctx.fillText(v === 0 ? "평균" : `${Math.abs(v)}% ${v > 0 ? "비쌈" : "쌈"}`, b.x + (v > 0 ? 6 : -6), b.y);
        ctx.restore();
      });
    } }],
  });
}

// 품목 이름을 두 줄로: '쇠고기 등심' / '(1등급, 100g)' — 괄호가 없으면 한 줄
// 원래 자료에 무게가 없는 품목은 통째로 파는 단위를 적어 줌
const MART_UNIT = { "양배추": "(1통)", "애호박": "(1개)" };
function martName(name) {
  const m = name.match(/^(.+?)\s*(\(.*\))$/);
  const [base, spec] = m ? [m[1], m[2]] : [name, MART_UNIT[name]];
  return `<span class="mart-name">${esc(base)}</span>${spec ? `<small class="mart-spec">${esc(spec)}</small>` : ""}`;
}

// 판매처별 가격 목록 (참가격 매장가, 링크 없음)
const martChainList = (x) => `<ul>${x.chains.map((c) =>
  `<li${c.price === x.low ? ' class="mart-min"' : ""}><span>${esc(c.chain)}</span><b>${won(c.price)}</b></li>`).join("")}</ul>`;

function martCard(x) {
  const one = x.chains.length === 1;   // 한 회사에서만 조사된 재료는 비교 없이
  return `<article class="mart-item${one ? "" : " has-cmp"}">
    <h3 title="${esc(x.name)}">${martName(x.name)}</h3>
    <p class="mart-low"><b>${won(x.low)}</b></p>
    ${x.daegu ? `<p class="kca-daegu">대구 매장 <b>${won(x.daegu.price)}</b></p>` : `<p class="kca-daegu none" aria-hidden="true">&nbsp;</p>`}
    <p class="kca-cheap">${one ? "한 곳만 조사 · " : "가장 쌈 · "}${esc(x.low_chain)}</p>
    ${kcaBar(x)}
    ${one ? `<div class="mart-chains" aria-hidden="true"></div>` : `<details class="mart-chains"><summary>판매처별 가격</summary>
      ${martChainList(x)}
    </details>`}
  </article>`;
}

let kcaCat = "전체";
// 메인 가격 비교: 종류 버튼 + 대시보드 (재료 카드는 판매처 상세 페이지에서)
function renderKca() {
  const list = mart.items.filter((x) => kcaCat === "전체" || x.category === kcaCat), { level } = kcaStats(list);
  $("#kcaFilter").innerHTML = ["전체", ...mart.categories].map((c) =>
    `<button type="button" role="tab" data-cat="${esc(c)}" aria-selected="${c === kcaCat}">${esc(c)}</button>`).join("");
  const cheap = level[0], dear = level.at(-1);
  $("#kcaHead").innerHTML = cheap && dear && cheap !== dear
    ? `${kcaCat === "전체" ? "" : `${esc(kcaCat)}은 `}평균적으로 <b class="kca-down">${esc(cheap.c)}</b>가 가장 싸고,<br class="m-br"> <b class="kca-up">${esc(dear.c)}</b>이(가) 가장 비싸요`
    : "같은 재료를 판매처마다 얼마에 파는지 비교했어요";
  $("#martDash").innerHTML = martDash(list);
  drawKcaChart(level);
  renderKcaFound();   // 찾는 말이 있으면 바뀐 종류 안에서 다시 찾음
}
// 참가격 안에서 찾기: 고른 종류 안에서 이름이 맞는 재료 → 가장 싼 곳 · 값 · 평균보다 몇 % · 판매처 수 (누르면 판매처별 가격 창)
const KCA_FOUND_MAX = 12;
function renderKcaFound() {
  const q = $("#kcaQ").value.trim(), box = $("#kcaFound");
  box.hidden = !q;
  $("#martDash").hidden = !!q;
  if (!q || !mart) return;
  const hits = mart.items.filter((x) => (kcaCat === "전체" || x.category === kcaCat) && searchMatch(x.name, q)).sort(startsFirst(q));
  box.innerHTML = hits.length
    ? `<h4>'${esc(q)}' 찾은 재료 ${hits.length}개${hits.length > KCA_FOUND_MAX ? ` <small>앞의 ${KCA_FOUND_MAX}개만 보여요</small>` : ""}</h4>
      <ul>${hits.slice(0, KCA_FOUND_MAX).map((x) => {
        const save = x.chains.length > 1 ? Math.round((1 - x.low / x.avg) * 100) : 0;
        return `<li><button type="button" data-kca-item="${esc(x.name)}">
          <span class="kca-fn">${martName(x.name)}</span>
          <span class="kca-fp"><b>${won(x.low)}</b><small>${esc(x.low_chain)}${x.chains.length > 1 ? ` 최저 · ${x.chains.length}곳 비교` : " 한 곳 조사"}</small></span>
          <em>${save > 0 ? `평균보다 ${save}% 쌈` : ""}</em></button></li>`;
      }).join("")}</ul>`
    : `<p class="muted">'${esc(q)}'이(가) 들어간 재료가 ${kcaCat === "전체" ? "참가격에" : `${esc(kcaCat)}에`} 없어요</p>`;
}
$("#kcaQ").addEventListener("input", renderKcaFound);
$("#kcaFound").addEventListener("click", (e) => {
  const b = e.target.closest("[data-kca-item]");
  if (b) openMartPopup(martItems().find((x) => x.name === b.dataset.kcaItem));
});
$("#kcaFilter").onclick = (e) => {
  const b = e.target.closest("[data-cat]");
  if (b) { kcaCat = b.dataset.cat; renderKca(); }
};
// 판매처 상세: 그 판매처가 가장 싼 재료 (대시보드 '최저가 재료 수'와 같게 두 곳 이상 조사된 재료만), 가나다 순
const chainItems = () => martItems().filter((x) => x.low_chain === CHAIN && x.chains.length > 1).sort((a, b) => a.name.localeCompare(b.name, "ko"));
const chainList = () => chainItems().filter((x) => (martCat === "전체" || x.category === martCat) && (!martDaegu || x.daegu));
function renderMart() {
  const all = chainItems();
  if (martCat !== "전체" && !all.some((x) => x.category === martCat)) martCat = "전체";   // 넘겨받은 종류가 이 판매처에 없으면 전체로
  const list = chainList();
  $("#chainTitle").textContent = `${CHAIN} 최저가 재료 ${all.length}개`;
  $("#martFilter").innerHTML = ["전체", ...mart.categories.filter((c) => all.some((x) => x.category === c))].map((c) =>
    `<button type="button" data-cat="${esc(c)}" class="${c === martCat ? "active" : ""}" aria-pressed="${c === martCat}">${esc(c)}</button>`).join("")
    + `<button type="button" class="mart-daegu-tg" role="switch" aria-checked="${martDaegu}" data-daegu><i aria-hidden="true"></i>대구 매장만</button>`;
  const pages = Math.ceil(list.length / MART_FIRST);
  martPage = Math.min(martPage, pages || 1);
  $("#martGrid").innerHTML = list.length ? list.slice(0, martPage * MART_FIRST).map(martCard).join("")
    : `<p class="muted">${!all.length ? "이번 조사에서 이 판매처가 가장 싼 재료가 없어요" : martDaegu ? "대구 매장 값이 있는 재료가 없어요" : "이 종류는 없어요"}</p>`;
  // 12개씩 더 보기: "더보기 지금 몇 번째 | 모두 몇 번" (끝까지 보면 처음으로 접기)
  const btn = $("#martAll");
  btn.hidden = pages <= 1;
  btn.innerHTML = martPage < pages ? `더보기 <b>${martPage}</b> | ${pages}` : "처음으로 접기";
  btn.setAttribute("aria-label", martPage < pages ? `12개 더 보기 (${pages}번 중 ${martPage}번째, ${list.length}개 중 ${martPage * MART_FIRST}개 보는 중)` : "처음 12개만 보기");
  fitMartNames();
}

// 이름이 한 줄에 안 들어가는 칸만 '긴 이름' 모양: 둘째 줄에 이름 나머지 + 바로 옆에 규격 (칸 높이는 그대로)
function fitMartNames() {
  $("#martGrid").querySelectorAll(".mart-item h3").forEach((h) => {
    h.classList.remove("long");
    const n = h.querySelector(".mart-name");
    if (n && n.scrollWidth > n.clientWidth + 1) h.classList.add("long");
  });
}
new ResizeObserver(() => fitMartNames()).observe($("#martGrid"));   // 화면 폭이 바뀌어 한 줄 칸 수가 달라질 때
document.fonts?.ready.then(fitMartNames);                            // 글꼴을 다 받은 뒤 다시 재기

async function loadMart() {
  const box = CHAIN ? "#martGrid" : "#martDash";
  try { await ensureMart(); }
  catch (e) { if (CHAIN) $("#martBasis").textContent = ""; $(box).innerHTML = `<p class="muted">${loadFail("참가격", e)}</p>`; return; }
  const day = (mart.date || "").slice(5).replace("-", "/");
  if (CHAIN) { $("#martBasis").textContent = `한국소비자원 참가격 ${day} 매장 조사 · 같은 재료를 판 판매처 중 ${CHAIN}가 가장 쌌던 재료예요`; renderMart(); return; }
  renderKca();
}
// 위 검색창에서 대형마트 품목을 고르면: 대형마트 판매가 칸의 그 카드까지 펼쳐서 내려가고 잠깐 테두리로 표시
async function goMartItem(name) {
  await ensureMart();
  const x = martItems().find((i) => i.name === name);
  if (!x) return;
  if (!CHAIN || x.low_chain !== CHAIN || x.chains.length < 2) {   // 한 곳만 조사된 재료는 그 판매처 페이지에 없음 → 창으로
    if (x.chains.length < 2) { openMartPopup(x); return; }
    location.assign(`/?chain=${encodeURIComponent(x.low_chain)}&mi=${encodeURIComponent(name)}`);
    return;
  }
  martCat = "전체"; martDaegu = false;
  martPage = Math.floor(Math.max(chainItems().findIndex((i) => i.name === name), 0) / MART_FIRST) + 1;
  renderMart();
  const card = [...$("#martGrid").querySelectorAll(".mart-item h3")].find((h) => h.title === name)?.closest(".mart-item");
  if (!card) return;
  card.scrollIntoView({ behavior: "smooth", block: "center" });
  card.classList.add("mart-flash");
  setTimeout(() => card.classList.remove("mart-flash"), 2400);
}
$("#martFilter").onclick = (e) => {
  if (e.target.closest("[data-daegu]")) { martDaegu = !martDaegu; martPage = 1; renderMart(); return; }
  const b = e.target.closest("[data-cat]");
  if (b) { martCat = b.dataset.cat; martPage = 1; renderMart(); }
};
// 회사별 가격은 한 번에 하나만 펼침 (다른 카드를 펼치면 앞에 펼친 것은 접힘 — 겹쳐서 가려지지 않게)
$("#martGrid").addEventListener("toggle", (e) => {
  if (!e.target.open) return;
  $("#martGrid").querySelectorAll(".mart-chains[open]").forEach((d) => { if (d !== e.target) d.open = false; });
}, true);
$("#martAll").onclick = () => {
  const pages = Math.ceil(chainList().length / MART_FIRST);
  if (martPage < pages) { martPage += 1; renderMart(); return; }
  martPage = 1;
  renderMart();
  $("#chainPage").scrollIntoView({ block: "start" });
};


// ---------------------------------------------------------------
// 살피 예측률: ~ 11/25 화면 예측을 7일 뒤 실제 시세와 비교해 맞춘 비율, 확정 채점만 · 숫자 고정 (/api/forecast-score, spec F9)
// 11/30 대표 숫자 두 개 (모두 전부 채점 · 찍기와 나란히): 범위 적중 = 실제가 살피가 말한 범위 안 · 방향 정답률 = 오를 / 내릴
// 큰 숫자는 최근 1년 시험(학습 때 안 본 기간, 서버 test), 아래 줄은 실전 채점(최근 4주). 품목별 묶음은 실전 방향 정답률, 3번 이상만
// ---------------------------------------------------------------
const SCORE_KINDS = ["야채", "과일", "육류", "수산물"];   // 탭 순서 (그 밖의 종류가 오면 뒤에 붙임)
const SCORE_MIN = 3;
const NO_DIR = "수산물";   // 12/1: 수산물 공식은 오를지 · 내릴지가 '그대로' 찍기보다 나을 게 없어 방향 정답률을 안 보여 줌 (범위 적중만)
let score = null, scoreKind = "전체";   // 12/1: 접기 버튼 없앰 → 품목 묶음은 늘 보임
let scoreBasis = "range";   // 12/1: 아래 재료 칸을 나누는 기준 — 위 숫자 칸(가격 범위 / 가격 등락)을 눌러 고름 (서버 · 실험 쪽 이름은 범위 적중률 / 방향 정답률)
const scoreHits = (s) => Math.round((s.up_down_n * s.up_down_hit_pct) / 100);
const scoreTier = (p) => (p >= 70 ? "good" : p >= 50 ? "mid" : "low");   // 사장님이 이 품목 예측을 얼마나 믿어도 되는지
// 카드 아래 작은 줄: "(기준)" 대신 말로 풀어 계산된 예측률과 헷갈리지 않게 (12/1)
const SCORE_GROUPS = [["good", "예측 정확", "70% 이상 맞힌 재료"], ["mid", "예측 안정", "50~70% 맞힌 재료"], ["low", "예측 성장 중", "50% 못 미친 재료"]];
const scoreKinds = () => [...SCORE_KINDS, ...Object.keys(score.kinds).filter((k) => !SCORE_KINDS.includes(k))].filter((k) => score.kinds[k]?.n);
const scoreFold = new Set(["good", "mid", "low"]);   // 재료 목록을 접은 묶음 — 처음엔 카드만 보이고 누르면 재료 이름
// 펼치면: 묶음 카드 3개 나란히 (위 = 큰 묶음 이름 · 개수 · 기준, 누르면 그 아래 재료 목록 접기 · 펼치기)
function scoreDetail(basis) {
  const rng = basis === "range", P = rng ? "in_range_pct" : "up_down_hit_pct", N = rng ? "range_n" : "up_down_n", word = rng ? "가격 범위" : "가격 등락";
  // 수산물은 범위 적중률로만 채점 (등락 기준일 땐 뺌)
  const shown = Object.entries(score.items).filter(([, v]) => (scoreKind === "전체" || v.kind === scoreKind) && (rng || v.kind !== NO_DIR) && v[N] >= SCORE_MIN)
    .sort((a, b) => b[1][P] - a[1][P] || b[1][N] - a[1][N] || a[0].localeCompare(b[0], "ko"));
  const cards = SCORE_GROUPS.map(([tier, name, range]) => {
    const g = shown.filter(([, v]) => scoreTier(v[P]) === tier);
    const open = !scoreFold.has(tier), sub = `${word} ${range}`;
    // 해당 재료가 없으면 제목만 흐리게 (누를 것 없음)
    if (!g.length) return `<div class="score-group ${tier} empty"><div class="score-group-head"><b>${name}</b><small>${sub}</small></div></div>`;
    return `<div class="score-group ${tier}">
      <button type="button" class="score-group-head" data-sfold="${tier}" aria-expanded="${open}" aria-controls="scoreNames-${tier}">
        <b>${name}</b><span class="score-count">${g.length}개</span><small>${sub}</small>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>
      ${open ? `<div class="score-names" id="scoreNames-${tier}">${g.map(([item, v]) =>
        `<a href="/?item=${encodeURIComponent(item)}" title="${word} ${v[P]}% (${v[N]}번 중 ${Math.round((v[N] * v[P]) / 100)}번 맞혔어요)"><span>${esc(item)}</span></a>`).join("")}</div>` : ""}
    </div>`;
  }).join("");
  // 위 고른 숫자 칸과 붙는 판 (첫 칸을 고르면 왼쪽 위 모서리를 각지게)
  return `<div class="score-detail${rng ? " first" : ""}" id="scoreDetail">
    ${shown.length ? `<div class="score-groups">${cards}</div>` : `<p class="muted small">품목별로 보여 줄 만큼 채점한 예측이 아직 없어요</p>`}
  </div>`;
}
// 최근 1년 시험 성적: 전체 = 야채 · 과일을 건수로 가중 평균, 육류 · 수산물(고정 공식)은 시험 성적 없음 → 실전 숫자만
function scoreTest(label) {
  const t = score.test || {};
  const parts = label === "전체" ? Object.values(t) : t[label] ? [t[label]] : [];
  if (!parts.length) return null;
  const n = parts.reduce((a, x) => a + x.n, 0), avg = (k) => Math.round(parts.reduce((a, x) => a + x[k] * x.n, 0) / n * 10) / 10;
  return { n, range: avg("range_hit_pct"), rangeGuess: avg("range_guess_pct"), half: avg("range_half_pct"), ud: avg("up_down_hit_pct"), udGuess: avg("up_down_guess_pct") };
}
// 전체 방향 정답률 · 찍기 = 수산물을 뺀 종류들을 방향 채점 건수로 가중 평균 (범위 적중은 서버 값 그대로)
function withoutNoDir(a) {
  const ks = Object.entries(score.kinds).filter(([k, v]) => k !== NO_DIR && v.up_down_n);
  const n = ks.reduce((t, [, v]) => t + v.up_down_n, 0);
  if (!n) return a;
  const avg = (f) => Math.round(ks.reduce((t, [, v]) => t + (v[f] ?? 0) * v.up_down_n, 0) / n * 10) / 10;
  return { ...a, up_down_n: n, up_down_hit_pct: avg("up_down_hit_pct"), up_down_guess_pct: avg("up_down_guess_pct") };
}
const pctOr = (v) => (v == null ? "—" : `${v}%`);
const scoreDay = (d) => d ? `${+d.slice(5, 7)}/${+d.slice(8, 10)}` : "";
const scorePeriod = () => `${scoreDay(score.since)} ~ ${scoreDay(score.until)}`;   // 예: 11/18 ~ 11/25
const scoreWeeks = () => Math.max(1, Math.round(((Date.parse(score.until) - Date.parse(score.since)) / 864e5 + 1) / 7));   // 11/12 ~ 11/25 → 2
function renderScore() {
  const a = score.all;
  if (!a?.n) { $("#scoreCard").innerHTML = `<p class="muted">아직 채점한 예측이 없어요. 예측하고 7일이 지나면 채점해요.</p>`; return; }
  const kinds = scoreKinds();
  if (scoreKind !== "전체" && !kinds.includes(scoreKind)) scoreKind = "전체";
  const s = scoreKind !== "전체" ? score.kinds[scoreKind] : withoutNoDir(a);   // 큰 숫자 = 고른 탭의 예측률
  const label = scoreKind !== "전체" ? scoreKind : "전체";
  const t = scoreTest(label);
  // 큰 숫자: 시험 성적이 있으면 그것(건수가 많아 안정), 없으면(육류 · 수산물) 실전 숫자
  // 12/1 시안 A: 숫자 + "10번 중 N번" 한 문장만. 찍기 값은 숫자에 마우스를 올릴 때만, 기준 폭 · (확정) 같은 말은 뺌
  const big = t ? { range: t.range, rangeGuess: t.rangeGuess, ud: t.ud, udGuess: t.udGuess, where: "최근 1년", tip: `최근 1년 예측 ${t.n.toLocaleString("ko-KR")}건` }
    : { range: s.in_range_pct, rangeGuess: s.range_guess_pct, ud: s.up_down_hit_pct, udGuess: s.up_down_guess_pct, where: `지난 ${scoreWeeks()}주`, tip: scorePeriod() };
  const ten = (p) => (p == null ? "—" : Math.round(p / 10));
  // 무엇을 채점했나는 제목 옆 한 줄로 (쉬운 말), 정확한 날짜 · 건수는 마우스를 올리면
  Object.assign($("#scoreWhere"), { textContent: `${big.where} 동안 한 예측의 성적이에요`, title: big.tip });
  // 12/1: 숫자 칸 두 개 = 아래 재료 칸 기준 고르기 (고른 칸은 아래 판과 붙어 한 덩어리) | 오른쪽 종류 탭
  const basis = label === NO_DIR ? "range" : scoreBasis;
  const pick = (b, name, pct, tip) => `<button type="button" class="score-num${b === basis ? " on" : ""}" data-sbasis="${b}" aria-pressed="${b === basis}" aria-controls="scoreDetail">
        <span>${name}</span><p><b title="${tip}">${pctOr(pct)}</b><small>10번 중 ${ten(pct)}번 적중</small></p></button>`;
  $("#scoreCard").innerHTML = `<div class="score-top">
      <div class="score-nums" role="group" aria-label="아래 재료를 나누는 기준">
        ${pick("range", "가격 범위", big.range, `그냥 지금 값 그대로 찍으면 ${pctOr(big.rangeGuess)}`)}
        ${label === NO_DIR ? `<p class="score-note">수산물은 값이 잘 안 변해서 가격 범위만 알려 드려요</p>`   // 방향 정답률 칸 자리에 안내
          : pick("ud", "가격 등락", big.ud, `그냥 많은 쪽으로 찍으면 ${pctOr(big.udGuess)}`)}
      </div>
      <div class="score-tabs" role="group" aria-label="재료 종류">${["전체", ...kinds].map((k) =>
        `<button type="button" data-skind="${esc(k)}" class="${k === scoreKind ? "active" : ""}" aria-pressed="${k === scoreKind}">${esc(k)}</button>`).join("")}</div>
    </div>
    ${scoreDetail(basis)}`;
}
async function loadScore() {
  try { score = await getJSON("/api/forecast-score"); }
  catch (e) { $("#scoreCard").innerHTML = `<p class="muted">예측률을 불러오지 못했어요</p>`; return; }
  renderScore();
}
$("#scoreCard").onclick = (e) => {
  const sb = e.target.closest("[data-sbasis]");
  if (sb) { scoreBasis = sb.dataset.sbasis; renderScore(); return $(`#scoreCard [data-sbasis="${scoreBasis}"]`)?.focus(); }
  const k = e.target.closest("[data-skind]");
  if (k) { scoreKind = k.dataset.skind; renderScore(); $(`#scoreCard [data-skind="${CSS.escape(scoreKind)}"]`)?.focus(); }   // 다시 그려도 누른 탭에 그대로
  const f = e.target.closest("[data-sfold]");
  if (f) {
    const t = f.dataset.sfold;
    scoreFold.has(t) ? scoreFold.delete(t) : scoreFold.add(t);
    renderScore();
    $(`#scoreCard [data-sfold="${t}"]`)?.focus();
  }
};

async function loadContext() {
  let c;
  try { c = await getJSON("/api/context"); }
  catch (e) {   // 못 받으면 '불러오는 중'에 멈춰 있지 않게 세 칸 모두 실패 안내로
    const msg = loadFail("시세 영향 정보", e);
    ["#weatherCard", "#holidayCard", "#eventCard"].forEach((id) => { const p = $(`${id} p.muted`); if (p) { p.textContent = msg; p.classList.remove("skel-text"); } });
    return;
  }
  const fc = c.weather_forecast || [], w = c.weather;
  // 앞으로 7일 예보 (기상청 단기 · 중기). 예보를 못 받으면 지난 7일 관측으로 대신 보여 줌
  $("#weatherCard").innerHTML = fc.length ? (() => {
    const nums = (k) => fc.map((d) => d[k]).filter((v) => v != null);
    const rainy = fc.filter((d) => fcSky(d) === "비" || fcSky(d) === "눈").length;
    return `<h3>이번 주 대구 날씨</h3>
    <div class="wx-sum">
      <span class="${rainy ? "rain" : ""}">${rainy ? `비 또는 눈 <b>${rainy}일</b>` : "비 예보 <b>없음</b>"}</span>
      <span class="lo">최저 <b>${Math.min(...nums("min"))}℃</b></span>
      <span class="hi">최고 <b>${Math.max(...nums("max"))}℃</b></span>
    </div>
    <div class="wx">${fc.map((d, i) => {
      const pop = Math.max(+d.rain_pct_am || 0, +d.rain_pct_pm || 0);
      return `<div><span class="wx-day">${mmdd(d.date)}<small>${"일월화수목금토"[new Date(`${d.date}T00:00:00`).getDay()]}</small></span>${skyIcon(fcSky(d))}<b>${d.max ?? "-"}°</b><span class="wx-min">${d.min ?? "-"}°</span>${pop ? `<span class="wx-pop">비 ${pop}%</span>` : "-"}</div>`;
    }).join("")}</div>`;
  })() : `<h3>대구 날씨 (지난 7일)</h3>
    <p class="muted" style="margin-bottom:10px">비 ${w.rain_total_mm}mm (${w.rain_days}일), 최저 ${w.min_temp}℃, 최고 ${w.max_temp}℃</p>
    <div class="wx">${(w.daily || []).map((d) => `<div>${mmdd(d.date)}${wxIcon(d)}<b>${Math.round(d.max_temp)}°</b>${d.rain_mm ? `비 ${d.rain_mm}` : "-"}</div>`).join("")}</div>`;
  const fmt = (s) => `${s.slice(4, 6)}.${s.slice(6, 8)}`;
  $("#holidayCard").innerHTML = `<h3>다가오는 공휴일 (30일)</h3>` + (c.holidays.length
    ? `<ul class="ctx-list">${c.holidays.map((x) => `<li>${fmt(x.date)} ${esc(x.name)}<small>도매시장 휴장 전 수요가 몰릴 수 있어요</small></li>`).join("")}</ul>`
    : `<p class="muted">30일 안에 공휴일이 없어요</p>`);
  $("#eventCard").innerHTML = `<h3>이달의 대구 행사 (${c.events.length}개)</h3>` + (c.events.length
    ? `<ul class="ctx-list event-list">${c.events.slice(0, 8).map((x) => {
        const inner = `<b>${esc(x.title)}</b><small>${fmt(x.start)} ~ ${fmt(x.end)} (${esc((x.addr || "").replace("대구광역시 ", ""))})</small>`;
        return `<li>${x.content_id ? `<button type="button" class="event-link" data-event="${esc(x.content_id)}">${inner}<i aria-hidden="true">›</i></button>` : inner}</li>`;
      }).join("")}</ul>`
    : `<p class="muted">이달에 남은 행사가 없어요</p>`);
}

// ---------------------------------------------------------------
// 살피 챗봇
// ---------------------------------------------------------------
const chatEl = $("#chat"), body = $("#chatBody");
{   // 자주 묻는 질문 (웹 · 앱 같이, 12/2): 펼친 채로 시작하고, 손잡이(가운데 막대)를 위아래로 끌어 펼치고 접음 (누르면 토글)
  const qm = $("#quickMenu"), sum = qm.querySelector("summary");
  qm.open = true;
  // 끌는 동안 손가락을 따라 패널 높이가 부드럽게 바뀜 → 놓으면 반 넘었는지에 따라 끝까지 펼치거나 접히며 마무리 (짧게 눌러만 주면 기본 토글)
  const q = qm.querySelector(".quick");
  let y0 = null, h0 = 0, full = 0, started = false, dragged = false;
  const setH = (h) => { q.style.height = `${Math.max(0, Math.min(full, h))}px`; };
  // 12/3: 폰은 터치 이벤트로 받음 — 포인터 이벤트만 쓰면 앱(웹뷰)에서 처음 몇 번은 브라우저가 터치를 스크롤로 가져가
  // (pointercancel) 끌기가 안 되고 눌림(토글)으로만 됐음. 끄는 중에는 기본 동작(스크롤)을 막음. 마우스는 포인터 이벤트 그대로
  const down = (y) => { y0 = y; started = false; };
  const move = (y) => {
    if (y0 == null) return false;
    if (!started) {
      if (Math.abs(y - y0) < 6) return false;   // 손 떨림은 탭으로 봄
      const was = qm.open;
      q.style.transition = "none"; q.style.height = "auto"; qm.open = true;
      full = q.offsetHeight; h0 = was ? full : 0;   // 펼친 높이 · 시작 높이
      q.style.overflow = "hidden"; setH(h0); started = true; dragged = true;
    }
    setH(h0 + (y0 - y));   // 위로 끌수록 높아짐
    return true;
  };
  const end = () => {
    if (y0 == null) return;
    y0 = null;
    if (!started) return;
    const open = q.offsetHeight > full / 2;
    q.style.transition = "height .18s ease-out"; setH(open ? full : 0);
    setTimeout(() => { qm.open = open; q.style.cssText = ""; }, 190);
  };
  sum.addEventListener("touchstart", (e) => down(e.touches[0].clientY), { passive: true });
  sum.addEventListener("touchmove", (e) => { if (move(e.touches[0].clientY)) e.preventDefault(); }, { passive: false });
  sum.addEventListener("touchend", end);
  sum.addEventListener("touchcancel", end);
  sum.addEventListener("pointerdown", (e) => { if (e.pointerType !== "mouse") return; down(e.clientY); sum.setPointerCapture?.(e.pointerId); });
  sum.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") move(e.clientY); });
  sum.addEventListener("pointerup", (e) => { if (e.pointerType === "mouse") end(); });
  sum.addEventListener("pointercancel", (e) => { if (e.pointerType === "mouse") end(); });
  sum.addEventListener("click", (e) => { if (dragged) { e.preventDefault(); dragged = false; } });   // 끌었을 때는 기본 토글 동작을 막음
}
const history = [];   // 지난 대화 (서버가 기억하지 않으므로 화면이 보관해서 매번 보냄)
// 대화 기록용 묶음 번호: 이 창에서 나눈 대화끼리만 묶음 (가게 · 로그인 정보와 연결하지 않음, 새로 고침하면 바뀜)
const chatSession = (crypto.randomUUID && crypto.randomUUID()) || `${Date.now()}-${Math.random().toString(36).slice(2)}`;

function md(text) {
  // 굵게 · 목록 · 줄바꿈만 지원하는 간단한 변환
  const lines = esc(noDot(text)).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").split(/\n/);
  let html = "", inList = false;
  for (const raw of lines) {
    const line = raw.trim();
    const item = line.match(/^(?:[*\-•]|\d+\.)\s+(.*)/);
    if (item) { if (!inList) { html += "<ul>"; inList = true; } html += `<li>${item[1]}</li>`; continue; }
    if (inList) { html += "</ul>"; inList = false; }
    if (line) html += `<p>${line}</p>`;
  }
  return html + (inList ? "</ul>" : "");
}

function addMsg(role, text) {
  const el = document.createElement("div");
  el.className = `msg ${role}`;
  el.innerHTML = role === "bot" ? md(text) : esc(text);
  body.appendChild(el);
  body.scrollTop = body.scrollHeight;
  return el;
}

function openChat() {
  chatEl.classList.add("open");
  chatEl.setAttribute("aria-hidden", "false");
  document.body.classList.add("chat-open");
  placeChat();
  if (!body.children.length) addMsg("bot", "사장님, 오늘 대구 시세 살펴왔어요.\n아래 버튼을 누르거나 편하게 물어보세요.");
  markAlertsRead();
  if (!IS_PHONE()) $("#chatText").focus();   // 폰은 질문 선택지가 보이도록 키보드를 자동으로 열지 않음
}
function closeChat() {
  chatEl.classList.remove("open");
  chatEl.setAttribute("aria-hidden", "true");
  document.body.classList.remove("chat-open");
}
// – : 창만 숨기고 살피만 남김 (대화는 그대로, 살피를 누르면 이어서) · × : 닫고 대화도 지움 (다시 열면 첫 인사부터)
$("#chatMin").addEventListener("click", closeChat);
$("#chatClose").addEventListener("click", () => { closeChat(); body.innerHTML = ""; history.length = 0; });
// □ : 크게 보기 ↔ 원래 크기 (아이콘도 네모 하나 ↔ 겹친 네모 둘). 윗부분을 두 번 눌러도 같음
// 크게 보기 = 브라우저 화면 전체 (위 메뉴 · 살피까지 덮음, style.css .chat.max). 전체 화면에서는 끌어 옮기기 · 크기 조절 안 함
// 되돌리면 크게 보기 전 크기 · 자리 그대로 (끌어서 바꾼 것도 유지)
const chatMaxed = () => chatEl.classList.contains("max");
function setChatMax(on) {
  chatEl.classList.toggle("max", on);
  const b = $("#chatMax"), label = on ? "원래 크기로" : "크게 보기";
  b.setAttribute("aria-label", label); b.title = label;
  b.querySelector("svg").innerHTML = on
    ? `<rect x="4.5" y="8.5" width="11" height="11" rx="2"/><path d="M8.5 8.5V6.5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-2"/>`
    : `<rect x="5.5" y="5.5" width="13" height="13" rx="2"/>`;
}
$("#chatMax").addEventListener("click", () => setChatMax(!chatMaxed()));
chatEl.querySelector(".chat-head").addEventListener("dblclick", (e) => { if (!e.target.closest("button") && window.innerWidth > 700) setChatMax(!chatMaxed()); });

// 채팅창 크기: 가장자리 · 모서리에 마우스를 대면 화살표 커서로 바뀌고, 끌면 크기 조절
const EDGE = 8, CORNER = 22;   // 모서리는 둥글어서 끝점이 창 밖 → 가장자리 근처 22px까지 모서리로 봄
const CURSOR = { n: "ns-resize", s: "ns-resize", e: "ew-resize", w: "ew-resize",
                 ne: "nesw-resize", sw: "nesw-resize", nw: "nwse-resize", se: "nwse-resize" };
function edgeAt(e) {
  if (chatMaxed()) return "";   // 전체 화면에서는 크기 조절 안 함
  const r = chatEl.getBoundingClientRect();
  const near = (d) => (d < EDGE ? 2 : d < CORNER ? 1 : 0);   // 2: 가장자리 위, 1: 모서리 근처
  const t = near(e.clientY - r.top), b = near(r.bottom - e.clientY), l = near(e.clientX - r.left), rt = near(r.right - e.clientX);
  const v = t ? "n" : b ? "s" : "", h = l ? "w" : rt ? "e" : "";
  if (v && h && Math.max(t, b) + Math.max(l, rt) >= 3) return v + h;   // 모서리
  return (Math.max(t, b) === 2 ? v : "") + (Math.max(l, rt) === 2 ? h : "");
}
let rs = null;
chatEl.addEventListener("pointermove", (e) => {
  if (rs) {
    const dx = e.clientX - rs.x, dy = e.clientY - rs.y;
    let { left, top, width, height } = rs.box;
    if (rs.dir.includes("e")) width += dx;
    if (rs.dir.includes("s")) height += dy;
    if (rs.dir.includes("w")) { width -= dx; left += dx; }
    if (rs.dir.includes("n")) { height -= dy; top += dy; }
    if (rs.dir === "m") { left += dx; top += dy; }   // 윗부분(머리)을 끌면 크기 그대로 이동
    const w = Math.max(320, Math.min(window.innerWidth - 16, width));
    const h = Math.max(360, Math.min(window.innerHeight - 16, height));
    if (rs.dir.includes("w")) left += width - w;   // 최소 크기에 걸리면 반대쪽이 밀리지 않게
    if (rs.dir.includes("n")) top += height - h;
    // 창을 옮길 때 살피는 창 옆에 붙어 따라옴: 창이 화면 오른쪽 반이면 창 오른쪽, 왼쪽 반이면 창 왼쪽 (살피를 끌 때 placeChat 과 같은 규칙)
    // 살피 자리만큼 창이 덜 가게 해서, 화면 끝에서도 창이 살피를 덮지 않음
    const W = window.innerWidth, fw = fab.offsetWidth, fabRight = left + w / 2 >= W / 2;
    if (rs.fab) left = fabRight ? Math.min(left, W - w - 8 - fw) : Math.max(left, fw + 8);
    left = Math.max(0, Math.min(W - w, left));
    top = Math.max(0, Math.min(window.innerHeight - h, top));
    Object.assign(chatEl.style, { width: `${w}px`, height: `${h}px`, right: "auto", bottom: "auto", left: `${left}px`, top: `${top}px` });
    if (rs.fab) placeFab(fabRight ? left + w + 8 : left - fw - 8, top + h - fab.offsetHeight, false);   // 살피 발끝 = 창 아래쪽
    return;
  }
  chatEl.style.cursor = CURSOR[edgeAt(e)] || (onChatHead(e) ? "move" : "");
});
// 채팅창 윗부분 (× 빼고). 모바일은 아래에서 올라오는 고정 창이라 옮기지 않음
const onChatHead = (e) => window.innerWidth > 700 && !chatMaxed() && e.target.closest(".chat-head") && !e.target.closest(".chat-close");
chatEl.addEventListener("pointerdown", (e) => {
  const dir = edgeAt(e) || (onChatHead(e) ? "m" : "");
  if (!dir) return;
  const r = chatEl.getBoundingClientRect();
  rs = { dir, x: e.clientX, y: e.clientY, box: { left: r.left, top: r.top, width: r.width, height: r.height },
         fab: dir === "m" ? fab.getBoundingClientRect() : null };
  chatEl.setPointerCapture(e.pointerId);
  chatEl.classList.add("resizing");
  e.preventDefault();
}, true);
chatEl.addEventListener("pointerup", () => {
  if (!rs) return;
  if (rs.fab) saveFabPos();
  rs = null;
  chatEl.classList.remove("resizing");
});
chatEl.addEventListener("pointerleave", () => { if (!rs) chatEl.style.cursor = ""; });

// 살피 캐릭터 끌어서 옮기기 (살짝 누르면 채팅 열기 · 끌면 이동), 놓은 자리는 이 브라우저에 기억
const fab = $("#fab");
const FAB_KEY = "salpi_fab_pos";
function placeFab(x, y, follow = true) {   // follow = false: 채팅창을 직접 옮기는 중이라 채팅창은 그대로
  const w = fab.offsetWidth, h = fab.offsetHeight;
  x = Math.max(0, Math.min(window.innerWidth - w, x));
  y = Math.max(64, Math.min(window.innerHeight - h, y));
  Object.assign(fab.style, { left: `${x}px`, top: `${y}px`, right: "auto", bottom: "auto" });
  fab.classList.toggle("on-left", x + w / 2 < window.innerWidth / 2);   // 왼쪽에 있으면 말풍선을 오른쪽에
  if (follow) placeChat();
}
function saveFabPos() {
  const r = fab.getBoundingClientRect();
  try { localStorage.setItem(FAB_KEY, JSON.stringify({ x: r.left / window.innerWidth, y: r.top / window.innerHeight })); } catch (e) {}
}
function placeChat() {
  // 채팅창을 살피가 있는 쪽에 붙임 (넓은 화면만, 모바일은 아래에서 올라옴). 창이 세로로 길어서 살피를 옮긴 적 없어도 늘 살피 옆
  if (window.innerWidth <= 700) { chatEl.style.left = chatEl.style.right = chatEl.style.top = chatEl.style.bottom = ""; return; }
  const r = fab.getBoundingClientRect(), cw = chatEl.offsetWidth, ch = chatEl.offsetHeight;
  const left = r.left + r.width / 2 < window.innerWidth / 2 ? r.right + 8 : r.left - cw - 8;
  const top = Math.max(72, Math.min(window.innerHeight - ch - 12, r.bottom - ch));
  Object.assign(chatEl.style, { left: `${Math.max(8, Math.min(window.innerWidth - cw - 8, left))}px`, top: `${top}px`, right: "auto", bottom: "auto" });
}
try {
  const saved = JSON.parse(localStorage.getItem(FAB_KEY) || "null");
  if (saved) requestAnimationFrame(() => placeFab(saved.x * window.innerWidth, saved.y * window.innerHeight));
} catch (e) {}

let drag = null;
fab.addEventListener("pointerdown", (e) => {
  if (e.target.closest(".fab-x")) return;   // ×는 끌기 · 채팅 열기와 따로
  const r = fab.getBoundingClientRect();
  drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, sx: e.clientX, sy: e.clientY, moved: false };
  fab.setPointerCapture(e.pointerId);
});
fab.addEventListener("pointermove", (e) => {
  if (!drag || fabHidden()) return;   // 작은 살피는 제자리 고정
  if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 6) return;   // 손 떨림은 클릭으로 봄
  drag.moved = true;
  fab.classList.add("dragging");
  placeFab(e.clientX - drag.dx, e.clientY - drag.dy);
});
fab.addEventListener("pointerup", () => {
  if (!drag) return;
  fab.classList.remove("dragging");
  if (drag.moved) {
    saveFabPos();
  } else if (fabHidden() && !IS_PHONE()) {   // 폰은 줄인 살피가 기본 — 누르면 크게 키우지 않고 바로 채팅창
    setFabHidden(false);
  } else {
    chatEl.classList.contains("open") ? closeChat() : openChat();
  }
  drag = null;
});
window.addEventListener("resize", () => { if (fab.style.left && !fabHidden()) placeFab(fab.offsetLeft, fab.offsetTop); else if (chatEl.classList.contains("open")) placeChat(); });

// 살피 줄이기: 말풍선 위 ×를 누르면 문장 없이 작게 아래에 있고, 작은 살피를 누르면 돌아옴 (이 브라우저에 기억)
const FAB_HIDE_KEY = "salpi_fab_hidden";
const fabHidden = () => document.body.classList.contains("fab-hidden");
function setFabHidden(on, save = true) {
  document.body.classList.toggle("fab-hidden", on);
  $("#fabMain").setAttribute("aria-label", on ? "살피 다시 크게 보기" : "살피 챗봇 열기 (끌어서 옮길 수 있어요)");
  $("#fabMain").title = on ? "다시 크게 보기" : "누르면 대화, 끌면 이동";
  if (on) closeChat();
  if (save) try { localStorage.setItem(FAB_HIDE_KEY, on ? "1" : "0"); } catch (e) {}
}
$("#fabX").addEventListener("click", () => setFabHidden(true));
// 키보드로 누른 경우 (마우스 · 손가락은 위 pointerup에서 처리)
$("#fabMain").addEventListener("click", (e) => { if (e.detail === 0) fabHidden() && !IS_PHONE() ? setFabHidden(false) : openChat(); });
try { if (IS_PHONE() || localStorage.getItem(FAB_HIDE_KEY) === "1") setFabHidden(true, false); } catch (e) {}   // 폰: 항상 줄인 살피로 시작

let busy = false;
async function send(text) {
  text = text.trim();
  if (!text || busy) return;
  busy = true;
  window.SalpiNative?.keepAwake(true);   // 안드로이드 앱: 답을 받는 동안 화면이 꺼지지 않게
  document.querySelectorAll("#quick button").forEach((b) => (b.disabled = true));
  addMsg("me", text);
  const typing = addMsg("bot", "살피가 살펴보는 중이에요…");
  typing.classList.add("typing");
  try {
    await LOGIN_READY;   // 로그인 표를 새로 받는 중이면 기다림 (만료된 표면 서버가 시연 가게로 답함)
    const token = SIGNED_IN ? await freshToken() : null;   // 로그인했으면 우리 가게 · 내 원가율 기준으로 답함
    const r = await fetch("/api/chat/stream", { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ message: text, history, session: chatSession }) });
    if (!r.ok) {   // 너무 자주 물으면 429 (악용 막기) → 서버 안내 문구를 그대로 보여 줌
      const d = await r.json().catch(() => ({}));
      throw Object.assign(new Error(noDot(d.detail) || "끊김"), { friendly: !!d.detail });
    }
    // 답이 한 줄(JSON)씩 옴: {s: 지금 하는 일} {t: 글자 조각} ... {done, reply}. 첫 조각이 오면 "살펴보는 중" 말풍선을 답으로 바꿔 채움
    const reader = r.body.getReader(), dec = new TextDecoder();
    let buf = "", shown = "", reply = null;
    const onLine = (line) => {
      if (!line.trim()) return;
      const m = JSON.parse(line);
      if (m.s && !shown) typing.textContent = noDot(m.s);   // 지금 하는 일 (답 글자가 나오기 전까지만)
      if (m.t) {
        shown += m.t;
        typing.classList.remove("typing");
        typing.innerHTML = md(shown);
        body.scrollTop = body.scrollHeight;
      }
      if (m.done) reply = m.reply;
    };
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop();
      lines.forEach(onLine);
    }
    onLine(buf);
    if (reply === null) throw new Error("끊김");
    typing.classList.remove("typing");
    typing.innerHTML = md(reply);   // 완성된 답으로 마무리 (섞인 질문 · 오류 문구는 여기서 처음 보임)
    body.scrollTop = body.scrollHeight;
    history.push({ role: "user", text }, { role: "bot", text: reply });
  } catch (e) {
    typing.remove();
    addMsg("bot", e.friendly ? e.message : "연결이 끊겼어요. 잠시 뒤 다시 물어봐 주세요.");
  }
  busy = false;
  window.SalpiNative?.keepAwake(false);
  document.querySelectorAll("#quick button").forEach((b) => (b.disabled = false));
}
$("#quick").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-q]");
  if (!b || busy) return;
  $("#quickMenu").open = false;   // 질문을 고르면 목록을 접음 (폰은 '자주 묻는 질문' 한 줄만 남아 눌러서 다시 열기)
  if (b.hasAttribute("data-login") && !SIGNED_IN) {   // 우리 가게 질문은 가게 정보가 있어야 답함 → 로그인 안내 (서버에 묻지 않음)
    addMsg("me", b.dataset.q);
    addMsg("bot", "이 질문은 **사장님 가게 정보**로 답해 드려요.\n로그인하면 바로 볼 수 있어요.")
      .insertAdjacentHTML("beforeend", `<p><a class="msg-link" href="${LOGIN_URL}">로그인하러 가기 →</a></p>`);
    return;
  }
  send(b.dataset.q);
});
$("#chatForm").addEventListener("submit", (e) => { e.preventDefault(); const t = $("#chatText"); send(t.value); t.value = ""; });

// ---------------------------------------------------------------
// 검색: 글자가 이름 어디에 들어 있든 찾음 ("토" → 토마토, 방울토마토 상품). 띄어쓰기와 대소문자는 무시
// ---------------------------------------------------------------
const squash = (s) => String(s ?? "").toLowerCase().replace(/\s/g, "");

function markHit(text, word) {
  const at = String(text).toLowerCase().indexOf(word.toLowerCase());
  if (at < 0) return esc(text);
  const end = at + word.length;
  return `${esc(text.slice(0, at))}<mark>${esc(text.slice(at, end))}</mark>${esc(text.slice(end))}`;
}

// 이름에 없지만 사장님이 흔히 쓰는 말 ("소고기" → 한우 등심, "달걀" → 계란)
const SEARCH_WORDS = {
  "한우 등심": "소고기", "한우 양지": "소고기 국거리", "돼지고기 앞다리": "돼지 제육 찌개용", "돼지고기 삼겹살": "돼지 오겹",
  "닭고기": "생닭 닭볶음탕", "계란": "달걀", "새우젓": "젓갈", "멸치액젓": "젓갈 액젓",
  "명태": "동태 생태", "새우": "흰다리",
};

// 같은 재료를 부르는 다른 말: 하나로 치면 나머지로도 찾음 (시세는 '계란', 대형마트는 '달걀'처럼 이름이 달라서)
const SAME_WORDS = [["소고기", "쇠고기", "한우"], ["계란", "달걀"], ["돼지고기", "돼지", "돈육"], ["명태", "동태", "생태"], ["닭고기", "생닭"]];
function searchKeys(word) {
  const key = squash(word), out = new Set([key]);
  for (const g of SAME_WORDS) for (const a of g) if (key.includes(a)) for (const b of g) out.add(key.replace(a, b));
  return [...out];
}
// 초성 검색: 'ㄱㅊㅈ' → 고추장. 친 글자가 모두 초성일 때만 초성끼리 견줌
const CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
const toCho = (t) => [...t].map((c) => { const n = c.charCodeAt(0) - 0xAC00; return n >= 0 && n < 11172 ? CHO[Math.floor(n / 588)] : c; }).join("");
const isCho = (key) => key && [...key].every((c) => CHO.includes(c));
function searchMatch(name, word) {
  const n = squash(name), keys = searchKeys(word);
  return isCho(keys[0]) ? toCho(n).includes(keys[0]) : keys.some((k) => k && n.includes(k));
}
// 흔히 쓰는 다른 이름(SEARCH_WORDS)은 그 말이 검색어로 '시작'할 때만 맞음 ('갈'을 쳤는데 '젓갈' 때문에 새우젓이 나오지 않게, '젓'은 맞음)
function otherNameMatch(words, word) {
  const keys = searchKeys(word);
  return String(words || "").split(/\s+/).filter(Boolean).some((w) => isCho(keys[0]) ? toCho(w).startsWith(keys[0]) : keys.some((k) => k && w.startsWith(k)));
}
// 이름이 검색어로 시작하는 것 먼저, 그다음 가나다 ('두부' → 두부가 국산콩두부보다 먼저)
const startsFirst = (word) => { const k = squash(word); return (a, b) => (squash(b.name).startsWith(k) - squash(a.name).startsWith(k)) || a.name.localeCompare(b.name, "ko"); };

function findAll(word) {
  const key = squash(word);
  const items = [
    ...overview.filter((r) => searchMatch(r.item, word))
      .map((r) => ({ name: r.item, note: r.wholesale_kg ? `${won(r.wholesale_kg)}/kg (도매)` : kindOf(r) })),   // 가격 먼저, 도매 · 소매만 괄호로 (종류는 이름으로 알 수 있어 뺌, 아래 마트 값과 헷갈리지 않게 도매 · 소매는 남김)
    ...extraList().filter((r) => r.price && (searchMatch(r.item, word) || otherNameMatch(SEARCH_WORDS[r.item], word)))
      .map((r) => ({ name: r.item, note: `${won(r.price)}/${r.unit} (${r.price_basis === "중도매" ? "도매" : "소매"})` })),   // 검색 목록은 도매 · 소매 한 단어만 (정확한 출처는 재료 페이지에)
  ].sort(startsFirst(word));
  const marts = martItems().filter((x) => searchMatch(x.name, word)).sort(startsFirst(word));
  const seen = new Set();
  const goods = Object.values(shop).flat().filter((g) => {
    if (seen.has(g.url) || !squash(g.name).includes(key)) return false;
    seen.add(g.url);
    return true;
  }).map((g) => ({ name: g.name, note: won(g.sale_price), url: g.url }));
  return { items, marts, goods };
}
const MART_IN_SEARCH = 5;   // 검색 목록에 보여 줄 대형마트 품목 수 (더 있으면 '대형마트 판매가에서 더 보기')

// 검색창 하나를 연결: 위쪽 메뉴 검색창과 첫 화면 검색창이 같은 결과를 보여 줌
function setupSearch(searchInput, searchList, idp) {
  const box = searchInput.closest(".search");
  let searchHits = [], searchActive = -1;

  function closeSearch() {
    searchList.hidden = true;
    searchActive = -1;
    searchInput.setAttribute("aria-expanded", "false");
    searchInput.removeAttribute("aria-activedescendant");
  }

  function renderSearch() {
    const word = searchInput.value.trim();
    if (!squash(word)) { closeSearch(); return; }
    if (!mart) ensureMart().then(() => { if (!searchList.hidden) renderSearch(); }).catch(() => {});   // 대형마트 자료가 아직이면 받아 온 뒤 다시 그림
    const { items, marts, goods } = findAll(word);
    const martShown = marts.slice(0, MART_IN_SEARCH);
    searchHits = [...items, ...martShown, ...goods];
    searchActive = -1;
    searchInput.removeAttribute("aria-activedescendant");
    const hit = (h, i) => `<a class="search-hit" id="${idp}${i}" role="option" aria-selected="false" href="${h.url ? esc(h.url) : `/?item=${encodeURIComponent(h.name)}`}"
      ${h.url ? 'target="_blank" rel="noopener"' : ""}><span>${markHit(h.name, word)}</span><small>${esc(h.note)}</small></a>`;
    // 대형마트 줄: 이름 + 규격(작게), 오른쪽에 최저가 · 최저 판매처. 누르면 대형마트 판매가 칸의 그 카드로 이동
    const martHit = (x, i) => {
      const m = x.name.match(/^(.+?)\s*(\(.*\))$/);
      return `<a class="search-hit mart-hit" id="${idp}${i}" role="option" aria-selected="false" href="#" data-mart="${esc(x.name)}">
        <span class="nm">${markHit(m ? m[1] : x.name, word)}${m ? `<em>${esc(m[2])}</em>` : ""}</span>
        <span class="pr"><b>${won(x.low)}</b>${x.low_chain ? `<small>${esc(x.low_chain)}</small>` : ""}</span></a>`;
    };
    searchList.innerHTML = searchHits.length
      ? (items.length ? `<p class="search-group">재료 시세 ${items.length}개</p>${items.map((h, i) => hit(h, i)).join("")}` : "")
        + (martShown.length ? `<p class="search-group g-mart"><span>참가격 최저가 ${marts.length}개</span></p>${martShown.map((x, i) => martHit(x, items.length + i)).join("")}` : "")
        + (goods.length ? `<p class="search-group">식봄 상품 ${goods.length}개</p>${goods.map((h, i) => hit(h, items.length + martShown.length + i)).join("")}` : "")
      : `<p class="search-empty">${overview.length ? `'${esc(word)}'이(가) 들어간 재료나 대형마트 품목이 없어요` : "시세를 불러오는 중이에요"}</p>`;
    searchList.hidden = false;
    searchInput.setAttribute("aria-expanded", "true");
  }

  function moveSearch(step) {
    if (!searchHits.length) return;
    $(`#${idp}${searchActive}`)?.classList.remove("active");
    $(`#${idp}${searchActive}`)?.setAttribute("aria-selected", "false");
    searchActive = (searchActive + step + searchHits.length) % searchHits.length;
    const el = $(`#${idp}${searchActive}`);
    el.classList.add("active");
    el.setAttribute("aria-selected", "true");
    el.scrollIntoView({ block: "nearest" });
    searchInput.setAttribute("aria-activedescendant", el.id);
  }

  // 검색 버튼: 고른(없으면 첫 번째) 결과로 이동. 결과가 없으면 목록 · 안내만 보여 줌
  function goFirst() {
    const keep = searchActive;
    renderSearch();
    if (searchHits.length) $(`#${idp}${Math.max(keep, 0)}`)?.click();
    else searchInput.focus();
  }

  searchInput.addEventListener("input", renderSearch);
  searchInput.addEventListener("focus", renderSearch);
  searchInput.addEventListener("keydown", (e) => {
    if (e.isComposing) return;   // 한글 조합 중에는 키 동작 없음
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); moveSearch(e.key === "ArrowDown" ? 1 : -1); }
    if (e.key === "Escape") closeSearch();
    if (e.key === "Enter" && searchHits.length && !searchList.hidden) {
      e.preventDefault();
      $(`#${idp}${Math.max(searchActive, 0)}`).click();
    }
  });
  searchList.addEventListener("click", (e) => {
    const m = e.target.closest("[data-mart]");
    if (m) { e.preventDefault(); goMartItem(m.dataset.mart); }   // 참가격 품목: 그 품목이 가장 싼 판매처 상세 페이지의 카드로
    if (m || e.target.closest(".search-hit")) closeSearch();
  });
  document.addEventListener("click", (e) => { if (!box.contains(e.target)) closeSearch(); });
  document.addEventListener("focusin", (e) => { if (!box.contains(e.target)) closeSearch(); });
  return { goFirst };
}

const topSearch = setupSearch($("#searchInput"), $("#searchList"), "hit");
// 휴대폰은 검색창이 좁아서 안내 글자가 '어떤 식…'으로 잘림 → 짧은 문구로
const narrowSearch = matchMedia("(max-width: 520px)");
const searchHint = () => { $("#searchInput").placeholder = narrowSearch.matches ? "검색" : "재료의 시세나 최저가 검색"; };
searchHint(); narrowSearch.addEventListener("change", searchHint);
$("#searchBtn").addEventListener("click", topSearch.goFirst);

// ---------------------------------------------------------------
// 알림톡 시연: 세그먼트별 메시지 (실제 발송 없음). 시세 문장은 오늘 값, 나머지는 예시 문장
// ---------------------------------------------------------------
function talkMessages() {
  const byExp = [...produceRows()].sort((a, b) => expOf(b) - expOf(a));   // 알림 문구는 주 평균 기준 그대로 (슬라이드 순서와 따로)
  const rising = byExp.filter((r) => expOf(r) >= 2);
  const falling = byExp.at(-1);
  const top = rising[0];
  const live = "오늘 시세 기준";
  const sample = "가게 데이터가 쌓이면 실제 값으로 나가는 예시 문장";
  return {
    S1: { name: "S1 시세 민감", policy: "가격 알림을 먼저 보내요", title: "기다려도 좋은 재료",
      ...(falling && expOf(falling) <= -2
        ? { body: `${falling.item}, 다음 주에 떨어질 가능성이 있어요.\n급하지 않으면 며칠 기다려 보세요.`, basis: live }
        : { body: "양파, 오늘보다 다음 주가 쌀 가능성이 있어요.\n급하지 않으면 며칠 기다려 보세요.", basis: sample }) },
    S2: { name: "S2 루틴 고정", policy: "평소와 다를 때만 보내요", title: "평소와 달라요",
      body: "이번 주는 평소보다 돼지고기 3kg 더 필요해요.\n발주량을 확인해 보세요.", basis: sample },
    S3: { name: "S3 대량 계획", policy: "주 1회 요약 리포트로 보내요", title: "주간 가격 위험 요약",
      ...(rising.length
        ? { body: `다음 주 오를 가능성이 있는 재료 ${rising.length}개: ${rising.slice(0, 3).map((r) => r.item).join(", ")}\n식단을 확정하기 전에 살펴보세요.`, basis: live }
        : { body: "다음 주 식단 중 가격 위험 품목 2개가 있어요.\n식단을 확정하기 전에 살펴보세요.", basis: sample }) },
    S4: { name: "S4 급발주 위험", policy: "전날 오후에 미리 보내요", title: "미리 준비할 재료",
      body: "금요일 비 예보가 있어요.\n제육볶음 재료를 오늘 미리 살펴보세요.", basis: sample },
    S5: { name: "S5 이탈 위험", policy: "성과 요약을 1회만 보내고 다른 알림은 줄여요", title: "지난주 살피 성과",
      body: "지난주 김치찌개 예측이 얼마나 맞았는지 정리했어요.\n한 번 살펴보세요.", basis: sample },
    hold: { name: "판단 보류", policy: "기록이 적어 누구에게나 맞는 기본 안내만 보내요", title: "오늘의 시세",
      ...(top
        ? { body: `${top.item}, 다음 주에 오를 가능성이 있어요.\n필요한 양을 확인해 보세요.`, basis: live }
        : { body: "오늘 대구 도매 시세를 살펴왔어요.\n필요한 재료를 확인해 보세요.", basis: sample }) },
  };
}

let talkKind = "S1";
function renderTalk() {
  const all = talkMessages(), m = all[talkKind];
  $("#talkTabs").innerHTML = Object.entries(all).map(([key, v]) =>
    `<button data-kind="${key}" aria-pressed="${key === talkKind}">${esc(v.name)}</button>`).join("");
  $("#talkPolicy").textContent = m.policy;
  $("#talkRoom").innerHTML = `
    <p class="talk-time">오전 7:00</p>
    <div class="talk-msg">
      <img src="/static/img/salpi_face.png" alt="">
      <div>
        <p class="talk-from">살피</p>
        <div class="talk-card"><h3>${esc(m.title)}</h3><p>${esc(m.body)}</p><a href="/#dashboard" id="talkLink">시세 보러 가기</a></div>
      </div>
    </div>
    <p class="talk-basis">${esc(m.basis)}</p>`;
}
function openTalk() {
  renderTalk();
  $("#talk").hidden = false;
  $("#talkClose").focus();
}
function closeTalk() {
  $("#talk").hidden = true;
}
$("#talkClose").addEventListener("click", closeTalk);
$("#talk").addEventListener("click", (e) => {
  if (e.target.id === "talk" || e.target.id === "talkLink") closeTalk();
  const b = e.target.closest("button[data-kind]");
  if (b) { talkKind = b.dataset.kind; renderTalk(); $(`#talkTabs [data-kind="${talkKind}"]`).focus(); }
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#talk").hidden) closeTalk(); });

loadOverview();
loadExtra();   // 육류 · 수산물: 탭 · 검색 · 재료 페이지(/?item=삼겹살)에서 씀
loadProducts();
loadMyItems();
loadCostAlerts();
if (STORE_VIEW) {
  const storeReady = Promise.allSettled([loadSales(), loadDemand(), loadCosts()]);
  freshProfile().then((me) => { if (me?.costs && !costEdit) store(COST_KEY(), me.costs); if (sales.data && sales.open && $("#spMargin")) salesTotals(); }).catch(() => {});
  // 첫 화면 영수증 분석 체험 칸(/?page=store#receipt): 열자마자 영수증 분석 칸으로 이동하고,
  // 위 칸(내일 준비 · 원가율)이 늦게 채워져 길어지는 동안에도 그 자리에 머무름 (사용자가 직접 스크롤하면 멈춤)
  if (location.hash === "#receipt") {
    const toReceipt = () => $("#receipt").scrollIntoView({ block: "start" });
    let follow = true;
    const stop = () => { follow = false; };
    ["wheel", "touchstart", "keydown"].forEach((t) => addEventListener(t, stop, { once: true, passive: true }));
    toReceipt();
    const keep = new ResizeObserver(() => { if (follow) toReceipt(); });
    keep.observe($("#sales")); keep.observe($("#store")); keep.observe($("#costs"));
    storeReady.then(() => setTimeout(() => { follow = false; keep.disconnect(); }, 5000));   // 다 그려진 뒤 5초 동안 늦게 바뀌는 칸 크기도 따라감
  }
} else if (!ITEM && !AUTH_VIEW) {
  loadContext();
  const mi = new URLSearchParams(location.search).get("mi");   // 다른 화면 검색창에서 고른 대형마트 품목
  loadMart().then(() => mi && goMartItem(mi));
  loadScore();
}
if (location.hash === "#chat") openChat();   // 주소 끝에 #chat 을 붙이면 채팅창이 열린 채로 시작
if (location.hash === "#talk") openTalk();   // 주소 끝에 #talk 을 붙이면 알림톡 시연이 열린 채로 시작
if (location.hash === "#rise") setTimeout(() => goSlide(1, "instant"), 4000);   // 시연용: 첫 야채 대시보드부터
if (location.hash === "#fruit") setBoardTab("과일");   // 시연용: 과일 탭이 열린 채로
if (location.hash === "#sea") setBoardTab("수산물");   // 시연용: 수산물 탭이 열린 채로
if (location.hash === "#meat") setBoardTab("육류");    // 시연용: 육류 탭이 열린 채로

// ---------------------------------------------------------------
// 영수증 한 장 자세히 (사진 + 품목) — '최근 영수증' 목록 · 마이페이지 '나의 영수증'에서 엶
// ---------------------------------------------------------------
async function openReceipt(id, editing = false) {
  const modal = $("#receiptModal"), box = $("#receiptModalBody");
  box.innerHTML = `<div class="reading"><div class="spinner"></div><b>영수증을 불러오는 중이에요</b></div>`;
  modal.hidden = false;
  let d;
  try { d = await getJSON(`/api/receipt/${id}`); }
  catch (e) { box.innerHTML = `<p class="rc-warn">${esc(e.message)}</p>`; return; }
  (editing ? editReceiptView : showReceiptView)(id, d);
}

const receiptPhoto = (d) => (d.image_url
  ? `<a href="${esc(d.image_url)}" target="_blank" rel="noopener" title="크게 보기"><img src="${esc(d.image_url)}" alt="영수증 사진"></a>`
  : `<div class="no-photo">사진이 없어요<br><small>품목만 고쳐도 돼요</small></div>`);

function showReceiptView(id, d) {
  const qtyTxt = (x) => (x.unit ? qty(x.qty_base, x.unit) : "-");
  $("#receiptModalBody").innerHTML = `
    <h3>${esc(supplierName(d.supplier))} (${mmdd(d.purchased_on)})</h3>
    <p class="muted small">${d.source === "ocr" ? "영수증 읽기로 저장" : "기본 데이터"} (합계 ${won(d.total_amount)})</p>
    <div class="receipt-view">
      ${receiptPhoto(d)}
      <div>
        <table class="price-table rc-table">
          <thead><tr><th>품목</th><th>양</th><th>금액</th><th>kg(모)당</th><th></th></tr></thead>
          <tbody>${d.items.map((x) => {
            const per = x.unit && x.unit_price;   // 양을 모르면 kg(모)당 값도 뜻이 없어서 '-'
            return `<tr data-jk="${esc(judgeKey(x))}"><td class="rc-name">${esc(x.raw_name)}</td><td class="rc-q${x.unit ? "" : " none"}">${qtyTxt(x)}</td>
            <td class="price">${won(x.amount)}</td><td class="rc-per${per ? "" : " none"}" data-u="${esc(x.unit || "")}">${per ? won(x.unit_price) : "-"}</td><td class="rc-judge-cell"><span class="rc-chip"></span></td></tr>`;
          }).join("")}</tbody>
          <!-- 맨 아래 한 줄: 합계 + 평소 가격과 비교한 결과 (구매가 점검을 표 안으로 합침) -->
          <tfoot><tr class="rc-total"><td colspan="5"><div><b>합계 ${won(d.total_amount)}</b>
            <span class="rc-judge-sum" id="rcJudgeSum">평소 가격과 비교하는 중이에요</span></div></td></tr></tfoot>
        </table>
      </div>
    </div>
    <div class="receipt-actions rc-view-btns"><button class="rc-edit" id="rcViewEdit" type="button">수정하기</button>
      <button class="rc-remove" id="rcViewDel" type="button">지우기</button></div>`;
  $("#rcViewEdit").onclick = () => editReceiptView(id, d);
  $("#rcViewDel").onclick = async () => {
    if (!confirm("이 영수증을 지울까요? 원가율이 다시 계산돼요.")) return;
    try { afterReceiptDelete(await sendJSON(`/api/receipt/${id}`, "DELETE")); closeReceipt(); }
    catch (err) { oops(err, "영수증을 지우지 못했어요"); }
  };
  loadJudge(id);
}
// 영수증을 지운 뒤: 나의 가게면 원가율 · 사진 줄, 마이페이지 '나의 영수증'이 열려 있으면 그 목록도 새로
function afterReceiptDelete(r) {
  if (STORE_VIEW) { renderCosts(r, false); loadCosts(false); loadDemand(); menusStale(); }   // 지운 영수증만큼 재고도 줄어듦
  if ($("#mypage")?.classList.contains("open") && $("#mypageTitle").textContent === "나의 영수증") renderMypage("receipts");
}

// 싸게/비싸게 판정 (/api/price-judge): 표 맨 오른쪽 칸에 칩 하나씩 + 맨 아래 합계 줄에 더 낸 돈 · 아낀 돈
// 표 줄과 판정 줄은 '영수증 품목 · 재료 · 금액'으로 짝을 맞춤
const judgeKey = (x) => `${x.raw_name}|${x.item || ""}|${x.amount}`;
const JUDGE_CHIP = { "평소보다 비싸요": "up", "싸게 샀어요": "down" };   // 시세가 올랐어요는 칩 없음 (spec F5)
function judgeChipText(x) {   // 판정 글자 그대로 (비슷해요 · 비교할 값 없음은 칩 없음)
  return JUDGE_CHIP[x.verdict] ? x.verdict : "";
}
async function loadJudge(id) {
  const sum = $("#rcJudgeSum");
  let j;
  try { j = await getJSON(`/api/price-judge?purchase_id=${id}`); }
  catch (e) { if (sum) sum.textContent = "평소 가격과 비교하지 못했어요"; return; }
  if (!sum?.isConnected) return;
  const rows = [...document.querySelectorAll(".rc-table tbody tr")];
  for (const x of j.lines) {
    const tr = rows.find((r) => r.dataset.jk === judgeKey(x) && !r.dataset.judged);
    const text = judgeChipText(x);
    if (!tr || !text) continue;
    tr.dataset.judged = "1";
    const why = x.why + (x.extra_paid ? `, ${won(x.extra_paid)} 과지출` : x.saved ? `, ${won(x.saved)} 절약` : "");
    // 칩 바로 옆에 같은 줄로 금액만 (빨강 = 더 낸 돈, 초록 = 아낀 돈 · '과지출 · 절약' 글자는 합계 줄에만)
    const money = x.extra_paid ? `<b class="up">${won(x.extra_paid)}</b>` : x.saved ? `<b class="down">${won(x.saved)}</b>` : "";
    tr.querySelector(".rc-chip").outerHTML = `<span class="demand-chip rc-chip ${JUDGE_CHIP[x.verdict] || ""}" title="${esc(why)}">${esc(text)}</span>`
      + (money ? `<span class="rc-why">${money}</span>` : "");   // 12/3: '더 싼 곳'(판매처 최저가 연결) 버튼은 뺌
  }
  const extra = j.summary?.extra_paid || 0, saved = j.summary?.saved || 0;
  sum.innerHTML = [extra ? `<b class="up">${won(extra)} 과지출</b>` : "",
                   saved ? `<b class="down">${won(saved)} 절약</b>` : ""].filter(Boolean).join(", ")
    // 비교한 재료가 하나도 없으면(모두 분석 제외 · 비교할 값 없음) '평소 값'이라고 하지 않음
    || ((j.lines || []).some((x) => x.verdict !== "비교할 값 없음") ? "모두 평소 값에 샀어요" : "평소 값과 비교할 재료가 없어요");
  praiseFrom(j);   // 예전 영수증을 열 때도 이득이면 칭찬 팝업
}

// 저장한 영수증 고치기: 왼쪽에 사진(있으면)을 띄워 두고 오른쪽 표에서 바로 고침
function editReceiptView(id, d) {
  $("#receiptModalBody").innerHTML = `<h3>영수증 고치기</h3>
    <p class="muted small">사진과 비교하면서 틀린 곳을 고쳐 주세요 (${d.source === "ocr" ? "영수증 읽기로 저장" : "기본 데이터"})</p>
    <div class="receipt-view rc-edit-view">${receiptPhoto(d)}<div id="rcModalEditor"></div></div>`;
  const data = {
    date: d.purchased_on, supplier: d.supplier, items_list: d.items_list,
    items: d.items.map((x) => ({ raw_name: x.raw_name, item_id: x.item_id, base_unit: x.unit, qty_base: x.qty_base, amount: x.amount })),
  };
  receiptEditor($("#rcModalEditor"), data, {
    thumb: false, badge: "고치고 저장하면 원가율을 다시 계산해요", saveLabel: "고친 내용 저장",
    onCancel: () => showReceiptView(id, d),
    onSave: async (v, go) => {
      go();
      const r = await sendJSON(`/api/receipt/${id}`, "PUT", v);
      closeReceipt();
      // 마이페이지 '나의 영수증'에서 고쳤으면 그 목록도 새로 (지울 때와 같게)
      if ($("#mypage")?.classList.contains("open") && $("#mypageTitle").textContent === "나의 영수증") renderMypage("receipts");
      $("#receiptResult").innerHTML = `<p class="ok">영수증을 고쳤어요 (${r.saved_items}줄). 아래 메뉴별 원가율이 새로 계산됐어요.</p>`;
      renderCosts(r, true);
      loadCosts(false);
      loadDemand();   // 영수증 양이 바뀌면 재고도 바뀜 → 재고 관리 칸 다시
      menusStale();
    },
  });
}
const closeReceipt = () => { $("#receiptModal").hidden = true; };
$("#receiptModalClose").onclick = closeReceipt;
$("#receiptModal").onclick = (e) => { if (e.target.id === "receiptModal") closeReceipt(); };

// ---------------------------------------------------------------
// 마이페이지: 로그인한 사장님 정보(/api/auth/me) · 나의 영수증 · 설정(알림 · 권한) · 계정
// ---------------------------------------------------------------
// 제목: "<가게 이름> 사장님의 가게" — 가게 이름만 굵게 (가게 이름이 없으면 "나의 가게" 그대로)
if (STORE_VIEW && readLogin()?.store) $("#storeName").innerHTML = `<b>${esc(readLogin().store)}</b> 사장님의 가게`;
// 휴대폰 번호는 가운데를 가려서 보여 줌 (01012345678 → 010-****-5678)
const maskPhone = (p) => (p && p.length >= 10 ? `${p.slice(0, 3)}-****-${p.slice(-4)}` : "");
// 마이페이지는 기억해 둔 정보로 바로 그리고 → 서버(/api/auth/me) 답이 오면 기억을 고치고 다시 그림 (빈 화면으로 기다리지 않게)
function cachedProfile() {
  const u = readLogin();
  return u?.profile || { name: u?.name, store_name: u?.store, provider: u?.provider, login_id: u?.provider === "kakao" ? null : u?.id };
}
async function freshProfile() {
  const u = readLogin();
  const me = await authCall("/api/auth/me", { method: "GET", token: u?.access_token });
  try { saveLogin({ ...u, profile: me, name: me.name, store: me.store_name }, !!localStorage.getItem(LOGIN_KEY)); } catch (e) {}
  return me;
}

function openMypage(view = "home") {
  if (!SIGNED_IN) return goLogin();   // 마이페이지는 로그인한 사장님만
  $("#mypage").classList.add("open");
  $("#mypage").setAttribute("aria-hidden", "false");
  $("#backdrop").hidden = false;
  return renderMypage(view);
}
function closeMypage() {
  $("#mypage").classList.remove("open");
  $("#mypage").setAttribute("aria-hidden", "true");
  $("#backdrop").hidden = true;
}

async function renderMypage(view) {
  const box = $("#mypageBody");
  $("#mypageBack").hidden = view === "home";
  const title = { home: "마이페이지", receipts: "나의 영수증", settings: "알림 설정", plan: "구독 관리", board: "시세보드 설정" }[view];
  if ($("#mypageTitle").textContent !== title) box.scrollTop = 0;   // 다른 화면으로 넘어가면 맨 위부터 (같은 화면을 다시 그릴 때는 그대로)
  $("#mypageTitle").textContent = title;
  if (view === "board") {   // 시세보드 설정: 분류마다 보고 싶은 재료만 고름 → 시세보드에 그것들만 보임
    if (!extra) { box.innerHTML = `<p class="muted">불러오는 중이에요</p>`; await loadExtra(); }
    bpDraft = boardPick();   // 고르는 동안은 임시로만 바꾸고 [저장]을 눌러야 반영
    box.innerHTML = boardSettings();
    return;
  }
  if (view === "plan") {   // 구독 관리: 요금 · 이용 기간 · 최근 결제
    if (!plan?.s) { box.innerHTML = `<p class="muted">불러오는 중이에요</p>`; await loadPlan(); }
    box.innerHTML = planManage();
    return;
  }
  if (view === "receipts") {
    box.innerHTML = `<p class="muted">불러오는 중이에요</p>`;
    try {
      const { receipts } = await getJSON("/api/receipts");
      box.innerHTML = receipts.length ? `<ul class="my-receipts">${receipts.map((p) => `<li><button data-rid="${p.id}">
        <b>${esc(supplierName(p.supplier))} (${mmdd(p.purchased_on)})</b>
        <span>${p.items}줄, ${won(p.total_amount)}${p.source === "ocr" ? " (영수증 읽기)" : " (기본 데이터)"}</span><i>›</i></button></li>`).join("")}</ul>`
        : `<p class="muted">아직 저장한 영수증이 없어요.</p>`;
    } catch (e) { box.innerHTML = `<p class="rc-warn">${esc(e.message)}</p>`; }
    return;
  }
  if (view === "settings") {
    // 설정: 알림 설정 · 권한 설정
    const prefs = alertPrefs();
    box.innerHTML = `
    <section class="my-card">
      <h4>알림 설정</h4>
      <p class="muted small">켜 둔 알림은 살피가 챗봇 창으로 보내 드려요.</p>
      <label class="toggle-row">
        <span><b>내 메뉴 재료만</b><small>${myItems
          ? `내 메뉴에 들어가는 재료${(n => n ? ` ${n}가지` : "")(overview.filter((r) => myItems.has(r.item)).length)}만 알려 드려요`
          : "메뉴를 불러오지 못해 모든 농산물을 알려 드려요"}</small></span>
        <input type="checkbox" class="switch" data-pref="mine" ${prefs.mine ? "checked" : ""}></label>
      ${ALERT_TYPES.map(([k, title, desc]) => `<label class="toggle-row">
        <span><b>${title}</b><small>${desc}</small></span>
        <input type="checkbox" class="switch" data-pref="${k}" ${prefs[k] ? "checked" : ""}></label>`).join("")}
    </section>
    <section class="my-card" id="appCard">
      <h4>${NATIVE_APP ? "앱 알림" : "웹페이지 알림"}</h4>
      <div id="appBody"><p class="muted small">확인하는 중이에요</p></div>
    </section>
    ${NATIVE_APP ? "" : `<section class="my-card" id="phoneCard">
      <h4>휴대폰 앱 알림</h4>
      <div id="phoneBody"><p class="muted small">확인하는 중이에요</p></div>
    </section>`}
    <section class="my-card" id="kakaoCard">
      <h4>카카오톡 시세 알림</h4>
      <p class="muted small">매일 아침 내 카카오톡 '나와의 채팅'으로 보내 드려요.</p>
      <ul class="my-bullets"><li>내 메뉴 재료의 다음 주 시세</li><li>원가율 40% 넘은 메뉴</li></ul>
      <div id="kakaoBody"><p class="muted small">확인하는 중이에요</p></div>
    </section>
    <section class="my-card" id="permCard">
      <h4>권한 설정</h4>
      <p class="muted small">영수증 찍기와 시세 알림에 필요한 권한이에요.</p>
      <div class="toggle-row"><span><b>카메라</b><small id="camState">확인하는 중</small></span><span id="camAct"></span></div>
      <div class="toggle-row"><span><b>브라우저 알림</b><small id="notiState">확인하는 중</small></span><span id="notiAct"></span></div>
    </section>`;
    showCameraPerm();
    showNotiPerm();
    showAppPush();
    showKakao();
    return;
  }
  const draw = (me, offline) => { if ($("#mypage").classList.contains("open") && $("#mypageTitle").textContent === "마이페이지") box.innerHTML = myHome(me, offline); };
  const cached = cachedProfile();
  prof = null; costEdit = false; costAdding = false; addSec = "fixed"; storeDraft = null; storeErr = ""; costFold = new Set(["fixed", "sale", "delivery"]);   // 처음 들어오면 비용 칸은 모두 접힌 채로
  draw(cached);
  freshProfile().then((me) => { if (JSON.stringify(me) !== JSON.stringify(cached)) draw(me); syncCosts(me); }).catch(() => draw(cached, true));
  loadReceiptMaterial();
  loadPlan();
}

// ---------------------------------------------------------------
// 마이페이지 구독 칸 (프로필 바로 아래): 무료 · 구독 중 (서버 /api/subscribe · 영수증 무료 기간 /api/receipt/trial)
// shortcut: 자동 결제가 없어 한 번 결제 = 30일, 끝나면 무료로 돌아감 → 다음 결제 · 구독 해지는 안 보여 줌. 토스 빌링(자동결제)을 붙이면 다시 넣기
// - 무료: 영수증 분석 남은 날 + [플러스 구독하기] (무료 기간 중에도 바로 구독 가능)
// - 구독 중: 끝나는 날 + [관리 ›] → 구독 관리 화면(요금 · 이용 기간 · 최근 결제)
// ---------------------------------------------------------------
let plan = null;   // { s: 구독 상태, t: 영수증 무료 기간 } — 마이페이지를 다시 그려도 바로 보이게 기억
async function loadPlan() {
  const token = readLogin()?.access_token;
  try {
    const [s, t] = await Promise.all([authCall("/api/subscribe", { method: "GET", token }),
      authCall("/api/receipt/trial", { method: "GET", token }).catch(() => null)]);
    plan = { s, t };
  } catch (e) { plan = { err: e.message }; }
  const el = $("#myPlan");
  if (el) el.innerHTML = planCard();
}
function planCard() {
  if (!plan) return `<p class="muted small">구독 정보를 불러오는 중이에요</p>`;
  if (plan.err) return `<p class="muted small">구독 정보를 불러오지 못했어요. ${esc(plan.err)}</p>`;
  const { s, t } = plan;
  if (s.paid) return `<span class="my-plan-ic" aria-hidden="true">✓</span>
    <div class="my-plan-on"><b>살피 플러스 ${s.cancel_at_end ? "해지 예정" : "구독 중"}</b>
      <em>${mmdd(s.until)}까지 ${s.cancel_at_end ? "쓸 수 있고, 그 뒤 무료로 바뀌어요" : "모든 기능을 쓸 수 있어요"}</em></div>
    <button class="my-plan-link manage" type="button" data-plan="manage">관리 ›</button>`;
  // 끝났으면 '무료 이용 중 (무료 기간 끝)'처럼 앞뒤가 어긋나지 않게 제목 자체를 바꿈
  if (t?.locked) return `<div><b>무료 체험이 끝났어요</b></div>
    <button class="my-plan-buy" type="button" data-plan="buy">플러스 구독하기</button>`;
  const left = !t ? "" : t.since ? `영수증 분석 ${t.left}일 남음` : "영수증 분석 한 달 무료";
  return `<div><b>무료 이용 중</b>${left ? `<small>${left}</small>` : ""}</div>
    <button class="my-plan-buy" type="button" data-plan="buy">플러스 구독하기</button>`;
}
// 구독 관리 화면 (구독 중일 때만 열림)
function planManage() {
  const s = plan?.s;
  if (!s?.paid) return `<p class="muted">지금 구독 중이 아니에요.</p>`;
  const pays = (s.payments || []).map((p) => `<li><span>${mmdd((p.approved_at || "").slice(0, 10))}</span>
    <span class="muted">${p.mode === "mock" ? "모의 결제" : esc(p.method || "카드")}</span><b>${won(p.amount)}</b></li>`).join("");
  const off = s.cancel_at_end;   // 해지 예약: 이용 기간 끝까지 쓰고 무료로 (서버 subscription.cancel)
  return `<section class="my-card">
      <h4>살피 플러스${off ? ` <span class="pm-tag">해지 예정</span>` : ""}</h4>
      <dl class="pm-rows">
        ${off ? "" : `<div><dt>요금</dt><dd>월 ${won(s.price)}</dd></div>`}
        <div><dt>이용 기간</dt><dd>${mmdd(s.until)}까지${off ? " (이후 무료)" : ""}</dd></div>
      </dl>
      ${off ? `<button class="pm-undo" type="button" data-plan="undo">해지 취소하기</button>` : ""}</section>
    ${pays ? `<section class="my-card"><h4>최근 결제</h4><ul class="pm-pays">${pays}</ul></section>` : ""}
    ${off ? "" : `<section class="my-card my-account"><button class="my-link" type="button" data-plan="cancel"><span>구독 해지</span><i>›</i></button></section>`}`;   // 로그아웃처럼 줄 버튼
}
// 해지 확인창 (결제창 틀을 빌려 씀): 환불 안 됨 한 줄 → [계속 쓸래요] · [해지할게요]
function planCancelAsk() {
  payShow(`<div class="pay-card pm-cancel">
      <h3>구독을 해지할까요?</h3>
      <p class="pm-notice"><b>환불은 되지 않고</b>, ${mmdd(plan.s.until)}까지 쓴 뒤 무료로 바뀌어요.</p>
      <p class="rc-warn" id="pmMsg" hidden></p>
      <button class="pay-btn pay-go" type="button" data-pay="keep">계속 쓸래요</button>
      <button class="pm-cancel-go" type="button" data-pay="cancel">해지할게요</button></div>`);
  const close = () => { $("#payModal").hidden = true; };
  $('#payBody [data-pay="keep"]').onclick = close;
  $('#payBody [data-pay="cancel"]').onclick = async (e) => {
    e.target.disabled = true;
    try { await planCancel(false); close(); }
    catch (err) { $("#pmMsg").textContent = err.message; $("#pmMsg").hidden = false; e.target.disabled = false; }
  };
}
// 해지 · 해지 취소 → 서버가 돌려준 새 구독 상태로 구독 관리 화면을 다시 그림
async function planCancel(undo) {
  plan.s = await authCall("/api/subscribe/cancel", { token: readLogin()?.access_token, body: { undo } });
  renderMypage("plan");
}
async function planClick(act) {
  if (act === "buy") return payIntro("mypage");
  if (act === "manage") return renderMypage("plan");
  if (act === "cancel") return planCancelAsk();
  if (act === "undo") return planCancel(true).catch((e) => oops(e, "해지 취소를 하지 못했어요"));
}

// 시세보드 설정 화면: 분류 4개 × 재료 칩 (눌러서 켜고 끈). 하나도 안 고르면 그 분류는 전부 보여 줌
const BOARD_GROUPS = ["야채", "과일", "수산물", "육류"];
const boardNames = (g) => (PRODUCE(g) ? overview.filter((r) => kindOf(r) === g && r.wholesale_kg && (r.history || []).length >= 8)
  : extraList().filter((r) => r.group === g && r.price)).map((r) => r.item);
let bpDraft = {};
function boardSettings() {
  const pick = bpDraft;
  return `<p class="muted small">자주 쓰는 재료만 골라 두면 첫 화면에서 바로 볼 수 있어요</p>
    ${myItems?.size ? `<button class="btn bp-mine" type="button" data-bp-mine>내 메뉴 재료로 채우기</button>` : ""}
    <section class="my-card bp-card">${BOARD_GROUPS.map((g) => { const names = boardNames(g), on = new Set(pick[g] || []);
      // 분류마다: 회색 머리 띠(이름 · 고른 수 · 전체 · 비우기) + 3칸 격자. 고른 재료는 연한 초록 칸에 굵게
      // 버튼 하나: 다 골랐으면 '전체 해제', 아니면 '전체 선택' (안 고른 것과 다 고른 것은 시세보드에 똑같이 전부 보여서 '비우기'는 뺌)
      const full = names.length && names.every((n) => on.has(n));
      return `<div class="bp-group"><div class="bp-head"><h4>${g} 재료 <small>${on.size}개 선택</small></h4>
        <button type="button" class="bp-all" ${full ? `data-bp-none="${g}">전체 해제` : `data-bp-all="${g}">전체 선택`}</button></div>
        <div class="bp-chips">${names.length ? names.map((n) => `<button type="button" class="bp-chip${on.has(n) ? " on" : ""}" aria-pressed="${on.has(n)}" data-bp="${esc(g)}|${esc(n)}">${esc(n)}</button>`).join("")
          : `<p class="muted small">시세를 불러오지 못했어요</p>`}</div></div>`; }).join("")}</section>
    <div class="bp-actions"><button class="btn" type="button" data-bp-cancel>취소</button>${bpSaveBtn()}</div>`;
}
// 저장 버튼이 지금 상태를 보여 줌: 바꾼 게 있으면 초록 [저장], 저장된 그대로면 회색 [저장 완료 ✓] (못 누름)
const bpNorm = (p) => JSON.stringify(Object.keys(p).filter((g) => p[g]?.length).sort().map((g) => [g, [...p[g]].sort()]));   // 순서 · 빈 분류 차이는 같은 것으로
const bpSaveBtn = () => (bpNorm(bpDraft) === bpNorm(boardPick())
  ? `<button class="btn primary bp-save" type="button" data-bp-save disabled>저장 완료 ✓</button>`
  : `<button class="btn primary bp-save" type="button" data-bp-save>저장</button>`);
function boardPickClick(e) {
  // [취소]: 고른 것 버리고 마이페이지로 · [저장]: 저장하고 시세보드를 새로 그림. 설정 화면에 그대로 두고 버튼은 [저장 완료 ✓]로 (12/2 마이페이지로 튕기던 것)
  if (e.target.closest("[data-bp-cancel]")) { renderMypage("home"); return true; }
  const save = e.target.closest("[data-bp-save]");
  if (save) {
    try { localStorage.setItem(BOARD_PICK_KEY, JSON.stringify(bpDraft)); } catch (err) { /* 저장 못 함 */ }
    // 시세보드 · 요약칩을 새로 그림 (수산물 · 육류 탭이 켜져 있으면 슬라이드만 다시)
    Promise.resolve(overview.length ? loadOverview() : null).then(() => { if (!PRODUCE(boardTab)) renderSlides(); });
    save.outerHTML = bpSaveBtn();
    return true;
  }
  const chip = e.target.closest("[data-bp]"), all = e.target.closest("[data-bp-all]"), none = e.target.closest("[data-bp-none]"), mine = e.target.closest("[data-bp-mine]");
  if (!chip && !all && !none && !mine) return false;
  const pick = bpDraft;
  if (chip) { const [g, n] = chip.dataset.bp.split("|"); const set = new Set(pick[g] || []); set.has(n) ? set.delete(n) : set.add(n); pick[g] = [...set]; }
  if (all) pick[all.dataset.bpAll] = boardNames(all.dataset.bpAll);
  if (none) pick[none.dataset.bpNone] = [];
  if (mine) BOARD_GROUPS.forEach((g) => { const m = boardNames(g).filter((n) => myItems.has(n)); if (m.length) pick[g] = m; });
  // 고르는 동안은 임시로만 바꿈 → 아래 [저장]을 눌러야 반영
  const focusKey = chip?.dataset.bp;
  $("#mypageBody").innerHTML = boardSettings();   // 다시 그려 칸 모양 · 고른 수 바꾸기
  if (focusKey) $(`#mypageBody [data-bp="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });   // 키보드로 고르던 칸에 그대로
  return true;
}

function myHome(me, offline) {
  // 이름 아래 한 줄: 이메일 → 아이디 → 카카오 로그인 순서로 있는 것
  const loginId = me.login_id || (me.provider !== "kakao" ? readLogin()?.id : null);
  const how = me.email || (loginId ? `아이디 ${loginId}` : me.provider === "kakao" ? "카카오 로그인" : "");
  costMe = me;
  return `
    <section class="my-card profile${prof ? " editing" : ""}" id="myProfile">${profileCard(me, how)}</section>
    ${me.kind === "market" ? "" : `<section class="my-card my-plan" id="myPlan">${planCard()}</section>`}   <!-- 살피 플러스(영수증 · 판매율 분석)는 음식점용 -->
    ${offline ? `<p class="muted small my-offline">서버에 연결하지 못해 기억해 둔 정보만 보여 드려요.</p>` : ""}
    <section class="my-card mc" id="myCost">${costCard()}</section>
    <section class="my-card my-settings">
      <h4>개인 설정</h4>
      <button class="my-link" type="button" data-view="settings"><span>알림 <small>받을 알림, 권한</small></span><i>›</i></button>
      <button class="my-link" type="button" data-view="board"><span>시세보드 재료 <small>첫 화면에 보일 재료</small></span><i>›</i></button>
      <div class="my-theme"><span>화면 밝기</span><div class="theme-seg" role="group" aria-label="화면 밝기">${[["light", "라이트"], ["dark", "다크"], ["system", "자동"]]
        .map(([k, n]) => `<button type="button" data-theme-pick="${k}" aria-pressed="${themePref() === k}"${k === "system" ? ' title="휴대폰이나 컴퓨터의 밝기 설정을 따라가요"' : ""}>${n}</button>`).join("")}</div></div>
    </section>
    <section class="my-card my-account">
      <button class="my-link" type="button" data-account="logout"><span>로그아웃</span><i>›</i></button>
      <button class="my-link danger" type="button" data-account="leave"><span>회원탈퇴</span><i>›</i></button>
    </section>`;
}

// ---------------------------------------------------------------
// 프로필 수정: 사장님 이름 · 사진 (아이디 · 카카오 로그인 모두 같음, 서버 /api/auth/profile)
// 사진은 화면에서 가운데를 정사각으로 잘라 512px JPEG 로 줄여 보냄
// ---------------------------------------------------------------
const OWNER_FACE = "/static/img/owner_face.png";
const CAMERA = `<svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>`;
let prof = null;   // 수정 중일 때만: { name, photo(새 사진 data URL), reset(원래 사진으로), saving, err }
const profHow = (me) => {
  const loginId = me.login_id || (me.provider !== "kakao" ? readLogin()?.id : null);
  return me.email || (loginId ? `아이디 ${loginId}` : me.provider === "kakao" ? "카카오 로그인" : "");
};
function profileCard(me, how = profHow(me)) {
  const face = (src) => `<img src="${esc(src || OWNER_FACE)}" alt="" referrerpolicy="no-referrer" onerror="this.src='${OWNER_FACE}'">`;
  if (!prof) return `${face(me.avatar)}
    <div class="pf-text"><b>${me.name ? `${esc(me.name)} 사장님` : "사장님"}</b>${how ? `<small>${esc(how)}</small>` : ""}</div>
    <button type="button" class="pf-edit" data-prof="edit" aria-label="이름과 사진 수정">${PEN}<span>수정</span></button>`;
  const shown = prof.photo || (prof.reset ? me.base_avatar : me.avatar);   // 되돌리기: 카카오 사진(없으면 기본 그림)
  return `<label class="pf-photo" title="사진 바꾸기">${face(shown)}<span class="pf-cam" aria-hidden="true">${CAMERA}</span>
      <input type="file" accept="image/jpeg,image/png,image/webp" data-prof-photo aria-label="사진 바꾸기" class="sr-only"></label>
    <div class="pf-form">
      <div class="pf-head"><label class="pf-label" for="pfName">이름</label>
        <div class="pf-btns"><button type="button" class="pf-cancel" data-prof="cancel">취소</button>
        <button type="button" class="pf-save" data-prof="save" ${prof.saving ? "disabled" : ""}>${prof.saving ? "저장하는 중" : "저장"}</button></div></div>
      <input type="text" id="pfName" class="pf-input" data-prof-name maxlength="20" value="${esc(prof.name)}" placeholder="이름" autocomplete="name">
      ${me.custom_photo && !prof.reset && !prof.photo ? `<button type="button" class="pf-reset" data-prof="reset">${me.provider === "kakao" ? "카카오 사진으로 되돌리기" : "기본 사진으로 되돌리기"}</button>` : ""}
      ${prof.err ? `<p class="pf-err">${esc(prof.err)}</p>` : ""}
    </div>`;
}
const drawProfile = (focus) => {
  const box = $("#myProfile");
  if (!box || !costMe) return;
  box.classList.toggle("editing", !!prof);
  box.innerHTML = profileCard(costMe);
  if (focus) box.querySelector(focus)?.focus();
};
// 사진 → 가운데 정사각 512px JPEG (data URL)
async function squarePhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error("사진을 열지 못했어요. 다른 사진으로 해 주세요.")); i.src = url; });
    const s = Math.min(img.naturalWidth, img.naturalHeight), out = Math.min(512, s);
    const c = Object.assign(document.createElement("canvas"), { width: out, height: out });
    c.getContext("2d").drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, out, out);
    return c.toDataURL("image/jpeg", 0.85);
  } finally { URL.revokeObjectURL(url); }
}
async function saveProfile() {
  if (prof.saving) return;
  if (!prof.name.trim()) { prof.err = "이름을 입력해 주세요."; return drawProfile("[data-prof-name]"); }
  prof.saving = true; prof.err = ""; drawProfile();
  try {
    const u = readLogin();
    const me = await authCall("/api/auth/profile", { method: "PATCH", token: u?.access_token,
      body: { name: prof.name.trim(), photo: prof.photo || "", reset_photo: !!prof.reset } });
    costMe = me; prof = null;
    try { saveLogin({ ...u, profile: me, name: me.name, store: me.store_name }, !!localStorage.getItem(LOGIN_KEY)); } catch (e) {}
    drawProfile();
  } catch (e) { prof.saving = false; prof.err = e.message; drawProfile(); }
}
function profClick(e) {
  const b = e.target.closest("[data-prof]");
  if (!b) return false;
  const act = b.dataset.prof;
  if (act === "edit") { prof = { name: costMe?.name || "", photo: null, reset: false, saving: false, err: "" }; drawProfile("[data-prof-name]"); }
  else if (act === "cancel") { prof = null; drawProfile(); }
  else if (act === "reset") { prof.reset = true; prof.photo = null; drawProfile(); }
  else if (act === "save") saveProfile();
  return true;
}
async function profPhoto(input) {
  const f = input.files?.[0];
  if (!f || !prof) return;
  try { prof.photo = await squarePhoto(f); prof.reset = false; prof.err = ""; }
  catch (err) { prof.err = err.message; }
  drawProfile();
}

// ---------------------------------------------------------------
// 내 정보 · 가게 비용: 고정 비용 · 판매 비용 · 배달 비용을 넣으면 "하루 얼마 팔아야 본전인지" 알려 줌
// 금액은 모두 '만 원' 단위로, 이 브라우저에 사장님별로 기억 + 계정에도 저장 (/api/store/costs)
// ---------------------------------------------------------------
const COST_KEY = () => { const u = readLogin(); return `salpi_costs_${u?.profile?.id || u?.id || "me"}`; };
const WEEK = ["월", "화", "수", "목", "금", "토", "일"];
const BIZ = ["한식", "중식", "일식", "양식", "분식", "치킨", "카페", "기타"];
const FIXED_BASE = [["rent", "임대료"], ["manage", "관리비"], ["staff", "인건비"], ["power", "전기료"], ["gas", "가스비"], ["water", "수도세"]];
// 비용 추가: 넣을 칸 → 그 칸에 맞는 추천 항목 (추가한 비용은 extra[{name, v, sec}] 에 칸 이름과 함께 기억, sec 없으면 고정 비용)
const ADD_SECS = [["fixed", "고정 비용"], ["sale", "판매 비용"], ["deliv", "배달"]];
const EXTRA_SUGGEST = {
  fixed: ["4대보험", "광고비", "세무 기장료", "대출 이자", "음식물 쓰레기"],
  sale: ["일회용품", "주방 소모품", "주류, 음료", "할인, 포인트"],
  deliv: ["배달앱 광고", "할인 쿠폰", "배달 대행 기본료"],
};
const extraSec = (x) => x.sec || "fixed";
let addSec = "fixed";   // 비용 추가하기에서 고른 칸
const DELIV = [["fee", "중개 수수료", ""], ["ride", "배달비", "사장님 부담"], ["pack", "포장 용기", ""]];
const COST_DEFAULT = { seats: null, closed: ["일"], sales: null, fixed: {}, extra: [], material: null, card: null, tax: "general", delivery: false, deliv: {} };
const PEN = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg>`;
let costEdit = false, costAdding = false, costMe = null, receiptMaterial = null;   // costEdit: '수정'을 눌러 모든 칸이 입력칸인지
let costFold = new Set();
// 가게 이름 · 구: 서버(계정)에 저장 → '수정' 동안 고친 값을 들고 있다가 '완료'에서 바뀐 것만 보냄
const DAEGU_GU = ["중구", "동구", "서구", "남구", "북구", "수성구", "달서구", "달성군", "군위군"];
let storeDraft = null, storeErr = "", storeSaving = false;
const storeChanged = () => storeDraft && costMe && (storeDraft.store.trim() !== (costMe.store_name || "") || storeDraft.district !== (costMe.district || "")
  || storeDraft.location.trim() !== (costMe.location || ""));
async function saveStore() {
  if (storeSaving) return;
  if (!storeDraft.store.trim()) { storeErr = "가게 이름을 입력해 주세요."; return drawCost(".mc-store"); }
  if (!storeDraft.district) { storeErr = "가게가 있는 구나 군을 골라 주세요."; return drawCost('[data-sf="district"]'); }
  storeSaving = true;
  const btn = $("#myCost [data-cdone]");
  if (btn) { btn.disabled = true; btn.textContent = "저장하는 중"; }
  try {
    const u = readLogin();
    const me = await authCall("/api/auth/me", { method: "PATCH", token: u?.access_token, body: { store: storeDraft.store.trim(), district: storeDraft.district,
      ...(costMe?.kind === "market" ? { location: storeDraft.location.trim() } : {}) } });
    costMe = me; storeErr = "";
    try { saveLogin({ ...u, profile: me, name: me.name, store: me.store_name }, !!localStorage.getItem(LOGIN_KEY)); } catch (e) {}
    if ($("#storeName")) $("#storeName").innerHTML = `<b>${esc(me.store_name)}</b> 사장님의 가게`;
    if (MARKET_VIEW) { $("#stallName").innerHTML = `<b>${esc(me.store_name)}</b> 나의 점포`; drawStallWhere(); }
    storeSaving = false;
    if (btn) btn.disabled = false;   // 꺼진 버튼은 click()이 무시되므로 다시 켠 뒤 누름
    $("#myCost [data-cdone]")?.click();   // 저장됐으니 원래 '완료' 그대로 이어서
  } catch (e) {
    storeSaving = false; storeErr = e.message;
    drawCost(".mc-store");
  }
}

function costs() {
  const c = { ...COST_DEFAULT, ...load(COST_KEY(), {}) };
  return { ...c, fixed: { ...c.fixed }, deliv: { ...c.deliv }, extra: [...c.extra], closed: [...c.closed] };
}
// 이 브라우저에 바로 기억하고 → 0.8초 동안 더 안 바뀌면 서버(계정)에도 저장 (다른 기기 · 앱에서도 같은 값)
let costPush = null;
// 서버에 아직 못 올린 비용이 있다는 표시 (저장이 실패해도 다음에 마이페이지를 열 때 서버의 예전 값으로 덮지 않게)
const COST_DIRTY_KEY = () => `${COST_KEY()}_unsaved`;
function saveCosts(c) {
  store(COST_KEY(), c);
  store(COST_DIRTY_KEY(), true);
  clearTimeout(costPush);
  costPush = setTimeout(() => pushCosts(c), 800);
}
async function pushCosts(c) {
  const u = readLogin();
  if (!u?.access_token) return;
  try {
    await authCall("/api/store/costs", { method: "PUT", token: u.access_token, body: { costs: c } });
    try { localStorage.removeItem(COST_DIRTY_KEY()); } catch (e) {}
  } catch (e) { /* 저장 실패해도 이 브라우저에는 남아 있음 → 다음에 마이페이지를 열 때 다시 보냄 */ }
}
// 서버(계정)에 저장된 비용 → 이 브라우저 기억을 바꿈. 서버에 아직 없으면(예전 사장님) 이 브라우저 값을 올려 둠
function syncCosts(me) {
  if (!me) return;
  if (me.costs) {
    if (costEdit) return;   // 고치는 중이면 덮어쓰지 않음
    if (load(COST_DIRTY_KEY(), false)) return pushCosts(costs());   // 지난번에 서버 저장이 실패한 값이 있으면 그걸 다시 올림 (서버 값으로 덮지 않음)
    // 서버는 칸 순서를 바꿔 돌려줌 → 순서를 맞춰 비교 (같으면 다시 그리지 않음)
    const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));
    if (canon({ ...COST_DEFAULT, ...load(COST_KEY(), {}) }) !== canon({ ...COST_DEFAULT, ...me.costs })) { store(COST_KEY(), me.costs); drawCost(); }
  } else if (load(COST_KEY(), null)) pushCosts(costs());
}
function setCost(path, raw) {
  const c = costs(), p = path.split(".");
  let o = c;
  for (const k of p.slice(0, -1)) o = o[k];
  o[p.at(-1)] = p.at(-1) === "name" ? raw : raw === "" ? null : Math.max(0, +raw);
  saveCosts(c);
}
// 만 원 → 보기 좋게 (100만 원 넘으면 소수점 없이, 1만 원 안 되면 원으로)
function man(v) {
  if (v == null || isNaN(v)) return "—";
  if (v > 0 && v < 1) return `${Math.round(v * 10000).toLocaleString("ko-KR")}원`;
  return `${(v >= 100 ? Math.round(v) : Math.round(v * 10) / 10).toLocaleString("ko-KR")}만 원`;
}

// 본전 계산: 넣은 비용을 모두 내고 남는 한 달 매출 S 를 거꾸로 구함 (매출은 묻지 않음)
//   S = 고정 + 재료비 + 배달 비용 + 카드 수수료(S) + 부가세(S)
//   카드 수수료 어림 = S × 1.2% (카드 결제 80% × 수수료 1.5%) — 직접 넣으면 그 금액
//   부가세 어림 = 일반 과세자 (S − 재료비) ÷ 11 · 간이 과세자 S × 1.5% (음식점 부가가치율 15% × 10%)
//   하루 본전 = S ÷ 한 달 영업일
function costCalc(c) {
  const n = (v) => +v || 0;
  const ex = (sec) => c.extra.filter((x) => extraSec(x) === sec).reduce((s, x) => s + n(x.v), 0);
  const fixed = FIXED_BASE.reduce((s, [k]) => s + n(c.fixed[k]), 0) + ex("fixed");
  const material = c.material == null ? n(receiptMaterial) : n(c.material);
  const saleEx = ex("sale");
  const deliv = c.delivery ? DELIV.reduce((s, [k]) => s + n(c.deliv[k]), 0) + ex("deliv") : 0;
  const cardRate = c.card == null ? 0.012 : 0;
  const base = fixed + material + saleEx + deliv + (c.card == null ? 0 : n(c.card));
  const S = !base ? 0 : c.tax === "simple" ? base / (1 - cardRate - 0.015) : (base - material / 11) / (1 - cardRate - 1 / 11);
  const card = c.card == null ? S * cardRate : n(c.card);
  const vat = c.tax === "simple" ? S * 0.015 : Math.max(0, S - material) / 11;
  const days = Math.round(30.4 * (7 - c.closed.length) / 7);
  return { fixed, material, card, vat, deliv, sale: material + saleEx + card + vat, days, monthly: S, be: days && S ? S / days : null };
}

function costBanner(k) {
  if (!k.days) return `<div class="mc-be loss"><b>쉬는 요일을 확인해 주세요</b><small>영업하는 날이 하루도 없어요</small></div>`;
  if (!k.be) return `<div class="mc-be empty"><b>비용을 넣어 주세요</b><small>하루에 얼마를 팔아야 본전인지 알려 드려요</small></div>`;
  return `<div class="mc-be"><b>하루 <em>${man(k.be)}</em> 넘게 팔면 본전이에요</b>
    <small>한 달 ${k.days}일 영업 기준</small></div>`;
}

// est: 안 넣었을 때 쓰는 어림값 · 자동값 — 칸에 검정 숫자로 채워 둠 (회색 안내 글자는 못 쓰는 칸처럼 보여서).
//   손대지 않으면 저장하지 않으므로(oninput 만 저장) 계속 어림값으로 계산되고, 지우면 다시 어림값
const numIn = (path, v, label, ph = "0", unit = "만 원", est = null) => `<span class="mc-in"><input type="number" inputmode="decimal" min="0" step="any"
  data-k="${path}" value="${v ?? est ?? ""}" placeholder="${esc(est ?? ph)}"${est != null ? ` data-est="1"` : ""} aria-label="${esc(label)}"><i>${unit}</i></span>`;
const estTag = (t, auto, on) => `<em class="mc-tag${auto ? " auto" : ""}" data-est-tag${on ? "" : " hidden"}>${t}</em>`;
// 보기 화면: 금액을 넣은 줄만 진하게, 안 넣은 줄은 흐리게 (off)
const mcRow = (label, value, tag = "", off = false) => `<div class="mc-row${off ? " off" : ""}"><span class="mc-label">${label}${tag}</span>${value}</div>`;
const mcVal = (v, pre = "") => (v ? `<span class="v">${pre}${man(v)}</span>` : `<span class="v none">—</span>`);
// 보기 화면: 금액이 있는 줄만 보여 줌 (안 넣은 줄은 아예 숨김)
const mcShow = (label, v, tag = "", pre = "") => (v ? mcRow(label, mcVal(v, pre), tag) : "");
const mcTag = (t, auto) => `<em class="mc-tag${auto ? " auto" : ""}">${t}</em>`;
const CHEV = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>`;
const PLUS = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>`;
const DELIV_LABEL = (label, sub) => `${label}${sub ? ` <small>(${sub})</small>` : ""}`;

// 칸에 보이는 줄(금액이 있는 줄)이 하나라도 있나 — 영수증 자동 재료비 · 어림값도 금액이 있으면 포함
function costFilled(c, key) {
  const k = costCalc(c);
  if (key === "fixed") return k.fixed > 0;
  if (key === "sale") return k.sale > 0;
  return c.delivery && (k.deliv > 0 || +c.deliv.sales > 0);
}

// 칸 하나 (제목 · 합계 · 접기 꺾쇠). 제목 줄 어디를 눌러도 접히고 펼쳐짐
// 넣은 금액이 없는 칸은 보기 화면에서 흐리게 (empty)
function mcSection(key, title, total, body, extra = "") {
  const open = !costFold.has(key);
  const empty = !costEdit && !costFilled(costs(), key);
  return `<div class="mc-sec${open ? "" : " folded"}${empty ? " empty" : ""}">
    <div class="mc-sec-head" data-fold="${key}">
      <h5>${title}</h5>${extra}
      ${total == null ? "" : `<span class="mc-total" data-total="${key}">${man(total)}</span>`}
      ${body ? `<button class="mc-chev" type="button" data-fold="${key}" aria-expanded="${open}" aria-label="${title} ${open ? "접기" : "펼치기"}">${CHEV}</button>` : ""}
    </div>
    ${body && open ? `<div class="mc-box">${body}</div>` : ""}
  </div>`;
}

function costCard() {
  const me = costMe || {}, c = costs(), k = costCalc(c), ed = costEdit;
  const place = ["대구", me.district, me.market, me.place].filter(Boolean).join(" ");   // market: 전통시장 상인만
  const biz = c.biz || me.business_type;   // 고친 업종은 이 기기에 기억 (가입할 때 업종이 기본)
  const none = (t) => `<span class="none">${t}</span>`;
  const mk = me.kind === "market";   // 전통시장 상인: 업종 · 좌석 · 비용(고정 · 판매 · 배달)은 음식점용이라 빼고 가게 정보만

  const info = `<dl class="mc-info">
      <dt>가게 이름</dt><dd>${ed && storeDraft
        ? `<input class="mc-name mc-store" type="text" data-sf="store" maxlength="40" value="${esc(storeDraft.store)}" placeholder="예: 서문골 손칼국수" aria-label="가게 이름">`
        : esc(me.store_name || "아직 없어요")}</dd>
      <dt>지역</dt><dd>${ed && storeDraft
        ? `<span class="mc-gu"><span>대구</span><select class="mc-name" data-sf="district" aria-label="구나 군">
            ${storeDraft.district ? "" : `<option value="">구, 군 선택</option>`}
            ${DAEGU_GU.map((g) => `<option${g === storeDraft.district ? " selected" : ""}>${g}</option>`).join("")}</select></span>`
        : esc(place)}</dd>
      ${me.kind === "market" ? `<dt>점포 위치</dt><dd>${ed && storeDraft
        ? `<input class="mc-name mc-where" type="text" data-sf="location" maxlength="40" value="${esc(storeDraft.location)}" placeholder="예: 2동 15호" aria-label="시장 안 점포 위치">`
        : me.location ? esc(me.location) : none("수정에서 넣어 주세요")}</dd>` : ""}
      ${ed && storeErr ? `<dd class="mc-err" role="alert">${esc(storeErr)}</dd>` : ""}
      ${mk ? "" : `<dt>업종</dt><dd>${ed
        ? `<div class="mc-pick">${BIZ.map((b) => `<button type="button" data-biz="${b}" aria-pressed="${b === biz}">${b}</button>`).join("")}</div>`
        : biz ? esc(biz) : none("수정에서 골라 주세요")}</dd>
      <dt>좌석</dt><dd>${ed ? numIn("seats", c.seats, "좌석 수", "0", "석") : c.seats ? `${c.seats}석` : none("수정에서 넣어 주세요")}</dd>`}
      <dt>쉬는 요일</dt><dd>${ed
        ? `<div class="mc-days">${WEEK.map((d) => `<button type="button" data-day="${d}" aria-pressed="${c.closed.includes(d)}">${d}</button>`).join("")}</div>`
        : c.closed.length ? WEEK.filter((d) => c.closed.includes(d)).map((d) => `${d}요일`).join(", ") : "없어요"}</dd>
      ${me.phone ? `<dt>휴대폰</dt><dd>${esc(maskPhone(me.phone))}</dd>` : ""}
    </dl>`;

  // 추가한 비용 줄 (칸별로). i 는 extra 전체에서의 순서
  const extraRows = (sec) => c.extra.map((x, i) => [x, i]).filter(([x]) => extraSec(x) === sec).map(([x, i]) => ed
    ? `<div class="mc-row"><span class="mc-label"><input class="mc-name" type="text" data-k="extra.${i}.name" value="${esc(x.name)}" placeholder="비용 이름" aria-label="비용 이름"></span>
        <span class="mc-row-end">${numIn(`extra.${i}.v`, x.v, x.name || "비용")}<button class="mc-del" type="button" data-xdel="${i}" aria-label="${esc(x.name || "비용")} 지우기">×</button></span></div>`
    : mcShow(esc(x.name || "기타"), x.v)).join("");

  // 고정 비용
  const fixedRows = (ed
    ? FIXED_BASE.map(([key, label]) => mcRow(label, numIn(`fixed.${key}`, c.fixed[key], label))).join("")
    : FIXED_BASE.map(([key, label]) => mcShow(label, c.fixed[key])).join("")) + extraRows("fixed");

  // 판매 비용 (부가세 줄 안에 작은 일반 · 간이 전환)
  const matAuto = c.material == null && receiptMaterial != null;
  const taxSeg = `<span class="mc-seg" role="group" aria-label="과세 유형">
      <button type="button" data-tax="general" aria-pressed="${c.tax !== "simple"}">일반</button><button type="button" data-tax="simple" aria-pressed="${c.tax === "simple"}">간이</button></span>`;
  const saleRows = (ed
    ? mcRow("재료비", numIn("material", c.material, "재료비", "0", "만 원", receiptMaterial != null ? Math.round(receiptMaterial) : null),
        receiptMaterial != null ? estTag("자동", true, c.material == null) : "")
      + mcRow("카드 수수료", numIn("card", c.card, "카드 수수료", "0", "만 원", k.card ? Math.round(k.card) : null),
        k.card ? estTag("어림값", false, c.card == null) : "")
    : mcShow("재료비", k.material, matAuto ? mcTag("자동", true) : "")
      + mcShow("카드 수수료", k.card, c.card == null ? mcTag("어림값") : ""))
    + (ed || k.vat ? mcRow("부가세", mcVal(k.vat, "약 "), taxSeg) : "") + extraRows("sale");

  // 배달
  const delivRows = c.delivery ? (ed
    ? mcRow("배달 매출", numIn("deliv.sales", c.deliv.sales, "배달 매출")) + DELIV.map(([key, label, sub]) => mcRow(DELIV_LABEL(label, sub), numIn(`deliv.${key}`, c.deliv[key], label))).join("")
    : mcShow("배달 매출", c.deliv.sales) + DELIV.map(([key, label, sub]) => mcShow(DELIV_LABEL(label, sub), c.deliv[key])).join("")) + extraRows("deliv") : "";
  const delivSwitch = `<span class="mc-switch${c.delivery ? " on" : ""}" role="group" aria-label="배달 여부">
    <button type="button" data-deliv="0" aria-pressed="${!c.delivery}">안 해요</button><button type="button" data-deliv="1" aria-pressed="${c.delivery}">해요</button></span>`;

  // 비용 추가하기: [고정 비용 | 판매 비용 | 배달] 중 넣을 칸 → 그 칸 추천 항목 + 직접 입력
  const added = new Set(c.extra.filter((x) => extraSec(x) === addSec).map((x) => x.name));
  const chips = EXTRA_SUGGEST[addSec].filter((n) => !added.has(n));
  const addBox = `<div class="mc-addbox">
      <div class="mc-addto"><span>어디에 넣을까요?</span>
        <span class="mc-seg" role="group" aria-label="비용을 넣을 칸">${ADD_SECS.map(([key, label]) =>
          `<button type="button" data-addsec="${key}" aria-pressed="${key === addSec}">${label}</button>`).join("")}</span></div>
      <div class="mc-chips">${chips.map((n) => `<button type="button" data-xadd="${esc(n)}">${esc(n)}</button>`).join("")}<button type="button" data-xadd="">직접 입력</button></div>    </div>`;

  return `
    <div class="mc-head"><h4>내 정보</h4>
      ${ed ? "" : `<button class="mc-edit" type="button" data-cedit>${PEN}<span>수정</span></button>`}</div>
    ${info}
    ${mk ? (ed ? `<button class="mc-done wide" type="button" data-cdone>완료</button>` : "") : `${costBanner(k)}
    ${mcSection("fixed", "고정 비용", k.fixed, fixedRows)}
    ${mcSection("sale", "판매 비용", k.sale, saleRows)}
    ${mcSection("delivery", "배달", c.delivery ? k.deliv : null, delivRows, delivSwitch)}
    <button class="mc-add" type="button" data-cadd aria-expanded="${costAdding}">${PLUS}<span>비용 추가하기</span></button>
    ${costAdding ? addBox : ""}
    ${ed ? `<button class="mc-done wide" type="button" data-cdone>완료</button>` : ""}`}`;
}

function drawCost(focusSel) {
  const el = $("#myCost");
  if (!el) return;
  el.innerHTML = costCard();
  const f = focusSel && el.querySelector(focusSel);
  if (f) f.focus();
}

// 재료비 자동: 최근 30일 영수증 합계 (원 → 만 원)
async function loadReceiptMaterial() {
  try {
    const { receipts } = await getJSON("/api/receipts");
    const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
    const recent = receipts.filter((p) => p.purchased_on >= since);
    receiptMaterial = recent.length ? recent.reduce((s, p) => s + (+p.total_amount || 0), 0) / 10000 : null;
  } catch (e) { receiptMaterial = null; }
  if (!costEdit) drawCost();
}

function costClick(e) {
  const t = e.target.closest("[data-cedit],[data-cdone],[data-day],[data-biz],[data-tax],[data-deliv],[data-cadd],[data-addsec],[data-xadd],[data-xdel],[data-fold]");
  if (!t || !t.closest("#myCost")) return false;
  const c = costs(), d = t.dataset;
  let focus;
  if ("cedit" in d) {
    costEdit = true; costFold.clear(); focus = costMe?.kind === "market" ? '[data-sf="location"]' : '[data-k="seats"]';
    storeDraft = { store: costMe?.store_name || "", district: costMe?.district || "", location: costMe?.location || "" }; storeErr = "";
  }
  else if ("cdone" in d) {
    if (storeChanged()) { saveStore(); return true; }   // 가게 이름 · 구가 바뀌었으면 서버에 먼저 저장
    costEdit = false; storeDraft = null; storeErr = "";
    c.extra = c.extra.filter((x) => x.name || x.v);   // 이름 · 금액 둘 다 빈 줄은 정리
    for (const key of ["fixed", "sale", "delivery"]) costFilled(c, key) ? costFold.delete(key) : costFold.add(key);   // 넣은 게 없는 칸은 접어 둠
    focus = "[data-cedit]";
  }
  else if (d.fold) { costFold.has(d.fold) ? costFold.delete(d.fold) : costFold.add(d.fold); focus = `.mc-chev[data-fold="${d.fold}"]`; }
  else if (d.biz) { c.biz = d.biz; focus = `[data-biz="${d.biz}"]`; }
  else if (d.day) { c.closed = c.closed.includes(d.day) ? c.closed.filter((x) => x !== d.day) : [...c.closed, d.day]; focus = `[data-day="${d.day}"]`; }
  else if (d.tax) { c.tax = d.tax; focus = `[data-tax="${d.tax}"]`; }
  else if (d.deliv) {
    c.delivery = d.deliv === "1";
    costFold.delete("delivery");
    if (c.delivery && !Object.values(c.deliv).some(Boolean)) { costEdit = true; focus = '[data-k="deliv.sales"]'; }   // 처음 켜면 바로 입력
    else focus = `[data-deliv="${d.deliv}"]`;
  }
  else if ("cadd" in d) { costAdding = !costAdding; focus = "[data-cadd]"; }
  else if (d.addsec) { addSec = d.addsec; focus = `[data-addsec="${d.addsec}"]`; }
  else if (d.xadd != null) {
    c.extra.push({ name: d.xadd, v: null, sec: addSec });
    if (addSec === "deliv") c.delivery = true;   // 배달 칸에 넣으면 배달을 켬
    costEdit = true; costAdding = false; costFold.delete({ fixed: "fixed", sale: "sale", deliv: "delivery" }[addSec]);
    const i = c.extra.length - 1;
    focus = d.xadd ? `[data-k="extra.${i}.v"]` : `[data-k="extra.${i}.name"]`;
  }
  else if (d.xdel) c.extra.splice(+d.xdel, 1);
  saveCosts(c);
  drawCost(focus);
  return true;
}

// ---------------------------------------------------------------
// 설치형 앱 (PWA): 백그라운드 작업 등록 · "앱 설치" 버튼 · 앱 알림 켜기
// ---------------------------------------------------------------
let installPrompt = null;
const IS_APP = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;   // 홈 화면 앱으로 열었나
const IS_IOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
if ("serviceWorker" in navigator) addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installPrompt = e; if ($("#appBody")) showAppPush(); });
addEventListener("appinstalled", () => { installPrompt = null; if ($("#appBody")) showAppPush(); });

const b64ToBytes = (s) => {
  const raw = atob((s + "=".repeat((4 - (s.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};
async function mySub() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return null;
  const reg = await navigator.serviceWorker.getRegistration("/");
  return reg ? reg.pushManager.getSubscription() : null;
}

// 안드로이드 앱(Capacitor)은 웹 푸시 대신 Firebase(FCM) 알림 — 앱이 이 웹사이트를 그대로 띄우므로 여기서 연결함
const NATIVE_APP = !!window.Capacitor?.isNativePlatform?.();
const FCM_KEY = "salpi_fcm_token";   // 이 기기가 서버에 맡긴 알림 표
let fcmWait = null;   // register() 뒤 'registration' 이벤트로 오는 표를 기다리는 중
const nativePush = () => {
  const C = window.Capacitor;
  if (C.Plugins?.PushNotifications) return C.Plugins.PushNotifications;
  return new Proxy({}, { get: (_t, m) => m === "addListener"
    ? (ev, cb) => { C.nativeCallback("PushNotifications", "addListener", { eventName: ev }, cb); return Promise.resolve({ remove() {} }); }
    : (o) => C.nativePromise("PushNotifications", m, o || {}) });
};
if (NATIVE_APP) {
  const P = nativePush();
  P.addListener("registration", ({ value }) => {
    if (fcmWait) { fcmWait.res(value); fcmWait = null; return; }
    const t = readLogin()?.access_token, old = localStorage.getItem(FCM_KEY);
    if (value && old && value !== old && t) authCall("/api/push/fcm/subscribe", { token: t, body: { token: value } }).then(() => localStorage.setItem(FCM_KEY, value)).catch(() => {});
  });
  P.addListener("registrationError", (e) => { fcmWait?.rej(new Error(`휴대폰이 알림 표를 주지 않았어요 (${e?.error || "알 수 없음"})`)); fcmWait = null; });
  P.addListener("pushNotificationActionPerformed", ({ notification }) => location.assign(/store/.test(notification?.data?.url || "") ? "/?page=store" : "/"));
  if (localStorage.getItem(FCM_KEY)) P.checkPermissions().then((r) => r.receive === "granted" && P.register()).catch(() => {});
}

async function showNativePush(box, token) {
  const P = nativePush();
  let st, perm;
  try { [st, perm] = await Promise.all([authCall("/api/push/status", { method: "GET", token }), P.checkPermissions()]); }
  catch (e) { box.innerHTML = `<p class="muted small">${esc(e.message)}</p>`; return; }
  const on = perm.receive === "granted" && !!localStorage.getItem(FCM_KEY) && st.fcm_devices > 0;
  box.innerHTML = on ? `
    <div class="toggle-row"><span><b>앱 알림 켜짐</b><small>${st.last_sent ? `마지막 알림 ${esc(st.last_sent.replace("T", " "))}` : "매일 아침 시세 알림이 이 기기로 와요"}${st.devices > 1 ? ` · 기기 ${st.devices}대` : ""}</small></span>
      <input type="checkbox" class="switch" id="pushOff" checked aria-label="앱 알림 끄기"></div>
    <div class="toggle-row"><span><b>지금 보내 보기</b><small id="pushMsg">이 계정의 기기로 지금 알림을 보내요</small></span>
      <button class="btn" id="pushTest" type="button">보내기</button></div>`
    : perm.receive === "denied"
      ? `<p class="rc-warn">알림이 막혀 있어요. 휴대폰 설정 → 앱 → 살피 → 알림을 허용해 주세요.</p>`
      : `<div class="toggle-row"><span><b>앱 알림</b><small>매일 아침 시세 알림을 휴대폰 알림으로 받아요.</small></span>
          <input type="checkbox" class="switch" id="pushOn" aria-label="앱 알림 켜기" ${st.fcm_ready ? "" : "disabled"}></div>`;
  if ($("#pushOn")) $("#pushOn").onclick = async () => {
    try {
      let r = perm.receive;
      if (r !== "granted") r = (await P.requestPermissions()).receive;
      if (r !== "granted") return showAppPush();
      await P.createChannel({ id: "salpi_alerts", name: "시세 알림", description: "매일 아침 내 메뉴 재료 시세 · 원가율", importance: 4, visibility: 1 }).catch(() => {});
      const tok = await new Promise((res, rej) => {
        const t = setTimeout(() => { fcmWait = null; rej(new Error("휴대폰이 알림 표를 주지 않았어요. 잠시 뒤 다시 켜 주세요")); }, 20000);
        fcmWait = { res: (v) => { clearTimeout(t); res(v); }, rej: (e) => { clearTimeout(t); rej(e); } };
        P.register().catch((e) => fcmWait?.rej(e));
      });
      await authCall("/api/push/fcm/subscribe", { token, body: { token: tok } });
      localStorage.setItem(FCM_KEY, tok);
      showAppPush();
    } catch (e) { box.insertAdjacentHTML("beforeend", `<p class="rc-warn">앱 알림을 켜지 못했어요: ${esc(e.message)}</p>`); }
  };
  if ($("#pushOff")) $("#pushOff").onclick = async () => {
    try { await authCall("/api/push/fcm/unsubscribe", { token, body: { token: localStorage.getItem(FCM_KEY) } }); } catch (e) { /* 이미 꺼짐 */ }
    await P.unregister().catch(() => {});
    localStorage.removeItem(FCM_KEY);
    showAppPush();
  };
  if ($("#pushTest")) $("#pushTest").onclick = async () => {
    const msg = $("#pushMsg");
    msg.textContent = "보내는 중이에요";
    try { const r = await authCall("/api/push/test", { token }); msg.textContent = `보냈어요 (기기 ${r.sent}대). 휴대폰 알림을 확인해 주세요`; }
    catch (e) { msg.textContent = e.message; }
  };
}

// 마이페이지 › 설정 › "살피 앱 · 알림"
async function showAppPush() {
  const box = $("#appBody"), token = readLogin()?.access_token;
  if (!box) return;
  if (NATIVE_APP) return showNativePush(box, token);
  // 12/3: '앱 설치'는 휴대폰 앱으로만 알아들어서 '바로가기 만들기'로 (바탕화면 · 홈 화면에 살피 아이콘)
  const install = IS_APP ? `<div class="toggle-row"><span><b>바로가기</b><small>바탕화면 · 홈 화면 바로가기로 쓰고 있어요</small></span><span class="perm-on">만들어짐</span></div>`
    : installPrompt ? `<div class="toggle-row"><span><b>바로가기 만들기</b><small>바탕화면 · 홈 화면에 살피 아이콘을 만들어요</small></span>
        <button class="btn primary" id="appInstall" type="button">만들기</button></div>`
    : IS_IOS ? `<div class="toggle-row"><span><b>바로가기 만들기 (아이폰)</b><small>Safari 아래 공유 버튼 → "홈 화면에 추가" → 그 아이콘으로 열어서 알림을 켜 주세요</small></span></div>`
    : `<div class="toggle-row"><span><b>바로가기 만들기</b><small>크롬 메뉴(⋮) → "앱 설치" 또는 "홈 화면에 추가"를 누르면 살피 아이콘이 생겨요</small></span></div>`;
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    box.innerHTML = install + `<p class="muted small">${IS_IOS && !IS_APP ? "아이폰은 홈 화면에 추가한 살피 앱에서만 알림을 켤 수 있어요." : "이 브라우저는 앱 알림을 쓸 수 없어요."}</p>`;
    return;
  }
  let st;
  try { st = await authCall("/api/push/status", { method: "GET", token }); }
  catch (e) { box.innerHTML = install + `<p class="muted small">${esc(e.message)}</p>`; return; }
  const sub = await mySub().catch(() => null);
  const on = !!sub && Notification.permission === "granted";
  // 12/3 브라우저 알림 · 휴대폰 앱 알림을 따로: 이 카드는 이 브라우저만 (허용 · 매일 아침 받기 · 바로 띄워 보기)
  const perm = Notification.permission;
  box.innerHTML = install + `
    <div class="toggle-row"><span><b>알림 허용</b><small>${perm === "granted" ? "허용됨" : perm === "denied" ? "막혀 있어요. 주소창 왼쪽 자물쇠 → 알림 → 허용으로 바꿔 주세요" : "아직 허용하지 않았어요"}</small></span>
      ${perm === "default" ? `<button class="btn primary" id="webAllow" type="button">허용하기</button>` : perm === "granted" ? `<span class="perm-on">허용됨</span>` : ""}</div>
    <div class="toggle-row"><span><b>매일 아침 받기</b><small>${on ? (st.last_sent ? `켜짐 · 마지막 알림 ${esc(st.last_sent.replace("T", " "))}` : "켜짐 · 매일 아침 시세 알림이 웹페이지 알림으로 와요") : "매일 아침 시세 알림을 웹페이지 알림으로 받아요"}</small></span>
      ${on ? `<input type="checkbox" class="switch" id="pushOff" checked aria-label="매일 아침 받기 끄기">` : `<input type="checkbox" class="switch" id="pushOn" aria-label="매일 아침 받기 켜기" ${st.ready && perm !== "denied" ? "" : "disabled"}>`}</div>
    <div class="toggle-row"><span><b>웹페이지로 보내 보기</b><small id="webMsg">오늘 시세 알림을 웹페이지 알림으로 바로 띄워요</small></span>
      <button class="btn" id="webTest" type="button" ${perm === "denied" ? "disabled" : ""}>보내기</button></div>`;
  // 휴대폰 앱 알림 카드: 알림을 켠 휴대폰 수 · 휴대폰으로만 보내 보기 (켜기는 휴대폰 살피 앱에서)
  const phone = $("#phoneBody");
  if (phone) phone.innerHTML = `<div class="toggle-row"><span><b>휴대폰 살피 앱</b><small>${st.fcm_devices ? `알림을 켠 휴대폰 ${st.fcm_devices}대` : "휴대폰 살피 앱 › 마이페이지 › 알림 › 앱 알림 켜기를 먼저 눌러 주세요"}</small></span></div>
    <div class="toggle-row"><span><b>휴대폰으로 보내 보기</b><small id="appMsg">오늘 시세 알림을 휴대폰 앱으로 보내요</small></span>
      <button class="btn" id="appTest" type="button" ${st.fcm_devices ? "" : "disabled"}>보내기</button></div>`;
  if ($("#appInstall")) $("#appInstall").onclick = async () => { installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; showAppPush(); };
  if ($("#webAllow")) $("#webAllow").onclick = async () => { await Notification.requestPermission(); showAppPush(); };
  if ($("#pushOn")) $("#pushOn").onclick = async () => {
    try {
      if ((await Notification.requestPermission()) !== "granted") return showAppPush();
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(st.public_key) });
      await authCall("/api/push/subscribe", { token, body: s.toJSON() });
      showAppPush();
    } catch (e) { box.insertAdjacentHTML("beforeend", `<p class="rc-warn">알림을 켜지 못했어요: ${esc(e.message)}</p>`); }
  };
  if ($("#pushOff")) $("#pushOff").onclick = async () => {
    try { await authCall("/api/push/unsubscribe", { token, body: { endpoint: sub.endpoint } }); await sub.unsubscribe(); } catch (e) {}
    showAppPush();
  };
  // 이 브라우저로 보내 보기: 서버에서 오늘 알림 내용만 받아 이 브라우저에 바로 띄움 (다른 기기로는 안 감)
  if ($("#webTest")) $("#webTest").onclick = async () => {
    const msg = $("#webMsg");
    msg.textContent = "띄우는 중이에요";
    try {
      if (Notification.permission === "default") await Notification.requestPermission();
      if (Notification.permission !== "granted") { msg.textContent = "알림이 막혀 있어요. 주소창 왼쪽 자물쇠 → 알림 → 허용으로 바꿔 주세요"; return showAppPush(); }
      const r = await authCall("/api/push/test?to=web", { token });
      const opt = { body: r.body, icon: "/static/img/icon-192.png", badge: "/static/img/badge-96.png", tag: `salpi-test-${Date.now()}`, data: { url: r.url } };
      const reg = (await navigator.serviceWorker.getRegistration()) || (await navigator.serviceWorker.register("/sw.js"));
      await navigator.serviceWorker.ready;
      await reg.showNotification(r.title, opt);
      msg.textContent = "띄웠어요. 화면 오른쪽 아래(Windows 알림)를 확인해 주세요";
    } catch (e) { msg.textContent = `띄우지 못했어요: ${e.message}`; }
  };
  if ($("#appTest")) $("#appTest").onclick = async () => {
    const msg = $("#appMsg");
    msg.textContent = "보내는 중이에요";
    try { const r = await authCall("/api/push/test?to=app", { token }); msg.textContent = `휴대폰 ${r.sent}대로 보냈어요. 휴대폰 알림을 확인해 주세요`; }
    catch (e) { msg.textContent = e.message; }
  };
}

// 카카오톡 시세 알림: 카카오 로그인 + '카카오톡 메시지 전송' 동의가 있으면 켜기 · 끄기 · 지금 보내 보기
async function showKakao() {
  const box = $("#kakaoBody"), token = readLogin()?.access_token;
  if (!box) return;
  let st;
  try { st = await authCall("/api/kakao/status", { method: "GET", token }); }
  catch (e) { box.innerHTML = `<p class="muted small">${esc(e.message)}</p>`; return; }
  // 카카오에서 돌아온 결과 (/api/kakao/callback → ?kakao=ok · kakao_err=이유) — 한 번만 보여 줌
  let done = "", err = "";
  try { done = sessionStorage.getItem("salpi_kakao_ok") || ""; err = sessionStorage.getItem("salpi_kakao_err") || "";
        sessionStorage.removeItem("salpi_kakao_ok"); sessionStorage.removeItem("salpi_kakao_err"); } catch (e) {}
  if (!st.connected) {
    // 아이디로 가입한 사장님도 됨: 살피 로그인은 그대로, 카카오톡 권한만 붙임
    box.innerHTML = `<div class="toggle-row"><span><b>아직 연결 전</b><small>카카오톡 연결 후 동의하면 받아요.</small></span>
      <button class="btn primary" id="kakaoLink" type="button" ${st.ready ? "" : "disabled"}>카카오톡 연결</button></div>
      ${err ? `<p class="rc-warn">연결하지 못했어요: ${esc(err)}</p>` : ""}`;
    $("#kakaoLink").onclick = async () => {
      try { location.assign((await authCall("/api/kakao/link", { token })).url); }
      catch (e) { box.insertAdjacentHTML("beforeend", `<p class="rc-warn">${esc(e.message)}</p>`); }
    };
    return;
  }
  box.innerHTML = `${done ? `<p class="ok">카카오톡과 연결했어요. '지금 보내 보기'로 확인해 보세요</p>` : ""}
    <label class="toggle-row"><span><b>매일 아침 받기</b><small>${st.last_sent ? `마지막으로 보낸 때 ${esc(st.last_sent.replace("T", " "))}` : "아직 보낸 적 없어요"}${st.last_error ? ` (지난번 실패: ${esc(st.last_error)})` : ""}</small></span>
      <input type="checkbox" class="switch" id="kakaoOn" ${st.on ? "checked" : ""}></label>
    <div class="toggle-row"><span><b>지금 보내 보기</b><small id="kakaoTestMsg">내 카톡으로 지금 시세 알림을 보내요</small></span>
      <button class="btn" id="kakaoTest" type="button" ${st.ready ? "" : "disabled"}>보내기</button></div>
    <div class="toggle-row"><span><b>연결 끊기</b><small>카카오톡 알림을 그만 받고 저장한 카카오 권한을 지워요</small></span>
      <button class="btn" id="kakaoUnlink" type="button">끊기</button></div>`;
  $("#kakaoOn").onchange = async (e) => {
    box.querySelector(".kakao-err")?.remove();
    try { await authCall("/api/kakao/on", { token, body: { on: e.target.checked } }); }
    catch (err) {
      e.target.checked = !e.target.checked;
      box.insertAdjacentHTML("beforeend", `<p class="rc-warn kakao-err">${e.target.checked ? "알림을 끄지" : "알림을 켜지"} 못했어요. ${esc(err.message)}</p>`);
    }
  };
  $("#kakaoTest").onclick = async () => {
    const msg = $("#kakaoTestMsg");
    msg.textContent = "보내는 중이에요";
    try { await authCall("/api/kakao/test", { token }); await showKakao(); $("#kakaoTestMsg").textContent = "보냈어요. 카카오톡 '나와의 채팅'을 확인해 주세요 (카톡 정책상 알림은 울리지 않아요)"; }
    catch (e) { msg.textContent = e.message; }
  };
  $("#kakaoUnlink").onclick = async () => {
    try { await authCall("/api/kakao/unlink", { token }); showKakao(); } catch (e) { $("#kakaoTestMsg").textContent = e.message; }
  };
}

// 브라우저 알림 권한: 허용하면 새 시세 알림을 화면 밖(작업 표시줄 · 휴대폰 알림)으로도 띄움
function showNotiPerm() {
  if (!$("#notiState")) return;
  const state = "Notification" in window ? Notification.permission : "none";   // granted · denied · default
  $("#notiState").textContent = { granted: "허용됨 (새 시세 알림을 바로 띄워 드려요)", denied: "꺼져 있어요 (주소창 왼쪽 자물쇠에서 켜 주세요)",
    default: "아직 허용하지 않았어요", none: "이 브라우저는 알림을 쓸 수 없어요" }[state];
  $("#notiAct").innerHTML = state === "granted" ? `<span class="perm-on">허용됨</span>`
    : state === "default" ? `<button class="btn primary" id="notiAllow" type="button">허용하기</button>` : "";
  const b = $("#notiAllow");
  if (b) b.onclick = async () => { await Notification.requestPermission(); showNotiPerm(); notifyAlerts(); };
}

// 카메라 권한 상태: 허용됨 · 꺼짐 · 아직 안 물어봄 (브라우저가 알려 주지 않으면 '허용하기'로 직접 물어봄)
async function cameraPerm() {
  try { return (await navigator.permissions.query({ name: "camera" })).state; } catch (e) { return "prompt"; }
}
async function showCameraPerm() {
  const state = navigator.mediaDevices?.getUserMedia ? await cameraPerm() : "none";
  if (!$("#camState")) return;
  $("#camState").textContent = { granted: "허용됨 (영수증을 바로 찍을 수 있어요)", denied: "꺼져 있어요 (아래 방법으로 켜 주세요)",
    prompt: "아직 허용하지 않았어요", none: "이 브라우저는 카메라를 쓸 수 없어요" }[state];
  $("#camAct").innerHTML = state === "granted" ? `<span class="perm-on">허용됨</span>`
    : state === "prompt" ? `<button class="btn primary" id="camAllow" type="button">허용하기</button>` : "";
  $("#permCard .cam-guide")?.remove();
  if (state === "denied") $("#permCard").insertAdjacentHTML("beforeend", CAM_GUIDE);
  const b = $("#camAllow");
  if (b) b.onclick = async () => {
    try { (await askCamera()).getTracks().forEach((t) => t.stop()); }
    catch (e) {   // 아무 반응 없이 끝나지 않게: 왜 못 켰는지 바로 보여 줌
      await showCameraPerm();
      if ($("#camState")) $("#camState").textContent = "카메라를 켜지 못했어요. 휴대폰 설정 › 애플리케이션 › 살피 › 권한에서 카메라를 허용해 주세요";
      return;
    }
    showCameraPerm();
  };
}

$("#meBtn").onclick = () => openMypage();
$("#mypageClose").onclick = closeMypage;
$("#mypageBack").onclick = () => renderMypage("home");
$("#backdrop").onclick = closeMypage;
$("#mypageBody").onclick = (e) => {
  const pl = e.target.closest("[data-plan]");
  if (pl) return planClick(pl.dataset.plan);
  if (boardPickClick(e)) return;
  if (profClick(e)) return;
  if (costClick(e)) return;
  const th = e.target.closest("[data-theme-pick]");
  if (th) {
    try { localStorage.setItem(THEME_KEY, th.dataset.themePick); } catch (err) { /* 저장 못 함: 이번 화면에만 */ }
    th.parentNode.querySelectorAll("[data-theme-pick]").forEach((b) => b.setAttribute("aria-pressed", b === th));
    return applyTheme();
  }
  const acc = e.target.closest("[data-account]");
  if (acc?.dataset.account === "logout") return logout();
  if (acc?.dataset.account === "leave") return openLeave();
  const v = e.target.closest("[data-view]");
  if (v) return renderMypage(v.dataset.view);
  const r = e.target.closest("[data-rid]");
  if (r) openReceipt(r.dataset.rid);
};
// 비용 칸: 치는 대로 기억하고, 본전 요약 · 칸별 합계만 바로 고침 (입력칸은 다시 그리지 않아 커서가 그대로)
$("#mypageBody").oninput = (e) => {
  if (e.target.matches("[data-prof-name]") && prof) { prof.name = e.target.value; return; }
  const sf = e.target.dataset.sf;
  if (sf && storeDraft) { storeDraft[sf] = e.target.value; return; }   // 가게 이름 · 구는 '완료' 때 서버에 저장
  const p = e.target.dataset.k;
  if (!p) return;
  setCost(p, e.target.value);
  const k = costCalc(costs()), be = $("#myCost .mc-be");
  // 어림값 칸: 직접 넣으면 꼬리표를 숨기고, 비우면 다시 보임. 손대지 않은 카드 수수료 칸은 바뀐 어림값으로 따라 바꿈
  if (e.target.dataset.est) e.target.closest(".mc-row").querySelector("[data-est-tag]")?.toggleAttribute("hidden", e.target.value !== "");
  const card = $('#myCost [data-k="card"][data-est]');
  if (card && card !== e.target && costs().card == null) { card.value = card.placeholder = Math.round(k.card); }
  if (be) be.outerHTML = costBanner(k);
  for (const [key, v] of [["fixed", k.fixed], ["sale", k.sale], ["delivery", k.deliv]]) { const t = $(`#myCost [data-total="${key}"]`); if (t) t.textContent = man(v); }
};
$("#mypageBody").addEventListener("keydown", (e) => {   // 비용 칸에서 Enter = 다 했어요
  if (e.key === "Enter" && e.target.matches("[data-prof-name]")) { e.preventDefault(); return saveProfile(); }   // 이름 칸 Enter = 저장
  if (e.key === "Enter" && (e.target.dataset.k || e.target.dataset.sf === "store")) { e.preventDefault(); $("#myCost [data-cdone]")?.click(); }
});
$("#mypageBody").onchange = (e) => {
  if (e.target.matches("[data-prof-photo]")) return profPhoto(e.target);
  const k = e.target.dataset.pref;
  if (!k) return;
  const prefs = alertPrefs();
  prefs[k] = e.target.checked;
  store(ALERT_PREFS_KEY, prefs);
  deliverAlerts();
};
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (!$("#leaveModal").hidden) return closeLeave();   // 탈퇴 팝업만 닫고 마이페이지는 그대로
  closeReceipt(); closeMypage(); closeEvent(); closeCamera(); closeStock(); closeMenu();
  if (!$("#payModal").hidden) payClose();   // 결제가 끝났으면 X 와 똑같이 새로고침해서 잠금을 풂
});

// 회원탈퇴: 한 번 더 묻는 팝업 → '안내를 확인했어요'에 체크해야 [탈퇴하기]가 눌림
// 탈퇴하면 서버에서 계정 · 가게 · 메뉴 · 영수증(사진 포함)을 지우고, 이 브라우저의 로그인 상태 · 알림 설정도 지우고 첫 화면으로
function openLeave() {
  $("#leaveAgree").checked = false;
  $("#leaveOk").disabled = true;
  $("#leaveModal").hidden = false;
  $("#leaveCancel").focus();
}
function closeLeave() { $("#leaveModal").hidden = true; }
$("#leaveAgree").onchange = () => { $("#leaveOk").disabled = !$("#leaveAgree").checked; };
$("#leaveCancel").onclick = closeLeave;
$("#leaveModal").onclick = (e) => { if (e.target === e.currentTarget) closeLeave(); };   // 바깥을 누르면 취소
$("#leaveOk").onclick = async () => {
  const btn = $("#leaveOk"), label = btn.textContent;
  btn.disabled = true;
  try {
    await authCall("/api/auth/me", { method: "DELETE", token: readLogin()?.access_token });
  } catch (err) {
    btn.textContent = "탈퇴하지 못했어요 (다시 누르기)";
    btn.disabled = false;
    return;
  }
  try {
    [ALERT_PREFS_KEY, ALERT_READ_KEY, COST_KEY(), COST_DIRTY_KEY()].forEach((k) => localStorage.removeItem(k));   // 가게 비용(임대료 등)도 이 브라우저에서 지움
    sessionStorage.setItem(BYE_KEY, "1");   // 첫 화면에서 인사 한 번
  } catch (err) {}
  btn.textContent = label;
  clearLogin();
  location.replace("/");
};

// ---------------------------------------------------------------
// 시세 알림: 켜 둔 종류만 살피 말투로 챗봇 창에 보냄 (규칙으로 만든 문장, 숫자는 대시보드 시세 그대로)
// 읽음 여부 · 설정은 이 브라우저에 기억 (로그인이 생기면 Supabase로 옮김)
// ---------------------------------------------------------------
const ALERT_PREFS_KEY = "salpi_alert_prefs", ALERT_READ_KEY = "salpi_alert_read";
const ALERT_TYPES = [
  ["all", "모든 시세가 오르고 내릴 때", "지난주보다 3% 넘게 움직인 농산물을 알려 드려요"],
  ["up", "값이 오를 때만", "지난주보다 10% 넘게 오른 농산물"],
  ["down", "값이 내렸을 때만", "지난주보다 10% 넘게 내린 농산물"],
  ["unusual", "평소랑 다를 때만", "하루 사이에 평소보다 크게 움직인 농산물"],
  ["weekly", "주 1회 대시보드 리포트", "한 주 시세를 한 번에 정리해 드려요"],
];
const DEFAULT_PREFS = { mine: true, all: false, up: true, down: false, unusual: true, weekly: true };
// 내 메뉴 재료: { 재료: [메뉴, ...] } — 못 불러오면 null (그때는 '내 메뉴 재료만'을 켜도 모든 야채로 알림)
let myItems = null, myMenus = [];
async function loadMyItems() {
  if (!SIGNED_IN) return;
  try {
    const r = await getJSON("/api/my-items");
    myItems = new Map(Object.entries(r.items));
    myMenus = r.menus;
  } catch (e) { myItems = null; }
  if (overview.length) deliverAlerts();
}
// 원가율 알림 (서버 store/cost_alert.py, GET /api/cost-alerts): 시세가 바뀌어 다시 계산한 원가율이 고른 기준을 넘거나 넘을 예정 · 오름 · 내려옴
// → 위쪽 종에만 (챗봇 말풍선 · 크롬 알림에서는 뺌, spec F17), 누르면 메뉴별 원가율
let costAlerts = [];
async function loadCostAlerts() {
  if (!SIGNED_IN) return;
  try {
    const r = await getJSON("/api/cost-alerts", { auth: true });
    // day = 한국 날짜 (06:00 알림은 UTC로 전날)
    costAlerts = r.alerts.map((a) => ({ id: `cost|${a.id}`, kind: "원가율", text: `사장님, ${a.message}`,
      title: a.message.split(". ")[0], item: null, day: new Date(Date.parse(a.sent_at) + 9 * 36e5).toISOString().slice(0, 10), href: "/?page=store#costs" }));
  } catch (e) { costAlerts = []; }
  deliverAlerts();
}
const menusOf = (item) => myItems?.get(item) || [];
// 알림 문장 뒤에 붙임: (김치찌개 · 된장찌개에 들어가요)
const inMenus = (item) => { const m = menusOf(item); return m.length ? ` (${m.join(", ")}에 들어가요)` : ""; };
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
function store(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
const alertPrefs = () => ({ ...DEFAULT_PREFS, ...load(ALERT_PREFS_KEY, {}) });
const josa = (w, a, b) => { const c = w.charCodeAt(w.length - 1); return w + (c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? a : b); };
let delivered = [];   // 종에 있는 알림 [{id, text}] (원가율 알림은 종에만)
const inChat = (a) => a.kind !== "원가율";
const chatAlertIds = () => delivered.filter(inChat).map((a) => a.id);

function buildAlerts() {
  if (!overview.length) return [];
  const prefs = alertPrefs();
  const day = overview.map((r) => r.wholesale_date).filter(Boolean).sort().at(-1) || "";
  // '내 메뉴 재료만'을 켜면 우리 가게 메뉴에 들어가는 야채만 알림
  const mine = prefs.mine && myItems;
  // 야채 · 과일 중 요즘 거래되는 것만 (제철이 아니라 거래가 드문 과일은 알림에서 뺌)
  const live = overview.filter((r) => r.wholesale_kg && (r.history || []).length >= 8);
  const pool = mine ? live.filter((r) => myItems.has(r.item)) : live;
  const tag = mmdd(day);
  const out = [], seen = new Set();
  const push = (id, text, title, item) => { if (!seen.has(id)) { seen.add(id); out.push({ id: `${day}|${id}`, text, title, item, day }); } };
  const moveTitle = (r) => `${josa(r.item, "이", "가")} 지난주보다 ${pct(ch(r))} ${ch(r) > 0 ? "올랐어요" : "내렸어요"}`;
  const ch = (r) => r.wholesale_change_pct ?? 0;
  const move = (r) => {
    const f = expOf(r);
    if (ch(r) > 0) return `사장님, **${josa(r.item, "이", "가")} 지난주보다 ${pct(ch(r))} 올랐어요** (${tag} 도매 kg당 ${won(r.wholesale_kg)})${inMenus(r.item)}.\n`
      + (f >= 2 ? "다음 주에도 오를 수 있어요. 필요한 만큼은 미리 사 두세요." : f <= -2 ? "다음 주엔 내릴 수 있어요. 급하지 않으면 조금 기다려 보세요." : "다음 주엔 비슷할 것 같아요. 필요한 만큼만 사 두세요.");
    return `사장님, **${josa(r.item, "이", "가")} 지난주보다 ${pct(ch(r))} 내렸어요** (${tag} 도매 kg당 ${won(r.wholesale_kg)})${inMenus(r.item)}.\n`
      + (f >= 2 ? "다음 주엔 다시 오를 수 있어요. 지금 사 두면 좋아요." : "지금 사기 좋은 때예요.");
  };
  const byAbs = (a, b) => Math.abs(ch(b)) - Math.abs(ch(a));
  const pushMove = (r) => push(`move|${r.item}`, move(r), moveTitle(r), r.item);
  if (prefs.all) pool.filter((r) => Math.abs(ch(r)) >= 3).sort(byAbs).slice(0, 6).forEach(pushMove);
  if (prefs.up) pool.filter((r) => ch(r) >= 10).sort(byAbs).slice(0, 3).forEach(pushMove);
  if (prefs.down) pool.filter((r) => ch(r) <= -10).sort(byAbs).slice(0, 3).forEach(pushMove);
  if (prefs.unusual) {
    pool.map((r) => {
      const h = (r.history || []).map((x) => x.kg_price).filter((v) => v > 0);
      const d = h.slice(1).map((v, i) => (v / h[i] - 1) * 100);
      if (d.length < 6) return null;
      const last = d.at(-1), usual = d.slice(0, -1).reduce((s, v) => s + Math.abs(v), 0) / (d.length - 1);
      return Math.abs(last) >= Math.max(10, usual * 2.5) ? { r, last, usual } : null;
    }).filter(Boolean).sort((a, b) => Math.abs(b.last) - Math.abs(a.last)).slice(0, 3).forEach(({ r, last, usual }) =>
      push(`unusual|${r.item}`, `사장님, **${josa(r.item, "이", "가")} 평소와 달라요.** 직전 거래일보다 ${pct(last)} ${last > 0 ? "올랐는데" : "내렸는데"}, `
        + `보통은 하루 ${usual.toFixed(0)}% 안팎으로 움직여요${inMenus(r.item)}.\n${last > 0 ? "주문 전에 가격을 한 번 더 확인해 보세요." : "필요하면 지금 사 두는 것도 좋아요."}`,
        `${josa(r.item, "이", "가")} 평소와 달라요 (하루 ${pct(last)})`, r.item));
  }
  if (prefs.weekly && day) {
    const d = new Date(day), monday = new Date(d - ((d.getDay() + 6) % 7) * 864e5).toISOString().slice(0, 10);
    const ups = live.filter((r) => ch(r) >= 3), downs = live.filter((r) => ch(r) <= -3), rise = live.filter((r) => expOf(r) >= 2);
    const top = [...live].sort((a, b) => ch(b) - ch(a));
    out.push({ id: `week|${monday}`, title: `이번 주 살피 리포트 (${mmdd(monday)} 주)`, item: null, day,
      text: `사장님, **이번 주 살피 리포트**예요 (${mmdd(monday)} 주).\n`
      + `- 지난주보다 오른 농산물 ${ups.length}개, 내린 농산물 ${downs.length}개\n`
      + `- 가장 많이 오른 농산물: ${top[0].item} ${pct(ch(top[0]))}\n`
      + `- 가장 많이 내린 농산물: ${top.at(-1).item} ${pct(ch(top.at(-1)))}\n`
      + `- 다음 주 오를 가능성: ${rise.length}개${rise.length ? ` (${rise.sort((a, b) => expOf(b) - expOf(a)).slice(0, 3).map((r) => r.item).join(", ")} 등)` : ""}\n`
      + (mine && pool.length ? `- 내 메뉴 재료: ${pool.map((r) => `${r.item} ${pct(ch(r))}`).join(", ")}\n` : "")
      + "자세한 건 위의 시세 대시보드에서 보세요." });
  }
  return out;
}

function deliverAlerts() {
  const list = [...costAlerts, ...buildAlerts()];
  document.querySelectorAll("#chatBody .msg.alert").forEach((el) => el.remove());
  if (list.length && !body.children.length) addMsg("bot", "사장님, 오늘 대구 시세 살펴왔어요.\n아래 버튼을 누르거나 편하게 물어보세요.");
  const read = new Set(load(ALERT_READ_KEY, []));
  for (const a of list.filter(inChat)) {
    const el = addMsg("bot", a.text);
    el.classList.add("alert");
    el.dataset.alertId = a.id;
    el.insertAdjacentHTML("afterbegin", `<span class="alert-tag">${read.has(a.id) ? "" : "새 "}${a.kind || "시세"} 알림</span>`);
    el.insertAdjacentHTML("beforeend", `<span class="alert-more">${a.href ? "메뉴별 원가율 보기" : a.item ? `${esc(a.item)} 시세 자세히 보기` : "시세 대시보드 보기"} ›</span>`);
    el.title = a.href ? "누르면 메뉴별 원가율로 넘어가요" : "누르면 자세한 시세로 넘어가요";
  }
  delivered = list;
  if (chatEl.classList.contains("open")) markAlertsRead(chatAlertIds());
  updateBadges();
  renderBell();
  notifyAlerts();
}

// 브라우저 알림을 허용했으면 아직 읽지 않은 새 알림을 한 번씩 띄움 (최대 3개)
const ALERT_NOTIFIED_KEY = "salpi_alert_notified";
function notifyAlerts() {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const read = new Set(load(ALERT_READ_KEY, [])), shown = new Set(load(ALERT_NOTIFIED_KEY, []));
  const fresh = delivered.filter((a) => inChat(a) && !read.has(a.id) && !shown.has(a.id)).slice(0, 3);
  for (const a of fresh) {
    try { new Notification(`살피 ${a.kind || "시세"} 알림`, { body: a.text.split("\n")[0], icon: "/static/img/salpi_face.png", tag: a.id }); } catch (e) {}
    shown.add(a.id);
  }
  if (fresh.length) store(ALERT_NOTIFIED_KEY, [...shown].slice(-200));
}

function unreadCount() {
  const read = new Set(load(ALERT_READ_KEY, []));
  return delivered.filter((a) => !read.has(a.id)).length;
}
function markAlertsRead(ids = delivered.map((a) => a.id)) {
  const read = new Set(load(ALERT_READ_KEY, []));
  ids.forEach((id) => read.add(id));
  store(ALERT_READ_KEY, [...read].slice(-300));
  updateBadges();
}
function updateBadges() {
  const n = unreadCount();
  for (const el of [$("#fabCount"), $("#bellCount")]) { el.hidden = !n; el.textContent = n > 99 ? "99+" : n; }
  $("#fabBubble").textContent = n ? "새 알림이 있어요" : "살피 챗봇에게 물어보세요";
  $("#fab").classList.toggle("has-alert", n > 0);
  renderBell();
}

// 위쪽 종: 알림만 모아 보기. 누르면 그 알림의 자세한 시세로 넘어감
function renderBell() {
  const read = new Set(load(ALERT_READ_KEY, []));
  $("#bellList").innerHTML = delivered.length ? delivered.map((a) => `<li><button data-aid="${esc(a.id)}" class="${read.has(a.id) ? "" : "unread"}">
      <img src="/static/img/salpi_face.png" alt=""><span><b>${esc(a.title)}</b><small>${mmdd(a.day)} ${a.kind || "시세"} (${a.href ? "누르면 메뉴별 원가율" : a.item ? "누르면 재료 페이지" : "누르면 대시보드"})</small></span></button></li>`).join("")
    : `<li class="empty">새 알림이 없어요.<br><button data-open-settings>설정에서 알림 종류 켜기 ›</button></li>`;
}
function toggleBell(open = $("#bellPanel").hidden) {
  $("#bellPanel").hidden = !open;
  $("#bellBtn").setAttribute("aria-expanded", String(open));
}
$("#bellBtn").onclick = (e) => { e.stopPropagation(); toggleBell(); };
$("#bellPanel").onclick = (e) => {
  e.stopPropagation();
  const a = e.target.closest("[data-aid]");
  if (a) { toggleBell(false); return goToAlert(a.dataset.aid); }
  if (e.target.closest("[data-open-settings]")) { toggleBell(false); openMypage("settings"); }
};
$("#bellReadAll").onclick = () => markAlertsRead();
document.addEventListener("click", () => toggleBell(false));

// 알림 → 자세한 시세: 재료 알림은 그 재료 페이지(/?item=재료), 리포트는 첫 화면 전체 대시보드
function goToAlert(id) {
  const a = delivered.find((x) => x.id === id);
  if (!a) return;
  markAlertsRead([id]);
  if (a.href) { location.href = a.href; return; }
  if (a.item) { location.href = `/?item=${encodeURIComponent(a.item)}`; return; }
  closeChat();
  // 시세보드가 없는 화면(재료 · 판매처 상세 · 나의 가게 · 로그인)에서는 첫 화면으로 (12/3: 판매처 상세에서 눌러도 안 움직였음)
  if (ITEM || CHAIN || document.body.classList.contains("store-view") || AUTH_VIEW) { location.href = "/#dashboard"; return; }
  document.querySelector('#appNav button[data-tab="home"]')?.click();   // 앱 · 폰: 가격 비교 · 예측률 탭이면 홈 탭으로 바꾼 뒤
  goSlide(0, "auto");
  setPaused(true);   // 보는 동안 다른 야채로 넘어가지 않게 (일시정지 버튼으로 다시 자동)
  $("#dashboard").scrollIntoView({ behavior: "smooth" });
  const s = slides()[0];
  s?.classList.remove("flash"); void s?.offsetWidth; s?.classList.add("flash");
}
body.addEventListener("click", (e) => {
  const m = e.target.closest(".msg.alert");
  if (m) goToAlert(m.dataset.alertId);
});

// ---------------------------------------------------------------
// 행사 정보 창: '시세 영향 정보'의 행사를 누르면 한국관광공사 행사 정보를 보여 줌
// ---------------------------------------------------------------
async function openEvent(id) {
  const box = $("#eventModalBody");
  box.innerHTML = `<div class="reading"><div class="spinner"></div><b>행사 정보를 불러오는 중이에요</b></div>`;
  $("#eventModal").hidden = false;
  let d;
  try { d = await getJSON(`/api/event/${encodeURIComponent(id)}`); }
  catch (e) { box.innerHTML = `<p class="rc-warn">${esc(e.message)}</p>`; return; }
  const day = (s) => (s ? `${s.slice(0, 4)}.${s.slice(4, 6)}.${s.slice(6, 8)}` : "");
  const row = (k, v) => (v ? `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>` : "");
  const map = `https://map.kakao.com/link/search/${encodeURIComponent(d.addr || d.title)}`;
  box.innerHTML = `
    <div class="event-top ${d.image ? "" : "no-img"}">
      ${d.image ? `<a class="event-poster" href="${esc(d.image)}" target="_blank" rel="noopener" title="포스터 크게 보기">
        <img src="${esc(d.image)}" alt="${esc(d.title)} 포스터"></a>` : ""}
      <div class="event-head">
        <h3>${esc(d.title)}</h3>
        <dl class="event-info">
          ${row("기간", d.start ? `${day(d.start)} ~ ${day(d.end)}` : "")}${row("장소", d.place || d.addr)}${row("주소", d.place ? d.addr : "")}
          ${row("시간", d.playtime)}${row("요금", d.fee)}${row("문의", d.tel)}${row("주최", d.sponsor)}
        </dl>
        ${d.overview ? `<p class="event-overview">${esc(d.overview)}</p>` : ""}
      </div>
    </div>
    <div class="event-body">
      <div class="event-links">
        ${(d.homepages || []).map((u, i) => `<a href="${esc(u)}" target="_blank" rel="noopener">${i ? "관련 사이트" : "공식 홈페이지"} →</a>`).join("")}
        <a href="${map}" target="_blank" rel="noopener">지도에서 보기 →</a>
      </div>
      <p class="muted small">출처: 한국관광공사 국문 관광정보</p>
    </div>`;
}
function closeEvent() { $("#eventModal").hidden = true; }
$("#eventModalClose").onclick = closeEvent;
$("#eventModal").onclick = (e) => { if (e.target.id === "eventModal") closeEvent(); };
$("#eventCard").onclick = (e) => {
  const b = e.target.closest("[data-event]");
  if (b) openEvent(b.dataset.event);
};

// 시연용 주소: 마이페이지 코드 · 알림 설정 값이 모두 읽힌 뒤에 열어야 해서 파일 맨 끝에 둠
// 토스 결제창에서 돌아왔을 때 (pay=success · fail): 주소를 지우고 승인 → 결제 완료 · 실패 화면
{
  const q = new URLSearchParams(location.search), back = q.get("pay");
  if (back && SIGNED_IN) {
    window.history.replaceState(null, "", "/?page=store");
    if (back === "success") payConfirm({ payment_key: q.get("paymentKey"), order_id: q.get("orderId"), amount: +q.get("amount") });
    else payFail(q.get("message"));
  }
}
if (location.hash === "#my") openMypage();               // 시연용: 마이페이지가 열린 채로
if (location.hash === "#settings") openMypage("settings");   // 시연용: 마이페이지 › 설정(알림 · 권한)이 열린 채로
try { if (sessionStorage.getItem("salpi_stall_where")) { sessionStorage.removeItem("salpi_stall_where"); if (MARKET_ACC) askStallWhere(); } } catch (e) {}   // 상인 가입 직후
try { if (sessionStorage.getItem("salpi_kakao_show")) { sessionStorage.removeItem("salpi_kakao_show"); if (SIGNED_IN) openMypage("settings"); } } catch (e) {}   // 카카오톡 연결 결과를 바로 보여 줌
