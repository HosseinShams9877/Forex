import { getTranslator } from "@/core/i18n/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ArrowUpRight, FileText, Newspaper, Plus } from "lucide-react";
import { fullName, requireWorkspaceAccess } from "@/core/auth";
import { localized } from "@/core/i18n/content";
import { databaseUploadLimit } from "@/modules/storage";
import { ContentType, PostStatus } from "@/core/db/generated/enums";
import { adminPageSchema, adminSearchSchema, type AdminSearchParams } from "@/core/lib/admin-search";
import { formatDate } from "@/core/lib/datetime";
import { Badge, Button, ButtonLink, EmptyState, Input, ManagementForm, Pagination, Select, Textarea } from "@/core/ui";
import { AdminTable } from "@/core/ui/admin-table";
import { PostStudio } from "./post-studio";
import { editorialStatuses } from "../lib/editorial-access";
import { MarkdownRenderer } from "./markdown-renderer";
import { segmentForType, typeForSegment } from "../lib/type-route-map";
import { getEditorialPost, listEditorialPosts, listEditorialSections, listModerationComments } from "../server/admin-queries";
import { moderateComment, removeEditorialPost, removeEditorialSection, saveEditorialPost, saveEditorialSection } from "../server/admin-actions";

const typeLabels = { ANALYSIS: "Analysis", BLOG: "Blog", TRADE: "Trades", NEWS: "Daily news" };

function getType(segment: string) {
  const type = typeForSegment(segment);
  if (!type) notFound();
  return type;
}

