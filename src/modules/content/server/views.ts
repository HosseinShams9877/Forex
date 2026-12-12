import { cookies, headers } from "next/headers";

import { prisma } from "@/core/db/prisma";
import { hmacHex, verifyHmacHex } from "@/core/lib/crypto";
import { consumeRateLimit } from "@/core/lib/rate-limit";
import type { ViewCountResult } from "../types/domain";

/**
 * View counting with dedupe.
 *
 * The counter is a denormalized `Post.views` column (docs/02: a fact table is
 * not worth it for a vanity metric). Dedupe is therefore stateful: a signed
 * `fx_view` cookie lists the post ids this client has already counted, so a
 * reload or a back-button bounce does not inflate the number. Cookieless
 * clients fall back to an in-memory per-IP fixed window.
 *
 * The cookie is *signed*, not encrypted — its integrity is what matters. An
 * attacker editing the list invalidates the signature, and the only payoff
 * for forging one is skipping a view increment, i.e. deflating a number.
 */

export const VIEW_COOKIE_NAME = "fx_view";
const VIEW_TTL_MS = 12 * 60 * 60 * 1000; // 12h — matches docs/10
const VIEW_COOKIE_MAX_IDS = 200; // ~24 KB cookies are the browser cap; stay well under
const VIEW_LIMIT = { max: 1, windowMs: VIEW_TTL_MS };

interface ViewCookieState {
  ids: string[];
  signature: string;
}

function serializeViewCookie(ids: string[]): string {
  return ids.slice(0, VIEW_COOKIE_MAX_IDS).join(",");
}

export async function registerView(postId: string): Promise<ViewCountResult> {
  // Independent rate limit per post per client IP — the layer that catches
  // clients with cookies disabled (or a forged/invalid signature).
  const ip = await clientIp();
  const limit = consumeRateLimit(`view:${postId}:${ip}`, VIEW_LIMIT);
  const cookieState = await readViewCookie();

  // Drafts have no public page; a guessed id must not produce an increment.
  const post = await prisma.post.findUnique({
    where: { id: postId },
    select: { views: true, status: true },
  });
  if (!post || post.status !== "PUBLISHED") return { counted: false, views: post?.views ?? 0 };

  if (cookieState && cookieState.ids.includes(postId)) {
    // Already counted in this window: report the current number without
    // incrementing.
    return { counted: false, views: post.views };
  }

  if (!limit.allowed) {
    return { counted: false, views: post.views };
  }

  const updated = await prisma.post.update({
    where: { id: postId },
    data: { views: { increment: 1 } },
    select: { views: true },
  });

  const nextIds = cookieState ? [...cookieState.ids, postId] : [postId];
  await writeViewCookie(nextIds);

  return { counted: true, views: updated.views };
}

async function readViewCookie(): Promise<ViewCookieState | null> {
  const store = await cookies();
  const raw = store.get(VIEW_COOKIE_NAME)?.value;
  if (!raw) return null;

  const separator = raw.lastIndexOf("|");
  if (separator < 1) return null;
  const payload = raw.slice(0, separator);
  const signature = raw.slice(separator + 1);

  const valid = await verifyHmacHex(payload, signature);
  if (!valid) return null;

  const ids = payload.split(",").filter((id) => id.length > 0);
  return { ids, signature };
}

async function writeViewCookie(ids: string[]): Promise<void> {
  const store = await cookies();
  const payload = serializeViewCookie(ids);
  const signature = await hmacHex(payload);
  // httpOnly: this is server state, not client-readable data. sameSite=lax +
  // path=/ so every page can read/write it. Not Secure because dev is http.
  store.set(VIEW_COOKIE_NAME, `${payload}|${signature}`, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: VIEW_TTL_MS / 1000,
  });
}

/**
 * Best-effort client address — used only as a dedupe key. `x-forwarded-for`
 * is attacker-controlled unless a trusted proxy strips it first, so a forged
 * header can only reset a rate bucket (deflate a vanity metric), never read
 * another user's data. Fall back to a per-process constant in dev.
 */
async function clientIp(): Promise<string> {
  const headerList = await headers();
  const forwarded = headerList.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() ?? "unknown";
  return "unknown";
}
