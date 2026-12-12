import { headers } from "next/headers";

/**
 * Same-origin guard for POST route handlers (`/api/…`).
 *
 * Server actions get Next's built-in origin verification, but a plain
 * `POST /api/views` does not — without this check any third-party page could
 * POST to the endpoint through a victim's browser. The rule: an `Origin`
 * header present means a browser sent the request, and its host must equal
 * the host this request was served on. A missing `Origin` is allowed, because
 * non-browser clients (curl, the verification scripts) never send one.
 *
 * Compare against the request's host and port, including on preview domains.
 * The scheme is compared against
 * `x-forwarded-proto` when present, self-consistently ignoring it otherwise.
 */
export async function isSameOriginPost(): Promise<boolean> {
  const headerList = await headers();
  if (headerList.get("sec-fetch-site") === "cross-site") return false;
  const origin = headerList.get("origin");
  if (origin === null) return true; // non-browser client — auth/CSRF handled elsewhere

  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }

  const host = headerList.get("host");
  if (host === null) return false;
  if (parsed.host !== host) return false;

  const forwardedProto = headerList.get("x-forwarded-proto");
  if (forwardedProto === null) return true;
  // Behind a proxy the request may be http on the wire; trust the proxy's
  // claim for both sides rather than comparing an internal scheme to a
  // public one. Non-proxied requests have no such header at all.
  const forwardedFirst = forwardedProto.split(",")[0]?.trim() ?? "";
  return forwardedFirst === parsed.protocol.replace(":", "");
}
