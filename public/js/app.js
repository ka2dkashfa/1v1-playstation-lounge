"use strict";

const THEME_KEY = "onevone_theme_v2";
const HOURS = Array.from({ length: 24 }, (_, i) => i); // 0..23 full 24h!

const state = {
  settings: {
    brand_name: "1v1 PlayStation Lounge",
    whatsapp_number: "201211676789",
    instapay_handle: "01211676789",
    wallet_number: "01211676789",
    morning_start_hour: "4",
    morning_end_hour: "16",
    deposit_percent: "25",
    working_hours: "مفتوح 24 ساعة يومياً"
  },
  rooms: [],
  menu: [],
  tournaments: [],
  bookedMap: {},
  dates: [],
  selectedDate: "",
  selectedRoomId: "r1",
  selectedHours: [14, 15],
  addons: {},
  payMethod: "instapay",
  roomFilter: "all",
  gameFilter: "all",
  menuCat: "باردة",
  activeTournament: null,
  lastInvoice: null
};

const GAMES = [
  { name: "EA SPORTS FC 25", cat: "كرة قدم", mode: "1v1 / حتى 4 لاعبين" },
  { name: "eFootball 2026", cat: "كرة قدم", mode: "1v1 تنافسي" },
  { name: "Tekken 8", cat: "قتال", mode: "1v1 بطولات" },
  { name: "Mortal Kombat 1", cat: "قتال", mode: "1v1 سريع" },
  { name: "UFC 5", cat: "قتال", mode: "1v1" },
  { name: "Call of Duty: BO6", cat: "أكشن", mode: "شاشة مقسمة / أونلاين" },
  { name: "Rocket League", cat: "جماعي", mode: "2v2 / 1v1" },
  { name: "It Takes Two", cat: "جماعي", mode: "تعاوني 2 لاعبين" },
  { name: "Gran Turismo 7", cat: "أكشن", mode: "سباقات 4K" },
  { name: "NBA 2K25", cat: "جماعي", mode: "حتى 4 لاعبين" }
];

const FAQS = [
  { q: "هل جميع الـ ٥ رومات أجهزة PS5؟", a: "نعم، كل الـ ٥ رومات مجهزة بأجهزة PlayStation 5 أصلية وشاشات 4K/OLED بتردد 120Hz." },
  { q: "ما هي أسعار اللعب قبل وبعد الساعة ٤ م؟", a: "الفترة الصباحية (4:00 ص – 4:00 م): 120 ج.م/ساعة (خصم 25%). الفترة المسائية (4:00 م – 4:00 ص): 160 ج.م/ساعة." },
  { q: "إزاي بتتحسب لو حجزت من 3 م إلى 5 م؟", a: "النظام بيحسب الساعة الأولى (3–4 م) بسعر 120 ج.م والساعة الثانية (4–5 م) بسعر 160 ج.م تلقائياً، وبيحسبلك وفّرت كام." },
  { q: "إزاي أستلم الفاتورة وأبعتها واتساب؟", a: "بمجرد تأكيد الحجز، بتفتح لك فاتورة رسمية بكود وQR فيها أزرار: طباعة (A4 أو إيصال حراري 80mm)، إرسال عبر واتساب، ومشاركة الرابط." },
  { q: "إزاي أراجع حجزي لاحقاً؟", a: "اضغط على «حجوزاتي / فاتورتي» في الهيدر واكتب كود الفاتورة أو رقم موبايلك لعرض الفاتورة أو إلغاء الحجز." }
];

const OFFERS = [
  { title: "باقة الصباح (3 ساعات)", tag: "خصم 25%", desc: "3 ساعات متواصلة قبل الساعة 4 م على أي روم PS5.", hours: [11, 12, 13], roomId: "r1", price: 360, old: 480 },
  { title: "تحدي 1v1 الصباحي + قهوة", tag: "الأكثر طلباً", desc: "ساعتين صباحاً على Gold Duo + 2 آيس كوفي.", hours: [13, 14], roomId: "r3", addons: { iced_coffee: 2 }, price: 330, old: 410 },
  { title: "سهرة بعد الساعة 4 م", tag: "ذروة", desc: "ساعتين بعد ٤ م على Rival + موهيتو.", hours: [20, 21], roomId: "r2", addons: { mojito: 2 }, price: 400, old: 400 },
  { title: "لمة الشلة (4 أذرع)", tag: "Squad PS5", desc: "ساعتين في غرفة Squad الكحلي × ذهبي + بوكس سناكس.", hours: [21, 22], roomId: "r4", addons: { chips_box: 1 }, price: 375, old: 375 }
];

