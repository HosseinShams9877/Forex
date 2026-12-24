/**
 * Phase 6 only. Start the production build with a disposable phase6-verify.db
 * copy and an isolated STORAGE_LOCAL_DIR. This creates test accounts, orders and files.
 * Set PHASE6_PLAYWRIGHT to an absolute playwright-core module directory and
 * PHASE6_BROWSER to the path to a local Chrome or Edge executable.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { basename, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

const [, , base, database] = process.argv;
assert.ok(base && database && basename(database) === "phase6-verify.db",
  "Pass the server origin and the disposable phase6-verify.db file.");
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PHASE6_PLAYWRIGHT ?? "playwright-core");
const store = new DatabaseSync(resolve(database));
const run = randomUUID().slice(0, 8);
const password = "PhaseSix2026";
const address = (role) => `phase6+${role}-${run}@example.com`;
const browser = await chromium.launch({
  executablePath: process.env.PHASE6_BROWSER || undefined,
  args: ["--no-sandbox"],
});
let checks = 0;

async function page() {
  const context = await browser.newContext({ baseURL: base });
  await context.addCookies([{ name: "fx_locale", value: "en", url: base }]);
  const tab = await context.newPage();
  tab.setDefaultTimeout(12_000);
  return tab;
}

function pass(label) {
  console.log(`PASS ${label}`);
  checks++;
}

async function click(tab, name) {
  await tab.getByRole("button", { name, exact: true }).click();
}

async function visible(locator) {
  await locator.waitFor({ state: "visible" });
}

async function register(tab, name, email) {
  await tab.goto("/register");
  await tab.getByLabel("First name").fill(name);
  await tab.getByLabel("Last name").fill("Verification");
  await tab.locator("input[name=email]").fill(email);
  await tab.locator("input[name=password]").fill(password);
  await click(tab, "Create account");
  await tab.waitForURL("**/dashboard");
}

async function login(tab, email, expected = "**/dashboard") {
  await tab.goto("/login");
  await tab.locator("input[name=email]").fill(email);
  await tab.locator("input[name=password]").fill(password);
  await click(tab, "Sign in");
  await tab.waitForURL(expected);
}

async function user(email) {
  return store.prepare("SELECT id, role, isActive FROM User WHERE email = ?").get(email);
}

function auditCount(id, action) {
  return store.prepare("SELECT COUNT(*) AS count FROM AuditLog WHERE entityId = ? AND action = ?").get(id, action).count;
}

async function addAdmin(tab, email, role) {
  await tab.getByLabel("First name").fill(role === "ADMIN" ? "Second Administrator" : "Editorial");
  await tab.getByLabel("Last name").fill("Verification");
  await tab.locator("input[name=email]").fill(email);
  await tab.getByLabel("Initial password").fill(password);
  await tab.locator("#create-admin-role").selectOption(role);
  await click(tab, "Create account");
  await visible(tab.getByText(email, { exact: true }));
}

async function createPost(editor, type, segment) {
  const name = `Coverage ${segment} ${run}`;
  await editor.goto(`/admin/content/sections?type=${type}`);
  const createSection = editor.locator("form").filter({ has: editor.getByRole("button", { name: "Create section", exact: true }) });
  await createSection.getByLabel("Name", { exact: true }).fill(name);
  await createSection.getByLabel("Description", { exact: true }).fill("Section verification");
  await createSection.getByRole("button", { name: "Create section", exact: true }).click();
  await visible(editor.getByRole("heading", { name, exact: true }));
  const sectionCard = editor.locator("article").filter({ has: editor.getByRole("heading", { name, exact: true }) });
  await sectionCard.locator('textarea[name="description"]').fill("Updated section");
  await sectionCard.getByRole("button", { name: "Save section", exact: true }).click();
  await visible(sectionCard.getByRole("status").filter({ hasText: "Saved." }));
  const section = store.prepare("SELECT id, slug, description FROM Section WHERE name = ?").get(name);
  assert.equal(section.description, "Updated section");

  const title = `Admin post ${segment} ${run}`;
  await editor.goto(`/admin/content/${segment}/new`);
  await editor.getByRole("textbox", { name: "Title", exact: true }).fill(title);
  await editor.getByRole("radio", { name, exact: true }).click();
  await editor.getByRole("textbox", { name: "Body (Markdown)", exact: true }).fill("Published through the admin editor.");
  await editor.getByLabel("Status").selectOption("PUBLISHED");
  await click(editor, "Publish");
  await editor.waitForURL("**/edit");
  const post = store.prepare("SELECT id, slug, publishedAt FROM Post WHERE title = ?").get(title);
  assert.ok(post.publishedAt);
  const publicPath = `/${segment}/${section.slug}/${post.slug}`;
  const response = await editor.request.get(publicPath);
  assert.equal(response.status(), 200);
  assert.ok((await response.text()).includes(title));
  assert.ok(auditCount(post.id, "content.post.publish") + auditCount(post.id, "content.post.create") > 0);
  return { ...post, publicPath, title, section };
}

