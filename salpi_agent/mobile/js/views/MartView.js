// 한국소비자원 참가격: 검색 · 종류 칩 · 정렬(오른쪽) · 가로 3칸 카드 (30개씩 더 보기)
import { disposer } from "../core/observable.js";
import { esc, won } from "../core/dom.js";
import { chips, loading, errorBox, empty } from "../components/index.js";
import { martVM, SORTS } from "../viewmodels/MartVM.js";

// 품목 이름을 두 줄로: '쇠고기 등심' / '(1등급, 100g)'
function name(n) {
  const m = n.match(/^(.+?)\s*(\(.*\))$/);
  return m ? `<span class="m-mc-name">${esc(m[1])}</span><small class="m-mc-spec">${esc(m[2])}</small>` : `<span class="m-mc-name">${esc(n)}</span>`;
}

// 참가격 카드: 최저가 · 최저 판매처 · 평균 (온라인몰 링크 · 2주 전 대비 없음, 12/2)
const cell = (x) => `<div class="m-mc">
    <h3 title="${esc(x.name)}">${name(x.name)}</h3>
    <b class="m-mc-price">${won(x.low)}</b>
    <span class="m-mc-go off">${esc(x.low_chain || "")} 최저${x.chains?.length > 1 ? ` · 평균 ${won(x.avg)}` : ""}</span>
  </div>`;

export function mount(outlet) {
  const vm = martVM(), d = disposer();
  outlet.innerHTML = `<div class="m-page mart">
    <h1 class="m-title">가격 비교</h1>
    <p class="m-note">한국소비자원 참가격 · 오프라인 매장 가격</p>
    <label class="m-search"><input type="search" placeholder="재료 이름 (예: 고추장)" value="${esc(vm.query.get())}" aria-label="재료 검색"></label>
    <div id="cats"></div><div id="sorts"></div><div id="list">${loading()}</div>
  </div>`;
  const cats = outlet.querySelector("#cats"), sorts = outlet.querySelector("#sorts"), list = outlet.querySelector("#list"), input = outlet.querySelector("input");

  function render() {
    const st = vm.data.state.get();
    if (st.error && !st.data) { list.innerHTML = errorBox(st.error); return; }
    if (!st.data) return;
    cats.innerHTML = chips(vm.categories(), vm.category.get(), { small: true, name: "cat" });
    sorts.innerHTML = `<div class="m-sortbar">${chips(SORTS, vm.sort.get(), { small: true, name: "sort" })}</div>`;
    const all = vm.list(), n = vm.shown.get();
    list.innerHTML = all.length
      ? `<p class="m-note">${esc(st.data.date || "")} 매장 조사 · 2주 간격 업데이트 · 판매처·지역별 가격 차이를 비교해 합리적인 소비를 돕는 자료예요</p>
         <div class="m-mgrid">${all.slice(0, n).map(cell).join("")}</div>
         ${all.length > n ? `<button type="button" class="m-btn wide" data-more>더 보기 (${all.length - n}개 남음)</button>` : ""}`
      : empty("찾는 재료가 없어요");
  }

  let timer = 0;
  d.on(input, "input", () => { clearTimeout(timer); timer = setTimeout(() => { vm.search(input.value); render(); }, 200); });
  d.add(() => clearTimeout(timer));
  d.on(cats, "click", (e) => { const b = e.target.closest("[data-cat]"); if (b) { vm.pick(b.dataset.cat); render(); } });
  d.on(sorts, "click", (e) => { const b = e.target.closest("[data-sort]"); if (b) { vm.setSort(b.dataset.sort); render(); } });
  d.on(list, "click", (e) => {
    if (e.target.closest("[data-more]")) { vm.more(); render(); }
    if (e.target.closest("[data-retry]")) vm.load();
  });
  d.add(vm.data.state.subscribe(render, false));
  render();
  vm.load();
  return { dispose: d.run };
}
