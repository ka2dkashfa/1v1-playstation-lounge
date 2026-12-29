"use strict";

function escapeHtml(s) {
  return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function money(n) {
  return `${Math.round(Number(n) || 0).toLocaleString("en-US")} ج.م`;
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
  return `<svg viewBox="0 0 90 90" width="76" height="76">${cells}</svg>`;
}

function toast(msg) {
  const wrap = document.getElementById("toastWrap");
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

const statusAr = {
  pending_deposit: "بانتظار مراجعة العربون",
  confirmed: "حجز مؤكد",
  checked_in: "داخل الروم الآن",
  completed: "مكتمل",
  cancelled: "ملغي"
};

const payAr = {
  instapay: "إنستا باي",
  wallet: "فودافون كاش / محفظة",
  cash: "كاش / واتساب",
  card: "بطاقة بنكية"
};

(async function init() {
  const params = new URLSearchParams(location.search);
  const code = params.get("code") || "";
  const container = document.getElementById("invContent");
  if (!code) {
    container.innerHTML = `<p style="text-align:center;color:#b91c1c;padding:30px 0;">كود الفاتورة غير موجود في الرابط.</p>`;
    return;
  }

  const res = await fetch(`/api/invoices/${encodeURIComponent(code)}`);
  const data = await res.json();
  if (!res.ok) {
    container.innerHTML = `<p style="text-align:center;color:#b91c1c;padding:30px 0;">${escapeHtml(data.error || "تعذر العثور على الفاتورة")}</p>`;
    return;
  }

  const { booking: b, room: r, settings: s, invoiceText, whatsappUrl, customerWhatsappUrl } = data;
  document.title = `فاتورة #${b.code} — 1v1 PlayStation Lounge`;
  document.getElementById("waBranchBtn").href = whatsappUrl;
  document.getElementById("waCustBtn").href = customerWhatsappUrl;

  const rows = [];
  if (b.morning_hours_count > 0) {
    rows.push(`<tr><td>${escapeHtml(r.name)} (${escapeHtml(r.device)}) — فترة صباحية</td><td class="tabular">${b.morning_hours_count} ساعة</td><td class="tabular">${b.morning_price} ج.م</td><td class="tabular"><strong>${money(b.morning_cost)}</strong></td></tr>`);
  }
  if (b.evening_hours_count > 0) {
    rows.push(`<tr><td>${escapeHtml(r.name)} (${escapeHtml(r.device)}) — بعد الساعة 4 م</td><td class="tabular">${b.evening_hours_count} ساعة</td><td class="tabular">${b.evening_price} ج.م</td><td class="tabular"><strong>${money(b.evening_cost)}</strong></td></tr>`);
  }
  (b.addons || []).forEach((a) => {
    rows.push(`<tr><td>${escapeHtml(a.name)}</td><td class="tabular">${a.qty}</td><td class="tabular">${a.price} ج.م</td><td class="tabular"><strong>${money(a.lineTotal)}</strong></td></tr>`);
  });

  container.innerHTML = `
    <div class="inv-head">
      <div>
        <div class="inv-brand">1v1</div>
        <div class="inv-sub">PLAYSTATION 5 LOUNGE • 24H</div>
        <div style="margin-top:8px;font-size:0.8rem;color:#555;">${escapeHtml(s.address || "")}</div>
        <div style="font-size:0.8rem;color:#555;" dir="ltr">WhatsApp: +${escapeHtml(String(s.whatsapp_number || "").replace(/\D/g, ""))}</div>
      </div>
      <div style="text-align:left;">
        ${buildQrSvg(b.code)}
        <div style="font-family:monospace;font-weight:900;font-size:0.95rem;margin-top:4px;direction:ltr;">#${escapeHtml(b.code)}</div>
      </div>
    </div>

    <div class="inv-meta-grid">
      <div><span>اسم العميل</span><strong>${escapeHtml(b.customer_name)}</strong></div>
      <div><span>رقم الموبايل</span><strong class="tabular" dir="ltr">${escapeHtml(b.customer_phone)}</strong></div>
      <div><span>اليوم والوقت</span><strong class="tabular">${escapeHtml(b.booking_date)} • ${escapeHtml(b.time_label)}</strong></div>
      <div><span>حالة الفاتورة</span><strong>${statusAr[b.status] || b.status}</strong></div>
      <div><span>طريقة دفع العربون</span><strong>${payAr[b.pay_method] || b.pay_method} ${b.pay_ref ? `(${escapeHtml(b.pay_ref)})` : ""}</strong></div>
      <div><span>الروم</span><strong>${escapeHtml(r.code)} — ${escapeHtml(r.name)} (${escapeHtml(r.device)})</strong></div>
    </div>

    <table class="inv-table">
      <thead>
        <tr><th>البند</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr>
      </thead>
      <tbody>${rows.join("")}</tbody>
    </table>

    <div class="inv-totals">
      ${b.savings > 0 ? `<div class="row" style="color:#15803d;font-weight:700;"><span>وفرت بخصم الصباح (25%)</span><span class="tabular">${money(b.savings)}</span></div>` : ""}
      <div class="row grand"><span>الإجمالي الكلي</span><span class="tabular">${money(b.total)}</span></div>
      <div class="row"><span>عربون جدية الحجز (${b.deposit_percent}%)</span><span class="tabular" style="color:#15803d;font-weight:800;">${money(b.deposit)}</span></div>
      <div class="row rem"><span>المتبقي للدفع عند الوصول</span><span class="tabular">${money(b.remaining)}</span></div>
    </div>

    ${b.notes ? `<div style="margin-top:14px;padding:10px 12px;background:#f7f7f5;border-radius:8px;font-size:0.84rem;"><strong>ملاحظات:</strong> ${escapeHtml(b.notes)}</div>` : ""}

    <div style="margin-top:20px;padding-top:14px;border-top:1px dashed #ccc;font-size:0.78rem;color:#555;text-align:center;line-height:1.7;">
      فترة السماح للتأخير: ${escapeHtml(s.late_grace_minutes || 20)} دقيقة • الإلغاء/التعديل قبل الميعاد بـ ${escapeHtml(s.cancel_hours_before || 2)} ساعة<br/>
      شكراً لاختيارك <strong>1v1 PlayStation Lounge</strong> — مواعيد العمل 24 ساعة يومياً
    </div>
  `;

  document.getElementById("printInvBtn").addEventListener("click", () => {
    try {
      window.print();
    } catch (_) {
      toast("لو الطباعة مقفولة في المتصفح ده، اضغط «تحميل الفاتورة»");
    }
  });
  document.getElementById("downloadInvBtn").addEventListener("click", () => {
    const htmlDoc = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>فاتورة #${escapeHtml(b.code)} — 1v1</title><style>body{font-family:Segoe UI,Tahoma,Arial,sans-serif;background:#fff;color:#111;margin:0;padding:24px;line-height:1.6}.paper{max-width:700px;margin:0 auto;border:1px solid #e5e5e0;border-top:5px solid #d4af37;border-radius:12px;padding:24px}.inv-head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #eceae3;padding-bottom:14px;margin-bottom:16px}.inv-brand{font-size:1.6rem;font-weight:900;direction:ltr}.inv-sub{font-size:.72rem;color:#666}.inv-meta-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px 16px;font-size:.88rem;margin-bottom:16px}.inv-meta-grid span{display:block;color:#666;font-size:.74rem}.inv-table{width:100%;border-collapse:collapse;font-size:.86rem}.inv-table th,.inv-table td{padding:9px 8px;border-bottom:1px solid #eceae3;text-align:right}.inv-totals{margin-top:14px;display:grid;gap:7px}.inv-totals .row{display:flex;justify-content:space-between}.inv-totals .grand{font-size:1.2rem;font-weight:900;border-top:2px solid #111;padding-top:8px}.inv-totals .rem{background:#fdf6de;border:1px solid #e4cb73;padding:9px 12px;border-radius:8px;font-weight:800}.btn-p{display:block;margin:16px auto 0;padding:10px 22px;background:#d4af37;border:none;border-radius:8px;font-weight:800;cursor:pointer}@media print{.btn-p{display:none}.paper{border:none;padding:0}}</style></head><body><div class="paper">${container.innerHTML}</div><button class="btn-p" onclick="window.print()">طباعة / حفظ PDF</button></body></html>`;
    const blob = new Blob([htmlDoc], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `1v1-invoice-${b.code}.html`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("تم تحميل الفاتورة بنجاح");
  });
  document.getElementById("toggleThermalBtn").addEventListener("click", () => {
    document.getElementById("invShell").classList.toggle("thermal");
  });
  document.getElementById("copyInvBtn").addEventListener("click", () => {
    navigator.clipboard?.writeText(invoiceText).then(() => toast("تم نسخ نص الفاتورة")).catch(() => toast("تم نسخ نص الفاتورة"));
  });
  document.getElementById("shareInvBtn").addEventListener("click", async () => {
    if (navigator.share) {
      try { await navigator.share({ title: `فاتورة #${b.code}`, text: invoiceText, url: location.href }); return; } catch (_) {}
    }
    navigator.clipboard?.writeText(location.href);
    toast("تم نسخ رابط الفاتورة للمشاركة");
  });
})();
