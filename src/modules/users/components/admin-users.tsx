import { getTranslator } from "@/core/i18n/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Role } from "@/core/db/generated/enums";
import { fullName } from "@/core/auth";
import type { AdminSearchParams } from "@/core/lib/admin-search";
import { formatDate } from "@/core/lib/datetime";
import { formatMoney } from "@/core/lib/money";
import { Badge, Button, Input, ManagementForm, Pagination, Select } from "@/core/ui";
import { AdminTable } from "@/core/ui/admin-table";
import { listRecentUserOrders, listUserSpend } from "@/modules/payments";
import { listUserEditorialComments, segmentForType } from "@/modules/content";
import { accountIdSchema } from "../lib/schemas";
import { changeActiveAction, changeRoleAction, createAdministratorAction } from "../server/actions";
import { getManagedUser, listManagedUsers } from "../server/queries";

const roleLabel = { USER: "User", ANALYST: "Analyst", EDITOR_ADMIN: "Editor", ADMIN: "Administrator" };

export async function AdminUsers({ search, administrators = false }: { search: AdminSearchParams; administrators?: boolean }) {
  const t = await getTranslator();
  const { rows, page, totalPages, q, role } = await listManagedUsers(search, administrators);
  const totals = await listUserSpend(rows.map(({ id }) => id));
  const totalsByUser = Map.groupBy(totals, (row) => row.userId);
  const route = administrators ? "/admin/admins" : "/admin/users";

  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight">{administrators ? t("Editorial team") : t("Users")}</h1>
      {administrators && (
        <section className="w-full space-y-3 rounded-lg border border-border bg-surface p-5">
          <h2 className="text-lg font-semibold">{t("Create team account")}</h2>
          <ManagementForm action={createAdministratorAction} label={t("Create account")}>
            <div className="grid w-full gap-3 sm:grid-cols-2">
              <label className="text-sm">{t("First name")}<Input name="firstName" autoComplete="off" required maxLength={50} /></label>
              <label className="text-sm">{t("Last name")}<Input name="lastName" autoComplete="off" required maxLength={50} /></label>
              <label className="text-sm">{t("Email")}<Input name="email" type="email" autoComplete="off" required maxLength={254} /></label>
              <label className="text-sm">{t("Initial password")}<Input name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} /></label>
            </div>
            <div className="text-sm">
              <label htmlFor="create-admin-role">{t("Role")}</label>
              <Select id="create-admin-role" name="role"><option value="ANALYST">{t("Analyst")}</option><option value="EDITOR_ADMIN">{t("Editor")}</option><option value="ADMIN">{t("Administrator")}</option></Select>
            </div>
          </ManagementForm>
          <p className="text-sm text-subtle">{t("For an existing account, choose the new role from the")}{" "}<Link href="/admin/users" className="text-link underline">{t("Users")}</Link>{" "}{t("screen.")}</p>
        </section>
      )}
      <form method="get" className="flex flex-wrap items-end gap-3">
        <label className="text-sm">{t("Name or email")}<Input name="q" maxLength={150} defaultValue={q} /></label>
        {!administrators && (
          <div className="text-sm"><label htmlFor="user-filter-role">{t("Role")}</label>
            <Select id="user-filter-role" name="role" defaultValue={role ?? ""}>
            <option value="">{t("All roles")}</option>{Object.values(Role).map((value) => <option key={value} value={value}>{t(roleLabel[value])}</option>)}
          </Select></div>
        )}
        <Button type="submit" variant="outline">{t("Filter")}</Button>
      </form>
      <AdminTable headers={["Name", "Role", "Status", "Joined", "Paid orders", "Spend", "Last active"]} rows={rows.map((user) => {
        const spend = totalsByUser.get(user.id) ?? [];
        return { id: user.id, cells: [
          <div key="identity">
            <Link href={`/admin/users/${user.id}`} className="font-medium text-link hover:underline">{fullName(user)}</Link>
            <p className="text-xs text-subtle">{user.email}</p>
          </div>,
          t(roleLabel[user.role]), <Badge key="active">{user.isActive ? t("Active") : t("Deactivated")}</Badge>, formatDate(user.createdAt, t.intl),
          spend.reduce((count, entry) => count + entry._count._all, 0),
          spend.map((entry) => formatMoney({ amount: entry._sum.amountCents ?? 0, currency: entry.currency }, t.intl)).join(" · ") || "—",
          user.lastActivityAt ? formatDate(user.lastActivityAt, t.intl) : "—",
        ] };
      })} empty={t("No accounts match these filters.")} />
      <Pagination basePath={route} params={{ q, role: administrators ? undefined : role }} page={page} totalPages={totalPages} />
    </section>
  );
}

