import { getTranslator } from "@/core/i18n/server";
import { LanguageSwitch } from "@/core/i18n/language-switch";
import Link from "next/link";
import { getSession, isEditor } from "@/core/auth";
import { ThemeSwitcher } from "@/core/ui";
import { LogoutButton } from "@/modules/auth";

const links = [
  { href: "/dashboard", label: "Overview" },
  { href: "/dashboard/courses", label: "My courses" },
  { href: "/dashboard/orders", label: "My orders" },
  { href: "/dashboard/comments", label: "My comments" },
  { href: "/dashboard/profile", label: "Profile" },
] as const;

export async function DashboardShell({ children }: { children: React.ReactNode }) {
  const t = await getTranslator();
  const session = await getSession();
  if (!session) return null;
  return (
    <div className="space-y-6">
      <a href="#dashboard-content" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:rounded-md focus:bg-surface focus:p-2">{t("Skip to main content")}</a>
      <header className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
        <nav aria-label={t("Student dashboard")} className="me-auto flex flex-wrap items-center gap-1">
          {links.map(({ href, label }) => <Link className="rounded-md px-2 py-1.5 text-sm text-link hover:bg-surface-muted" key={href} href={href}>{t(label)}</Link>)}
          {isEditor(session.user) && <Link href="/admin" className="rounded-md px-2 py-1.5 text-sm text-link hover:bg-surface-muted">{t("Administration")}</Link>}
        </nav>
        <Link href="/" className="px-2 text-sm text-link hover:underline">{t("View site")}</Link>
        <ThemeSwitcher />
        <LanguageSwitch />
        <LogoutButton />
      </header>
      <main id="dashboard-content" tabIndex={-1}>{children}</main>
    </div>
  );
}
