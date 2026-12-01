import { describeShareError } from './components/sharing/sharingStrings';

/**
 * Every Persian UI string in one place, so wording stays consistent and a second language later
 * is a new table rather than a hunt through components.
 */
export const t = {
  appTitle: 'مدیریت اسناد',
  username: 'نام کاربری',
  password: 'گذرواژه',
  signIn: 'ورود',
  signOut: 'خروج',
  mustChangePassword: 'باید گذرواژه‌ی خود را تغییر دهید.',

  browse: 'اسناد',
  newDocument: 'سند جدید',
  recycleBin: 'سطل بازیافت',
  categories: 'پوشه‌ها',
  allDocuments: 'همه‌ی اسناد',
  folderMenu: 'عملیات پوشه',
  viewFolderDocuments: 'مشاهده اسناد',
  fiscalYear: 'سال مالی',
  fiscalYearOpen: 'سال جاری',
  fiscalYearClosed: 'فقط گزارش',
  fiscalYearClosedBanner: 'این سال بسته است و فقط برای گزارش است.',
  fiscalYearFiling: 'سند جدید در سال جاری ثبت می‌شود.',
  fiscalYearQuickUploadClosed: 'بارگذاری سریع در سال بسته خاموش است. سال جاری را از بالای صفحه انتخاب کنید.',
  includeSubcategories: 'با زیرپوشه‌ها',
  search: 'جستجو در عنوان',
  noDocuments: 'سندی برای نمایش نیست.',
  loading: 'در حال بارگذاری…',
  retry: 'تلاش دوباره',

  title: 'عنوان',
  description: 'توضیحات',
  category: 'پوشه',
  pickCategory: 'پوشه را انتخاب کنید',
  documentType: 'نوع سند',
  tags: 'برچسب‌ها',
  tagsHelp: 'برای افزودن برچسب Enter بزنید.',
  watermark: 'واترمارک',
  indicatorNumber: 'شماره اندیکاتور',
  registerIndicator: 'ثبت در اندیکاتور',
  registerIndicatorConfirm:
    'شماره بعدی اندیکاتور به این سند داده می‌شود. این شماره بعداً قابل تغییر یا حذف نیست و روی صفحه‌های پیش‌نمایش و چاپ هم می‌آید.',
  indicatorRegistered: 'سند در اندیکاتور ثبت شد.',
  indicatorRegisteredBySystem: 'به‌صورت خودکار',
  watermarkHelp: 'روی صفحه‌های پیش‌نمایش و چاپ نوشته می‌شود. خالی بگذارید تا این سند واترمارک نداشته باشد.',
  file: 'فایل',
  chooseFile: 'انتخاب فایل',
  changeDescription: 'شرح تغییر',
  version: 'نسخه',
  versions: 'تاریخچه‌ی نسخه‌ها',
  current: 'جاری',
  effective: 'منتشرشده',
  size: 'حجم',
  updatedAt: 'آخرین تغییر',
  createdAt: 'ایجاد',
  uploadedBy: 'بارگذاری',
  sha256: 'اثر انگشت SHA-256',
  download: 'دریافت',
  downloadVersion: 'دریافت این نسخه',
  addVersion: 'افزودن نسخه‌ی جدید',
  save: 'ذخیره',
  cancel: 'انصراف',
  edit: 'ویرایش',
  delete: 'حذف',
  deleteReason: 'دلیل حذف',
  deleteConfirm: 'سند به سطل بازیافت منتقل می‌شود و قابل بازگردانی است.',
  restore: 'بازگردانی',
  deletedAt: 'زمان حذف',
  submit: 'ثبت سند',
  uploading: 'در حال بارگذاری فایل',
  uploadFinishing: 'فایل ارسال شد و روی سرور ذخیره می‌شود…',
  saving: 'در حال ثبت…',
  registeringDocument: 'در حال ثبت سند…',
  registeringDocumentSlow: 'اگر فایل یا مشخصات زیاد باشد، این مرحله کمی طول می‌کشد. صفحه را نبندید.',
  duplicateNotice: 'این فایل قبلاً ثبت شده و دوباره ثبت نمی‌شود:',
  stagedFromQuickUpload: 'این فایل در بارگذاری سریع فرستاده شده و برای ثبت آماده است.',
  duplicateBlocked: 'این فایل قبلاً در سیستم ثبت شده است. به‌جای سند تازه، سند موجود را باز کنید.',
  notFound: 'سند پیدا نشد یا اجازه‌ی دیدن آن را ندارید.',
  forbidden: 'اجازه‌ی این کار را ندارید.',
  staleVersion: 'پس از باز کردن این صفحه، نسخه‌ی تازه‌تری ثبت شده است. صفحه را تازه کنید.',
  noCreatableCategory: 'در هیچ پوشه‌ای اجازه‌ی ثبت سند ندارید.',
  noCreatableCategoryHelp:
    'برای باز شدن فرم ثبت سند، روی همان پوشه هم «دیدن سند» و هم «ثبت سند» لازم است (یکی به‌تنهایی کافی نیست). پس از اعطا، دوباره به این صفحه بیایید.',
  noCreatableCategoryAdminHint:
    'نقش مدیر به‌تنهایی دسترسی محتوا نمی‌دهد. یا از دکمهٔ زیر روی پوشهٔ ریشه به خودتان دسترسی بدهید، یا در مدیریت پوشه‌ها «اعطای دسترسی ثبت سند» را بزنید.',
  grantMyselfCreate: 'اعطای دسترسی ثبت به من روی پوشه‌ی ریشه',
  grantMyselfCreateDone: 'دسترسی داده شد؛ فرم ثبت باز می‌شود.',
  openCategoriesAdmin: 'مدیریت پوشه‌ها و دسترسی‌ها',
  scanPending: 'در انتظار بررسی ضدبدافزار',
  scanInfected: 'قرنطینه‌شده',
  scanFailed: 'بررسی ناموفق',
  created: 'سند ثبت شد.',
  versionAdded: 'نسخه‌ی جدید ثبت شد.',
  saved: 'ذخیره شد.',
  deleted: 'سند به سطل بازیافت رفت.',
  restored: 'سند بازگردانی شد.',
  previous: 'قبلی',
  next: 'بعدی',
  of: 'از',
  menu: 'پوشه‌ها',
  back: 'بازگشت',
  metadata: 'مشخصات سند',
  editMetadata: 'ویرایش مشخصات',
  upgradeSchema: 'انتقال به آخرین نسخه‌ی نوع سند',
  upgradeSchemaHelp: 'فرم با نسخه‌ی جدیدتر نوع سند پر می‌شود و ممکن است فیلدهای تازه‌ای بخواهد.',
  revisionCreated: 'بازنگری تازه ثبت شد.',
  updatedInPlace: 'مشخصات به‌روز شد.',
  unchanged: 'تغییری نبود.',
  changeKindInitial: 'نسخه‌ی اول',
  changeKindContent: 'فایل جدید',
  changeKindMetadata: 'تغییر مشخصات',
  changeKindBoth: 'فایل و مشخصات',
  documentTypes: 'انواع سند',
  administration: 'مدیریت',
  userGuide: 'راهنمای استفاده',
  userGuideShort: 'راهنما',

  searchEverything: 'جستجو در اسناد',
  searchButton: 'جستجو',
  searchPlaceholder: 'عنوان، متن، مشخصات…',
  searchResults: 'نتیجه',
  searchNothing: 'سندی با این مشخصات پیدا نشد.',
  searchDegraded: 'موتور جستجو در دسترس نیست؛ فقط در عنوان، توضیح و نام فایل جستجو شد.',
  allVersions: 'جستجو در نسخه‌های قبلی',
  allTypes: 'همه‌ی انواع',
  allCategories: 'همه‌ی پوشه‌ها',
  allFiscalYears: 'همه‌ی سال‌های مالی',
  olderVersion: 'نسخه‌ی قبلی',
  draftVersion: 'پیش‌نویس',

  preview: 'پیش‌نمایش',
  previewPending: 'پیش‌نمایش در حال آماده شدن است…',
  previewNotSupported: 'برای این نوع فایل پیش‌نمایش وجود ندارد.',
  previewFailed: 'ساخت پیش‌نمایش ناموفق بود.',
  previewScan: 'تا پایان بررسی ضدبدافزار، پیش‌نمایش در دسترس نیست.',
  reprocess: 'پردازش دوباره',
  reprocessQueued: 'پردازش دوباره در صف قرار گرفت.',
  rereadText: 'خواندن دوبارهٔ متن (OCR)',
  rereadTextQueued: 'فایل این سند برای خواندن دوبارهٔ متن (OCR) در صف قرار گرفت. چند دقیقه بعد در جستجو پیدا می‌شود.',
  scanBlockedAction: 'این فایل هنوز از بررسی ضدبدافزار نگذشته است و تا آن زمان باز یا دریافت نمی‌شود. مدیر سامانه می‌تواند در صفحهٔ «جستجو و OCR» بررسی بدافزار را خاموش کند.',
  draftBlockedAction: 'این نسخه پیش‌نویس است و هنوز تأیید نشده؛ فقط نویسنده، بررسی‌کنندهٔ کار یا دارندهٔ مجوز «دیدن پیش‌نویس» به آن دسترسی دارد.',
  malwareScan: 'بررسی بدافزار (ClamAV)',
  malwareScanHelp:
    'وقتی روشن است، هر فایل تازه تا پایان بررسی ضدبدافزار باز، دریافت یا OCR نمی‌شود. با خاموش کردن، فایل‌هایی که منتظر بررسی مانده‌اند (مثلاً فایل‌های سیستم قدیمی) آزاد می‌شوند و پیش‌نمایش و OCR آن‌ها در پس‌زمینه انجام می‌شود.',
  malwareScanNotConfigured:
    'برای این سرور اسکنر بدافزار (ClamAV) تنظیم نشده است؛ فایل‌ها بدون بررسی پذیرفته می‌شوند. اگر فایل‌هایی از قبل منتظر بررسی مانده‌اند، «آزاد کردن فایل‌های منتظر» را بزنید.',
  malwareScanOn: 'روشن',
  malwareScanOff: 'خاموش',
  malwareScanTurnOff: 'خاموش کردن بررسی بدافزار',
  malwareScanTurnOn: 'روشن کردن بررسی بدافزار',
  malwareScanConfirmOff:
    'با خاموش کردن، فایل‌های تازه و فایل‌های منتظر بدون بررسی ضدبدافزار در دسترس قرار می‌گیرند. ادامه می‌دهید؟',
  malwareScanWaiting: 'فایل منتظر بررسی',
  malwareScanRelease: 'آزاد کردن فایل‌های منتظر',
  malwareScanTurnedOff: 'بررسی بدافزار خاموش شد؛ فایل‌های منتظر در پس‌زمینه آزاد و پردازش می‌شوند.',
  malwareScanTurnedOn: 'بررسی بدافزار روشن شد.',
  reprocessAll: 'خواندن دوبارهٔ همهٔ فایل‌ها (OCR)',
  reprocessAllHelp:
    'پیش‌نمایش و متن (OCR) همهٔ فایل‌ها را دوباره در صف می‌گذارد؛ برای فایل‌های ورودی از سیستم قدیمی که هنوز خوانده نشده‌اند. فایل‌هایی که متن دارند سریع رد می‌شوند و متن اصلاح‌شدهٔ دستی دست نمی‌خورد.',
  reprocessAllConfirm: 'همهٔ فایل‌ها برای پیش‌نمایش و OCR در صف قرار می‌گیرند و ممکن است چند ساعت طول بکشد. ادامه می‌دهید؟',
  reprocessAllQueued: 'همهٔ فایل‌ها برای خواندن دوباره در صف قرار گرفتند؛ پیشرفت را در همین صفحه ببینید.',
  page: 'صفحه',
  print: 'چاپ',
  preparingPrint: 'آماده‌سازی چاپ…',

  searchAdmin: 'جستجو و نمایه',
  ocrLead: 'متن داخل فایل، از جمله صفحات اسکن‌شده، با OCR خوانده می‌شود و در جستجو می‌آید.',
  ocrFiles: 'فایل‌های OCR',
  ocrCharacters: 'نویسهٔ خوانده‌شده با OCR',
  textLayerFiles: 'لایهٔ متن',
  textCharacters: 'نویسهٔ لایهٔ متن',
  emptyFiles: 'بدون متن',
  ocrActivity: 'کارهای استخراج متن',
  ocrActivityHelp: 'هر ردیف یک فایل است: چطور خوانده شد، چند نویسه درآمد، و اگر خطا داد همان متن خطا.',
  ocrSearchPlaceholder: 'نام فایل، عنوان سند یا متن خطا…',
  ocrNothing: 'موردی با این مشخصات نیست.',
  ocrAll: 'همه',
  ocrTextTitle: 'متن خوانده‌شده',
  ocrTextOpen: 'دیدن متن',
  ocrTextEmpty: 'از این فایل متنی خوانده نشده است.',
  ocrTextPlaceholder: 'از این فایل متنی خوانده نشده است؛ متن را اینجا وارد کنید تا در جستجو بیاید.',
  ocrTextHelp: 'اشتباه‌های OCR را اصلاح کنید یا متن جاافتاده را اضافه کنید. پس از ذخیره، سند با همین متن جستجو می‌شود و OCR دوباره آن را بازنویسی نمی‌کند.',
  ocrTextReadOnly: 'فقط خواندنی: برای اصلاح متن به دسترسی ویرایش همین سند نیاز دارید.',
  ocrTextSaved: 'متن ذخیره شد و نمایهٔ جستجو به‌روز می‌شود.',
  ocrTextEdited: 'اصلاح دستی',
  ocrTextNoAccess:
    'متن فایل جزو محتوای سند است و نقش مدیریت جستجو به‌تنهایی آن را باز نمی‌کند. برای دیدن آن باید روی سند (یا پوشهٔ آن) دسترسی مشاهده داشته باشید.',
  ocrTextNoEdit: 'برای اصلاح متن باید روی این سند دسترسی ویرایش داشته باشید.',
  ocrTextTooLong: 'متن بیش از اندازهٔ مجاز است.',
  ocrTextChanged: 'تغییرات ذخیره نشده دارید. بدون ذخیره بسته شود؟',
  ocrRerun: 'OCR دوباره',
  ocrRerunHelp: 'فایل دوباره خوانده می‌شود؛ متن فعلی تا آماده شدن متن تازه در جستجو می‌ماند.',
  ocrRerunQueued: 'فایل برای خواندن دوباره در صف قرار گرفت.',
  ocrRerunEdited: 'متن این فایل دستی اصلاح شده است؛ OCR دوباره آن را بازنویسی نمی‌کند.',
  inFile: 'جستجو در متن فایل',
  inFileHelp: 'بخشی از کلمه هم کافی است. برای متن OCR که ممکن است کامل تشخیص داده نشده باشد.',
  searchOcrHint: 'جستجو عنوان و متن داخل فایل را می‌گردد، از جمله متنی که OCR از اسکن خوانده است.',
  engine: 'موتور جستجو',
  extractor: 'استخراج متن و OCR',
  enabled: 'فعال',
  disabled: 'غیرفعال',
  unreachable: 'در دسترس نیست',
  liveIndex: 'نمایه‌ی فعال',
  indexedVersions: 'نسخه‌های نمایه‌شده',
  extractions: 'وضعیت استخراج متن',
  reindex: 'بازسازی نمایه',
  reindexHelp: 'نمایه از روی پایگاه داده و متن‌های ذخیره‌شده از نو ساخته می‌شود؛ OCR تکرار نمی‌شود و جستجو در این مدت کار می‌کند.',
  reindexQueued: 'بازسازی نمایه در صف قرار گرفت.',
  retryFailed: 'تلاش دوباره برای موارد ناموفق',
  retryQueued: 'مورد دوباره در صف قرار گرفت.',
  engineDisabledHelp:
    'OpenSearch پیکربندی نشده است (Dms:Search:OpenSearchUrl خالی است). جستجوی عنوان/توضیح/نام فایل روی پایگاه داده همچنان کار می‌کند؛ برای جستجوی تمام‌متن، پروفایل search را بالا بیاورید و DMS_OPENSEARCH_URL=http://opensearch:9200 را تنظیم کنید.',
  engineUnreachableHelp:
    'آدرس OpenSearch تنظیم شده ولی سرویس پاسخ نمی‌دهد. وضعیت کانتینر opensearch و شبکه را بررسی کنید.',
  extractorLocalHelp: 'استخراج متن با Tesseract محلی روی میزبان worker فعال است (بدون Tika).',
  extractorTikaHelp: 'استخراج متن از طریق Tika Server انجام می‌شود.',
  extractorDisabledHelp: 'استخراج متن و OCR خاموش است؛ فقط فراداده و نام فایل قابل جستجو خواهد بود.',
} as const;

