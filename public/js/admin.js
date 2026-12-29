"use strict";

const THEME_KEY = "onevone_theme_v2";
const state = {
  date: new Date().toISOString().slice(0, 10),
  rooms: [],
  menu: [],
  settings: {}
};

function escapeHtml(s) {
  return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function money(n) { return `${Math.round(Number(n) || 0).toLocaleString("en-US")} ج.م`; }
function toast(msg) {
  const wrap = document.getElementById("toastWrap");
  const el = document.createElement("div");
  el.className = "toast"; el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(() => el.remove(), 2800);
}

const statusAr = {
  pending_deposit: "انتظار العربون",
  confirmed: "مؤكد",
  checked_in: "داخل الروم",
  completed: "مكتمل",
  cancelled: "ملغي"
};

function applyTheme(t) {
  document.documentElement.setAttribute("data-theme", t);
  document.getElementById("themeLabel").textContent = t === "obsidian" ? "كحلي × ذهبي" : "أسود × ذهبي";
  try { localStorage.setItem(THEME_KEY, t); } catch (_) {}
}
applyTheme((() => { try { return localStorage.getItem(THEME_KEY) || "obsidian"; } catch (_) { return "obsidian"; } })());
document.getElementById("themeToggleBtn").addEventListener("click", () => {
  applyTheme(document.documentElement.getAttribute("data-theme") === "obsidian" ? "navy" : "obsidian");
});

function showAuth(loggedIn) {
  document.getElementById("loginView").style.display = loggedIn ? "none" : "block";
  document.getElementById("dashView").style.display = loggedIn ? "block" : "none";
  document.getElementById("logoutBtn").style.display = loggedIn ? "inline-flex" : "none";
}

async function api(url, opts = {}) {
  const res = await fetch(url, { headers: { "Content-Type": "application/json" }, ...opts });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && url !== "/api/admin/login") {
    showAuth(false);
    throw new Error("unauthorized");
  }
  if (!res.ok) throw new Error(data.error || "خطأ غير متوقع");
  return data;
}

async function loadAll() {
  const [dash, settingsData] = await Promise.all([
    api(`/api/admin/dashboard?date=${encodeURIComponent(state.date)}`),
    api("/api/admin/settings")
  ]);
  state.rooms = settingsData.rooms;
  state.menu = settingsData.menu;
  state.settings = settingsData.settings;
  const tgBadge = document.getElementById("tgStatusBadge");
  if (tgBadge) {
    tgBadge.className = settingsData.telegramConfigured ? "tag tag-ok" : "tag tag-warn";
    tgBadge.textContent = settingsData.telegramConfigured ? "مفعّل وجاهز" : "بانتظار التوكن على السيرفر";
  }

  const k = dash.kpis;
  document.getElementById("adminKpis").innerHTML = `
    <div class="kpi-box"><span>إشغال اليوم (24 س)</span><strong class="tabular">${k.occupancyPercent}%</strong></div>
    <div class="kpi-box"><span>بانتظار مراجعة العربون</span><strong class="tabular" style="color:var(--warn);">${k.pendingCount}</strong></div>
    <div class="kpi-box"><span>إجمالي الإيراد المتوقع</span><strong class="tabular">${money(k.expectedRevenue)}</strong></div>
    <div class="kpi-box"><span>العربون المؤكد</span><strong class="tabular" style="color:var(--ok);">${money(k.confirmedDeposits)}</strong></div>
  `;

  document.getElementById("roomsBoard").innerHTML = dash.roomStats.map((r) => `
    <div class="board-room">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong style="color:var(--gold-bright);direction:ltr;">${escapeHtml(r.code)}</strong>
        <span class="tag tag-muted tabular">${r.bookedHours}/24</span>
      </div>
      <div style="font-weight:800;margin-top:2px;">${escapeHtml(r.name)} (${escapeHtml(r.device)})</div>
      <div style="font-size:0.78rem;color:var(--text-muted);" class="tabular">دخل اليوم: ${money(r.revenue)}</div>
      <div class="mini-hours">
        ${Array.from({ length: 24 }, (_, h) => `<span class="mh ${r.hoursList.includes(h) ? "booked" : ""}">${h}</span>`).join("")}
      </div>
    </div>
  `).join("");

  renderRoomsEditor();
  renderMenuEditor();
  renderSettingsForm();
  await loadBookings();
  await loadTournRegs();
}

