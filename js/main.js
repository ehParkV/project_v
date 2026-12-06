/**
 * Discover Our Cities — 메인 스크립트
 * places.json을 읽어 필터·차트·지도·목록을 갱신합니다.
 * Python 서버 API 없이 브라우저에서만 동작합니다.
 */

// 도시 나열 순서의 단일 기준. 카드·지역 필터·비교 차트 등이 이 배열을 따릅니다.
// 순서를 바꾸려면 이 배열만 수정하면 됩니다. (예: ["춘천시", "강릉시", "삼척시", "원주시"])
const CITY_ORDER = ["춘천시", "강릉시", "삼척시", "원주시"];
const CATEGORY_ORDER = ["관광지", "문화시설", "레포츠"];
const COLORS = {
  관광지: "#1d6fd4",
  문화시설: "#e0701c",
  레포츠: "#2f9e4b",
};
const PAGE_SIZE = 20;

/** 도시 카드 카피 — 실제 등록 건수·구성 비율 근거 (키는 도시명, 표시 순서는 CITY_ORDER) */
const CITY_FEATURES = {
  춘천시: {
    blurb:
      "등록 186건. 레포츠 비중(약 28%)이 4개 도시 중 가장 높고, 관광지·문화시설도 비교적 고르게 있습니다.",
  },
  강릉시: {
    blurb:
      "등록 239건으로 4개 도시 중 가장 많습니다. 관광지 비중 약 62%, 문화·레포츠도 함께 분포합니다.",
  },
  삼척시: {
    blurb:
      "등록 127건. 관광지 비중이 약 73%로 4개 도시 중 가장 높아, TourAPI 기준으로는 관광지 중심 구성입니다.",
  },
  원주시: {
    blurb:
      "등록 160건. 문화시설 비중(약 16%)이 4개 도시 중 가장 높아, 문화 콘텐츠 비중이 상대적으로 큽니다.",
  },
};

let allPlaces = [];
let filteredPlaces = [];
let currentPage = 1;
let countsChart = null;
let ratioChart = null;
let map = null;
let markerLayer = null;

const $ = (id) => document.getElementById(id);

/** 전체 데이터 기준 집계 */
function summarize(places) {
  const byCat = Object.fromEntries(CATEGORY_ORDER.map((c) => [c, 0]));
  const byCity = Object.fromEntries(CITY_ORDER.map((c) => [c, 0]));
  const byCityCat = Object.fromEntries(
    CITY_ORDER.map((city) => [city, Object.fromEntries(CATEGORY_ORDER.map((c) => [c, 0]))])
  );

  for (const p of places) {
    if (byCat[p.category] !== undefined) byCat[p.category] += 1;
    if (byCity[p.city] !== undefined) byCity[p.city] += 1;
    if (byCityCat[p.city] && byCityCat[p.city][p.category] !== undefined) {
      byCityCat[p.city][p.category] += 1;
    }
  }
  return { byCat, byCity, byCityCat, total: places.length };
}

function renderGlobalMetrics(summary) {
  $("metric-total").textContent = summary.total.toLocaleString("ko-KR");
  $("metric-tour").textContent = summary.byCat["관광지"].toLocaleString("ko-KR");
  $("metric-culture").textContent = summary.byCat["문화시설"].toLocaleString("ko-KR");
  $("metric-leisure").textContent = summary.byCat["레포츠"].toLocaleString("ko-KR");
}

function renderCityCards(summary) {
  const host = $("city-cards");
  host.innerHTML = "";

  for (const city of CITY_ORDER) {
    const total = summary.byCity[city] || 0;
    const parts = summary.byCityCat[city];
    const pct = (n) => (total ? Math.round((n / total) * 1000) / 10 : 0);

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "city-card";
    btn.dataset.city = city;
    btn.setAttribute("aria-label", `${city} 선택 후 탐색으로 이동`);

    btn.innerHTML = `
      <h3>${city}</h3>
      <p class="city-count">등록 ${total.toLocaleString("ko-KR")}건</p>
      <p class="city-blurb">${CITY_FEATURES[city].blurb}</p>
      <div class="city-bars" aria-hidden="true">
        ${CATEGORY_ORDER.map((cat) => {
          const classMap = { 관광지: "tour", 문화시설: "culture", 레포츠: "leisure" };
          const p = pct(parts[cat]);
          return `<div class="mini-row">
            <span>${cat}</span>
            <div class="mini-track"><div class="mini-fill ${classMap[cat]}" style="width:${p}%"></div></div>
            <span>${p}%</span>
          </div>`;
        }).join("")}
      </div>
    `;

    btn.addEventListener("click", () => {
      $("filter-city").value = city;
      document.querySelectorAll(".city-card").forEach((el) => {
        el.classList.toggle("is-active", el.dataset.city === city);
      });
      applyFilters({ scrollToExplore: true });
    });

    host.appendChild(btn);
  }
}

