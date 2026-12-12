import { cache } from "react";

import { env } from "@/core/config";
import { prisma } from "@/core/db";
import { generateToken, sha256Hex } from "@/core/lib/crypto";
import type { Session, User } from "@/core/db/generated/client";

import {
  clearSessionCookie,
  readSessionCookie,
  setSessionCookie,
  SESSION_COOKIE_NAME,
} from "./cookies";
import type { Role, SessionUser } from "./permissions";
import { AuthorizationError } from "./permissions";

export { SESSION_COOKIE_NAME };

export interface SessionContext {
  /** The authenticated user, always read fresh from the DB (role/isActive are live). */
  user: SessionUser;
  session: Pick<Session, "id" | "expiresAt" | "createdAt">;
}
type SessionAccount = Pick<User, "id"> & Partial<Pick<User, "passwordHash">>;
const sessionUserSelect = {
  id: true, email: true, firstName: true, lastName: true, avatarUrl: true, role: true, isActive: true,
} as const;

/** Sliding renewal writes are throttled to avoid a DB write on every request. */
const TOUCH_INTERVAL_MS = 5 * 60 * 1000;

const dayMs = (days: number) => days * 24 * 60 * 60 * 1000;

/**
 * Create a session row + its cookie-token pair. Returns the raw token which
 * is set on the response cookie by the caller (or via `issueSession`).
 */
export async function createSession(
  user: SessionAccount,
  meta: { ip?: string; userAgent?: string } = {},
): Promise<{ token: string; session: Session }> {
  const token = generateToken();
  const tokenHash = await sha256Hex(token);
  const now = new Date();

  const session = await prisma.$transaction(async (tx) => {
    const active = await tx.user.updateMany({
      where: { id: user.id, isActive: true, passwordHash: user.passwordHash },
      data: { lastActivityAt: now },
    });
    if (!active.count) throw new AuthorizationError("This account is unavailable.", 403);
    return tx.session.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt: new Date(now.getTime() + dayMs(env.SESSION_MAX_AGE_DAYS)),
        ip: meta.ip,
        userAgent: meta.userAgent,
      },
    });
  });

  return { token, session };
}

/** Create a session and set its cookie — the "you are logged in" helper. */
export async function issueSession(
  user: SessionAccount,
  meta: { ip?: string; userAgent?: string } = {},
): Promise<SessionContext> {
  const { token, session } = await createSession(user, meta);
  await setSessionCookie(token);
  return toContext(await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: sessionUserSelect }), session);
}

/** Check access in Proxy without renewing a session or mutating cookies. */
export async function getSessionAccess(token: string) {
  const record = await prisma.session.findUnique({
    where: { tokenHash: await sha256Hex(token) },
    select: { expiresAt: true, user: { select: { role: true, isActive: true } } },
  });
  return record?.user.isActive && record.expiresAt > new Date() ? record.user : null;
}

/**
 * Read the request's session. `cache()` makes this a per-request memo, so the
 * many components/actions that need the current user share ONE DB round-trip.
 *
 * Security invariants:
 *  - The cookie token is only ever compared as a sha256 hash.
 *  - `role` / `isActive` are read from the User row NOW — a promotion or
 *    deactivation takes effect on the very next request, never "next login".
 *  - Sliding expiry (capped by SESSION_ABSOLUTE_MAX_DAYS) is refreshed here.
 */
export const getSession = cache(async (): Promise<SessionContext | null> => {
  const token = await readSessionCookie();
  if (!token) return null;

  const tokenHash = await sha256Hex(token);
  const record = await prisma.session.findUnique({
    where: { tokenHash },
    include: { user: { select: sessionUserSelect } },
  });

  // Reads also run in Server Components, where the cookie store is read-only.
  if (!record?.user.isActive || record.expiresAt.getTime() <= Date.now()) return null;

  await touchIfNeeded(record);
  return toContext(record.user, record);
});

/** Log out the current request's session (single-device logout). */
export async function revokeCurrentSession(): Promise<void> {
  const token = await readSessionCookie();
  if (!token) return;
  const tokenHash = await sha256Hex(token);
  await prisma.session.deleteMany({ where: { tokenHash } });
  await clearSessionCookie();
}

/** Log the user out everywhere else (profile page: "deactivate other sessions"). */
export async function revokeOtherSessions(userId: string, keepTokenHash?: string): Promise<void> {
  // Only touch the cookie store when the caller didn't hand us a hash — the
  // admin "revoke all sessions" tool has no request cookie of its own.
  if (keepTokenHash === undefined) {
    const token = await readSessionCookie();
    keepTokenHash = token ? await sha256Hex(token) : undefined;
  }

  await prisma.session.deleteMany({
    where: { userId, ...(keepTokenHash ? { NOT: { tokenHash: keepTokenHash } } : {}) },
  });
}

/** Drop expired sessions (housekeeping; cheap enough to run on session reads). */
export async function purgeExpiredSessions(): Promise<number> {
  const { count } = await prisma.session.deleteMany({
    where: { expiresAt: { lt: new Date() } },
  });
  return count;
}

async function touchIfNeeded(record: Session): Promise<void> {
  const now = Date.now();
  const lastUsed = record.lastUsedAt.getTime();
  if (now - lastUsed < TOUCH_INTERVAL_MS) return;

  // Slide the expiry, but never past the absolute re-login cap.
  const absoluteDeadline = record.createdAt.getTime() + dayMs(env.SESSION_ABSOLUTE_MAX_DAYS);
  const slid = Math.min(now + dayMs(env.SESSION_MAX_AGE_DAYS), absoluteDeadline);
  const expiresAt = new Date(Math.max(slid, record.expiresAt.getTime()));

  await prisma.session.updateMany({
    where: { id: record.id },
    data: { lastUsedAt: new Date(now), expiresAt },
  });
  // `lastActivityAt` feeds the "active users" KPI.
  await prisma.user.update({
    where: { id: record.userId },
    data: { lastActivityAt: new Date(now) },
  });
}

function toContext(user: SessionUser, session: Session): SessionContext {
  return {
    user: {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      avatarUrl: user.avatarUrl,
      role: user.role as Role,
      isActive: user.isActive,
    },
    session: {
      id: session.id,
      expiresAt: session.expiresAt,
      createdAt: session.createdAt,
    },
  };
}
