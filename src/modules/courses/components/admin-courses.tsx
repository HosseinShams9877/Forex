import { getTranslator } from "@/core/i18n/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireWorkspaceAccess } from "@/core/auth";
import { adminPageSchema, adminSearchSchema, type AdminSearchParams } from "@/core/lib/admin-search";
import { currencyFactor, currencyFractionDigits, formatMoney } from "@/core/lib/money";
import { Badge, Button, ButtonLink, Input, ManagementForm, Pagination, Textarea } from "@/core/ui";
import { AdminTable } from "@/core/ui/admin-table";
import { EditorImageField } from "@/core/ui/editor-image-field";
import { courseCoverPath, formatBytes } from "../lib/viewmodels";
import { listManagedCourses, getManagedCourse } from "../server/admin-queries";
import { changeCourseVisibility, removeManagedCourse, removeManagedCourseFile, saveManagedCourse } from "../server/admin-actions";
import { CourseUpload } from "./course-upload";

export async function AdminCourseList({ search }: { search: AdminSearchParams }) {
  const t = await getTranslator();
  const page = adminPageSchema.parse(search.page);
  const q = adminSearchSchema.parse(search.q);
  const { rows, totalPages } = await listManagedCourses(page, q);
  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-gradient-to-b from-surface-muted to-surface p-5">
        <h1 className="text-2xl font-bold">{t("Courses")}</h1><ButtonLink href="/admin/courses/new">{t("New course")}</ButtonLink>
      </header>
      <form method="get" className="flex flex-wrap items-end gap-3">
        <label className="text-sm">{t("Title or slug")}<Input name="q" defaultValue={q} maxLength={150} /></label>
        <Button type="submit" variant="outline">{t("Search")}</Button>
      </form>
      <AdminTable headers={["Course", "Price", "Files", "Purchases", "Downloads", "Visibility"]} rows={rows.map((course) => ({
        id: course.id, cells: [
          <Link key="edit" className="font-medium text-link hover:underline" href={`/admin/courses/${course.id}/edit`}>{course.title}</Link>,
          formatMoney({ amount: course.priceCents, currency: course.currency }, t.intl),
          course._count.files, course.purchaseCount, course.downloadCount,
          <ManagementForm key="visibility" action={changeCourseVisibility} label={course.isActive ? t("Archive") : t("Publish")} compact>
            <input type="hidden" name="courseId" value={course.id} />
            <Badge>{course.isActive ? t("Public") : t("Archived")}</Badge>
          </ManagementForm>,
        ],
      }))} empty={t("No courses match this search.")} />
      <Pagination basePath="/admin/courses" params={{ q }} page={page} totalPages={totalPages} />
    </section>
  );
}

export async function AdminCourseEditor({ id }: { id?: string }) {
  const t = await getTranslator();
  await requireWorkspaceAccess("course.manage");
  const course = id ? await getManagedCourse(id) : null;
  if (id && !course) notFound();
  const currency = course?.currency ?? "USD";
  const price = course ? (course.priceCents / currencyFactor(currency)).toFixed(currencyFractionDigits(currency)) : undefined;

  return (
    <section className="w-full min-w-0 space-y-6">
      <Link href="/admin/courses" className="text-sm text-link hover:underline">{t("Back to courses")}</Link>
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-gradient-to-b from-surface-muted to-surface p-5">
        <h1 className="text-2xl font-bold">{course ? t("Edit course") : t("New course")}</h1>
        {course?.isActive && <Link href={`/courses/${course.slug}`} className="text-sm text-link hover:underline">{t("View course")}</Link>}
      </header>
      <ManagementForm action={saveManagedCourse.bind(null, course?.id ?? null)} label={course ? t("Save course") : t("Create course")}
        className="flex flex-col items-start gap-4 rounded-2xl border border-border bg-surface p-4 sm:p-6">
        {course && <input type="hidden" name="expectedUpdatedAt" value={course.updatedAt.toISOString()} />}
        <EditorImageField key={course?.coverImage ?? ""} initialCover={courseCoverPath(course?.coverImage ?? null)} />
        <label className="w-full text-sm">{t("Title")}<Input required name="title" maxLength={120} defaultValue={course?.title} /></label>
        <label className="w-full text-sm">{t("Description (Markdown)")}<Textarea id="editor-course-description" required name="description" rows={8} maxLength={50000} defaultValue={course?.description} /></label>
        <EditorImageField bodyId="editor-course-description" />
        <fieldset className="w-full space-y-3 rounded-md border border-border p-3" dir="rtl">
          <legend className="px-1 text-sm font-medium">{t("Persian translation")}</legend>
          <label className="block text-sm">{t("Persian title")}<Input name="titleFa" maxLength={120} defaultValue={course?.titleFa ?? ""} /></label>
          <label className="block text-sm">{t("Persian description")}<Textarea id="editor-course-description-fa" name="descriptionFa" rows={5} maxLength={50000} defaultValue={course?.descriptionFa ?? ""} /></label>
          <EditorImageField bodyId="editor-course-description-fa" />
          <label className="block text-sm">{t("Persian included items (match the original order)")}
            <Textarea name="includedLinesFa" rows={4} maxLength={5000} defaultValue={course?.includeItems.map(({ labelFa }) => labelFa ?? "").join("\n")} />
          </label>
        </fieldset>
        <div className="grid w-full gap-3 sm:grid-cols-3">
          <label className="text-sm">{t("Price")}<Input required name="price" inputMode="decimal" maxLength={20} defaultValue={price} /></label>
          <label className="text-sm">{t("Currency code")}<Input name="currency" maxLength={3} required defaultValue={currency} /></label>
          <label className="text-sm">{t("Display order")}<Input name="sortOrder" type="number" min={0} max={10000} defaultValue={course?.sortOrder ?? 0} /></label>
        </div>
        <label className="w-full text-sm">{t("Included items (one per line)")}<Textarea name="includedLines" rows={5} maxLength={5000} defaultValue={course?.includeItems.map(({ label }) => label).join("\n")} />
        </label>
        <label className="flex items-center gap-2 text-sm"><input name="isActive" type="checkbox" value="true" defaultChecked={course?.isActive ?? false} />{" "}{t("Public in course catalog")}</label>
      </ManagementForm>
      {course && (
        <>
          <section className="space-y-4 rounded-2xl border border-border bg-surface p-4 sm:p-6">
            <h2 className="text-lg font-semibold">{t("Course files")}</h2>
            <CourseUpload courseId={course.id} />
            <AdminTable headers={["File", "Size", "Downloads", "Action"]} rows={course.files.map((file) => ({
              id: file.id,
              cells: [
                file.title, formatBytes(file.sizeBytes), file.downloadCount,
                <ManagementForm key="remove" action={removeManagedCourseFile} label={t("Delete file")} danger compact>
                  <input type="hidden" name="courseFileId" value={file.id} />
                </ManagementForm>,
              ],
            }))} empty={t("No ZIP files attached.")} />
          </section>
          {course.files.length === 0 && course._count.orders === 0 && course._count.enrollments === 0 && (
            <ManagementForm action={removeManagedCourse} label={t("Delete course permanently")} danger compact>
              <input type="hidden" name="courseId" value={course.id} />
            </ManagementForm>
          )}
        </>
      )}
    </section>
  );
}
