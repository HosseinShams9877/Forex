import { getTranslator } from "@/core/i18n/server";
import Link from "next/link";
import { getSession } from "@/core/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/core/ui";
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
    { title: "My courses", count: courses, label: "Enrolled courses", href: "/dashboard/courses" },
    { title: "My orders", count: pendingOrders, label: "Pending payments", href: "/dashboard/orders" },
    { title: "My comments", count: comments, label: "Comments and replies", href: "/dashboard/comments" },
  ];
  return (
    <section className="space-y-5">
      <h1 className="text-2xl font-bold">{t("Welcome back,")}{" "}{session.user.firstName}</h1>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(({ title, count, label, href }) => (
          <Card key={href}>
            <CardHeader><CardTitle><Link className="text-link hover:underline" href={href}>{t(title)}</Link></CardTitle></CardHeader>
            <CardContent><p className="text-2xl font-semibold tabular-nums">{count.toLocaleString(t.intl)}</p><p className="text-sm text-subtle">{t(label)}</p></CardContent>
          </Card>
        ))}
      </div>
    </section>
  );
}
