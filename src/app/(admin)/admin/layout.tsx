import { getTranslator } from "@/core/i18n/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton } from "@/core/ui";
import { AdminShell } from "@/modules/admin";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslator();
  return (
    <Suspense fallback={<Skeleton className="mx-auto my-10 h-40 w-3/4" aria-label={t("Loading administration")} />}>
      <AdminShell>{children}</AdminShell>
    </Suspense>
  );
}
