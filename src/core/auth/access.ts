import { notFound, redirect } from "next/navigation";

import { can, type Permission } from "./permissions";
import { getSession } from "./session";

export async function requireWorkspaceAccess(permission: Permission) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!can(session.user, permission)) notFound();
  return session.user;
}
