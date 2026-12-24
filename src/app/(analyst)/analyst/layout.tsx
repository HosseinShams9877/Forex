import { requireWorkspaceAccess } from "@/core/auth";
import { getTranslator } from "@/core/i18n/server";
import { LanguageSwitch } from "@/core/i18n/language-switch";
import { ThemeSwitcher } from "@/core/ui";
import { LogoutButton } from "@/modules/auth";
import { AnalystNavigation } from "./navigation";
import Link from "next/link";
import { ChartNoAxesCombined } from "lucide-react";

export const metadata = { robots: { index: false, follow: false } };

export default async function AnalystLayout({ children }: { children: React.ReactNode }) {
  await requireWorkspaceAccess("content.author");
  const t = await getTranslator();
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-surface px-4 py-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/analyst" className="inline-flex items-center gap-2.5 font-semibold">
            <span className="grid size-9 place-items-center rounded-xl bg-primary/10 text-primary"><ChartNoAxesCombined className="size-5" aria-hidden /></span>
            {t("Analyst workspace")}
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/" className="rounded-lg px-3 py-2 text-sm text-link hover:bg-surface-muted">{t("View site")}</Link>
            <ThemeSwitcher /><LanguageSwitch /><LogoutButton />
          </div>
        </div>
      </header>
      <div className="space-y-6 px-4 py-5 sm:px-6 md:py-8">
        <AnalystNavigation />
        <main className="min-w-0">{children}</main>
      </div>
    </div>
  );
}
