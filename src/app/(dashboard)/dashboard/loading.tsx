import { getTranslator } from "@/core/i18n/server";
import { Skeleton } from "@/core/ui";

export default async function DashboardLoading() {
  const t = await getTranslator();
  return <div aria-label={t("Loading dashboard")} aria-busy="true" className="space-y-4"><Skeleton className="h-8 w-48" /><Skeleton className="h-32 w-full" /></div>;
}
