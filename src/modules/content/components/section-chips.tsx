import { getTranslator } from "@/core/i18n/server";
import Link from "next/link";

import { cn } from "@/core/lib/cn";
import { segmentForType } from "../lib/type-route-map";
import type { SectionVM } from "../types/domain";

/**
 * Section filter chips above a content listing. Pure navigation: the active
 * section is a plain link (no JS), and the chip set includes an implicit
 * "All" entry (`null` = no filter).
 */

export interface SectionChipsProps {
  type: SectionVM["type"];
  sections: SectionVM[];
  activeSlug: string | null;
  className?: string;
}

export async function SectionChips({ type, sections, activeSlug, className }: SectionChipsProps) {
  const t = await getTranslator();
  if (sections.length === 0) return null;
  const basePath = `/${segmentForType(type)}`;

  return (
    <nav aria-label={t("Filter by section")} className={cn("flex flex-wrap gap-2", className)}>
      <Chip href={basePath} active={activeSlug === null}>{t("All")}</Chip>
      {sections.map((section) => (
        <Chip
          key={section.id}
          href={`${basePath}/${section.slug}`}
          active={activeSlug === section.slug}
        >
          {section.name}
          <span className="ms-1 text-xs text-subtle">{section.postCount}</span>
        </Chip>
      ))}
    </nav>
  );
}

function Chip({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "inline-flex items-center rounded-full border px-3 py-1 text-sm transition-colors",
        active
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-surface text-muted hover:border-border-strong hover:text-foreground",
      )}
    >
      {children}
    </Link>
  );
}
