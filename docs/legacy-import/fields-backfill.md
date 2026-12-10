# بازخوانی فیلدها و دسته‌بندی از سامانه قدیمی (Fields & Category Backfill)

بعد از اینکه فایل‌های `tbl_FileSanad` وارد سامانه شدند (همه زیر ریشه «واردات»)،
این ابزار **همان اسناد واردشده** را غنی می‌کند — بدون خواندن دوباره هیچ فایلی:

1. فیلدهای سطح سند از `tbl_ParvandehSanadPeyvaste3` را به‌صورت متادیتای ساختاریافته روی سند می‌گذارد.
2. سند را از «واردات» به مسیر **گروه‌بندی → پرونده** منتقل می‌کند.

## چرا کنسول جدا (Dms.LegacyBackfill)

- رمز اتصال فقط در حافظه همان اجرا می‌ماند (مثل حالت ورود مستقیم).
- از همان سرویس‌های دامین (`UpdateDocumentCommand`، `UpdateMetadataCommand`) استفاده می‌کند؛
  پس اعتبارسنجی اسکیما، نسخه‌بندی متادیتا و ردیابی حسابرسی همه فعال‌اند.
- روی سرور تولید با یک دستور اجرا می‌شود؛ نیازی به SSH یا تغییر UI نیست.
- با `--dry-run` فقط گزارش می‌دهد؛ اجرای واقعی قابل توقف و ازسرگیری است
  (سندهایی که متادیتای `legacy_sanad_id` دارند رد می‌شوند).

## نگاشت فیلدها

| ستون قدیمی | کد فیلد جدید | نوع |
|---|---|---|
| Mozoe | `mozoe` | LongText (قابل جستجو) |
| ShomareName | `shomare_name` | Text |
| SanadNumber | `sanad_number` | Text |
| DateSanad | `date_sanad` | Date (شمسی→میلادی، همان منطق ParseDate موجود) |
| IDErsalKonnadeh → tbl_ErsalKonandegan.Title | `ersal_konandeh` | Text |
| IDDaryaftKonnadeh → tbl_ErsalKonandegan.Title | `daryaft_konandeh` | Text |
| idTabageBandi → tbl_TabageBandiSanad2.Onvan | `tabaghe_bandi_sanad` | Text |
| IDVazeyatSanad → tbl_VazeyatParvandeh.Onvan | `vazeyat_sanad` | Text |
| NoeFormePeyvast → tbl_NoePeyvast.Onvan | `noe_peyvast` | Text |
| — | `legacy_sanad_id` | Text (نشانگر انتقال + کلید اتصال، قابل جستجو) |

فیلدهای سفارشی Fild1..fild7 عمداً نادیده گرفته می‌شوند (تصمیم: فیلدهای پرونده از
`CaseFields` موجود فعلاً کافی است؛ فاز بعد در صورت نیاز).

## ساختار دسته‌بندی جدید

- پرونده‌دار: `واردات/<مسیر گروه‌بندی پرونده>/پرونده {id} (شماره …) - {موضوع}`
  (مسیر از `tbl_Parvandeh.idGrouhBandi` روی درخت `tbl_GrouhBandi` با `IDvaled`).
- بدون پرونده: `واردات/<مسیر گروه‌بندی سند>/بدون پرونده`
  (مسیر از `IDGrouhBandiSanad` روی درخت `tbl_GrouhBandiSanad` با `IDValed`).
- دسته‌های موجود با همان نام پیدا و reuse می‌شوند (سازگار با idempotency ورود).

## تطبیق سند قدیمی با سند جدید

- همه ردیف‌های `import_source_index` خوانده می‌شوند و `source_id`هایی با الگوی
  `sanad-{IDSanad}-file-{ID}` استخراج می‌شوند — **بدون وابستگی به نام sourceSystem**
  (ممکن است ورود با نام دیگری انجام شده باشد).
- هر چند فایلِ یک سند، همان متادیتا و دسته سند والد را می‌گیرند.

## پیش‌نیاز: اسکیمای فیلدها

`UpdateMetadataCommand` متادیتا را با اسکیمای نوع سند اعتبارسنجی می‌کند؛ پس قبل از بک‌فیل:

1. `LegacySchemaFields()` (در `LegacySql.cs`) با فیلدهای جدول بالا توسعه می‌یابد
   تا **ورودهای بعدی** خودکار داشته باشند.
2. ابزار بک‌فیل برای هر نوع سندِ تحت تأثیر (`LEGACY-NOE-*` و `GENERAL` که اسناد واردشده دارند)
   یک نسخه اسکیمای جدید با این فیلدها publish می‌کند (از سرویس ماژول DocumentTypes)،
   بعد متادیتا را می‌نویسد.

## اجرا روی تولید

```bash
# ۱) یک بار، روی ماشینی که به SQL قدیمی دسترسی دارد — پسورد از env خوانده می‌شود:
cd deploy
read -s LEGACY_SQL_PASSWORD   # یا: export LEGACY_SQL_PASSWORD=...
export LEGACY_SQL_DSN="Server=IP;Database=ArchiveSaman;User Id=dms_reader;Encrypt=no;TrustServerCertificate=yes"
docker compose --profile backfill run --rm backfill --dry-run
# ۲) پس از بررسی گزارش:
docker compose --profile backfill run --rm backfill
```

خروجی: تعداد سندهای تطبیق‌یافته/بدون تطبیق، دسته‌های ساخته‌شده، متادیتاهای نوشته‌شده؛
لاگ خطا به stderr. دوباره‌کاری بی‌اثر است (ادامه همان ابزار resumable است).