try {
  const guest = await page();
  const guestRedirect = await guest.request.get("/admin/users?q=sample", { maxRedirects: 0 });
  assert.equal(guestRedirect.status(), 307);
  assert.equal(new URL(guestRedirect.headers().location, base).searchParams.get("next"), "/admin/users?q=sample");
  pass("signed-out admin requests preserve the destination");

  const admin = await page();
  await register(admin, "Primary Administrator", address("admin"));
  store.prepare("UPDATE User SET role = 'ADMIN' WHERE email = ?").run(address("admin"));
  await admin.goto("/admin");
  await visible(admin.getByRole("heading", { name: "Net revenue (UTC)" }));
  await visible(admin.getByRole("heading", { name: "Top course file downloads" }));
  pass("administrator overview renders live metric panels");

  const member = await page();
  await register(member, "Student", address("student"));
  assert.equal((await member.request.get("/admin/content/analysis")).status(), 403);
  pass("ordinary users receive HTTP 403 for administration");

  await admin.goto("/admin/admins");
  await addAdmin(admin, address("editor"), "EDITOR_ADMIN");
  await addAdmin(admin, address("second"), "ADMIN");
  const editorRecord = await user(address("editor"));
  const second = await user(address("second"));
  assert.equal(editorRecord.role, "EDITOR_ADMIN");
  assert.equal(second.role, "ADMIN");
  assert.equal(auditCount(editorRecord.id, "users.admin.created"), 1);
  assert.equal(auditCount(second.id, "users.admin.created"), 1);
  pass("both privileged roles are created and audited through the form");
  await admin.getByLabel("First name").fill("Duplicate");
  await admin.getByLabel("Last name").fill("User");
  await admin.locator("input[name=email]").fill(address("student"));
  await admin.getByLabel("Initial password").fill(password);
  await click(admin, "Create account");
  await visible(admin.getByRole("alert").filter({ hasText: "This email is already registered" }));
  pass("administrator creation rejects an existing email");

  const editor = await page();
  await login(editor, address("editor"));
  await editor.goto("/admin");
  await visible(editor.getByRole("heading", { name: "Published content views" }));
  assert.equal(await editor.getByRole("heading", { name: "Net revenue (UTC)" }).count(), 0);
  for (const route of ["/admin/users", "/admin/admins", "/admin/courses", "/admin/orders"]) {
    assert.equal((await editor.request.get(route)).status(), 403, route);
  }
  pass("editors can use editorial analytics and receive HTTP 403 for restricted pages");

  const student = await user(address("student"));
  await admin.goto(`/admin/users?q=${encodeURIComponent(address("student"))}&role=USER`);
  await visible(admin.getByText(address("student"), { exact: true }));
  const detail = `/admin/users/${student.id}`;
  await admin.goto(detail);
  await visible(admin.getByRole("heading", { name: "Student Verification" }));
  pass("user search, role filtering and profile detail render");

  const administrator = await user(address("admin"));
  const changeStatus = admin.locator("form").filter({ has: admin.getByRole("button", { name: "Deactivate account", exact: true }) });
  const changeRole = admin.locator("form").filter({ has: admin.getByRole("button", { name: "Save role", exact: true }) });
  await changeStatus.locator("input[name=userId]").evaluate((input, id) => { input.value = id; }, administrator.id);
  await click(admin, "Deactivate account");
  await visible(admin.getByRole("alert").filter({ hasText: "Another administrator must change your role or account status" }));
  await changeRole.locator("input[name=userId]").evaluate((input, id) => { input.value = id; }, administrator.id);
  await click(admin, "Save role");
  await visible(changeRole.getByRole("alert").filter({ hasText: "Another administrator must change your role or account status" }));
  assert.equal((await user(address("admin"))).role, "ADMIN");
  assert.equal((await user(address("admin"))).isActive, 1);
  pass("the account service blocks an administrator from locking out their own account");

  await admin.goto(detail);
  await admin.locator("#managed-role").selectOption("EDITOR_ADMIN");
  await click(admin, "Save role");
  await visible(admin.getByRole("status").filter({ hasText: "Saved." }));
  assert.equal((await user(address("student"))).role, "EDITOR_ADMIN");
  assert.equal(store.prepare("SELECT COUNT(*) AS n FROM Session WHERE userId = ?").get(student.id).n, 0);
  await member.goto("/admin");
  await member.waitForURL((url) => url.pathname === "/login" && url.searchParams.get("next") === "/admin");
  pass("role changes are effective and revoke existing sessions");

  await admin.locator("#managed-role").selectOption("USER");
  await click(admin, "Save role");
  await visible(admin.getByText(`${address("student")} · User · Active`, { exact: true }));
  await login(member, address("student"));
  await click(admin, "Deactivate account");
  await visible(admin.getByRole("button", { name: "Reactivate account" }));
  assert.equal(store.prepare("SELECT COUNT(*) AS n FROM Session WHERE userId = ?").get(student.id).n, 0);
  await member.goto("/dashboard");
  await member.waitForURL((url) => url.pathname === "/login");
  await member.locator("input[name=email]").fill(address("student"));
  await member.locator("input[name=password]").fill(password);
  await click(member, "Sign in");
  await visible(member.getByRole("alert").filter({ hasText: "Invalid email or password." }));
  await click(admin, "Reactivate account");
  await visible(admin.getByRole("button", { name: "Deactivate account" }));
  await login(member, address("student"));
  assert.equal(auditCount(student.id, "users.role.changed"), 2);
  assert.equal(auditCount(student.id, "users.account.deactivated"), 1);
  assert.equal(auditCount(student.id, "users.account.reactivated"), 1);
  pass("deactivation revokes sessions and login; reactivation restores access with audit entries");

  for (const [type, segment] of [["ANALYSIS", "analysis"], ["BLOG", "blog"], ["TRADE", "trades"]]) {
    await createPost(editor, type, segment);
    pass(`${segment} section create/update and public post publishing`);
  }
  const post = store.prepare("SELECT p.id, p.slug, s.slug AS section FROM Post p JOIN Section s ON s.id = p.sectionId WHERE p.title = ?")
    .get(`Admin post analysis ${run}`);
  const publicPost = `/analysis/${post.section}/${post.slug}`;
  await member.goto(publicPost);
  await member.getByRole("textbox", { name: "Comment", exact: true }).fill(`Top-level comment ${run}`);
  await click(member, "Post comment");
  await visible(member.getByText(`Top-level comment ${run}`, { exact: true }));
  await click(member, "Reply");
  await member.getByPlaceholder("Write a reply…").fill(`Reply ${run}`);
  await click(member, "Post reply");
  await visible(member.getByText(`Reply ${run}`, { exact: true }));
  const comment = store.prepare("SELECT id FROM Comment WHERE postId = ? AND parentId IS NULL").get(post.id);
  await editor.goto(`/admin/comments?q=${encodeURIComponent(run)}`);
  await click(editor, "Delete thread");
  await editor.getByText(`Top-level comment ${run}`, { exact: true }).waitFor({ state: "detached" });
  assert.equal(store.prepare("SELECT COUNT(*) AS n FROM Comment WHERE postId = ?").get(post.id).n, 0);
  assert.equal(auditCount(comment.id, "content.comment.delete"), 1);
  pass("moderation removes a comment and its reply with one audit entry");

  await editor.goto(`/admin/content/analysis/${post.id}/edit`);
  await editor.getByRole("textbox", { name: "Excerpt", exact: true }).fill("Revised excerpt");
  await click(editor, "Update");
  await visible(editor.getByRole("status").filter({ hasText: "Saved." }));
  assert.equal(store.prepare("SELECT excerpt FROM Post WHERE id = ?").get(post.id).excerpt, "Revised excerpt");
  await editor.getByLabel("Status").selectOption("DRAFT");
  await click(editor, "Save draft");
  await editor.getByText("Danger zone", { exact: true }).click();
  await visible(editor.getByRole("button", { name: "Delete draft permanently", exact: true }));
  assert.equal((await member.request.get(publicPost)).status(), 404);
  await click(editor, "Delete draft permanently");
  await editor.waitForURL("**/admin/content/analysis");
  assert.equal(store.prepare("SELECT id FROM Post WHERE id = ?").get(post.id), undefined);
  pass("post edit, unpublish and draft deletion work through the editor");

  await editor.goto("/admin/content/sections?type=ANALYSIS");
  const section = editor.locator("article").filter({ has: editor.getByRole("heading", { name: `Coverage analysis ${run}`, exact: true }) });
  await section.getByRole("button", { name: "Delete empty section", exact: true }).click();
  await section.waitFor({ state: "detached" });
  pass("an empty section can be deleted");

  const courseTitle = `Phase six course ${run}`;
  await admin.goto("/admin/courses/new");
  await admin.getByLabel("Title", { exact: true }).fill(courseTitle);
  await admin.getByLabel("Description (Markdown)", { exact: true }).fill("Administration test course.");
  await admin.getByLabel("Price", { exact: true }).fill("10.00");
  await admin.getByLabel("Included items (one per line)").fill("First lesson\nSecond lesson");
  await admin.getByLabel("Public in course catalog").check();
  await click(admin, "Create course");
  await admin.waitForURL("**/edit");
  await visible(admin.getByRole("heading", { name: "Edit course", exact: true }));
  const course = store.prepare("SELECT id, slug, isActive FROM Course WHERE title = ?").get(courseTitle);
  assert.equal(course.isActive, 1);
  assert.equal(store.prepare("SELECT COUNT(*) AS n FROM CourseIncludeItem WHERE courseId = ?").get(course.id).n, 2);
  await admin.locator("textarea[name=includedLines]:visible").fill("");
  await click(admin, "Save course");
  await visible(admin.getByRole("status").filter({ hasText: "Saved." }));
  assert.equal(store.prepare("SELECT COUNT(*) AS n FROM CourseIncludeItem WHERE courseId = ?").get(course.id).n, 0);
  pass("course creation and clearing the inclusion list persist");

  const fileTitle = `Course ZIP ${run}`;
  await admin.getByLabel("File title").fill(fileTitle);
  await admin.getByLabel("ZIP file").setInputFiles({
    name: "invalid.zip", mimeType: "application/zip", buffer: Buffer.from("MZ invalid archive"),
  });
  await click(admin, "Upload and attach");
  await visible(admin.getByRole("alert").filter({ hasText: /file|zip/i }));
  assert.equal(store.prepare("SELECT COUNT(*) AS n FROM CourseFile WHERE courseId = ?").get(course.id).n, 0);
  pass("ZIP validation rejects a renamed executable");
  const archive = Buffer.from("UEsDBBQAAAAAAAuNi12BUuSTBwAAAAcAAAAKAAAAbGVzc29uLnR4dFBoYXNlIDZQSwECFAAUAAAAAAALjYtdgVLkkwcAAAAHAAAACgAAAAAAAAAAAAAAgAEAAAAAbGVzc29uLnR4dFBLBQYAAAAAAQABADgAAAAvAAAAAAA=", "base64");
  await admin.getByLabel("ZIP file").setInputFiles({ name: "lesson.zip", mimeType: "application/zip", buffer: archive });
  await click(admin, "Upload and attach");
  await visible(admin.getByRole("status").filter({ hasText: "Course file added." }));
  await visible(admin.getByRole("cell", { name: fileTitle, exact: true }));
  const file = store.prepare("SELECT id, storageKey FROM CourseFile WHERE courseId = ?").get(course.id);
  pass("real browser uploads and attaches a valid ZIP");

  await admin.goto(`/admin/courses?q=${run}`);
  await click(admin, "Archive");
  await visible(admin.getByRole("button", { name: "Publish", exact: true }));
  assert.equal((await member.request.get(`/courses/${course.slug}`)).status(), 404);
  await click(admin, "Publish");
  await visible(admin.getByRole("button", { name: "Archive", exact: true }));
  pass("course visibility can be toggled from the list");

  await member.goto(`/courses/${course.slug}`);
  await click(member, "Buy this course");
  await member.waitForURL((url) => url.pathname === "/api/payments/mock/checkout" && url.searchParams.has("ref"));
  const decisionResponse = member.waitForResponse((response) =>
    new URL(response.url()).pathname === "/api/payments/mock/checkout" && response.request().method() === "POST");
  await click(member, "Approve");
  const decision = await decisionResponse;
  assert.equal(decision.status(), 303, `Mock decision Origin: ${(await decision.request().allHeaders()).origin}`);
  await member.waitForURL((url) => url.pathname === "/dashboard/courses" && url.searchParams.has("order"));
  const downloaded = await member.request.get(`/api/files/${file.storageKey}`);
  assert.equal(downloaded.status(), 200);
  assert.deepEqual(await downloaded.body(), archive);
  pass("mock checkout grants the uploaded ZIP to the enrolled buyer");

  await member.goto("/dashboard/orders");
  const paidOrder = member.locator("#dashboard-content li").filter({ has: member.getByRole("heading", { name: courseTitle, exact: true }) });
  await visible(paidOrder.getByText("Paid", { exact: true }));
  await visible(paidOrder.getByRole("link", { name: "Go to my courses" }));
  pass("the paid order appears in the student's order list");

  await admin.goto("/admin");
  await visible(admin.getByRole("link", { name: courseTitle, exact: true }).first());
  await visible(admin.getByRole("link", { name: "Student Verification", exact: true }));
  await visible(admin.getByRole("cell", { name: fileTitle, exact: true }));
  assert.equal(store.prepare("SELECT downloadCount FROM CourseFile WHERE id = ?").get(file.id).downloadCount, 1);
  pass("sales per course and buyer and per-file download analytics show real data");

  await admin.goto(`/admin/orders?courseId=${course.id}&status=PAID`);
  await admin.getByLabel("Refund reason (optional)").fill("Verification refund");
  await click(admin, "Mark refunded");
  await visible(admin.getByText("No matching orders.", { exact: true }));
  assert.equal(store.prepare('SELECT status FROM "Order" WHERE courseId = ?').get(course.id).status, "REFUNDED");
  pass("orders and refund flow remain available in the new shell");

  await admin.goto(`/admin/courses/${course.id}/edit`);
  await click(admin, "Delete file");
  await visible(admin.getByText("No ZIP files attached.", { exact: true }));
  assert.equal(store.prepare("SELECT id FROM CourseFile WHERE id = ?").get(file.id), undefined);
  assert.equal(store.prepare("SELECT downloadCount FROM Course WHERE id = ?").get(course.id).downloadCount, 0);
  pass("deleting an attachment updates the course and its download counter");

  await admin.setViewportSize({ width: 360, height: 800 });
  await admin.goto("/admin/users");
  await visible(admin.getByRole("heading", { name: "Users", exact: true }));
  assert.ok(await admin.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  pass("admin table scrolls within a 360 px viewport");

  console.log(`${checks} Phase 6 browser checks passed.`);
} finally {
  await browser.close();
  store.close();
}
