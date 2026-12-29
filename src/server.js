"use strict";

const path = require("node:path");
const crypto = require("node:crypto");
const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const {
  db,
  verifyPassword,
  getSettingsMap,
  getRooms,
  getMenu,
  getTournaments,
  hydrateBooking
} = require("./db");
const { calculateBooking, buildInvoiceText } = require("./pricing");
const {
  isTelegramConfigured,
  sendTelegramMessage,
  formatNewBookingAlert,
  formatCancelAlert,
  formatTournamentAlert
} = require("./notify");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, "..", "public");
const SESSION_COOKIE = "onevone_sid";
const VALID_STATUSES = new Set(["pending_deposit", "confirmed", "checked_in", "completed", "cancelled"]);
const VALID_PAY_METHODS = new Set(["instapay", "wallet", "card", "cash"]);

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:"],
      connectSrc: ["'self'"],
      fontSrc: ["'self'", "data:"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"]
    }
  }
}));
app.use(express.json({ limit: "256kb" }));

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false
});
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "محاولات تسجيل دخول كثيرة، جرّب بعد قليل" }
});
app.use("/api/", apiLimiter);

function parseCookies(req) {
  const header = req.headers.cookie || "";
  const out = {};
  header.split(";").forEach((part) => {
    const idx = part.indexOf("=");
    if (idx === -1) return;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    out[k] = decodeURIComponent(v);
  });
  return out;
}

function isHttpsRequest(req) {
  return req.secure || String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim() === "https";
}

function getBaseUrl(req) {
  if (process.env.PUBLIC_BASE_URL) return process.env.PUBLIC_BASE_URL.replace(/\/+$/, "");
  const proto = isHttpsRequest(req) ? "https" : req.protocol;
  return `${proto}://${req.get("host")}`;
}

function isValidDate(str) {
  return typeof str === "string" && /^\d{4}-\d{2}-\d{2}$/.test(str);
}

function cleanPhone(str) {
  return String(str || "").replace(/\D/g, "").slice(0, 15);
}

function generateBookingCode() {
  for (let i = 0; i < 10; i++) {
    const num = crypto.randomInt(1000, 9999);
    const code = `1V1-${num}`;
    const exists = db.prepare("SELECT 1 FROM bookings WHERE code = ?").get(code);
    if (!exists) return code;
  }
  return `1V1-${Date.now().toString().slice(-5)}`;
}

function getBookedHoursMap(dateIso) {
  const rows = db.prepare(`
    SELECT room_id, hours_json, status
    FROM bookings
    WHERE booking_date = ? AND status != 'cancelled'
  `).all(dateIso);
  const map = {};
  for (const row of rows) {
    if (!map[row.room_id]) map[row.room_id] = [];
    const hrs = JSON.parse(row.hours_json || "[]");
    for (const h of hrs) {
      if (!map[row.room_id].includes(h)) map[row.room_id].push(h);
    }
  }
  return map;
}

