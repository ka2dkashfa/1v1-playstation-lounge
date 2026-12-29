"use strict";

function normalizeHour(h) {
  return ((Number(h) % 24) + 24) % 24;
}

function isMorningHour(h, settings) {
  const hour = normalizeHour(h);
  const start = Number(settings.morning_start_hour ?? 4);
  const end = Number(settings.morning_end_hour ?? 16);
  if (start < end) {
    return hour >= start && hour < end;
  }
  return hour >= start || hour < end;
}

function formatHourAr(h) {
  const hour = normalizeHour(h);
  const suffix = hour < 12 ? "ص" : "م";
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:00 ${suffix}`;
}

function formatHourRanges(hoursArr) {
  if (!Array.isArray(hoursArr) || !hoursArr.length) return "—";
  const sorted = [...new Set(hoursArr.map(Number))].sort((a, b) => a - b);
  const ranges = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === prev + 1) {
      prev = sorted[i];
    } else {
      ranges.push(`${formatHourAr(start)} – ${formatHourAr((prev + 1) % 24)}`);
      start = sorted[i];
      prev = sorted[i];
    }
  }
  ranges.push(`${formatHourAr(start)} – ${formatHourAr((prev + 1) % 24)}`);
  return ranges.join(" • ");
}

function calculateBooking({ room, hours, mode, addons, menuMap, settings }) {
  const uniqueHours = [...new Set(hours.map(Number))]
    .filter((h) => Number.isInteger(h) && h >= 0 && h <= 23)
    .sort((a, b) => a - b);

  if (uniqueHours.length === 0) {
    throw new Error("اختر ساعة واحدة على الأقل");
  }

  const morningHours = uniqueHours.filter((h) => isMorningHour(h, settings));
  const eveningHours = uniqueHours.filter((h) => !isMorningHour(h, settings));

  const morningPrice = Number(room.morning_price);
  const eveningPrice = Number(room.evening_price);

  const morningCost = morningHours.length * morningPrice;
  const eveningCost = eveningHours.length * eveningPrice;
  const roomCost = morningCost + eveningCost;
  const savings = Math.max(0, morningHours.length * (eveningPrice - morningPrice));

  const isMulti = mode === "multi";
  const multiFee = isMulti && Number(room.multi_fee) > 0
    ? uniqueHours.length * Number(room.multi_fee)
    : 0;

  const cleanAddons = [];
  let addonsCost = 0;
  if (addons && typeof addons === "object") {
    for (const [rawId, rawQty] of Object.entries(addons)) {
      const qty = Math.min(20, Math.max(0, parseInt(rawQty, 10) || 0));
      if (!qty) continue;
      const item = menuMap.get(String(rawId));
      if (!item) continue;
      const lineTotal = qty * Number(item.price);
      addonsCost += lineTotal;
      cleanAddons.push({
        id: item.id,
        name: item.name,
        price: Number(item.price),
        qty,
        lineTotal
      });
    }
  }

  const total = roomCost + multiFee + addonsCost;
  const depositPct = Math.min(100, Math.max(0, Number(settings.deposit_percent ?? 25)));
  const rawDeposit = Math.round(((total * depositPct) / 100));
  const deposit = depositPct > 0 ? Math.min(total, Math.max(30, rawDeposit)) : 0;
  const remaining = Math.max(0, total - deposit);

  return {
    hours: uniqueHours,
    morningHours,
    eveningHours,
    morningPrice,
    eveningPrice,
    morningCost,
    eveningCost,
    roomCost,
    savings,
    multiFee,
    addons: cleanAddons,
    addonsCost,
    total,
    depositPercent: depositPct,
    deposit,
    remaining,
    timeLabel: formatHourRanges(uniqueHours)
  };
}

function buildInvoiceText(booking, room, settings, publicBaseUrl) {
  const addonsLines = (booking.addons || [])
    .map((a) => `  • ${a.name} × ${a.qty} = ${a.lineTotal} ج.م`)
    .join("\n");

  const statusMap = {
    pending_deposit: "بانتظار مراجعة العربون",
    confirmed: "مؤكد",
    checked_in: "داخل الروم الآن",
    completed: "مكتمل",
    cancelled: "ملغي"
  };

  const payMap = {
    instapay: "إنستا باي",
    wallet: "فودافون كاش / محفظة",
    cash: "كاش بالصالة",
    card: "بطاقة بنكية"
  };

  const lines = [
    `فاتورة حجز — ${settings.brand_name || "1v1 PlayStation Lounge"}`,
    `━━━━━━━━━━━━━━━━`,
    `كود الفاتورة: #${booking.code}`,
    `الحالة: ${statusMap[booking.status] || booking.status}`,
    `العميل: ${booking.customer_name}`,
    `الموبايل: ${booking.customer_phone}`,
    `الروم: ${room ? `${room.code} — ${room.name} (${room.device})` : booking.room_id}`,
    `اليوم: ${booking.booking_date}`,
    `الوقت: ${booking.time_label} (${booking.hours.length} ساعة)`,
    booking.morning_hours_count > 0 ? `• صباحي (${booking.morning_hours_count} س × ${booking.morning_price} ج.م): ${booking.morning_cost} ج.م` : null,
    booking.evening_hours_count > 0 ? `• بعد ٤ م (${booking.evening_hours_count} س × ${booking.evening_price} ج.م): ${booking.evening_cost} ج.م` : null,
    booking.multi_fee > 0 ? `• إضافي 3–4 لاعبين: ${booking.multi_fee} ج.م` : null,
    addonsLines ? `الإضافات والكافيه:\n${addonsLines}` : null,
    booking.savings > 0 ? `وفّرت بخصم الصباح (25%): ${booking.savings} ج.م` : null,
    `━━━━━━━━━━━━━━━━`,
    `الإجمالي الكلي: ${booking.total} ج.م`,
    `العربون (${booking.deposit_percent}%): ${booking.deposit} ج.م (${payMap[booking.pay_method] || booking.pay_method})`,
    booking.pay_ref ? `مرجع التحويل: ${booking.pay_ref}` : null,
    `المتبقي عند الوصول: ${booking.remaining} ج.م`,
    `━━━━━━━━━━━━━━━━`,
    publicBaseUrl ? `رابط الفاتورة: ${publicBaseUrl}/invoice.html?code=${encodeURIComponent(booking.code)}` : null,
    `مواعيد العمل: 24 ساعة يومياً`
  ].filter(Boolean);

  return lines.join("\n");
}

module.exports = {
  normalizeHour,
  isMorningHour,
  formatHourAr,
  formatHourRanges,
  calculateBooking,
  buildInvoiceText
};
