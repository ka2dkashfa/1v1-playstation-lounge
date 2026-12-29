"use strict";

const path = require("node:path");
const fs = require("node:fs");
const crypto = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");

const dbPath = path.resolve(process.env.DB_PATH || path.join(__dirname, "..", "data", "1v1.db"));
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const db = new DatabaseSync(dbPath);
db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const derived = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(":")) return false;
  const [salt, expectedHex] = stored.split(":");
  const actualBuf = crypto.scryptSync(String(password), salt, 64);
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rooms (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      category_label TEXT NOT NULL,
      device TEXT NOT NULL DEFAULT 'PS5',
      screen TEXT NOT NULL,
      capacity TEXT NOT NULL,
      controllers TEXT NOT NULL,
      features_json TEXT NOT NULL,
      games_json TEXT NOT NULL,
      morning_price INTEGER NOT NULL DEFAULT 120,
      evening_price INTEGER NOT NULL DEFAULT 160,
      multi_fee INTEGER NOT NULL DEFAULT 0,
      image_url TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS menu_items (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      price INTEGER NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      room_id TEXT NOT NULL,
      booking_date TEXT NOT NULL,
      hours_json TEXT NOT NULL,
      time_label TEXT NOT NULL,
      morning_hours_count INTEGER NOT NULL DEFAULT 0,
      evening_hours_count INTEGER NOT NULL DEFAULT 0,
      morning_price INTEGER NOT NULL,
      evening_price INTEGER NOT NULL,
      morning_cost INTEGER NOT NULL DEFAULT 0,
      evening_cost INTEGER NOT NULL DEFAULT 0,
      room_cost INTEGER NOT NULL,
      savings INTEGER NOT NULL DEFAULT 0,
      mode TEXT NOT NULL DEFAULT 'duo',
      multi_fee INTEGER NOT NULL DEFAULT 0,
      addons_json TEXT NOT NULL DEFAULT '[]',
      addons_cost INTEGER NOT NULL DEFAULT 0,
      total INTEGER NOT NULL,
      deposit_percent INTEGER NOT NULL DEFAULT 25,
      deposit INTEGER NOT NULL,
      remaining INTEGER NOT NULL,
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      pay_method TEXT NOT NULL,
      pay_ref TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending_deposit',
      source TEXT NOT NULL DEFAULT 'web',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_bookings_date_room ON bookings(booking_date, room_id, status);
    CREATE INDEX IF NOT EXISTS idx_bookings_code ON bookings(code);

    CREATE TABLE IF NOT EXISTS tournaments (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      day_label TEXT NOT NULL,
      fee INTEGER NOT NULL,
      prize TEXT NOT NULL,
      max_spots INTEGER NOT NULL DEFAULT 16,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS tournament_registrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tournament_id TEXT NOT NULL,
      player_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      gamertag TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS admin_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES admin_users(id) ON DELETE CASCADE
    );
  `);
}

function seedDefaults() {
  const defaultSettings = {
    brand_name: "1v1 PlayStation Lounge",
    whatsapp_number: "201000000000",
    instapay_handle: "1v1.lounge@instapay",
    wallet_number: "01000000000",
    address: "أضف عنوان الفرع الحقيقي من لوحة التحكم",
    working_hours: "مفتوح 24 ساعة يومياً",
    morning_start_hour: "4",
    morning_end_hour: "16",
    morning_price_default: "120",
    evening_price_default: "160",
    morning_discount_percent: "25",
    deposit_percent: "25",
    currency: "ج.م",
    late_grace_minutes: "20",
    cancel_hours_before: "2"
  };

  const insertSetting = db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)");
  for (const [k, v] of Object.entries(defaultSettings)) {
    insertSetting.run(k, v);
  }

  const roomCount = db.prepare("SELECT COUNT(*) AS c FROM rooms").get().c;
  if (roomCount === 0) {
    const insertRoom = db.prepare(`
      INSERT INTO rooms (id, code, name, category, category_label, device, screen, capacity, controllers, features_json, games_json, morning_price, evening_price, multi_fee, image_url, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const rooms = [
      ["r1", "ROOM 01", "Arena", "duo", "ثنائي 1v1", "PS5", '55" 4K 120Hz', "2 لاعبين", "2 DualSense", ["كراسي جيمينج مريحة", "تكييف مستقل", "تجهيز منافسات"], ["EA FC 25", "Tekken 8", "eFootball"], 120, 160, 0, "/images/room1.jpg", 1],
      ["r2", "ROOM 02", "Rival", "duo", "ثنائي 1v1", "PS5", '55" 4K 120Hz', "2 – 3 لاعبين", "2 DualSense", ["كنبة جلد فاخرة", "عزل صوت جزئي", "إضاءة ذهبية هادئة"], ["EA FC 25", "Mortal Kombat 1", "Call of Duty"], 120, 160, 0, "/images/room2.jpg", 2],
      ["r3", "ROOM 03", "Gold Duo", "vip", "VIP ثنائي", "PS5", '65" OLED 120Hz', "2 لاعبين", "2 DualSense", ["عزل صوت كامل", "إضاءة مخفية ذهبية", "أولوية خدمة كافيه"], ["EA FC 25", "Tekken 8", "NBA 2K25"], 120, 160, 0, "/images/room3.jpg", 3],
      ["r4", "ROOM 04", "Squad", "squad", "جماعي 4 لاعبين", "PS5", '75" 4K OLED', "حتى 4 لاعبين", "4 DualSense", ["ثيم كحلي × ذهبي", "كنبة L واسعة", "صوت محيطي قوي"], ["EA FC 25", "Rocket League", "GTA V"], 120, 160, 0, "/images/room4.jpg", 4],
      ["r5", "ROOM 05", "Royal 1v1", "vip", "VIP Suite", "PS5", '75" OLED 120Hz', "2 – 4 لاعبين", "4 DualSense", ["جناح خاص بالكامل", "تجهيز بطولات وأعياد ميلاد", "خدمة 24 ساعة"], ["كل الألعاب محمّلة", "4K HDR", "Dolby Audio"], 120, 160, 0, "/images/room5.jpg", 5]
    ];
    for (const r of rooms) insertRoom.run(...r.map((x) => (Array.isArray(x) ? JSON.stringify(x) : x)));
  }

  const menuCount = db.prepare("SELECT COUNT(*) AS c FROM menu_items").get().c;
  if (menuCount === 0) {
    const insertMenu = db.prepare(`
      INSERT INTO menu_items (id, name, category, note, price, sort_order)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const items = [
      ["extra_pad", "ذراع PS5 إضافي", "سناكس", "مضاف للجلسة", 25, 1],
      ["iced_coffee", "آيس كوفي", "باردة", "سبانيش لاتيه أو كلاسيك", 45, 2],
      ["energy", "مشروب طاقة", "باردة", "بارد ومنعش للسهرات", 50, 3],
      ["mojito", "موهيتو 1v1", "باردة", "ليمون نعناع / توت", 40, 4],
      ["espresso", "دبل إسبريسو", "ساخنة", "تحميص طازج", 35, 5],
      ["latte", "كافيه لاتيه", "ساخنة", "ساخن وكريمي", 40, 6],
      ["tea_mint", "شاي بالنعناع", "ساخنة", "كلاسيك", 20, 7],
      ["chips_box", "بوكس سناكس", "سناكس", "شيبسي + مكسرات + صوص", 55, 8],
      ["popcorn", "فشار ذهبي بالكراميل", "سناكس", "حجم كبير للمشاركة", 35, 9]
    ];
    for (const it of items) insertMenu.run(...it);
  }

  const tournCount = db.prepare("SELECT COUNT(*) AS c FROM tournaments").get().c;
  if (tournCount === 0) {
    const insertT = db.prepare(`
      INSERT INTO tournaments (id, title, day_label, fee, prize, max_spots)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    insertT.run("t1", "كأس 1v1 — EA FC 25", "الجمعة القادمة • 7:00 م", 100, "1,500 ج.م + 3 ساعات مجانية", 16);
    insertT.run("t2", "ليلة Tekken 8", "الأحد • 8:00 م", 70, "800 ج.م + كأس رمزي", 12);
    insertT.run("t3", "تحدي الشلة 2v2", "الخميس • 9:00 م", 150, "2,000 ج.م للفريق الفائز", 8);
  }

  // Seed admin user if none exists
  const adminCount = db.prepare("SELECT COUNT(*) AS c FROM admin_users").get().c;
  if (adminCount === 0) {
    const username = (process.env.ADMIN_USERNAME || "admin").trim();
    const rawPass = process.env.ADMIN_PASSWORD || crypto.randomBytes(6).toString("base64url");
    db.prepare("INSERT INTO admin_users (username, password_hash) VALUES (?, ?)").run(username, hashPassword(rawPass));
    if (!process.env.ADMIN_PASSWORD) {
      console.log("=====================================================");
      console.log("[1v1 ADMIN SETUP] Generated initial admin account:");
      console.log(`  Username: ${username}`);
      console.log(`  Password: ${rawPass}`);
      console.log("  Set ADMIN_PASSWORD env var in production!");
      console.log("=====================================================");
    }
  }
}

function getSettingsMap() {
  const rows = db.prepare("SELECT key, value FROM settings").all();
  const map = {};
  for (const r of rows) map[r.key] = r.value;
  return map;
}

function getRooms(includeInactive = false) {
  const rows = includeInactive
    ? db.prepare("SELECT * FROM rooms ORDER BY sort_order ASC, id ASC").all()
    : db.prepare("SELECT * FROM rooms WHERE is_active = 1 ORDER BY sort_order ASC, id ASC").all();
  return rows.map((r) => ({
    ...r,
    features: JSON.parse(r.features_json || "[]"),
    games: JSON.parse(r.games_json || "[]"),
    is_active: Boolean(r.is_active)
  }));
}

function getMenu(includeInactive = false) {
  const rows = includeInactive
    ? db.prepare("SELECT * FROM menu_items ORDER BY sort_order ASC, name ASC").all()
    : db.prepare("SELECT * FROM menu_items WHERE is_active = 1 ORDER BY sort_order ASC, name ASC").all();
  return rows.map((m) => ({ ...m, is_active: Boolean(m.is_active) }));
}

function getTournaments() {
  const rows = db.prepare(`
    SELECT t.*,
      (SELECT COUNT(*) FROM tournament_registrations tr WHERE tr.tournament_id = t.id) AS registered_count
    FROM tournaments t
    WHERE t.is_active = 1
  `).all();
  return rows.map((t) => ({
    ...t,
    spots_left: Math.max(0, t.max_spots - t.registered_count)
  }));
}

function hydrateBooking(row) {
  if (!row) return null;
  return {
    ...row,
    hours: JSON.parse(row.hours_json || "[]"),
    addons: JSON.parse(row.addons_json || "[]")
  };
}

initSchema();
seedDefaults();

module.exports = {
  db,
  hashPassword,
  verifyPassword,
  getSettingsMap,
  getRooms,
  getMenu,
  getTournaments,
  hydrateBooking
};
