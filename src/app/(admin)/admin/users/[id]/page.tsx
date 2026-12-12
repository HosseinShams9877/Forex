import { localizedMetadata } from "@/core/i18n/metadata";
import type { Metadata } from "next";
import { AdminUserDetail } from "@/modules/users";

export function generateMetadata(): Promise<Metadata> {
  return localizedMetadata({ title: "User details" });
}
export default async function UserPage({ params }: PageProps<"/admin/users/[id]">) {
  return <AdminUserDetail id={(await params).id} />;
}
