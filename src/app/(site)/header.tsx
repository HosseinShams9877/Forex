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
      <div className="flex items-center gap-2">
        <Link
          href="/dashboard"
          className="rounded-md px-3 py-2 text-sm font-medium text-muted transition-colors hover:bg-surface-muted hover:text-foreground"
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
        className="rounded-md px-3 py-2 text-sm font-medium text-muted transition-colors hover:bg-surface-muted hover:text-foreground"
      >{t("Sign in")}</Link>
      <Link
        href="/register"
        className="inline-flex h-9 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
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
      <div className="mx-auto flex min-h-16 w-full max-w-[var(--container-page)] flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 sm:gap-x-5 sm:px-4">
        <Link href="/" className="flex shrink-0 items-center gap-2 text-foreground">
          <span className="flex size-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <LineChart className="size-5" aria-hidden="true" />
          </span>
          <span className="text-sm font-bold tracking-tight sm:text-base">{t("Forex Platform")}</span>
        </Link>

        <nav aria-label={t("Main")} className="order-last flex w-full flex-wrap gap-1 md:order-none md:w-auto">
          {children}
        </nav>

        <div className="ms-auto flex items-center gap-1 sm:gap-2">
          <ThemeSwitcher />
          <LanguageSwitch />
          <AccountNav />
        </div>
      </div>
    </header>
  );
}
