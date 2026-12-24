import type { Role, User } from "@/core/db/generated/client";

export type { Role };
/** The user shape that travels with a session — never includes `passwordHash`. */
export type SessionUser = Pick<
  User,
  "id" | "email" | "firstName" | "lastName" | "avatarUrl" | "role" | "isActive"
>;

/**
 * Roles are ordered by privilege (`USER < ANALYST < EDITOR_ADMIN < ADMIN`), so a
 * permission check is a comparison against a minimum bar, not a list of roles.
 */
export const PRIVILEGE: Record<Role, number> = {
  USER: 0,
  ANALYST: 1,
  EDITOR_ADMIN: 2,
  ADMIN: 3,
};

/**
 * The platform's permission catalogue. Each permission maps to the minimum
 * privilege required — this single object is the authority for "who can do
 * what", referenced by every guard in the app.
 */
export const PERMISSION_MIN_PRIVILEGE = {
  "comment.write": PRIVILEGE.USER, // any authenticated user
  "download.own": PRIVILEGE.USER, // + enrollment check (payments module)
  "content.author": PRIVILEGE.ANALYST, // ownership and type checked by content services
  "content.publish": PRIVILEGE.EDITOR_ADMIN,
  "content.moderate": PRIVILEGE.EDITOR_ADMIN,
  "course.manage": PRIVILEGE.ADMIN,
  "users.manage": PRIVILEGE.ADMIN,
  "admins.create": PRIVILEGE.ADMIN,
  "orders.refund": PRIVILEGE.ADMIN,
} as const;

export type Permission = keyof typeof PERMISSION_MIN_PRIVILEGE;

/** Full name as displayed publicly on every post and comment. */
export function fullName(user: Pick<User, "firstName" | "lastName">): string {
  return `${user.firstName} ${user.lastName}`.trim();
}

export function can(user: { role: Role } | null, permission: Permission): boolean {
  if (!user) return false;
  return PRIVILEGE[user.role] >= PERMISSION_MIN_PRIVILEGE[permission];
}

/** Role comparison helpers for the admin UI ("is this user an admin?"). */
export function isAdmin(user: { role: Role }): boolean {
  return PRIVILEGE[user.role] >= PRIVILEGE.ADMIN;
}

export function isEditor(user: { role: Role }): boolean {
  return PRIVILEGE[user.role] >= PRIVILEGE.EDITOR_ADMIN;
}

/**
 * Thrown when a mutation/route handler is hit without the required session or
 * permission. Server Actions instead return `fail(...)` values (see core/lib/result);
 * this error class is for route handlers and server components, where throwing
 * is the natural way to produce a 401/403.
 */
export class AuthorizationError extends Error {
  constructor(
    message: string,
    public readonly statusCode: 401 | 403 = 401,
  ) {
    super(message);
    this.name = "AuthorizationError";
  }
}
