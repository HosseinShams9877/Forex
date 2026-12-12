/**
 * Token / hash helpers.
 *
 * Session tokens are 32 random bytes from the platform CSP (`getRandomValues`),
 * NOT `randomUUID()` — UUID is fine for ids but a session secret deserves the
 * full 256 bits and a non-guessable structure.
 */

import { env } from "@/core/config/env";

const SESSION_TOKEN_BYTES = 32;


/** URL-safe random token (session cookies, upload refs, etc.). */
export function generateToken(): string {
  const bytes = new Uint8Array(SESSION_TOKEN_BYTES);
  crypto.getRandomValues(bytes);
  return bufferToUrlSafe(bytes);
}

/** sha256 hex digest — we store only the hash of a session token in the DB. */
export async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return bufferToHex(new Uint8Array(digest));
}

/**
 * HMAC-SHA256 signing, keyed from `AUTH_SECRET`.
 *
 * Used for tamper-proof client-side state — the view-dedupe cookie carries a
 * list of post ids the visitor has already counted for, and the signature is
 * what stops a client from editing that list to re-inflate view counts. A
 * bare sha256 would not do: it is unconditional, so anyone can forge it.
 *
 * The key is derived once (importKey is async and comparatively costly) and
 * cached for the process.
 */
let cachedKey: CryptoKey | null = null;

async function hmacKey(): Promise<CryptoKey> {
  if (!cachedKey) {
    // AUTH_SECRET is validated at boot to be ≥ 32 chars (env.ts).
    cachedKey = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(env.AUTH_SECRET),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign", "verify"],
    );
  }
  return cachedKey;
}

/** Detached signature for a piece of client-held state. */
export async function hmacHex(value: string): Promise<string> {
  const key = await hmacKey();
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return bufferToHex(new Uint8Array(signature));
}

/** Constant-time signature check — timing leak would leak nothing here (the
 *  secret and message are both attacker-known-independent), but compare the
 *  hex strings in fixed time anyway. */
export async function verifyHmacHex(value: string, signature: string): Promise<boolean> {
  const expected = await hmacHex(value);
  if (expected.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    const a = expected.charCodeAt(i) as number;
    const b = signature.charCodeAt(i) as number;
    diff |= a ^ b;
  }
  return diff === 0;
}

function bufferToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function bufferToUrlSafe(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("");
}
