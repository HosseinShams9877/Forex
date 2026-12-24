import { getTranslator } from "@/core/i18n/server";
import Link from "next/link";

import { SiteHeader } from "./header";

const NAV_LINKS = [
  { href: "/analysis", label: "Analysis" },
  { href: "/news", label: "Daily news" },
  { href: "/trades", label: "Trades" },
  { href: "/blog", label: "Blog" },
  { href: "/courses", label: "Courses" },
] as const;

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslator();
  return (
    <>
      <a href="#site-main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2">{t("Skip to main content")}</a>
      <SiteHeader>
        {NAV_LINKS.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className="whitespace-nowrap rounded-md px-1 py-2 text-xs font-medium sm:px-3 sm:text-sm text-muted transition-colors hover:bg-surface-muted hover:text-foreground"
          >
            {t(link.label)}
          </Link>
        ))}
      </SiteHeader>

      <main id="site-main" tabIndex={-1} className="flex-1 scroll-mt-28">{children}</main>

      <footer className="border-t border-border py-8">
        <div className="flex w-full flex-col items-center gap-2 px-4 text-sm text-subtle">
          <p>{t("Forex Platform — market analysis, trade ideas, and trader education.")}</p>
          <Link href="/about" className="text-link hover:underline">{t("About")}</Link>
          <p>
            &copy; {new Date().getUTCFullYear()} {t("Forex Platform. All rights reserved.")}
          </p>
        </div>
      </footer>
    </>
  );
}
