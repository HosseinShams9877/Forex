# استقرار Forex Platform روی Vercel

## شروع با Neon

1. پروژه را در Vercel با قالب Next.js وارد کنید و دسترسی به **System Environment Variables** را روشن بگذارید.
2. در محیط **Production**، `DATABASE_URL` را با رشتهٔ اتصال Pooled از Neon و `AUTH_SECRET` را با یک مقدار تصادفی حداقل ۳۲ کاراکتری تنظیم کنید. نام دامنه از Vercel گرفته می‌شود. تنظیمات دیگری مثل مدت نشست و نام سایت مقدار پیش‌فرض دارند.
3. در Build تولیدی، برنامه Prisma Client را تولید و migration را اجرا می‌کند. برای Neon نشانی مستقیم از نشانی Pooled به دست می‌آید. اگر `DIRECT_DATABASE_URL` یا `DATABASE_URL_UNPOOLED` تنظیم شده باشد، همان نشانی اولویت دارد. دیتابیس و جدول‌ها باید قبل از استفاده از Preview آماده باشند، زیرا Buildهای Preview مهاجرت خودکار اجرا نمی‌کنند.
4. بدون Bucket، فایل‌ها در PostgreSQL ذخیره می‌شوند و سقف هر فایل ۴ MiB است. برای ویدیو و ZIP بزرگ می‌توانید بعداً S3 را طبق تنظیمات پایین فعال کنید. حالت خرید آزمایشی در Production خاموش است. [محدودیت اندازهٔ درخواست در Vercel](https://vercel.com/docs/functions/limitations#request-body-size)

## آماده‌سازی

1. مخزن را در Vercel به‌عنوان پروژهٔ Next.js وارد کنید. پوشهٔ ریشه همان پوشهٔ شامل `package.json` است. در تنظیمات پروژه Node.js نسخهٔ ۲۴ یا ۲۲ را انتخاب کنید. `vercel.json` دستورهای نصب و ساخت را تنظیم می‌کند.
2. در صورت استفاده از Preview، برای آن اتصال PostgreSQL و `AUTH_SECRET` جداگانه تنظیم کنید. اگر داده‌های نسخهٔ محلی را منتقل می‌کنید، رکوردها و فایل‌های موجود را منتقل کنید و کلید شیءها را حفظ کنید.
3. متغیرهای زیر را در تنظیمات Vercel برای هر محیط قرار دهید.

| متغیر | مقدار |
| --- | --- |
| `DATABASE_URL` | آدرس PostgreSQL زمان اجرا، ترجیحاً آدرس pooler ارائه‌دهنده |
| `DIRECT_DATABASE_URL` | در صورت جدا بودن آدرس مستقیم PostgreSQL، برای اجرای migration در محیط انتشار |
| `AUTH_SECRET` | رشتهٔ تصادفی محرمانهٔ حداقل ۳۲ کاراکتری. تولید با `openssl rand -base64 48` |
| `APP_URL` | مبدأ HTTPS دامنهٔ اصلی، مانند `https://example.com`. در Preview می‌توانید با فعال بودن System Environment Variables مقدار را به Vercel بسپارید. در Production نیز آدرس پروژهٔ Vercel می‌تواند مقدار جایگزین باشد. |
| `STORAGE_DRIVER` | اختیاری. در Vercel پیش‌فرض `database` است. برای فایل بزرگ، `s3` را با تنظیمات کامل Bucket فعال کنید. |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET` | مبدأ HTTPS سرویس سازگار با S3، ناحیه و نام Bucket |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | کلید سرویس با دسترسی محدود به Bucket برنامه |
| `PAYMENTS_SANDBOX` | در Production خودکار خاموش است. برای آزمون خرید در Preview همراه با `PAYMENTS_PROVIDER=mock` روی `true` قرار دهید. |

کلیدهای محلی را در مخزن یا `.env.example` قرار ندهید. برای تنظیم خودکار آدرس Preview باید متغیرهای سیستمی Vercel در دسترس باشند. [متغیرهای سیستمی Vercel](https://vercel.com/docs/environment-variables/system-environment-variables)

## تنظیم اختیاری S3

- Bucket را خصوصی نگه دارید. سرویس باید درخواست‌های SigV4 با آدرس path-style، آپلود شرطی، `HEAD`، خواندن محدوده‌ای و کپی شرطی بر اساس ETag را پشتیبانی کند. کلید برنامه برای خواندن، نوشتن، کپی و حذف به مجوز نیاز دارد.
- تصاویر بارگذاری‌شده از پنل در اجرای محلی در `public/uploads/covers/` و در Vercel در پیشوند `covers/` در Bucket ذخیره می‌شوند. برای انتقال عکس‌های محلی، محتویات این پوشه را با همان نام فایل‌ها به پیشوند `covers/` در Bucket منتقل کنید تا نشانی‌های موجود همچنان کار کنند. [سیستم فایل Vercel Functions](https://vercel.com/docs/functions/runtimes#file-system-support)
- ویدیوهای جدید در اجرای محلی در `public/uploads/videos/` ذخیره می‌شوند. در Vercel، مرورگر ویدیو را با URL امضاشده به S3 می‌فرستد و برنامه پس از بررسی نوع و اندازه، آن را به `videos/` منتقل می‌کند. هنگام انتقال دادهٔ محلی، فایل‌های ویدیو را با حفظ نام به همین پیشوند منتقل کنید. ویدیوهای قدیمی ممکن است در `storage/videos/` باشند.
- در CORS خود Bucket، دامنهٔ Production و دامنهٔ ایستای Preview را اضافه کنید. برای آپلود مستقیم، `PUT` و هدرهای `Content-Type` و `If-None-Match` را مجاز کنید. اگر از دامنهٔ متغیر Preview استفاده می‌کنید، مبدأ همان Preview را هم مجاز کنید.
- برای پیشوند `tmp/` قانون Lifecycle تعریف کنید تا آپلودهای ناتمام یا رهاشده پس از یک روز حذف شوند. فایل‌های متصل به دوره در مسیر نهایی ذخیره می‌شوند.
- آپلود ZIP مستقیماً به S3 انجام می‌شود. برای خروجی هم برنامه پس از بررسی ثبت‌نام در دوره، پیوند دانلود دارای اعتبار ۱۲۰ ثانیه صادر می‌کند. عکس نمایه تا ۴ MiB از برنامه عبور می‌کند تا درخواست multipart در محدودیت تابع جا بگیرد. [محدودیت توابع Vercel](https://vercel.com/docs/functions/limitations) · [راهنمای انتقال مستقیم فایل](https://vercel.com/kb/guide/how-to-bypass-vercel-body-size-limit-serverless-functions)

نمونهٔ CORS برای S3 با جایگزینی دامنه‌ها

```json
[
  {
    "AllowedOrigins": ["https://example.com", "https://preview.example.com"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["Content-Type", "If-None-Match"],
    "MaxAgeSeconds": 600
  }
]
```

## اولین انتشار و بررسی

برای اعمال دستی migration، مثلاً برای پایگاه Preview، در محیط مطمئن انتشار و با آدرس PostgreSQL هدف اجرا کنید.

```bash
npm run db:migrate:prod
```

برای ایجاد اولین مدیر، با همان تنظیمات اجرا کنید. دستور رمز را به‌صورت تعاملی دریافت می‌کند.

```bash
npm run db:generate:prod
npm run create-admin
```

در Vercel یک Preview بسازید و صفحهٔ اصلی فارسی، تغییر به انگلیسی، ورود به `/admin`، آپلود و دانلود ZIP، و مسیر نامعتبر را بررسی کنید. خرید آزمایشی را در Preview انجام دهید. انتشار عمومی با Sandbox خاموش انجام می‌شود. خرید واقعی به اتصال و اعتبارسنجی یک درگاه واقعی نیاز دارد و نسخهٔ فعلی تنها درگاه آزمایشی را پیاده‌سازی می‌کند.

`npm run seed:fa` ترجمهٔ محتوای نمونهٔ موجود را در فیلدهای خالی پر می‌کند. ترجمهٔ نوشته‌ها و دوره‌های خودتان را در فیلدهای فارسی پنل وارد کنید.