function getFilters() {
  return {
    city: $("filter-city").value,
    category: $("filter-category").value,
    search: $("filter-search").value.trim(),
  };
}

/** 선택·입력된 필터 필드를 시각적으로 강조합니다. */
function syncFilterFieldState() {
  const cityField = $("filter-city")?.closest(".field");
  const catField = $("filter-category")?.closest(".field");
  const searchField = $("filter-search")?.closest(".field");
  if (cityField) cityField.classList.toggle("is-active", $("filter-city").value !== "전체");
  if (catField) catField.classList.toggle("is-active", $("filter-category").value !== "전체");
  if (searchField) searchField.classList.toggle("is-active", $("filter-search").value.trim() !== "");
}

function applyFilters({ scrollToExplore = false } = {}) {
  const { city, category, search } = getFilters();
  const q = search.toLowerCase();

  filteredPlaces = allPlaces.filter((p) => {
    if (city !== "전체" && p.city !== city) return false;
    if (category !== "전체" && p.category !== category) return false;
    if (q && !(p.name || "").toLowerCase().includes(q)) return false;
    return true;
  });

  currentPage = 1;
  syncFilterFieldState();
  renderResults();

  // 도시 카드 활성 표시
  document.querySelectorAll(".city-card").forEach((el) => {
    el.classList.toggle("is-active", city !== "전체" && el.dataset.city === city);
  });

  if (scrollToExplore) {
    $("explore").scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

function renderResults() {
  const empty = filteredPlaces.length === 0;
  $("empty-msg").hidden = !empty;
  $("explore-panels").hidden = empty;

  const sum = summarize(filteredPlaces);
  const globalTotal = allPlaces.length;

  $("result-summary").textContent = empty
    ? "필터링된 결과 0건"
    : `필터링된 결과 ${sum.total.toLocaleString("ko-KR")}건 (전체 ${globalTotal.toLocaleString("ko-KR")}건 중)`;

  $("result-breakdown").innerHTML = CATEGORY_ORDER.map((cat) => {
    const cls = cat === "관광지" ? "tour" : cat === "문화시설" ? "culture" : "leisure";
    return `<span class="chip ${cls}"><i></i>${cat} ${sum.byCat[cat]}</span>`;
  }).join("");

  if (empty) {
    if (countsChart) countsChart.destroy();
    if (ratioChart) ratioChart.destroy();
    countsChart = null;
    ratioChart = null;
    if (markerLayer) markerLayer.clearLayers();
    $("map-note").textContent = "";
    $("place-tbody").innerHTML = "";
    $("pager").innerHTML = "";
    return;
  }

  renderCharts(sum);
  renderMap(filteredPlaces);
  renderTablePage();
}

function renderCharts(sum) {
  const countCtx = $("chart-counts");
  const ratioCtx = $("chart-ratio");

  const datasets = CATEGORY_ORDER.map((cat) => ({
    label: cat,
    data: CITY_ORDER.map((city) => sum.byCityCat[city][cat]),
    backgroundColor: COLORS[cat],
    borderRadius: 6,
  }));

  if (countsChart) countsChart.destroy();
  countsChart = new Chart(countCtx, {
    type: "bar",
    data: { labels: CITY_ORDER, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      plugins: {
        legend: { position: "bottom" },
        title: { display: false },
      },
      scales: {
        x: { stacked: false },
        y: { beginAtZero: true, ticks: { precision: 0 } },
      },
    },
  });

  const ratioData = CATEGORY_ORDER.map((cat) => sum.byCat[cat]);
  if (ratioChart) ratioChart.destroy();
  ratioChart = new Chart(ratioCtx, {
    type: "doughnut",
    data: {
      labels: CATEGORY_ORDER,
      datasets: [
        {
          data: ratioData,
          backgroundColor: CATEGORY_ORDER.map((c) => COLORS[c]),
          borderWidth: 2,
          borderColor: "#ffffff",
        },
      ],
    },
    options: {
      responsive: true,
      plugins: {
        legend: { position: "bottom" },
        tooltip: {
          callbacks: {
            label(ctx) {
              const total = ctx.dataset.data.reduce((a, b) => a + b, 0) || 1;
              const v = ctx.parsed;
              const pct = ((v / total) * 100).toFixed(1);
              return ` ${ctx.label}: ${v}건 (${pct}%)`;
            },
          },
        },
      },
    },
  });
}

function ensureMap() {
  if (map) return map;
  // 강원 4개 도시가 들어오도록 초기 중심
  map = L.map("map", { scrollWheelZoom: true }).setView([37.55, 128.4], 8);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 18,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);
  markerLayer = L.layerGroup().addTo(map);
  return map;
}

function renderMap(places) {
  ensureMap();
  markerLayer.clearLayers();

  const mappable = places.filter(
    (p) =>
      p.valid_coordinate === true &&
      typeof p.latitude === "number" &&
      typeof p.longitude === "number"
  );
  const excluded = places.length - mappable.length;

  $("map-note").textContent =
    `지도 표시 ${mappable.length.toLocaleString("ko-KR")}건 · ` +
    `좌표 이상치 등으로 제외 ${excluded.toLocaleString("ko-KR")}건 ` +
    `(목록·통계에는 포함)`;

  if (mappable.length === 0) {
    map.setView([37.55, 128.4], 8);
    return;
  }

  const bounds = [];
  for (const p of mappable) {
    const color = COLORS[p.category] || "#333";
    const marker = L.circleMarker([p.latitude, p.longitude], {
      radius: 7,
      color: "#ffffff",
      weight: 1.5,
      fillColor: color,
      fillOpacity: 0.9,
    });
    marker.bindPopup(
      `<strong>${escapeHtml(p.name || "")}</strong><br/>` +
        `${escapeHtml(p.city || "")} · ${escapeHtml(p.category || "")}<br/>` +
        `${escapeHtml(p.address || "")}`
    );
    marker.addTo(markerLayer);
    bounds.push([p.latitude, p.longitude]);
  }

  map.fitBounds(bounds, { padding: [28, 28], maxZoom: 11 });
  // Leaflet이 숨겨진 컨테이너에서 초기화될 수 있어 크기 재계산
  setTimeout(() => map.invalidateSize(), 80);
}

function renderTablePage() {
  const total = filteredPlaces.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (currentPage > totalPages) currentPage = totalPages;

  const start = (currentPage - 1) * PAGE_SIZE;
  const pageItems = filteredPlaces.slice(start, start + PAGE_SIZE);
  const tbody = $("place-tbody");
  tbody.innerHTML = pageItems
    .map((p) => {
      const cls =
        p.category === "관광지" ? "tour" : p.category === "문화시설" ? "culture" : "leisure";
      return `<tr>
        <td>${escapeHtml(p.name || "")}</td>
        <td>${escapeHtml(p.city || "")}</td>
        <td><span class="badge ${cls}">${escapeHtml(p.category || "")}</span></td>
        <td>${escapeHtml(p.address || "")}</td>
      </tr>`;
    })
    .join("");

  const pager = $("pager");
  pager.innerHTML = `
    <span>${start + 1}–${Math.min(start + PAGE_SIZE, total)} / ${total.toLocaleString("ko-KR")}건
    (페이지 ${currentPage}/${totalPages}, 페이지당 ${PAGE_SIZE}개)</span>
    <div class="pager-btns">
      <button type="button" id="page-prev" ${currentPage <= 1 ? "disabled" : ""}>이전</button>
      <button type="button" id="page-next" ${currentPage >= totalPages ? "disabled" : ""}>다음</button>
    </div>
  `;
  $("page-prev")?.addEventListener("click", () => {
    currentPage -= 1;
    renderTablePage();
  });
  $("page-next")?.addEventListener("click", () => {
    currentPage += 1;
    renderTablePage();
  });
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** 지역 필터 옵션을 CITY_ORDER로 채웁니다. '전체'는 항상 첫 항목입니다. */
function populateCityFilter() {
  const select = $("filter-city");
  const previous = select.value || "전체";
  select.innerHTML = "";

  const allOpt = document.createElement("option");
  allOpt.value = "전체";
  allOpt.textContent = "전체";
  select.appendChild(allOpt);

  for (const city of CITY_ORDER) {
    const opt = document.createElement("option");
    opt.value = city;
    opt.textContent = city;
    select.appendChild(opt);
  }

  // 이전 선택이 새 목록에도 있으면 유지, 없으면 '전체'
  select.value = [...select.options].some((o) => o.value === previous) ? previous : "전체";
}

function bindFilters() {
  $("filter-city").addEventListener("change", () => applyFilters());
  $("filter-category").addEventListener("change", () => applyFilters());
  $("filter-search").addEventListener("input", () => applyFilters());
  $("filter-reset").addEventListener("click", () => {
    $("filter-city").value = "전체";
    $("filter-category").value = "전체";
    $("filter-search").value = "";
    applyFilters();
  });
}

async function boot() {
  populateCityFilter();
  bindFilters();
  $("error-msg").hidden = true;

  try {
    // 상대 경로로 JSON 로드 (GitHub Pages / 로컬 서버 모두 동일)
    const res = await fetch("data/places.json", { cache: "no-cache" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    allPlaces = Array.isArray(data.places) ? data.places : [];
    if (allPlaces.length === 0) throw new Error("places 배열이 비어 있습니다");

    const globalSummary = summarize(allPlaces);
    renderGlobalMetrics(globalSummary);
    renderCityCards(globalSummary);
    applyFilters();
  } catch (err) {
    console.error(err);
    $("error-msg").hidden = false;
    $("result-summary").textContent = "데이터를 불러오지 못했습니다";
    $("explore-panels").hidden = true;
  }
}

boot();
