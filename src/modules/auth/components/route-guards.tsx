import { redirect } from "next/navigation";

import { getSession } from "@/core/auth";

/** For guest-only routes (login, register): bounce signed-in users out. */
export async function GuestOnly({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (session) redirect("/dashboard");
  return <>{children}</>;
}

/**
 * For protected routes. `redirectTo` should carry the original path so the
 * login page can send the user back (e.g. "/login?from=/dashboard").
 */
export async function AuthRequired({
  children,
  redirectTo,
}: {
  children: React.ReactNode;
  redirectTo: string;
}) {
  const session = await getSession();
  if (!session) redirect(redirectTo);
  return <>{children}</>;
}

/** For admin-only routes: auth + role in one check. */
export async function AdminOnly({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session || session.user.role !== "ADMIN") redirect("/dashboard");
  return <>{children}</>;
}