async function loadBookings() {
  const q = document.getElementById("filterSearch").value.trim();
  const status = document.getElementById("filterStatus").value;
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (status) params.set("status", status);
  const data = await api(`/api/admin/bookings?${params.toString()}`);
  const roomMap = new Map(state.rooms.map((r) => [r.id, r]));

  const tbody = document.getElementById("adminBookingsBody");
  if (!data.bookings.length) {
    tbody.innerHTML = `<tr><td colspan="10" style="text-align:center;color:var(--text-muted);padding:24px;">لا توجد حجوزات مطابقة.</td></tr>`;
    return;
  }

  tbody.innerHTML = data.bookings.map((b) => {
    const r = roomMap.get(b.room_id);
    const waCust = String(b.customer_phone || "").replace(/\D/g, "");
    const waPhone = waCust.startsWith("20") ? waCust : `2${waCust}`;
    const msg = `أهلاً ${b.customer_name}، فاتورة حجزك في 1v1 كود #${b.code} ليوم ${b.booking_date} (${b.time_label}) — الإجمالي ${b.total} ج.م، العربون ${b.deposit} ج.م، المتبقي ${b.remaining} ج.م.`;
    return `
      <tr>
        <td class="tabular" style="color:var(--gold-bright);font-weight:800;">#${escapeHtml(b.code)}</td>
        <td><strong>${escapeHtml(b.customer_name)}</strong><br/><span style="color:var(--text-muted);" dir="ltr">${escapeHtml(b.customer_phone)}</span></td>
        <td>${r ? escapeHtml(r.name) : b.room_id}</td>
        <td class="tabular">${escapeHtml(b.booking_date)}<br/>${escapeHtml(b.time_label)}</td>
        <td class="tabular">${money(b.total)}</td>
        <td class="tabular" style="color:var(--ok);">${money(b.deposit)}</td>
        <td class="tabular">${money(b.remaining)}</td>
        <td class="tabular">${escapeHtml(b.pay_ref || "—")}</td>
        <td>
          <select class="select" style="padding:5px 8px;font-size:0.76rem;min-width:120px;" data-status-id="${b.id}">
            ${Object.entries(statusAr).map(([k, v]) => `<option value="${k}" ${b.status === k ? "selected" : ""}>${v}</option>`).join("")}
          </select>
        </td>
        <td style="white-space:nowrap;">
          <a href="/invoice.html?code=${encodeURIComponent(b.code)}" target="_blank" class="btn btn-outline btn-sm" style="padding:5px 8px;">فاتورة</a>
          <a href="https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}" target="_blank" class="btn btn-wa btn-sm" style="padding:5px 8px;">واتساب</a>
        </td>
      </tr>
    `;
  }).join("");

  tbody.querySelectorAll("[data-status-id]").forEach((sel) => {
    sel.addEventListener("change", async () => {
      try {
        await api(`/api/admin/bookings/${sel.dataset.statusId}/status`, {
          method: "PATCH",
          body: JSON.stringify({ status: sel.value })
        });
        toast("تم تحديث حالة الحجز");
        await loadAll();
      } catch (e) { toast(e.message); }
    });
  });
}

