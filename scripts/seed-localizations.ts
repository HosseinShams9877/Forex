import { createHash } from "node:crypto";
import { prisma } from "../src/core/db";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");

const sections = [
  ["major-pairs", "Major Pairs", "جفت‌ارزهای اصلی", "یورو/دلار، پوند/دلار، دلار/ین و دلار/فرانک."],
  ["commodity-currencies", "Commodity Currencies", "ارزهای کالایی", "دلار استرالیا، کانادا و نیوزیلند در برابر ارزهای اصلی."],
  ["macro-outlook", "Macro Outlook", "چشم‌انداز اقتصاد کلان", "بانک‌های مرکزی، نرخ بهره و تقویم داده‌های هفته."],
  ["intraday-setups", "Intraday Setups", "موقعیت‌های درون‌روزی", "موقعیت‌های یک‌روزه با حد ابطال مشخص."],
  ["swing-setups", "Swing Setups", "موقعیت‌های نوسانی", "موقعیت‌های چندروزه در جهت روند تایم‌فریم بالاتر."],
  ["risk-management", "Risk Management", "مدیریت ریسک", "اندازهٔ موقعیت، حد ضرر و کنترل افت سرمایه."],
  ["trading-psychology", "Trading Psychology", "روان‌شناسی معامله", "انضباط، ثبت معاملات و مدیریت واکنش‌های هیجانی."],
] as const;

