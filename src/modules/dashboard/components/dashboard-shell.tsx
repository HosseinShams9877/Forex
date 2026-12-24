import Link from "next/link";
import { ArrowUpRight, LayoutDashboard } from "lucide-react";
import { getTranslator } from "@/core/i18n/server";
import { LanguageSwitch } from "@/core/i18n/language-switch";
import { getSession, isEditor } from "@/core/auth";
import { ThemeSwitcher } from "@/core/ui";
import { LogoutButton } from "@/modules/auth";
import { DashboardNavigation } from "./dashboard-navigation";

export async function DashboardShell({ children }: { children: React.ReactNode }) {
  const t = await getTranslator();
  const session = await getSession();
  if (!session) return null;

  return (
    <div className="space-y-8">
      <a href="#dashboard-content" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:rounded-md focus:bg-surface focus:p-2">{t("Skip to main content")}</a>
      <header className="space-y-4 border-b border-border pb-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 font-semibold text-foreground">
            <span className="grid size-9 place-items-center rounded-xl bg-primary/10 text-primary"><LayoutDashboard className="size-4" aria-hidden="true" /></span>
            {t("Student dashboard")}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isEditor(session.user) && <Link href="/admin" className="rounded-lg px-2.5 py-2 text-sm font-medium text-link hover:bg-surface-muted">{t("Administration")}</Link>}
            {session.user.role === "ANALYST" && <Link href="/analyst" className="rounded-lg px-2.5 py-2 text-sm font-medium text-link hover:bg-surface-muted">{t("Analyst workspace")}</Link>}
            <Link href="/" className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-medium text-link hover:bg-surface-muted">
              {t("View site")}<ArrowUpRight aria-hidden="true" className="size-3.5 rtl:-scale-x-100" />
            </Link>
            <ThemeSwitcher />
            <LanguageSwitch />
            <LogoutButton />
          </div>
        </div>
        <DashboardNavigation />
      </header>
      <main id="dashboard-content" tabIndex={-1}>{children}</main>
    </div>
  );
}
