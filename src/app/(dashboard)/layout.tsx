import { Suspense } from "react";

import { Skeleton } from "@/core/ui";
import { AuthRequired } from "@/modules/auth";
import { DashboardShell } from "@/modules/dashboard";

export const metadata = { robots: { index: false, follow: false } };

/**
 * The proxy checks for a cookie. This layout checks that the corresponding
 * session is still valid before rendering the protected dashboard.
 */
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[var(--container-page)] px-4 py-10">
      <Suspense
        fallback={
          <div className="flex flex-col gap-4" aria-busy="true">
            <Skeleton className="h-8 w-64 rounded-md" />
            <Skeleton className="h-32 w-full rounded-lg" />
          </div>
        }
      >
        <AuthRequired redirectTo="/login?from=/dashboard"><DashboardShell>{children}</DashboardShell></AuthRequired>
      </Suspense>
    </div>
  );
}
