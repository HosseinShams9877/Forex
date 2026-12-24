import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, unlink } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

const [, , base, database] = process.argv;
assert.ok(base && database && basename(database) === "editor-image-verify.db",
  "Pass a local server origin and its disposable editor-image-verify.db.");
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.LOCALE_PLAYWRIGHT ?? "playwright-core");
const db = new DatabaseSync(resolve(database));
const browser = await chromium.launch({ executablePath: process.env.LOCALE_BROWSER });
const page = await browser.newPage({ baseURL: base });
const issues = [];
const uploads = new Set();
const fixture = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jKXsAAAAASUVORK5CYII=", "base64");
const email = `editor-image+${randomUUID().slice(0, 8)}@example.com`;
page.on("pageerror", (error) => issues.push(String(error)));
page.setDefaultTimeout(12_000);

async function attach(picker, image = fixture, name = "chart.png", status = 200) {
  const received = page.waitForResponse((response) => response.url().endsWith("/api/uploads"));
  await picker.setInputFiles({ name, mimeType: "image/png", buffer: image });
  const response = await received;
  assert.equal(response.status(), status);
  if (status !== 200) return;
  const { url } = await response.json();
  const key = /^\/api\/files\/covers\/([a-z0-9]{64}\.png)$/.exec(url)?.[1];
  assert.ok(key);
  const onDisk = resolve("public/uploads/covers", key);
  uploads.add(onDisk);
  assert.deepEqual(await readFile(onDisk), fixture);
  const file = await page.request.get(url);
  assert.equal(file.status(), 200);
  assert.equal(file.headers()["content-type"], "image/png");
  assert.deepEqual(await file.body(), fixture);
  return url;
}

try {
  await page.goto("/register");
  for (const [key, value] of Object.entries({ firstName: "Editor", lastName: "Verification", email, password: "EditorImage2026" })) {
    await page.locator(`input[name="${key}"]`).fill(value);
  }
  await page.getByRole("button", { name: "ایجاد حساب", exact: true }).click();
  await page.waitForURL("**/dashboard");
  const rejected = await page.request.post("/api/uploads", {
    multipart: { purpose: "cover-image", file: { name: "chart.png", mimeType: "image/png", buffer: fixture } },
  });
  assert.equal(rejected.status(), 403);
  assert.equal(db.prepare("UPDATE User SET role = 'EDITOR_ADMIN' WHERE email = ?").run(email).changes, 1);
  console.log("PASS only editors can upload editorial images");

  for (const [segment, type] of [["analysis", "ANALYSIS"], ["trades", "TRADE"]]) {
    const section = db.prepare("SELECT id, slug, name FROM Section WHERE type = ? LIMIT 1").get(type);
    assert.ok(section, `Missing seeded section for ${type}`);
    const title = `Editor upload ${segment} ${randomUUID().slice(0, 8)}`;
    await page.goto(`/admin/content/${segment}/new`);
    await page.getByRole("textbox", { name: "عنوان", exact: true }).fill(title);
    await page.getByRole("radio", { name: section.name, exact: true }).click();
    await page.locator("textarea:visible").last().fill("Test chart description");
    await page.locator("select:visible").selectOption("PUBLISHED");

    const coverPicker = page.locator('input[type="file"]:not([multiple])').first();
    if (segment === "analysis") {
      await attach(coverPicker, Buffer.from("MZ invalid"), "fake.png", 415);
      await page.getByRole("alert").filter({ hasText: "نوع فایل پشتیبانی نمی‌شود." }).waitFor();
    }
    const cover = await attach(coverPicker);
    await page.getByRole("img", { name: "پیش‌نمایش تصویر جلد" }).waitFor();
    const inline = await attach(page.locator('input[type="file"][multiple]').first());
    await page.waitForFunction((path) => document.querySelector('input[name="content"]').value.includes(path), inline);
    await page.getByRole("button", { name: "انتشار", exact: true }).click();
    await page.waitForURL("**/edit");

    const post = db.prepare("SELECT slug, coverImage, content FROM Post WHERE title = ?").get(title);
    assert.equal(post.coverImage, cover);
    assert.ok(post.content.includes(inline));
    const url = `/${segment}/${section.slug}/${post.slug}`;
    assert.equal((await page.goto(url)).status(), 200);
    for (const src of [cover, inline]) {
      const image = page.locator(`img[src="${src}"]`);
      await image.scrollIntoViewIfNeeded();
      await page.waitForFunction((path) => document.querySelector(`img[src="${path}"]`).naturalWidth > 0, src);
    }
    await page.goto(`/${segment}`);
    await page.locator(`img[src="${cover}"]`).first().waitFor();
    console.log(`PASS ${segment} cover and inline image are saved, public and displayed`);
  }

  assert.equal(db.prepare("UPDATE User SET role = 'ADMIN' WHERE email = ?").run(email).changes, 1);
  await page.goto("/admin/courses/new");
  const courseTitle = `Editor cover ${randomUUID().slice(0, 8)}`;
  for (const [name, value] of Object.entries({ title: courseTitle, price: "10.00", description: "Course description" })) {
    await page.locator(`[name="${name}"]`).fill(value);
  }
  await page.locator('input[name="isActive"]').check();
  const courseCover = await attach(page.getByLabel("بارگذاری تصویر جلد", { exact: true }));
  await page.getByRole("img", { name: "پیش‌نمایش تصویر جلد" }).waitFor();
  await page.getByRole("button", { name: "ایجاد دوره", exact: true }).click();
  await page.waitForURL("**/edit");
  const courseEditor = page.url();
  const { slug, coverImage } = db.prepare("SELECT slug, coverImage FROM Course WHERE title = ?").get(courseTitle);
  assert.equal(coverImage, courseCover);
  await page.goto(`/courses/${slug}`);
  await page.locator(`img[src="${courseCover}"]`).waitFor();
  await page.goto(courseEditor);
  await page.getByRole("button", { name: "برداشتن تصویر جلد", exact: true }).click();
  await page.getByRole("button", { name: "ذخیرهٔ دوره", exact: true }).click();
  await page.locator('form [role="status"]').waitFor();
  assert.equal(db.prepare("SELECT coverImage FROM Course WHERE slug = ?").get(slug).coverImage, null);
  console.log("PASS a course cover can be uploaded, displayed and detached");
  assert.deepEqual(issues, []);
} finally {
  await browser.close();
  db.close();
  await Promise.all([...uploads].map((file) => unlink(file)));
}
