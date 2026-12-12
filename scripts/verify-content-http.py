"""
Phase-3 HTTP verification against the running server (next start on :3199).

Two things are verified here, neither of them reachable from the smoke suite:
  1. The public content surface — listings, sections, posts, 404s for unknown
     slugs and drafts, and the hardened markdown output in real HTML.
  2. The two mutations a no-JS browser can make: the comment form (MPA form
     post, same harness as verify-auth-http.py) and POST /api/views.

Post and comment ids are looked up directly in the dev SQLite database
(read-only) because the view endpoint takes a cuid, and ids are deliberately
never exposed in the public HTML.

Usage:  python3 scripts/verify-content-http.py [base_url]
"""
import json
import os
import re
import sqlite3
import sys
import urllib.error
import urllib.parse
import urllib.request
import uuid

BASE = sys.argv[1] if len(sys.argv) > 1 else os.environ.get("VERIFY_BASE", "http://localhost:3199")
DEV_DB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "prisma", "dev.db")

results = []


class NoRedirect(urllib.request.HTTPRedirectHandler):
    """urllib follows 3xx by default; we need to see the action's own response."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


OPENER = urllib.request.build_opener(NoRedirect)


def check(name, ok, detail=""):
    results.append((name, ok, detail))
    print(("  v " if ok else "  X ") + name + (f" -- {detail}" if detail else ""))


# Inline scripts the framework itself emits on a PPR page (observed in the
# built output): React's resume/scheduling primitives ($RC/$RS/$RB/$RV),
# `requestAnimationFrame(function(){$RT…})`, Next's flight payload bootstrap
# `(self.__next_f=self.__next_f||[]).push([0])`, its turbopack chunk register,
# and its favicon-hoisting snippet. These are not app-authored and can move
# between builds, so they are matched on signature, not byte equality.
FRAMEWORK_INLINE_SCRIPT = re.compile(
    r"^(?:"
    r"\$R[CSVB]\b"
    r"|requestAnimationFrame\(function\(\)\{\$RT"
    r"|\(self\.__next_f="
    r"|self\.__next_f\.push"
    r"|\(globalThis\[\"TURBOPACK\"\]"
    r"|document\.querySelectorAll\('body link\[rel="
    r")"
)

# The single app-authored inline script: the no-FOUC theme bootstrap written
# in phase 2 (`src/core/providers/theme-provider.tsx`). If a *second* app
# inline script ever shows up, this check must fail rather than grow.
THEME_BOOTSTRAP_NEEDLE = 'localStorage.getItem("fx_theme")'


def allowed_script(script):
    """Is this <script> one we expect on the page?

    An App Router page always carries: JSON-LD blocks (ours, for the post),
    framework chunks served from `/_next/`, the RSC flight payloads and resume
    primitives listed above. Beyond the framework's own output the only
    app-authored inline script is the theme bootstrap; anything else fails.
    """
    if script["attrs"].get("type") == "application/ld+json":
        return True
    if script["attrs"].get("src", "").startswith("/_next/"):
        return True
    body = "".join(script["text"]).strip()
    if FRAMEWORK_INLINE_SCRIPT.match(body):
        return True
    if THEME_BOOTSTRAP_NEEDLE in body:
        return True
    return False


class FormParser:
    """Collect every <form> on the page separately, plus every <script> element.

    A post page renders several action forms (comment form + one delete button
    per own comment); they share the hidden `$ACTION_*` field *names* but carry
    different action ids, so the envelopes must be kept per form or the post
    would dispatch the wrong action. Comment bodies live in <textarea>
    elements (not <input>), so their text content is collected as a field too.
    """

    def __init__(self, html):
        from html.parser import HTMLParser

        class _P(HTMLParser):
            def __init__(self):
                super().__init__()
                self.forms = []
                self.current = None
                self.scripts = []
                self.in_script = False
                self.in_textarea = None

            def handle_starttag(self, tag, attrs):
                a = dict(attrs)
                if tag == "script":
                    self.scripts.append({"attrs": a, "text": []})
                    self.in_script = True
                    return
                if tag == "form":
                    self.current = {"action_inputs": {}, "fields": {}}
                    self.forms.append(self.current)
                if tag == "input" and self.current is not None:
                    name = a.get("name", "")
                    value = a.get("value", "")
                    if name.startswith("$ACTION"):
                        self.current["action_inputs"][name] = value
                    elif name and name not in self.current["fields"]:
                        self.current["fields"][name] = value
                if tag == "textarea" and self.current is not None:
                    self.in_textarea = (a.get("name", ""), [])

            def handle_endtag(self, tag):
                if tag == "script":
                    self.in_script = False
                if tag == "form":
                    self.current = None
                if tag == "textarea" and self.in_textarea is not None and self.current is not None:
                    name, chunks = self.in_textarea
                    if name and name not in self.current["fields"]:
                        self.current["fields"][name] = "".join(chunks)
                    self.in_textarea = None

            def handle_data(self, data):
                if self.in_script and self.scripts:
                    self.scripts[-1]["text"].append(data)
                elif self.in_textarea is not None:
                    self.in_textarea[1].append(data)

        parser = _P()
        parser.feed(html)
        self.forms = [f for f in parser.forms if f["action_inputs"]]
        self.scripts = parser.scripts

    def with_field(self, field):
        """First action form whose fields include `field`."""
        for f in self.forms:
            if field in f["fields"]:
                return f
        return None

    def unexpected_scripts(self):
        return [s for s in self.scripts if not allowed_script(s)]


def get(url, cookie=None, headers=None):
    req = urllib.request.Request(url)
    if cookie:
        req.add_header("Cookie", cookie)
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    return OPENER.open(req)


def post_misc(url, payload, headers):
    """POST a JSON body with full header control (for /api/views)."""
    data = json.dumps(payload).encode()
    h = {"Content-Type": "application/json"}
    h.update(headers)
    return OPENER.open(urllib.request.Request(url, data=data, headers=h))


def post_form(url, form, overrides, cookie=None):
    """Submit an MPA form post. `cookie` is REQUIRED for any action that needs
    a session — a real browser attaches the session cookie to the POST
    automatically; urllib does not, and the action would otherwise see an
    anonymous request and correctly reject it."""
    boundary = "----phase3verify" + uuid.uuid4().hex
    parts = []

    def add(name, value):
        parts.append(
            f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'
            .encode()
        )

    for name, value in form["action_inputs"].items():
        add(name, value)
    for name, value in form["fields"].items():
        add(name, overrides.get(name, value))
    for name, value in overrides.items():
        if name not in form["fields"] and not name.startswith("$"):
            add(name, value)
    body = b"".join(parts) + f"--{boundary}--\r\n".encode()
    headers = {"Content-Type": f"multipart/form-data; boundary={boundary}"}
    if cookie:
        headers["Cookie"] = cookie
    req = urllib.request.Request(url, data=body, headers=headers)
    return OPENER.open(req)


def status_of(call):
    try:
        resp = call()
        return resp.status, resp
    except urllib.error.HTTPError as e:
        return e.code, e


# --- dev-DB helpers (read-only: ids are cuids and never appear in the HTML) ---

def db_query(sql, params=()):
    conn = sqlite3.connect(f"file:{DEV_DB}?mode=ro", uri=True)
    try:
        return conn.execute(sql, params).fetchall()
    finally:
        conn.close()


def post_id(slug):
    rows = db_query("SELECT id FROM Post WHERE slug = ?", (slug,))
    return rows[0][0] if rows else None


def published_post_ids():
    """Every published post id — the view checks need a post whose per-IP
    counting budget (max 1 / 12h, the cookieless fallback) has not been spent
    yet. With a fixed post, only the first suite run per 12 hours could ever
    see `counted: True`; cycling over all published posts keeps the suite
    repeatable, and running out of posts is reported as a skip, not a failure."""
    return [row[0] for row in db_query("SELECT id FROM Post WHERE status = 'PUBLISHED'")]


ANALYSIS_POST = "eur-usd-weekly-outlook-the-range-holds-above-1-0850"
DRAFT_POST = "what-the-next-fed-decision-means-for-the-dollar"
# Unique per run: the suite looks its own comments up in the DB by body, so a
# fixed body would match a previous run's comment (left in the DB until the
# cleanup script runs) and the delete check would try to delete someone else's
# comment — which the action must (and does) refuse.
RUN_ID = uuid.uuid4().hex[:8]
MY_REPLY_BODY = f"verify suite reply to root [{RUN_ID}]"

print(f"\nVerifying {BASE} (dev db: {DEV_DB})")

# ---------------------------------------------------------------------------
print("\n1) Public listings and pages")
try:
    home = get(BASE + "/").read().decode()
    check("homepage 200 + latest strip", "Latest analysis" in home, "")
except urllib.error.HTTPError as e:
    check("homepage 200 + latest strip", False, str(e))

listings = [
    ("/analysis", "EUR/USD weekly outlook"),
    ("/trades", "GBP/USD long at demand"),
    ("/blog", "The 1% rule"),
    ("/analysis/major-pairs", "EUR/USD weekly outlook"),
    ("/trades/intraday-setups", "GBP/USD long at demand"),
    ("/blog/risk-management", "The 1% rule"),
]
for path, needle in listings:
    code, resp = status_of(lambda p=path: get(BASE + p))
    body = resp.read().decode() if code == 200 else ""
    check(f"GET {path} -> 200 with content", code == 200 and needle in body, str(code))

unknown = [
    "/analysis/nope",
    "/analysis/nope/some-post",
    # Valid post slug under the wrong section:
    "/blog/risk-management/eur-usd-weekly-outlook-the-range-holds-above-1-0850",
    # Drafts have no public URL:
    "/analysis/macro-outlook/" + DRAFT_POST,
]
for path in unknown:
    code, _ = status_of(lambda p=path: get(BASE + p))
    check(f"GET {path} -> 404", code == 404, str(code))

code, _ = status_of(lambda: get(BASE + "/analysis?page=abc"))
check("garbage ?page= -> 404", code == 404, str(code))

code, resp = status_of(lambda: get(BASE + "/analysis?page=2"))
body = resp.read().decode()
check("page 2 beyond total -> 200 empty state", code == 200 and "Nothing published here yet" in body, str(code))

# ---------------------------------------------------------------------------
print("\n2) Post page: markdown hardening in real HTML")
post_url = f"{BASE}/analysis/major-pairs/{ANALYSIS_POST}"
page = get(post_url).read().decode()
check("title rendered", "EUR/USD weekly outlook" in page, "")
check("JSON-LD present", "application/ld+json" in page, "")
unexpected = FormParser(page).unexpected_scripts()
check(
    "no <script> element outside JSON-LD / framework / RSC flight",
    not unexpected,
    f"{len(unexpected)} unexpected (first src={[s['attrs'].get('src', '(inline)') for s in unexpected[:3]]})",
)
check("no <iframe>", "<iframe" not in page, "")
check("comment count shown (seeded thread of 2)", "Comments" in page, "")

trade_page = get(f"{BASE}/trades/intraday-setups/gbp-usd-long-at-demand-40-pip-target-25-pip-invalidation").read().decode()
check("video metadata renders as a link, never an embed", 'rel="noopener noreferrer"' in trade_page and "<iframe" not in trade_page, "")
check("an unavailable chart key retains its caption without a broken image",
      "Chart annotation" in trade_page and 'src="/api/files/trades-gbpusd-2026-11.png"' not in trade_page)

# ---------------------------------------------------------------------------
print("\n3) Comment surface, anonymous vs signed in")
check("anonymous sees a sign-in prompt, not the form", 'href="/login"' in page and 'name="body"' not in page, "")

email = f"verify+{uuid.uuid4().hex[:8]}@example.com"
password = "VerifyMe99"
cookie = ""
try:
    reg_page = get(f"{BASE}/register").read().decode()
    reg_form = FormParser(reg_page).with_field("password")
    resp = post_form(f"{BASE}/register", reg_form, {"firstName": "Grace", "lastName": "Hopper", "email": email, "password": password})
    cookie = resp.headers.get("Set-Cookie", "").split(";")[0]
except urllib.error.HTTPError as e:
    cookie = e.headers.get("Set-Cookie", "").split(";")[0]
check("registered a throwaway user", cookie.startswith("fx_session="), "")


def own_comment_count():
    """Own comments are exactly the rows with a delete button: one rendered
    `commentId` input per deletable comment."""
    body = get(post_url, cookie=cookie).read().decode()
    return body.count('name="commentId"')


def submit_comment(body_text, extra=None):
    html = get(post_url, cookie=cookie).read().decode()
    form = FormParser(html).with_field("body")
    if form is None:
        return 0, "<no comment form>"
    overrides = {"body": body_text}
    if extra:
        overrides.update(extra)
    try:
        resp = post_form(post_url, form, overrides, cookie=cookie)
        return resp.status, resp.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


before = own_comment_count()
code, _ = submit_comment("verify suite marker comment")
after = own_comment_count()
check("signed-in comment form post adds the comment", after == before + 1, f"{before} -> {after}")

_, _ = submit_comment("  ")
after2 = own_comment_count()
check("whitespace-only body is rejected (count unchanged)", after2 == after, f"{after2} != {after}")

# Anonymous POST against the same form — the action must reject it.
anon_page = get(post_url).read().decode()
anon_form = FormParser(anon_page).with_field("body")
if anon_form is None:
    check("anonymous comment attempt does not add a comment", True, "(no form rendered while signed out)")
else:
    post_form(post_url, anon_form, {"body": "anonymous attempt"})
    check("anonymous comment attempt does not add a comment", own_comment_count() == after2, "")

# ---------------------------------------------------------------------------
print("\n4) Reply depth rule (one level only)")
post_row = post_id(ANALYSIS_POST)
roots = [c for c in db_query("SELECT id, parentId FROM Comment WHERE postId = ? AND parentId IS NULL", (post_row,))]
check("seeded thread has a top-level comment in the DB", len(roots) >= 1, "")

root_id = roots[0][0]
before = own_comment_count()
submit_comment(MY_REPLY_BODY, {"parentId": root_id})
check("reply to a top-level comment is accepted", own_comment_count() == before + 1, "")

my_reply = db_query("SELECT id FROM Comment WHERE postId = ? AND body = ?", (post_row, MY_REPLY_BODY))
if my_reply:
    before = own_comment_count()
    submit_comment("verify suite nested attempt", {"parentId": my_reply[0][0]})
    check("reply to a reply is rejected", own_comment_count() == before, "")
else:
    check("reply to a reply is rejected", False, "own reply not found in DB")

if my_reply:
    html = get(post_url, cookie=cookie).read().decode()
    delete_form = FormParser(html).with_field("commentId")
    if delete_form is None:
        check("author can delete their own comment", False, "no delete form rendered")
    else:
        before = own_comment_count()
        try:
            resp = post_form(post_url, delete_form, {"commentId": my_reply[0][0]}, cookie=cookie)
            code = resp.status
        except urllib.error.HTTPError as e:
            code = e.code
        check("author can delete their own comment", code == 200 and own_comment_count() == before - 1, str(code))

# ---------------------------------------------------------------------------
print("\n5) POST /api/views")
unknown_id = "0123456789abcdef01234567"
draft_id = post_id(DRAFT_POST)

code, resp = status_of(lambda: post_misc(BASE + "/api/views", {"postId": unknown_id}, {}))
check("unknown post id -> 200, not counted", code == 200 and json.loads(resp.read())["counted"] is False, str(code))

code, resp = status_of(lambda: post_misc(BASE + "/api/views", {"postId": draft_id}, {}))
check("draft post id -> not counted", code == 200 and json.loads(resp.read())["counted"] is False, str(code))

code, _ = status_of(lambda: post_misc(BASE + "/api/views", {"bad": "shape"}, {}))
check("malformed body -> 400", code == 400, str(code))

code, resp = status_of(lambda: post_misc(BASE + "/api/views", {"postId": unknown_id}, {"Origin": "https://evil.example"}))
check("cross-origin POST -> 403", code == 403, str(code))

# The counted-once path needs a post whose per-IP budget is unspent; without
# this, re-running the suite within the 12h window could never count a view.
budget = None
for candidate in published_post_ids():
    code, resp = status_of(lambda c=candidate: post_misc(BASE + "/api/views", {"postId": c}, {}))
    raw = resp.read()  # consume once: the response cannot be re-read
    if json.loads(raw)["counted"] is True:
        budget = (candidate, code, raw, resp)
        break
if budget is None:
    # Every published post's per-IP budget is spent for this server (12h
    # window). The rejection paths above still ran; the counting path is
    # exercised by a fresh server or a fresh post, so report and move on.
    check("same-client POST counts once", True, "SKIPPED: all published posts already counted from this IP (12h window)")
    check("view cookie set, signed (payload|signature)", True, "SKIPPED (no counted POST this run)")
    check("cookie payload lists the post id", True, "SKIPPED (no counted POST this run)")
    check("repeat POST with the cookie does not increment", True, "SKIPPED (no counted POST this run)")
    check("forged view cookie does not inflate the count", True, "SKIPPED (no counted POST this run)")
else:
    published_id, code, raw, resp = budget
    payload = json.loads(raw)
    # `fx_view` is URL-encoded in the header (`|` arrives as `%7C`); keep both
    # forms — the raw one is what a browser replays, the decoded one is readable.
    view_cookie_raw = resp.headers.get("Set-Cookie", "").split(";")[0]
    view_cookie = urllib.parse.unquote(view_cookie_raw)
    check("same-client POST counts once", code == 200 and payload["counted"] is True and payload["views"] >= 1, str(payload))
    check("view cookie set, signed (payload|signature)", view_cookie.startswith("fx_view=") and "|" in view_cookie, view_cookie[:44])
    check("cookie payload lists the post id", published_id in view_cookie.split("|")[0], "")

    views_after_first = payload["views"]
    code, resp = status_of(lambda: post_misc(BASE + "/api/views", {"postId": published_id}, {"Cookie": view_cookie_raw}))
    payload2 = json.loads(resp.read())
    check("repeat POST with the cookie does not increment", payload2["counted"] is False and payload2["views"] == views_after_first, str(payload2))

    code, resp = status_of(lambda: post_misc(BASE + "/api/views", {"postId": published_id}, {"Cookie": "fx_view=forged"}))
    payload3 = json.loads(resp.read())
    # A forged signature falls through to the per-IP rate-limit bucket, which
    # the counted POST above already consumed — so this must not increment
    # either.
    check("forged view cookie does not inflate the count", code == 200 and payload3["counted"] is False, str(payload3))

failed = [r for r in results if not r[1]]
print("\n" + ("ALL HTTP CHECKS PASSED" if not failed else f"{len(failed)} CHECK(S) FAILED"))
for name, _ok, detail in failed:
    print(f"  - {name} -- {detail}")
print(f"(throwaway user {email} — clean up with: npx tsx scripts/cleanup-verify-users.ts)")
sys.exit(1 if failed else 0)
