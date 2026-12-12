import { localizedMetadata } from "@/core/i18n/metadata";
import { Suspense } from "react";
import type { Metadata } from "next";

import { Skeleton } from "@/core/ui";
import { AdminOrders } from "@/modules/payments";

export function generateMetadata(): Promise<Metadata> {
  return localizedMetadata({ title: "Orders", robots: { index: false } });
}

export default function AdminOrdersPage({ searchParams }: PageProps<"/admin/orders">) {
  return (
    <Suspense fallback={<Skeleton className="h-36 w-full" />}>
      <AdminOrders searchParams={searchParams} />
    </Suspense>
  );
}
