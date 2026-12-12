import { cookies } from "next/headers";

import { isProduction } from "@/core/config";

export const SESSION_COOKIE_NAME = "fx_session";

const SESSION_COOKIE_PATH = "/";

/**
 * Set the session cookie. Flags follow the security checklist in
 * docs/10-security-checklist.md: httpOnly (no JS access), Secure in production
 * (HTTPS), SameSite=Lax (cross-site POSTs don't carry the session → first CSRF
 * layer). The value is an opaque token; only its sha256 hash is stored in the DB.
 */
export async function setSessionCookie(token: string): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isProduction,
    sameSite: "lax",
    path: SESSION_COOKIE_PATH,
    maxAge: 60 * 60 * 24 * 365, // 1y cap; the DB row's expiresAt is the real deadline
  });
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    secure: isProduction,
    sameSite: "lax",
    path: SESSION_COOKIE_PATH,
    maxAge: 0,
  });
}

export async function readSessionCookie(): Promise<string | undefined> {
  const store = await cookies();
  const cookie = store.get(SESSION_COOKIE_NAME);
  return cookie?.value;
}
