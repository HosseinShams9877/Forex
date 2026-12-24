import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { unlink } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename } from "node:path";
import { DatabaseSync } from "node:sqlite";

const [, , base, database] = process.argv;
assert.ok(base && database && basename(database) === "analyst-verify.db", "Use a disposable analyst-verify.db.");
const db = new DatabaseSync(database);
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.ANALYST_PLAYWRIGHT ?? "playwright-core");
const browser = await chromium.launch({ executablePath: process.env.ANALYST_BROWSER });
const suffix = randomUUID().slice(0, 8);
const analystEmail = `analyst+${suffix}@example.com`;
const secondEmail = `analyst-peer+${suffix}@example.com`;
const password = "AnalystFixture2026";
const uploads = new Set();
const pageErrors = [];
const image = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jKXsAAAAASUVORK5CYII=", "base64");
// One second of VP8 in WebM. A real video is needed to verify browser decoding.
const videoBytes = Buffer.from([
  "GkXfowEAAAAAAAAfQoaBAUL3gQFC8oEEQvOBCEKChHdlYm1Ch4ECQoWBAhhTgGcBAAAAAAAC/BFNm3RAO027i1OrhBVJqWZT",
  "rIHlTbuMU6uEFlSua1OsggEjTbuMU6uEElTDZ1OsggFqTbuMU6uEHFO7a1OsggLf7AEAAAAAAACbAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalm",
  "AQAAAAAAADIq17GDD0JATYCNTGF2ZjU4LjI0LjEwMVdBjUxhdmY1OC4yNC4xMDFEiYhAj0AAAAAAABZUrmsBAAAAAAAAO64B",
  "AAAAAAAAMteBAXPFgQGcgQAitZyDdW5khoVWX1ZQOIOBASPjg4QL68IA4AEAAAAAAAAGsIEguoEgElTDZwEAAAAAAAC/c3MB",
  "AAAAAAAALmPAAQAAAAAAAABnyAEAAAAAAAAaRaOHRU5DT0RFUkSHjUxhdmY1OC4yNC4xMDFzcwEAAAAAAAA5Y8ABAAAAAAAA",
  "BGPFgQFnyAEAAAAAAAAhRaOHRU5DT0RFUkSHlExhdmM1OC40Mi4xMDIgbGlidnB4c3MBAAAAAAAAOmPAAQAAAAAAAARjxYEB",
  "Z8gBAAAAAAAAIkWjiERVUkFUSU9ORIeUMDA6MDA6MDEuMDAwMDAwMDAwAAAfQ7Z1AQAAAAAAAJ7ngQCjvYEAAIDQAgCdASog",
  "ACAAAEcIhYWIhYSIAgICdaoD+AIIIQg9AP7/TRL//FhX8WFfxYV/8WFf/PzO7cX85gCjlYEAyACxAQABEBAAGAAYWC/0AAhw",
  "AKOVgQGQALEBAAEQEAAYABhYL/QACHAAo5WBAlgAsQEAARAQABgAGFgv9AAIcACjlYEDIACxAQABEBAAGAAYWC/0AAhwABxT",
  "u2sBAAAAAAAAEbuPs4EAt4r3gQHxggI18IED",
].join(""), "base64");

async function open() {
  const context = await browser.newContext({ baseURL: base, viewport: { width: 1280, height: 900 } });
  await context.addCookies([{ name: "fx_locale", value: "en", url: base }]);
  const tab = await context.newPage();
  tab.setDefaultTimeout(14000);
  tab.on("pageerror", (error) => pageErrors.push(String(error)));
  return tab;
}

async function login(page, email, secret, path) {
  await page.goto("/login");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(secret);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL((url) => url.pathname === path);
}

async function makeAnalyst(admin, email) {
  await admin.goto("/admin/admins");
  const form = admin.locator("form").filter({ has: admin.getByRole("button", { name: "Create account", exact: true }) });
  await form.getByLabel("First name").fill("Analyst");
  await form.getByLabel("Last name").fill("Verification");
  await form.locator('input[name="email"]').fill(email);
  await form.locator('input[name="password"]').fill(password);
  await form.locator('select[name="role"]').selectOption("ANALYST");
  await form.getByRole("button", { name: "Create account" }).click();
  await admin.getByText(email, { exact: true }).waitFor();
}