function escapeHtml(s) {
  return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function money(n) {
  return `${Math.round(Number(n) || 0).toLocaleString("en-US")} ج.م`;
}

function fmtHour(h) {
  const hr = ((Number(h) % 24) + 24) % 24;
  const suffix = hr < 12 ? "ص" : "م";
  const h12 = hr % 12 === 0 ? 12 : hr % 12;
  return `${h12}:00 ${suffix}`;
}

function fmtRange(hoursArr) {
  if (!hoursArr.length) return "—";
  const sorted = [...hoursArr].sort((a, b) => a - b);
  const runs = [];
  let s = sorted[0], p = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === p + 1) p = sorted[i];
    else { runs.push(`${fmtHour(s)} – ${fmtHour((p + 1) % 24)}`); s = p = sorted[i]; }
  }
  runs.push(`${fmtHour(s)} – ${fmtHour((p + 1) % 24)}`);
  return runs.join(" • ");
}

function isMorningHour(h) {
  const start = Number(state.settings.morning_start_hour ?? 4);
  const end = Number(state.settings.morning_end_hour ?? 16);
  const hr = ((Number(h) % 24) + 24) % 24;
  return start < end ? (hr >= start && hr < end) : (hr >= start || hr < end);
}

function buildDates() {
  const daysAr = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
  const monthsAr = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
  const base = new Date();
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    const iso = d.toISOString().slice(0, 10);
    return {
      iso,
      label: i === 0 ? "اليوم" : i === 1 ? "غداً" : daysAr[d.getDay()],
      shortDate: `${d.getDate()} ${monthsAr[d.getMonth()]}`,
      full: `${daysAr[d.getDay()]} ${d.getDate()} ${monthsAr[d.getMonth()]}`
    };
  });
}

function showToast(msg) {
  const wrap = document.getElementById("toastWrap");
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(() => { el.remove(); }, 3000);
}

function copyText(txt, toastMsg) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(txt).then(() => showToast(toastMsg)).catch(() => showToast(toastMsg));
  } else {
    showToast(toastMsg);
  }
}

function buildQrSvg(seed) {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  const n = 9;
  let cells = "";
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const isCorner = (r < 3 && c < 3) || (r < 3 && c >= n - 3) || (r >= n - 3 && c < 3);
      const border = isCorner && (r === 0 || r === 2 || r === n - 1 || r === n - 3 || c === 0 || c === 2 || c === n - 1 || c === n - 3);
      const center = (r === 1 && c === 1) || (r === 1 && c === n - 2) || (r === n - 2 && c === 1);
      const bit = ((hash >>> ((r * n + c) % 28)) ^ (r * 7 + c * 13)) & 1;
      if (border || center || (!isCorner && bit)) cells += `<rect x="${c * 10}" y="${r * 10}" width="10" height="10" fill="#111"/>`;
    }
  }
  return `<svg viewBox="0 0 90 90" width="100%" height="100%">${cells}</svg>`;
}

function getRoom(id) {
  return state.rooms.find((r) => r.id === id) || state.rooms[0];
}

function getBookedSet(roomId) {
  return new Set(state.bookedMap[roomId] || []);
}

function computeTotals() {
  const room = getRoom(state.selectedRoomId);
  if (!room) return null;
  const hours = [...state.selectedHours].sort((a, b) => a - b);
  const mHrs = hours.filter(isMorningHour);
  const eHrs = hours.filter((h) => !isMorningHour(h));
  const morningCost = mHrs.length * room.morning_price;
  const eveningCost = eHrs.length * room.evening_price;
  const roomCost = morningCost + eveningCost;
  const savings = Math.max(0, mHrs.length * (room.evening_price - room.morning_price));

  let addonsCost = 0;
  Object.entries(state.addons).forEach(([id, qty]) => {
    const it = state.menu.find((m) => m.id === id);
    if (it && qty > 0) addonsCost += it.price * qty;
  });

  const total = roomCost + addonsCost;
  const depPct = Number(state.settings.deposit_percent ?? 25);
  const deposit = hours.length > 0 && depPct > 0
    ? Math.min(total, Math.max(30, Math.round((total * depPct) / 100)))
    : 0;
  const remaining = Math.max(0, total - deposit);

  return { room, hours, mHrs, eHrs, morningCost, eveningCost, roomCost, savings, addonsCost, total, depPct, deposit, remaining };
}

/* Theme */
function applyTheme(t) {
  document.documentElement.setAttribute("data-theme", t);
  document.getElementById("themeLabel").textContent = t === "obsidian" ? "كحلي × ذهبي" : "أسود × ذهبي";
  try { localStorage.setItem(THEME_KEY, t); } catch (_) {}
}
applyTheme((() => { try { return localStorage.getItem(THEME_KEY) || "obsidian"; } catch (_) { return "obsidian"; } })());
document.getElementById("themeToggleBtn").addEventListener("click", () => {
  const next = document.documentElement.getAttribute("data-theme") === "obsidian" ? "navy" : "obsidian";
  applyTheme(next);
  showToast(next === "navy" ? "تم التبديل لثيم كحلي × ذهبي" : "تم التبديل لثيم أسود × رمادي × ذهبي");
});

/* API Calls */
async function loadConfig() {
  const res = await fetch("/api/public/config");
  const data = await res.json();
  state.settings = data.settings;
  state.rooms = data.rooms;
  state.menu = data.menu;
  state.tournaments = data.tournaments;
  if (!state.rooms.some((r) => r.id === state.selectedRoomId) && state.rooms[0]) {
    state.selectedRoomId = state.rooms[0].id;
  }
  hydrateStaticSettings();
}

