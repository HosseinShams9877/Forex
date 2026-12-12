"""Verify Phase 5 against next start with a disposable, migrated copy of prisma/dev.db.

Set DATABASE_URL on the server to the copy and APP_URL to the test origin.
Usage: python -I scripts/verify-payments-http.py http://localhost:3199 prisma/phase5-verify.db
The script creates test users, orders, and grants in the copy.
"""
import concurrent.futures
import sqlite3
import sys
import urllib.error
import urllib.parse
import urllib.request
import uuid
from html.parser import HTMLParser
from pathlib import Path

base = sys.argv[1].rstrip("/")
db_path = Path(sys.argv[2]).resolve(strict=True)
if db_path.name.lower() != "phase5-verify.db":
    raise SystemExit("Pass the disposable phase5-verify.db copy.")
course_path = "/courses/price-action-foundations"
password = "Phase5Verify99"
passes = 0


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class Forms(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.forms = []
        self.current = None
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        if tag == "form":
            self.current = {}
        if tag == "input" and self.current is not None:
            attributes = dict(attrs)
            if name := attributes.get("name"):
                self.current[name] = attributes.get("value", "")

    def handle_endtag(self, tag):
        if tag == "form" and self.current is not None:
            self.forms.append(self.current)
            self.current = None


def check(label, condition):
    global passes
    assert condition, label
    passes += 1
    print(f"PASS {label}")


def http(path, cookie=None, data=None, content_type=None, origin=None):
    url = urllib.parse.urljoin(base, path)
    headers = {}
    if cookie:
        headers["Cookie"] = cookie
    if content_type:
        headers["Content-Type"] = content_type
    if origin:
        headers["Origin"] = origin
    request = urllib.request.Request(url, data=data, headers=headers)
    try:
        response = urllib.request.build_opener(NoRedirect).open(request, timeout=15)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        return response.code, response.headers, response.read()


def action(path, field, overrides, cookie=None, expected_value=None):
    status, _, html = http(path, cookie)
    assert status == 200, (path, status)
    forms = Forms(html.decode()).forms
    candidates = [
        form for form in forms if field in form and (expected_value is None or form[field] == expected_value)
    ]
    assert candidates, (path, field, "form missing")
    values = {**candidates[0], **overrides}
    boundary = f"phase5-{uuid.uuid4().hex}"
    body = "".join(
        f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'
        for name, value in values.items()
    ) + f"--{boundary}--\r\n"
    return http(path, cookie, body.encode(), f"multipart/form-data; boundary={boundary}", base)


def register(path="/register"):
    email = f"phase5+{uuid.uuid4().hex}@example.com"
    result = action(path, "firstName", {
        "firstName": "Phase", "lastName": "Five", "email": email, "password": password,
    })
    assert result[0] == 303, result[0]
    return email, result[1]["Set-Cookie"].split(";")[0], result[1]["Location"]


def db(sql, *params):
    with sqlite3.connect(db_path) as conn:
        return conn.execute(sql, params).fetchall()


def decide(checkout, cookie, decision, origin=base):
    ref = urllib.parse.parse_qs(urllib.parse.urlsplit(checkout).query)["ref"][0]
    body = urllib.parse.urlencode({"ref": ref, "decision": decision}).encode()
    return http(checkout, cookie, body, "application/x-www-form-urlencoded", origin)


def webhook(callback):
    token = urllib.parse.parse_qs(urllib.parse.urlsplit(callback).query)["ref"][0]
    return http("/api/payments/webhook/mock", data=token.encode(), content_type="text/plain")


def order_for(email):
    return db(
        'SELECT o.id, o.status, o.paymentAttempt, o.failureReason FROM "Order" o '
        'JOIN User u ON u.id = o.userId WHERE u.email = ?', email
    )


course_id, purchases = db("SELECT id, purchaseCount FROM Course WHERE slug = ?", course_path.split("/")[-1])[0]
guest_html = http(course_path)[2].decode()
check("guest sees a login link preserving the course", f"/login?next={course_path}" in guest_html)
buyer_email, buyer, target = register("/register?" + urllib.parse.urlencode({"next": course_path}))
check("registration preserves the course", target == course_path)
login = action("/login?" + urllib.parse.urlencode({"next": course_path}), "email", {
    "email": buyer_email, "password": password,
})
check("login preserves the course", login[0] == 303 and login[1]["Location"] == course_path)
external = action("/login?next=%2F%2Fevil.invalid", "email", {"email": buyer_email, "password": password})
check("login rejects external redirect targets", external[0] == 303 and external[1]["Location"] == "/dashboard")
stranger_email, stranger, _ = register()

with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
    starts = list(pool.map(lambda _: action(course_path, "courseId", {}, buyer), range(2)))
check("parallel checkout requests redirect", all(result[0] == 303 for result in starts))
checkout = starts[0][1]["Location"]
order_id, status, attempt, _ = order_for(buyer_email)[0]
check("parallel checkout shares one order and reference", starts[1][1]["Location"] == checkout
      and len(order_for(buyer_email)) == 1 and status == "PENDING" and attempt == 0)
check("checkout shows the mock payment screen", http(checkout, buyer)[0] == 200)
check("a different user cannot open checkout", http(checkout, stranger)[0] == 404)
check("decision requires the configured origin", decide(checkout, buyer, "approve", "https://example.invalid")[0] == 403)

decline = decide(checkout, buyer, "decline")
check("decline returns to payment verification", decline[0] == 303)
declined_callback = decline[1]["Location"]
check("return requires login", http(declined_callback)[1]["Location"].startswith("/login?"))
check("a different user cannot apply the return", http(declined_callback, stranger)[0] == 404)
failed = http(declined_callback, buyer)
check("decline leads to the order list", failed[0] == 303 and failed[1]["Location"] == f"/dashboard/orders?failed={order_id}")
check("failed order is persisted", order_for(buyer_email)[0][1] == "FAILED")

retry = action("/dashboard/orders", "orderId", {}, buyer, expected_value=order_id)
check("retry on the same order rotates the reference", retry[0] == 303 and retry[1]["Location"] != checkout
      and order_for(buyer_email)[0][:3] == (order_id, "PENDING", 1))
check("the old result cannot alter the retry", webhook(declined_callback)[0] == 404)
approve = decide(retry[1]["Location"], buyer, "approve")
check("approval produces a signed result", approve[0] == 303)
callback = approve[1]["Location"]
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
    outcomes = list(pool.map(lambda _: webhook(callback)[0], range(2)))
check("parallel webhook deliveries both succeed", outcomes == [200, 200])
check("verified browser return goes to the course library",
      http(callback, buyer)[1]["Location"] == f"/dashboard/courses?order={order_id}")
check("the order is paid once", order_for(buyer_email)[0][1] == "PAID"
      and db('SELECT COUNT(*) FROM AuditLog WHERE entityId = ? AND action = ?', order_id, "payments.order.paid")[0][0] == 1)
check("exactly one enrollment and purchase increment",
      db("SELECT COUNT(*) FROM Enrollment WHERE orderId = ?", order_id)[0][0] == 1
      and db("SELECT purchaseCount FROM Course WHERE id = ?", course_id)[0][0] == purchases + 1)
check("enrolled buyer sees the course and cannot buy again",
      b"Price Action Foundations" in http("/dashboard/courses", buyer)[2]
      and b"Go to your downloads" in http(course_path, buyer)[2])
file_key = db("SELECT storageKey FROM CourseFile WHERE courseId = ? LIMIT 1", course_id)[0][0]
check("purchased file is accessible to the buyer", http("/api/files/" + file_key, buyer)[0] == 200)
check("purchased file is gated for another account", http("/api/files/" + file_key, stranger)[0] == 403)

admin_email, admin, _ = register()
db("UPDATE User SET role = 'ADMIN' WHERE email = ?", admin_email)
check("plain users cannot see admin order data", order_id.encode() not in http("/admin/orders", stranger)[2])
check("admin filters show the paid order and live revenue", b"Net revenue (UTC)" in http("/admin/orders?status=PAID", admin)[2]
      and buyer_email.encode() in http("/admin/orders?status=PAID", admin)[2])
refund = action("/admin/orders?status=PAID", "orderId", {"reason": "Phase 5 verification"}, admin, expected_value=order_id)
check("refund is recorded by the admin form", refund[0] == 200 and order_for(buyer_email)[0][1] == "REFUNDED")
check("refund retains access and reverses one purchase",
      db("SELECT COUNT(*) FROM Enrollment WHERE orderId = ?", order_id)[0][0] == 1
      and db("SELECT purchaseCount FROM Course WHERE id = ?", course_id)[0][0] == purchases
      and db('SELECT COUNT(*) FROM AuditLog WHERE entityId = ? AND action = ?', order_id, "payments.order.refunded")[0][0] == 1)
check("payment replay preserves the refund", webhook(callback)[0] == 200 and order_for(buyer_email)[0][1] == "REFUNDED")

second = action(course_path, "courseId", {}, stranger)[1]["Location"]
signed = decide(second, stranger, "approve")[1]["Location"]
second_id = order_for(stranger_email)[0][0]
db('UPDATE "Order" SET amountCents = amountCents + 1 WHERE id = ?', second_id)
check("signed amount differing from the snapshot fails", webhook(signed)[0] == 200
      and order_for(stranger_email)[0][1:] == ("FAILED", 0, "amount mismatch")
      and db("SELECT COUNT(*) FROM Enrollment WHERE orderId = ?", second_id)[0][0] == 0)
grant_form = {"email": stranger_email, "courseSlug": course_path.split("/")[-1]}
action("/admin/orders", "courseSlug", grant_form, admin)
action("/admin/orders", "courseSlug", grant_form, admin)
check("manual access is granted and audited once",
      db('SELECT COUNT(*) FROM AuditLog WHERE action = ?', "payments.enrollment.granted")[0][0] == 1
      and http("/api/files/" + file_key, stranger)[0] == 200)

print(f"{passes} payment HTTP checks passed.")