const posts = [
  {
    original: "EUR/USD weekly outlook: the range holds above 1.0850",
    hash: "c27dc74229cae2bec815d37765d634c9d973a80546200b7278dc2632abbabb99",
    titleFa: "چشم‌انداز هفتگی یورو/دلار: محدوده بالای ۱٫۰۸۵۰ حفظ شده است",
    excerptFa: "جفت‌ارز در محدوده‌ای سه‌هفته‌ای نوسان می‌کند. تقویم داده‌ها ممکن است جهت بعدی را مشخص کند.",
    contentFa: `یورو/دلار برای سومین هفتهٔ پیاپی در محدودهٔ ۱٫۰۸۵۰ تا ۱٫۰۹۸۰ باقی ماند. تا شکسته‌شدن یکی از مرزها، ادامهٔ نوسان در محدوده محتمل است. این تحلیل هر دو سناریوی شکست را بررسی می‌کند.

## سطوح کلیدی

| سطح | اهمیت |
| --- | --- |
| ۱٫۰۹۸۰ | سقف محدوده و مقاومت هفتگی |
| ۱٫۰۸۵۰ | کف محدوده و سطح تعیین‌کننده |
| ۱٫۰۷۸۰ | هدف برآوردی در صورت شکست کف |

## سناریوهای شکست

- **بالای ۱٫۰۹۸۰:** بسته‌شدن کندل هفتگی بالای مقاومت، ابتدا سطح ۱٫۱۰۶۰ را مطرح می‌کند.
- **زیر ۱٫۰۸۵۰:** شکست پایدار در نمودار چهارساعته، سطح ۱٫۰۷۸۰ را به‌عنوان هدف برآوردی نشان می‌دهد.

## تقویم اقتصادی

شاخص قیمت مصرف‌کننده در هفتهٔ آینده می‌تواند محرک بازار باشد. در ۲۴ ساعت منتهی به انتشار داده‌ای مهم، ریسک موقعیت تازه‌ای اضافه نمی‌کنیم. نوسان محتمل است و جهت آن مشخص نیست.

> اندازهٔ معامله باید با شرایط بازار محدود سازگار باشد.`,
  },
  {
    original: "What the next Fed decision means for the dollar",
    hash: "01edf38ba897ba2a8d542dc7fa3182a4d5dbb211660de0f7355cfec042c1e009",
    titleFa: "تصمیم بعدی فدرال رزرو برای دلار چه معنایی دارد؟",
    excerptFa: "مسیر نرخ پیش از جلسه در قیمت‌ها منعکس می‌شود. واکنش دلار به فاصلهٔ پیش‌بینی اعضا و انتظار بازار بستگی دارد.",
    contentFa: `بازار پیشاپیش مسیر نرخ بهره را در قیمت‌ها منعکس می‌کند و کمیته آن را تأیید یا نقض می‌کند. برای واکنش دلار باید انتظار بازار و پیام جلسه را کنار هم دید.

## دو سناریو

۱. حفظ نرخ با لحن انقباضی و پیش‌بینی‌های ثابت می‌تواند ابتدا بازده کوتاه‌مدت را بالا ببرد و به تقویت دلار کمک کند.
۲. کاهش میانهٔ برآورد نرخ‌ها می‌تواند انتظار کاهش نرخ را جلو بیندازد و بخشی از رشد اخیر دلار را برگرداند.

## مدیریت ریسک نزدیک به اعلام تصمیم

دامنهٔ واکنش‌ها به تصمیم بانک مرکزی وسیع است. در این نمونه، موقعیت‌های سفته‌بازانه پیش از اعلام تصمیم بسته می‌شوند تا از نوسان نخستین دور بمانند.`,
  },
  {
    original: "GBP/USD long at demand — 40-pip target, 25-pip invalidation",
    hash: "20f6ebf3672ab61138e44edd6242407253eccf045c4a84bd59b6160ce7b57615",
    titleFa: "نمونهٔ خرید پوند/دلار در محدودهٔ تقاضا",
    excerptFa: "نمونهٔ آموزشی پولبک در تایم‌فریم یک‌ساعته، با توضیح ورود، حد ابطال و هدف.",
    contentFa: `**موقعیت:** پوند/دلار در نمودار یک‌ساعته به محدودهٔ تقاضای ۱٫۲۶۸۰ برگشت. در همان زمان، روند چهارساعته صعودی بود. این نمونه ورود روی پولبک در جهت روند را نشان می‌دهد.

## طرح نمونه

| مرحله | قیمت |
| --- | --- |
| ورود | ۱٫۲۶۸۵، سفارش محدود در لبهٔ محدوده |
| حد ضرر | ۱٫۲۶۶۰، ۲۵ پیپ پایین‌تر از ورود |
| هدف | ۱٫۲۷۲۵، سقف جلسهٔ قبل و ۴۰ پیپ بالاتر از ورود |

**نسبت ریسک به بازده حدود ۱ به ۱٫۶ است.** منطق ورود بر رسیدن قیمت به محدودهٔ تقاضا در روند صعودی استوار است.

## حد ابطال

بسته‌شدن قیمت زیر ۱٫۲۶۶۰ نشان‌دهندهٔ از دست رفتن محدوده است. جابه‌جا‌کردن حد ضرر می‌تواند زیانی فراتر از مقدار پیش‌بینی‌شده ایجاد کند.

این نمونه برای آموزش نوشته شده است. سطوح ممکن است از زمان انتشار تغییر کرده باشند.`,
  },
  {
    original: "The 1% rule: position sizing without the math anxiety",
    hash: "d46ca3d5f98647a2eae3e2d32624eaaea3af7e4b3ba75b9e20f4983f80f2894e",
    titleFa: "قاعدهٔ ۱٪: محاسبهٔ سادهٔ اندازهٔ موقعیت",
    excerptFa: "تعیین اندازهٔ موقعیت بر اساس ریسک ثابت می‌تواند اثر دوره‌های پی‌درپی زیان را محدود کند.",
    contentFa: `هدف قاعدهٔ ۱٪ حفظ توان ادامهٔ معامله در یک دورهٔ زیان است.

## اثر زیان‌های پی‌درپی

اگر در هر معامله ۱٪ از موجودی همان لحظه در معرض ریسک باشد، پانزده زیان متوالی حدود ۱۴٪ سرمایه را کم می‌کند. با ریسک ۱۰٪ به ازای هر معامله، همین توالی به افتی حدود ۷۹٪ می‌رسد.

## محاسبهٔ اندازهٔ موقعیت

اندازهٔ موقعیت برابر است با مبلغ قابل ریسک تقسیم بر فاصلهٔ ورود تا حد ضرر. در یک مثال ساده با حساب ۱۰٬۰۰۰ واحدی، ریسک ۱٪ برابر ۱۰۰ واحد است. با ورود ۱٫۲۶۸۵ و حد ضرر ۱٫۲۶۶۰، فاصلهٔ قیمت ۰٫۰۰۲۵ و اندازهٔ موقعیت ۴۰٬۰۰۰ واحد است. در عمل، ارز حساب و ارزش هر واحد را هم در نظر بگیرید.

## کاربرد قاعده

این روش برای محدود‌کردن اثر چندین زیان متوالی استفاده می‌شود. [ثبت و مرور معاملات](/blog/trading-psychology) هم به شناسایی زودهنگام الگوهای زیان کمک می‌کند.`,
  },
];