async function loadAvailability(dateIso) {
  const res = await fetch(`/api/availability?date=${encodeURIComponent(dateIso)}`);
  const data = await res.json();
  state.bookedMap = data.booked || {};
  const booked = getBookedSet(state.selectedRoomId);
  state.selectedHours = state.selectedHours.filter((h) => !booked.has(h));
  renderRooms();
  renderSlots();
  renderSummary();
}

function hydrateStaticSettings() {
  const s = state.settings;
  const waNum = String(s.whatsapp_number || "201211676789").replace(/\D/g, "");
  const waHref = `https://wa.me/${waNum}?text=${encodeURIComponent("أهلاً 1v1 PlayStation Lounge، عايز استفسر عن حجز روم PS5.")}`;
  ["heroWaBtn", "footerWaBtn", "floatWaBtn"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.href = waHref;
  });
  document.getElementById("footerWa").textContent = `WhatsApp: +${waNum}`;
  document.getElementById("footerInsta").textContent = `InstaPay / Wallet: ${s.instapay_handle || "01211676789"}`;
  document.getElementById("footerAddress").textContent = s.address || "";
  document.getElementById("footerHours").textContent = s.working_hours || "مفتوح 24 ساعة يومياً";

  const mPrice = s.morning_price_default || "120";
  const ePrice = s.evening_price_default || "160";
  const dPct = s.deposit_percent || "25";
  document.getElementById("heroMorningMetric").textContent = `${mPrice} ج.م`;
  document.getElementById("heroEveningMetric").textContent = `${ePrice} ج.م`;
  document.getElementById("heroDepositPct").textContent = dPct;
  document.getElementById("morningPriceLabel").textContent = `${mPrice} ج.م / ساعة`;
  document.getElementById("morningOldPrice").textContent = `${ePrice} ج.م`;
  document.getElementById("eveningPriceLabel").textContent = `${ePrice} ج.م / ساعة`;
  document.getElementById("morningDiscountBadge").textContent = `خصم ${s.morning_discount_percent || 25}%`;
  document.getElementById("morningWindowLabel").textContent = `من ${fmtHour(s.morning_start_hour)} حتى ${fmtHour(s.morning_end_hour)}`;
  document.getElementById("eveningWindowLabel").textContent = `من ${fmtHour(s.morning_end_hour)} حتى ${fmtHour(s.morning_start_hour)}`;
  document.querySelectorAll(".dep-pct-txt").forEach((el) => { el.textContent = `${dPct}%`; });
}

/* Renderers */
function renderRooms() {
  const grid = document.getElementById("roomsGrid");
  const filtered = state.roomFilter === "all" ? state.rooms : state.rooms.filter((r) => r.category === state.roomFilter);
  grid.className = "rooms-grid" + (state.roomFilter === "all" ? " show-all" : "");

  grid.innerHTML = filtered.map((r) => {
    const bookedCnt = getBookedSet(r.id).size;
    const freeCnt = 24 - bookedCnt;
    const pct = Math.round(((r.evening_price - r.morning_price) / Math.max(1, r.evening_price)) * 100);
    const badge = freeCnt === 0
      ? `<span class="tag tag-danger">ممتلئة</span>`
      : bookedCnt >= 10
        ? `<span class="tag tag-warn">متبقي ${freeCnt} س</span>`
        : `<span class="tag tag-ok">متاحة 24 ساعة</span>`;
    return `
      <article class="room-card">
        <div class="room-media">
          <img src="${escapeHtml(r.image_url)}" alt="${escapeHtml(r.name)}" loading="lazy" />
          <div class="room-media-overlay">
            <div class="room-top-badges">
              <span class="room-num">${escapeHtml(r.code)}</span>
              ${badge}
            </div>
            <div class="room-bottom-meta">
              <span>${escapeHtml(r.device)} • ${escapeHtml(r.screen)}</span>
              <span style="color: var(--gold-bright);">خصم صباحي ${pct}%</span>
            </div>
          </div>
        </div>
        <div class="room-body">
          <div class="room-title-row">
            <div>
              <h3 class="room-name">${escapeHtml(r.name)}</h3>
              <div class="room-sub">${escapeHtml(r.category_label)} • ${escapeHtml(r.capacity)}</div>
            </div>
            <span class="tag tag-muted">${escapeHtml(r.controllers)}</span>
          </div>
          <div class="specs-row">
            ${(r.features || []).map((f) => `<span class="spec-chip">${escapeHtml(f)}</span>`).join("")}
          </div>
          <div class="room-prices">
            <div class="r-price-box morning-box">
              <span class="r-price-label">صباحاً (خصم ${pct}%)</span>
              <div class="r-price-val tabular">${r.morning_price} <span>ج.م/س</span></div>
            </div>
            <div class="r-price-box">
              <span class="r-price-label">من بعد 4 م</span>
              <div class="r-price-val tabular">${r.evening_price} <span>ج.م/س</span></div>
            </div>
          </div>
          <button type="button" class="btn btn-gold btn-sm btn-block" data-book-room="${r.id}">احجز ${escapeHtml(r.name)}</button>
        </div>
      </article>
    `;
  }).join("");

  grid.querySelectorAll("[data-book-room]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.selectedRoomId = btn.dataset.bookRoom;
      const booked = getBookedSet(state.selectedRoomId);
      state.selectedHours = state.selectedHours.filter((h) => !booked.has(h));
      renderRoomSelector();
      renderSlots();
      renderSummary();
      document.getElementById("book").scrollIntoView({ behavior: "smooth" });
    });
  });
}