function runBookingTransaction({
  roomId,
  date,
  hours,
  mode,
  addons,
  name,
  phone,
  notes,
  payMethod,
  payRef,
  status,
  source
}) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const room = db.prepare("SELECT * FROM rooms WHERE id = ? AND is_active = 1").get(roomId);
    if (!room) throw Object.assign(new Error("الروم غير متاحة حالياً"), { status: 400 });

    const settings = getSettingsMap();
    const menuItems = getMenu(false);
    const menuMap = new Map(menuItems.map((m) => [m.id, m]));

    const calc = calculateBooking({ room, hours, mode, addons, menuMap, settings });

    // Check conflicts atomically inside transaction
    const existing = db.prepare(`
      SELECT hours_json FROM bookings
      WHERE booking_date = ? AND room_id = ? AND status != 'cancelled'
    `).all(date, roomId);

    const occupied = new Set();
    for (const row of existing) {
      for (const h of JSON.parse(row.hours_json || "[]")) occupied.add(Number(h));
    }
    const conflict = calc.hours.find((h) => occupied.has(h));
    if (conflict !== undefined) {
      throw Object.assign(new Error("بعض الساعات المختارة تم حجزها للتو، اختار ساعات أخرى"), { status: 409 });
    }

    const code = generateBookingCode();
    const info = db.prepare(`
      INSERT INTO bookings (
        code, room_id, booking_date, hours_json, time_label,
        morning_hours_count, evening_hours_count, morning_price, evening_price,
        morning_cost, evening_cost, room_cost, savings,
        mode, multi_fee, addons_json, addons_cost,
        total, deposit_percent, deposit, remaining,
        customer_name, customer_phone, notes,
        pay_method, pay_ref, status, source
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      code,
      room.id,
      date,
      JSON.stringify(calc.hours),
      calc.timeLabel,
      calc.morningHours.length,
      calc.eveningHours.length,
      calc.morningPrice,
      calc.eveningPrice,
      calc.morningCost,
      calc.eveningCost,
      calc.roomCost,
      calc.savings,
      mode === "multi" ? "multi" : "duo",
      calc.multiFee,
      JSON.stringify(calc.addons),
      calc.addonsCost,
      calc.total,
      calc.depositPercent,
      calc.deposit,
      calc.remaining,
      name,
      phone,
      notes || "",
      payMethod,
      payRef || "",
      status,
      source
    );

    db.exec("COMMIT");
    const created = hydrateBooking(db.prepare("SELECT * FROM bookings WHERE id = ?").get(info.lastInsertRowid));
    return { booking: created, room, settings };
  } catch (err) {
    try { db.exec("ROLLBACK"); } catch (_) {}
    throw err;
  }
}

function getSessionUser(req) {
  const cookies = parseCookies(req);
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : cookies[SESSION_COOKIE];
  if (!token) return null;

  const row = db.prepare(`
    SELECT s.token, s.expires_at, u.id, u.username
    FROM sessions s
    JOIN admin_users u ON u.id = s.user_id
    WHERE s.token = ?
  `).get(token);

  if (!row) return null;
  if (row.expires_at < Date.now()) {
    db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
    return null;
  }
  return row;
}

function requireAdmin(req, res, next) {
  const user = getSessionUser(req);
  if (!user) return res.status(401).json({ error: "غير مصرح — سجل دخول أولاً" });
  req.admin = user;
  next();
}

/* =====================================================================
   Public API Routes
===================================================================== */
app.get("/api/health", (_req, res) => {
  res.json({ ok: true, service: "1v1-lounge", time: new Date().toISOString() });
});

app.get("/api/public/config", (_req, res) => {
  const settings = getSettingsMap();
  res.json({
    settings,
    rooms: getRooms(false),
    menu: getMenu(false),
    tournaments: getTournaments()
  });
});

app.get("/api/availability", (req, res) => {
  const date = String(req.query.date || new Date().toISOString().slice(0, 10));
  if (!isValidDate(date)) return res.status(400).json({ error: "تاريخ غير صحيح" });
  res.json({ date, booked: getBookedHoursMap(date) });
});

app.post("/api/bookings", (req, res) => {
  try {
    const body = req.body || {};
    const date = String(body.date || "");
    const roomId = String(body.roomId || "");
    const hours = Array.isArray(body.hours) ? body.hours : [];
    const name = String(body.name || "").trim().slice(0, 80);
    const phone = cleanPhone(body.phone);
    const notes = String(body.notes || "").trim().slice(0, 300);
    const mode = body.mode === "multi" ? "multi" : "duo";
    const payMethod = VALID_PAY_METHODS.has(body.payMethod) ? body.payMethod : "instapay";
    const payRef = String(body.payRef || "").trim().slice(0, 40);

    if (!isValidDate(date)) return res.status(400).json({ error: "تاريخ غير صالح" });
    if (name.length < 2) return res.status(400).json({ error: "اكتب اسم العميل بالكامل" });
    if (phone.length < 10) return res.status(400).json({ error: "اكتب رقم موبايل صحيح" });
    if ((payMethod === "instapay" || payMethod === "wallet") && payRef.length < 3) {
      return res.status(400).json({ error: "اكتب رقم مرجع التحويل أو آخر 4 أرقام لتأكيد العربون" });
    }

    const { booking, room, settings } = runBookingTransaction({
      roomId,
      date,
      hours,
      mode,
      addons: body.addons,
      name,
      phone,
      notes,
      payMethod,
      payRef,
      status: "pending_deposit",
      source: "web"
    });

    const baseUrl = getBaseUrl(req);
    const invoiceText = buildInvoiceText(booking, room, settings, baseUrl);
    const waNumber = cleanPhone(settings.whatsapp_number) || "201211676789";
    const whatsappUrl = `https://wa.me/${waNumber}?text=${encodeURIComponent(invoiceText)}`;

    // Fire-and-forget Telegram alert so booking response stays instant
    sendTelegramMessage(formatNewBookingAlert(booking, room, baseUrl)).catch(() => {});

    res.status(201).json({
      booking,
      room: { id: room.id, code: room.code, name: room.name, device: room.device },
      invoiceUrl: `/invoice.html?code=${encodeURIComponent(booking.code)}`,
      invoiceText,
      whatsappUrl
    });
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message || "تعذر إنشاء الحجز" });
  }
});

