import { localizedMetadata } from "@/core/i18n/metadata";
import type { Metadata } from "next";

import { MyOrders } from "@/modules/payments";

export function generateMetadata(): Promise<Metadata> {
  return localizedMetadata({ title: "My orders" });
}

export default function OrdersPage({ searchParams }: PageProps<"/dashboard/orders">) {
  return <MyOrders searchParams={searchParams} />;
}
