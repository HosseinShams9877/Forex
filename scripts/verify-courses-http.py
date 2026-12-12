"""
Phase-4 HTTP verification against the production build (next start on :3199).

The smoke suite covers the storage engine and the Zod contracts in-process;
this script covers the two HTTP surfaces of the phase, which only exist when a
server is answering:

  1. POST /api/uploads — the parking endpoint: auth + privilege floor, origin
     check, declared-size short-circuit, sniff/extension gates, per-user rate
     limit, and the tmp/<uploadId> key it returns.
  2. GET /api/files/[...key] — the egress route: public covers inline, course
     archives behind session + enrollment + active course, forced attachment
     on ZIPs, and the download rate limit.

Personas are real registrations through the /register form (same MPA harness
as verify-auth-http.py), then one probe is promoted to ADMIN and another is
granted an Enrollment directly in SQLite — mirroring what Phase 5's paid
orders and Phase 6's admin UI will do through the app. Those writes are the
only ones the suite makes; the rows are removed by cleanup-verify-users.ts.

Upload checks park objects under storage/tmp/<uploadId>; the script removes
the objects it created before exiting (local driver only — on S3 a deployment
would list by prefix). Download checks burn the 20/min budget, so the seeded
counters are snapshotted and restored afterwards (the DownloadEvent rows stay
as the audit trail until the cleanup script owns them).

Usage:  python3 scripts/verify-courses-http.py [base_url]
"""
import http.client
import json
import os
import sqlite3
import sys
import urllib.error
import urllib.parse
import urllib.request
import uuid
from html.parser import HTMLParser

BASE = sys.argv[1] if len(sys.argv) > 1 else os.environ.get("VERIFY_BASE", "http://localhost:3199")
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
DEV_DB = os.path.join(SCRIPT_DIR, "..", "prisma", "dev.db")
STORAGE_TMP = os.path.join(SCRIPT_DIR, "..", "storage", "tmp")
ACTIVE_SLUG = "price-action-foundations"
HIDDEN_SLUG = "order-flow-internals"

results = []
parked = []  # storage/tmp/<uploadId> objects this run must remove


