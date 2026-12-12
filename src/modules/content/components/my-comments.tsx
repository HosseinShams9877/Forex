import { getTranslator } from "@/core/i18n/server";
import { localized } from "@/core/i18n/content";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/core/auth";
import { adminPageSchema, type AdminSearchParams } from "@/core/lib/admin-search";
import { formatDate } from "@/core/lib/datetime";
import { Pagination } from "@/core/ui";
import { segmentForType } from "../lib/type-route-map";
import { listMyComments } from "../server/my-comments";

export async function MyComments({ search }: { search: AdminSearchParams }) {
  const t = await getTranslator();
  const session = await getSession();
  if (!session) redirect("/login?next=/dashboard/comments");
  const page = adminPageSchema.parse(search.page);
  const { rows, totalPages } = await listMyComments(session.user.id, page);
  return (
    <section className="space-y-5">
      <h1 className="text-2xl font-bold">{t("My comments")}</h1>
      {rows.length === 0 && <p className="text-sm text-subtle">{t("No comments on this page.")}{" "}<Link href="/analysis" className="text-link underline">{t("Browse analyses")}</Link></p>}
      {rows.map((row) => (
        <article key={row.id} className="space-y-2 rounded-lg border border-border bg-surface p-4">
          <h2 className="font-semibold">
            {row.post.status === "PUBLISHED" ? (
              <Link className="text-link hover:underline" href={`/${segmentForType(row.post.type)}/${row.post.section.slug}/${row.post.slug}`}>{localized(t.locale, row.post.title, row.post.titleFa)}</Link>
            ) : localized(t.locale, row.post.title, row.post.titleFa)}
          </h2>
          <p className="text-xs text-subtle">{formatDate(row.createdAt, t.intl)}</p>
          <p dir="auto" className="whitespace-pre-wrap break-words text-sm">{row.body}</p>
        </article>
      ))}
      <Pagination basePath="/dashboard/comments" page={page} totalPages={totalPages} />
    </section>
  );
}