function renderDates() {
  const strip = document.getElementById("dateStrip");
  strip.innerHTML = state.dates.map((d) => `
    <button type="button" class="date-btn ${state.selectedDate === d.iso ? "active" : ""}" data-date="${d.iso}">
      <span class="d-day">${d.label}</span>
      <span class="d-num tabular">${d.shortDate}</span>
    </button>
  `).join("");
  const cur = state.dates.find((d) => d.iso === state.selectedDate);
  document.getElementById("selectedDateReadable").textContent = cur ? cur.full : state.selectedDate;
  strip.querySelectorAll("[data-date]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      state.selectedDate = btn.dataset.date;
      renderDates();
      await loadAvailability(state.selectedDate);
    });
  });
}

function renderRoomSelector() {
  const grid = document.getElementById("roomSelectGrid");
  grid.innerHTML = state.rooms.map((r) => `
    <button type="button" class="room-opt ${state.selectedRoomId === r.id ? "active" : ""}" data-pick-room="${r.id}">
      <span class="room-opt-num">${escapeHtml(r.code)}</span>
      <span class="room-opt-name">${escapeHtml(r.name)}</span>
      <span class="room-opt-meta tabular">${r.morning_price} / ${r.evening_price} ج.م</span>
    </button>
  `).join("");
  const cur = getRoom(state.selectedRoomId);
  if (cur) document.getElementById("selectedRoomBadge").textContent = `${cur.device} • ${cur.capacity}`;
  grid.querySelectorAll("[data-pick-room]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.selectedRoomId = btn.dataset.pickRoom;
      const booked = getBookedSet(state.selectedRoomId);
      state.selectedHours = state.selectedHours.filter((h) => !booked.has(h));
      renderRoomSelector();
      renderSlots();
      renderSummary();
    });
  });
}

function renderSlots() {
  const grid = document.getElementById("slotsGrid");
  const room = getRoom(state.selectedRoomId);
  if (!room) return;
  const booked = getBookedSet(room.id);

  grid.innerHTML = HOURS.map((h) => {
    const morning = isMorningHour(h);
    const isBooked = booked.has(h);
    const sel = state.selectedHours.includes(h);
    const price = morning ? room.morning_price : room.evening_price;
    return `
      <button type="button" class="slot-btn ${morning ? "morning" : ""} ${sel ? "selected" : ""}" data-hour="${h}" ${isBooked ? "disabled" : ""}>
        <span class="slot-time tabular">${fmtHour(h)}</span>
        <span class="slot-sub tabular">${isBooked ? "محجوز" : morning ? `${price} ج.م • صباحي` : `${price} ج.م`}</span>
      </button>
    `;
  }).join("");

  grid.querySelectorAll("[data-hour]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const h = Number(btn.dataset.hour);
      if (state.selectedHours.includes(h)) state.selectedHours = state.selectedHours.filter((x) => x !== h);
      else state.selectedHours.push(h);
      renderSlots();
      renderSummary();
    });
  });
}

function renderAddonsMini() {
  const grid = document.getElementById("addonsMiniGrid");
  const items = state.menu.slice(0, 6);
  grid.innerHTML = items.map((it) => {
    const qty = state.addons[it.id] || 0;
    return `
      <div class="addon-chip">
        <div class="addon-chip-info">
          <strong>${escapeHtml(it.name)}</strong>
          <span class="tabular">${it.price} ج.م</span>
        </div>
        <div class="qty-ctrl">
          <button type="button" class="qty-btn" data-dec="${it.id}">−</button>
          <span class="qty-val tabular">${qty}</span>
          <button type="button" class="qty-btn" data-inc="${it.id}">+</button>
        </div>
      </div>
    `;
  }).join("");
  grid.querySelectorAll("[data-inc]").forEach((b) => b.addEventListener("click", () => changeAddon(b.dataset.inc, 1)));
  grid.querySelectorAll("[data-dec]").forEach((b) => b.addEventListener("click", () => changeAddon(b.dataset.dec, -1)));
}

function changeAddon(id, delta) {
  const next = Math.max(0, Math.min(20, (state.addons[id] || 0) + delta));
  if (next === 0) delete state.addons[id];
  else state.addons[id] = next;
  renderAddonsMini();
  renderSummary();
}

