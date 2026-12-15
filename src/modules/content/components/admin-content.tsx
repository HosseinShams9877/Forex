import { getTranslator } from "@/core/i18n/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ContentType, PostStatus } from "@/core/db/generated/enums";
import { adminPageSchema, adminSearchSchema, type AdminSearchParams } from "@/core/lib/admin-search";
import { formatDate } from "@/core/lib/datetime";
import { Badge, Button, ButtonLink, Input, ManagementForm, Pagination, Select, Textarea } from "@/core/ui";
import { AdminTable } from "@/core/ui/admin-table";
import { EditorImageField } from "@/core/ui/editor-image-field";
import { segmentForType, typeForSegment } from "../lib/type-route-map";
import { getEditorialPost, listEditorialPosts, listEditorialSections, listModerationComments } from "../server/admin-queries";
import { moderateComment, publishEditorialPost, removeEditorialPost, removeEditorialSection, saveEditorialPost, saveEditorialSection } from "../server/admin-actions";

const typeLabels = { ANALYSIS: "Analysis", BLOG: "Blog", TRADE: "Trades" };

function getType(segment: string) {
  const type = typeForSegment(segment);
  if (!type) notFound();
  return type;
}

export async function AdminPostList({ segment, search }: { segment: string; search: AdminSearchParams }) {
  const t = await getTranslator();
  const type = getType(segment);
  const basePath = `/admin/content/${segmentForType(type)}`;
  const page = adminPageSchema.parse(search.page);
  const status = z.enum(PostStatus).safeParse(search.status).data;
  const { rows, totalPages } = await listEditorialPosts(type, page, status);
  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t(typeLabels[type])}</h1>
        <ButtonLink href={`${basePath}/new`}>{t("New post")}</ButtonLink>
      </header>
      <form className="flex flex-wrap items-end gap-3" method="get">
        <div className="text-sm"><label htmlFor="post-filter-status">{t("Status")}</label>
          <Select id="post-filter-status" name="status" defaultValue={status ?? ""}>
            <option value="">{t("All statuses")}</option><option value="DRAFT">{t("Draft")}</option><option value="PUBLISHED">{t("Published")}</option>
          </Select>
        </div>
        <Button type="submit" variant="outline">{t("Filter")}</Button>
      </form>
      <AdminTable
        headers={["Title", "Section", "Status", "Views", "Comments", "Updated"]}
        rows={rows.map((post) => ({ id: post.id, cells: [
          <Link key="edit" className="font-medium text-link hover:underline" href={`${basePath}/${post.id}/edit`}>{post.title}</Link>,
          post.section.name, <Badge key="status">{t(post.status)}</Badge>, post.views, post._count.comments, formatDate(post.updatedAt, t.intl),
        ] }))}
        empty={t("No posts match these filters.")}
      />
      <Pagination basePath={basePath} params={{ status }} page={page} totalPages={totalPages} />
    </section>
  );
}

