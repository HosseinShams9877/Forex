import { localizedMetadata } from "@/core/i18n/metadata";
import type { Metadata } from "next";
import { AdminOverview } from "@/modules/admin";

export function generateMetadata(): Promise<Metadata> {
  return localizedMetadata({ title: "Admin overview" });
}
export default function OverviewPage() { return <AdminOverview />; }
