import { getTranslator } from "@/core/i18n/server";
import { LanguageSwitch } from "@/core/i18n/language-switch";
import Link from "next/link";
import { LineChart } from "lucide-react";

import { getSession } from "@/core/auth";
import { ThemeSwitcher } from "@/core/ui";
import { LogoutButton } from "@/modules/auth";

async function AccountNav() {
  const t = await getTranslator();
  const session = await getSession();

  if (session) {
    return (
      <div className="flex items-center gap-1 sm:gap-2">
        <Link
          href="/dashboard"
          className="max-w-16 truncate rounded-md px-1.5 py-2 text-xs sm:max-w-none sm:px-3 sm:text-sm font-medium text-muted transition-colors hover:bg-surface-muted hover:text-foreground"
        >
          {session.user.firstName}
        </Link>
        <LogoutButton />
      </div>
    );
  }

  return (
    <>
      <Link
        href="/login"
        className="whitespace-nowrap rounded-md px-1.5 py-2 text-xs font-medium text-muted transition-colors hover:bg-surface-muted hover:text-foreground sm:px-3 sm:text-sm"
      >{t("Sign in")}</Link>
      <Link
        href="/register"
        className="inline-flex h-8 items-center justify-center whitespace-nowrap rounded-md bg-primary px-2 text-xs sm:h-9 sm:px-4 sm:text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
      >{t("Get started")}</Link>
    </>
  );
}

/**
 * Public site header: static chrome (logo, nav, theme switcher) plus the
 * session-aware account area. `children` is the primary navigation.
 */
export async function SiteHeader({ children }: { children: React.ReactNode }) {
  const t = await getTranslator();
  return (
    <header className="sticky top-0 z-header border-b border-border bg-surface/80 backdrop-blur">
      <div className="flex min-h-16 w-full flex-wrap items-center gap-x-1 gap-y-1 px-2 py-2 sm:gap-x-5 sm:px-4">
        <Link href="/" className="flex shrink-0 items-center gap-1 text-foreground sm:gap-2">
          <span className="flex size-7 items-center max-[359px]:hidden sm:size-8 justify-center rounded-md bg-primary text-primary-foreground">
            <LineChart className="size-5" aria-hidden="true" />
          </span>
          <span className="whitespace-nowrap text-xs font-bold tracking-tight sm:text-base">{t("Forex Platform")}</span>
        </Link>

        <nav aria-label={t("Main")} className="order-last flex w-full justify-between md:order-none md:w-auto md:flex-wrap md:justify-start md:gap-1">
          {children}
        </nav>

        <div className="ms-auto flex items-center gap-0.5 sm:gap-2">
          <ThemeSwitcher className="size-7 sm:size-9" />
          <LanguageSwitch />
          <AccountNav />
        </div>
      </div>
    </header>
  );
}