/** Server error codes worth a friendlier sentence than the English problem detail. */
export function describeError(error: unknown): string {
  if (error && typeof error === 'object' && 'status' in error) {
    const { status, code, message } = error as { status: number; code?: string; message: string };
    if (code === 'version.stale') return t.staleVersion;
    if (code === 'search.text_no_access') return t.ocrTextNoAccess;
    if (code === 'search.text_no_edit') return t.ocrTextNoEdit;
    if (code === 'search.text_too_long') return t.ocrTextTooLong;
    if (code === 'search.text_edited') return t.ocrRerunEdited;
    if (code === 'document.duplicate_file') return t.duplicateBlocked;
    if (code === 'storage.scan_incomplete' || code === 'search.scan_pending') return t.scanBlockedAction;
    if (status === 403 && /malware scan|quarantined/i.test(message ?? '')) return t.scanBlockedAction;
    if (status === 403 && /is a draft/i.test(message ?? '')) return t.draftBlockedAction;
    if (code === 'storage.scanner_not_configured') return t.malwareScanNotConfigured;
    if (code === 'fiscal_year.closed') return 'این سال مالی بسته است و فقط برای گزارش‌گیری است.';
    if (code === 'category.root_fixed') return 'پوشه‌ی ریشه‌ی سامانه جابه‌جا نمی‌شود.';
    if (code === 'category.duplicate_code') return 'در مقصد پوشه‌ی دیگری با همین کد وجود دارد.';
    if (code === 'category.duplicate_name') return 'در مقصد پوشه‌ی دیگری با همین نام وجود دارد.';
    const shareMessage = describeShareError(code);
    if (shareMessage) return shareMessage;
    if (status === 404) return t.notFound;
    if (status === 403) return t.forbidden;
    if (status === 0) return 'ارتباط با سرور برقرار نشد.';
    return message;
  }

  return String(error);
}
