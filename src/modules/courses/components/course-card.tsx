import { getTranslator } from "@/core/i18n/server";
import Link from "next/link";
import { FileArchive, Check } from "lucide-react";

import { Badge } from "@/core/ui/badge";
import { formatMoney } from "@/core/lib/money";
import type { CourseListItemVM } from "../types/domain";

/**
 * One course card — used by the public listing and the homepage strip, so it
 * takes the list VM and renders nothing it was not given. All colors are
 * token-based (the `bg-primary` family comes from globals.css variables).
 */

export interface CourseCardProps {
  course: CourseListItemVM;
  heading?: "h2" | "h3";
}

export async function CourseCard({ course, heading: Heading = "h3" }: CourseCardProps) {
  const t = await getTranslator();
  return (
    <article className="group relative flex flex-col gap-3 rounded-lg border border-border bg-surface p-5 shadow-sm transition-colors hover:border-border-strong">
      {course.coverImage ? (
        // Plain <img>: course covers are admin-uploaded storage with no
        // known aspect ratio; next/image sizing is a deliberate non-goal
        // until the upload pipeline can serve derived sizes.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={course.coverImage}
          alt=""
          loading="lazy"
          className="h-32 w-full rounded-md border border-border object-cover"
        />
      ) : (
        <div
          aria-hidden="true"
          className="flex h-32 w-full items-center justify-center rounded-md border border-dashed border-border-strong text-subtle"
        >
          <FileArchive className="size-8" aria-hidden="true" />
        </div>
      )}

      <Heading className="text-base font-semibold leading-snug">
        <Link
          href={`/courses/${course.slug}`}
          className="text-foreground after:absolute after:inset-0 group-hover:text-primary"
        >
          {course.title}
        </Link>
      </Heading>

      <ul className="flex flex-col gap-1.5 text-sm text-muted">
        {course.includeItems.slice(0, 4).map((item) => (
          <li key={item} className="flex items-center gap-2">
            <Check className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
            <span className="truncate">{item}</span>
          </li>
        ))}
      </ul>

      <div className="mt-auto flex items-center justify-between gap-3 border-t border-border pt-3 text-sm">
        <Badge tone="outline">{course.fileCount}{" "}{t("files")}</Badge>
        <span className="font-semibold text-foreground">
          {formatMoney({ amount: course.priceCents, currency: course.currency }, t.intl)}
        </span>
      </div>
    </article>
  );
}