function renderPayInfo() {
  const box = document.getElementById("payInfoBox");
  const refWrap = document.getElementById("refFieldWrap");
  if (state.payMethod === "instapay") {
    const val = state.settings.instapay_handle || "01211676789";
    box.innerHTML = `<span>حوّل مبلغ العربون على إنستا باي ثم اكتب رقم العملية:</span><div class="copy-row"><code>${escapeHtml(val)}</code><button type="button" class="btn btn-outline btn-sm" id="copyPayVal" style="padding:4px 10px;font-size:0.74rem;">نسخ</button></div>`;
    refWrap.style.display = "flex";
    document.getElementById("copyPayVal").onclick = () => copyText(val, `تم نسخ: ${val}`);
  } else if (state.payMethod === "wallet") {
    const val = state.settings.wallet_number || "01211676789";
    box.innerHTML = `<span>حوّل العربون على فودافون كاش / المحفظة ثم اكتب رقم المرجع:</span><div class="copy-row"><code>${escapeHtml(val)}</code><button type="button" class="btn btn-outline btn-sm" id="copyPayVal" style="padding:4px 10px;font-size:0.74rem;">نسخ</button></div>`;
    refWrap.style.display = "flex";
    document.getElementById("copyPayVal").onclick = () => copyText(val, `تم نسخ: ${val}`);
  } else {
    box.innerHTML = `<span style="color: var(--gold-bright);">سيتم حفظ حجزك مؤقتاً وإرسال الفاتورة عبر واتساب لإتمام العربون وتثبيت الروم.</span>`;
    refWrap.style.display = "none";
  }
}

function renderSummary() {
  const calc = computeTotals();
  if (!calc) return;
  const dateObj = state.dates.find((d) => d.iso === state.selectedDate);
  document.getElementById("sumRoom").textContent = `${calc.room.name} (${calc.room.device})`;
  document.getElementById("sumDate").textContent = dateObj ? `${dateObj.label} — ${dateObj.shortDate}` : state.selectedDate;
  document.getElementById("sumHours").textContent = calc.hours.length ? `${calc.hours.length} س (${fmtRange(calc.hours)})` : "0 ساعة";

  const tag = document.getElementById("summaryStatusTag");
  if (!calc.hours.length) { tag.className = "tag tag-muted"; tag.textContent = "اختر ساعاتك"; }
  else if (calc.mHrs.length && calc.eHrs.length) { tag.className = "tag tag-gold"; tag.textContent = "حساب مقسّم"; }
  else if (calc.mHrs.length) { tag.className = "tag tag-ok"; tag.textContent = "خصم الصباح 25%"; }
  else { tag.className = "tag tag-muted"; tag.textContent = "بعد 4 م"; }

  const splitLines = [];
  if (calc.mHrs.length) splitLines.push(`<div class="s-line"><span>صباحي (${calc.mHrs.length} س × ${calc.room.morning_price})</span><strong class="tabular">${money(calc.morningCost)}</strong></div>`);
  if (calc.eHrs.length) splitLines.push(`<div class="s-line"><span>بعد 4 م (${calc.eHrs.length} س × ${calc.room.evening_price})</span><strong class="tabular">${money(calc.eveningCost)}</strong></div>`);
  document.getElementById("sumSplitContainer").innerHTML = splitLines.join("");

  document.getElementById("sumAddonsLine").style.display = calc.addonsCost > 0 ? "flex" : "none";
  document.getElementById("sumAddonsFee").textContent = money(calc.addonsCost);
  document.getElementById("sumSavingsLine").style.display = calc.savings > 0 ? "flex" : "none";
  document.getElementById("sumSavingsVal").textContent = money(calc.savings);

  document.getElementById("sumTotal").textContent = money(calc.total);
  document.getElementById("sumDeposit").textContent = money(calc.deposit);
  document.getElementById("sumRemaining").textContent = money(calc.remaining);
  document.getElementById("confirmBookingBtn").disabled = calc.hours.length === 0;
}

function renderOffers() {
  const grid = document.getElementById("offersGrid");
  grid.innerHTML = OFFERS.map((o, i) => `
    <article class="offer-card">
      <div><span class="tag tag-gold">${o.tag}</span></div>
      <h3 style="font-size:1.05rem;font-weight:800;">${o.title}</h3>
      <p style="font-size:0.84rem;color:var(--text-muted);flex:1;">${o.desc}</p>
      <div class="offer-price tabular">${money(o.price)} ${o.old > o.price ? `<span>${money(o.old)}</span>` : ""}</div>
      <button type="button" class="btn btn-outline btn-sm btn-block" data-offer="${i}">تطبيق العرض</button>
    </article>
  `).join("");
  grid.querySelectorAll("[data-offer]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const o = OFFERS[Number(btn.dataset.offer)];
      state.selectedRoomId = o.roomId;
      const booked = getBookedSet(state.selectedRoomId);
      state.selectedHours = o.hours.filter((h) => !booked.has(h));
      state.addons = o.addons ? { ...o.addons } : {};
      document.getElementById("custNotes").value = o.title;
      renderRoomSelector();
      renderSlots();
      renderAddonsMini();
      renderSummary();
      document.getElementById("book").scrollIntoView({ behavior: "smooth" });
      showToast(`تم تجهيز ${o.title}`);
    });
  });
}

