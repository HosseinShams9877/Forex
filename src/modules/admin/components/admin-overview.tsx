import { getTranslator } from "@/core/i18n/server";
import Link from "next/link";
import { isAdmin, requireWorkspaceAccess } from "@/core/auth";
import { formatMoney } from "@/core/lib/money";
import { AdminTable } from "@/core/ui/admin-table";
import { getEditorialMetrics, segmentForType } from "@/modules/content";
import { getDownloadMetrics } from "@/modules/courses";
import { getNetRevenue, getSalesMetrics } from "@/modules/payments";
import { getAccountMetrics } from "@/modules/users";

const labels = { ANALYSIS: "Analysis", BLOG: "Blog", TRADE: "Trades", NEWS: "Daily news" };

export async function AdminOverview() {
  const t = await getTranslator();
  const user = await requireWorkspaceAccess("content.publish");
  const editorMetrics = getEditorialMetrics();
  if (!isAdmin(user)) {
    return <OverviewFrame><EditorialOverview categories={await editorMetrics} /></OverviewFrame>;
  }
  const [categories, accounts, downloads, revenue, sales] = await Promise.all([
    editorMetrics, getAccountMetrics(), getDownloadMetrics(), getNetRevenue(), getSalesMetrics(),
  ]);
  return (
    <OverviewFrame>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{t("Net revenue (UTC)")}</h2>
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {revenue.map(({ label, totals }) => <Metric key={label} label={label} value={totals.map((money) => formatMoney(money, t.intl)).join(" · ") || "—"} />)}
        </dl>
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{t("Activity")}</h2>
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Metric label={t("Active users · 30 days")} value={accounts.active} />
          <Metric label={t("Signups · this week")} value={accounts.thisWeek} />
          <Metric label={t("Signups · this month")} value={accounts.thisMonth} />
          <Metric label={t("Course file downloads")} value={downloads.downloads} />
        </dl>
      </section>
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">{t("Top course sales")}</h2>
          <AdminTable headers={["Course", "Sales", "Revenue"]} rows={sales.courses.map((row) => ({
            id: `${row.id}:${row.currency}`,
            cells: [<Link key="course" className="text-link hover:underline" href={`/admin/orders?courseId=${row.id}&status=PAID`}>{row.label}</Link>, row.count, formatMoney(row, t.intl)],
          }))} empty={t("No paid course sales yet.")} />
        </section>
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">{t("Top buyers")}</h2>
          <AdminTable headers={["Buyer", "Purchases", "Spend"]} rows={sales.users.map((row) => ({
            id: `${row.id}:${row.currency}`,
            cells: [<Link key="user" className="text-link hover:underline" href={`/admin/users/${row.id}`}>{row.user ? `${row.user.firstName} ${row.user.lastName}` : row.id}</Link>, row.count, formatMoney(row, t.intl)],
          }))} empty={t("No paid buyers yet.")} />
        </section>
      </div>
      <EditorialOverview categories={categories} />
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{t("Top course file downloads")}</h2>
        <AdminTable headers={["File", "Course", "Downloads"]} rows={downloads.files.map((file) => ({
          id: file.id,
          cells: [file.title, <Link key="course" className="text-link hover:underline" href={`/admin/courses/${file.course.id}/edit`}>{file.course.title}</Link>, file.downloadCount],
        }))} empty={t("No course files yet.")} />
      </section>
    </OverviewFrame>
  );
}

async function OverviewFrame({ children }: { children: React.ReactNode }) {
  const t = await getTranslator();
  return <section className="space-y-7"><h1 className="text-2xl font-bold">{t("Overview")}</h1>{children}</section>;
}

async function Metric({ label, value }: { label: string; value: string | number }) {
  const t = await getTranslator();
  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <dt className="text-sm text-subtle">{t(label)}</dt>
      <dd className="mt-1 break-words text-xl font-semibold tabular-nums">{typeof value === "number" ? value.toLocaleString(t.intl) : value}</dd>
    </div>
  );
}

async function EditorialOverview({ categories }: { categories: Awaited<ReturnType<typeof getEditorialMetrics>> }) {
  const t = await getTranslator();
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">{t("Published content views")}</h2>
      <div className="grid gap-4 xl:grid-cols-3">
        {categories.map(({ type, views, posts }) => {
          const path = `/admin/content/${segmentForType(type)}`;
          return (
            <section key={type} className="min-w-0 space-y-2">
              <h3 className="font-medium"><Link href={path} className="text-link hover:underline">{t(labels[type])}</Link> · {views.toLocaleString(t.intl)}{" "}{t("views")}</h3>
              <AdminTable headers={["Top post", "Views"]} rows={posts.map((post) => ({
                id: post.id, cells: [<Link key="post" className="text-link hover:underline" href={`${path}/${post.id}/edit`}>{post.title}</Link>, post.views],
              }))} empty={t("No published posts yet.")} />
            </section>
          );
        })}
      </div>
    </section>
  );
}
