import { localizedMetadata } from "@/core/i18n/metadata";
import type { Metadata } from "next";
import { AdminUsers } from "@/modules/users";

export function generateMetadata(): Promise<Metadata> {
  return localizedMetadata({ title: "Administrators" });
}
export default async function AdminsPage({ searchParams }: PageProps<"/admin/admins">) {
  return <AdminUsers search={await searchParams} administrators />;
}
