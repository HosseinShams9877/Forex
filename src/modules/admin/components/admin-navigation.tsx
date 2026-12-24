"use client";

import { useTranslator } from "@/core/i18n/client";
import { Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/core/lib/cn";

const editorial = [
  { label: "Analysis", href: "/admin/content/analysis" },
  { label: "Blog", href: "/admin/content/blog" },
  { label: "Trades", href: "/admin/content/trades" },
  { label: "Sections", href: "/admin/content/sections" },
  { label: "Comments", href: "/admin/comments" },
];
const management = [
  { label: "Courses", href: "/admin/courses" },
  { label: "Daily news", href: "/admin/content/news" },
  { label: "Orders", href: "/admin/orders" },
  { label: "Users", href: "/admin/users" },
  { label: "Editorial team", href: "/admin/admins" },
];

export function AdminNavigation({ administrator }: { administrator: boolean }) {
  const t = useTranslator();
  const pathname = usePathname();
  const items = [{ label: "Overview", href: "/admin" }, ...editorial, ...(administrator ? management : [])];
  return (
    <nav aria-label={t("Administration")} className="space-y-3">
      <Link href="/admin/content/analysis/new" className="group flex items-center justify-center gap-2 rounded-xl bg-foreground px-3 py-2.5 text-sm font-medium text-background shadow-sm transition hover:opacity-90 active:scale-[0.98]">
        <Plus className="size-4 transition group-hover:rotate-90" aria-hidden />{t("New analysis")}
      </Link>
      <ul className="flex flex-wrap gap-1 rounded-2xl border border-border bg-surface-muted p-1.5 md:flex-col">
        {items.map(({ href, label }) => {
          const active = pathname === href || (href !== "/admin" && pathname.startsWith(`${href}/`));
          return (
            <li key={href}>
              <Link href={href} aria-current={active ? "page" : undefined} className={cn(
                "block rounded-xl border border-transparent px-3 py-2 text-sm font-medium hover:bg-surface",
                active ? "border-border bg-surface text-primary shadow-sm" : "text-muted hover:text-foreground",
              )}>{t(label)}</Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
