"""
Final Phase-2 HTTP verification against the production build (next start).

Server actions are exercised the way a no-JS browser submits them: a multipart
POST of the rendered form, with Next's hidden $ACTION_* envelopes copied from a
fresh GET. The RSC flight header path is not usable from a plain HTTP client,
so we drive the MPA form-post path that Next supports for progressive
enhancement.
"""
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
import uuid
from html.parser import HTMLParser

BASE = "http://localhost:3199"
results = []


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


def get(url, cookie=None):
    req = urllib.request.Request(url)
    if cookie:
        req.add_header("Cookie", cookie)
    return OPENER.open(req)


def post_form(url, parser, overrides):
    boundary = "----phase2verify" + uuid.uuid4().hex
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
    # POST of a server action must look like a same-origin document form submit:
    # no RSC/Next-Action headers (that path rejects plain HTTP clients).
    return OPENER.open(req)


print("\n1) Register (MPA form post)")
email = f"verify+{uuid.uuid4().hex[:8]}@example.com"
password = "VerifyMe99"
page = get(f"{BASE}/register").read().decode()
p = FormParser()
p.feed(page)
try:
    resp = post_form(
        f"{BASE}/register",
        p,
        {"firstName": "Ada", "lastName": "Lovelace", "email": email, "password": password},
    )
    code, location, set_cookie = resp.status, resp.headers.get("Location"), resp.headers.get("Set-Cookie", "")
except urllib.error.HTTPError as e:
    # 303 See Other arrives as an error once redirect following is disabled.
    code, location, set_cookie = e.code, e.headers.get("Location"), e.headers.get("Set-Cookie", "")

check("register returns 303", code == 303, str(code))
cookie = set_cookie.split(";")[0]
check("sets fx_session cookie", cookie.startswith("fx_session="), set_cookie[:60])
check("cookie is httpOnly", "httponly" in set_cookie.lower(), "")
check("redirects to /dashboard", location == "/dashboard", str(location))

print("\n2) Protected page under the new session")
dash = get(f"{BASE}/dashboard", cookie=cookie).read().decode()
check("dashboard 200 under auth", "Welcome back" in dash or "Ada" in dash)
check("dashboard shows the user's name", "Ada" in dash)

print("\n3) Guest-only guard (authed user hits /login)")
login_page = get(f"{BASE}/login", cookie=cookie).read().decode()
check("GuestOnly emits MPA redirect marker",
      "__next-page-redirect" in login_page and "url=/dashboard" in login_page)

print("\n4) Anonymous guard")
try:
    get(f"{BASE}/dashboard")
    check("anonymous /dashboard redirects", False, "no redirect")
except urllib.error.HTTPError as e:
    check("anonymous /dashboard -> 307", e.code == 307, str(e.code))
    check("redirect target carries `from`", "from=%2Fdashboard" in e.headers.get("Location", ""),
          e.headers.get("Location", ""))

print("\n5) Login")
page = get(f"{BASE}/login").read().decode()
p = FormParser()
p.feed(page)
try:
    resp = post_form(f"{BASE}/login", p, {"email": email, "password": password})
    code, cookie_hdr = resp.status, resp.headers.get("Set-Cookie", "")
except urllib.error.HTTPError as e:
    code, cookie_hdr = e.code, e.headers.get("Set-Cookie", "")
check("login valid -> 303", code == 303, str(code))
check("login sets fresh session cookie", cookie_hdr.startswith("fx_session="))

page = get(f"{BASE}/login").read().decode()
p = FormParser()
p.feed(page)
resp = post_form(f"{BASE}/login", p, {"email": email, "password": "wrong-password"})
body = resp.read().decode()
check("login wrong password -> 200 + inline error", resp.status == 200 and "Invalid email or password" in body)

page = get(f"{BASE}/login").read().decode()
p = FormParser()
p.feed(page)
resp = post_form(f"{BASE}/login", p, {"email": "nobody@example.com", "password": "whatever"})
body = resp.read().decode()
check("login unknown email -> same inline error",
      resp.status == 200 and "Invalid email or password" in body)

failed = [r for r in results if not r[1]]
print("\n" + ("ALL HTTP CHECKS PASSED" if not failed else f"{len(failed)} CHECK(S) FAILED"))
print(f"(created throwaway user {email} — clean it up with the smoke script)")
sys.exit(1 if failed else 0)
