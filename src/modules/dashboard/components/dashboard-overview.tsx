import { getTranslator } from "@/core/i18n/server";
import Link from "next/link";
import { ArrowUpRight, GraduationCap, MessageSquare, Receipt } from "lucide-react";
import { getSession } from "@/core/auth";
import { countMyComments } from "@/modules/content";
import { countMyCourses } from "@/modules/courses";
import { countPendingOrders } from "@/modules/payments";

export async function DashboardOverview() {
  const t = await getTranslator();
  const session = await getSession();
  if (!session) return null;
  const id = session.user.id;
  const [courses, pendingOrders, comments] = await Promise.all([countMyCourses(id), countPendingOrders(id), countMyComments(id)]);
  const cards = [
    { title: "My courses", count: courses, label: "Enrolled courses", href: "/dashboard/courses", icon: GraduationCap },
    { title: "My orders", count: pendingOrders, label: "Pending payments", href: "/dashboard/orders", icon: Receipt },
    { title: "My comments", count: comments, label: "Comments and replies", href: "/dashboard/comments", icon: MessageSquare },
  ];
  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("Welcome back,")}{" "}{session.user.firstName}</h1>
      <div className="grid gap-4 sm:grid-cols-3">
        {cards.map(({ title, count, label, href, icon: Icon }) => (
          <Link key={href} href={href} className="group flex min-w-0 flex-col gap-5 rounded-2xl border border-border bg-surface p-5 shadow-sm transition-colors hover:border-primary/40 hover:bg-surface-muted">
            <div className="flex items-center justify-between gap-2">
              <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary"><Icon className="size-5" aria-hidden="true" /></span>
              <ArrowUpRight aria-hidden="true" className="size-4 text-subtle group-hover:text-primary rtl:-scale-x-100" />
            </div>
            <div className="space-y-1">
              <h2 className="text-sm font-semibold">{t(title)}</h2>
              <p className="text-3xl font-semibold tabular-nums">{count.toLocaleString(t.intl)}</p>
              <p className="text-sm text-subtle">{t(label)}</p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