export async function AdminPostEditor({ segment, id }: { segment: string; id?: string }) {
  const t = await getTranslator();
  const type = getType(segment);
  const path = `/admin/content/${segmentForType(type)}`;
  const [sections, post] = await Promise.all([listEditorialSections(type), id ? getEditorialPost(type, id) : null]);
  if (id && !post) notFound();
  return (
    <section className="w-full min-w-0 space-y-6">
      <Link href={path} className="text-sm text-link hover:underline">{t("Back to")} {t(typeLabels[type])}</Link>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{post ? t("Edit post") : t("New post")}</h1>
        {post?.status === "PUBLISHED" && (
          <Link className="text-sm text-link hover:underline" href={`/${segment}/${post.section.slug}/${post.slug}`}>{t("View published post")}</Link>
        )}
      </header>
      {sections.length === 0 ? (
        <p>{t("Create a")}{" "}<Link className="text-link underline" href={`/admin/content/sections?type=${type}`}>{t("section")}</Link>{" "}{t("before adding a post.")}</p>
      ) : (
        <ManagementForm action={saveEditorialPost.bind(null, type, post?.id ?? null)} label={post ? t("Save post") : t("Create post")}>
          {post && <input type="hidden" name="expectedUpdatedAt" value={post.updatedAt.toISOString()} />}
          <label className="w-full text-sm">{t("Title")}<Input required name="title" maxLength={120} defaultValue={post?.title} /></label>
          {post ? (
            <div className="text-sm">{t("Section")}{" "}<strong>{post.section.name}</strong><input type="hidden" name="sectionId" value={post.sectionId} /></div>
          ) : (
            <div className="w-full text-sm"><label htmlFor="post-section">{t("Section")}</label>
              <Select id="post-section" name="sectionId" required>{sections.map((section) => <option key={section.id} value={section.id}>{section.name}</option>)}</Select>
            </div>
          )}
          <label className="w-full text-sm">{t("Excerpt")}<Textarea name="excerpt" rows={2} maxLength={300} defaultValue={post?.excerpt ?? ""} /></label>
          <label className="w-full text-sm">{t("Body (Markdown)")}<Textarea id="editor-post-body" required name="content" rows={12} maxLength={50000} defaultValue={post?.content} /></label>
          <EditorImageField bodyId="editor-post-body" />
          <fieldset className="w-full space-y-3 rounded-md border border-border p-3" dir="rtl">
            <legend className="px-1 text-sm font-medium">{t("Persian translation")}</legend>
            <label className="block text-sm">{t("Persian title")}<Input name="titleFa" maxLength={120} defaultValue={post?.titleFa ?? ""} /></label>
            <label className="block text-sm">{t("Persian excerpt")}<Textarea name="excerptFa" rows={2} maxLength={300} defaultValue={post?.excerptFa ?? ""} /></label>
            <label className="block text-sm">{t("Persian body (Markdown)")}<Textarea id="editor-post-body-fa" name="contentFa" rows={7} maxLength={50000} defaultValue={post?.contentFa ?? ""} /></label>
            <EditorImageField bodyId="editor-post-body-fa" />
          </fieldset>
          <EditorImageField key={post?.coverImage ?? ""} initialCover={post?.coverImage} />
          <label className="w-full text-sm">{t("Video URL")}<Input name="videoUrl" type="url" maxLength={500} defaultValue={post?.videoUrl ?? ""} /></label>
          <div className="w-full text-sm"><label htmlFor="post-status">{t("Status")}</label>
            <Select id="post-status" name="status" defaultValue={post?.status ?? "DRAFT"}>
              <option value="DRAFT">{t("Draft")}</option><option value="PUBLISHED">{t("Published")}</option>
            </Select>
          </div>
        </ManagementForm>
      )}
      {post && (
        <div className="flex flex-wrap gap-4 border-t border-border pt-4">
          <ManagementForm action={publishEditorialPost.bind(null, post.status === "DRAFT")} label={post.status === "DRAFT" ? t("Publish") : t("Unpublish")} compact>
            <input type="hidden" name="postId" value={post.id} />
          </ManagementForm>
          {post.status === "DRAFT" && (
            <ManagementForm action={removeEditorialPost.bind(null, type)} label={t("Delete draft permanently")} danger compact>
              <input type="hidden" name="postId" value={post.id} />
            </ManagementForm>
          )}
        </div>
      )}
    </section>
  );
}

export async function AdminSections({ search }: { search: AdminSearchParams }) {
  const t = await getTranslator();
  const type = z.enum(ContentType).catch("ANALYSIS").parse(search.type);
  const sections = await listEditorialSections(type);
  return (
    <section className="space-y-5">
      <h1 className="text-2xl font-bold">{t("Sections")}</h1>
      <nav aria-label={t("Content type")} className="flex flex-wrap gap-2">
        {Object.values(ContentType).map((choice) => (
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
            {section._count.posts === 0 && (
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