class NoRedirect(urllib.request.HTTPRedirectHandler):
    """urllib follows 3xx by default; we need to see the action's own response."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


OPENER = urllib.request.build_opener(NoRedirect)


def check(name, ok, detail=""):
    results.append((name, ok, detail))
    print(("  v " if ok else "  X ") + name + (f" -- {detail}" if detail else ""))


class FormParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.action_inputs = {}
        self.fields = {}
        self.in_form = False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "form":
            self.in_form = True
        if tag == "input" and self.in_form:
            name = a.get("name", "")
            if name.startswith("$ACTION"):
                self.action_inputs[name] = a.get("value", "")
            elif name and name not in self.fields:
                self.fields.setdefault(name, "")


def get(url, cookie=None, headers=None):
    req = urllib.request.Request(url)
    if cookie:
        req.add_header("Cookie", cookie)
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    return OPENER.open(req)


def post_form(url, parser, overrides):
    boundary = "----phase4verify" + uuid.uuid4().hex
    parts = []

    def add(name, value):
        parts.append(
            f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'
            .encode()
        )

    for name, value in parser.action_inputs.items():
        add(name, value)
    for name, value in parser.fields.items():
        add(name, overrides.get(name, value))
    for name, value in overrides.items():
        if name not in parser.fields and not name.startswith("$"):
            add(name, value)
    body = b"".join(parts) + f"--{boundary}--\r\n".encode()
    req = urllib.request.Request(
        url,
        data=body,
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
    )
    return OPENER.open(req)


def register(first_name, email):
    """Register through the real form, return the session cookie."""
    password = "VerifyMe99"
    page = get(f"{BASE}/register").read().decode()
    p = FormParser()
    p.feed(page)
    try:
        resp = post_form(
            f"{BASE}/register",
            p,
            {"firstName": first_name, "lastName": "Probe", "email": email, "password": password},
        )
        code, set_cookie = resp.status, resp.headers.get("Set-Cookie", "")
    except urllib.error.HTTPError as e:
        # 303 See Other arrives as an error once redirect following is disabled.
        code, set_cookie = e.code, e.headers.get("Set-Cookie", "")
    if code != 303:
        raise RuntimeError(f"register failed for {email}: HTTP {code}")
    cookie = set_cookie.split(";")[0]
    if not cookie.startswith("fx_session="):
        raise RuntimeError(f"register returned no session cookie for {email}")
    return cookie


# ---------------------------------------------------------------------------
# Multipart upload helper (the file part carries a filename, form parts don't)
# ---------------------------------------------------------------------------

def post_upload(cookie, purpose, filename, payload, extra_headers=None):
    """POST /api/uploads as a browser would, with full header control.

    Returns (status, headers, body) — `body` is the parsed JSON when it parses.
    """
    boundary = "----phase4upload" + uuid.uuid4().hex
    parts = [
        f'--{boundary}\r\nContent-Disposition: form-data; name="purpose"\r\n\r\n{purpose}\r\n'.encode(),
        (
            f'--{boundary}\r\nContent-Disposition: form-data; name="file"; '
            f'filename="{filename}"\r\nContent-Type: application/octet-stream\r\n\r\n'
        ).encode()
        + payload
        + b"\r\n",
        f"--{boundary}--\r\n".encode(),
    ]
    body = b"".join(parts)
    req = urllib.request.Request(
        f"{BASE}/api/uploads",
        data=body,
        headers={
            "Content-Type": f"multipart/form-data; boundary={boundary}",
            **({"Cookie": cookie} if cookie else {}),
            **(extra_headers or {}),
        },
    )
    try:
        resp = OPENER.open(req)
        return resp.status, resp.headers, resp.read()
    except urllib.error.HTTPError as e:
        return e.code, e.headers, e.read()


def upload_json(cookie, purpose, filename, payload, extra_headers=None):
    status, headers, raw = post_upload(cookie, purpose, filename, payload, extra_headers)
    try:
        return status, headers, json.loads(raw.decode())
    except (ValueError, UnicodeDecodeError):
        return status, headers, None


def raw_post(path, body, headers):
    """http.client POST with an exact, possibly lying Content-Length.

    urllib would recompute Content-Length from the body; the declared-length
    short-circuit in the route can only be exercised with a header that
    disagrees with the wire.
    """
    parsed = urllib.parse.urlsplit(BASE)
    conn = http.client.HTTPConnection(parsed.hostname, parsed.port, timeout=30)
    try:
        conn.request("POST", path, body=body, headers=headers)
        resp = conn.getresponse()
        return resp.status, resp.read()
    finally:
        conn.close()


def status_of(call):
    try:
        resp = call()
        return resp.status, resp
    except urllib.error.HTTPError as e:
        return e.code, e


# --- dev-DB helpers ---------------------------------------------------------

def db_query(sql, params=()):
    conn = sqlite3.connect(f"file:{DEV_DB}?mode=ro", uri=True)
    try:
        return conn.execute(sql, params).fetchall()
    finally:
        conn.close()


def db_exec(sql, params=()):
    """Write helper (promote a probe / grant an enrollment). The suite writes
    only what Phase 5 and 6 will later do through the app."""
    conn = sqlite3.connect(DEV_DB, timeout=15)
    try:
        conn.execute(sql, params)
        conn.commit()
    finally:
        conn.close()


def course_file_key(slug):
    rows = db_query(
        "SELECT cf.storageKey FROM CourseFile cf JOIN Course c ON c.id = cf.courseId "
        "WHERE c.slug = ? ORDER BY cf.createdAt LIMIT 1",
        (slug,),
    )
    return rows[0][0] if rows else None


def course_db_counts(storage_key):
    rows = db_query(
        "SELECT cf.downloadCount, c.downloadCount, c.id FROM CourseFile cf "
        "JOIN Course c ON c.id = cf.courseId WHERE cf.storageKey = ?",
        (storage_key,),
    )
    return rows[0] if rows else None


def restore_counts(storage_key, file_count, course_count, course_id):
    db_exec("UPDATE CourseFile SET downloadCount = ? WHERE storageKey = ?", (file_count, storage_key))
    db_exec("UPDATE Course SET downloadCount = ? WHERE id = ?", (course_count, course_id))


def remove_parked():
    """Remove the storage/tmp objects this run created (local driver only)."""
    removed = 0
    for upload_id in parked:
        path = os.path.join(STORAGE_TMP, upload_id)
        try:
            os.remove(path)
            removed += 1
        except FileNotFoundError:
            pass
        except OSError as error:
            print(f"  ! could not remove {path}: {error}")
    if os.path.isdir(STORAGE_TMP) and not os.listdir(STORAGE_TMP):
        os.rmdir(STORAGE_TMP)
    return removed


# Minimal ZIP the sniff gate accepts: the real signature, plus padding. The
# parking endpoint never opens the archive — it stores the bytes the client
# sent — so a truncated envelope is enough.
ZIP_BYTES = b"PK\x03\x04" + b"phase4-payload-padding-" * 4
PNG_BYTES = b"\x89PNG\r\n\x1a\n" + b"phase4-payload-padding-" * 4

RUN_ID = uuid.uuid4().hex[:8]
print(f"\nVerifying {BASE} (run {RUN_ID}, dev db: {DEV_DB})")

# ---------------------------------------------------------------------------
print("\n1) Personas (real registrations, one admin promotion, one enrollment)")
admin_email = f"verify+{RUN_ID}-admin@example.com"
student_email = f"verify+{RUN_ID}-student@example.com"
outsider_email = f"verify+{RUN_ID}-outsider@example.com"
try:
    admin_cookie = register("P4", admin_email)
    student_cookie = register("P4", student_email)
    outsider_cookie = register("P4", outsider_email)
    check("three registrations through the real form", True, "")
except RuntimeError as error:
    check("three registrations through the real form", False, str(error))
    sys.exit(1)

try:
    db_exec("UPDATE User SET role = 'ADMIN' WHERE email = ?", (admin_email,))
    promoted = db_query("SELECT role FROM User WHERE email = ?", (admin_email,))
    check("probe promoted to ADMIN", promoted and promoted[0][0] == "ADMIN", str(promoted))
except sqlite3.Error as error:
    check("probe promoted to ADMIN", False, str(error))

grant_rows = db_query("SELECT id FROM Course WHERE slug IN (?, ?)", (ACTIVE_SLUG, HIDDEN_SLUG))
if len(grant_rows) == 2:
    active_course_id, hidden_course_id = (r[0] for r in grant_rows)
    try:
        # Manual grant — exactly what Phase 5's paid order will write (with the
        # order id filled in) and Phase 6's admin UI will click. Both grants go
        # to the student: the active one for the 200, the hidden one to prove
        # enrollment alone does not surface an unpublished course.
        for course_id in (active_course_id, hidden_course_id):
            db_exec(
                "INSERT INTO Enrollment (id, userId, courseId, orderId, createdAt, updatedAt) "
                "VALUES (?, ?, ?, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)",
                ("c" + uuid.uuid4().hex, db_query("SELECT id FROM User WHERE email = ?", (student_email,))[0][0], course_id),
            )
        count = db_query(
            "SELECT COUNT(*) FROM Enrollment e JOIN User u ON u.id = e.userId WHERE u.email = ?",
            (student_email,),
        )[0][0]
        check("student granted both enrollments", count == 2, str(count))
    except sqlite3.Error as error:
        check("student granted both enrollments", False, str(error))
else:
    check("student granted both enrollments", False, "seeded courses missing — run npm run seed:courses")

# ---------------------------------------------------------------------------
print("\n2) Public catalog")
catalog = get(BASE + "/courses").read().decode()
check("GET /courses -> 200", "Price Action Foundations" in catalog, "")
check("catalog lists the second active course", "Position Sizing Mastery" in catalog, "")
check("catalog omits the unpublished course", "Order Flow Internals" not in catalog, "")

code, resp = status_of(lambda: get(BASE + "/courses/" + ACTIVE_SLUG))
body = resp.read().decode() if code == 200 else ""
check(f"GET /courses/{ACTIVE_SLUG} -> 200", code == 200 and "Price Action Foundations" in body, str(code))
code, _ = status_of(lambda: get(BASE + "/courses/" + HIDDEN_SLUG))
check(f"GET /courses/{HIDDEN_SLUG} -> 404 (unpublished)", code == 404, str(code))

# ---------------------------------------------------------------------------
print("\n3) POST /api/uploads — auth, origin, size and type gates")
code, _, payload = upload_json(None, "course-file", "bundle.zip", ZIP_BYTES)
check("anonymous upload -> 401", code == 401, str(code))
code, _, payload = upload_json(student_cookie, "course-file", "bundle.zip", ZIP_BYTES)
check("student (no content.publish) -> 403", code == 403, str(code))

code, headers, payload = upload_json(admin_cookie, "course-file", "bundle.zip", ZIP_BYTES)
ok = code == 200 and isinstance(payload, dict) and "uploadId" in payload and "storageKey" in payload
check("admin upload -> 200 with uploadId + storageKey", ok, str(code))
if ok:
    parked.append(payload["uploadId"])
    check("parked key is tmp/<uploadId>", payload["storageKey"] == f"tmp/{payload['uploadId']}", payload["storageKey"])
    check("sniffed type reported as application/zip", payload.get("mimeType") == "application/zip", str(payload.get("mimeType")))

code, _, _ = upload_json(admin_cookie, "course-file", "cover.png", PNG_BYTES)
check("PNG under course-file -> 415 (extension gate)", code == 415, str(code))
code, _, _ = upload_json(admin_cookie, "course-file", "hidden.zip", PNG_BYTES)
check("PNG bytes under a .zip name -> 415 (sniff gate)", code == 415, str(code))

code, _, _ = upload_json(admin_cookie, "course-file", "bundle.zip", ZIP_BYTES, {"Origin": "http://evil.example"})
check("cross-site Origin -> 403", code == 403, str(code))
code, _, _ = upload_json(None, "course-file", "bundle.zip", ZIP_BYTES, {"Origin": "http://evil.example"})
# The origin gate runs BEFORE the session check — so an anonymous cross-site
# request gets the same 403 as an authenticated one and never reveals whether
# a victim session exists.
check("cross-site Origin, no session -> 403 (gate order)", code == 403, str(code))

# Declared-length short-circuit: the header lies about the body, the route
# answers before reading a single byte.
parsed = urllib.parse.urlsplit(BASE)
declared = 3 * 1024 * 1024 * 1024  # 3 GiB > the 2 GiB default cap
code, _ = raw_post(
    "/api/uploads",
    b"",
    {
        "Host": parsed.netloc,
        "Content-Type": "multipart/form-data; boundary=lying",
        "Content-Length": str(declared),
        "Cookie": admin_cookie,
    },
)
check("declared Content-Length over the cap -> 413", code == 413, str(code))

# ---------------------------------------------------------------------------
print("\n4) POST /api/uploads — per-user rate limit (10 / 10 min)")
# Tokens already spent by the admin so far: the 200, plus the two 415s (the
# limit is consumed before sniffing, so rejections count). Seven more fill it.
for i in range(7):
    code, _, filler = upload_json(admin_cookie, "course-file", f"bundle-{i}.zip", ZIP_BYTES)
    if code == 200 and isinstance(filler, dict):
        parked.append(filler["uploadId"])
code, _, _ = upload_json(admin_cookie, "course-file", "bundle-overflow.zip", ZIP_BYTES)
check("11th upload -> 429", code == 429, str(code))
# The student still has her own budget — the limit is per user, not global.
code, _, avatar = upload_json(student_cookie, "avatar", "photo.png", PNG_BYTES)
check("student can still upload an avatar after the admin's 429", code == 200, str(code))
if code == 200 and isinstance(avatar, dict):
    parked.append(avatar["uploadId"])

# ---------------------------------------------------------------------------
print("\n5) GET /api/files/[...key] — egress policy")
cover_key = db_query("SELECT coverImage FROM Course WHERE slug = ?", (ACTIVE_SLUG,))
if cover_key:
    code, resp = status_of(lambda: get(BASE + "/api/files/" + cover_key[0][0]))
    disposition = resp.headers.get("Content-Disposition", "") if code == 200 else ""
    ok = (
        code == 200
        and disposition.startswith("inline")
        and resp.headers.get("X-Content-Type-Options") == "nosniff"
        and resp.headers.get("Content-Type") == "image/png"
    )
    check("cover image -> 200 inline + nosniff", ok, f"{code} {disposition[:40]}")
else:
    check("cover image -> 200 inline + nosniff", False, "no cover key in the seed")

if parked:
    code, _ = status_of(lambda: get(BASE + f"/api/files/tmp/{parked[0]}"))
    check("parked upload under tmp/ is never served -> 404", code == 404, str(code))
else:
    check("parked upload under tmp/ is never served -> 404", False, "no upload parked")

file_key = course_file_key(ACTIVE_SLUG)
hidden_file_key = course_file_key(HIDDEN_SLUG)
if file_key:
    code, _ = status_of(lambda: get(BASE + "/api/files/" + file_key))
    check("anonymous course file -> 401", code == 401, str(code))
    code, resp = status_of(lambda: get(BASE + "/api/files/" + file_key, cookie=outsider_cookie))
    body = resp.read() if code == 200 else b""
    check("non-enrolled user -> 403", code == 403, str(code))

    code, resp = status_of(lambda: get(BASE + "/api/files/" + file_key, cookie=student_cookie))
    # The count pair is for the burn/restore below; the byte count is separate.
    expected = course_db_counts(file_key)
    expected_size = db_query("SELECT sizeBytes FROM CourseFile WHERE storageKey = ?", (file_key,))[0][0]
    if code == 200:
        raw = resp.read()
        disposition = resp.headers.get("Content-Disposition", "")
        ok = (
            raw.startswith(b"PK\x03\x04")
            and disposition.startswith("attachment")
            and resp.headers.get("X-Content-Type-Options") == "nosniff"
            and len(raw) == expected_size
        )
        # Chunked egress by design (docs/07): the framework pipes route-handler
        # responses, so Content-Length never reaches the wire — the assertion is
        # on the complete body, byte-count included.
        detail = f"{len(raw)} bytes, disposition={disposition.split(';')[0]}"
        check("enrolled student -> 200 attachment + ZIP magic", ok, detail)
        if expected:
            file_id = expected[2]
            print("       (burning the 20/min download budget — counters restored afterwards)")

            # A download is rate-limited per user. The grant above already spent
            # one token, so 19 more fill the window and the 21st is rejected.
            burned_out = 0
            for _ in range(19):
                c, _ = status_of(lambda: get(BASE + "/api/files/" + file_key, cookie=student_cookie))
                if c == 200:
                    burned_out += 1
                else:
                    break
            c, _ = status_of(lambda: get(BASE + "/api/files/" + file_key, cookie=student_cookie))
            check(f"21st download -> 429 (after {burned_out} more 200s)", c == 429, str(c))
            restore_counts(file_key, expected[0], expected[1], file_id)
            after = course_db_counts(file_key)
            check("seeded counters restored", after == expected, str(after))
    else:
        check("enrolled student -> 200 attachment + ZIP magic", False, str(code))
else:
    check("enrolled student -> 200 attachment + ZIP magic", False, "no seeded course file")

if hidden_file_key:
    # The student IS enrolled here — the course being unpublished is what hides
    # the file. The response must be a generic 404, indistinguishable from a
    # missing key.
    code, _ = status_of(lambda: get(BASE + "/api/files/" + hidden_file_key, cookie=student_cookie))
    check("enrolled but unpublished course -> 404", code == 404, str(code))
else:
    check("enrolled but unpublished course -> 404", False, "no seeded hidden course file")

code, _ = status_of(lambda: get(BASE + "/api/files/mystery/x.zip"))
check("unknown scope -> 404", code == 404, str(code))
code, _ = status_of(lambda: get(BASE + "/api/files/courses/..%2f..%2fetc%2fpasswd"))
check("encoded traversal -> 404", code == 404, str(code))
code, _ = status_of(lambda: get(BASE + "/api/files/courses/../../etc/passwd"))
check("literal traversal -> 404", code == 404, str(code))

# ---------------------------------------------------------------------------
print("\n6) Student-facing surfaces")
library = get(BASE + "/dashboard/courses", cookie=student_cookie).read().decode()
has_files = "/api/files/" in library and "Module 1" in library
check("enrolled student's library lists the course files", has_files, "")
empty = get(BASE + "/dashboard/courses", cookie=outsider_cookie).read().decode()
check("outsider's library shows the empty state", "You have not enrolled in a course yet" in empty, "")

# ---------------------------------------------------------------------------
removed = remove_parked()
print(f"\nremoved {removed} parked tmp object(s)")
failed = [r for r in results if not r[1]]
print("\n" + ("ALL HTTP CHECKS PASSED" if not failed else f"{len(failed)} CHECK(S) FAILED"))
print(
    f"(created throwaway users {admin_email}, {student_email}, {outsider_email} "
    "+ enrollment/download rows — clean them up with scripts/cleanup-verify-users.ts)"
)
sys.exit(1 if failed else 0)
