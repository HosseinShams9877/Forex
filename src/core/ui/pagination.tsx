"use client";

import { useTranslator } from "@/core/i18n/client";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { cn } from "@/core/lib/cn";

export interface PaginationProps {
  basePath: string;
  /** Extra query params to preserve across pagination links. */
  params?: Record<string, string | undefined>;
  page: number;
  totalPages: number;
  className?: string;
}

/**
 * Page-number pagination. `searchParams` values flow in
 * as strings; callers pass the page number explicitly after parsing it.
 */
export function Pagination({ basePath, params, page, totalPages, className }: PaginationProps) {
  const t = useTranslator();
  if (totalPages <= 1) return null;

  const items: Array<{ label: string; href: string; active: boolean; disabled: boolean }> = [];
  for (let p = 1; p <= totalPages; p += 1) {
    items.push({
      label: p.toLocaleString(t.intl),
      href: buildPageHref(basePath, params, p),
      active: p === page,
      disabled: false,
    });
  }

  return (
    <nav
      aria-label={t("Pagination")}
      className={cn("flex items-center justify-center gap-1", className)}
    >
      <PageLink
        href={buildPageHref(basePath, params, Math.max(1, page - 1))}
        disabled={page <= 1}
        aria-label={t("Previous page")}
      >
        <ChevronLeft className="size-4 rtl:rotate-180" aria-hidden="true" />
      </PageLink>
      {items.map((item) => (
        <PageLink
          key={item.label}
          href={item.href}
          active={item.active}
          aria-label={`${t("Page")} ${item.label}`}
        >
          {item.label}
        </PageLink>
      ))}
      <PageLink
        href={buildPageHref(basePath, params, Math.min(totalPages, page + 1))}
        disabled={page >= totalPages}
        aria-label={t("Next page")}
      >
        <ChevronRight className="size-4 rtl:rotate-180" aria-hidden="true" />
      </PageLink>
    </nav>
  );
}

function buildPageHref(
  basePath: string,
  params: Record<string, string | undefined> | undefined,
  page: number,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value !== undefined) search.set(key, value);
  }
  search.set("page", String(page));
  return `${basePath}?${search.toString()}`;
}

function PageLink({
  href,
  active,
  disabled,
  "aria-label": ariaLabel,
  children,
}: {
  href: string;
  active?: boolean;
  disabled?: boolean;
  "aria-label"?: string;
  children: React.ReactNode;
}) {
  const base = cn(
    "inline-flex h-9 min-w-9 items-center justify-center rounded-md border border-border px-2 text-sm transition-colors",
    active
      ? "bg-primary text-primary-foreground"
      : "bg-surface text-foreground hover:bg-surface-muted",
    disabled && "pointer-events-none opacity-40",
  );

  if (disabled) {
    return (
      <span className={base} aria-hidden="true">
        {children}
      </span>
    );
  }

  return (
    <Link href={href} className={base} aria-label={ariaLabel} aria-current={active ? "page" : undefined}>
      {children}
    </Link>
  );
}