function renderGames() {
  const list = state.gameFilter === "all" ? GAMES : GAMES.filter((g) => g.cat === state.gameFilter);
  document.getElementById("gamesGrid").innerHTML = list.map((g) => `
    <div class="game-card"><span class="game-cat">${g.cat}</span><strong class="game-name">${g.name}</strong><span class="game-mode">${g.mode}</span></div>
  `).join("");
}

function renderTournaments() {
  const grid = document.getElementById("tournGrid");
  grid.innerHTML = state.tournaments.map((t) => `
    <article class="tourn-card">
      <span class="tag tag-gold" style="align-self:flex-start;">${escapeHtml(t.day_label)}</span>
      <h3 style="font-size:1.12rem;font-weight:800;">${escapeHtml(t.title)}</h3>
      <div class="tourn-meta">
        <div><span>الاشتراك</span><strong class="tabular">${t.fee} ج.م</strong></div>
        <div><span>الجائزة</span><strong>${escapeHtml(t.prize)}</strong></div>
      </div>
      <p style="font-size:0.8rem;color:var(--text-muted);">متبقي ${t.spots_left} مكان من أصل ${t.max_spots}</p>
      <button type="button" class="btn btn-outline btn-sm btn-block" data-tourn="${t.id}" ${t.spots_left === 0 ? "disabled" : ""}>${t.spots_left === 0 ? "مكتملة" : "سجّل الآن"}</button>
    </article>
  `).join("");
  grid.querySelectorAll("[data-tourn]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const t = state.tournaments.find((x) => x.id === btn.dataset.tourn);
      state.activeTournament = t;
      document.getElementById("tournModalSub").textContent = `${t.title} • ${t.day_label} • الاشتراك ${t.fee} ج.م`;
      openModal("tournModal");
    });
  });
}

function renderMenu() {
  const grid = document.getElementById("menuGrid");
  const list = state.menu.filter((m) => m.category === state.menuCat);
  grid.innerHTML = list.map((it) => `
    <div class="menu-item">
      <div><div class="menu-item-name">${escapeHtml(it.name)}</div><div class="menu-item-note">${escapeHtml(it.note)}</div></div>
      <div style="display:flex;align-items:center;gap:10px;">
        <span class="menu-price tabular">${it.price} ج.م</span>
        <button type="button" class="btn btn-outline btn-sm" data-madd="${it.id}" style="padding:6px 12px;">+ أضف</button>
      </div>
    </div>
  `).join("");
  grid.querySelectorAll("[data-madd]").forEach((b) => {
    b.addEventListener("click", () => {
      changeAddon(b.dataset.madd, 1);
      showToast("تمت الإضافة لملخص حجزك");
    });
  });
}

function renderFaq() {
  const el = document.getElementById("faqList");
  el.innerHTML = FAQS.map((f, i) => `
    <div class="faq-item ${i === 0 ? "open" : ""}">
      <button type="button" class="faq-q"><span>${f.q}</span><span class="plus">+</span></button>
      <div class="faq-a">${f.a}</div>
    </div>
  `).join("");
  el.querySelectorAll(".faq-q").forEach((b) => b.addEventListener("click", () => b.parentElement.classList.toggle("open")));
}

function openModal(id) { document.getElementById(id).classList.add("open"); document.body.style.overflow = "hidden"; }
function closeModal(id) {
  document.getElementById(id).classList.remove("open");
  if (!document.querySelector(".overlay.open")) document.body.style.overflow = "";
}

function showTicketModal(payload) {
  const b = payload.booking;
  const r = payload.room;
  state.lastInvoice = payload;
  document.getElementById("ticketBody").innerHTML = `
    <div class="ticket">
      <div class="ticket-top">
        <div>
          <span style="font-size:0.72rem;color:var(--text-muted);">كود الفاتورة</span>
          <div class="ticket-code">#${escapeHtml(b.code)}</div>
        </div>
        <div class="qr-box">${buildQrSvg(b.code)}</div>
      </div>
      <div class="ticket-grid">
        <div><span>العميل</span><strong>${escapeHtml(b.customer_name)}</strong></div>
        <div><span>الموبايل</span><strong class="tabular" dir="ltr">${escapeHtml(b.customer_phone)}</strong></div>
        <div><span>الروم</span><strong>${escapeHtml(r.code)} — ${escapeHtml(r.name)} (${escapeHtml(r.device)})</strong></div>
        <div><span>اليوم</span><strong class="tabular">${escapeHtml(b.booking_date)}</strong></div>
        <div style="grid-column:1/-1;"><span>الوقت</span><strong class="tabular">${escapeHtml(b.time_label)} (${b.hours.length} ساعة)</strong></div>
        <div><span>الإجمالي</span><strong class="tabular">${money(b.total)}</strong></div>
        <div><span>العربون (${b.deposit_percent}%)</span><strong class="tabular" style="color:var(--ok);">${money(b.deposit)}</strong></div>
        <div style="grid-column:1/-1;border-top:1px solid var(--border-soft);padding-top:8px;">
          <span>المتبقي عند الوصول</span>
          <strong class="tabular" style="color:var(--gold-bright);font-size:1.12rem;">${money(b.remaining)}</strong>
        </div>
      </div>
    </div>
  `;
  document.getElementById("ticketWaBtn").href = payload.whatsappUrl;
  document.getElementById("ticketPrintLink").href = payload.invoiceUrl;
  openModal("ticketModal");
}

