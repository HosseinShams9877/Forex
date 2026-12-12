import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { basename, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

const [, , base, database] = process.argv;
assert.ok(base && database && basename(database) === "locale-verify.db",
  "Pass the test server origin and the disposable locale-verify.db.");
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.LOCALE_PLAYWRIGHT ?? "playwright-core");
const db = new DatabaseSync(resolve(database));
const browser = await chromium.launch({ executablePath: process.env.LOCALE_BROWSER || undefined });
const context = await browser.newContext({ baseURL: base, locale: "en-US", viewport: { width: 360, height: 800 } });
const page = await context.newPage();
const problems = [];
page.on("pageerror", (error) => problems.push(String(error)));
page.on("console", (message) => {
  if (message.type() === "error" && !message.text().startsWith("Failed to load resource")) problems.push(message.text());
});
page.setDefaultTimeout(12_000);

async function visit(path) {
  assert.equal((await page.goto(path)).status(), 200, path);
  await page.getByRole("heading", { level: 1 }).waitFor().catch((error) => {
    throw new Error(`Page heading unavailable at ${path}`, { cause: error });
  });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${path} overflows on mobile`);
}

async function language(locale) {
  const html = page.locator("html");
  assert.equal(await html.getAttribute("lang"), locale);
  assert.equal(await html.getAttribute("dir"), locale === "fa" ? "rtl" : "ltr");
}

async function switchTo(locale) {
  const navigation = page.waitForEvent("framenavigated", (frame) => frame === page.mainFrame());
  await page.getByRole("button", { name: locale === "fa" ? "فارسی" : "English", exact: true }).click();
  await navigation;
  await language(locale);
}

try {
  await visit("/");
  await language("fa");
  assert.match(await page.title(), /آموزش فارکس/);
  assert.equal(await page.getByRole("heading", { level: 1 }).textContent(),
    "معامله در بازار ارز با دید روشن و انضباط");
  console.log("PASS Persian default and RTL with an English browser");

  await visit("/courses?q=trading#site-main");
  await switchTo("en");
  assert.equal(new URL(page.url()).search + new URL(page.url()).hash, "?q=trading#site-main");
  await page.reload();
  await language("en");
  const rejectedOrigin = await page.request.post("/api/locale", {
    headers: { Origin: "https://other.example" }, form: { locale: "en", next: "/" }, maxRedirects: 0,
  });
  assert.equal(rejectedOrigin.status(), 403);
  const rejectedDestination = await page.request.post("/api/locale", {
    headers: { Origin: base }, form: { locale: "en", next: "//other.example/" }, maxRedirects: 0,
  });
  assert.equal(rejectedDestination.status(), 303);
  assert.equal(rejectedDestination.headers().location, "/");
  console.log("PASS locale cookie persists and switching keeps query and fragment");

  const post = db.prepare(`SELECT p.title, p.titleFa, p.slug, s.slug AS section FROM Post p
    JOIN Section s ON s.id = p.sectionId WHERE p.status = 'PUBLISHED' AND p.type = 'ANALYSIS'
    AND p.titleFa IS NOT NULL AND p.contentFa IS NOT NULL LIMIT 1`).get();
  const course = db.prepare("SELECT title, titleFa, slug FROM Course WHERE isActive = 1 AND titleFa IS NOT NULL LIMIT 1").get();
  assert.ok(post && course, "Seed Persian demo content before running the checks.");
  for (const locale of ["en", "fa"]) {
    if (locale === "fa") await switchTo("fa");
    for (const route of ["/", "/analysis", "/trades", "/blog", "/courses", "/about", "/login", "/register"]) {
      await visit(route);
      await language(locale);
    }
    for (const [url, record] of [[`/analysis/${post.section}/${post.slug}`, post], [`/courses/${course.slug}`, course]]) {
      await visit(url);
      assert.equal(await page.getByRole("heading", { level: 1 }).textContent(), locale === "fa" ? record.titleFa : record.title);
    }
    const missing = await page.request.get("/analysis/this-section-does-not-exist");
    assert.equal(missing.status(), 404);
    assert.match(await missing.text(), locale === "fa" ? /صفحه پیدا نشد/ : /Page not found/);
  }
  console.log("PASS eight public pages, localized article and course, and real 404 in both languages");

  const email = `locale+${randomUUID().slice(0, 8)}@example.com`;
  await visit("/register");
  for (const [name, value] of Object.entries({ firstName: "کاربر", lastName: "آزمایش", email, password: "LocaleTest2026" })) {
    await page.locator(`input[name=${name}]`).fill(value);
  }
  await page.getByRole("button", { name: "ایجاد حساب", exact: true }).click();
  await page.waitForURL("**/dashboard");
  const rejected = await page.request.get("/admin", { maxRedirects: 0 });
  assert.equal(rejected.status(), 403);
  assert.match(await rejected.text(), /دسترسی/);
  for (const locale of ["fa", "en"]) {
    if (locale === "en") await switchTo("en");
    for (const route of ["", "/courses", "/orders", "/comments", "/profile"]) {
      await visit(`/dashboard${route}`);
      await language(locale);
    }
  }
  console.log("PASS Persian registration, access guard and all student dashboard pages in both languages");

  assert.equal(db.prepare("UPDATE User SET role = 'ADMIN' WHERE email = ?").run(email).changes, 1);
  for (const locale of ["en", "fa"]) {
    await visit("/admin");
    if (locale === "fa") await switchTo("fa");
    for (const area of ["courses/new", "content/sections", "content/analysis/new", "users", "orders"]) {
      await visit(`/admin/${area}`);
      await language(locale);
    }
    await visit("/admin/courses/new");
    await page.getByLabel(locale === "fa" ? "عنوان فارسی" : "Persian title", { exact: true }).waitFor();
  }
  const courseTitle = `Bilingual course ${randomUUID().slice(0, 8)}`;
  const courseTitleFa = "دورهٔ آزمون دوزبانه";
  for (const [name, value] of Object.entries({
    title: courseTitle, titleFa: courseTitleFa, description: "English description",
    descriptionFa: "توضیح فارسی دوره", price: "12.00",
  })) {
    await page.locator(`[name="${name}"]`).fill(value);
  }
  await page.locator('input[name="isActive"]').check();
  await page.getByRole("button", { name: "ایجاد دوره", exact: true }).click();
  await page.waitForURL("**/edit");
  const { slug } = db.prepare("SELECT slug FROM Course WHERE title = ? AND titleFa = ?").get(courseTitle, courseTitleFa);
  await visit(`/courses/${slug}`);
  assert.equal(await page.getByRole("heading", { level: 1 }).textContent(), courseTitleFa);
  await page.getByText("توضیح فارسی دوره", { exact: true }).waitFor();
  await switchTo("en");
  assert.equal(await page.getByRole("heading", { level: 1 }).textContent(), courseTitle);
  await page.getByText("English description", { exact: true }).waitFor();
  console.log("PASS a course saved in the Persian editor renders its two versions");

  assert.deepEqual(problems, []);
  console.log("PASS six admin pages, Persian editor fields and no browser rendering errors");
} finally {
  await browser.close();
  db.close();
}