async function postText(page, title) {
  await page.getByRole("textbox", { name: "Title", exact: true }).fill(title);
  await page.getByRole("textbox", { name: "Body (Markdown)", exact: true }).fill("Editorial workflow verification.");
}

function post(title) {
  return db.prepare("SELECT p.*, s.slug AS sectionSlug FROM Post p JOIN Section s ON p.sectionId=s.id WHERE p.title=?").get(title);
}

async function media(page, picker, file, kind) {
  const response = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/uploads");
  await picker.setInputFiles(file);
  const result = await response;
  assert.equal(result.status(), 200, await result.text());
  const { url } = await result.json();
  assert.match(url, /^\/api\/files\/(?:covers|videos)\/[a-z0-9]{64}\.(?:png|webm)$/);
  const disk = url.replace("/api/files/", "public/uploads/");
  uploads.add(disk);
  assert.deepEqual(readFileSync(disk), file.buffer);
  await page.waitForFunction(({ kind, url }) => document.querySelector(`input[name="${kind}"]`)?.value === url, { kind, url });
  return url;
}

try {
  const admin = await open();
  const credentials = readFileSync("docs/phase-2-report.md", "utf8").split("**Dev credentials:** ")[1].split(String.fromCharCode(96));
  await login(admin, credentials[1], credentials[3], "/dashboard");
  await makeAnalyst(admin, analystEmail);
  await makeAnalyst(admin, secondEmail);
  const analyst = await open();
  const peer = await open();
  await login(analyst, analystEmail, password, "/analyst/analysis");
  await login(peer, secondEmail, password, "/analyst/analysis");
  for (const route of ["/admin", "/admin/courses", "/admin/users"]) {
    assert.equal((await analyst.request.get(route)).status(), 403);
  }
  console.log("PASS an administrator creates analyst accounts and their access stays in the analyst workspace");

  const analysis = `Direct analysis ${suffix}`;
  await analyst.goto("/analyst/analysis/new");
  await postText(analyst, analysis);
  const cover = await media(analyst, analyst.locator('input[type="file"]').first(),
    { name: "chart.png", mimeType: "image/png", buffer: image }, "coverImage");
  const video = await media(analyst, analyst.locator('input[accept="video/mp4,video/webm"]'),
    { name: "commentary.webm", mimeType: "video/webm", buffer: videoBytes }, "videoUrl");
  await analyst.getByLabel("Status").selectOption("PUBLISHED");
  await analyst.getByRole("button", { name: "Publish", exact: true }).click();
  await analyst.waitForURL("**/edit");
  const analysisEdit = new URL(analyst.url()).pathname;
  const entry = post(analysis);
  assert.equal(entry.status, "PUBLISHED");
  assert.equal(entry.coverImage, cover);
  assert.equal(entry.videoUrl, video);
  assert.equal((await peer.request.get(analysisEdit)).status(), 404);
  const publicAnalysis = `/analysis/${entry.sectionSlug}/${entry.slug}`;
  const guest = await open();
  const mediaResponses = [];
  guest.on("response", (response) => {
    if (new URL(response.url()).pathname === video) mediaResponses.push([response.status(), response.headers()["content-range"]]);
  });
  const range = await guest.request.get(video, { headers: { range: "bytes=0-15" } });
  assert.equal(range.status(), 206);
  assert.deepEqual(await range.body(), Buffer.from(videoBytes.slice(0, 16)));
  assert.equal((await guest.goto(publicAnalysis)).status(), 200);
  await guest.locator(`video[src="${video}"][poster="${cover}"]`).waitFor();
  await guest.waitForFunction(() => document.querySelector("video")?.readyState >= 1).catch(async (cause) => {
    const details = await guest.locator("video").evaluate((player) => ({
      error: player.error?.message, networkState: player.networkState, readyState: player.readyState,
    }));
    throw new Error(JSON.stringify({ details, mediaResponses, bytes: videoBytes.length }), { cause });
  });
  await analyst.goto(analysisEdit);
  await media(analyst, analyst.locator('input[type="file"]').first(),
    { name: "replacement.png", mimeType: "image/png", buffer: image }, "coverImage");
  await analyst.getByRole("button", { name: "Update", exact: true }).click();
  await analyst.getByRole("status").filter({ hasText: /^Saved\.$/ }).waitFor();
  assert.notEqual(post(analysis).coverImage, cover);
  console.log("PASS analysts publish their own analyses directly with a playable video and editable cover");

  const headline = `News pending ${suffix}`;
  await analyst.goto("/analyst/news/new");
  await postText(analyst, headline);
  await analyst.locator('input[name="status"]').evaluate((input) => { input.value = "PUBLISHED"; });
  await analyst.getByRole("button", { name: "Save draft", exact: true }).click();
  await analyst.getByText("This publication status is not available.").first().waitFor();
  assert.equal(post(headline), undefined);
  await analyst.getByLabel("Status").selectOption("IN_REVIEW");
  await analyst.getByRole("button", { name: "Send for review", exact: true }).click();
  await analyst.waitForURL("**/edit");
  const news = post(headline);
  assert.equal(news.status, "IN_REVIEW");
  const publicNews = `/news/${news.sectionSlug}/${news.slug}`;
  assert.equal((await guest.request.get(publicNews)).status(), 404);
  await guest.goto("/news");
  assert.equal(await guest.getByText(headline, { exact: true }).count(), 0);
  assert.ok(!(await (await guest.request.get("/sitemap.xml")).text()).includes(publicNews));
  await admin.goto("/admin/content/news?status=IN_REVIEW");
  await admin.getByRole("link", { name: new RegExp(headline) }).click();
  await admin.waitForURL("**/edit");
  await admin.getByRole("heading", { name: headline, exact: true }).waitFor();
  await admin.getByLabel("Status").selectOption("PUBLISHED");
  await admin.getByRole("button", { name: "Approve and publish", exact: true }).click();
  await admin.getByRole("link", { name: "View", exact: true }).waitFor();
  assert.equal(post(headline).status, "PUBLISHED");
  assert.equal((await guest.goto(publicNews)).status(), 200);
  await guest.getByRole("heading", { name: headline, exact: true }).waitFor();
  await guest.goto("/news");
  await guest.getByRole("link", { name: headline }).waitFor();
  assert.ok((await (await guest.request.get("/sitemap.xml")).text()).includes(publicNews));
  await analyst.reload();
  await analyst.getByText("Published news is managed by the administrator.").waitFor();
  console.log("PASS news stays private during review and appears publicly after administrator approval");

  await admin.goto("/admin/courses/new");
  const courseTitle = `Cover workflow ${suffix}`;
  await admin.locator('[name="title"]').fill(courseTitle);
  await admin.locator('[name="description"]').fill("Course media verification.");
  await admin.locator('[name="price"]').fill("10.00");
  await admin.locator('[name="isActive"]').check();
  const coursePicker = admin.getByLabel("Upload cover image", { exact: true });
  const firstCover = await media(admin, coursePicker, { name: "cover.png", mimeType: "image/png", buffer: image }, "coverImage");
  await admin.getByRole("button", { name: "Create course", exact: true }).click();
  await admin.waitForURL("**/edit");
  const replacement = await media(admin, coursePicker, { name: "new-cover.png", mimeType: "image/png", buffer: image }, "coverImage");
  assert.notEqual(replacement, firstCover);
  await admin.getByRole("button", { name: "Save course", exact: true }).click();
  await admin.getByRole("status").filter({ hasText: "Saved." }).waitFor();
  const course = db.prepare("SELECT slug, coverImage FROM Course WHERE title=?").get(courseTitle);
  assert.equal(course.coverImage, replacement);
  await guest.goto(`/courses/${course.slug}`);
  await guest.locator(`img[src="${replacement}"]`).waitFor();
  await analyst.setViewportSize({ width: 360, height: 820 });
  await analyst.emulateMedia({ colorScheme: "dark" });
  await analyst.goto("/analyst/news");
  await analyst.getByRole("button", { name: "فارسی", exact: true }).click();
  await analyst.waitForFunction(() => document.documentElement.lang === "fa");
  assert.equal(await analyst.locator("html").getAttribute("dir"), "rtl");
  await analyst.getByRole("heading", { name: "اخبار روز" }).waitFor();
  assert.ok(await analyst.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await analyst.goto("/analyst/analysis/new");
  await analyst.getByRole("heading", { level: 1 }).waitFor();
  assert.ok(await analyst.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(pageErrors, []);
  console.log("PASS a course cover can be uploaded at creation, replaced in edit mode and seen publicly");
} finally {
  await browser.close();
  db.close();
  await Promise.all([...uploads].map((path) => unlink(path).catch(() => undefined)));
}
