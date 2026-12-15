"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { GraduationCap, LayoutDashboard, MessageSquare, Receipt, UserRound } from "lucide-react";
import { useTranslator } from "@/core/i18n/client";

const links = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/dashboard/courses", label: "My courses", icon: GraduationCap },
  { href: "/dashboard/orders", label: "My orders", icon: Receipt },
  { href: "/dashboard/comments", label: "My comments", icon: MessageSquare },
  { href: "/dashboard/profile", label: "Profile", icon: UserRound },
] as const;

export function DashboardNavigation() {
  const t = useTranslator();
  const pathname = usePathname();
  return (
    <nav aria-label={t("Student dashboard")} className="rounded-2xl border border-border bg-surface-muted p-1.5 shadow-sm sm:w-fit">
      <ul className="grid grid-cols-3 gap-1 sm:flex sm:flex-wrap">
        {links.map(({ href, label, icon: Icon }) => {
          const current = pathname === href || (href !== "/dashboard" && pathname.startsWith(`${href}/`));
          return (
            <li key={href} className="min-w-0">
              <Link href={href} aria-current={current ? "page" : undefined}
                className="flex h-full min-h-12 flex-col items-center justify-center gap-1 rounded-xl border border-transparent px-1.5 py-2 text-center text-xs font-medium leading-tight text-muted transition-colors hover:bg-surface hover:text-foreground aria-[current=page]:border-border aria-[current=page]:bg-surface aria-[current=page]:text-primary aria-[current=page]:shadow-sm sm:min-h-10 sm:flex-row sm:gap-2 sm:px-4 sm:text-sm">
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                {t(label)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
