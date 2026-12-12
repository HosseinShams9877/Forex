import { localizedMetadata } from "@/core/i18n/metadata";
import type { Metadata } from "next";
import { AdminUsers } from "@/modules/users";

export function generateMetadata(): Promise<Metadata> {
  return localizedMetadata({ title: "Users" });
}
export default async function UsersPage({ searchParams }: PageProps<"/admin/users">) {
  return <AdminUsers search={await searchParams} />;
}
