import { getTranslator } from "@/core/i18n/server";
import { Skeleton } from "@/core/ui";

export default async function AdminLoading() {
  const t = await getTranslator();
  return <Skeleton className="h-36 w-full" aria-label={t("Loading page")} />;
}
