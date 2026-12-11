# GigYar | گیگ‌یار

**هوشمندانه و به صرفه بسته اینترنت بخر**

[وب‌سایت](https://gigyar.github.io/) · [جدول بسته‌ها](https://gigyar.github.io/packages/) · [کوئیز](https://gigyar.github.io/quiz/) · [API](https://gigyar.github.io/api/)

<div dir="rtl">

گیگ‌یار ابزار متن‌باز انتخاب بسته اینترنت همراه اول، ایرانسل، رایتل، شاتل موبایل، آپتل و سامانتل است. به‌جای تعیین برنده با تقسیم سادهٔ قیمت بر حجم، یک برنامهٔ خرید متناسب با روزهای استفاده، نوع سیم‌کارت و ساعات مصرف می‌سازد. جدول، آمار بازار و API از یک دیتاست ساخته می‌شوند. محاسبه در مرورگر انجام می‌شود.

### امکانات

- کوئیز چندمرحله‌ای با ذخیره محلی، بازگشت، ورود بستهٔ اختصاصی و برنامه خرید و تمدید
- سه برنامهٔ واقعاً متفاوت (پیشنهاد گیگ‌یار، ارزان‌ترین، کم‌دردسرترین) و فهرست «این بسته‌ها را برای مصرفت نخر»
- مقایسه اپراتورها و بسته‌ها، جست‌وجوی جدول و فیلتر، تاریخچه واقعی تغییرات
- تخمین مصرف و برآورد قدرت خرید با بودجه ماهانه، حالت کاربران پرمصرف و گیمرها
- اشتراک خلاصه با پیوند، ارسال به تلگرام، کارت PNG و تقویم ICS
- قالب راست‌به‌چپ، حالت روشن و تاریک، فونت Vazirmatn محلی، صفحات HTML استاتیک و SEO
- نصب به شکل وب‌اپ روی گوشی و کامپیوتر، با [راهنمای نصب](https://gigyar.github.io/install/)؛ صفحه‌هایی که یک بار باز شده‌اند، از جمله کوئیز و محاسبه‌اش، بدون اینترنت هم کار می‌کنند

### توسعه

پیش‌نیاز Node.js 24 LTS و Python 3.12 است. اجرای تست مرورگر به Chromium همراه Playwright نیاز دارد.

</div>

```sh
npm ci
npm run dev
npm run check
npm test
npm run build
npx playwright install chromium
npm run test:e2e

python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r scripts/requirements.txt
python -m scripts.catalog validate
python -m unittest discover -s tests -p 'test_*.py'
```

<div dir="rtl">

### داده، الگوریتم و عملیات

- [معماری و روش محاسبه](docs/architecture.md)
- [منابع، به‌روزرسانی و اجرای دستی](docs/catalog.md)
- [API و نمونه پاسخ](https://gigyar.github.io/api/)
- [سیاست داده و انتساب](docs/data-policy.md)
- [راهنمای GitHub Pages و Search Console](docs/publishing.md)
- [مشارکت و گزارش داده](CONTRIBUTING.md)

</div>

## English

GigYar is a free, open-source Iranian mobile data planner for MCI, Irancell, Rightel, Shatel Mobile, Aptel and Samantel. A dynamic program in a browser worker finds the cheapest sequence of package purchases for a usage profile, with a per-purchase hassle cost that turns it into a simple routine, and flags packages that are a bad deal for that usage. Astro renders static HTML and a versioned JSON API for GitHub Pages. Python collectors ingest public operator listings and keep per-operator verification timestamps and observed changes. Access and coverage vary by operator. The reviewed Rightel snapshot covers prepaid, postpaid and data-SIM offers confirmed in the official purchase portal and MyRightel.

Use `npm ci && npm run dev` to start locally. See the [architecture](docs/architecture.md), [collection runbook](docs/catalog.md), and [contributing guide](CONTRIBUTING.md).

Source code is released under the [MIT License](LICENSE). See the [data policy](docs/data-policy.md) for attribution and third-party material.
