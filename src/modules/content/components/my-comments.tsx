import { getTranslator } from "@/core/i18n/server";
import { localized } from "@/core/i18n/content";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowUpRight, MessageSquare } from "lucide-react";
import { getSession } from "@/core/auth";
import { adminPageSchema, type AdminSearchParams } from "@/core/lib/admin-search";
import { formatDate } from "@/core/lib/datetime";
import { ButtonLink, EmptyState, Pagination } from "@/core/ui";
import { segmentForType } from "../lib/type-route-map";
import { listMyComments } from "../server/my-comments";

export async function MyComments({ search }: { search: AdminSearchParams }) {
  const t = await getTranslator();
  const session = await getSession();
  if (!session) redirect("/login?next=/dashboard/comments");
  const page = adminPageSchema.parse(search.page);
  const { rows, totalPages } = await listMyComments(session.user.id, page);
  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("My comments")}</h1>
      {rows.length === 0 ? (
        <EmptyState icon={MessageSquare} className="rounded-2xl" title={t("No comments on this page.")}
          action={<ButtonLink href="/analysis" variant="outline" size="sm">{t("Browse analyses")}</ButtonLink>} />
      ) : (
        <ol className="space-y-3">
          {rows.map((row) => {
            const title = localized(t.locale, row.post.title, row.post.titleFa);
            const href = `/${segmentForType(row.post.type)}/${row.post.section.slug}/${row.post.slug}`;
            return (
              <li key={row.id} className="flex gap-3 rounded-2xl border border-border bg-surface p-4 shadow-sm sm:gap-4 sm:p-5">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                  <MessageSquare aria-hidden="true" className="size-4" />
                </span>
                <article className="min-w-0 flex-1 space-y-3">
                  <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <h2 className="min-w-0 text-sm font-semibold [overflow-wrap:anywhere]">
                      {row.post.status === "PUBLISHED" ? (
                        <Link className="inline-flex items-center gap-1.5 text-link underline-offset-4 hover:underline" href={href}>
                          {title}<ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0 rtl:-scale-x-100" />
                        </Link>
                      ) : title}
                    </h2>
                    <time className="text-xs text-subtle" dateTime={row.createdAt.toISOString()}>{formatDate(row.createdAt, t.intl)}</time>
                  </header>
                  <p dir="auto" className="whitespace-pre-wrap rounded-xl bg-surface-muted px-3.5 py-3 text-sm leading-relaxed [overflow-wrap:anywhere]">{row.body}</p>
                </article>
              </li>
            );
          })}
        </ol>
      )}
      <Pagination basePath="/dashboard/comments" page={page} totalPages={totalPages} />
    </section>
  );
}
