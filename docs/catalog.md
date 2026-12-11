# Catalog and collection

The production catalog is `data/catalog.json` and follows `data/catalog.schema.json` (JSON Schema Draft 2020-12). The current programs for line-specific offers have a separate `data/programs.json` registry. Data in the automated tests never goes into either file.

| Operator | Primary source and scope |
| --- | --- |
| MCI | [Official Notrino purchase listing](https://mci.ir/internet-plans) and [official Hamrahi terms](https://mci.ir/setare1000). The collector reads public listed products, visible volumes, SIM eligibility, purchase menus, and the displayed fair-use cap. The public unlimited listing has conflicting HTML filter metadata, so the visible 80 GB policy is used. The platform applies 10% as the MCI purchase tax based on the operator's published rules. The USSD may open a menu. |
| Irancell | [Official mobile product page](https://irancell.ir/o/1001/mobile-internet-packages) and its anonymous catalog GET. The collector discovers the product group from the page, validates product structure, and reads the VAT in each item. One initial entry has conflicting title and machine classification and is flagged unverified. Cost-per-use subscriptions are displayed but excluded from the optimizer, and Friday offers with uncertain purchasing conditions require further evidence. |
| Rightel | [Official purchase listing](https://package.rightel.ir/select-product) and [MyRightel](https://my.rightel.ir/). The reviewed snapshot contains the regular, restricted-hours and رایتا combined offers listed in the purchase portal and cross-checked against the official pre-payment itemization. On December 11, 2026 the official listing confirmed the same internet offers and prices for postpaid lines, and 13 data-SIM and modem packages were added with tax excluded at 10%. رایتا combined offers stay prepaid-only. The public collector preserves the reviewed snapshot when its source is inaccessible or terms cannot be verified. |
| Shatel Mobile | [Official internet package page](https://shatelmobile.ir/plans-tariffs/internet-packages/). The collector reads each package card: validity, volume, mobile-plus-fixed or voice extras, the displayed price (checked against the card's hidden filter price) and the shop product code used as a stable ID. Prices exclude tax and 10% VAT is added, as the official terms state. Hourly packs, voice-only packs and monthly allotments are skipped, and USSD codes shared by two cards are dropped. The official FAQ says no postpaid line has been announced, so packages are recorded for prepaid lines. |
| Aptel | [Official package page](https://www.aptel.ir/packages) and the public JSON list it loads (`/api/ep/query?scope=public`). The collector reads internet and internet-plus-voice packages for prepaid and postpaid lines, merges same-priced twins into one record, and skips roaming packs. IDs are built from validity, volume and kind (for example `aptel-30d-20gb`) so they survive price changes. Listed prices exclude VAT; the rate is read from the site's own `/api/base/tax` endpoint (10% on December 11, 2026). A USSD code printed for more than one validity is replaced with the official purchase menu `*99#`. |
| Samantel | [Official package page](https://payment.samantel.ir/package) and the public list it loads before a number is entered (`/api/mediator/samantel/?method=getpackagebyproduct&productId=1`). The collector reads general, Nazr-e Ab and night internet packages for prepaid and postpaid lines and skips roaming and voice packs. IDs are built from validity, volume and group (for example `samantel-30d-4gb`, `samantel-30d-14gb-night`). Each row's `price` already includes VAT (10% on December 11, 2026) and is stored as the final price; the page itself shows `priceNoTax`. Night packages work from 1 to 6 AM per the page note. USSD codes are the short-, mid- and long-term menus from Samantel's USSD guide (`*9*3*1*1#`, `*9*3*1*2#`, `*9*3*1*3#`), otherwise `*9*3#`. Packages the page badges for its double-internet plan keep the listed volume, get a note and are stored as `promo` so plans skip them, because Samantel's double-internet page and its purchase page disagree on which packages double. |
| Personalized offers | [MCI Hamrahi](https://mci.ir/setare1000) and [Irancell offers](https://irancell.ir/packages). Program guides are listed separately. Actual quantities and amounts depend on the line and can be entered privately in the quiz. |

Market references examined for research included [Trafit](https://trafit.ir/internet), [NetSaver](https://netsaver.teledark.ir/internet/sim) and [Netyab](https://netyab.vercel.app/packages). Production prices were taken from the primary operator sources.

Volumes use the operator's published package quantities, normalized to MB. `quotas[].hours` is a Tehran local minute-of-day interval with an exclusive end, or `null` for all hours. Overnight intervals can wrap past midnight. `domesticPermille` is the fraction charged against volume for applicable domestic destinations. The default setting models full-price traffic. Daily and short packages use elapsed days. MCI published month labels are modeled as fixed 30-day multiples.

Prices are integer toman. `excluded` requires a tax rate in basis points, with 1000 representing 10%, and `included` is already the final charge. Unknown terms use `null`, `unknown`, or an explicit status. Active offers with limited eligibility may be listed without participating in the optimizer. Market statistics derive only from active, all-hours regular packages with a known final price.

## Refresh and review

```sh
python -m scripts.catalog refresh
python -m scripts.catalog refresh --operator mci --operator irancell --operator shatel --operator aptel --operator samantel
python -m scripts.catalog validate
# Check only Rightel on a permitted connection.
python -m scripts.catalog refresh --operator rightel
```

Refresh checks each operator independently and validates each candidate catalog before replacing its records. A timeout, blocked access, malformed feed or unexpectedly large drop keeps the previous valid list and last successful check timestamp. Deletion requires two healthy complete observations that are at least six hours apart. Manual imports are partial observations, preserve unseen rows and mark input as reviewed. Review provenance before importing. User issue submissions do not become source files automatically.

Inspect the diff and verify representative entries before committing a manual snapshot. For copying the latest published catalog to a local branch, download the last successful workflow's `bastesanj-catalog` artifact to a temporary location, run `python -m scripts.catalog restore --input /path/to/catalog.json`, validate, and review the diff before committing under your own identity. This preserves observed history across the artifact expiry window. Rights and attribution are covered in the [data policy](data-policy.md).


## ورود دادهٔ تأییدشدهٔ رایتل

در ۱۹ آذر ۱۴۰۵، ۳۸ بستهٔ قابل مشاهده در [فروشگاه رایتل](https://package.rightel.ir/select-product) با مبلغ پایه، مالیات ۱۰٪ و مبلغ نهاییِ هر بسته در صفحهٔ پیش از پرداخت [رایتل من](https://my.rightel.ir/) تطبیق داده شدند. فقط قابلیت خرید برای خط اعتباری بررسی شد. بسته‌های محدود به حساب یا طرح PRO در این مجموعه وارد نشده‌اند. هیچ داده‌ای از شماره یا حساب در کاتالوگ نگهداری نمی‌شود. اعتبارهای ماهانه برای برنامه‌ریزی با مضرب ۳۰ روز و سالانه با ۳۶۵ روز مدل می‌شوند. شرایط تکرار خرید و هم‌زمانی که از این منابع مشخص نبودند، نامعلوم ثبت شدند.

1. روی شبکه‌ای که دسترسی مجاز دارد، مشخصات بسته‌های عمومی را از فهرست رایتل یا رایتل من بررسی کنید. مدرک بررسی می‌تواند صفحهٔ عمومی یا تصویر تاریخ‌دارِ بخش قیمت و مشخصات در رایتل من باشد. شماره و اطلاعات حساب را از هر مدرک قابل اشتراک حذف کنید.
2. یک آرایهٔ JSON از رکوردهای مطابق [Schema کاتالوگ](../data/catalog.schema.json) تهیه کنید. برای هر بسته، شناسهٔ پایدار با پیشوند `rightel-`، پیوند رسمی `sourceUrl`، زمان واقعی مشاهده در `verifiedAt` به UTC، حجم و ساعت مصرف، اعتبار، نوع سیم‌کارت، قیمت و وضعیت مالیات را ثبت کنید. قیمت ریالی را به تومان تبدیل کنید. برای مدت یا ساعت نامعلوم، ابتدا شرایط رسمی را تکمیل کنید. برای ترافیک داخلی با تخفیف تأییدنشده، مقدار `1000` در `domesticPermille` معادل محاسبه با نرخ کامل است. امکان تکرار یا هم‌پوشانی نامعلوم را با `null` یا `unknown` ثبت کنید. بستهٔ برداشت تعرفه‌ای به حجم مشخص نیاز ندارد. برای بستهٔ نامحدود، سیاست مصرف منصفانه را هم ثبت کنید.
3. پیش‌نمایش را با همان ورودی اجرا کنید، تغییرات را با شاهد رسمی تطبیق دهید و سپس ورودی را اعمال کنید.

   ```sh
   python -m scripts.catalog import --operator rightel --input /path/to/reviewed-rightel.json --dry-run
   python -m scripts.catalog import --operator rightel --input /path/to/reviewed-rightel.json
   python -m scripts.catalog validate
   git diff -- data/catalog.json
   ```

ورود دستی، بسته‌های عمومی تأییدشده یا توقف عرضهٔ یک بستهٔ موجود را می‌پذیرد. تاریخ مشاهده باید واقعی باشد و جایگزینی رکورد با مشاهده‌ای قدیمی‌تر رد می‌شود. نبودن یک بسته در این ورودی باعث حذف آن نمی‌شود. اجرای Collector به تنهایی قیمت و شرایط نامعلوم را به‌عنوان بستهٔ تأییدشده منتشر نمی‌کند.