export async function AdminPostList({ segment, search, own = false }: { segment: string; search: AdminSearchParams; own?: boolean }) {
  const t = await getTranslator();
  const type = getType(segment);
  const basePath = `${own ? "/analyst" : "/admin/content"}/${segmentForType(type)}`;
  const page = adminPageSchema.parse(search.page);
  const status = z.enum(PostStatus).safeParse(search.status).data;
  const { rows, totalPages } = await listEditorialPosts(type, page, status, own);
  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-gradient-to-b from-surface-muted to-surface p-4 sm:p-6">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
            {type === "NEWS" ? <Newspaper className="size-5" aria-hidden /> : <FileText className="size-5" aria-hidden />}
          </span>
          <h1 className="text-2xl font-bold tracking-tight">{t(typeLabels[type])}</h1>
        </div>
        <ButtonLink href={`${basePath}/new`}><Plus className="size-4" aria-hidden />{t(type === "NEWS" ? "New news item" : "New post")}</ButtonLink>
      </header>
      <form className="flex flex-wrap items-end gap-3" method="get">
        <div className="text-sm"><label htmlFor="post-filter-status">{t("Status")}</label>
          <Select id="post-filter-status" name="status" defaultValue={status ?? ""}>
            <option value="">{t("All statuses")}</option><option value="DRAFT">{t("Draft")}</option>
            {type === "NEWS" && <option value="IN_REVIEW">{t("In review")}</option>}
            <option value="PUBLISHED">{t("Published")}</option>
          </Select>
        </div>
        <Button type="submit" variant="outline">{t("Filter")}</Button>
        {type === "NEWS" && <ButtonLink href={`${basePath}?status=IN_REVIEW`} variant="outline">{t("Review queue")}</ButtonLink>}
      </form>
      {rows.length === 0 ? <EmptyState icon={FileText} title={t("No posts match these filters.")} /> : (
        <ul className="divide-y divide-border rounded-2xl border border-border bg-surface">
          {rows.map((post) => (
            <li key={post.id}>
              <Link href={`${basePath}/${post.id}/edit`} className="flex flex-wrap items-center justify-between gap-3 rounded-xl p-4 hover:bg-surface-muted">
                <div className="min-w-0 flex-1 basis-44">
                  <p className="font-semibold [overflow-wrap:anywhere]">{localized(t.locale, post.title, post.titleFa)}</p>
                  <p className="mt-1 text-xs text-subtle">{post.section.name}{!own && ` · ${fullName(post.author)}`} · {formatDate(post.updatedAt, t.intl)}</p>
                </div>
                <div className="flex items-center gap-3">
                  <Badge tone={post.status === "PUBLISHED" ? "success" : post.status === "IN_REVIEW" ? "warning" : "neutral"}>
                    {t(post.status === "PUBLISHED" ? "Published" : post.status === "IN_REVIEW" ? "In review" : "Draft")}
                  </Badge>
                  <ArrowUpRight className="size-4 text-subtle rtl:-scale-x-100" aria-hidden />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pagination basePath={basePath} params={{ status }} page={page} totalPages={totalPages} />
    </section>
  );
}

export async function AdminPostEditor({ segment, id, own = false }: { segment: string; id?: string; own?: boolean }) {
  const t = await getTranslator();
  const type = getType(segment);
  const path = `${own ? "/analyst" : "/admin/content"}/${segmentForType(type)}`;
  const user = await requireWorkspaceAccess(own ? "content.author" : "content.publish");
  const [sections, post] = await Promise.all([listEditorialSections(type, own), id ? getEditorialPost(type, id, own) : null]);
  if (id && !post) notFound();
  const statuses = editorialStatuses(user.role, type, post?.status);
  if (!statuses.length && post) {
    return <article className="space-y-4 rounded-2xl border border-border bg-surface p-5">
      <Link href={path} className="text-sm text-link hover:underline">{t("Daily news")}</Link>
      <h1 className="text-2xl font-semibold">{localized(t.locale, post.title, post.titleFa)}</h1>
      <p>{t("Published news is managed by the administrator.")}</p>
      <MarkdownRenderer content={localized(t.locale, post.content, post.contentFa)} />
      <ButtonLink href={`/news/${post.section.slug}/${post.slug}`} variant="outline">{t("View published post")}</ButtonLink>
    </article>;
  }
  if (sections.length === 0) {
    return (
      <section className="mx-auto max-w-md space-y-4 rounded-2xl border border-dashed border-border-strong p-10 text-center">
        <h1 className="text-xl font-semibold">{t("New post")}</h1>
        {own ? <p className="text-sm text-muted">{t("Ask an administrator to create a section for this content.")}</p> :
          <p className="text-sm text-muted">{t("Create a")}{" "}<Link className="text-link underline" href={`/admin/content/sections?type=${type}`}>{t("section")}</Link>{" "}{t("before adding a post.")}</p>}
      </section>
    );
  }
  return (
    <PostStudio
      action={saveEditorialPost.bind(null, type, post?.id ?? null, own)}
      statuses={statuses}
      news={type === "NEWS"}
      databaseMedia={Number.isFinite(databaseUploadLimit())}
      backHref={path}
      typeLabel={t(typeLabels[type])}
      sections={sections.map(({ id, name }) => ({ id, name }))}
      post={post && {
        id: post.id, title: post.title, titleFa: post.titleFa, excerpt: post.excerpt, excerptFa: post.excerptFa,
        content: post.content, contentFa: post.contentFa, coverImage: post.coverImage, videoUrl: post.videoUrl,
        status: post.status, sectionId: post.sectionId, sectionName: post.section.name, updatedAt: post.updatedAt.toISOString(),
        publicHref: `/${segment}/${post.section.slug}/${post.slug}`,
      }}
      key={`${post?.id ?? "new"}:${post?.status ?? "DRAFT"}`}
    >
      {post?.status === "DRAFT" && (
        <details className="group rounded-2xl border border-border bg-surface p-4 text-sm">
          <summary className="cursor-pointer list-none text-xs font-semibold uppercase tracking-[0.12em] text-subtle">{t("Danger zone")}</summary>
          <div className="mt-3">
            <ManagementForm action={removeEditorialPost.bind(null, type, own)} label={t("Delete draft permanently")} danger compact>
              <input type="hidden" name="postId" value={post.id} />
            </ManagementForm>
          </div>
        </details>
      )}
    </PostStudio>
  );
}

export async function AdminSections({ search }: { search: AdminSearchParams }) {
  const t = await getTranslator();
  const user = await requireWorkspaceAccess("content.publish");
  const types = Object.values(ContentType).filter((type) => type !== "NEWS" || user.role === "ADMIN");
  const requested = z.enum(ContentType).catch("ANALYSIS").parse(search.type);
  const type = types.includes(requested) ? requested : "ANALYSIS";
  const sections = await listEditorialSections(type);
  return (
    <section className="space-y-5">
      <h1 className="text-2xl font-bold">{t("Sections")}</h1>
      <nav aria-label={t("Content type")} className="flex flex-wrap gap-2">
        {types.map((choice) => (
          <ButtonLink key={choice} variant={choice === type ? "primary" : "outline"} href={`?type=${choice}`} aria-current={choice === type ? "page" : undefined}>
            {t(typeLabels[choice])}
          </ButtonLink>
        ))}
      </nav>
      <div className="grid gap-4 lg:grid-cols-2">
        <article className="space-y-3 rounded-lg border border-border bg-surface p-4">
          <h2 className="font-semibold">{t("Create section")}</h2>
          <ManagementForm action={saveEditorialSection.bind(null, true)} label={t("Create section")}>
            <input type="hidden" name="type" value={type} />
            <SectionFields />
          </ManagementForm>
        </article>
        {sections.map((section) => (
          <article key={section.id} className="space-y-3 rounded-lg border border-border bg-surface p-4">
            <header><h2 className="font-semibold">{section.name}</h2><p className="text-xs text-subtle">{section.slug} · {section._count.posts}{" "}{t("posts")}</p></header>
            <ManagementForm action={saveEditorialSection.bind(null, false)} label={t("Save section")} compact>
              <input type="hidden" name="sectionId" value={section.id} />
              <SectionFields section={section} />
            </ManagementForm>
            {section._count.posts === 0 && !(type === "NEWS" && section.slug === "daily") && (
              <ManagementForm action={removeEditorialSection} label={t("Delete empty section")} danger compact>
                <input type="hidden" name="sectionId" value={section.id} />
              </ManagementForm>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
async function SectionFields({ section }: { section?: {
  name: string; nameFa: string | null; description: string | null; descriptionFa: string | null; sortOrder: number;
} }) {
  const t = await getTranslator();
  return (
    <>
      <label className="w-full text-sm">{t("Name")}<Input required name="name" maxLength={60} defaultValue={section?.name} /></label>
      <label className="w-full text-sm">{t("Description")}<Textarea name="description" rows={2} maxLength={300} defaultValue={section?.description ?? ""} /></label>
      <label className="w-full text-sm">{t("Persian name")}<Input dir="rtl" name="nameFa" maxLength={60} defaultValue={section?.nameFa ?? ""} /></label>
      <label className="w-full text-sm">{t("Persian description")}<Textarea dir="rtl" name="descriptionFa" rows={2} maxLength={300} defaultValue={section?.descriptionFa ?? ""} /></label>
      <label className="text-sm">{t("Display order")}<Input name="sortOrder" type="number" min={0} max={10000} defaultValue={section?.sortOrder ?? 0} /></label>
    </>
  );
}

export async function AdminComments({ search }: { search: AdminSearchParams }) {
  const t = await getTranslator();
  const page = adminPageSchema.parse(search.page);
  const q = adminSearchSchema.parse(search.q);
  const { rows, totalPages } = await listModerationComments(page, q);
  return (
    <section className="space-y-5">
      <h1 className="text-2xl font-bold">{t("Comment moderation")}</h1>
      <form className="flex flex-wrap items-end gap-3" method="get">
        <label className="text-sm">{t("Comment or post title")}<Input name="q" defaultValue={q} maxLength={150} /></label>
        <Button type="submit" variant="outline">{t("Search")}</Button>
      </form>
      <AdminTable headers={["Comment", "Author", "Post", "Date", "Moderation"]} rows={rows.map((comment) => ({
        id: comment.id, cells: [
          <p key="body" className="min-w-48 max-w-md whitespace-pre-wrap break-words">{comment.body}</p>,
          `${comment.author.firstName} ${comment.author.lastName}`,
          <Link key="post" className="text-link hover:underline" href={`/admin/content/${segmentForType(comment.post.type)}/${comment.post.id}/edit`}>{comment.post.title}</Link>,
          formatDate(comment.createdAt, t.intl),
          <ManagementForm key="delete" action={moderateComment} label={comment._count.replies ? t("Delete thread") : t("Delete comment")} danger compact>
            <input type="hidden" name="commentId" value={comment.id} />
          </ManagementForm>,
        ],
      }))} empty={t("No comments match this search.")} />
      <Pagination basePath="/admin/comments" params={{ q }} page={page} totalPages={totalPages} />
    </section>
  );
}
