import { getTranslator } from "@/core/i18n/server";
import { localized } from "@/core/i18n/content";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Receipt } from "lucide-react";

import { can, getSession } from "@/core/auth";
import { OrderStatus } from "@/core/db/generated/enums";
import { formatDate } from "@/core/lib/datetime";
import { formatMoney } from "@/core/lib/money";
import { Badge, Button, ButtonLink, EmptyState, Input, Pagination, TableWrapper, Table, THead, TBody, TR, TH, TD, type BadgeProps } from "@/core/ui";
import { orderFiltersSchema } from "../lib/schemas";
import { listAdminOrders, listMyOrders } from "../server/queries";
import { GrantEnrollmentForm, OrderActionForm } from "./order-action-form";

type Search = Promise<Record<string, string | string[] | undefined>>;
const orderBadges: Record<OrderStatus, { label: string; tone: BadgeProps["tone"] }> = {
  PAID: { label: "Paid", tone: "success" },
  PENDING: { label: "Pending", tone: "warning" },
  FAILED: { label: "Failed", tone: "danger" },
  REFUNDED: { label: "Refunded", tone: "neutral" },
};

export async function MyOrders({ searchParams }: { searchParams: Search }) {
  const t = await getTranslator();
  const user = (await getSession())?.user;
  if (!user) return null;
  const search = await searchParams;
  const parsed = orderFiltersSchema.safeParse({ page: search.page });
  const page = parsed.data?.page ?? 1;
  const { orders, pages } = await listMyOrders(user, page);
  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("My orders")}</h1>
      {orders.length === 0 ? (
        <EmptyState icon={Receipt} className="rounded-2xl" title={t("No orders on this page.")}
          action={<ButtonLink href="/courses" variant="outline" size="sm">{t("Browse courses")}</ButtonLink>} />
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
          {orders.map((order) => (
            <li key={order.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 px-4 py-4 sm:items-center sm:px-6">
              <div className="min-w-0 grow basis-48 space-y-1">
                <h2 className="font-semibold [overflow-wrap:anywhere]">{localized(t.locale, order.course.title, order.course.titleFa)}</h2>
                <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-subtle">
                  <bdi>{order.orderNumber}</bdi><span aria-hidden="true">·</span>
                  <time dateTime={order.createdAt.toISOString()}>{formatDate(order.createdAt, t.intl)}</time>
                </p>
                {order.status === "FAILED" && search.failed === order.id && (
                  <p role="status" className="text-sm text-danger">{t("Payment failed. You can try again.")}</p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <Badge tone={orderBadges[order.status].tone}>
                  {t.locale === "fa" ? t(order.status) : orderBadges[order.status].label}
                </Badge>
                <bdi className="font-semibold tabular-nums">{formatMoney({ amount: order.amountCents, currency: order.currency }, t.intl)}</bdi>
                {(order.status === "FAILED" || order.status === "PENDING") && <OrderActionForm kind="retry" id={order.id} />}
                {(order.status === "PAID" || order.status === "REFUNDED") && (
                  <Link href="/dashboard/courses" className="text-xs font-medium text-link underline-offset-4 hover:underline">{t("Go to my courses")}</Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <Pagination basePath="/dashboard/orders" page={page} totalPages={pages} />
    </section>
  );
}

export async function AdminOrders({ searchParams }: { searchParams: Search }) {
  const t = await getTranslator();
  const user = (await getSession())?.user;
  if (!user?.isActive || !can(user, "orders.refund")) notFound();
  const parsed = orderFiltersSchema.safeParse(await searchParams);
  const filters = parsed.data ?? {};
  const data = await listAdminOrders(user, filters);
  if (!data) return null;
  const { orders, pages, revenue } = data;
  const { page = 1, ...filterParams } = filters;

  return (
    <section className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">{t("Orders")}</h1>
      <section aria-labelledby="revenue" className="space-y-3">
        <h2 id="revenue" className="font-semibold">{t("Net revenue (UTC)")}</h2>
        <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {revenue.map(({ label, totals }) => (
            <div key={label} className="rounded-lg border border-border bg-surface p-4">
              <dt className="text-sm text-subtle">{t(label)}</dt>
              <dd className="font-semibold">{totals.length ? totals.map((money) => formatMoney(money, t.intl)).join(" · ") : "—"}</dd>
            </div>
          ))}
        </dl>
      </section>
      <form method="get" className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label>{t("Order number or email")}<Input name="q" defaultValue={filters.q} maxLength={150} /></label>
        <label>{t("Status")}<select name="status" defaultValue={filters.status ?? ""} className="block h-10 w-full rounded-md border border-border bg-surface px-3">
            <option value="">{t("All statuses")}</option>
            {Object.values(OrderStatus).map((status) => <option key={status} value={status}>{t(status)}</option>)}
          </select>
        </label>
        <label>{t("User ID")}<Input name="userId" defaultValue={filters.userId} /></label>
        <label>{t("Course ID")}<Input name="courseId" defaultValue={filters.courseId} /></label>
        <label>{t("From (UTC)")}<Input name="from" type="date" defaultValue={filters.from} /></label>
        <label>{t("Through (UTC)")}<Input name="to" type="date" defaultValue={filters.to} /></label>
        <Button type="submit">{t("Filter orders")}</Button>
        <Link className="text-link underline" href="/admin/orders">{t("Clear filters")}</Link>
      </form>
      {!parsed.success && <p role="status" className="text-sm text-danger">{t("The filters were invalid. Showing all orders.")}</p>}
      {orders.length ? (
        <TableWrapper>
          <Table>
            <THead><TR><TH>{t("Order")}</TH><TH>{t("User")}</TH><TH>{t("Course")}</TH><TH>{t("Status")}</TH><TH>{t("Amount")}</TH><TH>{t("Refund")}</TH></TR></THead>
            <TBody>
              {orders.map((order) => (
                <TR key={order.id}>
                  <TD>{order.orderNumber}<div className="text-xs text-subtle">{formatDate(order.createdAt, t.intl)}</div></TD>
                  <TD><Link className="text-link underline" href={`/admin/orders?userId=${order.user.id}`}>{order.user.email}</Link></TD>
                  <TD><Link className="text-link underline" href={`/admin/orders?courseId=${order.course.id}`}>{localized(t.locale, order.course.title, order.course.titleFa)}</Link></TD>
                  <TD>{t(order.status)}</TD>
                  <TD>{formatMoney({ amount: order.amountCents, currency: order.currency }, t.intl)}</TD>
                  <TD>{order.status === "PAID" && <OrderActionForm kind="refund" id={order.id} />}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </TableWrapper>
      ) : <p>{t("No matching orders.")}</p>}
      <Pagination basePath="/admin/orders" page={page} totalPages={pages} params={filterParams} />
      <section className="space-y-3">
        <h2 className="font-semibold">{t("Grant course access")}</h2>
        <GrantEnrollmentForm />
      </section>
    </section>
  );
}
