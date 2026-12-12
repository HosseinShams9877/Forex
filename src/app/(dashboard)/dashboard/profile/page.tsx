import { localizedMetadata } from "@/core/i18n/metadata";
import type { Metadata } from "next";
import { ProfilePage } from "@/modules/users";

export function generateMetadata(): Promise<Metadata> {
  return localizedMetadata({ title: "Profile" });
}
export default function DashboardProfilePage() { return <ProfilePage />; }
