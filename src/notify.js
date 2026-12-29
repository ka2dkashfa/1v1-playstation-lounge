"use strict";

function isTelegramConfigured() {
  return Boolean(
    process.env.TELEGRAM_BOT_TOKEN &&
    process.env.TELEGRAM_BOT_TOKEN.trim() &&
    process.env.TELEGRAM_CHAT_ID &&
    process.env.TELEGRAM_CHAT_ID.trim()
  );
}

async function sendTelegramMessage(text) {
  if (!isTelegramConfigured()) {
    return { sent: false, reason: "not_configured" };
  }
  const token = process.env.TELEGRAM_BOT_TOKEN.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID.trim();
  const url = `https://api.telegram.org/bot${token}/sendMessage`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        disable_web_page_preview: true
      }),
      signal: controller.signal
    });
    clearTimeout(timer);

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      console.error("[Telegram] Send failed:", res.status, errBody.slice(0, 200));
      return { sent: false, reason: `http_${res.status}` };
    }
    return { sent: true };
  } catch (err) {
    console.error("[Telegram] Error:", err.message);
    return { sent: false, reason: "network_error" };
  }
}

function formatNewBookingAlert(booking, room, publicBaseUrl) {
  const payMap = {
    instapay: "إنستا باي",
    wallet: "فودافون كاش / محفظة",
    cash: "تأكيد واتساب / كاش",
    card: "بطاقة بنكية"
  };

  const addonsText = (booking.addons || [])
    .map((a) => `• ${a.name} × ${a.qty} (${a.lineTotal} ج.م)`)
    .join("\n");

  const lines = [
    "🔔 حجز جديد في 1v1 PlayStation Lounge!",
    "━━━━━━━━━━━━━━━━",
    `🎫 الكود: #${booking.code}`,
    `👤 العميل: ${booking.customer_name}`,
    `📞 الموبايل: ${booking.customer_phone}`,
    `🎮 الروم: ${room ? `${room.code} — ${room.name} (${room.device})` : booking.room_id}`,
    `📅 اليوم: ${booking.booking_date}`,
    `⏰ الوقت: ${booking.time_label} (${booking.hours.length} ساعة)`,
    booking.morning_hours_count > 0 ? `• صباحي (120 ج.م): ${booking.morning_hours_count} ساعة = ${booking.morning_cost} ج.م` : null,
    booking.evening_hours_count > 0 ? `• بعد 4 م (160 ج.م): ${booking.evening_hours_count} ساعة = ${booking.evening_cost} ج.م` : null,
    addonsText ? `☕ إضافات:\n${addonsText}` : null,
    booking.savings > 0 ? `💚 توفير الصباح (25%): ${booking.savings} ج.م` : null,
    "━━━━━━━━━━━━━━━━",
    `💰 الإجمالي: ${booking.total} ج.م`,
    `💳 العربون (${booking.deposit_percent}%): ${booking.deposit} ج.م — ${payMap[booking.pay_method] || booking.pay_method}`,
    booking.pay_ref ? `🔢 مرجع التحويل: ${booking.pay_ref}` : null,
    `💵 المتبقي بالصالة: ${booking.remaining} ج.م`,
    booking.notes ? `📝 ملاحظات: ${booking.notes}` : null,
    "━━━━━━━━━━━━━━━━",
    publicBaseUrl ? `🧾 الفاتورة: ${publicBaseUrl}/invoice.html?code=${encodeURIComponent(booking.code)}` : null,
    publicBaseUrl ? `🛠 لوحة الإدارة: ${publicBaseUrl}/admin.html` : null
  ].filter(Boolean);

  return lines.join("\n");
}

function formatCancelAlert(booking) {
  return [
    "⚠️ تم إلغاء حجز في 1v1",
    `🎫 الكود: #${booking.code}`,
    `👤 العميل: ${booking.customer_name} (${booking.customer_phone})`,
    `📅 اليوم: ${booking.booking_date}`,
    `⏰ الوقت: ${booking.time_label}`,
    "تم إعادة فتح الساعات تلقائياً على الموقع."
  ].join("\n");
}

function formatTournamentAlert(tournament, playerName, phone, gamertag) {
  return [
    "🏆 تسجيل جديد في بطولة 1v1!",
    `🎮 البطولة: ${tournament.title}`,
    `👤 اللاعب: ${playerName}`,
    `📞 واتساب: ${phone}`,
    gamertag ? `🏷 Gamertag/فريق: ${gamertag}` : null
  ].filter(Boolean).join("\n");
}

module.exports = {
  isTelegramConfigured,
  sendTelegramMessage,
  formatNewBookingAlert,
  formatCancelAlert,
  formatTournamentAlert
};
