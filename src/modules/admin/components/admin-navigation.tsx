"use client";

import { useTranslator } from "@/core/i18n/client";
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
  { label: "Orders", href: "/admin/orders" },
  { label: "Users", href: "/admin/users" },
  { label: "Administrators", href: "/admin/admins" },
];

export function AdminNavigation({ administrator }: { administrator: boolean }) {
  const t = useTranslator();
  const pathname = usePathname();
  const items = [{ label: "Overview", href: "/admin" }, ...editorial, ...(administrator ? management : [])];
  return (
    <nav aria-label={t("Administration")}>
      <ul className="flex flex-wrap gap-1 rounded-lg border border-border bg-surface p-2 md:flex-col">
        {items.map(({ href, label }) => {
          const active = pathname === href || (href !== "/admin" && pathname.startsWith(`${href}/`));
          return (
            <li key={href}>
              <Link href={href} aria-current={active ? "page" : undefined} className={cn(
                "block rounded-md px-3 py-2 text-sm font-medium hover:bg-surface-muted",
                active ? "bg-primary text-primary-foreground hover:bg-primary-hover" : "text-muted",
              )}>{t(label)}</Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