export async function AdminUserDetail({ id }: { id: string }) {
  const t = await getTranslator();
  if (!accountIdSchema.safeParse(id).success) notFound();
  const managed = await getManagedUser(id);
  if (!managed) notFound();
  const { user, isSelf } = managed;
  const [orders, comments] = await Promise.all([listRecentUserOrders(id), listUserEditorialComments(id)]);
  return (
    <section className="space-y-6">
      <Link href="/admin/users" className="text-sm text-link hover:underline">{t("Back to users")}</Link>
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">{fullName(user)}</h1>
        <p className="text-sm text-subtle">{user.email} · {t(roleLabel[user.role])} · {user.isActive ? t("Active") : t("Deactivated")}</p>
        <p className="text-sm text-subtle">{t("Joined")}{" "}{formatDate(user.createdAt, t.intl)}{user.lastActivityAt ? ` · Last active ${formatDate(user.lastActivityAt, t.intl)}` : ""}</p>
      </header>
      {isSelf ? <p className="text-sm text-subtle">{t("Another administrator can manage your account.")}</p> : (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-lg border border-border bg-surface p-4">
            <ManagementForm action={changeRoleAction} label={t("Save role")}>
              <input type="hidden" name="userId" value={id} />
              <div className="w-full text-sm"><label htmlFor="managed-role">{t("Role")}</label>
                <Select id="managed-role" name="role" defaultValue={user.role}>
                {Object.values(Role).map((value) => <option key={value} value={value}>{t(roleLabel[value])}</option>)}
              </Select></div>
            </ManagementForm>
          </div>
          <div className="rounded-lg border border-border bg-surface p-4">
            <ManagementForm action={changeActiveAction} label={user.isActive ? t("Deactivate account") : t("Reactivate account")} danger={user.isActive}>
              <input type="hidden" name="userId" value={id} />
              <input type="hidden" name="active" value={String(!user.isActive)} />
              <p className="text-sm text-subtle">{user.isActive ? t("Deactivation signs the user out on all devices.") : t("Reactivation allows the user to sign in again.")}</p>
            </ManagementForm>
          </div>
        </div>
      )}
      <section className="space-y-3">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{t("Recent orders")}</h2><Link href={`/admin/orders?userId=${id}`} className="text-sm text-link hover:underline">{t("All orders")}</Link>
        </header>
        <AdminTable headers={["Order", "Course", "Status", "Amount", "Date"]} rows={orders.map((order) => ({
          id: order.id, cells: [order.orderNumber, order.course.title, order.status, formatMoney({ amount: order.amountCents, currency: order.currency }, t.intl), formatDate(order.createdAt, t.intl)],
        }))} empty={t("This user has no orders.")} />
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{t("Recent comments")}</h2>
        <AdminTable headers={["Comment", "Post", "Date"]} rows={comments.map((comment) => ({
          id: comment.id, cells: [
            <p key="comment" className="min-w-48 max-w-md whitespace-pre-wrap break-words">{comment.body}</p>,
            <Link key="post" className="text-link hover:underline" href={`/admin/content/${segmentForType(comment.post.type)}/${comment.post.id}/edit`}>{comment.post.title}</Link>,
            formatDate(comment.createdAt, t.intl),
          ],
        }))} empty={t("This user has no comments.")} />
      </section>
    </section>
  );
}
