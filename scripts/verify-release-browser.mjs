import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { basename, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

const [, , base, database] = process.argv;
assert.ok(base && database && basename(database) === "phase7-verify.db", "Use the disposable Phase 7 database.");
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PHASE7_PLAYWRIGHT ?? "playwright-core");
const db = new DatabaseSync(resolve(database));
const browser = await chromium.launch({ executablePath: process.env.PHASE7_BROWSER || undefined });
const email = `phase7+${randomUUID().slice(0, 8)}@example.com`;
const password = "ReleaseTestPass7";
const nextPassword = "ReleaseChanged8";
const comment = `My dashboard comment ${randomUUID()}`;
let count = 0;

function pass(label) { console.log(`PASS ${label}`); count++; }

async function page(colorScheme = "light") {
  const context = await browser.newContext({ baseURL: base, colorScheme });
  await context.addCookies([{ name: "fx_locale", value: "en", url: base }]);
  const tab = await context.newPage();
  tab.setDefaultTimeout(12000);
  return tab;
}

const click = (tab, name) => tab.getByRole("button", { name, exact: true }).click();
const wait = (locator) => locator.waitFor({ state: "visible" });
const pathIs = (path) => (url) => url.pathname === path;

async function fillLogin(tab, value) {
  await tab.locator("input[name=email]").fill(email);
  await tab.locator("input[name=password]").fill(value);
  await click(tab, "Sign in");
}

