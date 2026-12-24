"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";

import {
  AuthorizationError,
  getSession,
  hashPassword,
  issueSession,
  revokeCurrentSession,
  verifyPassword,
} from "@/core/auth";
import { prisma } from "@/core/db/prisma";
import { consumeRateLimit } from "@/core/lib/rate-limit";
import { fail, zodErrorSummary, zodFieldErrors, type ActionResult } from "@/core/lib/result";
import { loginSchema, registerSchema } from "../lib/schemas";
import { safeNextPath } from "../lib/next-path";
import type { SessionContext } from "@/core/auth/session";
import { clearLoginFailures, isLoginLocked, loginThrottleKey, recordLoginFailure } from "./login-throttle";

/**
 * Server actions are the only entry point into this module from the app layer.
 * Every action below validates input with Zod, checks auth where the operation
 * requires it, and returns an ActionResult (never throwing into the form —
 * except `redirect()`, which Next turns into a navigation).
 */

export type AuthFormState = ActionResult<void>;

const IP_LOGIN_LIMIT = { max: 30, windowMs: 10 * 60 * 1000 };
const INVALID_CREDENTIALS = "Invalid email or password.";

/**
 * Verifying a dummy password for unknown emails keeps login response times
 * uniform (argon2's runtime is data-independent, but doing nothing for missing
 * accounts is still observable). This hash matches nothing.
 */
const DUMMY_HASH =
  "$argon2id$v=19$m=19456,t=2,p=1$UcH+nBX2IJHlczKHTQ7VsQ$5AiCbI/PDFZFNdpKe+TX1GFW6RYEif6t4CttRWD/Q5k";

const SESSION_USER_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  role: true,
  isActive: true,
} as const;

export async function registerAction(
  _prev: AuthFormState | undefined,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = registerSchema.safeParse({
    firstName: formData.get("firstName"),
    lastName: formData.get("lastName"),
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    const fieldErrors = zodFieldErrors(parsed.error);
    return fail(zodErrorSummary(fieldErrors), fieldErrors);
  }

  const { firstName, lastName, email, password } = parsed.data;

  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) {
    return fail("An account with this email already exists.", {
      email: ["Try logging in instead."],
    });
  }

  const passwordHash = await hashPassword(password);
  const user = await prisma.user.create({
    data: { firstName, lastName, email, passwordHash, role: "USER" },
    select: SESSION_USER_SELECT,
  });

  await issueSession(user);
  redirect(safeNextPath(formData.get("next")) ?? "/dashboard");
}

export async function loginAction(
  _prev: AuthFormState | undefined,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    const fieldErrors = zodFieldErrors(parsed.error);
    return fail(zodErrorSummary(fieldErrors), fieldErrors);
  }

  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!consumeRateLimit(`login:ip:${ip}`, IP_LOGIN_LIMIT).allowed) return fail(INVALID_CREDENTIALS);
  const throttleKey = await loginThrottleKey(parsed.data.email);
  if (await isLoginLocked(throttleKey)) return fail(INVALID_CREDENTIALS);

  const user = await prisma.user.findUnique({
    where: { email: parsed.data.email },
    select: { ...SESSION_USER_SELECT, passwordHash: true },
  });

  // Always run an argon2 verify so response times do not reveal which emails
  // are registered (DUMMY_HASH matches nothing).
  const passwordValid = await verifyPassword(user?.passwordHash ?? DUMMY_HASH, parsed.data.password);

  if (!user || !user.isActive || !passwordValid) {
    await recordLoginFailure(throttleKey);
    return fail(INVALID_CREDENTIALS);
  }

  if (await isLoginLocked(throttleKey)) return fail(INVALID_CREDENTIALS);
  try {
    await issueSession(user);
  } catch (error) {
    if (error instanceof AuthorizationError) return fail(INVALID_CREDENTIALS);
    throw error;
  }
  await clearLoginFailures(throttleKey);
  redirect(safeNextPath(formData.get("next")) ?? (user.role === "ANALYST" ? "/analyst" : "/dashboard"));
}

export async function logoutAction(): Promise<ActionResult<void>> {
  await revokeCurrentSession();
  redirect("/login");
}

/** Throws unless a session exists — for pages/actions that need auth only. */
export async function requireSession(): Promise<SessionContext> {
  const session = await getSession();
  if (!session) throw new AuthorizationError("You must be signed in to do that.", 401);
  return session;
}

/** Throws unless the current user is an ADMIN. */
export async function requireAdmin(): Promise<SessionContext> {
  const session = await requireSession();
  if (session.user.role !== "ADMIN") {
    throw new AuthorizationError("Administrator access required.", 403);
  }
  return session;
}