const courses = [
  {
    slug: "price-action-foundations", original: "Price Action Foundations",
    hash: "a7f02a3ae61cb587526e85c5d413917c84b49410bda9e3b5baa052b0c8820bbd",
    titleFa: "مبانی پرایس اکشن",
    descriptionFa: `این دوره روش تحلیل ساختار بازار از روی قیمت را آموزش می‌دهد.

## سرفصل‌ها

- حرکت بین تعادل و عدم تعادل بازار
- تفسیر کندل‌ها با توجه به موقعیت آن‌ها روی نمودار
- ترسیم سطوحی که معامله‌گران دنبال می‌کنند
- ساخت یک روال روزانه از بررسی بازار تا ورود

## قالب دوره

شش ماژول آموزشی همراه با کاربرگ و ویدیوی مرور. نمودارها، تمرین‌ها و برگه‌های مرجع به‌صورت فایل قابل دانلود در دسترس هستند.`,
    labels: ["۶ ماژول ویدیویی (۴ ساعت و ۲۰ دقیقه)", "کاربرگ‌های قابل چاپ", "برگهٔ مرجع الگوهای نمودار", "دسترسی دائمی"],
  },
  {
    slug: "position-sizing-mastery", original: "Position Sizing Mastery",
    hash: "96c64c50dab29ad6046c2efe6a967396f3c3ececc9895fdad9be0f500ca3e9b8",
    titleFa: "تسلط بر تعیین اندازهٔ موقعیت",
    descriptionFa: `این دوره به کسر کلی، اندازه‌گیری ریسک به روش درصد ثابت و محاسبات افت سرمایه می‌پردازد.

## سرفصل‌ها

- ارزش مورد انتظار و ریسک ورشکستگی حتی در سیستم‌های با امید مثبت
- مقایسهٔ تعیین اندازه با درصد ثابت و لات ثابت
- محاسبهٔ بازده لازم برای جبران افت سرمایه
- سنجش ریسک پنهان موقعیت‌های همبسته

## قالب دوره

چهار ماژول همراه با صفحه‌گستردهٔ قابل تنظیم و فایل محاسبهٔ اندازهٔ موقعیت.`,
    labels: ["۴ ماژول ویدیویی (۳ ساعت و ۵ دقیقه)", "کاربرگ محاسبهٔ اندازهٔ موقعیت", "جدول‌های مرجع افت سرمایه", "دسترسی دائمی"],
  },
  {
    slug: "order-flow-internals", original: "Order Flow Internals",
    hash: "badd67c3002a7438f48d5f0df3609a15bdd6ee0a51b979032d7ffde21dde2af5",
    titleFa: "جریان سفارش‌ها از نزدیک",
    descriptionFa: "دورهٔ پیشرفتهٔ جریان سفارش‌ها، نقدشوندگی و خواندن حرکت بازار. این دوره در فهرست عمومی منتشر نشده است.",
    labels: [],
  },
];

async function main() {
  let changes = 0;
  for (const [slug, original, nameFa, descriptionFa] of sections) {
    changes += (await prisma.section.updateMany({
      where: { slug, name: original, nameFa: null, descriptionFa: null },
      data: { nameFa, descriptionFa },
    })).count;
  }
  for (const sample of posts) {
    const post = await prisma.post.findFirst({ where: { title: sample.original, titleFa: null, excerptFa: null, contentFa: null } });
    if (!post || hash(post.content) !== sample.hash) continue;
    changes += (await prisma.post.updateMany({
      where: { id: post.id, updatedAt: post.updatedAt, titleFa: null, excerptFa: null, contentFa: null },
      data: { titleFa: sample.titleFa, excerptFa: sample.excerptFa, contentFa: sample.contentFa },
    })).count;
  }
  for (const sample of courses) {
    const course = await prisma.course.findUnique({ where: { slug: sample.slug } });
    if (!course || course.title !== sample.original || hash(course.description) !== sample.hash) continue;
    changes += (await prisma.course.updateMany({
      where: { id: course.id, updatedAt: course.updatedAt, titleFa: null, descriptionFa: null },
      data: { titleFa: sample.titleFa, descriptionFa: sample.descriptionFa },
    })).count;
    for (const [sortOrder, labelFa] of sample.labels.entries()) {
      await prisma.courseIncludeItem.updateMany({ where: { courseId: course.id, sortOrder, labelFa: null }, data: { labelFa } });
    }
  }
  console.log(`Persian demo translations added to ${changes} records.`);
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