function pickPeriod(morning) {
  const booked = getBookedSet(state.selectedRoomId);
  const pool = morning ? [12, 13, 14, 15, 10, 11, 9, 8, 7, 6, 5, 4] : [20, 21, 18, 19, 16, 17, 22, 23, 0, 1, 2, 3];
  const free = pool.filter((h) => !booked.has(h));
  state.selectedHours = free.slice(0, 2).sort((a, b) => a - b);
  renderSlots();
  renderSummary();
}

/* Events */
document.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => closeModal(b.dataset.close)));
document.querySelectorAll(".overlay").forEach((ov) => ov.addEventListener("click", (e) => { if (e.target === ov) closeModal(ov.id); }));
document.getElementById("mobileMenuBtn").addEventListener("click", () => document.getElementById("mobileNav").classList.toggle("open"));
document.querySelectorAll("#mobileNav a").forEach((a) => a.addEventListener("click", () => document.getElementById("mobileNav").classList.remove("open")));

document.querySelectorAll("#roomFilterPills .pill").forEach((p) => p.addEventListener("click", () => {
  document.querySelectorAll("#roomFilterPills .pill").forEach((x) => x.classList.remove("active"));
  p.classList.add("active");
  state.roomFilter = p.dataset.filter;
  renderRooms();
}));
document.querySelectorAll("#gameFilterPills .pill").forEach((p) => p.addEventListener("click", () => {
  document.querySelectorAll("#gameFilterPills .pill").forEach((x) => x.classList.remove("active"));
  p.classList.add("active");
  state.gameFilter = p.dataset.gcat;
  renderGames();
}));
document.querySelectorAll("#menuTabs .pill").forEach((p) => p.addEventListener("click", () => {
  document.querySelectorAll("#menuTabs .pill").forEach((x) => x.classList.remove("active"));
  p.classList.add("active");
  state.menuCat = p.dataset.mcat;
  renderMenu();
}));

document.getElementById("quickMorningPickBtn").addEventListener("click", () => { pickPeriod(true); showToast("تم اختيار ساعتين صباحي (120 ج.م)"); });
document.getElementById("quickEveningPickBtn").addEventListener("click", () => { pickPeriod(false); showToast("تم اختيار ساعتين بعد الساعة 4 م (160 ج.م)"); });
document.getElementById("jumpMorningBtn").addEventListener("click", () => { pickPeriod(true); document.getElementById("book").scrollIntoView({ behavior: "smooth" }); });
document.getElementById("morningCtaBtn").addEventListener("click", () => pickPeriod(true));
document.getElementById("eveningCtaBtn").addEventListener("click", () => pickPeriod(false));
document.getElementById("clearSlotsBtn").addEventListener("click", () => { state.selectedHours = []; renderSlots(); renderSummary(); });

document.querySelectorAll("#payMethods .pay-tab").forEach((tab) => tab.addEventListener("click", () => {
  document.querySelectorAll("#payMethods .pay-tab").forEach((x) => x.classList.remove("active"));
  tab.classList.add("active");
  state.payMethod = tab.dataset.pay;
  renderPayInfo();
}));

document.getElementById("confirmBookingBtn").addEventListener("click", async () => {
  const btn = document.getElementById("confirmBookingBtn");
  const name = document.getElementById("custName").value.trim();
  const phone = document.getElementById("custPhone").value.trim();
  const notes = document.getElementById("custNotes").value.trim();
  const payRef = document.getElementById("payRef").value.trim();
  const agree = document.getElementById("policyAgree").checked;

  if (!state.selectedHours.length) return showToast("اختر ساعة واحدة على الأقل");
  if (name.length < 2) return showToast("اكتب الاسم بالكامل");
  if (phone.replace(/\D/g, "").length < 10) return showToast("اكتب رقم موبايل صحيح");
  if (state.payMethod !== "cash" && payRef.length < 3) return showToast("اكتب رقم عملية التحويل أو آخر 4 أرقام");
  if (!agree) return showToast("وافق على سياسة العربون والإلغاء أولاً");

  btn.disabled = true;
  btn.textContent = "جاري حفظ الحجز...";
  try {
    const res = await fetch("/api/bookings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        date: state.selectedDate,
        roomId: state.selectedRoomId,
        hours: state.selectedHours,
        mode: "duo",
        addons: state.addons,
        name,
        phone,
        notes,
        payMethod: state.payMethod,
        payRef: state.payMethod === "cash" ? "WHATSAPP" : payRef
      })
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "تعذر إتمام الحجز");
      await loadAvailability(state.selectedDate);
      return;
    }
    state.selectedHours = [];
    state.addons = {};
    document.getElementById("payRef").value = "";
    document.getElementById("custNotes").value = "";
    document.getElementById("policyAgree").checked = false;
    await loadAvailability(state.selectedDate);
    renderAddonsMini();
    showTicketModal(data);
    showToast(`تم حفظ الحجز #${data.booking.code} بنجاح`);
  } catch (_) {
    showToast("خطأ في الاتصال بالسيرفر");
  } finally {
    btn.disabled = state.selectedHours.length === 0;
    btn.textContent = "تأكيد الحجز وإصدار الفاتورة";
  }
});