function renderRoomsEditor() {
  const wrap = document.getElementById("roomsEditList");
  wrap.innerHTML = state.rooms.map((r) => `
    <div style="background:var(--bg-elevated);border:1px solid var(--border);border-radius:12px;padding:14px;display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px;align-items:end;">
      <div class="field"><label>${escapeHtml(r.code)} — الاسم</label><input class="input" data-r-name="${r.id}" value="${escapeHtml(r.name)}" /></div>
      <div class="field"><label>الجهاز</label><input class="input" data-r-dev="${r.id}" value="${escapeHtml(r.device)}" /></div>
      <div class="field"><label>الشاشة</label><input class="input" data-r-scr="${r.id}" value="${escapeHtml(r.screen)}" /></div>
      <div class="field"><label>صباحي (ج.م)</label><input class="input tabular" type="number" data-r-mp="${r.id}" value="${r.morning_price}" /></div>
      <div class="field"><label>بعد 4 م (ج.م)</label><input class="input tabular" type="number" data-r-ep="${r.id}" value="${r.evening_price}" /></div>
      <button type="button" class="btn btn-gold btn-sm" data-save-room="${r.id}">حفظ</button>
    </div>
  `).join("");

  wrap.querySelectorAll("[data-save-room]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.saveRoom;
      try {
        await api(`/api/admin/rooms/${id}`, {
          method: "PATCH",
          body: JSON.stringify({
            name: wrap.querySelector(`[data-r-name="${id}"]`).value,
            device: wrap.querySelector(`[data-r-dev="${id}"]`).value,
            screen: wrap.querySelector(`[data-r-scr="${id}"]`).value,
            morning_price: wrap.querySelector(`[data-r-mp="${id}"]`).value,
            evening_price: wrap.querySelector(`[data-r-ep="${id}"]`).value
          })
        });
        toast("تم حفظ بيانات الروم");
        await loadAll();
      } catch (e) { toast(e.message); }
    });
  });

  document.getElementById("wiRoom").innerHTML = state.rooms.map((r) => `<option value="${r.id}">${escapeHtml(r.code)} — ${escapeHtml(r.name)}</option>`).join("");
}

function renderMenuEditor() {
  document.getElementById("adminMenuList").innerHTML = state.menu.map((m) => `
    <div class="menu-item">
      <div><div class="menu-item-name">${escapeHtml(m.name)} (${escapeHtml(m.category)})</div><div class="menu-item-note">${escapeHtml(m.note)}</div></div>
      <div style="display:flex;gap:8px;align-items:center;">
        <span class="menu-price tabular">${m.price} ج.م</span>
        <button type="button" class="btn btn-danger btn-sm" style="padding:5px 9px;" data-del-menu="${m.id}">حذف</button>
      </div>
    </div>
  `).join("");
  document.querySelectorAll("[data-del-menu]").forEach((b) => {
    b.addEventListener("click", async () => {
      await api(`/api/admin/menu/${b.dataset.delMenu}`, { method: "DELETE" });
      toast("تم حذف الصنف");
      await loadAll();
    });
  });
}

async function loadTournRegs() {
  const data = await api("/api/admin/tournaments/registrations");
  const tbody = document.getElementById("tournRegsBody");
  if (!data.registrations.length) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:20px;">لا توجد تسجيلات بعد.</td></tr>`;
    return;
  }
  tbody.innerHTML = data.registrations.map((r) => `
    <tr>
      <td>${escapeHtml(r.tournament_title)}</td>
      <td>${escapeHtml(r.player_name)}</td>
      <td class="tabular" dir="ltr">${escapeHtml(r.phone)}</td>
      <td>${escapeHtml(r.gamertag || "—")}</td>
      <td class="tabular">${escapeHtml(r.created_at)}</td>
    </tr>
  `).join("");
}

function renderSettingsForm() {
  const fields = [
    ["brand_name", "اسم البراند"],
    ["whatsapp_number", "رقم واتساب الفرع (بدون +)"],
    ["instapay_handle", "عنوان إنستا باي"],
    ["wallet_number", "رقم فودافون كاش"],
    ["address", "عنوان الفرع"],
    ["working_hours", "مواعيد العمل"],
    ["morning_start_hour", "بداية الصباح (0–23)"],
    ["morning_end_hour", "نهاية الصباح (مثلاً 16 = 4 م)"],
    ["morning_price_default", "سعر الصباح المعروض (ج.م)"],
    ["evening_price_default", "السعر بعد 4 م المعروض (ج.م)"],
    ["morning_discount_percent", "نسبة خصم الصباح (%)"],
    ["deposit_percent", "نسبة العربون المطلوب (%)"]
  ];
  document.getElementById("settingsForm").innerHTML = fields.map(([k, lbl]) => `
    <div class="field"><label>${lbl}</label><input class="input" data-set="${k}" value="${escapeHtml(state.settings[k] || "")}" /></div>
  `).join("");
}

