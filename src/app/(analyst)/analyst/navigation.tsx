"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChartNoAxesCombined, Newspaper } from "lucide-react";
import { useTranslator } from "@/core/i18n/client";

const tabs = [
  { href: "/analyst/analysis", label: "My analyses", icon: ChartNoAxesCombined },
  { href: "/analyst/news", label: "My news", icon: Newspaper },
] as const;

export function AnalystNavigation() {
  const t = useTranslator();
  const path = usePathname();
  return (
    <nav aria-label={t("Analyst workspace")} className="inline-flex flex-wrap gap-1 rounded-xl border border-border bg-surface-muted p-1">
      {tabs.map(({ href, label, icon: Icon }) => (
        <Link key={href} href={href} aria-current={path === href || path.startsWith(href + "/") ? "page" : undefined}
          className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-muted hover:text-foreground aria-[current=page]:bg-surface aria-[current=page]:text-primary aria-[current=page]:shadow-sm">
          <Icon className="size-4" aria-hidden />{t(label)}
        </Link>
      ))}
    </nav>
  );
}