document.getElementById("shareInvoiceBtn").addEventListener("click", async () => {
  if (!state.lastInvoice) return;
  const { invoiceText, invoiceUrl } = state.lastInvoice;
  if (navigator.share) {
    try {
      await navigator.share({ title: `فاتورة 1v1`, text: invoiceText, url: location.origin + invoiceUrl });
      return;
    } catch (_) {}
  }
  copyText(invoiceText, "تم نسخ نص الفاتورة للإرسال");
});

document.getElementById("openLookupBtn").addEventListener("click", () => openModal("lookupModal"));
document.getElementById("lookupSubmitBtn").addEventListener("click", async () => {
  const code = document.getElementById("lookupCode").value.trim();
  const phone = document.getElementById("lookupPhone").value.trim();
  const res = await fetch(`/api/bookings/lookup?code=${encodeURIComponent(code)}&phone=${encodeURIComponent(phone)}`);
  const data = await res.json();
  const box = document.getElementById("lookupResults");
  if (!res.ok) { box.innerHTML = `<p style="color:var(--danger);font-size:0.86rem;">${escapeHtml(data.error)}</p>`; return; }
  if (!data.bookings.length) { box.innerHTML = `<p style="color:var(--text-muted);font-size:0.86rem;">لم يتم العثور على حجوزات مطابقة.</p>`; return; }

  const statusAr = { pending_deposit: "بانتظار مراجعة العربون", confirmed: "مؤكد", checked_in: "داخل الروم", completed: "مكتمل", cancelled: "ملغي" };
  box.innerHTML = data.bookings.map((b) => `
    <div style="background:var(--surface-2);border:1px solid var(--border);border-radius:12px;padding:13px;display:grid;gap:7px;">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong class="tabular" style="color:var(--gold-bright);">#${escapeHtml(b.code)}</strong>
        <span class="tag ${b.status === "cancelled" ? "tag-danger" : b.status === "confirmed" ? "tag-ok" : "tag-warn"}">${statusAr[b.status] || b.status}</span>
      </div>
      <div style="font-size:0.84rem;" class="tabular">${escapeHtml(b.booking_date)} • ${escapeHtml(b.time_label)} • الإجمالي ${money(b.total)}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <a href="/invoice.html?code=${encodeURIComponent(b.code)}" target="_blank" class="btn btn-gold btn-sm">فتح / طباعة الفاتورة</a>
        ${b.status !== "cancelled" && b.status !== "completed" ? `<button type="button" class="btn btn-danger btn-sm" data-cancel="${escapeHtml(b.code)}">إلغاء الحجز</button>` : ""}
      </div>
    </div>
  `).join("");

  box.querySelectorAll("[data-cancel]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const p = phone || prompt("اكتب رقم الموبايل المسجل بالحجز لتأكيد الإلغاء:") || "";
      const r = await fetch(`/api/bookings/${encodeURIComponent(btn.dataset.cancel)}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: p })
      });
      const d = await r.json();
      if (!r.ok) return showToast(d.error || "فشل الإلغاء");
      showToast(`تم إلغاء الحجز #${d.code}`);
      document.getElementById("lookupSubmitBtn").click();
      await loadAvailability(state.selectedDate);
    });
  });
});

document.getElementById("submitTournBtn").addEventListener("click", async () => {
  if (!state.activeTournament) return;
  const name = document.getElementById("tournPlayerName").value.trim();
  const phone = document.getElementById("tournPhone").value.trim();
  const gamertag = document.getElementById("tournTag").value.trim();
  const res = await fetch(`/api/tournaments/${encodeURIComponent(state.activeTournament.id)}/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, phone, gamertag })
  });
  const data = await res.json();
  if (!res.ok) return showToast(data.error || "تعذر التسجيل");
  closeModal("tournModal");
  document.getElementById("tournPlayerName").value = "";
  document.getElementById("tournPhone").value = "";
  document.getElementById("tournTag").value = "";
  await loadConfig();
  renderTournaments();
  showToast("تم تسجيلك في البطولة وحفظ بياناتك بنجاح");
});

/* Boot */
(async function init() {
  state.dates = buildDates();
  state.selectedDate = state.dates[0].iso;
  renderDates();
  renderGames();
  renderFaq();
  renderOffers();
  try {
    await loadConfig();
    renderRoomSelector();
    renderAddonsMini();
    renderPayInfo();
    renderTournaments();
    renderMenu();
    await loadAvailability(state.selectedDate);
  } catch (_) {
    showToast("تعذر تحميل البيانات من السيرفر");
  }
})();