/* Events */
document.getElementById("loginSubmitBtn").addEventListener("click", async () => {
  const username = document.getElementById("loginUser").value.trim();
  const password = document.getElementById("loginPass").value;
  const errEl = document.getElementById("loginErr");
  errEl.textContent = "";
  try {
    await api("/api/admin/login", { method: "POST", body: JSON.stringify({ username, password }) });
    showAuth(true);
    await loadAll();
  } catch (e) { errEl.textContent = e.message; }
});
document.getElementById("loginPass").addEventListener("keydown", (e) => { if (e.key === "Enter") document.getElementById("loginSubmitBtn").click(); });
document.getElementById("logoutBtn").addEventListener("click", async () => {
  await api("/api/admin/logout", { method: "POST" });
  showAuth(false);
});

document.querySelectorAll("#adminTabs .pill").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("#adminTabs .pill").forEach((x) => x.classList.remove("active"));
    btn.classList.add("active");
    ["bookings", "board", "rooms", "menu", "tourn", "settings"].forEach((id) => {
      document.getElementById(`tab-${id}`).style.display = id === btn.dataset.tab ? "block" : "none";
    });
  });
});

document.getElementById("dashDateInput").value = state.date;
document.getElementById("dashDateInput").addEventListener("change", async (e) => { state.date = e.target.value; await loadAll(); });
document.getElementById("refreshBookingsBtn").addEventListener("click", loadBookings);
document.getElementById("filterStatus").addEventListener("change", loadBookings);

document.getElementById("addMenuBtn").addEventListener("click", async () => {
  const name = document.getElementById("newMenuName").value.trim();
  const category = document.getElementById("newMenuCat").value;
  const price = document.getElementById("newMenuPrice").value;
  const note = document.getElementById("newMenuNote").value.trim();
  try {
    await api("/api/admin/menu", { method: "POST", body: JSON.stringify({ name, category, price, note }) });
    document.getElementById("newMenuName").value = "";
    document.getElementById("newMenuNote").value = "";
    toast("تمت إضافة الصنف للمنيو");
    await loadAll();
  } catch (e) { toast(e.message); }
});

document.getElementById("saveSettingsBtn").addEventListener("click", async () => {
  const body = {};
  document.querySelectorAll("[data-set]").forEach((inp) => { body[inp.dataset.set] = inp.value; });
  try {
    await api("/api/admin/settings", { method: "PATCH", body: JSON.stringify(body) });
    toast("تم حفظ الإعدادات وتحديث الموقع فوراً");
    await loadAll();
  } catch (e) { toast(e.message); }
});

document.getElementById("testTelegramBtn").addEventListener("click", async () => {
  const btn = document.getElementById("testTelegramBtn");
  btn.disabled = true;
  try {
    await api("/api/admin/telegram/test", { method: "POST" });
    toast("تم إرسال رسالة الاختبار إلى تيليجرام بنجاح");
  } catch (e) {
    toast(e.message);
  } finally {
    btn.disabled = false;
  }
});

document.getElementById("openWalkinBtn").addEventListener("click", () => {
  document.getElementById("wiDate").value = state.date;
  document.getElementById("walkinModal").classList.add("open");
});
document.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => document.getElementById(b.dataset.close).classList.remove("open")));

document.getElementById("submitWalkinBtn").addEventListener("click", async () => {
  const start = Number(document.getElementById("wiStart").value);
  const dur = Math.max(1, Math.min(12, Number(document.getElementById("wiDur").value)));
  const hours = Array.from({ length: dur }, (_, i) => (start + i) % 24);
  try {
    const res = await api("/api/admin/bookings/walkin", {
      method: "POST",
      body: JSON.stringify({
        roomId: document.getElementById("wiRoom").value,
        date: document.getElementById("wiDate").value,
        name: document.getElementById("wiName").value,
        phone: document.getElementById("wiPhone").value,
        hours,
        payMethod: "cash"
      })
    });
    document.getElementById("walkinModal").classList.remove("open");
    toast(`تم إضافة الحجز #${res.booking.code}`);
    await loadAll();
    window.open(res.invoiceUrl, "_blank");
  } catch (e) { toast(e.message); }
});

/* Init session check */
(async () => {
  try {
    await api("/api/admin/me");
    showAuth(true);
    await loadAll();
  } catch (_) {
    showAuth(false);
  }
})();