app.get("/api/invoices/:code", (req, res) => {
  const code = String(req.params.code || "").trim().toUpperCase().replace(/^#/, "");
  const row = db.prepare("SELECT * FROM bookings WHERE UPPER(code) = ?").get(code);
  if (!row) return res.status(404).json({ error: "الفاتورة غير موجودة" });

  const booking = hydrateBooking(row);
  const room = db.prepare("SELECT id, code, name, device, screen, capacity, controllers FROM rooms WHERE id = ?").get(booking.room_id);
  const settings = getSettingsMap();
  const baseUrl = getBaseUrl(req);
  const invoiceText = buildInvoiceText(booking, room, settings, baseUrl);
  const waNumber = cleanPhone(settings.whatsapp_number) || "201211676789";

  res.json({
    booking,
    room,
    settings: {
      brand_name: settings.brand_name,
      whatsapp_number: settings.whatsapp_number,
      instapay_handle: settings.instapay_handle,
      wallet_number: settings.wallet_number,
      address: settings.address,
      working_hours: settings.working_hours,
      late_grace_minutes: settings.late_grace_minutes,
      cancel_hours_before: settings.cancel_hours_before
    },
    invoiceText,
    whatsappUrl: `https://wa.me/${waNumber}?text=${encodeURIComponent(invoiceText)}`,
    customerWhatsappUrl: `https://wa.me/${booking.customer_phone.startsWith("20") ? booking.customer_phone : "2" + booking.customer_phone}?text=${encodeURIComponent(invoiceText)}`
  });
});

app.get("/api/bookings/lookup", (req, res) => {
  const phone = cleanPhone(req.query.phone);
  const code = String(req.query.code || "").trim().toUpperCase().replace(/^#/, "");

  if (code) {
    const row = db.prepare("SELECT * FROM bookings WHERE UPPER(code) = ?").get(code);
    if (!row) return res.json({ bookings: [] });
    if (phone && cleanPhone(row.customer_phone).slice(-8) !== phone.slice(-8)) {
      return res.status(403).json({ error: "رقم الموبايل غير مطابق لهذا الكود" });
    }
    const b = hydrateBooking(row);
    return res.json({ bookings: [b] });
  }

  if (phone.length < 8) {
    return res.status(400).json({ error: "اكتب كود الحجز أو رقم الموبايل" });
  }
  const rows = db.prepare("SELECT * FROM bookings WHERE customer_phone LIKE ? ORDER BY id DESC LIMIT 20").all(`%${phone.slice(-8)}`);
  res.json({ bookings: rows.map(hydrateBooking) });
});

app.post("/api/bookings/:code/cancel", (req, res) => {
  const code = String(req.params.code || "").trim().toUpperCase().replace(/^#/, "");
  const phone = cleanPhone(req.body?.phone);
  const row = db.prepare("SELECT * FROM bookings WHERE UPPER(code) = ?").get(code);
  if (!row) return res.status(404).json({ error: "الحجز غير موجود" });
  if (!phone || cleanPhone(row.customer_phone).slice(-8) !== phone.slice(-8)) {
    return res.status(403).json({ error: "اكتب رقم الموبايل المسجّل بالحجز للتأكيد" });
  }
  if (row.status === "completed" || row.status === "cancelled") {
    return res.status(400).json({ error: "لا يمكن إلغاء هذا الحجز في حالته الحالية" });
  }
  db.prepare("UPDATE bookings SET status = 'cancelled' WHERE id = ?").run(row.id);
  sendTelegramMessage(formatCancelAlert(hydrateBooking(row))).catch(() => {});
  res.json({ ok: true, code: row.code, status: "cancelled" });
});

app.post("/api/tournaments/:id/register", (req, res) => {
  const id = String(req.params.id || "");
  const t = db.prepare("SELECT * FROM tournaments WHERE id = ? AND is_active = 1").get(id);
  if (!t) return res.status(404).json({ error: "البطولة غير موجودة" });

  const name = String(req.body?.name || "").trim().slice(0, 80);
  const phone = cleanPhone(req.body?.phone);
  const gamertag = String(req.body?.gamertag || "").trim().slice(0, 60);
  if (name.length < 2 || phone.length < 10) {
    return res.status(400).json({ error: "اكتب الاسم ورقم واتساب صحيح" });
  }

  const count = db.prepare("SELECT COUNT(*) AS c FROM tournament_registrations WHERE tournament_id = ?").get(id).c;
  if (count >= t.max_spots) return res.status(409).json({ error: "البطولة مكتملة العدد" });

  db.prepare("INSERT INTO tournament_registrations (tournament_id, player_name, phone, gamertag) VALUES (?, ?, ?, ?)").run(id, name, phone, gamertag);
  sendTelegramMessage(formatTournamentAlert(t, name, phone, gamertag)).catch(() => {});
  res.status(201).json({ ok: true, spotsLeft: Math.max(0, t.max_spots - count - 1) });
});

/* =====================================================================
   Admin Auth & Management API
===================================================================== */
app.post("/api/admin/login", loginLimiter, (req, res) => {
  const username = String(req.body?.username || "").trim();
  const password = String(req.body?.password || "");
  const user = db.prepare("SELECT * FROM admin_users WHERE username = ?").get(username);
  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: "اسم المستخدم أو كلمة المرور غير صحيحة" });
  }
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;
  db.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)").run(token, user.id, expiresAt);

  const secureFlag = isHttpsRequest(req) ? "; Secure" : "";
  res.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict${secureFlag}; Max-Age=${7 * 24 * 3600}`
  );
  res.json({ ok: true, user: { id: user.id, username: user.username } });
});

app.post("/api/admin/logout", (req, res) => {
  const user = getSessionUser(req);
  if (user) db.prepare("DELETE FROM sessions WHERE token = ?").run(user.token);
  const secureFlag = isHttpsRequest(req) ? "; Secure" : "";
  res.setHeader("Set-Cookie", `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Strict${secureFlag}; Max-Age=0`);
  res.json({ ok: true });
});

app.get("/api/admin/me", requireAdmin, (req, res) => {
  res.json({ user: { id: req.admin.id, username: req.admin.username } });
});

app.get("/api/admin/dashboard", requireAdmin, (req, res) => {
  const date = isValidDate(req.query.date) ? req.query.date : new Date().toISOString().slice(0, 10);
  const rooms = getRooms(true);
  const todayRows = db.prepare("SELECT * FROM bookings WHERE booking_date = ? AND status != 'cancelled'").all(date);
  const todayBookings = todayRows.map(hydrateBooking);

  const bookedSlotsCount = todayBookings.reduce((sum, b) => sum + b.hours.length, 0);
  const activeRoomsCount = rooms.filter((r) => r.is_active).length || 1;
  const maxDailySlots = activeRoomsCount * 24;
  const occupancyPercent = Math.round((bookedSlotsCount / maxDailySlots) * 100);

  const confirmedDeposits = todayBookings
    .filter((b) => ["confirmed", "checked_in", "completed"].includes(b.status))
    .reduce((s, b) => s + Number(b.deposit), 0);
  const pendingCount = db.prepare("SELECT COUNT(*) AS c FROM bookings WHERE status = 'pending_deposit'").get().c;
  const expectedRevenue = todayBookings.reduce((s, b) => s + Number(b.total), 0);
  const remainingToCollect = todayBookings
    .filter((b) => b.status !== "completed")
    .reduce((s, b) => s + Number(b.remaining), 0);

  const bookedByRoom = getBookedHoursMap(date);
  const roomStats = rooms.map((r) => {
    const hrs = (bookedByRoom[r.id] || []).length;
    const rev = todayBookings.filter((b) => b.room_id === r.id).reduce((s, b) => s + Number(b.total), 0);
    return {
      id: r.id,
      code: r.code,
      name: r.name,
      device: r.device,
      bookedHours: hrs,
      hoursList: bookedByRoom[r.id] || [],
      revenue: rev,
      is_active: r.is_active
    };
  });

  res.json({
    date,
    kpis: {
      occupancyPercent,
      bookedSlotsCount,
      todayBookingsCount: todayBookings.length,
      pendingCount,
      confirmedDeposits,
      expectedRevenue,
      remainingToCollect
    },
    roomStats
  });
});

app.get("/api/admin/bookings", requireAdmin, (req, res) => {
  const clauses = [];
  const params = [];

  if (isValidDate(req.query.date)) {
    clauses.push("booking_date = ?");
    params.push(req.query.date);
  }
  if (req.query.roomId) {
    clauses.push("room_id = ?");
    params.push(String(req.query.roomId));
  }
  if (req.query.status && VALID_STATUSES.has(req.query.status)) {
    clauses.push("status = ?");
    params.push(String(req.query.status));
  }
  if (req.query.q) {
    const q = `%${String(req.query.q).trim()}%`;
    clauses.push("(code LIKE ? OR customer_name LIKE ? OR customer_phone LIKE ?)");
    params.push(q, q, q);
  }

  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const rows = db.prepare(`SELECT * FROM bookings ${where} ORDER BY id DESC LIMIT 200`).all(...params);
  res.json({ bookings: rows.map(hydrateBooking) });
});

app.patch("/api/admin/bookings/:id/status", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const status = String(req.body?.status || "");
  if (!Number.isInteger(id) || !VALID_STATUSES.has(status)) {
    return res.status(400).json({ error: "حالة غير صالحة" });
  }
  const existing = db.prepare("SELECT * FROM bookings WHERE id = ?").get(id);
  if (!existing) return res.status(404).json({ error: "الحجز غير موجود" });

  db.prepare("UPDATE bookings SET status = ? WHERE id = ?").run(status, id);
  const updated = hydrateBooking(db.prepare("SELECT * FROM bookings WHERE id = ?").get(id));
  res.json({ booking: updated });
});

app.post("/api/admin/bookings/walkin", requireAdmin, (req, res) => {
  try {
    const body = req.body || {};
    const date = String(body.date || new Date().toISOString().slice(0, 10));
    const roomId = String(body.roomId || "r1");
    const hours = Array.isArray(body.hours) ? body.hours : [];
    const name = String(body.name || "عميل صالة").trim().slice(0, 80);
    const phone = cleanPhone(body.phone || "01000000000");
    const mode = body.mode === "multi" ? "multi" : "duo";
    const payMethod = VALID_PAY_METHODS.has(body.payMethod) ? body.payMethod : "cash";

    if (!isValidDate(date)) return res.status(400).json({ error: "تاريخ غير صالح" });

    const { booking, room, settings } = runBookingTransaction({
      roomId,
      date,
      hours,
      mode,
      addons: body.addons,
      name,
      phone,
      notes: String(body.notes || "حجز مباشر من الصالة").slice(0, 300),
      payMethod,
      payRef: String(body.payRef || "WALK-IN").slice(0, 40),
      status: "confirmed",
      source: "walkin"
    });

    const invoiceText = buildInvoiceText(booking, room, settings, getBaseUrl(req));
    res.status(201).json({ booking, invoiceUrl: `/invoice.html?code=${encodeURIComponent(booking.code)}`, invoiceText });
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message || "تعذر إضافة الحجز" });
  }
});

app.patch("/api/admin/rooms/:id", requireAdmin, (req, res) => {
  const id = String(req.params.id);
  const existing = db.prepare("SELECT * FROM rooms WHERE id = ?").get(id);
  if (!existing) return res.status(404).json({ error: "الروم غير موجودة" });

  const b = req.body || {};
  const name = b.name !== undefined ? String(b.name).trim().slice(0, 40) : existing.name;
  const device = b.device !== undefined ? String(b.device).trim().slice(0, 20) : existing.device;
  const screen = b.screen !== undefined ? String(b.screen).trim().slice(0, 40) : existing.screen;
  const morningPrice = b.morning_price !== undefined ? Math.max(0, parseInt(b.morning_price, 10) || 0) : existing.morning_price;
  const eveningPrice = b.evening_price !== undefined ? Math.max(0, parseInt(b.evening_price, 10) || 0) : existing.evening_price;
  const multiFee = b.multi_fee !== undefined ? Math.max(0, parseInt(b.multi_fee, 10) || 0) : existing.multi_fee;
  const isActive = b.is_active !== undefined ? (b.is_active ? 1 : 0) : existing.is_active;

  db.prepare(`
    UPDATE rooms
    SET name = ?, device = ?, screen = ?, morning_price = ?, evening_price = ?, multi_fee = ?, is_active = ?
    WHERE id = ?
  `).run(name, device, screen, morningPrice, eveningPrice, multiFee, isActive, id);

  res.json({ room: getRooms(true).find((r) => r.id === id) });
});

app.get("/api/admin/settings", requireAdmin, (_req, res) => {
  res.json({
    settings: getSettingsMap(),
    rooms: getRooms(true),
    menu: getMenu(true),
    telegramConfigured: isTelegramConfigured()
  });
});

app.post("/api/admin/telegram/test", requireAdmin, async (req, res) => {
  if (!isTelegramConfigured()) {
    return res.status(400).json({
      error: "أضف متغيرات TELEGRAM_BOT_TOKEN و TELEGRAM_CHAT_ID في إعدادات السيرفر (Render/Railway) أولاً"
    });
  }
  const result = await sendTelegramMessage(
    `✅ رسالة اختبار من لوحة إدارة 1v1 PlayStation Lounge!\nالتنبيهات التلقائية شغالة بنجاح.\n${getBaseUrl(req)}/admin.html`
  );
  if (!result.sent) {
    return res.status(502).json({ error: `فشل إرسال الرسالة (${result.reason}) — تأكد من التوكن وChat ID` });
  }
  res.json({ ok: true });
});

app.patch("/api/admin/settings", requireAdmin, (req, res) => {
  const allowed = new Set([
    "brand_name", "whatsapp_number", "instapay_handle", "wallet_number",
    "address", "working_hours", "morning_start_hour", "morning_end_hour",
    "morning_price_default", "evening_price_default", "morning_discount_percent",
    "deposit_percent", "late_grace_minutes", "cancel_hours_before"
  ]);
  const stmt = db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value");
  const updates = req.body || {};
  for (const [k, v] of Object.entries(updates)) {
    if (!allowed.has(k)) continue;
    stmt.run(k, String(v).trim().slice(0, 200));
  }
  res.json({ settings: getSettingsMap() });
});

app.post("/api/admin/menu", requireAdmin, (req, res) => {
  const name = String(req.body?.name || "").trim().slice(0, 50);
  const category = String(req.body?.category || "باردة").trim().slice(0, 20);
  const note = String(req.body?.note || "").trim().slice(0, 80);
  const price = Math.max(1, parseInt(req.body?.price, 10) || 1);
  if (!name) return res.status(400).json({ error: "اكتب اسم الصنف" });

  const id = `item_${crypto.randomBytes(4).toString("hex")}`;
  db.prepare("INSERT INTO menu_items (id, name, category, note, price, sort_order) VALUES (?, ?, ?, ?, ?, 99)").run(id, name, category, note, price);
  res.status(201).json({ menu: getMenu(true) });
});

app.delete("/api/admin/menu/:id", requireAdmin, (req, res) => {
  db.prepare("DELETE FROM menu_items WHERE id = ?").run(String(req.params.id));
  res.json({ ok: true, menu: getMenu(true) });
});

app.get("/api/admin/tournaments/registrations", requireAdmin, (_req, res) => {
  const rows = db.prepare(`
    SELECT tr.*, t.title AS tournament_title
    FROM tournament_registrations tr
    JOIN tournaments t ON t.id = tr.tournament_id
    ORDER BY tr.id DESC LIMIT 200
  `).all();
  res.json({ registrations: rows });
});

app.use(express.static(PUBLIC_DIR, { maxAge: "1h" }));

app.use((req, res) => {
  if (req.path.startsWith("/api/")) return res.status(404).json({ error: "المسار غير موجود" });
  res.sendFile(path.join(PUBLIC_DIR, "index.html"));
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`1v1 PlayStation Lounge running at http://localhost:${PORT}`);
});
