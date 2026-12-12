import { getTranslator } from "@/core/i18n/server";
import { LanguageSwitch } from "@/core/i18n/language-switch";
import Link from "next/link";
import { isAdmin, requireWorkspaceAccess, fullName } from "@/core/auth";
import { ThemeSwitcher } from "@/core/ui";
import { LogoutButton } from "@/modules/auth";
import { AdminNavigation } from "./admin-navigation";

export async function AdminShell({ children }: { children: React.ReactNode }) {
  const t = await getTranslator();
  const user = await requireWorkspaceAccess("content.publish");
  return (
    <div className="min-h-screen bg-background">
      <a href="#admin-main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2">{t("Skip to main content")}</a>
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-[var(--container-page)] flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link href="/admin" className="font-semibold tracking-tight">{t("Forex Administration")}</Link>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm text-subtle">{fullName(user)}</span>
            <Link href="/" className="text-sm text-link hover:underline">{t("View site")}</Link>
            <ThemeSwitcher />
            <LanguageSwitch />
            <LogoutButton />
          </div>
        </div>
      </header>
      <div className="mx-auto grid max-w-[var(--container-page)] gap-5 px-4 py-5 md:grid-cols-[12rem_minmax(0,1fr)] md:gap-8 md:py-8">
        <AdminNavigation administrator={isAdmin(user)} />
        <main id="admin-main" className="min-w-0" tabIndex={-1}>{children}</main>
      </div>
    </div>
  );
}