try {
  const member = await page();
  const pageErrors = [];
  member.on("pageerror", (error) => pageErrors.push(String(error)));
  await member.goto("/register");
  for (const [name, value] of Object.entries({ firstName: "Release", lastName: "Fixture", email, password })) {
    await member.locator(`input[name="${name}"]`).fill(value);
  }
  await click(member, "Create account");
  await member.waitForURL(pathIs("/dashboard"));
  await wait(member.getByRole("heading", { name: "Welcome back, Release" }));
  const dashboardNav = member.getByRole("navigation", { name: "Student dashboard" });
  assert.equal(await dashboardNav.locator('a[aria-current="page"]').textContent(), "Overview");
  assert.ok(await dashboardNav.evaluate((nav) => {
    const current = nav.querySelector('a[aria-current="page"]');
    const inactive = nav.querySelector("a:not([aria-current])");
    return Number.parseFloat(getComputedStyle(nav).borderTopWidth) > 0 &&
      getComputedStyle(current).backgroundColor !== getComputedStyle(inactive).backgroundColor;
  }), "the navigation has a visible frame and highlighted current page");
  for (const [path, title] of [
    ["courses", "My courses"], ["orders", "My orders"], ["comments", "My comments"], ["profile", "Profile"],
  ]) {
    await dashboardNav.getByRole("link", { name: title, exact: true }).click();
    await member.waitForURL(pathIs(`/dashboard/${path}`));
    await wait(member.getByRole("heading", { level: 1, name: title, exact: true }));
    assert.equal(await dashboardNav.locator('a[aria-current="page"]').textContent(), title);
  }
  assert.deepEqual(pageErrors, []);
  pass("a fresh account can open all four dashboard pages without browser errors");

  await member.locator("input[name=firstName]").fill("Renamed");
  await click(member, "Save name");
  await wait(member.getByRole("status").filter({ hasText: "Saved." }));
  assert.equal(db.prepare("SELECT firstName FROM User WHERE email = ?").get(email).firstName, "Renamed");
  pass("profile name changes are persisted");

  const photo = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jKXsAAAAASUVORK5CYII=", "base64");
  await member.locator("#profile-avatar").setInputFiles({ name: "profile.png", mimeType: "image/png", buffer: photo });
  await click(member, "Upload photo");
  await wait(member.getByRole("img", { name: "Your profile photo" }));
  const avatar = db.prepare("SELECT avatarUrl FROM User WHERE email = ?").get(email).avatarUrl;
  const stored = await member.request.get(`/api/files/${avatar}`);
  assert.equal(stored.status(), 200);
  assert.deepEqual(await stored.body(), photo);
  await click(member, "Remove photo");
  await member.getByRole("img", { name: "Your profile photo" }).waitFor({ state: "detached" });
  assert.equal((await member.request.get(`/api/files/${avatar}`)).status(), 404);
  pass("the profile photo is uploaded, served and removed through the dashboard");

  const seededPost = db.prepare("SELECT p.slug, s.slug AS section FROM Post p JOIN Section s ON s.id = p.sectionId WHERE p.status = 'PUBLISHED' AND p.type = 'ANALYSIS' LIMIT 1").get();
  await member.goto(`/analysis/${seededPost.section}/${seededPost.slug}`);
  await member.getByRole("textbox", { name: "Comment", exact: true }).fill(comment);
  await click(member, "Post comment");
  await wait(member.getByText(comment, { exact: true }));
  await member.goto("/dashboard/comments");
  await wait(member.getByText(comment, { exact: true }));
  pass("posted comments appear in the owner's history");

  const second = await page();
  await second.goto("/login");
  await fillLogin(second, password);
  await second.waitForURL(pathIs("/dashboard"));
  await member.goto("/dashboard/profile");
  await member.locator("input[name=currentPassword]").fill(password);
  await member.locator("input[name=newPassword]").fill(nextPassword);
  await member.locator("input[name=confirmPassword]").fill(nextPassword);
  await click(member, "Change password");
  await wait(member.getByRole("status").filter({ hasText: "Saved." }));
  await second.goto("/dashboard");
  await second.waitForURL(pathIs("/login"));
  await member.goto("/dashboard/profile");
  await wait(member.getByRole("heading", { name: "Profile", exact: true }));
  pass("password change keeps the current session and revokes another device");

  for (let attempt = 0; attempt < 5; attempt++) {
    const failed = second.waitForResponse((response) => response.request().method() === "POST");
    await fillLogin(second, password);
    await failed;
    await wait(second.getByRole("alert").filter({ hasText: "Invalid email or password." }));
  }
  const lock = db.prepare("SELECT failures, expiresAtMs FROM LoginThrottle WHERE failures = 5").get();
  assert.ok(lock && Number(lock.expiresAtMs) - Date.now() > 14 * 60_000);
  const post = second.waitForResponse((response) => response.request().method() === "POST");
  await fillLogin(second, nextPassword);
  assert.equal((await post).status(), 200);
  await wait(second.getByRole("alert").filter({ hasText: "Invalid email or password." }));
  assert.equal(new URL(second.url()).pathname, "/login");
  db.exec('UPDATE "LoginThrottle" SET "expiresAtMs" = 0');
  await fillLogin(second, nextPassword);
  await second.waitForURL(pathIs("/dashboard"));
  pass("five failed logins lock the account for 15 minutes and expired lockouts recover");

  const publicPage = await page("dark");
  const response = await publicPage.goto("/");
  assert.match(response.headers()["content-security-policy"], /frame-ancestors 'none'/);
  assert.match(response.headers()["strict-transport-security"], /max-age=/);
  assert.equal(response.headers()["x-content-type-options"], "nosniff");
  await publicPage.waitForFunction(() => document.documentElement.dataset.theme === "dark");
  await click(publicPage, "Switch to light mode");
  await publicPage.reload();
  await publicPage.waitForFunction(() => document.documentElement.dataset.theme === "light");
  pass("production headers are present and theme follows OS preference then persists");

  const firstPaint = await page("dark");
  await firstPaint.route("**/_next/static/**/*.js", (route) => route.abort());
  await firstPaint.goto("/", { waitUntil: "domcontentloaded" });
  assert.equal(await firstPaint.locator("html").getAttribute("data-theme"), "dark");
  await firstPaint.addStyleTag({ content: 'html[data-theme="verification"] { --background: #fbf4e9; }' });
  const computed = await firstPaint.evaluate(() => {
    document.documentElement.dataset.theme = "verification";
    return getComputedStyle(document.body).backgroundColor;
  });
  assert.equal(computed, "rgb(251, 244, 233)");
  pass("the theme bootstrap runs before hydration and CSS alone can define another palette");

  for (const width of [360, 768, 1280, 2560]) {
    await publicPage.setViewportSize({ width, height: 900 });
    for (const route of ["/", "/analysis", "/courses"]) {
      await publicPage.goto(route);
      await wait(publicPage.getByRole("heading", { level: 1 }));
      assert.ok(await publicPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${route} overflows at ${width}`);
    }
  }
  await publicPage.setViewportSize({ width: 360, height: 800 });
  await publicPage.goto("/");
  await publicPage.keyboard.press("Tab");
  assert.equal(await publicPage.evaluate(() => document.activeElement.textContent.trim()), "Skip to main content");
  await publicPage.keyboard.press("Enter");
  assert.equal(await publicPage.evaluate(() => document.activeElement.id), "site-main");
  await wait(publicPage.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Analysis" }));
  pass("public pages fit four viewports and mobile navigation is keyboard reachable");

  const robots = await publicPage.request.get("/robots.txt");
  assert.match(await robots.text(), /Disallow: \/dashboard/);
  const sitemap = await publicPage.request.get("/sitemap.xml");
  const xml = await sitemap.text();
  assert.ok(xml.includes(`/analysis/${seededPost.section}/${seededPost.slug}`));
  assert.ok(!xml.includes("/dashboard"));
  const manifest = await publicPage.request.get("/manifest.webmanifest");
  assert.equal(manifest.status(), 200);
  pass("robots, sitemap and manifest are served and indexed routes exclude the dashboard");

  await member.setViewportSize({ width: 360, height: 800 });
  await member.emulateMedia({ colorScheme: "dark" });
  await click(member, "فارسی");
  await member.waitForFunction(() => document.documentElement.lang === "fa");
  assert.equal(await member.locator("html").getAttribute("dir"), "rtl");
  for (const path of ["/dashboard", "/dashboard/courses", "/dashboard/orders", "/dashboard/comments", "/dashboard/profile"]) {
    await member.goto(path);
    const activeLink = member.getByRole("navigation", { name: "داشبورد دانشجو" }).locator('a[aria-current="page"]');
    await wait(activeLink);
    assert.equal(await activeLink.getAttribute("href"), path);
    assert.ok(await member.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${path} overflows in RTL`);
  }
  await member.waitForFunction(() => document.documentElement.dataset.theme === "dark");
  assert.deepEqual(pageErrors, []);
  pass("dashboard tabs remain active, responsive and error-free in Persian RTL and dark mode");
  console.log(`${count} Phase 7 browser checks passed.`);
} finally {
  await browser.close();
  db.close();
}
