# 1v1 PlayStation Lounge — Full-Stack App

تطبيق ويب كامل لحجز **٥ رومات PS5** على مدار **24 ساعة يومياً** مع **تنبيهات تلقائية على Telegram** ولوحة إدارة كاملة.

## المواصفات الافتراضية
- **عدد الرومات:** 5 رومات (كلهم **PS5**)
- **السعر من بعد الساعة 4 م (4 م – 4 ص):** **160 ج.م / ساعة**
- **السعر الصباحي (4 ص – 4 م):** **120 ج.م / ساعة** (**خصم 25%**)
- **العربون (جدية الحجز):** **25%** من الإجمالي (قابل للتعديل من `/admin.html`)
- **واتساب / إنستا باي / فودافون كاش:** `01211676789` (قابل للتعديل من `/admin.html`)
- **الفواتير:** QR، طباعة **A4** و**إيصال حراري 80mm**، إرسال واتساب، نسخ ومشاركة
- **الألوان:** **أسود × رمادي × ذهبي** (مع زر تبديل مباشر لـ **كحلي × ذهبي**)

## تشغيل التنبيهات التلقائية على Telegram (دقيقة واحدة)
1. افتح Telegram وابحث عن **`@BotFather`** → ابعت `/newbot` → اختار اسم للبوت وهتاخد **`TELEGRAM_BOT_TOKEN`**.
2. افتح البوت الجديد بتاعك واضغط **Start**.
3. افتح **`@userinfobot`** على Telegram هيبعتلك رقم الـ **`Id`** بتاعك → ده **`TELEGRAM_CHAT_ID`**.
4. ضيف المتغيرين دول في إعدادات الاستضافة (Render / Railway) — **ممنوع تحطهم جوه الكود أو الشات!**
5. ادخل على `/admin.html` → **الإعدادات والدفع** → اضغط **إرسال رسالة اختبار** للتأكد.

## النشر على Render (موصى به — باستخدام `render.yaml`)
1. ادخل على [render.com](https://render.com) → **New** → **Blueprint**.
2. اختار ريبو `ka2dkashfa/1v1-playstation-lounge` (فرع `main`).
3. أضف المتغيرات:
   - `ADMIN_USERNAME`: `admin`
   - `ADMIN_PASSWORD`: يتولد تلقائياً أو اكتب باسورد قوي
   - `PUBLIC_BASE_URL`: رابط موقعك على Render (مثلاً `https://1v1-playstation-lounge.onrender.com`)
   - `TELEGRAM_BOT_TOKEN`
   - `TELEGRAM_CHAT_ID`
4. اضغط **Apply** — هيبني **Docker** ويشغّل السيرفر مع **Persistent Disk** لحفظ قاعدة البيانات SQLite.

## النشر على Railway
1. ادخل على [railway.app](https://railway.app) → **New Project** → **Deploy from GitHub Repo**.
2. اختار `ka2dkashfa/1v1-playstation-lounge` (هيقرأ `Dockerfile` و`railway.json` تلقائياً).
3. أضف **Volume** مربوط بـ `/app/data` عشان قاعدة البيانات تتحفظ دايماً.
4. أضف نفس متغيرات البيئة أعلاه واضغط Deploy.

## التشغيل المحلي
```bash
npm install
ADMIN_USERNAME=admin ADMIN_PASSWORD="your-strong-password" npm start
```
- واجهة العملاء: `http://localhost:3000/`
- الفاتورة: `http://localhost:3000/invoice.html?code=1V1-XXXX`
- لوحة الإدارة: `http://localhost:3000/admin.html`
