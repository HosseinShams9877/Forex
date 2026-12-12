import { hmacHex, verifyHmacHex } from "@/core/lib/crypto";

function claim(sessionId: string, scope: string) { return `form:${scope}:${sessionId}`; }

export function getFormToken(sessionId: string, scope: string) {
  return hmacHex(claim(sessionId, scope));
}

export function verifyFormToken(sessionId: string, scope: string, token: unknown) {
  return typeof token === "string" && /^[a-f0-9]{64}$/.test(token)
    ? verifyHmacHex(claim(sessionId, scope), token)
    : Promise.resolve(false);
}
